// Problems: no connection, Klipper stopped, a nozzle that is lost or
// not known, a command that was refused
import { s, gcode, rpc } from '../store.js';
import { busy } from './calibrate.js';
import { haveReadings } from './readings.js';
import { ui, set, acts, icon, btn, esc, tools, printing, fault, radio, radios } from '../ui.js';

const look = () => `<button class="chip look" data-act="readings">${icon('eye', 30)}Readings</button>`;
const page = (cls, ico, title, body, foot = '') => `<div class="prob ${cls}">${icon(ico, 92)}<h1>${title}</h1>${body}${foot ? `<div class="acts">${foot}</div>` : ''}</div>`;

// Takes the whole page: there is nothing else to do
export function fatal() {
  if (ui.off === 'off') return page('calm', 'check', 'Switched off', `<p>Wait until the green light of the Raspberry Pi is out, then you can cut the power.</p>${s.simulated ? '<p class="dimt">In this prototype: reload the page to switch it on.</p>' : ''}`);
  if (ui.off === 'reboot') return page('calm', 'clock', 'The Raspberry Pi restarts', '<p>This takes about a minute.</p>');
  if (s.link !== 'up') return page('calm', 'clock', s.link === 'connecting' ? 'Connecting to the printer' : 'No connection to the printer', s.link === 'connecting' ? '' : '<p>It tries again by itself. A print that was running goes on without this screen.</p>', s.link !== 'connecting' && haveReadings() ? btn('Last readings', 'readings', { ico: 'eye' }) : '');
  if (s.klippy === 'ready') return s.synced ? '' : page('calm', 'clock', 'Asking the printer what it does', `${s.syncError ? `<p class="why">${esc(s.syncError)}</p>` : ''}<p>Until it has said so, nothing but STOP is sent.${s.syncError ? ' It is asked again and again.' : ''}</p>`, haveReadings() ? btn('Last readings', 'readings', { ico: 'eye' }) : '');
  if (s.klippy === 'startup' || s.klippy === 'disconnected') return page('calm', 'clock', 'The printer is starting', '<p>This takes a few seconds.</p>');
  const lines = s.klippyMessage.split('\n').filter(Boolean), webhook = /webhooks request/.test(lines[0] || '');
  return page('red', 'stop', webhook ? 'Stopped' : 'The printer stopped itself', `<p class="why">${webhook ? 'STOP was pressed. Heaters and motors are off.' : esc(lines[0] || 'No reason given')}</p><p>${webhook ? 'A print that was running is over.' : 'Heaters and motors are off. A print that was running is over.'} Look at the printer, take away what is in the way, then restart.</p>`, btn('Last readings', 'readings', { ico: 'eye' }) + btn('Restart the printer', 'restart', { cls: 'primary', hold: true, sub: 'Hold' }));
}
acts.restart = () => rpc('printer.firmware_restart');

// A dialog that asks for an answer.  "key" says which one it is: a new one
// takes the focus of the keyboard.  (Not aria-modal: STOP is outside of it.)
export const ask = (key, title, body, foot, { cls = '', esc: away = '' } = {}) => `<div class="veil"><section class="dlg ${cls}" role="dialog" aria-labelledby="dlg-title" data-dlg="${esc(key)}" data-esc="${away}"><h2 tabindex="-1">${title}</h2><div class="body">${body}</div><div class="acts">${foot}</div></section></div>`;
const heading = (text) => `${icon('warn', 44)}<span id="dlg-title">${text}</span>${look()}`;
const docks = () => `<div class="docks n${tools().length}" ${radios('The dock the tool is in')}>${tools().map((t) => `<button class="${ui.guess === t.n ? 'on' : ''}" ${radio(ui.guess === t.n)} data-act="guess" data-arg="${t.n}" aria-label="Dock ${t.n}"><i style="background:${esc(t.color || '#3a5a66')}"></i><b>${t.n}</b></button>`).join('')}</div>`;
// A print that waits without a tool in the head: which one goes on
const pickBtn = () => btn(ui.guess == null ? 'Pick it up' : `Pick up T${ui.guess}`, 'repick', { arg: ui.guess ?? '', cls: 'primary', hold: true, off: ui.guess == null || s.running > 0, sub: 'Hold' });
export const pickSheet = (box) => box('Which tool goes on?', `<p>There is no tool in the head. Take the one that printed when the print stopped. It has to be in its dock.</p>${docks()}`, btn('Back', 'sheet') + pickBtn(), 'wide');

