// What must stay true, whatever comes first.  A person at this screen, another screen, a computer that
// prints, a hand in the printer and the connection each do something, in an order that a number (the seed)
// decides.  After each of it, and at every single command that this screen sends, the rules of
// docs/SAFETY.md are held against the simulated printer.
//   node --experimental-websocket test/order.mjs              the fixed seeds (part of npm test)
//   node --experimental-websocket test/order.mjs 4711         this seed
//   node --experimental-websocket test/order.mjs 100..160     these
//   node --experimental-websocket test/order.mjs --events 'dock 2,abort,start'      these events, in this order
//   node --experimental-websocket test/order.mjs 4711 --short       ... and looks for the fewest events that fail
// A seed that fails says so with its events, so that they can be run again and become a test in run.mjs.
//
// Two printers, by the seed: one that looks itself whether it is free (_SCREEN_CHECK, all versions of the
// port so far), and every fourth seed one that can not.
import { open, sleep } from './drive.mjs';

// (107, 206 and 213 found the tools of a later print put back, the heat of a print turned off and a print
// scheduled with the printhead in a dock, in Dockside 01f58f9; 4, 8 and 207 a push against a motor that is on)
const FIXED = [1, 2, 3, 4, 5, 6, 7, 8, 107, 206, 207, 213], LENGTH = 16;
const args = process.argv.slice(2), at = args.indexOf('--events'), given = at >= 0 ? args.splice(at, 2)[1].split(',').map((x) => x.trim()) : null;
const short = args.includes('--short'), seeds = args.filter((x) => /^\d/.test(x)).flatMap((x) => { const [a, b] = x.split('..').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });

// (mulberry32: the same numbers for the same seed, on every machine)
const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// --- the judge, inside the page --------------------------------------------
// It knows what is really so (truth), also what no screen is told: where the head stands, and whose job
// runs with which tools and which heat.  Commands of this screen are looked at in the moment in which the
// printer runs them, since that is where a check that was right a second ago can be wrong
const JUDGE = `(() => {
  const truth = window.truth = { head: null, job: null, tools: 'none', bad: [], sent: [] }, say = (x) => truth.bad.push(x);
  const o = sim.o, tc = () => sim.o.indx_toolchanger, map = () => { const m = sim.o.indx_tool_mapping; return JSON.stringify([m.enabled, m.gcode_to_tool, m.joins]); };
  const free = () => !sim.occupied, MOVES = /^(G28|SCREEN_HOME|SCREEN_PICK|SCREEN_PARK|INDX_PICK_TOOL|INDX_DOCK_CALIBRATE|SDCARD_PRINT_FILE|LOAD_FILAMENT|UNLOAD_FILAMENT|CHANGE_FILAMENT|PURGE_FILAMENT|_PRINT_AFTER_CLEAR|G1|G0)\\b/;
  window.jobStarts = (who) => { truth.job = { who, map: map(), heat: [sim.o.extruder.target, sim.o.heater_bed.target] }; };
  window.jobEnds = () => { truth.job = null; };
  // whose command it is
  let mine = false; const answer = sim.answer.bind(sim), script = sim.script.bind(sim), run = sim.run.bind(sim);
  sim.answer = (m, q) => { mine = m === 'printer.gcode.script'; try { return answer(m, q); } finally { mine = false; } };
  sim.script = (t) => script(mine ? t.split('\\n').map((l) => (l.trim() ? (/SDCARD_PRINT_FILE|PRINT_AFTER FILE/.test(t) ? '\\u0002' : '\\u0001') + l : l)).join('\\n') : t);
  sim.run = async (l) => {
    const by = l.charCodeAt(0); if (by > 2) return run(l); l = l.slice(1).trim(); truth.sent.push(l);
    if (truth.head !== null && tc().calibrating === null && MOVES.test(l)) say('moves with the printhead in dock ' + truth.head + ': ' + l);
    if (truth.head !== null && /^PRINT_AFTER FILE/.test(l)) say('schedules a print with the printhead in dock ' + truth.head);
    if (!free() && /^(TURN_OFF_HEATERS|M140 S0|M104 S0|SET_HEATER_TEMPERATURE\\b.*TARGET=0)/.test(l)) say('takes the heat of a print: ' + l);
    if (!free() && /^M86[34] R|^INDX_TOOL_MAPPING/.test(l)) say('takes the tools of a print: ' + l);
    if (by === 1 && truth.tools === 'other' && /^M86[34] R/.test(l)) say('puts tools back that somebody else has set: ' + l);
    if (/^INDX_DOCK_ACCEPT/.test(l)) {
      const st = sim.o.stepper_enable.steppers; if (st.stepper_x !== false || st.stepper_y !== false) say('measures a dock with a motor on');
      const at = dockside.ui.cal?.at; if (at !== tc().calibrating) say('measures dock ' + tc().calibrating + ', and shows ' + at);
      const x = await run(l); truth.head = null; return x;
    }
    return run(l);
  };
  // what is on the screen, held against what is so.  Notices take a moment: only what stays is wrong
  window.look = () => {
    const t = document.querySelector('#screen').innerText.replace(/\\u00a0/g, ' '), w = [], st = sim.o.stepper_enable.steppers, off = st.stepper_x === false && st.stepper_y === false, push = /Push the printhead into dock (\\d)/.exec(t);
    if (push && (!off || tc().busy || +push[1] !== tc().calibrating)) w.push('asks to push the printhead into dock ' + push[1] + (off ? '' : ', with a motor on'));
    if (/The X and Y motors are off\\./.test(t) && !off) w.push('says that the motors are off');
    if (truth.head !== null && tc().calibrating === null && sim.o['gcode_macro PRINT_AFTER'].file) w.push('a print is scheduled with the printhead in dock ' + truth.head);
    if (truth.job && truth.job.map !== map()) w.push('the print of ' + truth.job.who + ' has other tools');
    if (truth.job && truth.job.heat.join() !== [sim.o.extruder.target, sim.o.heater_bed.target].join()) w.push('the print of ' + truth.job.who + ' has lost its heat');
    const stop = document.querySelector('nav .stop'); if (!stop || (stop.disabled && dockside.s.link === 'up' && dockside.s.klippy !== 'shutdown')) w.push('STOP can not be pressed');
    if (/couldn’t display this page/.test(t)) w.push('a page is broken');
    return w;
  };
})()`;

