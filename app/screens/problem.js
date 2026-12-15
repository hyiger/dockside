// Problems: no connection, Klipper stopped, a nozzle that is lost or
// not known, a command that was refused
import { s, gcode, rpc } from '../store.js';
import { busy } from './calibrate.js';
import { ui, set, acts, icon, btn, esc, tools, tool, printing, swatch } from '../ui.js';

const page = (cls, ico, title, body, foot = '') => `<div class="prob ${cls}">${icon(ico, 92)}<h1>${title}</h1>${body}${foot ? `<div class="acts">${foot}</div>` : ''}</div>`;

// Takes the whole page: there is nothing else to do
export function fatal() {
  if (ui.off === 'off') return page('calm', 'check', 'Switched off', `<p>Wait until the green light of the Raspberry Pi is out, then you can cut the power.</p>${s.simulated ? '<p class="dimt">In this prototype: reload the page to switch it on.</p>' : ''}`);
  if (ui.off === 'reboot') return page('calm', 'clock', 'The Raspberry Pi restarts', '<p>This takes about a minute.</p>');
  if (s.link !== 'up') return page('calm', 'clock', s.link === 'connecting' ? 'Connecting to the printer' : 'No connection to the printer', s.link === 'connecting' ? '' : '<p>It tries again by itself. A print that was running goes on without this screen.</p>');
  if (s.klippy === 'ready') return '';
  if (s.klippy === 'startup' || s.klippy === 'disconnected') return page('calm', 'clock', 'The printer is starting', '<p>This takes a few seconds.</p>');
  const lines = s.klippyMessage.split('\n').filter(Boolean), webhook = /webhooks request/.test(lines[0] || '');
  return page('red', 'stop', webhook ? 'Stopped' : 'The printer stopped itself', `<p class="why">${webhook ? 'STOP was pressed. Heaters and motors are off.' : esc(lines[0] || 'No reason given')}</p><p>${webhook ? 'A print that was running is over.' : 'Heaters and motors are off. A print that was running is over.'} Look at the printer, take away what is in the way, then restart.</p>`, btn('Restart the printer', 'restart', { cls: 'primary', hold: true, sub: 'Hold' }));
}
acts.restart = () => rpc('printer.firmware_restart');

// Opens over the page
export function trouble() {
  const tc = s.p.indx_toolchanger || {};
  if (tc.state === 'unknown_nozzle' && ui.hushed !== 'unknown' && !tc.busy) {
    const pick = ui.guess;
    return `<div class="veil"><section class="dlg wide"><h2>${icon('warn', 44)}Which nozzle is in the head?</h2><p>The head holds one, and the printer does not know which. Look which dock is empty, and tap its number.</p>
     <div class="docks n${tools().length}">${tools().map((t) => `<button class="${pick === t.n ? 'on' : ''}" data-act="guess" data-arg="${t.n}"><i style="background:${esc(t.color || '#3a5a66')}"></i><b>${t.n}</b></button>`).join('')}</div>
     <div class="acts">${btn('Later', 'hush', { arg: 'unknown' })}${btn(pick == null ? 'Put it away' : `Put it into dock ${pick}`, 'parkin', { cls: 'primary', hold: true, off: pick == null || s.running > 0, sub: 'Hold. The dock is checked first.' })}</div></section></div>`;
  }
  if (tc.notice && ui.hushed !== tc.notice) {
    const n = /T(\d+)/.exec(tc.notice)?.[1];
    return `<div class="veil"><section class="dlg"><h2>${icon('warn', 44)}${n ? `Tool ${n} fell off the head` : 'The head lost its nozzle'}</h2><p>${printing() ? 'The print is paused. ' : ''}Its heater is off, but the nozzle may still be hot.</p><p>Find it, and put it back into dock ${n ?? 'it came from'} by hand. Then let the head pick it up again.</p>
     <div class="acts">${btn('Later', 'hush', { arg: tc.notice })}${n ? btn(`It is in dock ${n}, pick it up`, 'repick', { arg: n, cls: 'primary', hold: true, off: s.running > 0, sub: 'Hold' }) : ''}</div></section></div>`;
  }
  const e = s.errors.at(-1);
  if (e && !s.prompt && !busy()) return `<div class="veil"><section class="dlg"><h2>${icon('warn', 44)}The printer said no</h2><p class="why">${esc(e.text)}</p><div class="acts">${btn('OK', 'ok', { cls: 'primary' })}</div></section></div>`;
  return '';
}
acts.guess = (n) => set({ guess: +n });
acts.parkin = () => { const n = ui.guess; set({ guess: null }); gcode(`INDX_PARK_NOZZLE DOCK=${n}`); };
acts.repick = (n) => gcode(`SCREEN_PICK TOOL=${n}`);
acts.hush = (k) => set({ hushed: k });
acts.ok = () => { s.errors = []; set({}); };
