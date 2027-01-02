// Calibration: what the printer has to learn about itself.
//
// The commands of the port do not ask anything, so this page leads: what
// it is for, what has to be ready, the run, and what came out.  Each is
// one or more commands, sent one after the other, so that a row of them
// can end between two.
import { host, syncPlate, lookOnly, live, s, gcode, takeError, clearErrors, onLine, jobNow, jobSince, toldSince, statusNow, coolAfter, renew, whole, jobKnown, session, addError, since, most, notHot, noHeat, readProfiles, putIn, toldIn, notePut, noteTight, tightNoted, noteRead, steady, askFirst, notSent, UNSENT, endedBy, STOPPED } from '../store.js';
import { ui, set, acts, icon, btn, heatBtn, coldSays, esc, deg, tools, tool, held, occupied, back, ink, toast, profileOf, radio, radios, pressed, seen, macro, handFirst, heldUp, headFull, parkFirst, leftIn, headOut, homeDone, lostHome, xy, coolDown, atWork, handWhy, heatNow, watchHand, askNow, messageOf, HANDS, whose, handLost, askWhose, takeHand, dropHand, followHand, WHOSE, TAKE, worksOn, waitsNow, stillMoves, onlyAlone, byHand, STILL, WAIT, docksLeft, toolIn, looseNow, screwsWhy } from '../ui.js';
import { boardSays, BOARD } from '../rules.js';
import { offsetPlot, bedMap, shaperBars, paBars, heatLine, dockArt, mm } from './charts.js';
import { setup, setupBar } from './setup.js';
import { lateToo, MOVES, startsSoon, dueFirst, dueSlot } from './plate.js';

const has = (o) => s.have?.has(o);
const docks = () => s.p.indx_toolchanger?.docks || [];
const mesh = () => { const m = s.p.bed_mesh?.probed_matrix; return m?.[0]?.length ? m : null; };
const spread = (m) => { const v = m.flat(); return Math.max(...v) - Math.min(...v); };
const list = (ts) => ts.map((t) => `T${t}`).join(', ');