// Nobody is asked to reach into the printer, and no tool is picked up,
// before all has stopped: no print that runs, no tool change, and a head
// that has not moved for a second.  That a nozzle was lost does not say so:
// the printer tells that first, and pauses then, if it can.
let movedAt = 0, later = 0, about = null;
function still(now) {
  const p = s.p, st = p.print_stats?.state;
  if (about !== now || st === 'printing' || (st === 'paused' && p.pause_resume?.is_paused === false) || p.indx_toolchanger?.busy || Math.abs(p.motion_report?.live_velocity || 0) > .5) { about = now; movedAt = Date.now(); }
  const left = movedAt + 1000 - Date.now(); clearTimeout(later);
  if (left > 0) later = setTimeout(() => set({}), left + 20);
  return left <= 0;
}
const moving = () => { const runs = s.p.print_stats?.state === 'printing', e = s.errors.at(-1); return `<p class="w">${runs ? 'The print still runs. ' : ''}The head may move. Keep your hands out of the printer.</p>${e ? `<p class="why">${esc(e.text)}</p>` : ''}<p>${runs ? (e ? 'Pause it here, or use STOP at the left.' : 'The printer pauses the print by itself. If it does not, pause it here, or use STOP at the left.') : 'This goes on when it has stopped.'}</p>`; };

// STOP was pressed twice, and the printer did not say that it stopped
export const unstopped = () => { const { state, why } = ui.halt, no = state === 'failed'; return ask(`halt ${state}`, `${icon('warn', 44)}<span id="dlg-title">${no ? 'STOP did not get through' : 'The printer does not confirm STOP'}</span>`, `${why ? `<p class="why">${esc(why)}</p>` : ''}<p>${no ? 'The printer goes on with what it does.' : 'STOP was sent, and the printer has not said that it stopped.'} It may move and heat.</p><p>If it has to stop now, switch it off at its power switch.</p>`, btn('Close', 'unhalt') + btn('STOP again', 'rehalt', { cls: 'bad', off: s.link !== 'up' })); };

// Opens over the page
export function trouble() {
  const tc = s.p.indx_toolchanger || {}, now = fault(), safe = now && ui.hushed !== now ? still(now) : (about = null);
  if (now === 'unknown' && ui.hushed !== now && !tc.busy) {
    const pick = ui.guess;
    return ask('unknown', heading('Which nozzle is in the head?'), `<p>The head holds one, and the printer does not know which. Look which dock is empty, and tap its number.</p>
     ${docks()}${safe ? '' : moving()}`, btn('Later', 'hush', { arg: 'unknown' }) + btn(pick == null ? 'Put it away' : `Put it into dock ${pick}`, 'parkin', { cls: 'primary', hold: true, off: pick == null || !safe || s.running > 0, sub: 'Hold. The dock is checked first.' }), { cls: 'wide' });
  }
  if (now && now !== 'unknown' && ui.hushed !== now) {
    const n = /T(\d+)/.exec(now)?.[1];
    if (!safe) return ask(`lost ${now}`, heading(n ? `Tool ${n} fell off the head` : 'The head lost its nozzle'), moving(), btn('Later', 'hush', { arg: tc.notice }) + (s.p.print_stats?.state === 'printing' ? btn('Pause the print', 'pause', { cls: 'primary', ico: 'pause', off: s.running > 0 }) : btn('Pick it up', 'none', { off: true, sub: 'When it has stopped' })));
    return ask(`lost ${now}`, heading(n ? `Tool ${n} fell off the head` : 'The head lost its nozzle'), `${s.errors.length ? `<p class="why">${esc(s.errors.at(-1).text)}</p>` : ''}<p>${printing() ? 'The print is paused. ' : ''}Its heater is off, but the nozzle may still be hot.</p><p>Find it, and put it back into dock ${n ?? 'it came from'} by hand. Then let the head pick it up again.</p>${n ? '' : docks()}`, btn('Later', 'hush', { arg: tc.notice }) + (n ? btn(`It is in dock ${n}, pick it up`, 'repick', { arg: n, cls: 'primary', hold: true, off: s.running > 0, sub: 'Hold' }) : pickBtn()), { cls: n ? '' : 'wide' });
  }
  const e = s.errors.at(-1);
  if (e && !s.prompt && !busy()) return ask(`error ${s.errors.length} ${e.text}`, heading(esc(e.title || 'The printer said no')), `<p class="why">${esc(e.text)}</p>`, btn('OK', 'ok', { cls: 'primary' }), { esc: 'ok' });
  return '';
}
acts.guess = (n) => set({ guess: +n });
acts.parkin = () => { const n = ui.guess; set({ guess: null }); gcode(`INDX_PARK_NOZZLE DOCK=${n}`); };
acts.repick = (n) => { s.errors = []; set({ guess: null, sheet: null }); gcode(`SCREEN_PICK TOOL=${n}`); };
acts.hush = (k) => set({ hushed: k, guess: null });
acts.ok = () => { s.errors = []; set({}); };