// --- what can happen ---------------------------------------------------
// [how often, when it can happen (in the page), what happens (in the page)].  What a person does at this
// screen happens only where its button is there and can be pressed: that is part of what is tested
const button = (label) => `[...document.querySelectorAll('button')].find((b)=>!b.disabled&&!b.closest('[inert]')&&b.innerText.replace(/\\u00a0/g,' ').startsWith(${JSON.stringify(label)}))`;
const FILE = 'cable_clip_4x.gcode', PA = `sim.o['gcode_macro PRINT_AFTER']`, FREE = '!sim.occupied', AT_REST = `${FREE}&&sim.o.indx_toolchanger.calibrating===null&&!sim.o.indx_toolchanger.busy&&truth.head===null`;
const other = (js) => `sim.script(${JSON.stringify(js)}).catch(()=>{})`;
// (a print, or other tools, come in the order of the printer's commands: after what it is at, and only if it is free then)
const inTurn = (js) => `sim.mutex=sim.mutex.then(()=>{if(${AT_REST}){${js}}})`;
// (a page can be chosen and used: nothing lies over it, and the pages are not locked)
const REACH = `!!document.querySelector('nav:not(.locked)')&&!document.querySelector('.over')`;
const tap = (label, more = '') => [`!!${button(label)}`, `${more}(${button(label)}).dataset.act&&((b)=>dockside.acts[b.dataset.act](b.dataset.arg,{tag:b.dataset.tag}))(${button(label)})`];
const EVENTS = {
  // at this screen
  'dock 2': [6, REACH, `dockside.acts.cal('docks');dockside.acts.calpick('2');dockside.acts.calrun()`],
  measure: [3, ...tap('Measure dock')], abort: [5, ...tap('Cancel calibration')], 'motors off': [2, ...tap('Turn motors off')],
  // (whoever says so has looked, and has moved it)
  'in the middle': [3, tap('It’s in the middle')[0], `truth.head=null;${tap('It’s in the middle')[1]}`], clear: [3, tap('It’s clear')[0], `truth.head=null;${tap('It’s clear')[1]}`],
  start: [4, REACH, `dockside.acts.go('files');dockside.acts.fopen('${FILE}');setTimeout(()=>{const b=${button('Start print')};if(b)dockside.acts.start('${FILE}',{tag:b.dataset.tag})},350)`],
  schedule: [5, REACH, `dockside.acts.go('files');dockside.acts.fopen('${FILE}');setTimeout(()=>{if(${button('Start later')}){dockside.acts.later('${FILE}');setTimeout(()=>{const b=${button('1 h')};if(b)dockside.acts.laterrun(b.dataset.arg,{tag:b.dataset.tag})},250)}},350)`],
  'plate clear': [2, ...tap('Plate is clear')], home: [2, REACH, 'dockside.acts.home()'], fetch: [2, REACH, `dockside.acts.pickup('1')`], cool: [4, REACH, 'dockside.acts.cooldown()'], 'bed off': [1, REACH, 'dockside.acts.bedoff()'],
  'ok': [3, ...tap('OK')], 'go home': [1, REACH, `dockside.acts.go('home')`],
  // the hand: it pushes where the screen says so
  push: [8, `/Push the printhead into dock/.test(document.querySelector('#screen').innerText.replace(/\\u00a0/g,' '))&&truth.head===null&&sim.o.indx_toolchanger.calibrating!==null`, 'truth.head=sim.o.indx_toolchanger.calibrating'],
  // the printer
  'motor on': [2, `sim.o.indx_toolchanger.calibrating!==null`, `sim.o.stepper_enable.steppers={...sim.o.stepper_enable.steppers,stepper_y:true};sim.publish()`],
  'motors unknown': [1, `sim.o.indx_toolchanger.calibrating!==null`, `sim.o.stepper_enable.steppers={stepper_z:false};sim.publish()`],
  'motors known': [2, `sim.o.stepper_enable.steppers.stepper_x===undefined`, `sim.xy(false);sim.publish()`],
  // another screen
  'other aborts': [2, 'sim.o.indx_toolchanger.calibrating!==null&&!sim.o.indx_toolchanger.busy', other('INDX_DOCK_ABORT')],
  'other measures dock 5': [1, `sim.o.indx_toolchanger.calibrating!==null&&!sim.o.indx_toolchanger.busy&&truth.head===null`, other('INDX_DOCK_ABORT\nINDX_DOCK_CALIBRATE DOCK=5')],
  'other sets tools': [2, AT_REST, inTurn(`truth.tools='other';Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[0,2,1,3,4,5,6,7],joins:[]});sim.publish()`)],
  'other prints': [4, AT_REST, inTurn(`truth.tools='job';Object.assign(sim.o.indx_tool_mapping,{enabled:true,gcode_to_tool:[0,2,1,3,4,5,6,7],joins:[[1,3]]});sim.o.extruder.target=215;sim.o.heater_bed.target=60;sim.o.print_stats.filename='${FILE}';sim.o.print_stats.state='printing';jobStarts('another screen');sim.publish()`)],
  'computer prints': [3, AT_REST, inTurn(`sim.o.extruder.target=230;sim.o.heater_bed.target=80;sim.hostJob(true);jobStarts('a computer');sim.publish()`)],
  'other ends': [6, '!!truth.job', `truth.job=null;sim.host=false;sim.o.print_stats.state=sim.o.print_stats.state==='printing'?'complete':'standby';sim.o.extruder.target=0;sim.o.heater_bed.target=0;sim.changerJob();sim.publish()`],
  'print ends': [4, `sim.printing&&!truth.job`, `truth.tools='none';sim.finish('complete');sim.publish()`],
  // the connection
  lost: [2, 'sim.up', `sim.up=false;sim.emit('close');setTimeout(()=>sim.start(),700)`],
  // its notices come late, all at once: only what is asked for is answered
  mute: [2, '!window.notify1', `window.notify1=sim.notify;sim.notify=function(m,...a){if(m!=='notify_status_update')return notify1.call(sim,m,...a)}`],
  loud: [5, '!!window.notify1', `sim.notify=notify1;window.notify1=null;sim.notify('notify_status_update',structuredClone(sim.o),0);sim.publish()`],
  'record late': [1, '!window.answer1', `window.answer1=sim.answer;sim.answer=function(m,q){if(/^server.database.get_item/.test(m)&&/plate/.test(q?.key||''))return Promise.reject(new Error('Timeout'));return answer1.call(sim,m,q)}`],
  'record back': [3, '!!window.answer1', 'sim.answer=answer1;window.answer1=null'],
};
const names = Object.keys(EVENTS), PAUSES = [0, 40, 250, 700, 1500];