// (the printer has said nothing of it: that is not "all is well")
const NOTHING = ['No current reading', ''];
// In the order that a new printer needs them.  "state": a line for the
// card, [text, 'good' | 'w' | '']
//   "need": what has to be ready.  What a hand does for it is there twice: as what to do, and as how it is then ('' the page
// says it already).  While a scheduled print can start by itself nobody is asked to do it, and Start still can be held: so it is
// said then what has to be so (see needs)
const BED = ['Clear the bed', 'The bed is clear'], KEEP = ['Keep your hands out of the printer', ''];
const CAL = {
  sensors: { icon: 'filament', title: 'Filament sensors', time: 'a few seconds', object: 'indx_filament_sensors', before: 'load or empty the tools',
    // ("All set" only when every tool has a sensor that says what it sees)
    state: () => {
      const a = s.p.indx_filament_sensors?.sensors; if (!Array.isArray(a)) return NOTHING;
      const all = tools().map((t) => a[t.n]), count = (...k) => all.filter((x) => k.includes(x)).length;
      const unset = count('not_calibrated'), off = count('disconnected'), none = all.length - unset - off - count('has_filament', 'no_filament');
      const bad = [unset && `${unset} uncalibrated`, off && `${off} disconnected`, none && `${none} without readings`].filter(Boolean);
      const of = boardSays(s.p.indx_filament_sensors.state); if (of !== 'now') bad.unshift(of === 'last' ? 'no answer from the sensor board' : 'read only when Klipper started');
      return bad.length ? [bad.join(', ').replace(/^./, (x) => x.toUpperCase()), 'w'] : ['All sensors calibrated', 'good'];
    },
    what: 'Calibrate the sensors using the current filament state. The printer won’t move or heat up.',
    // (a board that is read only when Klipper starts is calibrated by what it said then)
    need: () => [['Load all tools or leave all tools empty', 'All tools are loaded, or all tools are empty'], { now: 'The diagram on the left shows the current sensor readings', last: 'The sensor board has to answer again before the printer can calibrate the sensors', start: ['Then restart Klipper before you calibrate. The printer uses what the sensors read when Klipper started.', 'Klipper was restarted after that. The printer uses what the sensors read when Klipper started.'] }[boardSays(s.p.indx_filament_sensors?.state)]] },
  homing: { icon: 'home', title: 'Homing', time: '1 min', object: 'corexy_home_refine',
    state: () => { const c = s.p.corexy_home_refine?.calibrated; return typeof c !== 'boolean' ? NOTHING : c ? ['Calibrated', 'good'] : ['Not calibrated', 'w']; },
    what: 'Finds the X and Y home position to a fraction of a motor step. Accurate homing helps the printhead line up with each dock.',
    need: [BED, ['Clear the printhead’s path', 'The printhead’s path is clear'], KEEP] },
  docks: { icon: 'grid', title: 'Docks', time: '1 min per dock', object: 'indx_toolchanger',
    state: () => { const d = docks(), n = d.filter(Boolean).length; return !d.length ? NOTHING : n < d.length ? [n ? `${d.length - n} of ${d.length} still unmeasured` : 'Not measured', 'w'] : tightNoted() ? [`Measured. ${looseNow() ? 'Loosen the screws' : 'The screws are tight'}`, 'w'] : ['All measured', 'good']; },
    what: 'Measures each dock’s position. When prompted, push the printhead into the dock by hand and let go before starting the measurement.',
    need: () => [[held() >= 0 ? `Park T${held()} first. The printhead has to be empty` : 'Keep the printhead empty', 'The printhead is empty'], ['Tighten the silver screw on each dock', 'The silver screw on each dock is tight'], ['After measuring all docks, loosen each silver screw exactly one turn', ''], ['Stay at the printer', 'You can stay at the printer']] },
  heaters: { icon: 'bed', title: 'Heater test', time: '2 to 15 min', object: 'indx_heater_selftest',
    // (skipped: the printer refused the test as it began, or left that heater out.  The result before it is gone then, and a test that
    // was refused must not look like none.  With no result of the other one either, neither is tested)
    // (running: while it tests, the printer has both of them as failed, and sets what it found as it ends)
    state: () => { const t = s.p.indx_heater_selftest || {}, r = [t.nozzle, t.bed]; return t.running ? ['Test in progress', ''] : r.includes('failed') ? ['Failed', 'w'] : r.every((x) => x === 'passed') ? ['Passed', 'good'] : r.includes('skipped') ? [`${!r.includes('passed') ? 'Heaters' : t.bed === 'passed' ? 'Nozzle' : 'Bed'} not tested`, 'w'] : ['No full test since startup', '']; },
    // (the printer's own test target: it stays below the nozzle's highest temperature)
    get what() { const n = Math.round(s.p.indx_heater_selftest?.nozzle_target); return `The printer picks up a tool if needed, heats the nozzle to ${n > 0 ? `${n} °C` : 'its test temperature'}, and heats the bed at full power for one minute.`; },
    need: [BED, ['Make sure any loaded filament can briefly withstand the test temperature', 'Any loaded filament can briefly withstand the test temperature'], 'The printer waits for hot components to cool before testing'] },
  bin: { icon: 'bin', title: 'Bin position', time: '1 min', object: 'indx_nozzle_cleaner',
    state: () => { const o = s.p.indx_nozzle_cleaner?.origin_offset; return !Array.isArray(o) ? NOTHING : o && (o[0] || o[1]) ? [`${mm(o[0])}, ${mm(o[1])} mm`, 'good'] : ['Not calibrated', 'w']; },
    what: 'The nozzle probes the bin wall so the printer can align it with the center of the cleaning brush.',
    need: [['Use a clean 0.4 mm nozzle with the heater off and the temperature at or below 50 °C', 'The 0.4 mm nozzle is clean, with its heater off, and at or below 50 °C'], ['Install the waste bin and nozzle cleaner', 'The waste bin and nozzle cleaner are installed'], ['Watch the first run and be ready to use STOP', 'You can watch the first run and use STOP']] },
  offsets: { icon: 'target', title: 'Tool offsets', time: '3 min per tool', object: 'indx_tool_offset',
    state: () => { const b = tools().filter((t) => t.stale), a = s.p.indx_nozzles?.stale_offsets; return !Array.isArray(a) || a.length < tools().length ? NOTHING : b.length ? [b.length === tools().length ? 'Not measured' : `${list(b.map((t) => t.n))} not measured`, 'w'] : ['All measured', 'good']; },
    what: 'Measures nozzle positions so prints line up across tools. Recheck offsets after replacing a nozzle. X and Y measurements require the tool offset sensor.',
    need: [['Clean and clear the bed', 'The bed is clean and clear'], ['Load filament in each tool if automatic purging and wiping are enabled', 'Each tool has filament, if automatic purging and wiping are enabled'], KEEP] },
  bed: { icon: 'bed', title: 'Bed mesh', time: '4 min', object: 'bed_mesh',
    state: () => (mesh() ? [`${spread(mesh()).toFixed(2)} mm height difference`, 'good'] : ['Not measured', '']),
    what: 'Probes the bed at multiple points to map surface height. Use the map to check for uneven areas.',
    need: [['Install a clean, empty print sheet', 'A clean, empty print sheet is installed'], ['Select your usual bed temperature', '']] },
  shaper: { icon: 'control', title: 'Vibrations', time: '5 min', object: 'indx_accelerometer',
    state: () => { const c = s.shaper; return c?.shaper_freq_x ? [`X ${c.shaper_freq_x}, Y ${c.shaper_freq_y} Hz`, 'good'] : ['Not measured', 'w']; },
    what: 'The printhead vibrates at increasing frequencies to measure resonance along X and Y. Input shaping uses these measurements to reduce ringing.',
    need: [BED, ['Place the printer on a stable surface and remove anything on top', 'The printer is on a stable surface with nothing on top'], 'Humming and rattling are normal during this test', ['Pick up a tool before starting', 'A tool is in the printhead']] },
  pa: { icon: 'nozzle', title: 'Pressure advance', time: 'Less than 1 min per tool', object: 'indx_pressure_advance',
    state: () => { const r = (s.p.indx_pressure_advance?.results || []).filter((v) => v != null).length; return r ? [`${r} tool${r > 1 ? 's' : ''} measured`, 'good'] : ['Not measured', '']; },
    what: 'Measures how quickly nozzle pressure responds to changes in flow. Use the result to improve corners and seams.',
    need: [['Load filament in the selected tools', 'The selected tools are loaded'], ['Allow about 30 to 60 mm of filament per tool for this test. The filament goes into the waste bin.', 'Each has about 30 to 60 mm of filament for this test. The filament goes into the waste bin.']] },
};
const ORDER = Object.keys(CAL);
// (before: what somebody would do for it, for "before you ...".  While the head moves for something else nobody is asked for it either: its
// words change at once, and what stands above them comes when that takes longer than a moment, or the page would jump with each light)
const needs = ({ need, before = 'get the printer ready for this' }, due) => `${due ? dueFirst(due, before) : worksOn() ? `<p class="w err out">${icon('warn', 30)}<span>${MOVES}</span></p>` : ''}${due || worksOn() ? '<p>Start only if all of this is so already:</p>' : ''}<ul class="need">${(typeof need === 'function' ? need() : need).map((x) => [x].flat().at(due || atWork() ? -1 : 0)).filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

// --- the list ----------------------------------------------------------
const NAMES = [[/filament_sensors/, 'Filament sensors'], [/home_refine/, 'Homing'], [/dock\d/, 'Docks'], [/cleaner/, 'Bin position'], [/tool\d|indx_tool_offset|indx_nozzles/, 'Tool offsets'], [/bed_mesh/, 'Bed mesh'], [/input_shaper/, 'Vibrations'], [/heater_bed/, 'Bed heater']];
export function unsaved() {
  const c = s.p.configfile; if (!c?.save_config_pending) return [];
  const keys = Object.entries(c.save_config_pending_items || {}).flatMap(([k, v]) => Object.keys(v || {}).map((o) => `${k} ${o}`));
  return [...new Set(keys.map((k) => NAMES.find(([r]) => r.test(k))?.[1] || k.split(' ')[0]))];
}
export function calibration() {
  const left = unsaved(), led = ['waits', 'runs'].includes(setup().k);   // (led: the printer's own setup has the word, one step here would cross it)
  return `<div class="cals">${ORDER.map((k, i) => { const c = CAL[k], ok = has(c.object), [t, cls] = ok ? c.state() : ['Unavailable on this printer', '']; return `<button class="cal ${ok ? '' : 'off'}" data-act="cal" data-arg="${k}" ${ok && !led ? '' : 'disabled'}><i>${i + 1}</i><div><strong>${c.title}</strong><span class="${cls}">${cls === 'good' ? icon('check', 24) : cls === 'w' ? icon('warn', 24) : ''}${esc(t)}</span></div></button>`; }).join('')}</div>
   ${left.length ? `<div class="unsaved"><span>${icon('warn', 34)}<b>Unsaved changes: ${esc(left.join(', '))}</b></span>${btn('Save', 'calsave', { cls: 'primary', off: occupied() || s.running > 0 })}</div>` : setupBar() || `<p class="tip">For initial calibration, run steps 1 through 9 in order. After that, repeat only the steps affected by a change.</p>`}`;
}
// (what is saved is all that waits then: with something else in it than was read here it is asked again)
acts.calsave = () => { const what = unsaved().join(', '); set({ sheet: { k: 'confirm', title: 'Save the results?', text: `${what}. Saving restarts Klipper. This takes a few seconds.${lateToo()}`, yes: 'Save', no: 'Not now', good: true, rest: true, run: async () => { const gone = since(), { runs, why } = await askFirst(jobNow()); if (gone()) return addError(`${gone()}Save the results again if you still want to.`, 'Changes weren’t saved'); if (runs === null) return addError(`Couldn’t check whether a print is active (${why}). Try again.`, 'Changes weren’t saved'); if (runs) return toast('Print in progress. Save after the print ends.'); if (unsaved().join(', ') !== what) { if (unsaved().length) acts.calsave(); return toast('The unsaved results changed. Check them, then save again.'); } set({ cal: null, view: 'care', care: 'cal' }); gcode('SAVE_CONFIG'); } } }); };

// --- one calibration ---------------------------------------------------
const fresh = (k) => ({
  k, state: 'intro', lines: [], note: '', t0: 0, hist: [],
  pick: k === 'docks' ? docks().map((d, i) => (d ? -1 : i)).filter((i) => i >= 0) : k === 'pa' ? tools().filter((t) => !t.empty).map((t) => t.n) : [],
  bed: 60, queue: [], at: null, stop: false, grid: null, axes: null, results: {},
});
acts.cal = (k) => { const c = fresh(k); if (k === 'docks' && !c.pick.length) c.pick = []; set({ view: 'care', care: 'cal', sheet: null, cal: c }); if (k === 'pa' && !s.profiles) readProfiles(); };
// Why it can not heat to what it needs, or '': known before anything moves.  (Pressure advance: as far as
// the printer lists its materials.  What it says with the tool in the head is looked at again then.  DOES: what it sends)
const DOES = (c) => (c.k === 'pa' ? 'INDX_PA_CALIBRATE' : SCRIPT[c.k]?.(c) || '');
const tooHot = (c) => {
  if (noHeat(DOES(c))) return noHeat().text;
  if (c.k === 'bed') return notHot('bed', c.bed);
  if (c.k !== 'pa') return '';
  if (!s.limits) return c.pick.length ? notHot('nozzle', 1) : '';
  const hot = c.pick.map((n) => ({ n, v: profileOf(tool(n).type)?.nozzle })).filter(({ v }) => notHot('nozzle', v));
  return hot.length ? `${hot.map(({ n, v }) => `T${n} needs ${v} °C`).join(', ')}, and this printer allows ${most('nozzle')} °C at most. Deselect ${hot.length > 1 ? 'these tools' : 'this tool'} to measure the others.` : '';
};
acts.uncal = () => { if (ui.cal && !busy()) set({ cal: null }); };
// (a print has the screen, also when the head has not been moved away from its dock.  And a screen that only
// looks can do nothing about it)
export const busy = () => ['run', 'hand', 'next', 'temp'].includes(ui.cal?.state) || (ui.cal?.state === 'aside' && !occupied() && !lookOnly());
const up = (o) => ui.cal && set({ cal: { ...ui.cal, ...o } });
acts.calpick = (n) => { const p = new Set(ui.cal.pick); p.has(+n) ? p.delete(+n) : p.add(+n); up({ pick: [...p].sort((a, b) => a - b) }); };
acts.calall = () => up({ pick: ui.cal.k === 'pa' ? tools().filter((t) => !t.empty).map((t) => t.n) : docks().map((_, i) => i) });
acts.calbed = (v) => up({ bed: +v });

// A bed that was heated takes long to be as it was: "Cold" is for a bed
// that is, and is not heated.  It is not waited for, because nothing but
// STOP would end that.
const COLD = 40;
const bedWarm = () => { const b = s.p.heater_bed || {}; return b.target > 0 || !(b.temperature <= COLD); };
acts.bedoff = () => coolDown('M140 S0');
const first04 = () => (held() >= 0 && tool(held()).noz?.diameter === .4 ? held() : tools().find((t) => t.noz?.diameter === .4 && docks()[t.n])?.n ?? -1);
// Every one that moves begins with a SCREEN_ macro (see control.js): the
// way out of the waste bin, wherever the head was left.  While the printer
// does not have them it refuses the first line, and nothing moves.
// (a tool that was just picked up is not locked tight yet: the first extrusion does that, and it pushes on the load
// cell, which takes some seconds to come to rest.  What measures with it, or shakes it, has it tightened first, as the
// printer's own setup does)
const locks = () => (s.cmds?.has('INDX_FINISH_LOCK') ? 'INDX_FINISH_LOCK\nG4 P5000\n' : '');
const SCRIPT = {
  sensors: (c, a) => `INDX_FILAMENT_SENSOR_CALIBRATE FILAMENT=${a}`,
  homing: () => 'SCREEN_HOME AXES=XY\nCOREXY_HOME_CALIBRATE',
  heaters: () => `SCREEN_PICK TOOL=${held() >= 0 ? held() : Math.max(0, docks().findIndex(Boolean))}\nINDX_HEATER_SELFTEST`,
  bin: () => `SCREEN_HOME AXES=XY\nSCREEN_PICK TOOL=${first04()}\n${locks()}INDX_CLEANER_CALIBRATE`,
  offsets: (c, a) => `SCREEN_HOME\nINDX_TOOL_OFFSET_CALIBRATE${a === 'stale' ? ' STALE=1' : ''}`,
  bed: (c) => `SCREEN_HOME\n${c.bed ? `M190 S${c.bed}` : 'M140 S0'}\nINDX_CLEAN_NOZZLE FOR_PROBING=1\nBED_MESH_CALIBRATE\nM140 S0\nM104 S0`,
  shaper: () => `SCREEN_HOME\n${locks()}SHAPER_CALIBRATE`,
};
// (what has a question of its own, which comes up when the button is held: see askHand)
const ASKED = ['record', 'tight', 'unsure'];
// (those that fetch a tool or put one away: not while the screws of the docks are tight.  Measuring the docks
// is what they are tight for, with an empty head: see dock)
// (Z is homed with a nozzle, and an empty head fetches one for that)
const fetches = (k) => ['heaters', 'bin', 'offsets', 'pa'].includes(k) || (['bed', 'shaper'].includes(k) && held() < 0);
// (what it has heated goes off: that is no step of it)
const interrupted = async (heat, why) => { clearErrors(); await coolAfter(heat); up({ state: 'failed', note: `${why}No more commands were sent. Start the calibration again if you still want it.` }); };
// (a print has begun since, whoever sends it, also one that is over again: nothing more is sent, no
// heat is touched, since that is the print's now, and it takes a new start)
const taken = () => { clearErrors(); up({ state: 'failed', note: 'A print started, so the calibration stopped. No more commands were sent. Start it again after the print ends.' }); };
const failure = () => takeError() || 'Calibration stopped without an error message';

acts.calrun = async (a) => {
  const c = ui.cal; if (occupied()) return toast('Print in progress');
  if (c.k !== 'sensors' && (heldUp(fetches(c.k)) || stillMoves())) return;
  if (tooHot(c)) return toast(tooHot(c));
  if (c.k === 'docks') return dock(c.pick[0], c.pick.slice(1));
  if (c.k === 'pa') return pressure();
  up({ state: 'run', lines: [], note: '', t0: steady(), hist: [], grid: c.k === 'bed' ? [] : null, axes: c.k === 'shaper' ? { x: { fits: [] }, y: { fits: [] } } : null, arg: a });
  const nozzle = s.p.extruder?.target, bedWas = s.p.heater_bed?.target, gone = since(), begun = jobSince();
  if (c.k === 'bed' && !c.bed) { const read = await renew(['heater_bed']); if (gone()) return interrupted({ nozzle }, gone()); if (begun() || occupied()) return taken(); if (!whole(read, ['heater_bed']) || bedWarm() || stillMoves()) return up({ state: 'intro' }); }   // (another screen can have begun something meanwhile)
  const ok = await gcode(SCRIPT[c.k](c, a), c.k === 'sensors' ? undefined : onlyAlone(() => byHand(fetches(c.k))));
  // The mesh as the printer has it now: the status can come after the end
  // of the script, and what it had before is an older bed.  Not read: no result.
  if (ok && c.k === 'bed') { const m = await statusNow({ bed_mesh: ['probed_matrix'] }).then((r) => r?.bed_mesh?.probed_matrix, () => null); return up({ state: 'result', mesh: m?.[0]?.length ? m : null }); }
  if (ok) return up({ state: 'result' });
  const note = failure(); if (!notSent(note)) await coolAfter({ bed: c.k === 'bed' && c.bed !== bedWas ? c.bed : 0, nozzle });
  up({ state: 'failed', note });
};

// Docks: one at a time, the hand in between.  The printer says which dock
// waits for the hand (calibrating), and refuses everything else until it is
// answered.  So that step is here whoever began it: this page before it was
// loaded again or lost the printer, or another screen.
let ended = null;   // { n, till }: answered here, and the printer has not said so yet
let found = null;   // { n, of }: the last dock that the printer has said it measured, whoever asked for it
// (it says that in a line, and its status says apart from that that it waits for the dock no more.  Either of them can be here
// first.  So a dock that ended at another screen is not called given up while the line can still come: the command that says it
// still runs then.  That is waited for, and not for longer than LINE, as something else can be at work by now)
const LINE = 5000; let untold = 0;   // untold: since when a dock has ended without that line, by performance.now()
onLine((text) => { const m = /^(?:\/\/ )?Dock (\d+): x=/.exec(text); if (m) found = { n: +m[1], of: session() }; });
export function followDock() {
  followHand();
  const tc = s.p.indx_toolchanger || {}, n = tc.calibrating ?? null, c = ui.cal, mine = c?.k === 'docks' && (busy() || c.state === 'aside');
  if (c?.state === 'temp' && occupied()) c.answer(null);   // (a temperature that is asked for: not for a print.  See pressure)
  // (out of there, says the printer: that goes for what a page from before it could do that has noted, too)
  if (toldIn() === null && toldOf === session() && n === null) notePut(null); toldOf = toldIn() === null ? '' : session();
  if (homeDone() && n === null) notePut(null);
  if (c?.state === 'aside' && putIn() === null) { ui.cal = { ...c, state: c.then, then: null }; return; }   // (homed since, by whomever, or somebody said it at another screen)
  // (another dock by now: somebody has done with that one at another screen, and left the next one)
  if (c?.state === 'aside' && toldIn() !== null && toldIn() !== c.at) { ui.cal = { ...c, at: toldIn(), note: '' }; return; }
  // (a dock of the printer's own setup: its question is the one to answer, with what it does
  // before and after.  This page's buttons would measure the dock behind its back)
  if (['waits', 'runs'].includes(setup().k)) { if (mine && c.seen) ui.cal = null; return; }
  if (n !== null && !tc.busy && ended?.n !== n) notePut(n);
  if (n !== null && !tightNoted()) noteTight([], null);   // (begun at a console, or by a screen that notes nothing)
  noteDue(c);
  // (somebody has said at another screen that the screws are loose: before the next dock they have to be tight again)
  if (c?.k === 'docks' && c.state === 'next' && noteRead() && !tightNoted()) return tighten(c.queue);
  // (asked again as long as somebody waits for it: has another screen said that the head is out, and are the
  // motors off?)
  if ((c?.state === 'aside' || (c?.state === 'hand' && xy() === 'unknown')) && !asking) asking = setTimeout(() => { asking = 0; const st = ui.cal?.state; if (st === 'aside') syncPlate(); if (['aside', 'hand'].includes(st) && xy() === 'unknown') renew(['stepper_enable'], true); }, 3000);
  if (n === null || (ended && steady() > ended.till)) ended = null;
  if (n !== null) untold = 0;
  if (s.running || (n !== null && ended?.n === n)) return;
  if (n !== null) {
    const state = tc.busy ? 'run' : 'hand';
    if (mine && c.at === n && c.state === state) { c.seen = true; return; } if (state === 'hand') found = null;
    Object.assign(ui, { view: 'care', care: 'cal', sheet: null, viewer: null, picker: null, cal: { ...(mine ? c : { ...fresh('docks'), pick: [] }), state, at: n, note: tc.busy ? 'in' : '', queue: mine && c.at === n ? c.queue : [], seen: true } });
    return;
  }
  // (measured or given up at another screen, and the printer is still at it: where the head is it says after that)
  if (toldIn() !== null && atWork()) return;
  // (answered elsewhere, and said so: who waits here for that dock would push the head into it once more)
  if (mine && c.seen && !['next', 'aside'].includes(c.state)) {
    const got = found?.n === c.at && found.of === session(), results = got ? { ...c.results, [c.at]: true } : c.results;
    if (!got && atWork() && !occupied()) { if (!untold) { untold = performance.now(); setTimeout(() => set({}), LINE + 20); } if (performance.now() - untold < LINE) return; }
    ui.cal = aside({ ...fresh('docks'), at: c.at, results, there: got ? c.at : null, state: Object.keys(results).length ? 'result' : 'intro' }); if (!got && ui.cal.state !== 'aside') toast(`The calibration of dock ${c.at} ended at another screen.`);
  }
  // (the page was loaded anew since, or Klipper has restarted.  Not over a question of the printer, which can be
  // this one.  And a setup that was stopped there is gone on with from the Home page, which says so, and then it asks)
  else if (!mine && leftIn() !== null && !s.prompt && (toldIn() === null || setup().k !== 'stopped') && !occupied() && !lookOnly() && !ui.flow) Object.assign(ui, { view: 'care', care: 'cal', sheet: null, viewer: null, picker: null, cal: aside(fresh('docks')) });
}
let asking = 0, toldOf = '';   // (toldOf: the connection in which the printer has named a dock last)
// The printer took a command of this screen for the word that the head is out, and nobody has said that: it is asked for
// here then, as for a printer that doesn't keep the dock itself.  (after the status has said that it let go of it)
export const stillIn = (n) => { toldOf = ''; return notePut(n, true); };
// Is a page open that asks for a hand at the head?  (the printer is asked again and again until it is not: watchHand)
const asksHand = () => live() && !occupied() && ui.cal?.k === 'docks' && (['hand', 'aside'].includes(ui.cal.state) || (ui.cal.state === 'result' && tightNoted()));
// Why nobody may pull the head out of a dock now ('' go on, 'motors': somebody has to turn them off first)
const pull = () => (s.running > 0 ? 'moving' : handWhy());
// A dock that was given up, or could not be measured: the home position is gone, and the head can stand in
// the dock.  What comes next would home from there.  So somebody moves it away first, and says so.  (then: the
// state that comes after that.  Once X and Y are homed nothing is due, whoever has done that)
const aside = (c) => (leftIn() !== null ? { ...c, at: leftIn(), state: 'aside', then: c.state } : c);
// (a tap that comes when that isn't so any more is answered as well, and not only drawn over)
acts.dockaside = async () => { const c = ui.cal; if (c?.state !== 'aside') return; if (occupied()) return toast('Print in progress'); await askNow(); const why = pull(); if (!['', 'motors'].includes(why)) { set({}); return toast(`${HANDS[why]} Nothing was sent. Try again.`); } await headOut(c.at ?? undefined); if (ui.cal?.state === 'aside' && putIn() === null) up({ state: ui.cal.then, then: null }); };
// The docks that are picked here and not measured yet go with the note of the tight screws, for as long as this page goes on
// with them (docksDue in store.js).  Not over what another screen has noted since
let due = [];
const picked = (c) => (c?.k === 'docks' && ['run', 'hand', 'next', 'failed'].includes(c.state === 'aside' ? c.then : c.state) ? c.queue : []);
function noteDue(c) { const was = due, now = picked(c); if (String(now) === String(was)) return; due = now; if (tightNoted()) noteTight(now, was); }
// (at another screen, or here, to park a tool that came into the head since.  What to do about it the page says, when there is time for a hand)
const UNDONE = 'Somebody said that the dock screws are loose.', tighten = (pick) => { ui.cal = { ...fresh('docks'), pick, note: UNDONE }; };
async function dock(n, queue) {
  // (it homes first, and the printer would put a tool that is in the head away: into a dock whose screw is tight by now)
  if (occupied()) return toast('Print in progress'); if (heldUp(held() >= 0)) return; if (headFull()) return toast(headFull());
  // (seen: nothing yet of the printer in this dock.  Its answer can be here before its status)
  const was = ui.cal, gone = since(), begun = jobSince(); ended = found = null; due = queue; up({ state: 'run', at: n, queue, note: '', seen: false });
  // (that the screws are tight by now, and whose hand it is, is known to every screen before anything moves: see tightNoted
  // and whoseHand)
  const kept = await noteTight(queue) && await takeHand(n, false); if (!ui.cal) return; if (gone()) return interrupted(undefined, gone()); if (begun() || occupied()) { dropHand(); return taken(); }
  if (!kept) { due = picked(was); noteTight(due); set({ cal: was }); return addError('The printer didn’t save that a dock calibration begins, so nothing was sent. Try again.', `Dock ${n} wasn’t measured`); }
  // (that can have taken its time.  So it is looked at once more, and the printer is asked right before: is a tool in the head
  // by now, or on its way there, or does something else work?)
  const full = headFull(); if (full || heldUp(false) || stillMoves()) { dropHand(); set({ cal: was }); if (full) toast(full); return; }
  const ok = await gcode(`SCREEN_HOME AXES=XY\nINDX_DOCK_CALIBRATE DOCK=${n}`, () => headFull() || (waitsNow(false, true) ? WAIT : true), { ask: true });
  // (refused.  With a connection that was lost it isn't: the printer goes there, and that dock is still for this page)
  if (ok === false && !gone()) dropHand(); if (ui.cal) up(ok ? { state: 'hand' } : { state: 'failed', note: failure() });
}
// (another screen can have ended that dock and begun the next.  The number goes with the command, but the port
// of 2026-12 measures whichever dock waits when it comes: so it is asked right before, and what it says has to
// be the dock where somebody has put the head)
const NO_HAND = {
  contact: 'The printer isn’t responding. Nothing was sent.', quiet: 'The printer didn’t say that it’s standing still. Nothing was sent. Keep your hands out, then try again.', print: 'Print in progress', job: 'Couldn’t check whether a print is active. Nothing was sent. Try again.', other: 'The dock calibration changed. Nothing was sent. Check which dock is shown before you hold again.',
  moving: 'The printer is moving. Nothing was sent. Keep your hands out until it stops.', on: 'The X and Y motors are on. Nothing was sent. Don’t push the printhead.', motors: 'Couldn’t read whether the X and Y motors are off. Nothing was sent. Try again.',
  theirs: 'This dock is being calibrated at another screen. Nothing was sent. Keep your hands out of the printer.', soon: 'The other screen has to see first that you took over. Nothing was sent. Try again in a moment.', unread: 'Couldn’t check whether another screen is calibrating this dock. Nothing was sent. Try again.',
};
acts.dockin = async (a) => {
  const n = +a, of = session(), here = () => ui.cal?.k === 'docks' && ui.cal.state === 'hand' && ui.cal.at === n && session() === of;
  if (occupied()) return toast('Print in progress'); if (!here()) return set({});
  const early = handWhy(n) || whose(n); if (early) { set({}); return toast(NO_HAND[early] || NO_HAND.job); }   // (the page doesn't ask for it at this moment)
  const read = await renew(['indx_toolchanger', 'print_stats', 'stepper_enable', 'idle_timeout']); await Promise.all([askNow(), askWhose()]); const tc = s.p.indx_toolchanger || {};
  if (occupied()) return toast('Print in progress');
  if (!here() || (read && ((tc.calibrating !== undefined && tc.calibrating !== n) || tc.busy))) { set({}); return toast('The dock calibration changed. Nothing was sent. Check which dock is shown before you hold again.'); }
  if (!read || !jobKnown(read) || (tc.calibrating !== undefined && read.indx_toolchanger?.calibrating === undefined)) return toast('Couldn’t check which dock the printer is waiting for. Nothing was sent. Try again.');
  // (and nothing holds the head, or moves: that is asked last of all)
  const why = read.stepper_enable?.steppers ? handWhy(n, true) || whose(n) : 'motors'; if (why) { set({}); return toast(NO_HAND[why] || NO_HAND.job); }
  up({ state: 'run', note: 'in' });
  const ok = await gcode(`INDX_DOCK_ACCEPT DOCK=${n}`, () => !handWhy(n) && !whose(n)); ended = { n, till: steady() + 2000 }; if (ok) { notePut(null); if (toldIn() !== null) await renew(['indx_toolchanger']); } if (!ui.cal) return;   // (measured: the printer has driven out of the dock)
  // (its command has ended, and the printer has been asked since: X and Y that are homed now were homed by
  // it, so the head is out of the dock)
  if (!ok) { const note = failure(), st = await renew(['toolhead', 'indx_toolchanger', ...(has('stepper_enable') ? ['stepper_enable'] : [])]); if (st && !lostHome()) notePut(null);
    // (it was refused before anything moved, and the same dock waits still: the head has to go in once more, maybe)
    if (ui.cal && st && s.p.indx_toolchanger?.calibrating === n && !s.p.indx_toolchanger.busy) { ended = null; return up({ state: 'hand', note, told: false }); }
    if (ui.cal) set({ cal: aside({ ...ui.cal, state: 'failed', note }) }); if (ui.cal?.state === 'aside' && xy() !== 'off') acts.dockfree(); return; }
  up({ results: { ...ui.cal.results, [n]: true }, state: ui.cal.queue.length ? 'next' : 'result', note: '', seen: false });
};
acts.dockabort = async () => {
  const n = ui.cal.at, of = session(); clearErrors(); if (ui.cal.note) up({ note: '' });
  const ok = await gcode(`INDX_DOCK_ABORT DOCK=${n}`); if (ok) ended = { n, till: steady() + 2000 }; await renew(['toolhead', 'indx_toolchanger']);
  // (it wasn't: the same dock waits still, and its page says why)
  if (!ok && live() && session() === of && ui.cal?.k === 'docks' && ui.cal.at === n && s.p.indx_toolchanger?.calibrating === n) return up({ state: 'hand', note: takeError() || 'The calibration wasn’t canceled. Try again.', told: false });
  if (ok === false && live() && session() === of && s.p.indx_toolchanger?.calibrating !== n) takeError();   // (another screen has canceled it just before: that is what was wanted)
  if (ui.cal) set({ cal: aside({ ...ui.cal, seen: false, state: Object.keys(ui.cal.results || {}).length ? 'result' : 'intro', note: '' }) });
};
// (the screws were tightened a while ago: is that still so?  The record is read, as another screen can have taken the note away)
const goOn = async (n, queue) => {
  if (stillMoves()) return; const c = ui.cal, read = await syncPlate(); if (ui.cal !== c) return;
  if (!read) return toast('Couldn’t check whether the dock screws are still tight. Nothing was sent. Try again.');
  if (tightNoted()) return dock(n, queue); tighten([n, ...queue]); set({});
};
acts.docknext = () => goOn(ui.cal.queue[0], ui.cal.queue.slice(1));
acts.dockagain = () => goOn(ui.cal.at, ui.cal.queue);

// What the filament in tool n wants, from the printer and no guess: with the
// tool in the head it says so.  Without a profile somebody has to choose.
// { temp }, { note } why not, or null: not this tool
// (an answer that was on its way when the printer told of another tool or material is about the one
// before: it is asked again.  The tool is that of the changer as well, and both are of one answer)
const ABOUT = ['active_tool', 'name', 'has_parameters', 'nozzle'];
async function heatOf(n) {
  for (let chosen = null, name, old = 0; ;) {
    const turned = toldSince('indx_toolchanger tool', ...ABOUT.map((x) => `filaments ${x}`)), r = await statusNow({ filaments: ABOUT, indx_toolchanger: ['tool'] }).catch(() => null), f = r?.filaments;
    if (f && turned() && old++ < 5) continue;
    if (!f || turned()) return { note: `Couldn’t read the temperature settings for T${n}. Try measuring it again.` };
    const other = [f.active_tool, r.indx_toolchanger?.tool].find((x) => x !== undefined && x !== n);
    if (other !== undefined) return { note: `${other >= 0 ? `The printhead holds T${other}. Expected T${n}` : `The printhead isn’t holding T${n}`}. No measurement was taken.` };
    if (f.has_parameters && f.nozzle > 0) { const no = notHot('nozzle', f.nozzle, 'preset'); return no ? { note: `T${n} can’t be measured. ${no}` } : { temp: f.nozzle }; }
    // (and right before it goes on: does anything else work by now?  Then it is asked again)
    const same = chosen && f.name === name; if (same && !stillMoves()) return { temp: chosen };
    name = f.name; if (!ui.cal) return null;
    const temp = same ? chosen : null; chosen = await new Promise((answer) => up({ state: 'temp', temp, name, answer }));
    up({ state: 'run', answer: null }); if (!chosen) return null;
  }
}
acts.caltemp = (v) => ui.cal?.state === 'temp' && !notHot('nozzle', +v) && up({ temp: +v });
acts.calheat = () => { const c = ui.cal; if (c?.state === 'temp' && c.temp && !occupied() && !notHot('nozzle', c.temp) && !stillMoves()) c.answer(c.temp); };
acts.calskip = () => { const c = ui.cal; if (c?.state === 'temp' && !stillMoves()) c.answer(null); };   // (the next tool is fetched then, or this one parked)
// Pressure advance: a command for each tool, so that it can end between.  It measures whatever tool is
// in the head when its turn comes: so the tool is said once more in the same script, which nothing gets
// in between of (it is there already, and nothing moves)
//   This page leads that row, so it ends with the tool that is being measured when the page loses the printer or is loaded
// anew: nobody goes on with the others then, or parks that one.  So the row is noted, also where the browser keeps it over a
// reload, for this tab alone: at any other one it would look interrupted while it goes on here.  followRow says it, once.
// A tab that is copied takes the note along, though.  So who finds one asks the other tabs first, and who leads that row answers
// { era: what has ended since is said by it (endedBy), id, pick, was: what the printer had for each tool before, got: measured in it, skipped }
let row = null, rowOf = null, anew = false, shown = false, asked = 0;   // (asked: when the other tabs were)
const rowKey = () => `dockside.row ${host()}`, tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('dockside.row') : null, ANSWER = 500;
if (tabs) tabs.onmessage = ({ data: { asks, led } }) => { if (asks && row?.id === asks && ui.cal?.k === 'pa' && busy()) tabs.postMessage({ led: asks }); if (led && anew && row?.id === led) { noteRow(null); set({}); } };
const noteRow = (o) => { row = o; rowOf = host(); anew = false; try { if (host()) o ? sessionStorage.setItem(rowKey(), JSON.stringify(o)) : sessionStorage.removeItem(rowKey()); } catch { /* no place for it */ } };
const rowNow = () => {
  if (host() && rowOf !== host()) { rowOf = host(); try { const o = JSON.parse(sessionStorage.getItem(rowKey())); row = ['pick', 'was', 'got', 'skipped'].every((k) => Array.isArray(o?.[k])) ? o : null; anew = !!row; } catch { row = null; } if (anew && tabs) { asked = performance.now(); tabs.postMessage({ asks: row.id }); setTimeout(() => set({}), ANSWER + 20); } }
  return asked && performance.now() - asked < ANSWER ? null : row;
};
// (the tool that was being measured is measured to its end: then the printer has another number for it than before.  And
// what it has forgotten since, as Klipper was restarted, is not measured)
const value = (n) => s.p.indx_pressure_advance?.results?.[n], measured = (n) => typeof value(n) === 'number' && (row.got.includes(n) || value(n) !== row.was[n]);
const missing = () => (row ? row.pick.filter((n) => !row.skipped.includes(n) && !measured(n) && !tool(n).empty) : []);
export function followRow(dead) {
  if (!rowNow()) return;
  // (after a stop everything is measured anew, and its page says what there is to say.  A print clears the results)
  if (dead) { shown = false; if (s.klippy === 'shutdown') noteRow(null); return; }
  if (occupied()) return noteRow(null);
  const c = ui.cal;
  if (c?.k === 'pa' && busy()) { shown = false; return; }
  if (c?.k === 'pa' && c.state === 'failed') { shown = true; if (c.cut) c.results = Object.fromEntries(row.pick.filter(measured).map((n) => [n, value(n)])); return; }
  if (c?.k === 'pa' || shown) return noteRow(null);   // (done, begun anew, or read and left)
  if ([c, s.prompt, ui.flow, ui.picker, ui.sheet, ui.fils, ui.fil, ui.readings].some(Boolean) || s.running > 0 || lookOnly() || !Array.isArray(s.p.indx_pressure_advance?.results)) return;
  if (!missing().length && (atWork() || held() < 0)) return atWork() ? undefined : noteRow(null);   // (it was at its end)
  Object.assign(ui, { view: 'care', care: 'cal', viewer: null, cal: { ...fresh('pa'), pick: row.pick, state: 'failed', cut: true, note: `${anew ? 'This page was loaded again' : endedBy(row.era) === STOPPED ? 'The printer was stopped or restarted' : 'The connection to the printer was lost'} during the calibration. No more commands were sent.` } });
  followRow();
}
// What is left of it, on the page of a row that has stopped
function rowSays() {
  const on = s.p.indx_pressure_advance?.running && held() >= 0 ? held() : -1, left = missing().filter((n) => n !== on), says = [on >= 0 && `T${on} is still being measured.`, left.length ? `Not measured: ${list(left)}.` : on < 0 && 'All selected tools were measured.', on < 0 && held() >= 0 && `T${held()} is in the printhead.`];
  return `${worksOn() ? `<p class="w err out">${icon('warn', 30)}<span>${MOVES}</span></p>` : ''}<p>${says.filter(Boolean).join(' ')}</p>`;
}
async function pressure() {
  // (me: another page of a calibration can be here by the time that an answer comes)
  const gone = since(), begun = jobSince(), before = { nozzle: s.p.extruder?.target }, me = {}, mine = () => ui.cal?.me === me; let queue = [...ui.cal.pick]; up({ state: 'run', stop: false, results: {}, note: '', me, cut: false });
  noteRow({ era: s.era, id: Math.random().toString(36).slice(2), pick: queue, was: [...(s.p.indx_pressure_advance?.results || [])], got: [], skipped: [] });
  // (STOP, also one that did not reach the printer, ends it before the next command, whichever that is)
  while (queue.length && mine() && !ui.cal.stop) {
    if (gone()) return interrupted(before, gone()); if (begun()) return taken();
    const n = queue[0]; queue = queue.slice(1); up({ at: n, queue });
    const nozzle = s.p.extruder?.target, out = (v) => { up({ results: { ...ui.cal.results, [n]: v } }); const k = v === 'skipped' ? 'skipped' : typeof v === 'number' ? 'got' : ''; if (row && k) noteRow({ ...row, [k]: [...row[k], n] }); }; let ok = await gcode(`SCREEN_PICK TOOL=${n}`, onlyAlone()), heat = null;
    if (ok && mine() && !gone() && !begun()) { heat = await heatOf(n); if (!mine()) return; if (gone()) return interrupted({ nozzle }, gone()); if (begun()) return taken(); if (!heat) { out('skipped'); continue; } ok = !heat.note && await gcode(`SCREEN_PICK TOOL=${n}\nINDX_PA_CALIBRATE TEMP=${heat.temp} FEEDRATE=5`, onlyAlone()); }
    if (!mine()) return; if (gone()) return interrupted({ nozzle }, gone()); if (begun()) return taken(); if (!ok) { const note = heat?.note || failure(); if (heat || !notSent(note)) await coolAfter({ nozzle }); return up({ state: 'failed', note }); }
    // The command is done before its result is in the status: so it is asked
    const r = (await statusNow({ indx_pressure_advance: ['results', 'failures'] }).catch(() => null))?.indx_pressure_advance;
    // (0 is a result too)
    if (mine()) out(r?.failures?.[n] ? 'failed' : r?.results?.[n] ?? 'unread');
  }
  if (mine() && gone()) return interrupted(before, gone()); if (mine() && begun()) return taken();
  if (mine()) { up({ at: null }); await gcode('SCREEN_PARK', onlyAlone()); if (mine()) up({ state: 'result' }); }
}
acts.calstop = () => { const { queue } = ui.cal; up({ stop: true }); if (row) noteRow({ ...row, pick: row.pick.filter((n) => !queue.includes(n)) }); };

// What the commands say on the way is the progress
onLine((text) => {
  const c = ui.cal; if (!c || c.state !== 'run') return;
  const t = text.replace(/^\/\/ /, ''); let m;
  if (c.k === 'bed' && (m = /probe: at ([\d.]+),([\d.]+) .*z=(-?[\d.]+)/.exec(t))) return void c.grid.push([+m[1], +m[2], +m[3]]);
  if (c.k === 'shaper') {
    const ax = c.axes, now = c.axis || 'x';
    if ((m = /Testing axis (\w)/.exec(t))) { if (c.axis) ax[c.axis].done = true; c.axis = m[1].toLowerCase(); }
    else if ((m = /Testing frequency (\d+)/.exec(t))) ax[now].now = +m[1];
    else if ((m = /parameters for (\w) axis/.exec(t))) { for (const k of 'xy') { ax[k].done = true; ax[k].now = null; } c.axis = m[1].toLowerCase(); }
    else if ((m = /Fitted shaper '(\w+)' frequency = ([\d.]+) Hz \(vibrations = ([\d.]+)%/.exec(t))) ax[now].fits.push({ name: m[1], freq: +m[2], vib: +m[3] });
    else if ((m = /with '(\w+)', suggested max_accel <= (\d+)/.exec(t))) { const f = ax[now].fits.find((x) => x.name === m[1]); if (f) f.acc = +m[2]; }
    else if ((m = /Recommended shaper_type_(\w) = (\w+), shaper_freq_\w = ([\d.]+)/.exec(t))) ax[m[1]].best = { name: m[2], freq: +m[3], acc: ax[m[1]].fits.find((x) => x.name === m[2])?.acc };
    return;
  }
  c.lines = [...c.lines, t.split('\n')[0]].slice(-5);
});
export function sample() { const c = ui.cal; if (c?.k === 'heaters' && c.state === 'run') { const t = (steady() - c.t0) / 1000; if (!c.hist.length || t - c.hist.at(-1)[0] > .4) c.hist.push([t, s.p.extruder?.temperature || 0, s.p.heater_bed?.temperature || 0]); } }

// --- pictures, one for each --------------------------------------------
const meshCfg = () => { const m = s.meshCfg || {}, n = [m.probe_count ?? 7].flat(); return { lo: m.mesh_min || [10, 10], hi: m.mesh_max || [240, 195], nx: n[0], ny: n[1] ?? n[0] }; };
function meshRows(c) {
  const { lo, hi, nx, ny } = meshCfg(), r = Array.from({ length: ny }, () => Array(nx).fill(null)), at = (v, i, n) => Math.min(n - 1, Math.max(0, Math.round((v - lo[i]) / (hi[i] - lo[i]) * (n - 1))));
  if (c.state === 'result' && c.k === 'bed') return c.mesh || r;
  if (c.state !== 'run' || !c.grid) return mesh() || r;
  for (const [x, y, z] of c.grid) r[at(y, 1, ny)][at(x, 0, nx)] = z;
  return r;
}
// Why a heater was skipped is kept until the next test, and can say what to do in the printer ("Check that dock 0 holds a nozzle.").  While a
// print runs, or a scheduled one can start by itself, this page asks nobody for that.  So it shows only what it knows to be a mere
// fact then, and nothing of words that it doesn't know: those can begin with what to do.  All of it is there once no print can start.
//   (the first five lines: why the printer doesn't begin.  Then: why it skips one, and how one fails.  The test ends with a row of those.
// The last line is this page's own, see failure)
const FACT = new RegExp(`^(?:(?:Heater self-test: )?(?:nozzle|bed) (?:skipped|failed) - )?(?:${[
  /The INDX head (?:is not ready|has faults|has no heater|is holding a nozzle, but the printer doesn't know which one)/,
  /The printer doesn't know which nozzle is in the INDX head/,
  /There is no nozzle in the INDX head(?:, and no dock is calibrated to get one from)?/,
  /Couldn't (?:pick up|park) tool \d+|Dock \d+ isn't calibrated/,
  /No trigger on \w+ after full movement/,
  /the test didn't (?:start|finish)|the nozzle left the head|it's still at \d+C, and the test only starts below \d+C/,
  /the heat break fan isn't turning \(\d+ rpm\), and the nozzle can't be heated without it/,
  /it isn't heating \(less than \d+C in \d+s\)|it didn't reach \d+C in \d+s \(it's at \d+C\)|its temperature can't be read/,
  /the heater coil drew (?:only )?[\d.]+A \((?:the limit is [\d.]+A|at least [\d.]+A is expected)\)/,
  /\d+C after \d+s at full power \(\d+C to \d+C is expected\)/,
  /INDX hotend thermal runaway: the heater used enough energy for \d+C, but the nozzle measures \d+C/,
  /Calibration stopped without an error message/,
].map((x) => x.source).join('|')})(?:\\.|$)`);
// (of a row of them only the last one can end with a period)
const facts = (t) => (t || '').split('; ').map((x) => FACT.exec(x)?.[0]).filter(Boolean).map((x, i, all) => (i < all.length - 1 ? x.replace(/\.$/, '') : x)).join('; ');
const handsOut = () => occupied() || !!startsSoon(), wentWrong = (t) => (!handsOut() ? messageOf(t) : notSent(t) ? UNSENT : facts(t));
// The error of a test that was started here stands on the same page.  When nothing of its reason is left (keptBack), the page says that
// there is one, and when it is shown.  Without that somebody takes what an earlier test has skipped a heater for as the reason
const keptBack = (t) => handsOut() && !!t && t !== UNSENT && (notSent(t) || !facts(t));
const whyNot = (t) => (!keptBack(t) ? wentWrong(t) : `${notSent(t) ? `${UNSENT} The reason is` : 'The printer gave a reason. It’s'} shown here ${occupied() ? 'after the print ends' : 'once no print can start'}.`);
const noteOf = (c) => (c.k === 'heaters' ? whyNot(c.note) : messageOf(c.note));
const PIC = {
  // (what is not read now is of another time: see boardSays)
  sensors: () => { const f = s.p.indx_filament_sensors, of = boardSays(f?.state); return `${BOARD[of] ? `<p class="w err">${icon('warn', 26)}<span>${BOARD[of]}</span></p>` : ''}<div class="sens">${tools().map((t) => { const st = f?.sensors?.[t.n], was = of !== 'now' && { has_filament: 'filament', no_filament: 'empty' }[st]; return `<div><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span class="${st === 'not_calibrated' || was ? 'w' : st === 'has_filament' ? 'good' : ''}">${was ? `${of === 'last' ? 'Last' : 'At start'}: ${was}` : { has_filament: 'Filament detected', no_filament: 'Empty', not_calibrated: 'Uncalibrated', disconnected: 'Disconnected' }[st] || '--'}</span></div>`; }).join('')}</div>`; },
  homing: (c) => `<svg class="plot" viewBox="0 0 420 420" aria-hidden="true"><rect x="50" y="50" width="320" height="320" rx="14" fill="none" stroke="#3a5a66" stroke-width="14"/><g stroke="#26424d" stroke-width="2"><path d="M130 57v306M210 57v306M290 57v306M57 130h306M57 210h306M57 290h306"/></g><g transform="translate(${c.state === 'run' ? 108 : 210} ${c.state === 'run' ? 108 : 210})"><rect x="-36" y="-36" width="72" height="72" rx="12" fill="#5d818e"/><circle r="13" fill="#0f1d23"/></g><circle cx="64" cy="64" r="16" fill="${s.p.corexy_home_refine?.calibrated ? '#7fd6a0' : '#ffb257'}"/></svg>`,
  docks: (c) => (c.at != null && c.state !== 'result' && c.state !== 'intro' ? dockArt(c.at, c.state === 'run' && c.note === 'in', c.state === 'aside', c.state === 'aside' ? atWork() || pull() !== '' : c.state !== 'hand' || handWhy(c.at) !== '' || whose(c.at) !== '') : `<div class="dockl">${docks().map((d, i) => { const on = c.pick.includes(i), p = c.state === 'intro'; return `<button data-act="calpick" data-arg="${i}" class="${p && on ? 'on' : ''}" aria-label="Dock ${i}, ${d ? `${d[0].toFixed(1)}, ${d[1].toFixed(1)}` : 'not measured'}${c.results[i] ? ', measured now' : ''}" ${p ? pressed(on) : 'disabled'}><b>${i}</b><span class="${d ? '' : 'w'}">${d ? `${d[0].toFixed(1)}, ${d[1].toFixed(1)}` : 'Not measured'}</span>${p && on ? icon('check', 30) : c.results[i] ? `<em class="good">${icon('check', 30)}</em>` : ''}</button>`; }).join('')}</div>`),
  // (why one was skipped, whoever asked for that test.  Not where the error beside it says the same: that can also be about a start that never
  // got to the test, and then the reason is that of the one before.  Nor where the reason of that start is kept back: this one would pass for it)
  heaters: (c) => { const t = s.p.indx_heater_selftest || {}, ran = !t.running && ['intro', 'result', 'failed'].includes(c.state), said = c.state === 'failed' ? noteOf(c) : '', why = (k) => { const x = c.state !== 'run' && !t.running && t[k] === 'skipped' && !(c.state === 'failed' && keptBack(c.note)) ? wentWrong(t[`${k}_message`]) : ''; return said.includes(x) ? '' : plain(x).replace(/^./, (y) => y.toUpperCase()); }; return `<div class="hls">${heatLine('Nozzle', c.hist.map((h) => [h[0], h[1]]), 290, deg(s.p.extruder?.temperature), ran ? t.nozzle : t.nozzle === 'passed' ? 'passed' : '', why('nozzle'))}${heatLine('Bed', c.hist.map((h) => [h[0], h[2]]), 110, deg(s.p.heater_bed?.temperature), ran ? t.bed : t.bed === 'passed' ? 'passed' : '', why('bed'))}</div>`; },
  bin: () => { const o = s.p.indx_nozzle_cleaner?.origin_offset || [0, 0]; return `<svg class="plot" viewBox="0 0 420 420" aria-hidden="true"><rect x="-40" y="40" width="250" height="340" rx="12" fill="#1b3038" stroke="#35535f" stroke-width="3"/><g transform="translate(${o[0] * 24} ${-o[1] * 24})"><path d="M258 130h120v210H258z" fill="#3a5a66"/><path d="M276 148h84v110h-84z" fill="#0f1d23"/><g stroke="#93abb3" stroke-width="6" stroke-linecap="round"><path d="M282 284v38M298 284v38M314 284v38M330 284v38M346 284v38"/></g></g><path d="M258 130h120v210H258z" fill="none" stroke="#ffb257" stroke-width="3" stroke-dasharray="8 8"/><circle cx="234" cy="200" r="15" fill="#e6f0f2"/></svg>`; },
  offsets: () => offsetPlot(tools().map((t) => ({ n: t.n, color: t.color, o: s.p.indx_toolchanger.offsets?.[t.n] || [0, 0, 0] }))),
  bed: (c) => bedMap(meshRows(c)),
  shaper: (c) => { const n = s.shaper || {}, ax = c.axes || { x: { fits: [] }, y: { fits: [] } }; return c.state === 'intro' ? `<div class="shn"><div><span>X</span><b>${n.shaper_freq_x ?? '--'}</b><i>Hz</i></div><div><span>Y</span><b>${n.shaper_freq_y ?? '--'}</b><i>Hz</i></div></div>` : `<div class="shs">${shaperBars('x', ax.x)}${shaperBars('y', ax.y)}</div>`; },
  pa: (c) => (c.state === 'intro' ? `<div class="dockl">${tools().map((t) => `<button data-act="calpick" data-arg="${t.n}" class="${c.pick.includes(t.n) ? 'on' : ''}" ${pressed(c.pick.includes(t.n))} ${t.empty ? 'disabled' : ''}><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span>${t.empty ? 'Empty' : esc(t.type)}</span>${c.pick.includes(t.n) ? icon('check', 30) : `<em>${s.p.indx_pressure_advance?.results?.[t.n]?.toFixed(4) || ''}</em>`}</button>`).join('')}</div>`
    : paBars(tools().map((t) => ({ n: t.n, color: t.color, empty: t.empty, v: typeof c.results[t.n] === 'number' ? c.results[t.n] : null, bad: { failed: 'No result', unread: 'No data' }[c.results[t.n]], text: c.results[t.n] === 'skipped' ? 'Skipped' : c.state === 'temp' && c.at === t.n ? 'Waiting' : '', now: c.state !== 'failed' && c.at === t.n })))),
};

// --- what it says ------------------------------------------------------
const plain = (t) => t.replace(/^Heater self-test: /, '').replace(/(\d)C\b/g, '$1°').replace(/(\d)(A|s|mm)\b/g, '$1 $2');
const OUT = {
  sensors: (c, due) => ['Filament sensors calibrated', due ? '' : atWork() ? MOVES : boardSays(s.p.indx_filament_sensors?.state) === 'start' ? 'The printer reads the sensors only when Klipper starts. To check one, remove the filament from its tool, restart Klipper, and see that the sensor reads Empty.' : 'Remove the filament from one tool and check that its sensor reads Empty.'],
  homing: () => ['Homing calibrated', `Home position found${((m) => (m ? ` in ${m[1]} passes` : ''))(/\((\d+) passes\)/.exec(ui.cal.lines.join(' ')))}. X and Y should now home more consistently.`, 'If you’ve already calibrated the docks, measure them again.'],
  // (a hand is asked for only while nothing moves, and not for a dock that another screen has measured: it can go on with the next
  // one at any moment.  The way out is then on the Home page there, and here)
  // (due: a scheduled print can start by itself, see dueFirst.  The printer knows nothing of these screws, so with one set, however
  // late, it isn't said that no print starts)
  docks: (c, due) => {
    const n = Object.keys(c.results).length, left = docksLeft(), tight = tightNoted(), LOOSE = 'The dock screws are loosened.', NONE = macro('PRINT_AFTER').file ? 'Dockside doesn’t pick up a tool.' : 'no tool is picked up and no print starts.';
    if (c.there != null) return [`Dock ${c.there} was measured at another screen`, tight ? `The calibration can go on there, so leave the dock screws as they are. Until they’re loosened, ${NONE}` : LOOSE];
    const title = n ? `${n} dock${n > 1 ? 's' : ''} measured` : 'No docks measured'; if (left.length || !docks().length) return [title, `Docks left to measure: ${left.join(', ')}. ${tight && toolIn() ? headFull() : 'Keep the screws tight until you’ve measured every dock.'}`];
    return tight && (due || screwsWhy()) ? [title, `The dock screws are still tight. Until they’re loosened, ${NONE}`] : [title, tight ? `<b>Loosen each silver dock screw exactly one turn, then tap All loosened.</b> Until then, ${NONE}` : LOOSE, 'Then pick up and park each tool once. Check that each tool slides into its dock smoothly.'];
  },
  // (somebody else's test since then can have failed, or was refused, or runs now.  Why one was skipped is in the picture beside it.
  // running is also what the status still says for a moment after this page's own test, when it comes later than the end of the command)
  heaters: () => { const t = s.p.indx_heater_selftest || {}, of = (k, name) => { const x = t[`${k}_message`], why = t[k] === 'skipped' ? '' : t[k] === 'passed' ? x : whyNot(x); return why ? `${name}: ${esc(plain(why))}` : ''; };
    return t.running ? [CAL.heaters.state()[0], 'Keep your hands out of the printer.'] : [t.nozzle === 'passed' && t.bed === 'passed' ? 'Both heaters passed the test' : CAL.heaters.state()[0], of('nozzle', 'Nozzle'), of('bed', 'Bed')]; },
  bin: () => { const o = s.p.indx_nozzle_cleaner?.origin_offset || [0, 0], w = s.p.indx_nozzle_cleaner?.last_calibration?.width; return ['Waste bin located', `The bin is offset from its expected position by ${mm(o[0])} mm along X and ${mm(o[1])} mm along Y.`, 'The printer will now wipe the nozzle across the center of the brush.']; },
  offsets: () => { const e = s.p.indx_tool_offset?.last_result?.closing, off = e ? Math.max(Math.abs(e[0]), Math.abs(e[1])) : null; return ['Tool offsets measured', '', off == null ? '' : `The printer rechecked the first tool. The largest difference along X or Y was ${off.toFixed(3)} mm.`]; },
  bed: (c, due) => { if (!c.mesh) return ['No measurements received', 'The calibration finished, but Dockside couldn’t read the bed mesh from the printer. Run it again, or check the mesh in Klipper.']; const d = spread(c.mesh); return [`${d.toFixed(2)} mm height difference`, d < .3 ? 'The bed mesh can compensate for this variation.' : `The height varies more than expected.${due || atWork() ? '' : ' Check for debris under the sheet and make sure it lies flat.'}`, 'Each number shows how far the surface is above or below the average height, in hundredths of a millimeter.']; },
  shaper: (c) => ['Resonance measured', `Recommended frequencies are ${c.axes?.x.best?.freq} Hz for X and ${c.axes?.y.best?.freq} Hz for Y. The X-axis filter is ${esc(c.axes?.x.best?.name)}. The bars show residual vibration for each filter.`, c.axes?.y.best?.acc ? `To limit smoothing, set the maximum acceleration in your slicer to ${Math.min(c.axes.x.best.acc, c.axes.y.best.acc)} mm/s² or less.` : ''],
  pa: (c) => { const is = (v) => Object.keys(c.results).filter((k) => c.results[k] === v).map(Number), bad = is('failed'), un = is('unread'), n = Object.values(c.results).filter((v) => typeof v === 'number').length; return [`${n} tool${n === 1 ? '' : 's'} measured`, n ? 'Enter each value in the corresponding filament profile in your slicer. The printer clears these results when the next print starts.' : '', bad.length ? `<span class="w">No result for ${list(bad)}. Flexible filament can be difficult to measure.</span>` : '', un.length ? `<span class="w">No reading for ${list(un)}. Repeat the measurement.</span>` : '']; },
};
// What the end of a calibration asks somebody to do by hand in the printer, for "before you ..."
const BY_HAND = { sensors: () => 'take filament out of a tool to check its sensor', docks: (c) => (loosenNow(c) ? 'loosen the dock screws' : ''), bed: (c) => (c.mesh && spread(c.mesh) >= .3 ? 'check for debris under the sheet' : '') };
const loosenNow = (c) => c.k === 'docks' && tightNoted() && c.there == null && docks().length > 0 && !docksLeft().length;
const HEATS = Array.from({ length: 20 }, (_, i) => 195 + 5 * i);
const WORK = { sensors: 'Reading the sensors', homing: 'Finding the home position', heaters: 'Heating', bin: 'Preparing', offsets: 'Preparing', bed: 'Preparing', shaper: 'Preparing', pa: 'Preparing' };

function table(c) { const now = c.state === 'run' ? /T(\d+)/.exec(s.p.display_status?.message || '')?.[1] : null; return `<table><tr><th></th><th>X</th><th>Y</th><th>Z</th></tr>${tools().map((t) => { const o = s.p.indx_toolchanger.offsets?.[t.n] || [0, 0, 0]; return `<tr class="${now === String(t.n) ? 'now' : ''}"><th>T${t.n}</th>${o.map((v) => `<td>${mm(v, 3)}</td>`).join('')}${t.stale ? `<td class="w">${icon('warn', 24)}</td>` : '<td></td>'}</tr>`; }).join('')}</table>`; }

// Why a dock was not measured, in the words of this page: what the printer says ends with the command to type at a
// console, and the steps and buttons for it are here.  All of its text is one tap away
const WHY = [[/motors were on/i, (n) => `Dock ${n} wasn’t measured. The X and Y motors were on, so the printhead couldn’t be pushed.`], [/come to a stop/i, (n) => `Dock ${n} wasn’t measured. The printhead didn’t come to a stop in it.`], [/wasn't found/i, (n) => `Dock ${n} wasn’t measured. The printhead wasn’t found where that dock is.`],
  [/more than [\d.]+ ?mm away/i, (n, t) => `Dock ${n} was found more than ${/more than ([\d.]+)/.exec(t)[1]} mm from where it should be, so nothing was saved. Check the dock, and that the printhead was in dock ${n}.`]];
const dockNote = (c) => { const t = c.note; if (!t) return ''; const own = WHY.find(([re]) => re.test(t))?.[1](c.at, t) ?? (/INDX_/.test(t) ? `Dock ${c.at} wasn’t measured.` : '');
  return `<p class="w err came">${icon('warn', 30)}<span>${esc(own || messageOf(t))}</span></p>${own ? `<button class="more" data-act="docktold" aria-expanded="${!!c.told}">${c.told ? 'Hide printer message' : 'Show printer message'}</button>${c.told ? `<p class="dimt told">${esc(messageOf(t))}</p>` : ''}` : ''}`; };
acts.docktold = () => ui.cal && up({ told: !ui.cal.told });
// A tool that came into the head since, such as in a print between two docks: with it none is measured
const dockFull = () => { const full = headFull(); return full && `<p class="w err">${icon('warn', 30)}<span>${esc(full)}</span></p>`; };

export function calibrate() {
  const c = ui.cal, d = CAL[c.k], n = ORDER.indexOf(c.k) + 1, st = c.state, off = occupied() || s.running > 0;
  const need = { docks: c.pick.length, pa: c.pick.length, bin: first04() >= 0, bed: c.bed || !bedWarm() }[c.k] ?? true, much = st === 'intro' ? tooHot(c) : '';
  const first = st === 'intro' && c.k !== 'sensors' ? handFirst(fetches(c.k) || (c.k === 'docks' && held() >= 0)) : null, full = c.k === 'docks' && st === 'intro' && !first ? headFull() : '';
  const due = ['intro', 'aside'].includes(st) || (st === 'failed' && c.k === 'heaters') || (st === 'result' && BY_HAND[c.k]?.(c)) ? startsSoon() : null, slot = dueSlot(due, c, st), main = due ? '' : 'primary';
  const go = (label, o = {}) => btn(label, 'calrun', { cls: main, hold: true, tag: seen(c.k, c.pick, c.bed, held(), c.k === 'pa' && c.pick.map((n) => tool(n).type)), off: off || !need || !!much || !!full || (!!first && !ASKED.includes(first.k)) || waitsNow(), sub: noHeat(DOES(c))?.label || (!occupied() && worksOn() ? STILL : 'Hold to start'), ...o });
  let say = '', foot = ''; const none = c.cut ? 'The calibration was interrupted' : 'No result';
  if (st === 'intro') {
    const stale = tools().filter((t) => t.stale);
    say = `<p class="lead2">${d.what}</p>${needs(d, due)}${c.k === 'bed' ? `<div class="pick3" ${radios('Bed')}><span>Bed</span>${[0, 60, 85, 105].map((v) => `<button class="chip ${c.bed === v ? 'on' : ''}" ${radio(c.bed === v)} data-act="calbed" data-arg="${v}" ${s.limits && v > most('bed') ? 'disabled' : ''}>${v ? v + '°' : 'Cold'}</button>`).join('')}</div>${c.bed || !bedWarm() ? `<p class="dimt">The bed is at ${deg(s.p.heater_bed?.temperature)}.</p>` : `<p class="w err">${icon('warn', 30)}<span>The bed is at ${deg(s.p.heater_bed?.temperature)} and ${s.p.heater_bed?.target > 0 ? `has a target of ${deg(s.p.heater_bed.target)}` : 'is cooling'}. To measure it cold, turn off the bed heater and wait until it is ${COLD} °C or below.</span></p>`}` : ''}${much ? `<p class="w err">${icon('warn', 30)}<span>${esc(much)}</span></p>` : ''}${c.k === 'bin' && !need ? '<p class="w err">No available tool has a 0.4 mm nozzle.</p>' : ''}${c.note ? `<p class="w err">${icon('warn', 30)}<span>${esc(c.note)}${c.note === UNDONE && !due && !atWork() ? ' Tighten them again before you measure.' : ''}</span></p>` : ''}${(first && first.k !== 'record' && !(due && first.k === 'unsure')) || full ? `<p class="w err">${icon('warn', 30)}<span>${esc(full || first.text)}</span></p>` : ''}`;
    foot = c.k === 'sensors' ? btn('All tools empty', 'calrun', { arg: 0, off }) + btn('All tools loaded', 'calrun', { arg: 1, cls: main, off })
      : c.k === 'offsets' ? go('Measure all', { cls: stale.length && stale.length < tools().length ? '' : main }) + (stale.length && stale.length < tools().length ? go(`Measure ${list(stale.map((t) => t.n))}`, { arg: 'stale' }) : '')
      : c.k === 'docks' ? btn('All docks', 'calall', { off }) + ((full && parkFirst()) || go(c.pick.length ? `Measure ${c.pick.length === 1 ? 'dock ' + c.pick[0] : c.pick.length + ' docks'}` : 'Select docks'))
      : c.k === 'pa' ? btn('All loaded tools', 'calall', { off }) + go(c.pick.length ? `Measure ${c.pick.length === 1 ? 'T' + c.pick[0] : c.pick.length + ' tools'}` : 'Select tools') : `${c.k === 'bed' && !c.bed && s.p.heater_bed?.target > 0 ? btn('Turn off bed heater', 'bedoff', { off }) : slot ? '' : '<i></i>'}${go('Start')}`;
    foot = slot + foot;
  } else if (st === 'run') {
    const msg = s.p.display_status?.message, probes = c.grid?.length;
    say = `<h2>${esc(c.k === 'bed' && probes ? `Probe point ${probes} of ${meshCfg().nx * meshCfg().ny}` : c.k === 'shaper' && c.axis ? (c.axes[c.axis].now ? `${c.axis.toUpperCase()} at ${c.axes[c.axis].now} Hz` : 'Calculating') : c.k === 'docks' ? (c.note === 'in' ? `Measuring dock ${c.at}` : msg || `Moving to dock ${c.at}`) : msg || WORK[c.k])}</h2>${c.k === 'offsets' ? table(c) : probes ? '' : `<p>${esc(plain(c.lines.at(-1) || ''))}</p>`}<p class="dimt">Keep your hands out of the printer.</p>`;
    foot = c.k === 'pa' && c.queue.length ? btn(c.stop ? `Stopping after T${c.at}` : 'Stop after this tool', 'calstop', { off: c.stop }) : '<span class="acts note">This step can’t be paused. In an emergency, tap STOP twice.</span>';
  } else if (st === 'temp') {
    say = `<h2>Set the nozzle temperature for T${c.at}</h2><p>No temperature preset for ${esc(c.name && c.name !== '---' ? c.name : 'this filament')}. Use the filament manufacturer’s recommended nozzle temperature.</p>${worksOn() ? `<p class="w err out">${icon('warn', 30)}<span>${MOVES}</span></p>` : ''}${coldSays()}<div class="heats" ${radios(`Nozzle temperature for T${c.at}`)}>${HEATS.map((v) => `<button class="chip ${c.temp === v ? 'on' : ''}" ${radio(c.temp === v)} data-act="caltemp" data-arg="${v}" ${notHot('nozzle', v) ? 'disabled' : ''}>${v}°</button>`).join('')}</div>`;
    foot = btn(`Skip T${c.at}`, 'calskip', { off: waitsNow() }) + heatBtn(c.temp ? `Heat to ${c.temp} °C` : 'Choose a temperature', 'calheat', { cls: 'primary', hold: true, tag: seen(c.at, c.name, c.temp), off: !c.temp || off || waitsNow(), sub: worksOn() ? STILL : c.temp ? 'Hold to heat and measure' : '' });
  } else if (st === 'hand') {
    // (asked for as long as it is so, and for no moment longer: see hand)
    // (over: this dock is done with, and how it ended is waited for, see LINE.  There is nothing left to cancel or to take over)
    watchHand(asksHand); const over = untold > 0, who = occupied() || over ? '' : whose(c.at), why = over ? 'over' : handWhy(c.at) || who, told = c.note !== 'in' ? dockNote(c) : '', out = `<p class="w err">${icon('warn', 30)}<span>Keep your hands out of the printer.</span></p>`;
    say = ['theirs', 'soon'].includes(who) ? `<h2>${who === 'soon' ? `Taking over dock ${c.at}` : handLost(c.at) ? `Another screen has taken over dock ${c.at}` : `Dock ${c.at} is being calibrated at another screen`}</h2>${told}${out}<p>${who === 'soon' ? 'The other screen has to see that first. This page says when you can push the printhead.' : 'Somebody may be pushing the printhead by hand, and it can move at any moment.'}</p>${who === 'soon' ? '' : `<p>${TAKE}</p>`}`
      : !why ? `<h2>Push the printhead into dock ${c.at}</h2>${told}<p>The X and Y motors are off.</p><ol class="todo"><li>Push the printhead straight into dock ${c.at} by hand until it stops.</li><li>Let go and move your hands clear.</li><li>Press and hold <b>Measure dock</b>. The printhead moves then.</li></ol>`
      : why === 'on' ? `<h2>Don’t push the printhead</h2>${told}<p class="w err">${icon('warn', 30)}<span>The X and Y motors are on, so the printhead can’t be moved by hand.</span></p><p>To measure dock ${c.at}, tap Cancel calibration, turn the motors off when asked, and start again.</p>`
        : why === 'motors' ? `<h2>Don’t push the printhead yet</h2>${told}<p class="w err">${icon('warn', 30)}<span>Couldn’t read whether the X and Y motors are off.</span></p><p>Dockside keeps asking the printer. You can also cancel the calibration.</p>`
          : why === 'moving' ? `<h2>The printer is moving</h2>${told}${out}<p>You can push the printhead into dock ${c.at} after it stops.</p>`
            : `<h2>Checking dock ${c.at}</h2>${told}${out}<p>${['job', 'quiet'].includes(why) ? HANDS[why] : WHOSE[why] || 'Waiting for the printer.'}</p>`;
    foot = btn('Cancel calibration', 'dockabort', { tag: seen(c.at), cls: 'bad', off: s.running > 0 || over }) + (who === 'theirs' ? btn('Take over', 'docktake', { arg: c.at, tag: seen(session()), hold: true, off, sub: 'Hold' }) : '') + btn('Measure dock', 'dockin', { arg: c.at, tag: seen(session(), why), cls: why ? '' : 'primary', hold: true, off: off || !!why, sub: occupied() ? 'Print in progress' : why === 'on' ? 'Motors are on' : why ? 'Not available yet' : 'Hold' });
  } else if (st === 'aside') {
    watchHand(asksHand); const why = pull(), moves = atWork() || why === 'moving', m = xy(), on = !moves && why === 'on', ask = why === 'motors', wait = !moves && !['', 'on', 'motors'].includes(why), free = btn('Turn motors off', 'dockfree', { cls: ask ? '' : main, off: off || moves }), out = btn('It’s in the middle', 'dockaside', { cls: main, tag: seen(c.at), off: off || moves || wait });
    // (not only after a calibration: a tool change of a print that is over can have left the head in a dock, with a hot nozzle)
    const heat = heatNow(), temp = s.p.extruder?.temperature, hot = !moves && !wait && heat !== 0;
    say = `<h2>Move the printhead away from dock ${c.at}</h2>${dockNote(c)}${due ? dueFirst(due, 'move the printhead') : hot ? `<p class="w err">${icon('warn', 30)}<span>${heat > 0 ? `The nozzle heater is on, set to ${deg(heat)}.` : 'Couldn’t read whether the nozzle heater is on.'} Don’t touch the nozzle or the printhead.</span></p><p>Turn the heater off before you move the printhead.</p>` : !moves && !wait && temp > 50 ? `<p class="w err">${icon('warn', 30)}<span>The nozzle is still at ${deg(temp)}. Don’t touch it.</span></p>` : ''}${due || hot ? '' : moves ? '<p>The printer is still working. Keep your hands out of it.</p>' : wait ? `<p class="w err">${icon('warn', 30)}<span>Keep your hands out of the printer.</span></p><p>${HANDS[why]}</p>` : on ? '<p>The X and Y motors are on. Turn them off before you touch the printhead.</p>' : ask ? '<p>Couldn’t read whether the X and Y motors are off. Turn them off before you touch the printhead. This page says what to do by hand when the printer reports that they’re off.</p>' : '<p>The X and Y motors are off. If the printhead is in the dock, pull it straight out by hand. Then move it to the middle of the bed.</p>'}<p>Don’t home the printer while the printhead is in a dock.</p>`;
    // (what turns something off has the left place and the word that the head is out the right one, also while the other isn't there: a
    // second press on the first one must not say the second, as nobody has moved the head by then.  Before both, in a place of its
    // own, what cancels a scheduled print that can start by itself, see dueSlot)
    foot = `${slot}${hot ? btn('Turn off nozzle heater', 'nozoff', { cls: main, off }) : on || ask || (wait && m === 'unknown') ? free : '<i></i>'}${hot || on ? '<i></i>' : out}`;
  } else if (st === 'next') {
    const p = docks()[c.at]; say = `<h2>Dock ${c.at} measured</h2><p>X ${p?.[0].toFixed(2)}, Y ${p?.[1].toFixed(2)}</p><p>${c.queue.length} remaining (${c.queue.join(', ')})</p>${dockFull()}`;
    foot = btn('Stop here', 'dockdone') + btn(`Continue to dock ${c.queue[0]}`, 'docknext', { cls: 'primary', hold: true, tag: seen(c.queue, held()), off: off || waitsNow(), sub: occupied() ? 'Print in progress' : 'Hold' });
  } else if (st === 'failed') {
    // (a row of tools: those that are left, and the one that nobody has parked.  Four buttons don't fit a phone, and the
    // arrow at the top leads back as well)
    const some = c.k === 'pa' && !!row, park = some ? parkFirst() : '', left = some ? missing() : [];
    const hot = [['The nozzle', s.p.extruder], ['The bed', s.p.heater_bed]].filter(([, h]) => h?.target > 0).map(([w, h], i) => `${i ? w.toLowerCase() : w} is set to ${deg(h.target)}`);
    say = `<h2>${none}</h2>${due ? dueFirst(due, 'check the printer') : ''}${c.k === 'docks' ? dockNote(c) + dockFull() : noteOf(c) ? `<p class="w err">${icon('warn', 30)}<span>${esc(noteOf(c))}</span></p>` : ''}${some ? rowSays() : atWork() && !occupied() ? `<p class="w err${worksOn() ? ' out' : ''}">${icon('warn', 30)}<span>${MOVES}</span></p>` : ''}<p>${hot.length ? `${hot.join(' and ')}.` : 'The heaters are off.'}${due || atWork() ? '' : ' Check the printer before trying again.'}</p>`;
    foot = (slot || (park && hot.length ? '' : btn('Back to calibration', 'uncal'))) + (hot.length ? btn('Cool down', 'cooldown', { off }) : '') + (c.k === 'docks' ? btn(`Retry dock ${c.at}`, 'dockagain', { cls: 'primary', hold: true, tag: seen(c.at, held()), off: off || waitsNow(), sub: 'Hold' }) : some && !left.length ? '' : btn(some && left.length < row.pick.length ? `Measure ${left.length > 1 ? `${left.length} tools` : `T${left[0]}`}` : 'Try again', 'calredo', { cls: park ? '' : main, off: off || (some && waitsNow()) })) + park;
  } else {
    const tight = c.k === 'docks' && tightNoted(), loosen = loosenNow(c), keep = tight && screwsWhy(); if (tight) watchHand(asksHand);
    const [title, ...rest] = OUT[c.k](c, due); say = `<h2>${title}</h2>${due ? dueFirst(due, BY_HAND[c.k](c)) : keep ? `<p class="w err${worksOn() ? ' out' : ''}">${icon('warn', 30)}<span>Keep your hands out of the printer.</span></p>` : ''}${rest.filter(Boolean).map((x) => `<p>${x}</p>`).join('')}${c.k === 'offsets' ? table(c) : ''}`;
    // (no Repeat then: four of them don't fit a phone, and the page before this one does the same.  Nor Save now while the scheduled print
    // has to be canceled first: that is there again after it)
    foot = (due || (loosen && !unsaved().length) ? slot : loosen ? '' : btn('Repeat', 'calredo', { off })) + (unsaved().length && !(due && loosen) ? btn('Save now', 'calsave', { off }) : '') + (loosen ? btn('Done', 'uncal') + btn('All loosened', 'loosened', { cls: main, ico: due || unsaved().length ? '' : 'check', off: off || !!keep }) : btn('Done', 'uncal', { cls: main }));
  }
  // A print, whoever sends it: nothing on this page is to be done now, least of all by hand
  const out = `<p class="w err">${icon('warn', 30)}<span>Keep your hands out of the printer.</span></p>`;
  if (occupied() && st === 'failed') say = `<h2>${none}</h2>${noteOf(c) ? `<p>${esc(noteOf(c))}</p>` : ''}<p><b>Print in progress</b></p>${out}<p>You can calibrate after the print ends.</p>`;
  else if (occupied() && !['run', 'temp'].includes(st)) say = `<h2>Print in progress</h2>${out}<p>${st === 'intro' ? 'You can calibrate after the print ends.' : 'What’s left to do is shown here after the print ends.'}</p>`;
  return `<header>${busy() ? '' : back('uncal')}<h1>${d.title}</h1><span class="sub">${st === 'intro' ? `Step ${n} of 9 · ${d.time}` : ''}</span></header>
   <div class="calp"><div class="cpic">${PIC[c.k](c)}</div><div class="say ${st === 'intro' ? `intro${due ? ' due' : ''}` : ''}">${say}</div></div><div class="acts ${st === 'aside' || slot ? 'slots' : (foot.match(/<button/g) || []).length === 2 ? 'two' : ''}">${foot}</div>`;
}
acts.calredo = () => { const { k, pick, bed, state } = ui.cal, left = k === 'pa' && state === 'failed' ? missing() : []; set({ cal: { ...fresh(k), pick: left.length ? left : pick, bed } }); if (k === 'pa' && !s.profiles) readProfiles(); };
acts.dockdone = () => up({ state: 'result', queue: [] });
