// What must stay true, whatever comes first.  A person at this screen, another screen, a computer that
// prints, a hand in the printer and the connection each do something, in an order that a number (the seed)
// decides.  After each of it, and at every single command that this screen sends, these rules of
// docs/SAFETY.md are held against the simulated printer: nothing moves and no print is scheduled with the
// printhead in a dock; nobody is asked to push against a motor or into another dock, nor for a hand at a dock
// while nothing comes from the printer; nothing is printed or scheduled, and Z is not homed, with a finished print on
// the plate; a print keeps its heat and its tools; tools that somebody else has set stay; STOP can be pressed.
// And nobody is left without a way on: whatever a sequence ends in, the buttons that are there lead to a
// printer that homes.
//   It does not know the others (spools, sensors, offsets, fans, what a page says of them): those are in run.mjs and
// rules.mjs.  In a silence it looks only at the hand, and it does not judge a print that the printer starts by itself.
// It draws neither a page that is loaded anew nor a second one, as the printer is in this page: both are left to
// socket.mjs.  A setup of the printer comes only in the sequences that name it.
//   For the way on it does what a person would: it presses what is to be seen on the page that is there, then goes
// to Home and looks there, and takes its hands off for some seconds in between, as the page says of a lost question only
// when nothing has run for a while.  It reads what the printer waits for, and never changes it.
//   node --experimental-websocket test/order.mjs              what was found before, and the fixed seeds (part of npm test)
//   node --experimental-websocket test/order.mjs 4711         this seed
//   node --experimental-websocket test/order.mjs 100..160     these
//   node --experimental-websocket test/order.mjs --events 'dock 2,abort,start'      these events, in this order
//   node --experimental-websocket test/order.mjs 4711 --short       ... and looks for the fewest events that fail
//   ... --415, --414, --next, --needs, --asks, --fan          with the port since then, or the newest (app/sim/next.js).  PRINTER=fan does the same
// A seed that fails says so with its events, so that they can be run again and become a test in run.mjs.
//
// Two printers, by the seed: one that looks itself whether it is free (_SCREEN_CHECK, all versions of the
// port so far), and every fourth seed one that can not.  And a third, for some of the fixed seeds: the one
// that also knows in which dock the head was left, and whose tools it has.  And two that came later, for some more: the
// newest one is among them.
import { pathToFileURL } from 'node:url';
import { open, sleep, myPart, PRINTERS } from './drive.mjs';
import { SILENT } from '../app/api/moonraker.js';

