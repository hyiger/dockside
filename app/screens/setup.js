// The first setup of a printer.  The printer leads it itself (SETUP_PRINTER,
// SELFTEST_PRINTER and CALIBRATE_PRINTER of the port): it asks step by step,
// keeps where it is over a restart of Klipper, and its questions come up
// here as every question of the printer does.  What this screen adds is the
// way in: Home says that a printer is not set up, and what was stopped can
// be gone on with.  The nine steps of Care stay as they are, for later.
import { s, gcode } from '../store.js';
import { acts, btn, esc, icon, printing } from '../ui.js';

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
  if (v.calibrate_aside || v.calibrate_screws || v.calibrate_resume || (next && next !== order[0])) return { k: 'stopped', name: next ? name(next) : '', aside: !!v.calibrate_aside, screws: !!v.calibrate_screws, resumes: !!v.calibrate_resume };
  return { k: (s.p.indx_toolchanger?.docks || []).some(Boolean) ? 'done' : 'new' };
}
// What Home and Care say of it, and the button that goes with it.  A
// question that is on this screen already needs no button to show it.
// (text: for the line beside the headline of Home, which is short; more:
// the same with room, under the steps of Care)
export function setupSays() {
  const g = setup(), at = g.name ? `${g.nr ? g.nr + ': ' : ''}${g.name}` : '';
  if (g.k === 'new') return { ...g, head: 'Not set up', text: 'This printer has not been calibrated yet', label: 'Set up this printer', arg: 'start' };
  if (g.k === 'waits') return { ...g, head: 'Setup waits', alarm: true, text: at, more: `The setup waits for an answer, ${at}`, ...(s.prompt ? {} : { label: 'Show the question', arg: 'go' }) };
  if (g.k === 'runs') return { ...g, head: 'Working', text: `Setup, ${at}` };
  if (g.k === 'stopped' && g.resumes) return { ...g, head: 'Setup', text: 'The setup goes on by itself in a moment' };
  if (g.k === 'stopped') {
    // (two things that it left are of the hand, and matter before anything else is done: the head
    // at a dock with the motors off, and the screws of the docks tight, where no tool may be fetched.
    // Without them it is a printer that works and has steps left: said, and not as an alarm)
    const warn = g.aside || g.screws;
    return { ...g, head: 'Setup stopped', warn, alarm: warn, label: 'Go on with setup', arg: 'go',
      text: g.aside ? 'Push the head to the middle by hand first' : g.screws ? 'The dock screws are still tight' : g.name ? `Next: ${g.name}` : 'At the docks',
      more: g.aside ? 'Push the head to the middle of the bed by hand before anything homes' : g.screws ? 'The dock screws are still tight: no tool may be fetched before they are loosened' : g.name ? `The setup was stopped before ${g.name}` : 'The setup was stopped at the docks' };
  }
  return { ...g, text: g.k === 'done' ? 'The printer can lead through all of it again' : '' };
}
// Under the nine steps of Care: the same, and the self-test
export function setupBar() {
  const g = setupSays(); if (g.k === 'absent') return '';
  const off = printing() || s.running > 0 || !!s.prompt, test = has('gcode_macro SELFTEST_PRINTER');
  const main = g.label ? btn(g.label, 'setup', { arg: g.arg, cls: 'primary', off }) : g.k === 'done' ? btn('Set up again', 'setup', { arg: 'start', off }) : '';
  return `<div class="unsaved guide"><span class="${g.warn ? 'w' : ''}">${icon(g.k === 'done' ? 'check' : 'target', 34)}<b>${esc(g.k === 'done' ? 'Guided setup' : g.more || g.text)}</b></span>${['waits', 'runs'].includes(g.k) ? '' : btn('Self-test', 'setup', { arg: 'test', off: off || !test, sub: test ? 'Nothing moves' : 'Not in this firmware' })}${main}</div>`;
}
// All three only bring a question of the printer up: nothing moves before
// that is answered
acts.setup = (what) => gcode(what === 'test' ? 'SELFTEST_PRINTER' : what === 'start' && has('gcode_macro SETUP_PRINTER') ? 'SETUP_PRINTER' : 'CALIBRATE_PRINTER');
