// The first setup of the simulated printer: SETUP_PRINTER, SELFTEST_PRINTER
// and CALIBRATE_PRINTER of the port (coreone/macros/setup.cfg, selftest.cfg
// and calibration.cfg), with their questions in their words.  The printer
// leads it itself: it asks, and a screen only shows the question and sends
// the answer.  What a step does is the simulated calibration of
// calibrations.js; where the port moves the head between two of them,
// nothing is to be seen here.
//
// Left out: the parts that not every printer has ([indx_setup]: the setup
// goes straight on to the calibration, as on a printer.cfg without it), and
// the choice of the waste bin.
import { SimPrinter } from './printer.js';

const say = (t) => `// ${t}`, echo = (t) => `echo: ${t}`;
const ORDER = ['home', 'docks', 'tools', 'height', 'sensors', 'bin', 'bed', 'offsets', 'shaper'];
const NAMES = { home: 'Homing', docks: 'Docks', tools: 'Tool change', height: 'Bed height', sensors: 'Filament sensors', bin: 'Waste bin', bed: 'Bed heater', offsets: 'Nozzle offsets', shaper: 'Vibrations' };
const CHECKS = ['boards', 'temperatures', 'load_cell', 'filament_sensors', 'fans'];
const CHECK = { boards: 'Boards', temperatures: 'Temperatures', load_cell: 'Load cell', filament_sensors: 'Filament sensors', fans: 'Fans' };
const READY = 'For the calibration, every nozzle must be in its dock, the head empty and the bed clear. Stay at the printer with the reset button within reach.';
const G = (p) => p.o['gcode_macro CALIBRATE_PRINTER'];

// What every start of Klipper has of it.  "vars" is what SAVE_VARIABLE has
// kept: it is there after a restart, as the file of [save_variables] is.
const apply = SimPrinter.prototype.applyCalibration;
SimPrinter.prototype.applyCalibration = function () {
  apply.call(this);
  if (this.noSetup) return;   // (a printer from before: it has none of this)
  const o = this.o; this.vars ||= {};
  o['gcode_macro CALIBRATE_PRINTER'] = { step: 'none', running: false, only: false, dock: -1, missing: false, skipped: false, tool: -1, bed_temp: 60, order: [...ORDER], names: { ...NAMES } };
  o['gcode_macro SELFTEST_PRINTER'] = { next: '' }; o['gcode_macro SETUP_PRINTER'] = {};
  o.indx_selftest = { running: false, checks: [...CHECKS], results: {}, messages: {}, failed: [] };
  o.save_variables.variables = { ...o.save_variables.variables, ...this.vars };
  // (the port: [delayed_gcode _CAL_RESUME] 5 s after the start, _SETUP_FIRST_START 9 s after it)
  const epoch = this.epoch, live = () => epoch === this.epoch;
  (async () => {
    do await new Promise((r) => setTimeout(r, 100)); while (live() && o.webhooks?.state !== 'ready');   // (a restart says "startup" only after this)
    // (in its turn among the commands, and not as one: nobody has sent it)
    const own = (fn) => { const r = this.mutex.then(() => live() && fn.call(this)); this.mutex = r.catch(() => {}); return r; };
    try { await this.wait(5); await own(this._CAL_RESUMED); await this.wait(4); await own(this._SETUP_OFFER); } catch { /* stopped, or started anew */ }
  })();
};

