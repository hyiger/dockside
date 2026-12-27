// How high the nozzle goes in this print, a little more or less than measured: the first layer sticks better or
// comes off better (Prusa calls it Live Z).  The printer has a command of its own for it, which takes the whole
// height and not a step: while the printer heats, commands wait behind that, and the last one is what counts.  It
// refuses more than its limits, another print than the one that is named, and a pause: Resume would bring back what
// was before.  It is of one print, as speed and flow are.  A printer without the command shows none of this:
// SET_GCODE_OFFSET alone has no limits, and what it sets goes on in the next print
import { s, can, quietly, addError, live, job } from '../store.js';
import { set, btn, macro, seen, toast } from '../ui.js';

const CMD = 'SCREEN_LIVE_Z', round = (v) => Math.round(v * 1000) / 1000 || 0;
const far = () => { const { max_down: down, max_up: up } = macro(CMD); return down > 0 && up > 0 ? { down: +down, up: +up } : null; };
export const heightThere = () => can(CMD) && !!far() && typeof is() === 'number';
const is = () => s.p.gcode_move?.homing_origin?.[2];
// What was asked for and is not there yet: { job, z, sent (the height that has gone out), done (when that ended) }
let want = null, busy = false;
const held = () => { if (want && (want.job !== job() || (want.done && (Math.abs(is() - want.z) < .0006 || Date.now() - want.done > 2000)))) want = null; return want; };
const now = () => round(held() ? want.z : is());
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
  const step = (d) => { const v = round(z + d); return btn(`${d < 0 ? '−' : '+'}${Math.abs(d)}`, 'zstep', { arg: d, off: !ok(v) || paused(), sub: deep(d) ? 'Hold to lower' : d < 0 ? 'Lower' : 'Higher', ...(deep(d) ? { hold: true, tag: seen(job(), v) } : {}) }); };
  // (a line for it is always there: one that came with the first hold would move the buttons under the finger)
  const holds = [-.05, -.01].some((d) => deep(d) && ok(round(z + d))), says = paused() ? 'You can change it after you resume the print.' : `${holds ? `Hold to go below ${mm(DEEP)}. The nozzle could scrape the plate.` : 'This is for this print only.'} The next print starts at 0 mm.`;
  return `<div class="arow zrow" role="group" aria-label="Nozzle height"><span>Nozzle height</span>${step(-.05)}${step(-.01)}<b role="status" aria-label="Nozzle height" class="${held() ? 'wait' : ''}">${mm(z)}</b>${step(.01)}${step(.05)}${btn('0 mm', 'zstep', { arg: 0, off: z === 0 || paused(), name: 'Reset nozzle height to 0 mm' })}</div><p class="zsay" role="status">${says}</p>`;
}
export function stepHeight(d) {
  if (paused()) return set({});
  const { down, up } = far() || {}, z = +d ? round(now() + +d) : 0; if (!heightThere() || (+d && !(z >= -down - 1e-9 && z <= up + 1e-9))) return set({});
  want = { job: job(), z, sent: busy ? want?.sent : undefined }; set({}); send();
}
// One after the other, and only the newest: what was asked for while one waited in the printer is left out
async function send() {
  if (busy) return; busy = true;
  try {
    while (held() && want.sent !== want.z) {
      if (paused()) { letHeight(); break; }
      const mine = want; mine.sent = mine.z;
      const no = await quietly(`${CMD} Z=${mine.z} JOB=${s.p.indx_toolchanger?.job ?? 0}`, () => !paused()); if (no === null) continue;
      // (a pause of another screen, or of the file, was before it in the printer: that is no fault.  What was
      // asked for since goes out: it can be of another print)
      if (want === mine) want = null; if (live()) { if (paused()) { want = null; toast(LEFT); } else addError(no); }
    }
  } finally { busy = false; }
  if (want) { want.done = Date.now(); setTimeout(() => set({}), 2100); } set({});
}