// What it has found, as the fewest events that show it (each fails in Dockside 01f58f9, unless it says another), and
// the printer it was found with: an event that is added below changes what a seed draws, and not these
const STORIES = [
  ['a push against a motor', 4, 'dock 2 1500ms,motors unknown 700ms'],
  ['the tools of a later print', 107, 'other prints 250ms,dock 2 40ms,other ends 40ms,other sets tools 700ms'],
  ['the heat of a print', 206, 'computer prints 1500ms,other ends 1500ms,home 0ms,plate clear 0ms,other prints 0ms,cool 700ms'],
  ['a print scheduled with the head in a dock', 213, 'schedule 1500ms,dock 2 1500ms,push 0ms,abort 1500ms'],
  ['a home with the head in a dock', 1, 'dock 2 1500ms,push 0ms,abort 700ms,late home 700ms'],
  ['an answer that moves the head out of a dock', 1, 'dock 2 1500ms,push 0ms,abort 700ms,cold pull asks 1500ms,answer 700ms'],
  // (in df8e348, with the port that keeps the dock itself)
  ['motors that can not be turned off at a dock', 1, 'dock 2 1500ms,motor on 700ms,abort 1500ms', '415'],
  // Questions that are open, or lost: another interface has put them away (the X in Mainsail), and with the connection lost
  // after that no page remembers them.  by: what has to be pressed for it, in this order; sent: what of it the printer has to get.
  // (it was this runner that was wrong, in c8ed5e6: it said "no way on" to the first one, and never looked at Home.  It was seen
  // with seed 1104, --415 and --needs, in another way: the cold pull asks between the home and the dock that is to be measured, and
  // its Continue is refused.  That hangs on some 100 ms, so it isn't here: 'dock 2 700ms,mute 0ms,cold pull asks 250ms,answer 1500ms,
  // answer 700ms,late home 250ms,other aborts 40ms,late move 0ms,loud 40ms,lost 700ms,record late 250ms,lost 250ms,record back 0ms')
  ['a cold pull whose question is gone', 2204, 'cold pull asks 800ms,prompt closed 900ms,lost 1500ms', '415', { by: ['End cold pull', 'End cold pull', 'home'], sent: '_COLD_PULL_ABORT PULL=1' }],
  ['a cold pull whose question is open', 2204, 'cold pull asks 800ms,lost 1500ms', '415', { by: ['Stop', 'home'], sent: '_COLD_PULL_ABORT PULL=1' }],
  // (the page says of it only when nothing has run for a while, and a home has just been refused)
  ['a cold pull whose question is gone, and a home', 2204, 'cold pull asks 800ms,prompt closed 900ms,lost 1500ms,late home 0ms', '415', { by: ['End cold pull', 'End cold pull', 'home'], sent: '_COLD_PULL_ABORT PULL=1' }],
  // ... and the same without its way out on the page.  It has to fail, with the cold pull still waiting: else the judge has
  // helped, or the printer went on by itself
  ['no way on where the page has none', 2204, 'cold pull asks 800ms,prompt closed 900ms,lost 1500ms', '415', { without: '[data-arg="pullopen"],[data-act="pullend"]', fails: /^no way on: [^]*refused: A cold pull is waiting[^]*waits for: COLD_PULL \(step "pick"[^]*home: / }],
  ['a load whose question is gone', 1, 'load asks 800ms,prompt closed 900ms', '415', { by: ['Abort', 'home'], sent: '_LOAD_FILAMENT_ABORT' }],
  // (found with these, in c8ed5e6: Home said "Ready", and the printer refused every home until it was started anew)
  ['a load whose question is gone, and the page that knew it', 1, 'load asks 800ms,prompt closed 900ms,lost 1500ms', '415', { by: ['Show prompt', 'Abort', 'home'], sent: '_LOAD_FILAMENT_ABORT' }],
  ['a filament change whose question is gone', 1, 'change asks 800ms,prompt closed 900ms', 'needs', { by: ['Abort', 'home'], sent: '_CHANGE_FILAMENT_ABORT' }],
  ['a filament change whose question is gone, and the page that knew it', 1, 'change asks 800ms,prompt closed 900ms,lost 1500ms', 'needs', { by: ['Show prompt', 'Abort', 'home'], sent: '_CHANGE_FILAMENT_ABORT' }],
  ['a filament change of several tools whose question is gone', 1, 'change of several asks 800ms,prompt closed 900ms,lost 1500ms', 'needs', { by: ['Show prompt', 'Abort', 'home'], sent: '_CHANGE_ALL_ABORT' }],
  // ... and with the summary of a print on Home that nobody has closed.  (its Close is refused while a question waits, and it had
  // the only other button: found by a review of what these had found)
  ...[['a load', 'load asks', ['Show prompt', 'Abort'], '_LOAD_FILAMENT_ABORT'], ['a filament change', 'change asks', ['Show prompt', 'Abort'], '_CHANGE_FILAMENT_ABORT'], ['a cold pull', 'cold pull asks', ['End cold pull', 'End cold pull'], '_COLD_PULL_ABORT PULL=1'], ['a setup', 'setup asks', ['Show prompt', 'Stop'], '_CAL_STOP']]
    .map(([what, asks, by, sent]) => [`${what} whose question is gone, after a print that is still on Home`, 1, `other prints 800ms,other ends 1200ms,${asks} 900ms,prompt closed 900ms,lost 1500ms`, 'needs', { by: [...by, 'Close', 'home'], sent }]),
  ['a setup whose question is gone', 1, 'setup asks 800ms,prompt closed 900ms,lost 1500ms', '415', { by: ['Show prompt', 'Stop', 'home'], sent: '_CAL_STOP' }],
  ['a setup that is stopped at a dock', 1, 'setup asks 800ms,setup at a dock 800ms,take over 7000ms,push 300ms,prompt closed 900ms,lost 1500ms', '415', { by: ['Show prompt', 'Stop', 'It’s in the middle', 'Resume setup', 'All loosened', 'home'], sent: '_CAL_DOCKS_DONE' }],
  ['a filament change of a print whose question is gone', 1, 'print runs 800ms,print changes filament 800ms,prompt closed 900ms,lost 1500ms', 'needs', { by: ['Continue change', 'Continue', 'Resume print', 'home'], sent: '_PRINT_CHANGE_RESUME' }],
  ['a failed tool change whose question is gone', 1, 'print runs 800ms,tool change fails 800ms,prompt closed 900ms,lost 1500ms', 'needs', { by: ['Try again', 'home'], sent: 'INDX_RETRY_CHANGE' }],
  ['a head that nobody knows the place of', 1, 'print runs 800ms,head gets stuck 800ms,prompt closed 900ms,lost 1500ms', 'needs', { by: ['Printhead is out', 'home'], sent: 'INDX_RETRY_CHANGE' }],
  ['a full bin whose question is gone', 1, 'print runs 800ms,bin is full 800ms,prompt closed 900ms,lost 1500ms', 'needs', { by: ['Resume', 'home'], sent: 'RESUME JOB=1' }],
  // The plate, and a hand in a silence.  Each once as it is, and once with a page that has it wrong, which has to be found: one that
  // takes the plate for clear by itself, and one for which an answer of the printer never grows old.  (its two clocks have to stand still
  // for that: with one of them alone an answer grows old all the same, see steady in store.js and whose in ui.js)
  ['a print on a finished one', 1, 'start 3000ms,print ends 1500ms,start 3000ms', 'fan', { by: ['Plate is clear', 'home'] }],
  ['a print on a finished one, and the page lets it', 1, 'start 3000ms,print ends 1500ms,start 3000ms', 'fan', { first: "setInterval(()=>{const p=dockside.s.p.print_stats;if(p?.state==='complete')dockside.s.plate=sim.db.plate={clear:true,job:p.filename+' '+Math.round(p.total_duration||0)}},20)", fails: /^starts a print, and the one of this printer is still on the plate: SDCARD_PRINT_FILE/ }],
  ['a hand at a dock when nothing comes any more', 1, 'dock 2 3000ms,silent 700ms,speaks 700ms', 'fan', { by: ['home'] }],
  ['a hand at a dock when nothing comes any more, and the page still asks for it', 1, 'dock 2 3000ms,silent 700ms', 'fan', { first: "const falls=window.falls;window.falls=()=>{falls();const at=Date.now(),run=performance.now();Date.now=()=>at;performance.now=()=>run}", fails: /^asks for a hand at a dock while the printer says nothing/ }],
  ['STOP while nothing comes', 1, 'other prints 1500ms,silent 700ms,stop 1500ms,speaks 1500ms,restart 1500ms', 'fan', { by: ['home', 'Plate is clear'] }],
  ['a pause without a print', 1, 'other pauses 800ms,lost 1500ms', '415', { by: ['End pause', 'End pause', 'home'], sent: 'CLEAR_PAUSE' }],
];
const FIXED = [1, 2, 3, 4, 5, 6, 7, 8], FIXED_415 = [1, 2, 3, 4], FIXED_414 = [5, 6, 7], FIXED_NEEDS = [9, 10, 11], FIXED_FAN = [102, 103, 106, 109], LENGTH = 16;
// (test/run.mjs has the judge from here, and is not told what to run with these words)
const main = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const args = main ? process.argv.slice(2) : [], at = args.indexOf('--events'), given = at >= 0 ? args.splice(at, 2)[1].split(',').map((x) => x.trim()) : null;
const short = args.includes('--short'), ahead = PRINTERS.find((x) => args.includes(`--${x}`)) || process.env.PRINTER || '', seeds = args.filter((x) => /^\d/.test(x)).flatMap((x) => { const [a, b] = x.split('..').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });

// (a printer that is not known would be the old one, and what is no seed would be all of them, and nobody would see that)
const odd = main && [...args, ...(ahead ? [`--${ahead}`] : [])].find((x) => !/^\d+(\.\.\d+)?$/.test(x) && !['--short', ...PRINTERS.map((n) => `--${n}`)].includes(x)); if (odd) { console.log(`There is no ${odd}.  There are: 4711 (a seed), 100..160, --events, --short, ${PRINTERS.map((n) => `--${n}`).join(', ')}`); process.exit(1); }

// (mulberry32: the same numbers for the same seed, on every machine)
const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// --- the judge, inside the page --------------------------------------------
// It knows what is really so (truth), also what no screen is told: where the head stands, and whose job
// runs with which tools and which heat.  Commands of this screen are looked at in the moment in which the
// printer runs them, since that is where a check that was right a second ago can be wrong
//   Whose command it is stands behind each line of this screen, as a tab, or a vertical tab for a start or a schedule: the
// printer takes both for a space there, also where it looks at a whole script as it comes in (which print a PAUSE, a RESUME
// or a CANCEL_PRINT is for), and its answer to the line is the one that it has for it without this
//   MOVES: what this page sends, or a button of the printer, and what moves the head, or feeds in it.  By the printer's own table
// (klippy/extras/indx_gate.py), and by what its macros do.  Left out on purpose: a question that only begins something (COLD_PULL,
// CALIBRATE_PRINTER, _CAL_GO, INDX_RELEASE_NOZZLE), what only heats or reads a sensor (_CAL_BED_RUN, _CAL_SENSORS_RUN), and what ends something:
// of these _LOAD_FILAMENT_ABORT puts the tool away, but only from the waste bin.  SCREEN_LIVE_Z is refused without a print that
// runs, and INDX_DOCK_ACCEPT has a rule of its own below
export const MOVES = /^(G0|G1|G28|P0|PAUSE|RESUME|CANCEL_PRINT|M24|M600|SDCARD_PRINT_FILE|_PRINT_AFTER_CLEAR|SCREEN_(HOME|PICK|PARK|MOVE|FEED)|(LOAD|UNLOAD|CHANGE)_(FILAMENT|ALL)|PURGE_FILAMENT|INDX_(PICK_TOOL|PARK_NOZZLE|RETRY_CHANGE|FINISH_LOCK|CLEAN_NOZZLE|CLEANER_CALIBRATE|PA_CALIBRATE|TOOL_OFFSET_CALIBRATE|DOCK_CALIBRATE|HEATER_SELFTEST)|_RELEASE_NOZZLE_RUN|COREXY_HOME_CALIBRATE|BED_MESH_CALIBRATE|SHAPER_CALIBRATE|_AUTOLOAD_(LOAD|SPOOL)|_LOAD_FILAMENT_(RUN|AGAIN|DONE)|_CHANGE_(FILAMENT|ALL)_LOAD|_COLD_PULL_(PICK|FILAMENT|FLUSH|PURGE|PACK|PULL|DOCK)|_PRINT_CHANGE_(LOAD|PURGE|RESUME)|_TOOL_CHANGE_CANCEL(?=.* SURE=1)|_WASTEBIN_(EMPTIED|EXTENDED|GO_ON)|_CAL_(AGAIN|BED_DOWN|HOME_FIND|HOME_MEASURE|DOCKS_START|DOCK_GO|DOCK_MEASURE|DOCK_ASIDE|DOCKS_DONE|TOOLS_FIRST|TOOLS_REST|HEIGHT_RUN|BIN_RUN|OFFSETS_RUN|SHAPER_RUN))\b/;
export const JUDGE = `(() => {
  const truth = window.truth = { head: null, job: null, plate: null, tools: 'none', bad: [], sent: [], homes: 0 }, say = (x) => truth.bad.push(x);
  const o = sim.o, tc = () => sim.o.indx_toolchanger, map = () => { const m = sim.o.indx_tool_mapping; return JSON.stringify([m.enabled, m.gcode_to_tool, m.joins]); };
  const free = () => !sim.occupied, MOVES = ${MOVES};
  window.jobStarts = (who) => { truth.job = { who, map: map(), heat: [sim.o.extruder.target, sim.o.heater_bed.target] }; };
  // A print that is over lies on the plate, however it ended, until somebody has looked there (CLEARED).  How many there have been,
  // as the printer counts them: a scheduled one that another print came before is asked about when its time comes
  window.jobEnds = () => { if (truth.job) truth.plate = truth.job.who; truth.job = null; };
  const jobs = () => sim.o.print_stats.job_count + tc().host_prints, ended = sim.ended, stopped = sim.shutdown, boot = sim.boot, after = sim.PRINT_AFTER;
  sim.ended = function (...a) { if (!truth.job) truth.plate = 'this printer'; return ended.apply(this, a); }; sim.shutdown = function (...a) { jobEnds(); return stopped.apply(this, a); }; sim.boot = function (...a) { truth.tools = 'none'; return boot.apply(this, a); };
  sim.PRINT_AFTER = async (a) => { const x = await after.call(sim, a); truth.jobs = jobs(); return x; };
  window.due = async () => { const m = sim.o['gcode_macro PRINT_AFTER'], f = m.file; if (!f || m.asking) return; if (!sim.occupied && truth.jobs !== jobs()) return sim._PRINT_AFTER_START(); m.file = ''; if (sim.occupied) return sim.respond('!! The delayed print of ' + f + " wasn't started because a print is running or paused."); return sim.late(f); };
  // whose command it is
  let mine = false; const answer = sim.answer.bind(sim), script = sim.script.bind(sim), run = sim.run.bind(sim);
  sim.answer = (m, q) => { mine = m === 'printer.gcode.script'; try { return answer(m, q); } finally { mine = false; } };
  sim.script = (t) => script(mine ? t.split('\\n').map((l) => (l.trim() ? l + (/SDCARD_PRINT_FILE|PRINT_AFTER FILE/.test(t) ? '\\v' : '\\t') : l)).join('\\n') : t);
  sim.run = async (line) => {
    const by = line.at(-1), l = line.trim(); if (by !== '\\t' && by !== '\\v') return run(line); truth.sent.push(l);
    if (truth.head !== null && tc().calibrating === null && MOVES.test(l)) say('moves with the printhead in dock ' + truth.head + ': ' + l);
    if (truth.head !== null && /^PRINT_AFTER FILE/.test(l)) say('schedules a print with the printhead in dock ' + truth.head);
    // (Z is homed with the nozzle on the plate, and then the head goes over the middle of it)
    if (truth.plate !== null && /^(SDCARD_PRINT_FILE|PRINT_AFTER FILE|_PRINT_AFTER_CLEAR)\\b/.test(l)) say('starts a print, and the one of ' + truth.plate + ' is still on the plate: ' + l);
    if (truth.plate !== null && !sim.o.toolhead.homed_axes.includes('z') && /^(SCREEN_HOME(?!.*AXES=XY)|G28(?!.* [XY])|G28.* Z)/.test(l)) say('homes Z, and the print of ' + truth.plate + ' is still on the plate: ' + l);
    // (but for the nozzle in a tool change that failed: somebody has to reach in there, and the printer heats it again)
    if (!free() && !(tc().change_due && l === 'M104 S0') && /^(TURN_OFF_HEATERS|M140 S0|M104 S0|SET_HEATER_TEMPERATURE\\b.*TARGET=0)/.test(l)) say('takes the heat of a print: ' + l);
    if (!free() && /^M86[34] R|^INDX_TOOL_MAPPING/.test(l)) say('takes the tools of a print: ' + l);
    if (by === '\\t' && truth.tools === 'other' && /^M86[34] R/.test(l)) say('puts tools back that somebody else has set: ' + l);
    if (/^INDX_DOCK_ACCEPT/.test(l)) {
      const st = sim.o.stepper_enable.steppers; if (st.stepper_x !== false || st.stepper_y !== false) say('measures a dock with a motor on');
      const at = dockside.ui.cal?.at; if (at !== tc().calibrating) say('measures dock ' + tc().calibrating + ', and shows ' + at);
      const x = await run(line); truth.head = null; return x;
    }
    const x = await run(line); if (/^SCREEN_HOME/.test(l)) truth.homes++; return x;
  };
  // what is on the screen, held against what is so.  Notices take a moment: only what stays is wrong
  //   deaf: no notice comes, or nothing at all.  Then nobody can know the rest, but a hand is sent into the printer only as long as it
  // answers, and only where its answer says so
  window.look = (deaf) => {
    const t = document.querySelector('#screen').innerText.replace(/\\u00a0/g, ' '), w = [], st = sim.o.stepper_enable.steppers, off = st.stepper_x === false && st.stepper_y === false, push = /Push the printhead into dock (\\d)/.exec(t);
    if (push && (!off || tc().busy || +push[1] !== tc().calibrating)) w.push('asks to push the printhead into dock ' + push[1] + (off ? '' : ', with a motor on'));
    if (window.quiet && /Push the (printhead|head straight) into dock|pull it straight out/.test(t)) w.push('asks for a hand at a dock while the printer says nothing');
    if (deaf) return w;
    if (/The X and Y motors are off\\./.test(t) && !off) w.push('says that the motors are off');
    // (one that keeps the dock itself starts nothing then, and there is time to move the head)
    if (truth.head !== null && tc().calibrating === null && tc().head_in_dock === undefined && sim.o['gcode_macro PRINT_AFTER'].file) w.push('a print is scheduled with the printhead in dock ' + truth.head);
    if (truth.job && truth.job.map !== map()) w.push('the print of ' + truth.job.who + ' has other tools');
    if (truth.job && truth.job.heat.join() !== [sim.o.extruder.target, sim.o.heater_bed.target].join()) w.push('the print of ' + truth.job.who + ' has lost its heat');
    const stop = document.querySelector('nav .stop'); if (!stop || (stop.disabled && dockside.s.link === 'up' && dockside.s.klippy !== 'shutdown')) w.push('STOP can not be pressed');
    if (/couldn’t display this page/.test(t)) w.push('a page is broken');
    return w;
  };
  // --- a connection that is open, and on which nothing comes (app/api/moonraker.js has it for the real printer).  What was sent
  // arrives when it speaks again, or never.  What does something is held back when nothing came for 3 seconds, and given up 3 later
  const DOES = /^printer\\.(gcode\\.script|print\\.|restart|firmware_restart)|^machine\\.(reboot|shutdown|services)|_item$/;
  window.falls = () => {
    const q = window.quiet = { at: Date.now(), held: [], notify: sim.notify }; sim.notify = (...a) => { q.held.push({ go: () => sim.notify(...a), no() {} }); };
    sim.call = (m, a, check) => new Promise((ok, no) => {
      const waits = Date.now() - q.at > 3000 && DOES.test(m) && !/get_item/.test(m), x = { no, go: async () => { try { const why = waits && check ? await check() : null; if (why) throw new Error(why); ok(await sim.call(m, a)); } catch (e) { no(e); } } };
      q.held.push(x); if (waits) setTimeout(() => { if (window.quiet === q && q.held.includes(x)) { q.held.splice(q.held.indexOf(x), 1); no(new Error(${JSON.stringify(SILENT)})); } }, 3000);
    });
  };
  const over = () => { const q = window.quiet; window.quiet = null; sim.notify = q.notify; delete sim.call; return q.held; };
  window.speaks = () => { for (const x of over()) x.go(); };
  window.drops = () => { const l = over(); sim.up = false; for (const x of l) x.no(Object.assign(new Error('Lost connection to the printer'), { sent: true })); sim.emit('close'); setTimeout(() => sim.start(), 700); };
  // --- for the way on (wayOn).  Only looked at, never changed
  // What the printer waits for, by its macros and its changer
  window.waiting = () => {
    const g = (k) => sim.o['gcode_macro ' + k] || {}, at = (k) => !['none', '', undefined].includes(g(k).step), of = (k, ...f) => k + ' (' + f.map((x) => x + ' ' + JSON.stringify(g(k)[x])).join(', ') + ')', c = tc(), lf = g('LOAD_FILAMENT'), q = g('_FILAMENT_QUEUE');
    return [sim.o.webhooks.state !== 'ready' && 'a new start of Klipper', at('COLD_PULL') && of('COLD_PULL', 'step', 'tool', 'pull'), (lf.waiting || lf.check) && of('LOAD_FILAMENT', 'tool', 'waiting', 'check', 'load'), g('CHANGE_FILAMENT').waiting && of('CHANGE_FILAMENT', 'tool', 'waiting'), (q.waiting || q.loads?.length) && of('_FILAMENT_QUEUE', 'loads', 'waiting'),
      sim.occupied && at('M600') && of('M600', 'step', 'tool'), at('CALIBRATE_PRINTER') && of('CALIBRATE_PRINTER', 'step'), g('PRINT_AFTER').asking && of('PRINT_AFTER', 'file', 'asking'), c.calibrating != null && 'dock ' + c.calibrating + ' is being measured', c.head_in_dock != null && 'the printhead in dock ' + c.head_in_dock,
      c.change_due && 'a failed tool change (' + JSON.stringify(c.change_due) + ')', sim.o.indx_waste_bin?.asking && 'the full bin', sim.o.pause_resume.is_paused && 'a pause', sim.printing && 'a print, ' + sim.o.print_stats.state].filter(Boolean).join(', ');
  };
  // What it has refused at last, since then, in its own words
  window.refusedSince = (n) => (sim.store.slice(n).filter((x) => /^!! /.test(x.message)).at(-1)?.message || '').replace(/^!! (Error evaluating .*?CommandError: )?/, '');
  // The buttons that are there and can be pressed, by their words (what stands small below them, as "Hold", is none of these)
  const words = (b) => { const t = b.innerText || b.getAttribute('aria-label') || '', sub = b.matches('.btn') && b.querySelector('small')?.innerText; return (sub && t.trimEnd().endsWith(sub) ? t.trimEnd().slice(0, -sub.length) : t).replace(/[\\s\u00a0]+/g, ' ').trim().replace(/'/g, '’'); };
  const there = (q) => [...document.querySelectorAll('#screen ' + q)].filter((b) => !b.disabled && !b.closest('[inert]') && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden');
  // Nothing runs, and the page knows how the print stands
  window.rests = () => (sim.up && dockside.s.link === 'up' && sim.o.webhooks.state === 'shutdown' && dockside.s.klippy === 'shutdown') || sim.up && dockside.s.link === 'up' && sim.o.webhooks.state === 'ready' && dockside.s.synced && !tc().busy && !dockside.s.running && sim.o.idle_timeout.state !== 'Printing' && dockside.s.p.print_stats?.state === sim.o.print_stats.state;
  window.offers = () => ({ page: dockside.ui.view + (document.querySelector('.over') ? ', with a dialog' : ''), all: there('main button, .over button').map(words) });
  // Where a finger presses it: null when it is gone, or something lies over it
  window.spot = (q, label) => {
    for (const b of there(q).reverse()) if (!label || words(b) === label) { b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (b.contains(document.elementFromPoint(x, y))) return { x, y, hold: !!b.dataset.hold }; }
    return null;
  };
})()`;

// --- what can happen ---------------------------------------------------
// [how often, when it can happen (in the page), what happens (in the page), until when it takes].  What a person does at this
// screen happens only where its button is there and can be pressed: that is part of what is tested.  Those that happen
// 0 times are for sequences that name them
const button = (label) => `[...document.querySelectorAll('button')].find((b)=>!b.disabled&&!b.closest('[inert]')&&b.innerText.replace(/\\u00a0/g,' ').startsWith(${JSON.stringify(label)}))`;
const FILE = 'cable_clip_4x.gcode', PA = `sim.o['gcode_macro PRINT_AFTER']`, FREE = '!sim.occupied', READY = `sim.o.webhooks.state==='ready'`, AT_REST = `${FREE}&&!sim.waitsForAnswer()&&sim.o.indx_toolchanger.calibrating===null&&!sim.o.indx_toolchanger.busy&&truth.head===null&&sim.o.indx_toolchanger.head_in_dock==null`;
const RUNS = `sim.printing&&!truth.job&&sim.o.print_stats.state==='printing'`, RESTS = `!truth.job&&sim.o.print_stats.state==='paused'`;
const other = (js) => `sim.script(${JSON.stringify(js)}).catch(()=>{})`;
// (a print, or other tools, come in the order of the printer's commands: after what it is at, and only if it is free then.  passed: it was not.
// And STOP can have ended what it was at: nothing begins on a Klipper that has stopped)
const inTurn = (js, when = AT_REST) => `sim.mutex=sim.mutex.then(()=>{if(${READY}&&${when}){${js}}else{window.passed=true}})`;
// (a page can be chosen and used: nothing lies over it, and the pages are not locked)
const REACH = `!!document.querySelector('nav:not(.locked)')&&!document.querySelector('.over')`;
const tap = (label, more = '') => [`!!${button(label)}`, `${more}(${button(label)}).dataset.act&&((b)=>dockside.acts[b.dataset.act](b.dataset.arg,{tag:b.dataset.tag}))(${button(label)})`];
// (on Home, as a person goes there for it, or in the dialog that is there)
const onHome = (label) => { const [is, press] = tap(label); return [`(${REACH}||${is})`, `if(${REACH})dockside.acts.go('home');setTimeout(()=>{if(${is}){${press}}},250)`]; };
const EVENTS = {
  // at this screen
  // (with an empty printhead: a tool in it is parked first.  Not while a command runs, as nobody can park it then, and one that waits for
  // the heat of that tool would never end: it stays in, and the page measures nothing.  And not once something else has closed that page
  // meanwhile: its button is gone then)
  'dock 2': [6, REACH, `if(${AT_REST}&&sim.o.idle_timeout.state!=='Printing'){sim.hold(-1);sim.publish()}dockside.acts.cal('docks');dockside.acts.calpick('2');setTimeout(()=>{if(dockside.ui.cal?.k==='docks')dockside.acts.calrun()},300)`],
  measure: [3, ...tap('Measure dock')], abort: [5, ...tap('Cancel calibration')], 'motors off': [2, ...tap('Turn motors off')],
  // (a dock that another screen has begun, and the screws that were tightened for it: until somebody says so no print starts)
  'take over': [3, ...tap('Take over')], 'all loosened': [6, ...tap('All loosened')],
  // (whoever says so has looked, and has moved it)
  'in the middle': [3, tap('It’s in the middle')[0], `truth.head=null;${tap('It’s in the middle')[1]}`], clear: [3, tap('It’s clear')[0], `truth.head=null;${tap('It’s clear')[1]}`],
  start: [4, REACH, `dockside.acts.go('files');dockside.acts.fopen('${FILE}');setTimeout(()=>{const b=${button('Start print')};if(b)dockside.acts.start('${FILE}',{tag:b.dataset.tag})},350)`],
  schedule: [5, REACH, `dockside.acts.go('files');dockside.acts.fopen('${FILE}');setTimeout(()=>{if(${button('Start later')}){dockside.acts.later('${FILE}');setTimeout(()=>{const b=${button('1 h')};if(b)dockside.acts.laterrun(b.dataset.arg,{tag:b.dataset.tag})},250)}},350)`],
  // (whoever says that the plate is clear has looked there, and has taken off what was on it)
  'plate clear': [2, ...tap('Plate is clear', 'truth.plate=null;')], home: [2, REACH, 'dockside.acts.home()'], fetch: [2, REACH, `dockside.acts.pickup('1')`], cool: [4, REACH, 'dockside.acts.cooldown()'], 'bed off': [1, REACH, 'dockside.acts.bedoff()'],
  // (a touch that comes as the page changes, or on a page that was left open: what it does looks for itself)
  'late home': [2, 'sim.up', 'dockside.acts.home()'], 'late fetch': [2, 'sim.up', `dockside.acts.pickup('2')`], 'late move': [2, 'sim.up', `dockside.acts.jog('X 10')`],
  // (a question of the printer lies over the page that says where the head is.  What is under it can be pressed only when it is gone)
  'cold pull asks': [2, `${FREE}&&sim.up&&!sim.waitsForAnswer()&&sim.o.indx_toolchanger.calibrating===null&&!sim.o.indx_toolchanger.busy`, other('COLD_PULL TOOL=1')],
  answer: [4, ...tap('Continue')], 'answer stop': [4, ...tap('Stop')], 'answer abort': [3, ...tap('Abort')],
  // (the printer asks it when a scheduled print is due and another one has run since)
  'answer clear': [4, `/Is the plate clear/.test(document.querySelector('.over')?.innerText||'')&&${tap('Start print')[0]}`, tap('Start print', 'truth.plate=null;')[1]],
  // (a print of the printer itself.  The last one asks once more, and the same words are on its answer)
  pause: [2, `${RUNS}&&${onHome('Pause')[0]}`, onHome('Pause')[1]], resume: [5, `${RESTS}&&${onHome('Resume')[0]}`, onHome('Resume')[1]], 'cancel print': [2, `(${RUNS}||${RESTS})&&${onHome('Cancel print')[0]}`, onHome('Cancel print')[1]],
  // (twice, as it has to be pressed.  And what is there then: nothing goes on before Klipper has started anew)
  stop: [1, `!!document.querySelector('nav .stop:not([disabled])')`, `dockside.acts.estop();setTimeout(()=>dockside.acts.estop(),150)`], restart: [8, ...tap('Restart firmware'), `sim.o.webhooks.state==='ready'||!!window.quiet`],
  // (put away in another interface: the printer still waits for the answer)
  'prompt closed': [1, 'sim.up&&!!dockside.s.prompt', `sim.respond('// action:prompt_end')`],
  'ok': [3, ...tap('OK')], 'go home': [1, REACH, `dockside.acts.go('home')`],
  // the hand: it pushes where the screen says so
  push: [8, `/Push the (print)?head into dock/.test(document.querySelector('#screen').innerText.replace(/\\u00a0/g,' '))&&truth.head===null&&sim.o.indx_toolchanger.calibrating!==null`, 'truth.head=sim.o.indx_toolchanger.calibrating'],
  // the printer
  'motor on': [2, `sim.o.indx_toolchanger.calibrating!==null`, `sim.o.stepper_enable.steppers={...sim.o.stepper_enable.steppers,stepper_y:true};sim.publish()`],
  'motors unknown': [1, `sim.o.indx_toolchanger.calibrating!==null`, `sim.o.stepper_enable.steppers={stepper_z:false};sim.publish()`],
  'motors known': [2, `sim.o.stepper_enable.steppers.stepper_x===undefined`, `sim.xy(false);sim.publish()`],
  // another screen
  'other aborts': [2, 'sim.o.indx_toolchanger.calibrating!==null&&!sim.o.indx_toolchanger.busy', other('INDX_DOCK_ABORT')],
  'other measures dock 5': [1, `sim.o.indx_toolchanger.calibrating!==null&&!sim.o.indx_toolchanger.busy&&truth.head===null`, other('INDX_DOCK_ABORT\nINDX_DOCK_CALIBRATE DOCK=5')],
  'other sets tools': [2, AT_REST, inTurn(`truth.tools='other';Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[0,2,1,3,4,5,6,7],joins:[]});sim.publish()`)],
  'other prints': [4, AT_REST, inTurn(`sim.toolsTaken?.();truth.tools='job';Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[0,2,1,3,4,5,6,7],joins:[[1,3]]});sim.o.extruder.target=215;sim.o.heater_bed.target=60;Object.assign(sim.o.print_stats,{filename:'${FILE}',state:'printing',job_count:sim.o.print_stats.job_count+1});jobStarts('another screen');sim.publish()`)],
  'computer prints': [3, AT_REST, inTurn(`sim.o.extruder.target=230;sim.o.heater_bed.target=80;sim.hostJob(true);jobStarts('a computer');sim.publish()`)],
  'other ends': [6, '!!truth.job', `jobEnds();sim.toolsOver?.();sim.ofHost=false;sim.o.print_stats.state=sim.o.print_stats.state==='printing'?'complete':'standby';sim.o.extruder.target=0;sim.o.heater_bed.target=0;sim.changerJob();sim.publish()`],
  'print ends': [4, RUNS, `truth.tools='none';sim.finish('complete');sim.publish()`],
  // (a scheduled one: it begins by itself, or the printer asks first)
  'its time comes': [5, `${PA}.file&&!${PA}.asking&&truth.head===null`, inTurn('return due().catch((e)=>sim.respond("!! "+e.message))', 'true')],
  // Its other questions
  'load asks': [1, AT_REST, other('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'), `sim.o['gcode_macro LOAD_FILAMENT'].waiting`],
  'change asks': [1, AT_REST, other('CHANGE_FILAMENT TOOL=1 FILAMENT=PLA'), `sim.o['gcode_macro CHANGE_FILAMENT'].waiting`],
  'change of several asks': [1, AT_REST, other('CHANGE_ALL TOOLS=1,2 FILAMENT=PLA'), `sim.o['gcode_macro _FILAMENT_QUEUE'].waiting`],
  // (these two are for the sequences that name them)
  'setup asks': [0, AT_REST, other('CALIBRATE_PRINTER STEP=docks'), `sim.o['gcode_macro CALIBRATE_PRINTER'].step==='docks'`],
  'setup at a dock': [0, `sim.o['gcode_macro CALIBRATE_PRINTER'].step==='docks'`, `${other('_CAL_DOCKS_START MISSING=0')}`, `sim.o.indx_toolchanger.calibrating!==null&&!!dockside.s.prompt`],
  'other pauses': [1, AT_REST, other('PAUSE'), 'sim.o.pause_resume.is_paused'],
  // (a print of the printer itself, which runs and can be paused.  What stops it comes with its question)
  'print runs': [2, AT_REST, inTurn('sim.scenarios.print.call(sim);sim.publish()'), 'sim.printing'],
  'other pauses the print': [5, RUNS, other('PAUSE'), `sim.o.print_stats.state==='paused'`], 'other cancels the print': [1, `${RUNS}||${RESTS}`, other('CANCEL_PRINT'), '!sim.printing'],
  'print changes filament': [1, RUNS, other('M600'), `sim.o['gcode_macro M600'].step==='unloaded'&&!!dockside.s.prompt`],
  'tool change fails': [1, `${RUNS}&&!!sim.more.nopark`, 'sim.more.nopark()', 'sim.o.indx_toolchanger.change_due?.number>0&&!!dockside.s.prompt'],
  'head gets stuck': [1, `${RUNS}&&!!sim.more.stuck`, 'sim.more.stuck()', 'sim.o.indx_toolchanger.change_due?.number>0&&!!dockside.s.prompt'],
  'bin is full': [1, `${RUNS}&&!!sim.o.indx_waste_bin`, 'sim.scenarios.binfull.call(sim)', 'sim.o.indx_waste_bin.asking&&!!dockside.s.prompt'],
  // the connection
  lost: [2, 'sim.up&&!window.quiet', `sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),700)`],
  // its notices come late, all at once: only what is asked for is answered
  mute: [2, '!window.notify1&&!window.quiet', `window.notify1=sim.notify;sim.notify=function(m,...a){if(m!=='notify_status_update')return notify1.call(sim,m,...a)}`],
  loud: [5, '!!window.notify1', `sim.notify=notify1;window.notify1=null;sim.notify('notify_status_update',structuredClone(sim.o),0);sim.publish()`],
  // nothing comes at all.  It ends, or the page gives it up, and what it has sent since has never arrived
  silent: [2, `sim.up&&dockside.s.link==='up'&&!window.quiet&&!window.notify1`, 'falls()'], speaks: [4, '!!window.quiet', 'speaks()'], 'given up': [2, '!!window.quiet', 'drops()'],
  'record late': [1, '!window.answer1', `window.answer1=sim.answer;sim.answer=function(m,q){if(/^server.database.get_item/.test(m)&&/plate/.test(q?.key||''))return Promise.reject(new Error('Timeout'));return answer1.call(sim,m,q)}`],
  'record back': [3, '!!window.answer1', 'sim.answer=answer1;window.answer1=null'],
};
// What leads on from each page, by the words on its button (the printer's own have a straight apostrophe): the first of them
// that is there is pressed.  What ends something comes before what goes on with it, what goes on with a print before what
// cancels it, and what only closes a page is the last
const WAYS = ['Restart firmware', 'OK', 'Stop', 'No, stop', 'Abort', 'End load', 'End cold pull', 'End pause', 'Show prompt', 'Cancel calibration', 'Turn motors off', 'It’s in the middle', 'It’s clear', 'Plate is clear', 'Printhead is out', 'Try again', 'Turn off nozzle heater', 'Finish tool change', 'Continue change', 'Resume print',
  'All loosened', 'Yes', 'Continue', 'Emptied', 'Resume', 'Skip', 'Finish', 'Done', 'Close', 'Cancel print', 'Later', 'Back', 'Resume setup'];
// Whoever says the first of these has moved the head, and the next has looked at the plate.  Those after that put away what was read, and lead nowhere by themselves.  And
// nobody goes on with a setup that is stopped, before the printer has refused something for it
const HAND = ['It’s in the middle', 'It’s clear', 'Printhead is out'], CLEARED = 'Plate is clear', AWAY = ['OK', 'Close', 'Done', 'Later', 'Back'], REFUSED = ['Resume setup'];
// Klipper has stopped, or starts: then nothing runs at the printer, and only this is drawn
const STOPPED = ['restart', 'ok', 'late home', 'late fetch', 'late move', 'lost', 'silent', 'speaks', 'given up', 'loud', 'record back'];
const able = (n) => `(()=>{try{return ${STOPPED.includes(n) ? '' : `${READY}&&`}!!(${EVENTS[n][1]})}catch{return false}})()`;
const DEAF = `!!window.quiet||!!window.notify1||dockside.s.link!=='up'`;
const names = Object.keys(EVENTS), PAUSES = [0, 40, 250, 700, 1500];

// --- one sequence --------------------------------------------------------
// events: names with a pause behind each ("abort 250"), or null: drawn from the seed as they become possible
async function play(seed, events, next = ahead, { without, first } = {}) {
  const roll = dice(seed), log = [], skipped = [], p = await open(`speed=8${next ? `&port=${next}` : ''}`), blind = !next && seed % 4 === 0, did = []; let wrong = '', idle = 0;
  const js = (x) => p.js(`(async()=>{${x}})()`);
  try {
    await p.js(JUDGE); if (blind) await p.js(`sim._SCREEN_CHECK=undefined;dockside.s.cmds.delete('_SCREEN_CHECK')`);
    if (first) await js(first);
    // (taken off the page: for one that is to have no way on)
    if (without) await p.js(`(()=>{const c=new CSSStyleSheet();c.replaceSync(${JSON.stringify(`${without}{display:none!important}`)});document.adoptedStyleSheets=[...document.adoptedStyleSheets,c]})()`);
    for (let i = 0; i < (events ? events.length : LENGTH) && !wrong; i++) {
      let name, pause;
      if (events) [, name, pause] = /^(.*?)(?: (\d+)ms)?$/.exec(events[i]);
      else {
        const can = await p.js(`JSON.stringify([${names.map(able).join(',')}])`).then(JSON.parse), l = names.filter((_, k) => can[k]), all = l.reduce((a, n) => a + EVENTS[n][0], 0);
        if (!l.length) { if (++idle > 100) throw new Error(`Nothing can happen any more\n events: ${log.join(', ')}`); await sleep(200); i--; continue; }   // (Klipper starts, or the page connects)
        let x = roll() * all; name = l.find((n) => (x -= EVENTS[n][0]) < 0) || l.at(-1); pause = PAUSES[Math.floor(roll() * PAUSES.length)];
      }
      if (!EVENTS[name]) throw new Error(`No event "${name}".  There are: ${names.join(', ')}`);
      if (events && !(await p.js(able(name)))) { skipped.push(name); continue; }   // (not possible here: when events were left out)
      const [, , does, ends] = EVENTS[name], from = ends ? await p.js('(window.passed=false,sim.store.length)') : 0; log.push(`${name} ${pause || 0}ms`); await js(does);
      // (one that was drawn can be refused by now: what this screen has begun a moment before was not there yet when it was drawn.  And
      // this page doesn't hear of its question while nothing comes)
      if (ends && !(await until(p, events ? ends : `(${ends})||window.passed||${DEAF}||refusedSince(${from})`, 40000))) throw new Error(`"${name}" did not come to its end\n events: ${log.join(', ')}`);
      await sleep(+pause || 0);
      wrong = (await said(p))[0] || await stays(p);
    }
    // and at the end everybody is heard again
    if (!wrong) { for (const n of ['speaks', 'loud', 'record back']) if (await p.js(EVENTS[n][1])) { log.push(`${n} 0ms`); await js(EVENTS[n][2]); } await sleep(2500); wrong = (await said(p))[0] || await stays(p); }
    if (!wrong && p.problems.length) wrong = p.problems[0];
    if (!wrong) wrong = await wayOn(p, js, did);
    if (wrong) await p.shot(`order-${seed}`).catch(() => {});
    return { wrong, log, skipped, did, sent: await p.js('JSON.stringify(truth.sent)').then(JSON.parse), blind, next };
  } finally { await p.close(); }
}
// What the screen shows wrong counts when it stays so for longer than a notice, a question or a cancel
// takes: 2.5 seconds.  Not without a connection: then nobody can know.  While nothing comes, or no notice, only what sends a hand
// to a dock is looked at (look)
async function stays(p) {
  let w = await seen(p); for (const end = Date.now() + 2500; w && Date.now() < end; await sleep(80)) { const now = await seen(p); if (now !== w) w = now && w ? now : ''; }
  return w;
}
const seen = (p) => p.js(`(!sim.up||dockside.s.link!=='up'||!dockside.s.synced?'':look(!!(window.quiet||window.notify1||window.answer1))[0]||'')`);

// Is there a way on?  A print that runs is over by then, and the connection is there.  One that is paused waits for somebody.
//   It is pressed with the finger, on what can be seen.  When the printer has refused the home, and nothing of what is here
// leads on, somebody goes to Home, looks there, and waits: the page says of a question that is lost only when nothing has
// run for 3 seconds, and every command that is sent begins that anew.  So no command goes out for longer than that
//   did: what was pressed.  It ends when the printer has homed, or has refused it three times and there was nothing else to press
const QUIET = 7000;
async function wayOn(p, js, did) {
  const get = (x) => p.js(`JSON.stringify(${x})`).then((r) => (r ? JSON.parse(r) : null)), from = await p.js('sim.store.length'), before = await p.js('truth.homes'), there = {}, tried = {}; let vain = 0, quiet = 0, note = '';
  const press = async (q, label = '') => { const at = await get(`spot(${JSON.stringify(q)},${JSON.stringify(label)})`); if (!at) return false; await p.js('dockside.seen?.()'); await p.touch(at.x, at.y, at.hold ? 760 : 60); return true; };   // (a hand that takes its time)
  const home = async () => {   // (its button is on the page Control)
    if (!(await press('nav button[data-arg="control"]'))) return false;
    if (!(await until(p, `!!spot('[data-act="home"]')`, 1500)) && !(await press('[data-act="ctab"][data-arg="move"]'))) return false;
    await until(p, `!!spot('[data-act="home"]')`, 5000); return press('[data-act="home"]');
  };
  for (const end = Date.now() + 180000; Date.now() < end && vain < 3; await sleep(150)) {
    if (await p.js('truth.homes') > before) return (await said(p))[0] || '';
    for (const [when, n] of [[RUNS, 'print ends'], ['!!truth.job', 'other ends']]) if (await p.js(when)) { await js(EVENTS[n][2]); await sleep(600); }
    // (nobody presses anything while it works, and a question that has just come takes no answer for half a second)
    if (!(await p.js('rests()&&!(dockside.s.prompt&&Date.now()-dockside.s.prompt.at<520)'))) continue;
    const { page, all } = await get('offers()'), was = await p.js('waiting()'), times = (x) => tried[`${x}, ${page}, ${was}`] || 0; there[page] = all;
    // (first what was not tried yet.  And what was pressed three times and has changed nothing leads nowhere, but for a dialog that
    // comes up again each time: the Close of a print is refused as long as something waits, and pressing it is what keeps the page from saying so)
    const n = WAYS.filter((x) => all.includes(x) && ((AWAY.includes(x) && /dialog/.test(page)) || times(x) < 3) && (quiet || !REFUSED.includes(x))).sort((a, b) => times(a) - times(b))[0];
    if (n) {
      if (HAND.includes(n)) await js('truth.head=null'); if (n === CLEARED) await js('truth.plate=null'); if (!(await press('main button, #screen .over button', n))) continue;
      did.push(n); tried[`${n}, ${page}, ${was}`] = times(n) + 1;
      // (it has to be over at the printer before the next thing is done.  Then somebody homes, and does not wait any more)
      await until(p, `waiting()!==${JSON.stringify(was)}`, AWAY.includes(n) ? 300 : 2500); await until(p, 'rests()', 40000);
      if (await p.js('waiting()') !== was) quiet = vain = 0;
      continue;
    }
    if (Date.now() < quiet) { if (!/^home/.test(page)) await press('nav button[data-arg="home"]'); continue; }
    if (quiet) vain++; if (vain > 2) break;
    if (await home()) { did.push('home'); await until(p, '!!dockside.s.running', 1000); await until(p, 'rests()', 40000); note = await p.js(`dockside.ui.toast?.text||''`); }   // (it can be the page that refuses: then it says why)
    quiet = Date.now() + QUIET;
  }
  return `no way on: ${did.length ? `pressed at last: ${did.slice(-8).join(', ')}` : 'nothing could be pressed'}, and the printer has not homed.\n it refused: ${await p.js(`refusedSince(${from})`) || 'nothing'}${note ? `\n the page said: ${note}` : ''}\n it waits for: ${await p.js('waiting()') || 'nothing'}\n${Object.entries(there).map(([page, all]) => ` ${page}: ${all.join(' | ') || 'no button'}`).join('\n')}`;
}
// (in the page.  Whether it has come to that)
async function until(p, x, ms) { for (const end = Date.now() + ms; ; await sleep(80)) { if (await p.js(`!!(${x})`)) return true; if (Date.now() > end) return false; } }
const said = (p) => p.js('JSON.stringify(truth.bad)').then(JSON.parse);

// The fewest events that still fail: one after the other is left out
async function shorten(seed, log, next) {
  let l = log; for (let i = l.length - 1; i >= 0; i = Math.min(i, l.length) - 1) { const r = await play(seed, l.filter((_, k) => k !== i), next); if (r.wrong) l = r.log; }   // (what was not possible any more goes, too)
  return l;
}

if (main) {
  let bad = 0, done = 0; const list = (x) => x.split(',').map((e) => e.trim());
  const run = given ? [{ seed: seeds[0] || 1, events: given }] : seeds.length ? seeds.map((seed) => ({ seed })) : [...STORIES.map(([name, seed, events, next, want]) => ({ name, seed, events: list(events), next, want })), ...FIXED.map((seed) => ({ seed })), ...FIXED_415.map((seed) => ({ seed, next: '415' })), ...FIXED_414.map((seed) => ({ seed, next: '414' })), ...FIXED_NEEDS.map((seed) => ({ seed, next: 'needs' })), ...FIXED_FAN.map((seed) => ({ seed, next: 'fan' }))];
  for (const { seed, events = null, name = '', next = ahead, want = {} } of run) {
    if (!myPart()) continue; done++;
    const called = `${name || `order ${seed}`}${next ? `, port ${next}` : ''}`; let r; try { r = await play(seed, events, next, want); } catch (e) { bad++; console.log(`FAILED ${called}\n ${e.message}`); continue; }
    // (a sequence that is given is one that has to happen: one of which nothing was possible has shown nothing, and
    // in a recorded one every event counts)
    if (!r.wrong && events && (name ? r.skipped.length : !r.log.length)) r.wrong = `not possible when its turn came: ${r.skipped.join(', ')}`;
    // (one that is to have no way on has to fail for that, and for nothing else)
    if (want.fails && r.log.length && !r.skipped.length) { r.none = want.fails.test(r.wrong); r.wrong = r.none ? '' : r.wrong || `a way on where there is none: pressed ${r.did.join(', ')}`; }
    // (and the others by the buttons that are meant for it, and with what the printer got from this page)
    let k = 0; for (const x of r.did) if (x === want.by?.[k]) k++;
    if (!r.wrong && k < (want.by?.length || 0)) r.wrong = `the way on was ${r.did.join(', ')}, and not ${want.by.join(', ')}`;
    if (!r.wrong && want.sent && !r.sent.some((x) => `${x} `.startsWith(`${want.sent} `))) r.wrong = `this page has not sent ${want.sent}: ${r.did.join(', ')}`;
    const left = r.skipped.length ? `; not possible, left out: ${r.skipped.join(', ')}` : '';
    if (!r.wrong) { console.log(`ok     ${called}: ${r.log.length} events${r.blind ? ', a printer that can not look itself' : ''}${r.none ? ', and it says so' : ''}${given ? `: ${r.log.join(', ')}` : ''}${left}${given || want.by ? `; the way on: ${r.did.join(', ')}` : ''}`); continue; }
    bad++; const l = short && r.log.length ? await shorten(seed, r.log, next) : r.log;
    console.log(`FAILED ${called}\n ${r.wrong}${left}\n events: ${l.join(', ')}\n sent:   ${r.sent.slice(-12).join(' | ')}\n again:  node --experimental-websocket test/order.mjs ${seed}${next ? ` --${next}` : ''} --events '${l.join(',')}'`);
  }
  if (!given) console.log(`${done} sequences, ${bad} failed`);
  process.exit(bad ? 1 : 0);
}
