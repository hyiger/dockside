// The port after #251 of hyiger/dockside, for the simulated printer.  Written after hyiger/coreone-indx-klipper#414
// (the prints and their tools: ?port=414) and #415 (the docks, too: ?port=415), both merged on 2026-12-24, and
// #417 and #418 (loads, on top of both: ?port=next, with what else came until 2026-12-27), merged on 2026-12-25.  Dockside goes by the fields that are there, and by no
// version, so the printer without this file is the port before all of them.
//   #417 and #418:
//   - what a tool gets is noted when its load feeds, and not when it asks for the filament.  Aborted before that,
//     the load leaves the tool as it was: its material, its spool, and that filament was taken out of it
//   - the offer to load asks for vendor and color too, if its own button was pressed (CHOOSE=1), with the spools
//     that Filament DB gave the printer.  LOAD_FILAMENT SPOOL=<id> loads one of those
//   #423, only with ?reader=1:
//   - a spool that is held to the NFC reader is in printer.filament_stock.scan, with a number.  The offer to load
//     says what it is, and its Load is held (_AUTOLOAD_SPOOL SCAN=).  A scan does nothing by itself
//   #451, also with ?reader=1, merged on 2026-12-26:
//   - a tag gets its number when it is read (scan.last), and its scan comes with that number once it is known which
//     spool that is.  The offer to load takes only what was read since it came up
//   #427 to #435, merged on 2026-12-25:
//   - a pause notes the tool that the print goes on with (pause_resume.paused_tool; -1: an empty head).  RESUME is
//     refused with another one in the head, or with none, and a print that had none goes on without
//   - the small fan of the printhead is watched (indx_heatbreak_fan): a print pauses for it and asks, and without a
//     print the nozzle goes off
//   - many refusals have other words (newWords, see word in printer.js), and nothing goes down to the bed while a print is paused.
//     What the port had before #414, and only ?port=old has not: nothing moves the head while something waits for a hand (gate), and
//     the buttons of a cold pull, a calibration and a filament change of a print carry the number of their question
//   - the last question of a load can be aborted, too, and M600 asks the last question of a change again, when what came after it has failed
//   #453:
//   - SCREEN_FEED says how far it goes at most (max_push, max_pull) and pulls up to 60 mm back at a time.  Filament
//     that is 55 mm back from the nozzle, in one pull or in several, is unloaded: the tool is empty then
//   - [indx_auto_retract] says how far the filament of each tool is back at least (back_at_least, in mm), also what it
//     pulled back by itself after a print.  A load, an unload and a print begin that anew, another material doesn't
//   For hyiger/dockside#251, in the port by 2026-12-27: SCREEN_LIVE_Z sets the nozzle height of the print that runs, within its
//     limits (max_down, max_up), and it is 0 again for the next one.  LOAD_ALL and CHANGE_ALL take a material for each
//     tool (FILAMENTS=), and the row says that it can (_FILAMENT_QUEUE.per_tool)
//   #468, #470 and #472, merged by 2026-12-27:
//   - PAUSE, RESUME and CANCEL_PRINT, sent alone, are for the print that there was when they came, or for the one that
//     JOB=<n> names.  What waits for its turn is said (pause_resume.cancel_job, pause_job), and a cancel ends a wait
//     for a temperature
//   - what the printer looks for in the moment in which it runs a command (_SCREEN_CHECK.covers): M600 JOB=<n> and
//     EXCLUDE_OBJECT NAME= JOB=<n> do nothing in another print.  M600 CHANGE=<n> goes on with that change, and begins
//     none.  With JOB the last object of a print can't be skipped
//   #467, #469 and #474, merged by 2026-12-27:
//   - the other fans of a print are watched (indx_fan_watch), and it is said when one stands still.  The print goes on
//   - a print pauses when the waste bin is full (indx_waste_bin.asking, WASTEBIN PAUSE=0 turns it off), and the answer
//     to that question goes on with it
//   - no delayed print is taken, or begun, while the dock screws are tight
//   #488 to #491, of 2026-12-27:
//   - PAUSE and CANCEL_PRINT of a print that comes to its end just then leave it finished, and no pause behind it
//   - the question about a tool change that failed begins at another number after each start of Klipper
//   - a delayed print starts with its own tools or not at all: INDX_TOOL_MAPPING RESTORE= and DROP= take its ID, and
//     KEEP=1 without one leaves it.  What would stop it is said before anybody clears the plate
//   #473, merged by 2026-12-27:
//   - a tool change of a print that fails pauses it, asks, and waits (indx_toolchanger.change_due).  Until it is
//     repeated (INDX_RETRY_CHANGE) or the print is over, nothing else resumes it or fetches a tool
//   #585 to #590, merged on 2026-12-31: only with ?port=back, the newest, on top of ?port=fan
//   - an offer to load that something else has covered before anybody answered comes back, with its number, once the
//     printer is free (#585)
//   - a letter behind the name of a preset makes it another material (PCTG, PETGCF), which has no temperatures (#585)
//   - a heater test that is refused is kept as skipped, with the reason (#586)
//   - a chamber sensor that says 0 has no reading, and the temperature that counts is corrected for the bed (#588)
//   - filament that leaves its sensor in a print or a load counts for its tool when it comes back, and not before.  M600 notes
//     its tool as out before it pulls the filament back, and not at its question (#590)
//   #415:
//   - the tool changer knows in which dock the head was put by hand (head_in_dock), over a restart too, and
//     homes, fetches and prints nothing until that dock is measured or somebody says that the head is out
//     (INDX_DOCK_ASIDE).  The setup of the printer goes by that as well, and saves no note of its own
//   - INDX_DOCK_ACCEPT, _ABORT and _ASIDE take DOCK=<n>, and do nothing for another one.  A head that the motors
//     hold was not moved by a hand: they go off, and the same question waits
//   #414:
//   - which tool does the work of which is of one print (indx_tool_mapping.job), and ends with it.  A delayed
//     one takes it along: another print that starts before has none of it
//   - PRINT_AFTER AFTER=<id> replaces nothing
import { FILES, ALIASES, variant } from './data.js';

const say = (t) => `// ${t}`, err = (t) => `!! ${t}`;
// In the port since 2026-12-28 (NEEDS.md, items 44 to 48), only with ?port=needs
const NEEDS = ['print_check', 'live_z_from', 'feed_max_back', 'join_material', 'change_ask'];
// In the port since later that day (#509 to #511; NEEDS.md, items 49 to 52), on top of those: only with ?port=asks
const ASKS = ['jobs', 'pause', 'tool_record', 'file'];
// In the port since 2026-12-29 (#523), only with ?port=fan, on top of those (NEEDS.md, items 53 and 54): a RESUME that is refused while the heat break fan is
// known to stand still, and what is for a tool with the nozzle that somebody saw
const FAN0 = ['tool_nozzle', 'resume_fan'];
const PRINTS = 'not while a print is running or paused';
const WAITS = (n) => `he head may still be in dock ${n}. Push it straight out of the dock and to the middle of the bed, then run INDX_DOCK_ASIDE`;