Object.assign(SimPrinter.prototype, {
  keep(k, v) { this.vars[k] = v; this.o.save_variables.variables = { ...this.o.save_variables.variables, [k]: v }; },
  ask(title, texts, buttons = [], footer = []) {
    const c = (x) => this.respond(say('action:prompt_' + x));
    c('begin ' + title); for (const t of texts) c('text ' + t); for (const b of buttons) c('button ' + b); for (const b of footer) c('footer_button ' + b); c('show');
  },
  // Each question of the calibration has a number, and each of its buttons carries it (ASK): one of an earlier question does
  // nothing, also the same one when it is pressed twice.  It is a saved variable, as Klipper starts anew between the steps
  calNo() { this.keep('calibrate_asked', (this.vars.calibrate_asked || 0) + 1); return ` ASK=${this.vars.calibrate_asked}`; },
  calPrompt(title, texts, buttons = [], footer = []) { const no = this.calNo(), its = (b) => b.replace(/\|_CAL_[^|]*/, `$&${no}`); this.ask(title, texts, buttons.map(its), footer.map(its)); },
  calOver() { this.calNo(); this.end(); },
  ofAsk(a) { if (a?.ASK !== undefined && +a.ASK !== (this.vars.calibrate_asked || 0)) this.no('_CAL_ASKED', 'This button belongs to an earlier calibration prompt, so nothing was done. Answer the current prompt (CALIBRATE_PRINTER shows it again).', 'This button is from an earlier question of the calibration: nothing was done. Answer the question that is up now (CALIBRATE_PRINTER shows it again)'); },
  waitsForAnswer() { const o = this.o, lf = o['gcode_macro LOAD_FILAMENT'], cf = o['gcode_macro CHANGE_FILAMENT'], q = o['gcode_macro _FILAMENT_QUEUE'], cp = o['gcode_macro COLD_PULL']; return !!(lf.waiting || lf.check || cf.waiting || q.waiting || q.loads.length || !['none', ''].includes(cp.step)); },

  // --- the self-test: nothing moves, nothing heats -------------------------
  _ST_FREE() {
    if (this.occupied) throw new Error(this.word("You can't run the self-test while a print is running or paused", 'Self-test: not while a print is running or paused'));
    if (this.o.indx_selftest.running || this.o.indx_heater_selftest?.running) throw new Error(this.word('A self-test is already running', 'Self-test: a test is running'));
    if (G(this).running || this.o.indx_toolchanger.calibrating != null) throw new Error(this.word("You can't run the self-test during the calibration. Finish or stop the calibration first.", 'Self-test: the calibration is at work. Finish or stop it first'));
  },
  async SELFTEST_PRINTER() {
    this._ST_FREE(); this.o['gcode_macro SELFTEST_PRINTER'].next = '';
    this.respond(echo('Self-test of the printer. _ST_RUN starts it.')); this.end();
    this.ask('Self-test', ['The printer will check its boards, sensors, load cell and fans. This takes about a minute.', 'Each fan will run at full speed for a few seconds. Nothing will move or heat up.'], [], ['Start|_ST_RUN|primary', 'Close|_ST_CLOSE|secondary']);
  },
  _ST_CLOSE() { this.end(); },
  // (fails: a check that does not pass, for the tests of the screen)
  async _ST_RUN() {
    this._ST_FREE(); this.end(); this.msg('Self-test');
    const st = this.o.indx_selftest; Object.assign(st, { running: true, results: {}, messages: {}, failed: [] });
    try {
      for (const c of CHECKS) {
        if (c === 'fans') { this.o.fan.speed = 1; await this.wait(6); this.o.fan.speed = 0; } else await this.wait(1);
        const bad = this.fails === c; st.results = { ...st.results, [c]: bad ? 'failed' : 'passed' };
        st.messages = { ...st.messages, [c]: bad ? 'The print fan does not turn' : 'ok' }; if (bad) st.failed = [...st.failed, c];
        this.respond(echo(`Self-test, ${CHECK[c]}: ${bad ? 'FAILED. The print fan does not turn' : 'passed'}`));
      }
    } finally { st.running = false; this.o.fan.speed = 0; }
    await this._ST_RESULT();
  },
  async _ST_RESULT() {
    const st = this.o.indx_selftest, next = this.o['gcode_macro SELFTEST_PRINTER'].next, of = (r) => CHECKS.filter((c) => (st.results[c] || 'skipped') === r).map((c) => CHECK[c].toLowerCase());
    const good = of('passed'), bad = of('failed'), open = of('skipped'), texts = [];
    this.msg(); this.end();
    if (bad.length === 1) texts.push(`${CHECK[st.failed[0]]}: FAILED. ${st.messages[st.failed[0]]}`); else if (bad.length) texts.push(`FAILED: ${bad.join(', ')}.`);
    if (good.length) texts.push(`${bad.length || open.length ? 'Good' : 'All good'}: ${good.join(', ')}.`);
    if (open.length) texts.push(`Not tested: ${open.join(', ')}.`);
    texts.push(bad.length ? 'Check what failed before you print. The console shows what each check found.' : 'The console shows what each check found.');
    const on = next && !bad.length;
    this.ask(bad.length ? `Self-test: ${bad.length} of ${CHECKS.length} failed` : 'Self-test: no problems found', texts, ['Test the heaters|_ST_HEAT_ASK|secondary', 'Run again|_ST_RUN|secondary'], [...(on ? ['Continue|_ST_NEXT|primary'] : []), `Close|_ST_CLOSE|${on ? 'secondary' : 'primary'}`]);
  },
  async _ST_NEXT() { const next = this.o['gcode_macro SELFTEST_PRINTER'].next; this._ST_FREE(); this.end(); if (next) await this.run(next); },
  async _ST_HEAT_ASK() {
    const t = this.o.indx_toolchanger.tool; this._ST_FREE(); this.end();
    this.ask('Test the heaters', ['The bed will heat at full power for one minute. Clear everything off it first. A bed that is already warm is left to cool before the test, which can take 15 minutes.',
      t >= 0 ? `The nozzle of tool ${t} can be tested too. It will briefly reach 280 C, and filament in it will ooze out.` : 'There\'s no tool in the head, so the nozzle test will be skipped. To test a nozzle, pick up a tool first.'],
    t >= 0 ? ['Bed and nozzle|_ST_HEAT_RUN NOZZLE=1|secondary'] : [], ['Bed only|_ST_HEAT_RUN NOZZLE=0|primary', 'Back|_ST_RESULT|secondary']);
  },
  async _ST_HEAT_RUN(a = {}) {
    const nozzle = a.NOZZLE === '1' && this.o.indx_toolchanger.tool >= 0;   // (as the port: only with a tool in the head)
    this._ST_FREE(); this.end(); this.msg('Heater test');
    // (what shows the result has a turn of its own, a second later: it comes after a test that ended with an error as well)
    try { await this.INDX_HEATER_SELFTEST({ BED: '1', NOZZLE: nozzle ? '1' : '0' }); } catch (e) { if (e.constructor.name !== 'Stopped') this.wait(1).then(() => this._ST_HEAT_RESULT(), () => {}); throw e; } finally { this.msg(); }
    this._ST_HEAT_RESULT();
  },
  _ST_HEAT_RESULT() {
    const ht = this.o.indx_heater_selftest, words = { passed: 'good', failed: 'FAILED', skipped: 'NOT TESTED', untested: 'not tested' }, bad = ht.bed === 'failed' || ht.nozzle === 'failed', open = ht.bed === 'skipped' || ht.nozzle === 'skipped';
    this.ask(`Heaters: ${bad ? 'FAILED' : open ? 'NOT TESTED' : 'no problems found'}`, [`Bed: ${words[ht.bed]}. ${ht.bed_message}`, `Nozzle: ${words[ht.nozzle]}. ${ht.nozzle_message}`, ...(bad ? ['Do not print with a heater that failed. The console shows the same lines.'] : open ? ['A heater that couldn\'t be tested hasn\'t been confirmed to work. Fix the problem shown above, then test it again before the first print.'] : [])], [], ['Back|_ST_RESULT|primary', 'Close|_ST_CLOSE|secondary']);
  },

  // --- the setup: the self-test, then the calibration ----------------------
  async SETUP_PRINTER() {
    const docks = this.o.indx_toolchanger.docks.filter(Boolean).length;
    this._ST_FREE();
    if (G(this).step !== 'none') throw new Error(this.word('The calibration is waiting for an answer. Run CALIBRATE_PRINTER to see its prompt.', 'Setup: the calibration waits for an answer. CALIBRATE_PRINTER shows it'));
    if (this.waitsForAnswer()) throw new Error(this.word("You can't start setup yet. A load, a filament change, or a cold pull is waiting for an answer. Finish or abort it first.", 'Setup: a load, a filament change or a cold pull waits for an answer. Finish or abort it first'));
    this.respond(echo('Setup of the printer. _SETUP_START begins with the self-test, CALIBRATE_PRINTER is the calibration alone.')); this.end();
    this.ask('Set up this printer', [docks ? 'This runs the new-printer setup again: a self-test in which nothing moves, a check for optional parts, and then the calibration.' : 'This printer has not been calibrated yet. Setup starts with a self-test in which nothing moves, then checks for optional parts, then runs the calibration.', READY],
      ['Calibration only|_SETUP_CALIBRATE|secondary', ...(docks ? [] : ["Don't ask again|_SETUP_NEVER|secondary"])], ['Start|_SETUP_START|primary', 'Not now|_SETUP_LATER|secondary']);
  },
  async _SETUP_START() { this._ST_FREE(); this.o['gcode_macro SELFTEST_PRINTER'].next = '_SETUP_PARTS'; await this._ST_RUN(); },
  async _SETUP_PARTS() { this._ST_FREE(); this.o['gcode_macro SELFTEST_PRINTER'].next = ''; this.end(); await this.CALIBRATE_PRINTER({}); },
  async _SETUP_CALIBRATE() { this._ST_FREE(); this.o['gcode_macro SELFTEST_PRINTER'].next = ''; this.end(); await this.CALIBRATE_PRINTER({}); },
  _SETUP_LATER() { this.end(); this.respond(echo('SETUP_PRINTER brings the setup up again.')); },
  _SETUP_NEVER() { this.end(); this.keep('setup_asked', 1); this.respond(echo('The setup is not offered at a start any more. SETUP_PRINTER brings it up.')); },
  // A printer without a single dock, on which no calibration was begun and
  // nothing else is under way
  async _SETUP_OFFER() {
    const v = this.vars, cal = G(this), tc = this.o.indx_toolchanger;
    const begun = (v.calibrate_next ?? 'none') !== 'none' || v.calibrate_resume || v.calibrate_screws || v.calibrate_aside || this.asideDue();
    const busy = this.waitsForAnswer() || this.occupied || cal.step !== 'none' || cal.running || tc.calibrating != null || this.o.indx_selftest.running;
    if (!tc.docks.filter(Boolean).length && !begun && !busy && !v.setup_asked) await this.SETUP_PRINTER();
  },

  // --- the calibration, step by step ---------------------------------------
  _CAL_FREE(a) {
    this.ofAsk(a);
    if (this.occupied) this.no('_CAL_FREE', "You can't calibrate while a print is running or paused", 'Calibration: not while a print is running or paused');
    if (this.waitsForAnswer()) this.no('_CAL_FREE', "You can't calibrate yet. A load, a filament change, or a cold pull is waiting for an answer. Finish or abort it first.", 'Calibration: a load, a filament change or a cold pull waits for an answer. Finish or abort it first');
  },
  // The head can stand in a dock, with the motors off: a saved variable says so until it is homed, or
  // somebody has said that it is out  (./next.js: the tool changer knows it)
  asideDue() { return !!this.vars.calibrate_aside && !(/x/.test(this.o.toolhead.homed_axes) && /y/.test(this.o.toolhead.homed_axes)); },
  asideNote(on) { this.keep('calibrate_aside', on ? 1 : 0); },
  outAlone() { return true; },   // (a dock that could not be measured: the head has left it by itself)
  async CALIBRATE_PRINTER(a = {}) {
    const cal = G(this), saved = this.vars.calibrate_next ?? 'none'; this._CAL_FREE();
    if (a.STEP) {
      const want = a.STEP.toLowerCase(); if (!ORDER.includes(want)) throw new Error(`CALIBRATE_PRINTER STEP=<name>: ${ORDER.join(', ')}`);
      if (cal.step !== 'none') throw new Error(this.word(`The calibration is already at '${NAMES[cal.step]}'. Answer its prompt (CALIBRATE_PRINTER shows it again) or stop the calibration.`, `The calibration is at '${NAMES[cal.step]}' already: answer its question (CALIBRATE_PRINTER shows it again) or stop it`));
      return this._CAL_GO({ STEP: want });
    }
    if (cal.step !== 'none') return this._CAL_SHOW();
    const on = ORDER.includes(saved) && saved !== ORDER[0];
    this.respond(echo(`Calibration of the printer. _CAL_GO STEP=<${ORDER.join(', ')}>`));
    this.calPrompt(on ? `Calibration, next: ${NAMES[saved]}` : 'Calibrate the printer', ['This runs every calibration in order: homing, docks, tools, bed, filament sensors, waste bin, nozzle offsets and vibrations. Each step explains what it will do and waits for you to start it.', 'Stay at the printer with the reset button within reach. On a first run, nothing has been checked yet.'],
      [...(on ? [`Continue|_CAL_GO STEP=${saved}|primary`, `Start over|_CAL_GO STEP=${ORDER[0]}|secondary`] : [`Start|_CAL_GO STEP=${ORDER[0]}|primary`]), 'One step|_CAL_LIST|secondary'], ['Close|_CAL_CLOSE|secondary']);
  },
  _CAL_CLOSE(a) { this.ofAsk(a); this.calOver(); },
  _CAL_LIST(a) { this._CAL_FREE(a); this.end(); this.calPrompt('Which step?', [], ORDER.map((n) => `${NAMES[n]}|_CAL_GO STEP=${n} ONLY=1|secondary`), ['Close|_CAL_CLOSE|secondary']); },
  async _CAL_GO(a) { this._CAL_FREE(a); Object.assign(G(this), { step: a.STEP, only: a.ONLY === '1', dock: -1, skipped: false, running: false }); await this._CAL_SHOW(); },
  // The question of the step (again)
  async _CAL_SHOW() {
    const cal = G(this), tc = this.o.indx_toolchanger;
    this.end(); this.msg(NAMES[cal.step]);
    if (tc.calibrating != null) return this._CAL_DOCK_ASK();
    if (this.asideDue()) return this._CAL_ASK_ASIDE();
    if (!['home', 'docks'].includes(cal.step) && this.vars.calibrate_screws) return this._CAL_DOCKS_END();
    if (cal.step === 'docks' && cal.dock >= tc.tool_count) return this._CAL_DOCKS_END();
    const off = this.o.indx_tool_offset;
    const q = {
      home: [['The head will move to the back-left corner and home against the frame. Make sure nothing is in its way and that it is not sitting in a dock.', "Make sure there's a hand's width of clearance between the docks and the bed. If not, lower the bed first."], ['Lower bed 20 mm|_CAL_BED_DOWN|secondary'], ['Start|_CAL_HOME_FIND|primary']],
      docks: [['Tighten the silver screw on every dock. All nozzles should be in their docks, with the head empty.', 'For each dock, the head moves in front of it and the motors switch off. Push the head into the dock by hand, let go, and the printer measures its position.'], ['Missing only|_CAL_DOCKS_START MISSING=1|secondary'], ['Start|_CAL_DOCKS_START MISSING=0|primary']],
      tools: [['The head will pick up the first tool and put it back. Watch it enter the dock, and keep a hand on the reset button.'], [], ['Start|_CAL_TOOLS_FIRST|primary']],
      height: [['Make sure the print sheet is on the bed with nothing on it, and that the nozzles are clean.', 'The head will pick up a tool, and the bed will rise slowly at the front left until the nozzle touches it. Keep a hand on the reset button, and press it if the bed doesn\'t stop on contact.'], [], ['Start|_CAL_HEIGHT_RUN|primary']],
      sensors: [['Nothing will move. This teaches the sensors what they are reading right now, so either every tool must be empty or every tool must be loaded. Which is it?'], ['All empty|_CAL_SENSORS_RUN FILAMENT=0|primary', 'All loaded|_CAL_SENSORS_RUN FILAMENT=1|secondary'], []],
      bin: [['The waste bin and nozzle cleaner must be installed, and the nozzle must be clean. With the nozzle cold, the head will probe the wall of the bin from three sides. Watch it the first time.'], [], ['Start|_CAL_BIN_RUN|primary']],
      bed: [[`Nothing will move. The bed will heat to ${cal.bed_temp} C and cycle above and below it several times. This takes ten minutes or more, and the bed will be hot afterwards.`], [], ['Start|_CAL_BED_RUN|primary']],
      offsets: [[off ? 'Each tool is picked up in turn. Its nozzle touches the sheet and the sensor on the right. Allow a few minutes per tool.' : 'Each tool is picked up in turn and its nozzle touches the sheet, which measures its height. Sideways offsets need the tool offset sensor, which is not configured.', 'Plastic on a nozzle spoils the measurement. Clean the nozzles by hand, or let the printer purge and wipe them (needs filament in every tool).'], ['Nozzles are clean|_CAL_OFFSETS_RUN CLEAN=0|primary', 'Purge and wipe|_CAL_OFFSETS_RUN CLEAN=1|secondary'], []],
      shaper: [['The head will shake left and right, then front to back, getting faster over a few minutes. It is loud. Remove anything loose on or near the printer.'], [], ['Start|_CAL_SHAPER_RUN|primary']],
    }[cal.step];
    this.calAsk('', ...q);
  },
  // The head of a question (_CAL_BEGIN) and its end (_CAL_END)
  calAsk(title, texts, buttons = [], footer = [], end = true) {
    const cal = G(this), nr = cal.only ? '' : `${ORDER.indexOf(cal.step) + 1} of ${ORDER.length}: `; title ||= NAMES[cal.step];
    this.respond(echo(`Calibration, ${nr}${title}`));
    this.calPrompt(nr + title, texts, buttons, [...footer, ...(end ? ['Skip|_CAL_SKIP|secondary', 'Stop|_CAL_STOP|error'] : [])]);
  },
  // What does something: the step is due, it runs, and when it ends with an
  // error the printer asks what now (_CAL_CHECK, _CAL_OK and _CAL_WATCHED)
  async calStep(name, fn, a) {
    const cal = G(this); if (cal.step !== name) this.no('_CAL_CHECK', "This isn't the current calibration step. Start with CALIBRATE_PRINTER.", 'Calibration: this step is not due. Start with CALIBRATE_PRINTER');
    this._CAL_FREE(a); this.calOver(); cal.running = true;
    try { await fn(); } catch (e) { const epoch = this.epoch; if (e.constructor.name !== 'Stopped') setTimeout(() => { if (epoch === this.epoch) this.mutex = this.mutex.then(() => epoch === this.epoch && this._CAL_WATCHED()).catch(() => {}); }, 0); throw e; }
    cal.running = false;
  },
  _CAL_WATCHED() {
    const cal = G(this); if (!cal.running || cal.step === 'none') return;
    cal.running = false; if (!this.occupied) { this.o.extruder.target = 0; this.o.heater_bed.target = 0; }
    this.msg('Calibration: error');
    this.calAsk('That did not work', [`${NAMES[cal.step]} failed. The console shows what went wrong. Check the printer before you continue.`], [], ['Try again|_CAL_AGAIN|primary']);
  },
  async _CAL_AGAIN(a) {
    const cal = G(this), tc = this.o.indx_toolchanger; this._CAL_FREE(a);
    if (cal.step === 'docks' && cal.dock >= tc.tool_count) return this._CAL_DOCKS_END();
    if (cal.step === 'docks' && cal.dock >= 0 && tc.calibrating == null && this.outAlone()) { this.asideNote(false); return this._CAL_DOCK_GO(); }
    await this._CAL_SHOW();
  },
  // A step is done (or left out): keep what it measured, and on to the next
  async _CAL_NEXT() {
    const cal = G(this), next = ORDER[ORDER.indexOf(cal.step) + 1] || 'none'; this._CAL_FREE();
    if (!cal.only) this.keep('calibrate_next', next);
    if (this.o.configfile.save_config_pending) {
      this.keep('calibrate_resume', cal.only ? 'done' : 'next'); this.msg('Saving');
      this.respond(echo(`What was measured is saved, and Klipper starts anew. ${cal.only ? '' : 'The calibration goes on by itself in about half a minute.'}`));
      return this.SAVE_CONFIG();
    }
    if (cal.only || next === 'none') return this._CAL_FINISHED({ ONLY: cal.only ? '1' : '0' });
    await this._CAL_GO({ STEP: next });
  },
  async _CAL_RESUMED() {
    const v = this.vars; if (!v.calibrate_resume) return;
    const how = v.calibrate_resume; this.keep('calibrate_resume', '');
    if (how === 'next' && ORDER.includes(v.calibrate_next ?? 'none')) return this._CAL_GO({ STEP: v.calibrate_next });
    this._CAL_FINISHED({ ONLY: how === 'done' ? '1' : '0' });
  },
  _CAL_FINISHED(a = {}) {
    G(this).step = 'none'; this.msg(); this.end();
    if (a.ONLY === '1') { this.respond(echo('This calibration step is finished.')); this.calPrompt('Step complete', ['This calibration step is finished.'], [], ['Close|_CAL_CLOSE|primary']); }
    else { this.respond(echo('The calibration is done.')); this.calPrompt('The printer is calibrated', ['Load filament with LOAD_FILAMENT, and stay at the printer for the first print.'], [], ['Close|_CAL_CLOSE|primary']); }
  },
  async _CAL_SKIP(a) {
    const cal = G(this), tc = this.o.indx_toolchanger;
    if (cal.step === 'none') throw new Error(this.word('No calibration is waiting for an answer', 'No calibration waits for an answer'));
    if (tc.calibrating != null) throw new Error(this.word(`Dock ${tc.calibrating} is still being measured. Answer that prompt first (CALIBRATE_PRINTER shows it).`, `The head is out of hand for dock ${tc.calibrating}: answer that question first (CALIBRATE_PRINTER shows it)`));
    this._CAL_FREE(a); this.calOver();
    if (cal.step === 'docks' && this.vars.calibrate_screws) { cal.dock = tc.tool_count; return this._CAL_DOCKS_LEFT(); }
    await this._CAL_NEXT();
  },
  _CAL_DOCKS_LEFT() { if (this.asideDue()) { G(this).skipped = true; return this._CAL_ASK_ASIDE(); } return this._CAL_DOCKS_END(); },
  async _CAL_STOP(a) {
    const cal = G(this), tc = this.o.indx_toolchanger;
    if (cal.step === 'none' && tc.calibrating == null) throw new Error(this.word('No calibration is waiting for an answer', 'No calibration waits for an answer'));
    const measuring = tc.calibrating != null, docking = measuring || (this.asideDue() && !this.occupied), unsaved = this.o.configfile.save_config_pending && !this.occupied;
    this.ofAsk(a); this.calOver(); if (measuring) await this.INDX_DOCK_ABORT();
    if (docking) this.o.toolhead.homed_axes = '';
    if (!this.occupied) { this.o.extruder.target = 0; this.o.heater_bed.target = 0; this.msg(); }
    if (cal.step !== 'none' && !cal.only) this.keep('calibrate_next', cal.step);
    cal.step = 'none'; cal.running = false;
    this.respond(echo('The calibration is stopped. Run CALIBRATE_PRINTER to continue it.'));
    if (!docking && !unsaved) return;
    this.calPrompt('Calibration stopped', [...(docking ? ['The motors are off. Push the head out of the docks and to the middle of the bed by hand. The printer won\'t home until you do.'] : []), ...(unsaved ? ['Some measurements have not been saved yet. Saving them restarts Klipper.'] : [])], [], [...(docking ? this.asideAnswer() : []), ...(unsaved ? ['Save|_CAL_SAVE|primary'] : []), 'Close|_CAL_CLOSE|secondary']);
  },
  asideAnswer() { return []; },
  async _CAL_SAVE(a) { this._CAL_FREE(a); this.calOver(); if (this.o.configfile.save_config_pending) return this.SAVE_CONFIG(); this.respond(echo('There is nothing to save any more.')); },

  // 1 homing
  async _CAL_BED_DOWN(a) { await this.calStep('home', () => this.wait(1.5), a); await this._CAL_SHOW(); },
  async _CAL_HOME_FIND(a) {
    await this.calStep('home', () => this.G28({ X: '', Y: '' }), a);
    this.calAsk('Is the head at the back left?', ['It should be near the back-left corner, and should have stopped there without rattling against the frame.', 'If so, the printer will now measure the corner one motor at a time, which takes a few minutes. The head will tap the frame lightly many times. That\'s how it measures.'], [], ['Yes, measure|_CAL_HOME_MEASURE|primary', 'No, stop|_CAL_STOP|error'], false);
  },
  async _CAL_HOME_MEASURE(a) { await this.calStep('home', () => this.COREXY_HOME_CALIBRATE({}), a); await this._CAL_NEXT(); },
  // 2 the docks: the head is pushed into each one by hand
  async _CAL_DOCKS_START(a) { this._CAL_FREE(a); Object.assign(G(this), { missing: a.MISSING === '1', dock: -1 }); this.keep('calibrate_screws', 1); await this._CAL_DOCK_ON(); },
  async _CAL_DOCK_ON() {
    const cal = G(this), docks = this.o.indx_toolchanger.docks, n = docks.findIndex((d, i) => i > cal.dock && (!cal.missing || d == null));
    if (n < 0) { cal.dock = docks.length; return this._CAL_DOCKS_END(); }
    cal.dock = n; await this._CAL_DOCK_GO();
  },
  async _CAL_DOCK_GO() {
    const cal = G(this);
    await this.calStep('docks', async () => {
      if (this.o.indx_head.nozzle_present === 'present' && this.o.indx_toolchanger.tool < 0) throw new Error('The head holds a nozzle, and the printer does not know which one. The docks are measured with an empty head: put the nozzle into its dock first');
      if (!/x/.test(this.o.toolhead.homed_axes)) await this.G28({ X: '', Y: '' });
      await this.INDX_DOCK_CALIBRATE({ DOCK: String(cal.dock) }); this.asideNote(true);
    });
    this._CAL_DOCK_ASK();
  },
  _CAL_DOCK_ASK() {
    const dock = this.o.indx_toolchanger.calibrating ?? G(this).dock;
    this.calAsk(`Push the head into dock ${dock}`, [`The motors are off. Push the head straight into dock ${dock} by hand until it stops. Docks are numbered from the left, starting at 0.`, 'Then let go. The motors start as soon as you press Measure.'], [], ['Measure|_CAL_DOCK_MEASURE|primary', 'Skip dock|_CAL_DOCK_SKIP|secondary', 'Stop|_CAL_STOP|error'], false);
  },
  async _CAL_DOCK_MEASURE(a) { await this.calStep('docks', async () => { await this.INDX_DOCK_ACCEPT({}); this.asideNote(false); }, a); await this._CAL_DOCK_ON(); },
  async _CAL_DOCK_SKIP(a) { if (this.o.indx_toolchanger.calibrating == null) throw new Error(this.word('No dock is waiting for the head', 'No dock waits for the head')); await this.calStep('docks', () => this.INDX_DOCK_ABORT({}), a); G(this).skipped = true; this._CAL_ASK_ASIDE(); },
  _CAL_ASK_ASIDE() {
    this.o.toolhead.homed_axes = '';
    this.calAsk('Push the head to the middle', ['The motors are off. Push the head out of the docks to the middle of the bed by hand, then let go. It will home from there.'], [], ['It\'s in the middle|_CAL_DOCK_ASIDE|primary', 'Stop|_CAL_STOP|error'], false);
  },
  async _CAL_DOCK_ASIDE(a) {
    const cal = G(this); if (cal.step === 'none') throw new Error(this.word('No calibration is waiting for an answer', 'No calibration waits for an answer'));
    this._CAL_FREE(a); this.calOver(); if (this.o.indx_toolchanger.calibrating == null) await this.asideNote(false);
    const skipped = cal.skipped; cal.skipped = false;
    if (skipped && cal.step === 'docks') return this._CAL_DOCK_ON();
    await this._CAL_SHOW();
  },
  _CAL_DOCKS_END() {
    this.end();
    this.calAsk('Loosen the dock screws', ['Loosen the silver screw on every dock by exactly one turn. Each dock needs a little give when the head arrives.'], [], ['All loosened|_CAL_DOCKS_DONE|primary', 'Stop|_CAL_STOP|error'], false);
  },
  async _CAL_DOCKS_DONE(a) {
    const cal = G(this); if (['none', 'home'].includes(cal.step)) throw new Error(this.word('No calibration is waiting for this answer', 'No calibration waits for this answer'));
    this._CAL_FREE(a);
    if (cal.step !== 'docks') { this.keep('calibrate_screws', 0); return this._CAL_SHOW(); }
    await this.calStep('docks', async () => { this.keep('calibrate_screws', 0); await this.G28({ X: '', Y: '' }); });
    await this._CAL_NEXT();
  },
  // A tool in the head, and all three axes homed with it (_CAL_TOOL of the port): what was measured
  // before is saved with a restart of Klipper, and after that nothing is homed
  async calTool() { await this.G28({ X: '', Y: '' }); await this.pick(this.first(), true); await this.G28({ Z: '' }); },
  // 3 every tool fetched and put back once
  first() { return Math.max(0, this.o.indx_toolchanger.docks.findIndex(Boolean)); },
  async _CAL_TOOLS_FIRST(a) {
    await this.calStep('tools', async () => { await this.G28({ X: '', Y: '' }); await this.pick(this.first(), true); await this.pick(-1, true); }, a);
    this.calAsk('Did that go smoothly?', ['The tool should have come out and gone back in without a knock. If it did, the other tools will follow one at a time.'], ['No, redo docks|_CAL_GO STEP=docks|secondary'], ['Yes, continue|_CAL_TOOLS_REST|primary']);
  },
  async _CAL_TOOLS_REST(a) {
    await this.calStep('tools', async () => { const docks = this.o.indx_toolchanger.docks; for (let t = 0; t < docks.length; t++) if (docks[t] && t !== this.first()) { this.msg(`Tool ${t}`); await this.pick(t, true); } await this.pick(-1, true); }, a);
    await this._CAL_NEXT();
  },
  // 4 to 9
  async _CAL_HEIGHT_RUN(a) { await this.calStep('height', () => this.calTool(), a); await this._CAL_NEXT(); },
  async _CAL_SENSORS_RUN(a) { await this.calStep('sensors', () => this.INDX_FILAMENT_SENSOR_CALIBRATE({ FILAMENT: a.FILAMENT || '0' }), a); await this._CAL_NEXT(); },
  async _CAL_BIN_RUN(a) { await this.calStep('bin', async () => { await this.calTool(); await this.INDX_CLEANER_CALIBRATE({}); }, a); await this._CAL_NEXT(); },
  async _CAL_BED_RUN(a) {
    const bed = this.o.heater_bed, to = G(this).bed_temp;
    await this.calStep('bed', async () => { bed.target = to; try { await this.wait(8); } finally { bed.target = 0; } this.respond(say(`PID parameters: pid_Kp=58.437 pid_Ki=2.347 pid_Kd=363.769${'\nThe SAVE_CONFIG command will update the printer config file with these parameters and restart the printer.'}`)); this.pend('heater_bed', 'pid_kp', 58.437); }, a);
    await this._CAL_NEXT();
  },
  async _CAL_OFFSETS_RUN(a) { await this.calStep('offsets', async () => { await this.calTool(); await this.INDX_TOOL_OFFSET_CALIBRATE({ CLEAN: a.CLEAN || '0' }); }, a); await this._CAL_NEXT(); },
  async _CAL_SHAPER_RUN(a) { await this.calStep('shaper', async () => { await this.calTool(); await this.SHAPER_CALIBRATE({}); }, a); await this._CAL_NEXT(); },
});