// --- one sequence --------------------------------------------------------
// events: names with a pause behind each ("abort 250"), or null: drawn from the seed as they become possible
async function play(seed, events) {
  const roll = dice(seed), log = [], p = await open('speed=8'), blind = seed % 4 === 0; let wrong = '';
  const js = (x) => p.js(`(async()=>{${x}})()`), said = async () => (await p.js('JSON.stringify(truth.bad)').then(JSON.parse));
  try {
    await p.js(JUDGE); if (blind) await p.js(`sim._SCREEN_CHECK=undefined;dockside.s.cmds.delete('_SCREEN_CHECK')`);
    for (let i = 0; i < (events ? events.length : LENGTH) && !wrong; i++) {
      let name, pause;
      if (events) [, name, pause] = /^(.*?)(?: (\d+)ms)?$/.exec(events[i]);
      else {
        const can = await p.js(`JSON.stringify([${names.map((n) => `(()=>{try{return !!(${EVENTS[n][1]})}catch{return false}})()`).join(',')}])`).then(JSON.parse), l = names.filter((_, k) => can[k]), all = l.reduce((a, n) => a + EVENTS[n][0], 0);
        let x = roll() * all; name = l.find((n) => (x -= EVENTS[n][0]) < 0) || l.at(-1); pause = PAUSES[Math.floor(roll() * PAUSES.length)];
      }
      if (!EVENTS[name]) throw new Error(`No event "${name}".  There are: ${names.join(', ')}`);
      if (events && !(await p.js(`(()=>{try{return !!(${EVENTS[name][1]})}catch{return false}})()`))) continue;   // (not possible here: when events were left out)
      log.push(`${name} ${pause || 0}ms`); await js(EVENTS[name][2]); await sleep(+pause || 0);
      wrong = (await said())[0] || await stays(p);
    }
    // and at the end everybody is heard again
    if (!wrong) { for (const n of ['loud', 'record back']) if (await p.js(EVENTS[n][1])) { log.push(`${n} 0ms`); await js(EVENTS[n][2]); } await sleep(2500); wrong = (await said())[0] || await stays(p); }
    if (!wrong && p.problems.length) wrong = p.problems[0];
    if (wrong) await p.shot(`order-${seed}`).catch(() => {});
    return { wrong, log, sent: await p.js('JSON.stringify(truth.sent.slice(-12))').then(JSON.parse), blind };
  } finally { await p.close(); }
}
// What the screen shows wrong counts when it stays so for longer than a notice, a question or a cancel
// takes: 2.5 seconds.  Not while no notice comes, or without a connection: then nobody can know
async function stays(p) {
  let w = await seen(p); for (const end = Date.now() + 2500; w && Date.now() < end; await sleep(80)) { const now = await seen(p); if (now !== w) w = now && w ? now : ''; }
  return w;
}
const seen = (p) => p.js(`(!sim.up||dockside.s.link!=='up'||!dockside.s.synced||window.notify1||window.answer1?'':look()[0]||'')`);

// The fewest events that still fail: one after the other is left out
async function shorten(seed, log) {
  let l = log; for (let i = l.length - 1; i >= 0; i--) { const less = l.filter((_, k) => k !== i); if ((await play(seed, less)).wrong) l = less; }
  return l;
}

let bad = 0; const run = given ? [seeds[0] || 1] : seeds.length ? seeds : FIXED;
for (const seed of run) {
  let r; try { r = await play(seed, given); } catch (e) { bad++; console.log(`FAILED order ${seed}\n ${e.message}`); continue; }
  if (!r.wrong) { console.log(`ok     order ${seed}: ${r.log.length} events${r.blind ? ', a printer that can not look itself' : ''}${given ? `: ${r.log.join(', ')}` : ''}`); continue; }
  bad++; const l = short ? await shorten(seed, r.log) : r.log;
  console.log(`FAILED order ${seed}\n ${r.wrong}\n events: ${l.join(', ')}\n sent:   ${r.sent.join(' | ')}\n again:  node --experimental-websocket test/order.mjs ${seed} --events '${l.join(',')}'`);
}
if (!given) console.log(`${run.length} seeds, ${bad} failed`);
process.exit(bad ? 1 : 0);