// (now, and each time that Klipper starts and makes its status anew)
function onBoot(sim, f) { const before = sim.boot.bind(sim); sim.boot = () => { before(); f(); }; f(); }
export function next(sim, docks = true, loads = false, needs = false, asks = false, fans = false, later = false) {
  // #588: a chamber sensor that says 0 has no reading, as one of a board that doesn't answer.  And under a bed that is hotter the chamber counts
  // as some degrees warmer than its thermistor reads (corrected_temperature in chamber_cooling.py)
  if (later) {
    const reads = () => sim.o['temperature_sensor chamber'].temperature, now = sim.airNow, says = sim.airSays, lost = sim.airLost;
    sim.airNow = () => { const t = reads() ? now.call(sim) : null, bed = sim.o.heater_bed.temperature; return t === null || bed <= t || t <= 20 ? t : +(t + 6 / (100 * Math.sqrt(40)) * (bed - t) * Math.sqrt(t - 20)).toFixed(2); };
    sim.airSays = (t) => `${says(t)}${Math.round(reads()) !== Math.round(t) ? ` (the thermistor reads ${Math.round(reads())}C)` : ''}`;
    sim.airLost = (age) => (reads() ? lost(age) : `The chamber sensor has given no reading for ${Math.round(age)} seconds (is its thermistor plugged in?)`);
  }
  const of = Object.getPrototypeOf(sim), was = (k, ...a) => of[k].apply(sim, a), tc = () => sim.o.indx_toolchanger, map = () => sim.o.indx_tool_mapping;
  let dock = null, prints = 0;
  const put = (n) => { dock = n; tc().head_in_dock = n; };
  const free = () => { if (dock !== null) throw new Error(`T${WAITS(dock)}`); };
  const plain = () => ({ enabled: false, gcode_to_tool: map().gcode_to_tool.map((_, i) => i), joins: [] });
  const drop = () => { sim.kept = null; Object.assign(map(), { kept: false, kept_id: null, kept_tools: null, kept_joins: null }); };
  const lf = () => sim.o['gcode_macro LOAD_FILAMENT'], offer = () => sim.o['gcode_macro AUTOLOAD'];
  if (docks) sim.counts = []; if (loads) sim.newWords = true;
  // (a name that goes on with a letter is another material, here as for a load: PCTG had the temperatures of PC)
  if (later) sim.begins = variant;
  let asked = -1, scanned = null;   // the tool that the offer to load asks about, and what says which spool was held to the reader for it
  const back = Array(sim.tools).fill(0);   // (kept over a restart)
  const left = new Set();   // the tools whose filament has left the sensor and isn't back
  let listed = () => [];   // the spools that Filament DB has given the printer.  (No page is told of the list: it is asked for)
  const none = () => ({ number: 0, last: 0, match: null, problem: null, spool: null, loadable: false });
  const fields = () => { if (docks) sim.counts = []; if (loads) sim.o.filament_stock = Object.defineProperty({ reader: !!sim.reader, scan: none() }, 'spools', { get: () => listed() }); if (loads && sim.reader) offer().scan = 0; if (loads) sim.o['gcode_macro SCREEN_FEED'] = { max_push: 10, max_pull: 60 }; if (loads) sim.o['gcode_macro SCREEN_LIVE_Z'] = { max_down: .5, max_up: 1 }; if (loads) sim.o['gcode_macro _FILAMENT_QUEUE'].per_tool = true; if (loads) sim.o['gcode_macro _SCREEN_CHECK'] = { covers: ['job', 'change', 'last_object', ...(needs ? NEEDS : []), ...(asks ? ASKS : []), ...(fans ? FAN0 : [])] }; if (loads) sim.o.indx_auto_retract = { back_at_least: back }; if (docks) tc().head_in_dock = dock; if (docks) lf().active = false; if (loads) Object.assign(lf(), { material: '', spool: {}, fed: false }); map().job = null; drop(); };
  // (what a print has is its own: from the file, not from a screen.  The simulated files send no commands)
  const notInPrint = (name) => { if (sim.occupied) throw new Error(`${name}: ${PRINTS}`); };
  const about = (a, n) => { if (a.DOCK !== undefined && +a.DOCK !== n) throw new Error(`Nothing was done. That was for dock ${a.DOCK}, but dock ${n} is the one waiting`); };
  const held = () => { const e = sim.o.stepper_enable.steppers; if (!e.stepper_x && !e.stepper_y) return false; was('xy', false); return true; };

  sim.boot = () => { was('boot'); fields(); };
  if (docks) {
    sim.screenCheck = (lost) => { was('screenCheck', lost); free(); };
    sim.handWaits = (again) => was('handWaits', again) || (dock === null || tc().calibrating != null ? '' : `t${WAITS(dock)}`);
    for (const k of ['G28', 'pick', 'SDCARD_PRINT_FILE', 'SETUP_PRINTER', '_SETUP_START', 'SELFTEST_PRINTER', '_ST_RUN']) sim[k] = async (...a) => { free(); return was(k, ...a); };
    sim.INDX_DOCK_CALIBRATE = async (a) => { free(); await was('INDX_DOCK_CALIBRATE', a); put(+a.DOCK); };
    sim.INDX_DOCK_ACCEPT = async (a = {}) => {
      const n = tc().calibrating; if (n === null) throw new Error('No dock is being calibrated. Start with INDX_DOCK_CALIBRATE');
      about(a, n); if (held()) throw new Error(`Dock ${n} wasn't measured. The X and Y motors were on, so the head couldn't be pushed. They're off now. Push the head into the dock until it stops, then run INDX_DOCK_ACCEPT`);
      // (for the tests: it did not get out of the dock)
      if (sim.stuck) { sim.stuck = false; tc().calibrating = null; tc().head_open = false; throw new Error('Move out of range'); }
      // (whatever is wrong with what was measured is found after the way out)
      try { await was('INDX_DOCK_ACCEPT', a); } catch (e) { if (e.constructor.name !== 'Stopped') put(null); throw e; } put(null);
    };
    sim.INDX_DOCK_ABORT = async (a = {}) => {
      const n = tc().calibrating; if (n === null) throw new Error('No dock is being calibrated');
      about(a, n); await was('INDX_DOCK_ABORT', a); sim.respond(say('Dock calibration canceled. The X and Y motors are off. Push the head out of the docks to the middle of the bed, then run INDX_DOCK_ASIDE. The printer won\'t home until you do.'));
    };
    sim.INDX_DOCK_ASIDE = async (a = {}) => {
      if (tc().calibrating != null) throw new Error(`Dock ${tc().calibrating} is being calibrated by hand. Run INDX_DOCK_ACCEPT or INDX_DOCK_ABORT first.`);
      if (dock === null) return sim.respond(say('As far as the printer knows, the head isn\'t in a dock'));
      about(a, dock); if (held()) throw new Error(`The X and Y motors were on, so the head couldn't be pushed out of dock ${dock}. They're off now. Push the head to the middle of the bed, then run INDX_DOCK_ASIDE`);
      put(null); sim.respond(say('The head is out of the docks. X and Y must be homed again.'));
    };
    // The setup of the printer
    sim.asideDue = () => dock !== null;
    sim.asideNote = (on) => (on || dock === null ? undefined : sim.INDX_DOCK_ASIDE());
    sim.outAlone = () => dock === null;
    sim.asideAnswer = () => [`It's in the middle|_CAL_CLOSE DOCK=${dock}|primary`];
    sim._CAL_CLOSE = async (a = {}) => {
      if (a.DOCK !== undefined) { if (+a.DOCK !== dock) throw new Error(`Nothing was done. The head isn't waiting in dock ${a.DOCK}.`); sim.ofAsk(a); await sim.INDX_DOCK_ASIDE(a); }
      was('_CAL_CLOSE', a);
    };
  }

  // (active: from its beginning to its end, also when it stops with an error.  Older than #415, and only here)
  if (docks) {
    sim.LOAD_FILAMENT = async (a) => { sim.refusePrint('LOAD_FILAMENT'); lf().active = true; return was('LOAD_FILAMENT', a); };
    for (const k of ['_LOAD_FILAMENT_DONE', '_LOAD_FILAMENT_ABORT']) sim[k] = async (a) => { sim.ofLoad(a); lf().active = false; return was(k, a); };
  }
  if (loads) {
    const { filaments } = sim.o, tools = () => sim.o.filaments, xy = () => /x/.test(sim.o.toolhead.homed_axes) && /y/.test(sim.o.toolhead.homed_axes);
    // (a tool whose filament was taken out: the next print does not say what is in it, until somebody does)
    sim.removed ||= filaments.loaded.map(() => false);
    const label = (x) => x.name.split(' ').filter((w) => w !== x.vendor && w !== x.type).join(' ') || x.name;
    const stock = (type) => (!sim.fdb?.on ? [] : sim.fdb.items.flatMap((x) => x.spools.map((r) => ({ spool_id: r.id, filament_id: x.id, type: x.type, vendor: x.vendor, name: x.name, color: x.color, left_g: r.left_g, label: label(x) }))))
      .filter((x) => !type || (x.type === type && !tools().slots?.some((y) => y?.spool_id === x.spool_id)));
    listed = stock; sim.notesLoad = () => {};
    const scan = () => sim.o.filament_stock?.scan || none();
    sim.LOAD_FILAMENT = async (a) => {
      if (a.SCAN !== undefined && (a.SCAN !== `${scan().number}` || !scan().spool)) throw new Error(`LOAD_FILAMENT SCAN=${a.SCAN}: that isn't the last spool that was scanned.`);
      const spool = a.SCAN !== undefined ? scan().spool : a.SPOOL === undefined ? null : stock().find((x) => x.spool_id === a.SPOOL), type = (a.FILAMENT || spool?.type || 'PLA').toUpperCase();
      if (a.SPOOL !== undefined && !spool) throw new Error(`LOAD_FILAMENT SPOOL=${a.SPOOL}: that spool isn't in the inventory. Leave out SPOOL to set only the material.`);
      if (a.SPOOL !== undefined && spool.type !== type) throw new Error(`LOAD_FILAMENT SPOOL=${a.SPOOL}: that spool is ${spool.type}, not ${type}`);
      sim.refusePrint('LOAD_FILAMENT'); Object.assign(lf(), { active: true, material: type, spool: spool || {}, fed: false, empty: tools().loaded[+a.TOOL] === '---' }); back[+a.TOOL] = 0;
      await was('LOAD_FILAMENT', { ...a, FILAMENT: type });
    };
    // (not when the feed is going to refuse: it feeds nothing then)
    sim.feeds = (l) => {
      if (!xy()) return; const f = tools(), { vendor, name, color, filament_id, spool_id } = l.spool; l.fed = true;
      f.loaded[l.tool] = l.material; sim.removed[l.tool] = false; if (!sim.hasSlots) return;
      f.slots[l.tool] = null; sim.slots(); if (spool_id || vendor || name || color) Object.assign(f.slots[l.tool], { vendor: vendor || null, name: name || null, color: color || null, filament_id: filament_id || null, spool_id: spool_id || null }); sim.slots();
    };
    sim.feed = async (t) => { if (!xy()) throw new Error('X and Y are no longer homed because the prompt was open too long. Start LOAD_FILAMENT again.'); return was('feed', t); };
    sim._LOAD_FILAMENT_ABORT = async (a) => {
      const l = lf(); sim.ofLoad(a); if (!l.active) return was('_LOAD_FILAMENT_ABORT', a);
      sim.end(); Object.assign(l, { waiting: false, check: false, active: false }); sim.o['gcode_macro _FILAMENT_QUEUE'].loads = [];
      // (what was fed is somewhere in the tool.  One that had none before has none now)
      const none = l.fed && l.empty && !sim.occupied; if (none) sim.CLEAR_FILAMENT({ TOOL: `${l.tool}` });
      const has = none ? `The tool is recorded as empty, as it was before the load. If filament is stuck in it, run UNLOAD_FILAMENT TOOL=${l.tool}.` : l.fed ? `The tool is now recorded as loaded. If it's empty, run CLEAR_FILAMENT TOOL=${l.tool}.` : "No filament was fed, so the tool's recorded filament hasn't changed.";
      if (sim.occupied) return sim.respond(`echo: The load of tool ${l.tool} has ended. A print is active, so its heaters were left alone. ${has}`);
      sim.o.extruder.target = 0; sim.msg(); sim.respond(`echo: Load aborted. Tool ${l.tool} goes back into its dock. ${has}`); if (xy()) await sim.dock();
    };
    // (all of a row is looked at before anything moves)
    const own = (cmd, a) => {
      if (a.FILAMENTS === undefined && a.SPOOLS === undefined) return null; const ts = (a.TOOLS || '').split(',').filter(Boolean), ids = (a.SPOOLS ?? '').split(','), xs = a.FILAMENTS === undefined ? ts.map(() => a.FILAMENT) : a.FILAMENTS.split(',');
      if (!ts.length || xs.length !== ts.length || (a.SPOOLS !== undefined && ids.length !== ts.length)) throw new Error(`${cmd}: ${xs.length !== ts.length ? 'FILAMENTS' : 'SPOOLS'} needs one entry for each tool in TOOLS, separated by commas. Leave an entry empty to skip it.`);
      ids.forEach((id, i) => {
        const x = stock().find((y) => y.spool_id === id); if (!id) return;
        if (ids.indexOf(id) !== i) throw new Error(`${cmd}: spool ${id} is listed for two tools.`);
        if (!x) throw new Error(`${cmd}: spool ${id} (tool ${ts[i]}) isn't in the inventory. Leave its entry empty to set only the material.`);
        if (x.type !== xs[i]) throw new Error(`${cmd}: spool ${id} (tool ${ts[i]}) is ${x.type}, not ${xs[i]}`);
      });
      xs.forEach((x) => { if (!sim.temps(x)) throw new Error(`${cmd} FILAMENTS=${a.FILAMENTS}: ${x} isn't a known material`); });
      return ts.map((t, i) => `TOOL=${t} FILAMENT=${xs[i]}${ids[i] ? ` SPOOL=${ids[i]}` : ''}`);
    };
    // (a spool that has left the list while the row waited: the tool is loaded without it)
    sim.next = async () => {
      const q = sim.o['gcode_macro _FILAMENT_QUEUE'], [args, id] = (q.loads[0] || '').split(' SPOOL='), x = id && stock().find((y) => y.spool_id === id);
      if (id && !(x && args.endsWith(`FILAMENT=${x.type}`))) { q.loads = [args, ...q.loads.slice(1)]; sim.respond(`echo: Spool ${id} is no longer in the inventory with this material. The tool is loaded without a spool.`); }
      return was('next');
    };
    sim.LOAD_ALL = async (a) => { const list = own('LOAD_ALL', a); if (!list) return was('LOAD_ALL', a); sim.o['gcode_macro _FILAMENT_QUEUE'].loads = list; await sim.next(); };
    sim.CHANGE_ALL = async (a) => { const list = own('CHANGE_ALL', a); await was('CHANGE_ALL', a); if (list) sim.o['gcode_macro _FILAMENT_QUEUE'].loads = list; };
    sim.SCREEN_LIVE_Z = async (a) => {
      const z = +a.Z, m = sim.o['gcode_macro SCREEN_LIVE_Z'];
      if (a.Z === undefined || !Number.isFinite(z) || z < -m.max_down || z > m.max_up) throw new Error(`SCREEN_LIVE_Z needs Z=<mm> from ${(-m.max_down).toFixed(2)} to ${m.max_up.toFixed(2)}. Below 0 the nozzle is closer to the bed.`);
      if (a.JOB !== undefined && +a.JOB !== tc().job) throw new Error('That print is over, so the nozzle height wasn\'t changed');
      sim.changerJob(); if (tc().job_state === 'paused') throw new Error('You can\'t change the nozzle height while the print is paused. Resume it first.');
      if (tc().job_state !== 'printing') throw new Error('The nozzle height can only be changed during a print');
      const at = sim.o.gcode_move.homing_origin[2]; if (needs && a.FROM !== undefined && !(Math.abs(+a.FROM - at) <= .001)) throw new Error(`The nozzle height has changed since. It's ${at.toFixed(3)} mm now, so nothing was changed`);
      await sim.SET_GCODE_OFFSET({ Z: `${z}` });
    };
    sim.SCREEN_FEED = async (a) => {
      const mm = +a.LENGTH, n = +a.TOOL, m = sim.o['gcode_macro SCREEN_FEED'];
      if (!m.max_pull) return was('SCREEN_FEED', a); sim.looks();
      if (!mm || mm > m.max_push || mm < -m.max_pull) throw new Error(`SCREEN_FEED needs TOOL=<n> and LENGTH=<mm>: at most ${m.max_push} mm to push. Use a negative length to pull, at most ${m.max_pull} mm.`);
      // (what is refused moves nothing.  The count goes with the start of the move)
      sim.feedCheck = () => {
        if (!needs || mm >= 0 || a.MAX_BACK === undefined || tools().loaded[n] === '---') return; const most = a.MAX_BACK === '' ? NaN : +a.MAX_BACK;
        if (!(most >= 0 && most <= 9999)) throw new Error('SCREEN_FEED: MAX_BACK needs a length in mm. Nothing was moved.');
        if (!(back[n] - mm <= most + .0005)) throw new Error(`SCREEN_FEED: this would pull the filament ${Number.isFinite(back[n]) ? `${(back[n] - mm).toFixed(1)} mm` : 'an unknown length'} back from the nozzle, and more than ${most} mm can unload the tool. Nothing was moved.`);
      };
      await was('SCREEN_FEED', { ...a, LENGTH: Math.sign(mm) / 1000 }); back[n] = Math.max(0, back[n] - mm); sim.publish();
      sim.msg(mm < 0 ? 'Pulling back' : 'Pushing'); await sim.wait(Math.abs(mm) / (mm < -10 ? 10 : 5)); sim.msg();
      if (mm > 0 || back[n] < 55) return;
      if (tools().loaded[n] !== '---') sim.CLEAR_FILAMENT({ TOOL: `${n}` }), sim.respond(say(`The filament of tool ${n} is ${Math.round(back[n])} mm back from the nozzle, so the tool is now recorded as empty. Pull the filament out of the tool by hand.`)); back[n] = 0;
    };
    sim.CLEAR_FILAMENT = (a) => { was('CLEAR_FILAMENT', a); sim.removed[a.TOOL === undefined ? tc().tool : +a.TOOL] = false; };
    sim.UNLOAD_FILAMENT = async (a) => { await was('UNLOAD_FILAMENT', a); back[+a.TOOL] = 0; };
    // The printer's own questions after its offer
    sim.choose = ' CHOOSE=1';
    const taken = () => { asked = -1; sim.end(); }, offered = (a) => {
      const t = +a.TOOL; if (!sim.offerIs(a)) throw new Error(`That prompt to load tool ${t} has expired. To load the tool, run LOAD_FILAMENT TOOL=${t}`);
      sim.offerFree(t);
      if (!sim.o.indx_filament_sensors.filament_detected[t]) throw new Error(`That prompt to load tool ${t} has expired because its sensor no longer sees filament. To load the tool, run LOAD_FILAMENT TOOL=${t}`);
      if (tools().loaded[t] !== '---') throw new Error(`That prompt to load tool ${t} has expired because the tool now has ${tools().loaded[t]}`);
    };
    sim._AUTOLOAD_LOAD = async (a) => {
      offered(a); if (a.CHOOSE === '1' && stock(a.FILAMENT).length) return sim._AUTOLOAD_SPOOL({ TOOL: a.TOOL, FILAMENT: a.FILAMENT, OFFER: sim.offer });
      taken(); await sim.LOAD_FILAMENT({ TOOL: a.TOOL, FILAMENT: a.FILAMENT });
    };
    sim._AUTOLOAD_SPOOL = async (a) => {
      const t = +a.TOOL, type = a.FILAMENT, some = stock(type), key = (x) => x.vendor.toLowerCase().replace(/\W+/g, '_'), of = `_AUTOLOAD_SPOOL TOOL=${t} OFFER=${sim.offer}`; offered(a);
      if (!type) return sim.offers(t);
      if (a.SCAN !== undefined) {
        const { number, spool } = scan(), at = spool?.spool_id ? tools().slots.findIndex((y) => y?.spool_id === spool.spool_id) : -1;
        if (a.SCAN !== `${number}` || !spool) throw new Error(`Tool ${t} wasn't loaded because another tag has been scanned since then. Check the prompt and try again.`);
        if (at >= 0) throw new Error(`Tool ${t} wasn't loaded because that spool is now in tool ${at}`);
        taken(); return sim.LOAD_FILAMENT({ TOOL: a.TOOL, FILAMENT: type, SCAN: a.SCAN });
      }
      if (a.SPOOL !== undefined) {
        if (a.SPOOL !== 'none' && !some.some((x) => x.spool_id === a.SPOOL)) throw new Error(`Tool ${t} wasn't loaded because that spool is no longer in the inventory, or another tool has it now. Go back and choose again.`);
        taken(); return sim.LOAD_FILAMENT({ TOOL: a.TOOL, FILAMENT: type, ...(a.SPOOL === 'none' ? {} : { SPOOL: a.SPOOL }) });
      }
      const vendors = [...new Set(some.map(key))], one = vendors.length === 1, mine = one || a.VENDOR ? some.filter((x) => key(x) === (a.VENDOR ?? vendors[0])) : [], twice = (x) => mine.filter((y) => y.label === x.label).length > 1;
      const list = mine.length ? mine.map((x) => `${x.label}${twice(x) && x.left_g !== null ? ` ${x.left_g} g` : ''}|${of} FILAMENT=${type} SPOOL=${x.spool_id}|primary`) : vendors.map((v) => `${some.find((x) => key(x) === v).vendor}|${of} FILAMENT=${type} VENDOR=${v}|primary`);
      sim.prompt(`${type} in tool ${t}`, [mine.length ? `Which ${mine[0].vendor} ${type} is it?` : `What brand is the ${type}?`], [`Not listed|${of} FILAMENT=${type} SPOOL=none|secondary`, `Back|${of}${mine.length && !one ? ` FILAMENT=${type}` : ''}|secondary`, `Not now|_AUTOLOAD_DISMISS TOOL=${t} OFFER=${sim.offer}|secondary`], list);
    };
  }

  // (also after a restart, which makes every status anew)
  const there = (f) => FILES.some((x) => x.path === f) || !!sim.also?.includes(f);   // (also: files that a test has put into the list)
  // (a question about a tool change has a number of its own: each start of Klipper begins at another one)
  let lastNo = null; const changeNo = () => { lastNo ??= 1e9 + Math.floor(Math.random() * (1e12 - 1e9)); return ++lastNo; };
  const eachBoot = (f) => onBoot(sim, f);
  // The tool of a pause
  const alsoOn = (names, first) => { for (const k of names) { const before = Object.hasOwn(sim, k) ? sim[k] : (...a) => was(k, ...a); sim[k] = async (...a) => { first(k); return before(...a); }; } };
  if (loads) {
    const pr = () => sim.o.pause_resume, lost = () => /T(\d+)$/.exec(tc().notice || '')?.[1], pick = (n) => `INDX_PICK_TOOL TOOL=${n}), then resume.`;
    sim.lastAbort = sim.goesOn600 = true;
    // (a nozzle that the print has lost: that one.  When nobody knows which it was, no tool is noted)
    const noted = () => (!sim.job || tc().state === 'unknown_nozzle' ? null : tc().tool >= 0 ? tc().tool : lost() !== undefined ? +lost() : tc().notice ? null : -1);
    // (and which tool of the file it did the work of)
    let due, does = -1; const looks = () => Object.defineProperty(pr(), 'paused_tool', { enumerable: true, configurable: true, get() { if (!this.is_paused) due = undefined; else if (due === undefined) { due = noted(); does = due >= 0 ? map().gcode_to_tool.indexOf(due) : -1; } return this.is_paused ? due : null; } });
    eachBoot(looks);
    sim.PAUSE = async (a) => { const done = was('PAUSE', a); void pr().paused_tool; return done; };   // (noted at once)
    // (what is in the next tool, asked after its nozzle.  A sensor that is off, or that has no reading, says nothing.  Two names
    // of one material are the same as long as the printer has the same temperatures for both)
    const alike = (a, b) => a === b || ((ALIASES[a] || a) === (ALIASES[b] || b) && `${sim.temps(a)}` === `${sim.temps(b)}`);
    if (needs) sim.wrongFilament = (t, to) => {
      const s = sim.o.indx_filament_sensors, [had, has] = [t, to].map((n) => sim.o.filaments.loaded[n]);
      if ((s.state ?? 'ok') === 'ok' && s.enabled?.[to] !== false && s.filament_detected[to] === false && !['not_calibrated', 'not_connected'].includes(s.sensors?.[to])) return 'its sensor sees no filament';
      return had === '---' || has === '---' || alike(had, has) ? '' : `it has ${has}, and tool ${t} had ${had}`;
    };
    // (a spool join gives the paused print its other tool)
    sim.join = async (t) => {
      const done = was('join', t); due = undefined; await done;
    };
    sim.RESUME = async () => {
      const at = pr().paused_tool, n = tc().tool; if (!pr().is_paused || !sim.job) return was('RESUME');
      if (tc().state === 'unknown_nozzle') throw new Error("The printer doesn't know which nozzle is in the head. Run INDX_PARK_NOZZLE DOCK=<n> to park it in its dock (the printer checks that the dock is free first), or INDX_SET_TOOL TOOL=<n> to say which one it is.");
      if (n < 0 && at === null) throw new Error(`There's no tool in the head. Pick the tool that was printing (${pick('<n>')}`);
      if (n < 0 && at >= 0) throw new Error(`The print was paused with tool ${at}, and there's no tool in the head. Make sure the nozzle is in dock ${at}, pick tool ${at} (${pick(at)}`);
      if (sim.waits600()) throw new Error(`Cannot resume the print: ${sim.waits600()}.`);
      if (n >= 0 && at !== null && at >= 0 && at !== n && map().gcode_to_tool[does] !== n) throw new Error(`The print was paused with tool ${at}, and tool ${n} is in the head. Pick tool ${at} (${pick(at)}`);
      if (n >= 0) return was('RESUME');
      await sim.wait(.8); pr().is_paused = false; sim.o.print_stats.state = 'printing'; return undefined;   // (its next T<n> picks a tool)
    };
    // (for the tests: what comes after the last button of the change fails, in the bin or 'out' of it)
    sim._PRINT_CHANGE_RESUME = async (a) => { const at = sim.fails; if (!at) return was('_PRINT_CHANGE_RESUME', a); sim.fails = false; const m = sim.o['gcode_macro M600']; sim.end(); m.step = 'resuming'; await sim.wait(.5); if (at === 'out') sim.o.indx_nozzle_cleaner.in_cleaner = false; throw new Error('Move out of range: 252.000 -20.500 14.200 [0.000]'); };
    sim.SCREEN_PICK = async (a) => { if (tc().tool < 0 && sim.waits600()) throw new Error(`SCREEN_PICK: ${sim.waits600()}.`); return was('SCREEN_PICK', a); };
  }

  // What is for one print, one change or one of several objects: looked at as the command runs (_SCREEN_CHECK.covers)
  if (loads) {
    const m6 = () => sim.o['gcode_macro M600'], mine = () => { const m = m6(), pr = sim.o.pause_resume; return pr.is_paused && !!m.step && m.pause === pr.pause_count && m.job === tc().job; };
    eachBoot(() => { m6().change = 0; });
    // (a script with nothing else in it.  In any other one the macros don't look at JOB)
    // (rests: the number of the pause that this print is in, or null)
    const rests = () => { sim.changerJob(); return asks && tc().job_state === 'paused' ? tc().pause : null; };
    const SENT = /^\s*(CANCEL_PRINT|PAUSE|RESUME)(?:\s+JOB=(\d+))?(?:\s+PAUSE=(\d+))?(?:\s+FAN=(\S+))?\s*$/i, DONE = { CANCEL_PRINT: 'canceled', PAUSE: 'paused', RESUME: 'resumed' }, now = () => { sim.changerJob(); return tc().job_state === 'none' ? null : tc().job; };
    let sent = [], cancels = false;
    const tell = () => { const of = (k) => sent.find((x) => x.k === k)?.job ?? null; Object.assign(sim.o.pause_resume, { cancel_job: of('CANCEL_PRINT'), pause_job: of('PAUSE') }); }, waiting = () => !cancels && now() !== null && sent.some((x) => x.k === 'CANCEL_PRINT' && x.job === now());
    eachBoot(() => { sent = []; tell(); });
    sim.script = (text) => {
      const bad = /^\s*(CANCEL_PRINT|PAUSE|RESUME)\b[^\n]*?\bJOB=(?!\d+(?:\s|;|$))/i.exec(text); if (bad && sim.o.webhooks.state === 'ready') { const k = bad[1].toUpperCase(), e = `${k}: JOB has to be a whole number. No print was ${DONE[k]}.`; sim.respond(err(e)); return Promise.reject(new Error(e)); }
      if (asks && /^\s*RESUME\b[^\n]*?\bPAUSE=(?!\d+(?:\s|;|$))/i.test(text) && sim.o.webhooks.state === 'ready') { const e = 'RESUME: PAUSE has to be a whole number. No print was resumed.'; sim.respond(err(e)); return Promise.reject(new Error(e)); }
      const m = SENT.exec(text.replace(/\s*;[^\n]*$/, '')); if (!m || sim.o.webhooks.state !== 'ready') return was('script', text);
      const x = { text, k: m[1].toUpperCase(), job: m[2] === undefined ? now() : +m[2] };
      // (one that names no pause is for the one that there is as it comes, or that a PAUSE before it is about to begin)
      x.pause = x.k !== 'RESUME' ? null : m[3] !== undefined ? +m[3] : sent.some((y) => y.k === 'PAUSE') ? null : rests(); x.fan = fans && x.k === 'RESUME' ? m[4] : undefined; sent.push(x); tell(); return was('script', text);
    };
    sim.run = async (line) => {
      const x = sent[0]?.text === line ? sent[0] : null; if (!x) return was('run', line);
      const at = now(), how = DONE[x.k]; sent = sent.filter((y) => y !== x); tell();
      if (x.job !== at) { if (at === null) return sim.respond(say(`That print is already over, so it wasn't ${how}`)); throw new Error(`Another print has started since, so it wasn't ${how}. Try again if you mean this one`); }
      if (x.k !== 'CANCEL_PRINT' && waiting()) return sim.respond(say(`The print is being canceled, so it wasn't ${how}`));
      if (asks && x.pause !== null && x.pause !== rests() && (rests() !== null || sim.o.pause_resume.is_paused)) throw new Error(`The print went on and was paused again since, so it wasn't ${how}. Try again if you mean this pause`);
      if (x.fan !== undefined && x.fan !== '0') throw new Error('RESUME: FAN has to be 0. No print was resumed.');
      if (x.fan === '0' && sim.o.indx_heatbreak_fan?.stalled) throw new Error("The heat break fan isn't turning, so the print wasn't resumed. Check the fan first");
      if (sim.endsNow && sim.job && x.k !== 'RESUME') { sim.endsNow = false; sim.finish('complete'); const e = `That print is already over, so it wasn't ${how}`; if (x.k === 'PAUSE') throw new Error(e); return sim.respond(say(e)); }   // (the file comes to its end in that moment)
      cancels = x.k === 'CANCEL_PRINT'; try { return await sim[x.k]({}); } finally { cancels = false; }
    };
    // (that somebody has asked for it is no error, and the console has none)
    sim.heat = async (t) => { sim.o.extruder.target = t; if (tc().tool >= 0) tc().targets[tc().tool] = t; await sim.until(() => waiting() || sim.tooWarm() || sim.o.extruder.temperature >= t - 1.5); if (waiting()) throw Object.assign(new Error('Print canceled during heat wait'), { asked: true }); };
    const skip = Object.hasOwn(sim, 'EXCLUDE_OBJECT') ? sim.EXCLUDE_OBJECT : (a) => was('EXCLUDE_OBJECT', a);
    sim.EXCLUDE_OBJECT = async (a) => {
      if (a.JOB !== undefined) {
        const e = sim.o.exclude_object, all = e.objects.map((x) => x.name); if (+a.JOB !== now()) throw new Error('That print is already over, so nothing was changed');
        if (!all.includes(a.NAME)) throw new Error(`This print has no object ${a.NAME}, so no object was skipped`);
        if (!all.some((x) => x !== a.NAME && !e.excluded_objects.includes(x))) throw new Error(`${a.NAME} is the last object of this print, so it wasn't skipped. Cancel the print instead`);
      }
      return skip(a);
    };
    const m600 = Object.hasOwn(sim, 'M600') ? sim.M600 : (a) => was('M600', a);
    sim.M600 = async (a = {}) => {
      if (a.JOB !== undefined && now() !== null && +a.JOB !== now()) throw new Error('M600: the print that this was for is over. No filament was changed.');
      if (a.CHANGE !== undefined && now() !== null && !(mine() && +a.CHANGE === m6().change)) throw new Error('M600: the filament change that this was for is over. No filament was changed.');
      if (!mine()) m6().change++; return m600(a);
    };
    // (the first line of a script: what comes after it runs only for this print, and only as it stands then)
    const stands = () => { sim.changerJob(); const state = tc().job_state, is = state === 'none' ? 'NONE' : sim.o.pause_resume.is_paused && !sim.left ? 'PAUSE' : sim.o.print_stats.state === 'paused' ? 'M25' : 'PRINTING';
      return { state, is, says: { PAUSE: 'The print is paused with PAUSE now', M25: 'The print is paused with M25 now', PRINTING: state === 'printing' ? "The print isn't paused anymore" : 'The print is paused by the computer that sends it', NONE: 'No print is running or paused' }[is] }; };
    sim.stands = stands;
    // (what the printer refuses of a file, and of a pause.  a: with it somebody has sent it, and it is no step of something else)
    if (needs) {
      const PAUSED = () => sim.o.pause_resume.is_paused, state = () => sim.o.print_stats.state, pause = sim.PAUSE.bind(sim), starts = Object.hasOwn(sim, 'SDCARD_PRINT_FILE') ? sim.SDCARD_PRINT_FILE : (a) => was('SDCARD_PRINT_FILE', a);
      sim.PAUSE = async (a) => { if (sim.left) sim.left = sim.o.pause_resume.is_paused = false; if (PAUSED()) { if (a) throw new Error(mine() && sim.o.indx_nozzle_cleaner.in_cleaner ? 'The filament change is waiting for an answer, with the nozzle in the waste bin. Answer its prompt (M600 shows it again).' : 'The print is already paused'); return; } return pause(a); };
      let place = -1; sim.M25 = async (a) => { await was('M25', a); if (sim.job && !PAUSED()) place = tc().tool; };
      sim.M24 = async (a) => { if (sim.job && !PAUSED() && state() === 'paused' && place >= 0 && tc().tool !== place) throw new Error(`The print was paused with tool ${place}, and ${tc().tool < 0 ? `there's no tool in the head. Make sure the nozzle is in dock ${place}, pick tool` : `tool ${tc().tool} is in the head. Pick tool`} ${place} (INDX_PICK_TOOL TOOL=${place}), then resume.`); if (sim.job && PAUSED()) throw new Error('The print was paused with PAUSE. Run RESUME to continue it from where it stopped.'); if (sim.job && state() === 'printing') throw new Error('SD busy'); if (!PAUSED()) return was('M24', a); };
      sim.SDCARD_PRINT_FILE = async (a) => { if (sim.job && state() === 'paused') throw new Error("Cannot load a file while the previous print is in state 'paused'. Use CANCEL_PRINT first."); if (!sim.job && PAUSED()) throw new Error('Cannot start an SD print while Klipper is paused. Run CANCEL_PRINT or CLEAR_PAUSE to end the pause.'); return starts(a); };
    }
    if (needs) sim._PRINT_CHECK = (a) => {
      const no = (why) => { throw new Error(`${why}, so nothing was done`); }, { state, is, says } = stands(), job = state === 'none' ? null : tc().job;
      if (/^none$/i.test(a.JOB)) { if (job !== null) no('A print has started since'); }
      else if (a.JOB !== undefined) { if (job === null) no('That print is already over'); if (a.JOB !== `${job}`) no('Another print has started since'); if (waiting()) no('The print is being canceled'); }
      if (a.STATE !== undefined && !a.STATE.toUpperCase().replace(/ /g, '').split(',').includes(is)) no(says);
      if (a.FAN !== undefined && a.FAN !== '0') throw new Error('_PRINT_CHECK: FAN has to be 0. Nothing was done.');
      if (a.FAN === '0' && sim.o.indx_heatbreak_fan?.stalled) throw new Error("The heat break fan isn't turning, so nothing was done. Check the fan first");
    };
  }

  // The other fans of a print (one after the other with each press, and then all of them turn), and the full bin
  if (loads) {
    const FAN = { print: "The print fan isn't turning. The print continues, but the plastic isn't cooled.", dock: "The dock fan isn't turning. The print continues, but the tools in the docks aren't cooled.", chamber: "A chamber fan isn't turning. The print continues, but the chamber may get too warm.", filter: "The filter fan isn't turning. The print continues, but the chamber air isn't filtered." };
    let bin = null; const ask = (on) => { sim.o.indx_waste_bin = { asking: on }; }, v = () => sim.o.save_variables.variables, FULL = 3000;
    eachBoot(() => { bin = null; ask(false); sim.o.indx_fan_watch = { fans: Object.keys(FAN), stopped: [] }; });
    sim.more = { ...sim.more, fans: () => { const w = sim.o.indx_fan_watch, k = w.fans[w.stopped.length]; if (sim.o.print_stats.state !== 'printing' || !k) { w.stopped = []; return; } w.stopped = [...w.stopped, k]; sim.respond(say(FAN[k])); } };
    const old = sim.scenarios.binfull; sim.scenarios = { ...sim.scenarios, binfull: async () => {
      if (sim.o.print_stats.state !== 'printing' || Number(v().wastebin_pause ?? 1) === 0) return old();
      sim.bin(FULL - v().wastebin_fill); await sim.script('PAUSE'); sim.offInPause(); const n = sim.question(); bin = { n, pauses: true };
      sim.prompt('The waste bin is full', [`The print is paused. By the printer's count, the bin is full (${FULL} of ${FULL} pellets).`, 'Empty the bin and put it back. The nozzle and the bed may still be hot. Take your hands out before you press a button: the nozzle heats up, then the head moves.', "Go on anyway continues without emptying it. This print won't pause for it again."],
        [`Emptied|_WASTEBIN_EMPTIED WARNING=${n}|primary`, `Go on anyway|_WASTEBIN_GO_ON WARNING=${n}|secondary`, ...(v().wastebin_capacity === undefined ? [`Extended bin|_WASTEBIN_EXTENDED WARNING=${n}|secondary`] : [])]);
      setTimeout(() => { if (bin?.n === n) ask(true); }, sim.binLate ?? 300);   // (the question comes first)
    } };
    const over = () => { if (bin?.pauses) { bin = null; ask(false); sim.end(); } };
    alsoOn(['RESUME', 'CANCEL_PRINT'], over);
    // (what it saw is over with each print, and with each pause that ends, whether or not that fan turns)
    const tick = sim.tick; let had = ''; sim.tick = function (d) { tick.call(this, d); const { state, job_count: n } = sim.o.print_stats, host = !!tc().host_print, rests = state === 'paused' || (host && sim.o.pause_resume.is_paused), now = [state, n, host, rests].join(), w = sim.o.indx_fan_watch; if (now !== had) { had = now; if (!rests && w?.stopped?.length) w.stopped = []; } };
    sim.WASTEBIN = async (a) => {
      if (a.PAUSE !== undefined && !/^[01]$/.test(a.PAUSE)) throw new Error(`WASTEBIN PAUSE=${a.PAUSE} isn't valid. Use 0 or 1.`); if (a.PAUSE !== undefined) sim.keep('wastebin_pause', +a.PAUSE);
      if (a.BIN === 'EXTENDED') sim.keep('wastebin_capacity', 9000); await was('WASTEBIN', a);
    };
    const answer = (then) => async (a) => { const here = bin?.pauses && +a.WARNING === bin.n; if (a.WARNING !== undefined && !here) throw new Error("This button belongs to an earlier warning, so nothing was done. Run WASTEBIN to see how full the bin is."); sim.end(); if (then) await sim.WASTEBIN(then); if (here) await sim.RESUME(); };
    Object.assign(sim, { _WASTEBIN_EMPTIED: answer({ EMPTIED: '1' }), _WASTEBIN_GO_ON: answer(null), _WASTEBIN_EXTENDED: answer({ BIN: 'EXTENDED' }) });
  }

  // A tool change of the print that failed.  sim.more.nopark and nopick: the head is out of the docks.  stuck: nobody knows
  // where it is.  (sim.failsAgain, for the tests: so does the next try, with the head 'out' or 'in' a dock)
  if (loads) {
    let due = null; const tell = () => { tc().change_due = due && { tool: due.to, dock: due.dock, kind: due.kind, number: due.number, motors_off: due.off }; };
    eachBoot(() => { due = null; tell(); });
    const what = () => `${due.to < 0 ? `tool ${due.dock} isn't parked yet` : `the change to tool ${due.to} isn't finished`}. Answer its prompt, or run INDX_RETRY_CHANGE to try it again`, waits = sim.handWaits; sim.handWaits = (again) => (due ? what() : waits(again));
    const c = (x) => sim.respond(say(`action:prompt_${x}`)), num = (a) => { if (!due || a.CHANGE === undefined || +a.CHANGE !== due.number) throw new Error("Nothing was done. That button belongs to an earlier question."); };
    sim._TOOL_CHANGE_ASK = async () => {
      if (!due) return sim.respond('echo: No tool change is waiting to be repeated.'); const { dock: n, kind, number, off } = due, park = kind === 'park';
      sim.prompt(`Tool ${n} wasn't ${park ? 'parked' : 'picked up'}`, off ? ["The print is paused. The printer doesn't know where the head is, so the X and Y motors are off. The nozzle may be hot.", 'If the head is in a dock, pull it straight out. Push it to the middle of the bed.', park ? `Check that dock ${n} is empty and clean.` : `Check that the nozzle of tool ${n} sits straight in dock ${n}.`, 'Keep your hands clear, then choose Head is out. The printer then homes and tries again.']
        : [park ? 'The print is paused. The head may still be holding the nozzle, which may be hot.' : `The print is paused. Check that the nozzle of tool ${n} sits straight in dock ${n}, all the way down, and that nothing is in its way.`, park ? `Check that dock ${n} is empty and clean. If the nozzle is loose or fell off, put it in dock ${n}.` : `If the nozzle fell off or hangs on the head, put it back in dock ${n}. It may be hot.`, 'Keep your hands clear, then choose Try again. The printer homes X and Y, repeats the tool change and continues the print.'],
      [`${off ? 'Head is out' : 'Try again'}|INDX_RETRY_CHANGE CHANGE=${number}|primary`, `Cancel print|_TOOL_CHANGE_CANCEL CHANGE=${number}|error`]);
    };
    sim._TOOL_CHANGE_CANCEL = async (a) => { num(a); if (a.SURE === '1') return sim.CANCEL_PRINT(); sim.prompt('Cancel the print?', ["You won't be able to continue it."], ['Keep print|_TOOL_CHANGE_ASK|primary', `Cancel print|_TOOL_CHANGE_CANCEL CHANGE=${due.number} SURE=1|error`]); };
    // (out of the docks and home, where that goes)
    const asks = async (off, still) => { tc().busy = !still; await sim.wait(1.5); tc().busy = false; if (!due) return; due.off = off; if (off) { put(due.dock); was('xy', false); sim.o.toolhead.homed_axes = 'z'; } else sim.o.toolhead.homed_axes = 'xyz'; due.number = loads ? changeNo() : sim.question(); tell(); await sim._TOOL_CHANGE_ASK(); };
    const fails = async (kind, off) => {
      const j = sim.job, u = j?.used; if (!j || sim.o.print_stats.state !== 'printing' || u.length < 2) return; const at = tc().tool, to = u[(u.indexOf(at) + 1) % u.length];
      due = { to, dock: kind === 'park' ? at : to, kind, number: 0, off: true }; tell(); if (kind === 'pick') sim.hold(-1); await sim.PAUSE(); await asks(off);
    };
    const line = (kind, off) => () => { const run = sim.mutex.then(() => fails(kind, off)); sim.mutex = run.catch(() => {}); return run; };
    sim.more = { ...sim.more, nopark: line('park', false), nopick: line('pick', false), stuck: line('park', true) };
    sim.INDX_RETRY_CHANGE = async (a = {}) => {
      if (!due) throw new Error('No tool change is waiting to be repeated'); if (a.CHANGE !== undefined && +a.CHANGE !== due.number) throw new Error("Nothing was done. That button belongs to an earlier question. Use the current prompt");
      // (only the question once more: nothing moves, and a dock that is not known any more stays that)
      if (needs && a.ASK !== undefined && !/^[01]$/.test(a.ASK)) throw new Error(`Error on 'INDX_RETRY_CHANGE CHANGE=${due.number} ASK=${a.ASK}': ${/^-?\d+$/.test(a.ASK) ? `ASK must have ${+a.ASK < 0 ? 'minimum of 0' : 'maximum of 1'}` : `unable to parse ${a.ASK}`}`);
      if (needs && a.ASK === '1') {
        if (due.off) { if (held()) sim.respond(say("The X and Y motors were on, so the head couldn't be pushed. They're off now.")); was('xy', false); sim.o.toolhead.homed_axes = sim.o.toolhead.homed_axes.replace(/[xy]/g, ''); }
        due.number = changeNo(); tell(); return sim._TOOL_CHANGE_ASK();
      }
      if (due.off) { if (held()) { sim.respond(say("The X and Y motors were on, so the head couldn't be pushed. They're off now.")); return asks(true, true); } put(null); }
      // (somebody has turned the motors off since: is the head in a dock?)
      else if (!/x.*y/.test(sim.o.toolhead.homed_axes)) return asks(true, true);
      sim.end(); sim.respond(say('Repeating the tool change')); const t = due.to; tc().busy = true; sim.xy(true); await sim.wait(3); tc().busy = false; if (!due) return;
      if (sim.failsAgain) { const off = sim.failsAgain === 'in'; sim.failsAgain = false; sim.respond(say(`Tool ${due.dock} wasn't ${due.kind === 'park' ? 'parked' : 'picked up'}`)); return asks(off); }
      sim.o.toolhead.homed_axes = 'xyz'; sim.hold(t); due = null; tell(); if (t >= 0) sim.o.extruder.target = sim.fil(t)[0]; await sim.wait(.8); sim.o.pause_resume.is_paused = false; sim.o.print_stats.state = 'printing';
    };
    for (const k of ['RESUME', 'pick', 'P0', 'G28', 'G12', 'M600', 'INDX_PICK_TOOL', 'SCREEN_PICK', 'INDX_PARK_NOZZLE', 'CLEAR_PAUSE']) { const before = Object.hasOwn(sim, k) ? sim[k] : (...a) => was(k, ...a); sim[k] = async (...a) => {
      if (due && k === 'RESUME') { await sim._TOOL_CHANGE_ASK(); throw new Error(`Cannot resume the print: ${what()}.`); }
      if (due) throw new Error(`${k === 'M600' ? 'M600: ' : 'Not now: '}${what()}.`); return before(...a);
    }; }
    sim.changeOver = () => { if (due) { due = null; tell(); c('end'); } };
  }

  // The small fan of the printhead stands still
  if (loads) {
    // (paused: the print that it was paused for, for this time that the fan stands still.  In a pause of something else there is a
    // message only: that print is paused for the fan once it goes on)
    let asks = false, paused = null; eachBoot(() => { asks = false; paused = null; sim.o.indx_heatbreak_fan = { enabled: true, stalled: false }; });
    sim._HEATBREAK_FAN_CLOSE = () => sim.end();
    alsoOn(['RESUME', 'CANCEL_PRINT'], () => { if (asks) sim.end(); asks = false; });
    const stops = async () => {
      sim.changerJob(); if (!sim.o.indx_heatbreak_fan.stalled || !sim.job || sim.o.print_stats.state !== 'printing' || tc().job === paused) return false;
      paused = tc().job; await sim.script('PAUSE'); sim.offInPause(); asks = true;
      sim.prompt("The heat break fan isn't turning", ['The print is paused and the nozzle heater is off. Without this fan on the tool head, filament goes soft above the nozzle and clogs it.', 'Check the fan for debris, then check its wiring. The nozzle may still be hot.', "When the fan is fixed, close this message and resume the print. The nozzle heats up again first. The print won't be paused again for this."], ['Close|_HEATBREAK_FAN_CLOSE|primary']); return true;
    };
    for (const k of ['RESUME', 'M24', 'SDCARD_PRINT_FILE']) { const before = Object.hasOwn(sim, k) ? sim[k] : (...a) => was(k, ...a); sim[k] = async (...a) => { const r = await before(...a); if (sim.o.indx_heatbreak_fan.stalled) sim.wait(4).then(stops); return r; }; }
    sim.more = { ...sim.more, fan: async () => {
      const fan = sim.o.indx_heatbreak_fan;
      if (fan.stalled) { fan.stalled = false; paused = null; return; }
      fan.stalled = true; paused = null; sim.respond(say("The heat break fan on the tool head isn't turning. Without it, filament goes soft above the nozzle and clogs it. Check the fan for debris, then check its wiring."));
      if (!(await stops()) && !sim.occupied && sim.o.extruder.target > 0) { sim.o.extruder.target = 0; sim.respond(say("The nozzle heater was turned off because the heat break fan isn't turning")); }
    } };
  }

  // A print whose filament does not come ([indx_stuck_filament], hyiger/coreone-indx-klipper#421): the spool is
  // tangled, or the gears have nothing to pull.  It pauses, and the question goes with the pause
  if (loads) {
    // (the message goes when somebody closes it.  What it is about stays in the status until that print isn't paused any more, and
    // the message goes with that, too: _handle_job of indx_stuck_filament.py.  waits: the pause has come)
    let waits = false; const none = { stuck_tool: null, stuck_job: null, cause: null }, all = (v) => sim.o.filaments.loaded.map(() => v);
    eachBoot(() => { waits = false; sim.o.indx_stuck_filament = { enabled: true, limit: 4500, min_pull: 300, ...none, highest_pull: all(0), purge_pull: all(null) }; });
    const stuck = async (t, title, lines, footer) => { if (!sim.printing || t < 0) return; sim.changerJob(); Object.assign(sim.o.indx_stuck_filament, { stuck_tool: t, stuck_job: tc().job, cause: footer.length ? 'empty' : 'stuck' }); await sim.PAUSE(); sim.prompt(title, lines, [...footer, `Close|_FILAMENT_STUCK_CLOSE|${footer.length ? 'secondary' : 'primary'}`]); waits = true; };
    sim._FILAMENT_STUCK_CLOSE = () => sim.end();
    const tick = sim.tick; sim.tick = function (d) { tick.call(this, d); if (!waits || (sim.o.print_stats.state === 'paused' && tc().job === sim.o.indx_stuck_filament.stuck_job)) return; waits = false; Object.assign(sim.o.indx_stuck_filament, none); sim.end(); };
    sim.more = { ...sim.more,
      tangled: () => { const t = tc().tool; return stuck(t, `Tool ${t}'s filament is stuck`, ['The print is paused. The extruder is pulling hard, but the filament hardly moves.', "Check that the spool turns freely. If it doesn't, free the filament at the spool or in the tube.", 'If the spool does turn freely, the nozzle may be partly clogged. Do a cold pull after the print.', 'Close this message to resume the print or change the filament.'], []); },
      nofeed: () => { const t = tc().tool; return stuck(t, `Tool ${t} isn't feeding`, [`The print is paused because no filament is coming out of tool ${t}.`, 'The filament may have snapped, been ground down by the gears, or not been pushed in far enough.', 'Choose Load again to unload it and start over. If the end is chewed up, trim it first.'], [`Load again|M600 TOOL=${t}|primary`]); } };
  }

  // A spool is held to the reader: { id } one of Filament DB, { spool } what its tag says, or { problem }.  With
  // { number } it is the one that tagRead has numbered before.  (last is not there: the port before #451)
  if (loads && sim.reader) {
    const MATERIALS = ['PLA', 'PETG', 'ASA', 'PC', 'TPU'];
    const ask = sim.askLoad = (t, why) => sim.prompt(`Filament in tool ${t}`, [why || `Filament was inserted into tool ${t}, which was empty. Hold the spool to the reader, or choose the material:`], [`Not now|_AUTOLOAD_DISMISS TOOL=${t} OFFER=${sim.offer}|secondary`], MATERIALS.map((x) => `${x}|_AUTOLOAD_LOAD TOOL=${t} FILAMENT=${x} OFFER=${sim.offer} CHOOSE=1|primary`));
    sim.offers = (t) => { asked = t; offer().scan = made(); was('offers', t); };
    if (!later) sim.end = () => { asked = -1; was('end'); };   // (the newest one knows what its offer is over with: see below)
    const of451 = () => sim.o.filament_stock.scan.last !== undefined, made = () => sim.o.filament_stock.scan.last ?? sim.o.filament_stock.scan.number;
    sim.tagRead = () => (sim.o.filament_stock.scan = { ...sim.o.filament_stock.scan, last: made() + 1 }).last;
    sim.holdSpool = ({ id, spool, problem = null, number = made() + 1 }) => {
      if (number <= sim.o.filament_stock.scan.number) throw new Error(`filament_stock/scan: nobody waits for scan ${number}`);
      const f = id && sim.fdb.items.find((x) => x.spools.some((r) => r.id === id)), sp = f ? { spool_id: id, filament_id: f.id, type: f.type, vendor: f.vendor, name: f.name, color: f.color, left_g: f.spools.find((r) => r.id === id).left_g } : spool ? { spool_id: null, filament_id: null, type: '', vendor: '', name: '', color: null, left_g: null, ...spool } : null;
      sim.o.filament_stock.scan = { number, ...(of451() ? { last: Math.max(made(), number) } : {}), match: !sp ? null : sp.spool_id ? 'spool' : sp.filament_id ? 'filament' : null, problem, spool: sp && { ...sp, vendor_key: sp.vendor.toLowerCase().replace(/\W+/g, '_'), label: sp.name }, loadable: !!sp && sim.o.filaments.available.includes(sp.type) };
      if (asked >= 0 && sim.o.filaments.loaded[asked] === '---' && number > offer().scan && !(later && waits())) scanned(asked);
    };
    scanned = (t) => {
      const x = sim.o.filament_stock.scan, { spool: sp, problem } = x; offer().scan = x.number; const at = sp?.spool_id ? sim.o.filaments.slots.findIndex((y) => y?.spool_id === sp.spool_id) : -1, of = `_AUTOLOAD_SPOOL TOOL=${t} OFFER=${sim.offer}`, load = (m) => `${m}|${of} FILAMENT=${m} SCAN=${x.number}|primary`;
      if (problem) return ask(t, { unreadable: "The printer couldn't read the tag. Take the spool away, then hold it to the reader again for two seconds. Or choose the material:", not_openprinttag: "That isn't an OpenPrintTag, so the printer can't tell what filament it is. Choose the material:", not_filament: "That tag isn't for a filament. Choose the material:" }[problem]);
      if (at >= 0) return ask(t, `That spool is already in tool ${at}. To load a different one, choose its material:`);
      const name = (sp.name.toLowerCase().startsWith(sp.vendor.toLowerCase()) ? sp.name : `${sp.vendor} ${sp.name}`).trim() || sp.type || 'Filament', out = [`Another spool|${of}|secondary`, `Not now|_AUTOLOAD_DISMISS TOOL=${t} OFFER=${sim.offer}|secondary`];
      if (x.loadable) sim.prompt(`${sp.type} in tool ${t}`, [`${name}${sp.left_g === null ? '' : `, ${sp.left_g} g left`}`, ...(sp.spool_id ? [] : ["This spool isn't in the inventory."])], [`Load|${of} FILAMENT=${sp.type} SCAN=${x.number}|primary`, ...out]);
      else sim.prompt(`Filament in tool ${t}`, [name, `${sp.type ? `No settings for ${sp.type}` : 'No material is listed on the tag'}. Choose the material:`], out, MATERIALS.map(load));
    };
    const turns = [{ id: 'sp-3' }, { spool: { type: 'PETG', vendor: 'Examplevendor', name: 'Examplevendor PETG Sea Blue', color: '#1c72c4' } }, { problem: 'unreadable' }, { id: 'sp-1' }, { spool: { type: 'PCTG', vendor: 'Examplevendor', name: 'Examplevendor PCTG Clear', color: '#cfd8d8' } }]; let turn = 0;
    sim.more = { ...sim.more, spool: () => sim.holdSpool(turns[turn++ % turns.length]) };
  }
  // An offer to load that nobody has answered before a print began, or before another macro asked something, is asked again at the
  // first look that finds the printer free: the same one, with its number (_AUTOLOAD_LOOK, #585).  So it takes the place of a last
  // message that is still up, such as "Cold pull complete".  What only moves or heats has asked nothing, and brings none back.  It
  // is over with its answer, without its filament, and when its tool has been loaded otherwise.  (The printer looks at every
  // tool, here only at the one that is asked about: a new offer comes from the button below the screen)
  const other = () => sim.waitsForAnswer() || !['none', '', undefined].includes(sim.o['gcode_macro CALIBRATE_PRINTER']?.step) || sim.o['gcode_macro PRINT_AFTER'].asking, waits = () => sim.occupied || other() || dock !== null;
  if (later) {
    let behind = false; const offers = sim.offers.bind(sim), load = sim.LOAD_FILAMENT, ends = () => { const its = asked >= 0; asked = -1; if (!its || !(other() || tc().change_due)) sim.end(); };   // (the question of another one stays)
    eachBoot(() => { asked = -1; behind = false; });
    sim.offers = (t) => { asked = t; behind = false; offers(t); };
    sim._AUTOLOAD_DISMISS = async (a = {}) => { if (sim.offerIs(a) && (a.TOOL === undefined || +a.TOOL === asked)) ends(); };   // (one that comes late is of an offer that was taken already.  Without a tool it closes what is there)
    sim.AUTOLOAD = async (a) => { if (asked >= 0) ends(); return was('AUTOLOAD', a); };
    sim.LOAD_FILAMENT = async (a) => { await load(a); if (+a.TOOL === asked) asked = -1; };
    // (nothing is said to be over while an offer is open, also when somebody has closed its question in Mainsail: _FILAMENT_PROMPT_OVER)
    sim._COLD_PULL_FINISH = async (a) => { sim.ofPull(a); if (asked < 0 && !other()) sim.end(); sim.msg(); };
    setInterval(() => {
      const f = sim.o.filaments, fs = sim.o.indx_filament_sensors; if (!sim.up || asked < 0 || !offer().enabled || fs.state !== 'ok') return;
      if (!fs.filament_detected[asked] || (f.loaded[asked] !== '---' && !f.out?.[asked])) return ends();
      if (waits()) { behind = true; return; } if (sim.o.idle_timeout.state === 'Printing') return;
      if (sim.reader && sim.o.filament_stock.scan.number > offer().scan) { behind = false; scanned(asked); } else if (behind) { behind = false; sim.askLoad(asked); }
    }, (sim.reader ? 500 : 2000) / sim.speed);
  }

  // A print takes the tools that were set for it, and they go with it: one of a file or of a computer
  const over = () => { if (map().job === null) return; const used = map().enabled || map().joins.length; Object.assign(map(), plain(), { job: null }); if (used) sim.respond(say('The print is over, so its tool mapping and spool joins (M863, M864) were cleared')); };
  Object.assign(sim, { toolsTaken: () => { map().job = ++prints; }, toolsOver: over });   // (for a print that a test begins by itself)
  // Speed and flow are those of one print, too (#435, only with ?port=next: 4405cb9f): back when its file is loaded or
  // its host says that it begins, and when it is over.  Not those of a file while a host prints, nor the other way round
  const pace = () => {
    const h = sim.o.gcode_move.homing_origin; if (loads && Math.abs(h[2]) > 1e-4) { sim.respond(say(`The nozzle height is back at 0 for the next print (it was ${h[2]} mm)`)); sim.SET_GCODE_OFFSET({ Z: '0' }); }
    const g = sim.o.gcode_move, { speed_factor: v, extrude_factor: e } = g; if (!loads || (Math.abs(v - 1) < 1e-4 && Math.abs(e - 1) < 1e-4)) return;
    g.speed_factor = g.extrude_factor = 1; sim.respond(say(`Speed and flow are back at 100% for the next print (they were ${Math.round(v * 100)}% and ${Math.round(e * 100)}%)`));
  };
  sim.begin = (f, at) => { if (!sim.ofHost) pace(); was('begin', f, at); map().job = ++prints; };
  // (a tool that has printed goes into its dock with its filament 8 mm back)
  sim.finish = (state) => { const had = sim.job; was('finish', state); sim.changeOver?.(); over(); if (had) pace(); had?.used.forEach((n) => { back[n] = 8; }); };
  sim.hostJob = (on, marked = true) => { const had = sim.ofHost; was('hostJob', on, marked); if (on && !had) map().job = ++prints; else if (!on && had) over(); if (!sim.job && (on ? !had && marked : had)) pace(); };
  sim.map = async (a) => { notInPrint('M863'); return was('map', a); };
  sim.INDX_TOOL_MAPPING = async (a) => {
    notInPrint('INDX_TOOL_MAPPING'); const its = sim.kept ? map().kept_id : null, other = loads && a.ID !== undefined && +a.ID !== map().kept_id;   // (KEEP=1 without a number changes the tools of the one that has some)
    if (a.DROP === '1') return other ? undefined : drop();
    if (a.RESTORE === '1' && sim.kept && other) throw new Error(`The tool mapping that is set aside isn't the one with ID=${+a.ID}, so nothing was changed. Check the ID.`);
    await was('INDX_TOOL_MAPPING', a); if (a.RESTORE === '1') return drop();
    const { enabled, gcode_to_tool, joins } = sim.kept;
    Object.assign(map(), plain(), { kept_id: a.ID !== undefined ? +a.ID : loads ? its : null, kept_tools: enabled ? [...gcode_to_tool] : gcode_to_tool.map((_, i) => i), kept_joins: structuredClone(joins) });
  };
  for (const k of ['M84', 'SET_STEPPER_ENABLE', 'SDCARD_RESET_FILE']) sim[k] = async (a) => { notInPrint(k); return was(k, a); };

  sim.PRINT_AFTER = async (a) => {
    const m = sim.o['gcode_macro PRINT_AFTER'], { file } = m;
    if (a.CANCEL) { await was('PRINT_AFTER', a); return drop(); }
    sim.refusePrint('PRINT_AFTER'); if (loads && /["'\\]/.test(a.FILE)) throw new Error("PRINT_AFTER can't start a file that has a quotation mark or a backslash in its name.");
    if (sim.o.save_variables.variables.calibrate_screws) throw new Error("PRINT_AFTER isn't available yet. The dock screws are still tight from the calibration. Run CALIBRATE_PRINTER to see what to do.");
    if (a.AFTER !== undefined && file) throw new Error(`PRINT_AFTER: the print of ${file} is already waiting, so nothing was changed. To cancel it, run PRINT_AFTER CANCEL=1`);
    if (a.AFTER !== undefined && a.AFTER !== String(m.id)) throw new Error(`PRINT_AFTER AFTER=${a.AFTER}: another print has been scheduled since then, so nothing was changed. Check again.`);
    if (!there(a.FILE)) throw Object.assign(new Error(`The printer can't open the file ${a.FILE}. Check that it is in the G-code folder.`), { nested: '' });   // (_SDCARD_CHECK_START)
    if (sim.isOther?.(a.FILE, a)) throw new Error(`PRINT_AFTER: the file ${a.FILE} has changed since it was checked, so nothing was changed. Check it again.`);
    if (file) sim.respond(say(`The delayed print of ${file} was canceled because another one replaces it.`));
    await was('PRINT_AFTER', a); map().kept_id = m.id; if (loads) m.kept = true;
  };
  // (its time has come: nothing begins with the head in a dock, and it is dropped with its tools)
  // (what would stop it is said before anybody clears the plate for it: its tools or its file are gone)
  const stops = (f) => {
    const m = sim.o['gcode_macro PRINT_AFTER'], own = m.kept; if (!loads) return false;
    if (sim.occupied) { m.kept = false; m.file = ''; drop(); sim.respond(err(`The delayed print of ${f} wasn't started because a print is running or paused.`)); return true; }
    if (own && map().kept_id !== m.id) { m.kept = false; m.file = ''; sim.respond(err(`The delayed print of ${f} wasn't started: its tool mapping was replaced or dropped while it waited. Map its tools again if it needs that, then start or schedule it again.`)); return true; }
    if (!there(f)) { m.kept = false; m.file = ''; drop(); throw new Error(`The delayed print of ${f} wasn't started. The printer can't open the file ${f}. Check that it is in the G-code folder.`); }
    return false;
  };
  sim._PRINT_AFTER_START = async (a) => { const m = sim.o['gcode_macro PRINT_AFTER']; if (m.file && !m.asking && stops(m.file)) return; return was('_PRINT_AFTER_START', a); };
  sim.late = async (f) => { if (dock === null && stops(f)) return; if (loads) sim.o['gcode_macro PRINT_AFTER'].kept = false; if (dock === null && sim.o.save_variables.variables.calibrate_screws) { drop(); return sim.respond(err(`The delayed print of ${f} wasn't started: the dock screws are still tight from the calibration. Run CALIBRATE_PRINTER to see what to do.`)); } if (dock === null) return was('late', f); drop(); sim.respond(err(`The delayed print of ${f} wasn't started: t${WAITS(dock)}.`)); };
  // What a screen has gone by when somebody decided, looked at once more as the command runs: how many prints there have
  // been, which pause it is, what is recorded for a tool, and which version of a file
  // M600 has pulled the filament out, and what the tool had is still recorded: until the new one is fed, or somebody records
  // another one.  A print that is over by then, and a restart, leave the tool empty (the port since 2026-12-25)
  if (needs) {
    const m6 = () => sim.o['gcode_macro M600'], out = (n) => sim.pulled?.tool === n, unloads = sim.M600.bind(sim), sets = sim.SET_FILAMENT.bind(sim), clears = sim.CLEAR_FILAMENT.bind(sim), job = sim.changerJob.bind(sim);
    eachBoot(() => { if (sim.pulled) { sim.o.filaments.loaded[sim.pulled.tool] = '---'; if (sim.o.filaments.slots) sim.o.filaments.slots[sim.pulled.tool] = null; } sim.pulled = null; });
    // (it is out before the question comes, and the status says so: filaments.out)
    let had = null; const question = sim.ask600.bind(sim), list = sim.slots.bind(sim);
    sim.M600 = (a) => { had = m6().change; return unloads(a); };
    sim.ask600 = () => { if (!later && had !== null && m6().change !== had && m6().step === 'unloaded' && sim.o.filaments.loaded[m6().tool] !== '---') sim.pulled = { tool: m6().tool, job: m6().job }; had = null; return question(); };
    // (since #590 that is noted right before the filament is pulled back, and not at the question: so the tool is empty as well if the
    // unload stops there.  If the print of a host is over by then, there is no change to go on with, and it is empty at once)
    if (later) sim.rams600 = (n) => { const f = sim.o.filaments; job(); if (f.loaded[n] === '---') return; if (tc().job_state !== 'none') sim.pulled = { tool: n, job: m6().job }; else { f.loaded[n] = '---'; if (f.slots) f.slots[n] = null; } };
    sim.slots = () => { list(); sim.o.filaments.out = sim.o.filaments.loaded.map((_, i) => out(i)); };
    sim.SET_FILAMENT = (a) => { sets(a); sim.gone.delete(+a.TOOL); if (out(+a.TOOL)) sim.pulled = null; };
    sim.CLEAR_FILAMENT = (a) => { clears(a); sim.slots(); if (out(a.TOOL === undefined ? tc().tool : +a.TOOL)) sim.pulled = null; };
    sim.fed600 = (n) => { if (sim.hasSlots) sim.SET_FILAMENT_SPOOL({ TOOL: `${n}` }); if (out(n)) { sim.gone.delete(n); left.delete(n); if (asks && sim.hasSlots) sim.o.filaments.slots[n].changes = ++sim.counts[n].n; } sim.pulled = null; };
    sim.undone = (over) => { const x = sim.pulled, f = sim.o.filaments; if (!x || (!over && tc().job_state !== 'none' && tc().job === x.job)) return; f.loaded[x.tool] = '---'; if (f.slots) f.slots[x.tool] = null; sim.slots(); sim.pulled = null; sim.respond(say(`The filament change of tool ${x.tool} wasn't finished, so the tool is now recorded as empty.`)); };
    sim.changerJob = () => { job(); sim.undone(false); };
    // It looks at the sensors every 2 seconds: filament that has left one without a print is forgotten.  What left in a print
    // and isn't back when that is over is forgotten then, and what a load has fed when it is over.  (sim.gone: what ran out, or
    // was pulled out by hand.  A reading that a test sets by itself is one of when Klipper started: that forgets nothing)
    sim.gone = new Set(); eachBoot(() => sim.gone.clear()); sim.pullOut = (i) => { sim.o.indx_filament_sensors.filament_detected[i] = false; sim.gone.add(i); };
    setInterval(() => { if (!sim.up) return; const f = sim.o.filaments, fs = sim.o.indx_filament_sensors; job(); for (const i of [...sim.gone]) {
      const is = f.loaded[i]; if (fs.filament_detected[i] || is === '---') { sim.gone.delete(i); continue; }
      if (fs.enabled?.[i] === false || fs.state === 'no_answer' || tc().job_state !== 'none' || (lf().active && lf().fed && lf().tool === i)) continue;
      sim.gone.delete(i); f.loaded[i] = '---'; if (f.slots) f.slots[i] = null; sim.slots(); if (out(i)) sim.pulled = null; sim.respond(say(`Filament was removed from tool ${i} or ran out, so the printer forgot '${is}'. LOAD_FILAMENT sets the new material. If you load without it, run SET_FILAMENT TYPE=<material> afterward.`));
    } }, 2000 / sim.speed);
  }
  if (asks) {
    const check = sim._PRINT_CHECK, no = (why) => { throw new Error(`${why}, so nothing was done`); }, jobs = () => sim.o.print_stats.job_count + tc().host_prints;
    sim._PRINT_CHECK = (a) => {
      check(a); if (a.JOBS !== undefined && a.JOBS !== `${jobs()}`) no('Another print has run since');
      if (a.PAUSE !== undefined) { const { state, says } = sim.stands(); if (state !== 'paused') no(says); if (a.PAUSE !== `${tc().pause}`) no('The print went on and was paused again since'); }
      if ([a.TOOL, a.TYPE, a.CHANGES, a.SENSOR, fans ? a.NOZZLE : undefined].every((x) => x === undefined)) return;
      if (!/^\d+$/.test(a.TOOL ?? '') || +a.TOOL >= sim.tools) throw new Error(`_PRINT_CHECK needs a tool number from 0 to ${sim.tools - 1} (TOOL=<n>). Nothing was done.`);
      if (a.SENSOR !== undefined && !/^[01]$/.test(a.SENSOR)) throw new Error('_PRINT_CHECK: SENSOR has to be 0 or 1. Nothing was done.');
      sim.slots(); const n = +a.TOOL, f = sim.o.filaments, l = lf(), sees = sim.o.indx_filament_sensors.filament_detected[n];
      if ((a.TYPE !== undefined && a.TYPE !== f.loaded[n]) || (a.CHANGES !== undefined && a.CHANGES !== `${f.slots?.[n]?.changes}`)) no(`What is recorded for tool ${n} has changed since (it's ${f.loaded[n] === '---' ? 'empty' : f.loaded[n]} now)`);
      if (a.SENSOR !== undefined && a.SENSOR !== (sees ? '1' : '0')) no(`The sensor of tool ${n} ${sees ? 'sees filament' : "doesn't see filament any more"}`);
      const bore = sim.o.indx_nozzles?.nozzles[n]?.diameter ?? 0; if (fans && a.NOZZLE !== undefined && !(Math.abs(+a.NOZZLE - bore) < .001)) no(`Tool ${n} has another nozzle now (${bore} mm)`);
      if (l.tool === n && (l.waiting || l.check)) no(`Tool ${n} is being loaded`);
      if (out(n)) no(`The filament of tool ${n} is being changed`);
    };
    const out = (n) => sim.pulled?.tool === n;
    // (changes: how often something was recorded for a tool, also the same once more and where no spool is named, or its
    // filament has left the sensor, in a print as well.  Not what M600 has pulled out: that counts when the new one is fed, and
    // where the print is over before that only the spool that goes with it does: once, here or as a page asked for the next one.
    // Since #590 nothing is counted as it leaves: a spool that ran out fed all that its tool used.  It counts when it is back at
    // the sensor, as it may be another one then, but not for a tool that is empty)
    const slots = sim.slots.bind(sim), clear = sim.CLEAR_FILAMENT, saw = [];
    if (later) eachBoot(() => { left.clear(); saw.length = 0; });
    sim.slots = () => {
      const f = sim.o.filaments, fs = sim.o.indx_filament_sensors, had = sim.counts.map((c) => c?.n), anew = f.slots && f.loaded.map((m, i) => f.slots[i]?.material !== m); slots(); if (!f.slots) return;
      const more = (i) => { f.slots[i].changes = ++sim.counts[i].n; };
      f.loaded.forEach((_, i) => { if (anew?.[i] && had[i] !== undefined && sim.counts[i].n === had[i] && !(out(i) && f.loaded[i] === '---')) more(i); if (anew?.[i] || f.loaded[i] === '---') left.delete(i); if (fs.enabled?.[i] === false || fs.state === 'no_answer') return;
        const sees = fs.filament_detected[i], leaves = saw[i] && !sees, comes = sees && left.delete(i); saw[i] = sees; if ((later ? comes : leaves) && !out(i)) more(i); if (leaves && f.loaded[i] !== '---') left.add(i); });
    };
    sim.CLEAR_FILAMENT = (a) => { const n = a.TOOL === undefined ? tc().tool : +a.TOOL; sim.slots(); const c = sim.counts[n]?.n, was = out(n); clear(a); sim.slots(); if (sim.o.filaments.slots?.[n] && sim.counts[n].n === c && !was) sim.o.filaments.slots[n].changes = ++sim.counts[n].n; };
    // (each pause has a number, whatever began it: PAUSE, M25, a sensor.  One that is paused already is not paused again)
    tc().pause = 0; let rests = false; const count = () => { const is = tc().job_state === 'paused'; if (is && !rests) tc().pause++; rests = is; }, job = sim.changerJob.bind(sim);
    sim.changerJob = () => { job(); tc().pause ??= 0; count(); };
    for (const k of ['PAUSE', 'RESUME', 'M24', 'M25']) { const does = Object.hasOwn(sim, k) ? sim[k] : (a) => was(k, a); sim[k] = async (a) => { sim.changerJob(); const r = await does(a); sim.changerJob(); return r; }; }
    // (a file that is canceled while it runs takes a number as well)
    const cancel = sim.CANCEL_PRINT; sim.CANCEL_PRINT = async (a) => { sim.changerJob(); if (sim.job && tc().job_state === 'printing') tc().pause++; return cancel.call(sim, a); };
    // (SIZE and MODIFIED as Moonraker lists them; SEEN: the printer's clock when the file was looked at.  A file that was written
    // later is another one, whatever its time says; a time that is still to come, by a clock that was set back, says nothing)
    const ahead = new Set(), other = (name, a) => { const f = FILES.find((x) => x.path === name); if (f?.written > Date.now() / 1000) ahead.add(f.written); return !!f && ((a.SIZE !== undefined && +a.SIZE !== f.size) || (a.MODIFIED !== undefined && !(Math.abs(+a.MODIFIED - f.modified) < .001)) || (a.SEEN !== undefined && f.written > +a.SEEN && !ahead.has(f.written))); };
    const TOLD = (f) => `The delayed print of ${f} wasn't started: the file has changed since it was scheduled. Check it, then start or schedule it again.`;
    const starts = sim.SDCARD_PRINT_FILE, after = sim.PRINT_AFTER, begins = sim.late, due = sim._PRINT_AFTER_START; let its = {}; eachBoot(() => { its = {}; saw.length = 0; });
    // (before anybody is asked to clear the plate for it, and once more right before the start)
    sim._PRINT_AFTER_START = async (a) => { const m = sim.o['gcode_macro PRINT_AFTER'], f = m.file; if (!f || m.asking || sim.occupied || its.FILE !== f || !other(f, its)) return due(a); m.file = ''; return sim.late(f); };
    sim.jobsRun = jobs; let seen = {}; const begin = sim.begin; sim.isOther = other;
    sim.begin = (f, at) => { if (other(f.path, seen)) throw new Error(`The file ${f.path} has changed since it was checked, so it wasn't printed. Check it again.`); return begin(f, at); };
    sim.SDCARD_PRINT_FILE = async (a) => { seen = a; try { return await starts(a); } finally { seen = {}; } };
    // (which version it was set for is in its status, as in the macro: a screen knows by SEEN which look at the file that was)
    const told = (a) => ['SIZE', 'MODIFIED', 'SEEN'].filter((k) => a[k] !== undefined).map((k) => ` ${k}=${+a[k]}`).join(''); eachBoot(() => { sim.o['gcode_macro PRINT_AFTER'].seen = ''; });
    sim.PRINT_AFTER = async (a) => { const r = await after(a); its = a.CANCEL ? {} : a; if (!a.CANCEL) { sim.o['gcode_macro PRINT_AFTER'].seen = told(a); sim.publish(); } return r; };
    const clears = sim._PRINT_AFTER_CLEAR.bind(sim);
    sim._PRINT_AFTER_CLEAR = async (a = {}) => {
      const m = sim.o['gcode_macro PRINT_AFTER'], f = m.file; if (!m.asking || (a.ID !== undefined && +a.ID !== m.id)) return clears(a);
      if (a.JOBS !== undefined && a.JOBS !== `${jobs()}`) { m.asking = false; sim.end(); sim.respond(`echo: Another print has run since the prompt about ${f}.`); return sim._PRINT_AFTER_START(); }
      const no = !sim.occupied && its.FILE === f && other(f, its); await clears(a); if (no) throw Object.assign(new Error(TOLD(f)), { asked: true });
    };
    sim.late = async (f) => { const a = its; its = {}; if (a.FILE !== f || sim.occupied || !other(f, a)) return begins(f); sim.o['gcode_macro PRINT_AFTER'].kept = false; drop(); sim.respond(err(TOLD(f))); };
  }
  // A heater test that is refused as it begins (the head is locked after a heat fault, or holds a nozzle that nobody knows) has
  // tested nothing, the bed neither.  That is kept, with the reason, in the place of what an earlier one found.  One that is refused
  // before, as a print runs or something waits for a hand, changes nothing
  if (later) sim.testNozzle = async (a) => {
    try { await was('testNozzle', a); } catch (e) {
      if (e.constructor.name !== 'Stopped') Object.assign(sim.o.indx_heater_selftest, { nozzle: 'skipped', nozzle_message: e.message, ...(a.BED !== '0' && { bed: 'skipped', bed_message: "the test didn't start" }) });
      throw e;
    }
  };
  fields();
}

// The macros of before 2026-12-20 (?port=old): their _SCREEN_CHECK looks for the print of a file, a load and a cold
// pull, and for nothing else.  The rest of the simulated printer is as without this
export function old(sim) {
  sim.checks = '{% if printer.print_stats.state in ["printing", "paused"] %}…{% endif %}{% if printer["gcode_macro LOAD_FILAMENT"].waiting %}…{% endif %}'; sim.o.configfile.settings['gcode_macro _screen_check'].gcode = sim.checks;
  sim.screenCheck = (lost) => {
    const { state } = sim.o.print_stats, lf = sim.o['gcode_macro LOAD_FILAMENT'];
    if (state === 'printing') throw new Error('Not while a print is running');
    if (state === 'paused' && !(lost && !(sim.o.indx_toolchanger.tool >= 0))) throw new Error('Not while a print is paused: resume or cancel it first');
    if (lf.waiting || lf.check) throw new Error(`The load of tool ${lf.tool} waits for an answer: finish or abort it first`);
    if (!['none', '', undefined].includes(sim.o['gcode_macro COLD_PULL'].step)) throw new Error('A cold pull waits for its next step: finish or abort it first');
  };
  // (nothing looks which command may run, or whether an offer to load can be taken now, and the questions of a cold pull, a calibration and a filament change have no numbers)
  sim.gate = () => {}; sim.offerFree = () => {}; sim.calNo = () => ''; for (const k of ['pullNo', 'no600']) Object.defineProperty(sim, k, { value: '' });
  onBoot(sim, () => Object.defineProperty(sim.o['gcode_macro COLD_PULL'], 'pull', { get() {}, set() {} }));
}
