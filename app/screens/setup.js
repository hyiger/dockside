// The first setup of a printer.  The printer leads it itself (SETUP_PRINTER,
// SELFTEST_PRINTER and CALIBRATE_PRINTER of the port): it asks step by step,
// keeps where it is over a restart of Klipper, and its questions come up
// here as every question of the printer does.  What this screen adds is the
// way in: Home says that a printer is not set up, and what was stopped can
// be gone on with.  The nine steps of Care stay as they are, for later.
import { s, gcode, toldIn, tightNoted } from '../store.js';
import { startsSoon } from './plate.js';
import { acts, btn, esc, icon, toast, occupied, atWork, worksOn, inDock, asideNoted, looseNow } from '../ui.js';

const has = (o) => !!s.have?.has(o);
// Where it stands:
//   absent   the printer has no guided calibration
//   new      no dock is known, and nothing was begun
//   waits    a question of it is open
//   runs     a step of it is at work
//   stopped  begun and not finished (resumes: it goes on by itself after this start)
//   done     nothing of it is open
export function setup() {
  const cal = s.p?.['gcode_macro CALIBRATE_PRINTER'];
  if (!cal || !Array.isArray(cal.order) || !cal.order.length) return { k: 'absent' };
  const v = s.p.save_variables?.variables || {}, order = cal.order, name = (x) => cal.names?.[x] || x, nr = (x) => `${order.indexOf(x) + 1} of ${order.length}`;
  if (cal.step && cal.step !== 'none') return { k: cal.running ? 'runs' : 'waits', name: name(cal.step), nr: cal.only || !order.includes(cal.step) ? '' : nr(cal.step) };
  const next = order.includes(v.calibrate_next) ? v.calibrate_next : null;
  if (asideNoted() || v.calibrate_screws || v.calibrate_resume || (next && next !== order[0])) return { k: 'stopped', name: next ? name(next) : '', aside: inDock(), screws: !!v.calibrate_screws, resumes: !!v.calibrate_resume };
  // (a changer that says nothing of its docks is not one that has none)
  const docks = s.p.indx_toolchanger?.docks; return { k: !Array.isArray(docks) ? 'absent' : docks.some(Boolean) ? 'done' : 'new' };
}
// What Home and Care say of it, and the button that goes with it.  A
// question that is on this screen already needs no button to show it.
// (text: for the line beside the headline of Home, which is short; more:
// the same with room, under the steps of Care)
export function setupSays(aloud = false) {
  const g = setup(), tight = tightNoted() && (['done', 'absent'].includes(g.k) || (g.k === 'stopped' && !g.aside && !g.screws && !g.resumes)), at = g.name ? `${g.nr ? g.nr + ': ' : ''}${g.name}` : '';
  // (docks that were calibrated from Care: nothing of the printer's own setup is open for that.  See loosened in ui.js)
  if (tight) return { ...g, k: 'tight', guide: g.k !== 'absent', head: 'Not ready', warn: true, alarm: true, label: 'Check dock screws', arg: 'screws', text: 'The dock screws are still tight', more: `The dock screws are still tight from the calibration.${looseNow() ? ' Loosen them before you pick up a tool or print.' : ''}` };
  if (g.k === 'new') return { ...g, head: 'Not set up', text: 'No docks have been calibrated yet', label: 'Set up this printer', arg: 'start' };
  if (g.k === 'waits') return { ...g, head: 'Setup needs your input', alarm: true, text: at, more: `Setup is waiting for your response at ${at}`, ...(s.prompt ? {} : { label: 'Show prompt', arg: 'go' }) };
  if (g.k === 'runs') return { ...g, head: 'Working', text: `Setup in progress: ${at}` };
  if (g.k === 'stopped' && g.resumes) return { ...g, head: 'Setup', text: 'Setup will resume automatically in a moment' };
  if (g.k === 'stopped') {
    // (two things that it left are of the hand, and matter before anything else is done: the head
    // at a dock with the motors off, and the screws of the docks tight, where no tool may be fetched.
    // Without them it is a printer that works and has steps left: said, and not as an alarm)
    // (what is of the hand isn't asked for while a scheduled print can start by itself, see startsSoon, nor while the head moves for
    // something else.  Who hears it isn't told of each short moment of that)
    const warn = g.aside || g.screws, due = warn && startsSoon(), off = due || (warn && (aloud ? worksOn() : atWork()));
    return { ...g, head: 'Setup stopped', warn, alarm: warn, label: 'Resume setup', arg: 'go',
      text: g.aside ? (off ? 'The printhead may be in a dock' : 'Move the printhead to the center by hand first') : g.screws ? 'The dock screws are still tight' : g.name ? `Next step: ${g.name}` : 'Dock calibration',
      more: off ? `${g.aside ? 'The printhead may be in a dock.' : 'The dock screws are still tight.'}${due ? ' Cancel the scheduled print first.' : ''}` : g.aside ? 'With the motors off, move the printhead to the center of the bed by hand before homing.' : g.screws ? 'Loosen each silver dock screw exactly one turn before picking up any tool.' : g.name ? `Setup stopped before ${g.name}` : 'Setup stopped during dock calibration' };
  }
  return { ...g, text: g.k === 'done' ? 'You can repeat guided setup at any time' : '' };
}
// Under the nine steps of Care: the same, and the self-test
export function setupBar() {
  const g = setupSays(); if (g.k === 'absent') return '';
  const off = occupied() || s.running > 0 || !!s.prompt, test = has('gcode_macro SELFTEST_PRINTER');
  const main = g.label ? btn(g.label, 'setup', { arg: g.arg, cls: 'primary', off }) : g.k === 'done' ? btn('Repeat setup', 'setup', { arg: 'start', off }) : '';
  return `<div class="unsaved guide"><span class="${g.warn ? 'w' : ''}">${icon(g.k === 'done' ? 'check' : 'target', 34)}<b>${esc(g.k === 'done' ? 'Guided setup' : occupied() ? 'Print in progress. Setup can continue after it ends.' : g.more || g.text)}</b></span>${['waits', 'runs'].includes(g.k) || g.guide === false ? '' : btn('Self-test', 'setup', { arg: 'test', off: off || !test, sub: test ? 'No axis movement' : 'Self-test unavailable' })}${main}</div>`;
}
// All three only bring a question of the printer up: nothing moves before
// that is answered
// (and nothing of it is for a printer that prints, whoever sends the print)
// (the calibration asks for a head that was left in a dock.  The two others are refused before that is answered)
acts.setup = (what) => (occupied() ? toast('Print in progress') : what === 'screws' ? acts.screwask() : what !== 'go' && toldIn() !== null ? acts.headask() : gcode(what === 'test' ? 'SELFTEST_PRINTER' : what === 'start' && has('gcode_macro SETUP_PRINTER') ? 'SETUP_PRINTER' : 'CALIBRATE_PRINTER'));
// The answers to its questions that go on with it: not while a print runs.  The ways out stay open.
const OUT = /^(_CAL_STOP|_CAL_CLOSE|_ST_CLOSE|_SETUP_LATER|_SETUP_NEVER)$/;
export const goesOn = (cmd) => /^_(CAL|ST|SETUP)_/.test(cmd) && !OUT.test(cmd);
