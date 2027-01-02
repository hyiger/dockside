// How high the nozzle goes in this print, a little more or less than measured: the first layer sticks better or
// comes off better (Prusa calls it Live Z).  The printer has a command of its own for it, which takes the whole
// height and not a step: while the printer heats, commands wait behind that, and the last one is what counts.  It
// refuses more than its limits, another print than the one that is named, and a pause: Resume would bring back what
// was before.  It is of one print, as speed and flow are.  A printer without the command shows none of this:
// SET_GCODE_OFFSET alone has no limits, and what it sets goes on in the next print
import { s, can, quietly, addError, live, job, onChange, looksFor, renew, whole, unread, steady } from '../store.js';
import { set, btn, macro, seen, toast } from '../ui.js';

const CMD = 'SCREEN_LIVE_Z', round = (v) => Math.round(v * 1000) / 1000 || 0;
const far = () => { const { max_down: down, max_up: up } = macro(CMD); return down > 0 && up > 0 ? { down: +down, up: +up } : null; };
export const heightThere = () => can(CMD) && !!far() && typeof is() === 'number';
const is = () => s.p.gcode_move?.homing_origin?.[2];
// What was asked for and is not there yet: { job, z, sent (the height that has gone out), done (when that ended), chain }.
//   chain: all the steps that somebody has made one after the other, before the printer was through with them.  at: the
// height that the printer has when the next one goes out: the one that the first step was made from, and then the last one
// that it has taken.  ours: every height that it can have in between.  over: somebody else has set one.
//   A step is made from the height that is shown and goes out as a whole height, so it would undo what somebody has set
// meanwhile, at another screen, at the printer or in the file.  Then nothing of that chain goes out any more, the printer's
// own height is shown, and that is said
let want = null, busy = false;
const same = (a, b) => Math.abs(a - b) < .0006, own = (chain) => chain.ours.some((z) => same(z, is()));
const asked = () => { if (want && (want.job !== job() || (want.done && (same(is(), want.z) || steady() - want.done > 2000)))) want = null; return want; };
const held = () => (asked() && own(want.chain) ? want : null);
const now = () => round(held() ? want.z : is());
const OTHER = 'The nozzle height was changed somewhere else meanwhile. Check it, then adjust it again.';
const breaks = (chain) => { if (chain.over) return; chain.over = true; if (want?.chain === chain) want = null; toast(OTHER); };
onChange(() => {
  if (typeof is() !== 'number' || !asked()) return; const { chain } = want; if (!own(chain)) return breaks(chain);
  // (it has come to this one: a height from before that would be somebody else's)
  const i = chain.ours.findIndex((z) => same(z, is())); if (i > 0) chain.ours.splice(0, i);
});
// Below this little is left of a first layer of 0.2 mm, and at the end of it the nozzle scrapes the plate: a hold
const DEEP = -.15;
export const mm = (z) => `${z > 0 ? '+' : z < 0 ? '−' : ''}${Math.abs(z).toFixed(Math.abs(z * 100 - Math.round(z * 100)) > 1e-6 ? 3 : 2)} mm`;
// (on the page of the print: what the printer has, and not what waits)
export const heightText = () => { const z = heightThere() ? round(is()) : 0; return z ? `Z ${mm(z)}` : ''; };
// A pause by PAUSE, or one of the file alone (M25): the printer takes no height in either
const paused = () => !!s.p.pause_resume?.is_paused || s.p.print_stats?.state === 'paused';
// The print pauses: what hasn't gone out yet stays here, as it would only be refused behind that
const LEFT = 'The print is pausing, so your last change of the nozzle height wasn’t made.';
export function letHeight() { if (held() && want.sent !== want.z) { want = null; toast(LEFT); } }

export function heightRow() {
  if (!heightThere()) return '';
  const z = now(), { down, up } = far(), ok = (v) => v >= -down - 1e-9 && v <= up + 1e-9;
  const deep = (d) => d < 0 && round(z + d) < DEEP;
  const step = (d) => { const v = round(z + d); return btn(`${d < 0 ? '−' : '+'}${Math.abs(d)}`, 'zstep', { arg: d, off: !ok(v) || paused(), sub: deep(d) ? 'Hold to lower' : d < 0 ? 'Lower' : 'Higher', tag: seen(job(), v), ...(deep(d) ? { hold: true } : {}) }); };
  // (a line for it is always there: one that came with the first hold would move the buttons under the finger)
  const holds = [-.05, -.01].some((d) => deep(d) && ok(round(z + d))), says = paused() ? 'You can change it after you resume the print.' : `${holds ? `Hold to go below ${mm(DEEP)}. The nozzle could scrape the plate.` : 'This is for this print only.'} The next print starts at 0 mm.`;
  return `<div class="arow zrow" role="group" aria-label="Nozzle height"><span>Nozzle height</span>${step(-.05)}${step(-.01)}<b role="status" aria-label="Nozzle height" class="${held() ? 'wait' : ''}">${mm(z)}</b>${step(.01)}${step(.05)}${btn('0 mm', 'zstep', { arg: 0, off: z === 0 || paused(), name: 'Reset nozzle height to 0 mm' })}</div><p class="zsay" role="status">${says}</p>`;
}
export function stepHeight(d) {
  if (paused()) return set({});
  const { down, up } = far() || {}, z = +d ? round(now() + +d) : 0; if (!heightThere() || (+d && !(z >= -down - 1e-9 && z <= up + 1e-9))) return set({});
  const was = held(); want = { job: job(), z, sent: busy ? was?.sent : undefined, chain: was?.chain || { at: is(), ours: [is()], over: false } }; set({}); send();
}
// One after the other, and only the newest: what was asked for while one waited in the printer is left out
async function send() {
  if (busy) return; busy = true;
  try {
    while (held() && want.sent !== want.z) {
      if (paused()) { letHeight(); break; }
      // (the printer is asked before each, and a newer one looks once more itself, FROM: nothing of ours is on its way
      // then, so it has the height of the last answer, or one of somebody else)
      const mine = want, { chain } = mine; let out = false; mine.sent = mine.z;
      // (out: it goes out, and only from then on the printer can have this one from here)
      const goes = (st) => { const no = unread(st, 'gcode_move'); out = !no && !paused() && same(is(), chain.at); if (out) chain.ours.push(mine.z); return no || out; };
      const no = await quietly(`${CMD} Z=${mine.z} JOB=${s.p.indx_toolchanger?.job ?? 0}${looksFor('live_z_from') ? ` FROM=${round(chain.at)}` : ''}`, goes, { ask: true });
      if (no === null) { chain.at = mine.z; continue; }
      // (what was asked for since goes out: it can be of another print, or from the height that somebody else has set)
      if (want?.chain === chain && want.z === mine.z) want = null;
      // (which height it has now, only the printer can say: one that it can't move to can be set all the same.  One that
      // didn't go out isn't there from here, also when it is the very same)
      const told = live() && whole(await renew(['gcode_move'], true), ['gcode_move']); if (!live()) { want = null; break; }
      // (a pause of another screen, or of the file, was before it in the printer: that is no fault)
      if (paused()) { want = null; toast(LEFT); }
      else if (chain.over) continue;   // (that has been said)
      else if (told && mine.job === job() && !same(is(), chain.at) && !(out && same(is(), mine.z))) breaks(chain);
      else { if (told) chain.at = is(); addError(no); }
    }
  } finally { busy = false; }
  if (want) { want.done = steady(); setTimeout(() => { asked(); set({}); }, 2100); } set({});
}
