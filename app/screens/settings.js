// Settings: this screen, the network, and switching off.  One page, no
// levels below it.
import { s, rpc, gcode, setPref, printsNow } from '../store.js';
import { ui, set, acts, icon, btn, slider, esc, hm, printing, held, tool, head, macro, clock, fname, toast } from '../ui.js';

const seg = (act, now, list) => `<div class="seg">${list.map(([v, l]) => `<button class="${String(now) === String(v) ? 'on' : ''}" data-act="${act}" data-arg="${v}">${l}</button>`).join('')}</div>`;
export const addresses = () => Object.entries(s.sys?.network || {}).flatMap(([k, v]) => (v.ip_addresses || []).filter((a) => a.family === 'ipv4' && !a.is_link_local).map((a) => [/^e/.test(k) ? 'Cable' : 'Wi-Fi', a.address]));

export function settings() {
  const p = s.prefs, net = addresses(), auto = macro('AUTOLOAD').enabled, off = printing();
  return head('Settings', '', btn('Screen dark now', 'dark', { cls: 'slim' })) + `<div class="set"><div class="card">
    ${slider('bright', 'Brightness', p.bright, { min: 10, step: 10 })}
    <div class="srow"><span>Dark after, min</span>${seg('psleep', p.sleep, [[2, '2'], [10, '10'], [30, '30'], [0, 'Never']])}</div>
    <div class="srow"><span>In a print</span>${seg('pprint', p.print, [['show', 'Progress'], ['dark', 'Dark'], ['on', 'Stays on']])}</div>
    <div class="srow"><span>Clock</span>${seg('ph24', p.h24, [[true, '14:30'], [false, '2:30 PM']])}</div>
    <p>Counted from the last touch. A tap wakes the screen, and so does every question and every fault.</p></div>
   <div class="col"><div class="card"><button class="trow tog" data-act="pauto" ${auto === undefined ? 'disabled' : ''}><span>Offer to load filament that is pushed in</span><i class="sw2 ${auto ? 'on' : ''}"></i></button>
     <button class="trow" data-act="sheet" data-arg="about"><span>About and messages</span><b>${s.log.length ? `${s.log.length} messages` : ''}</b>${icon('right', 30)}</button></div>
    <div class="card net"><h2>${esc(s.sys?.hostname || 'Network')}</h2>${net.length ? net.map(([k, a]) => `<p><span>${k}</span><b>${esc(a)}</b></p>`).join('') : '<p>No address</p>'}<p class="dimt">Mainsail on your computer: http://${esc(s.sys?.hostname || 'klipper')}.local</p></div>
    <div class="trio">${btn('Restart Klipper', 'power', { arg: 'klipper', off })}${btn('Restart Pi', 'power', { arg: 'reboot', off })}${btn('Switch off', 'power', { arg: 'off', off, cls: 'bad' })}</div></div></div>`;
}
acts.psleep = (v) => setPref({ sleep: +v });
acts.pprint = (v) => setPref({ print: v });
acts.ph24 = (v) => setPref({ h24: v === 'true' });
acts['slide-bright'] = (v) => setPref({ bright: v });
acts.pauto = () => { const on = !macro('AUTOLOAD').enabled; setPref({ autoload: on }); gcode(`AUTOLOAD ENABLE=${on ? 1 : 0}`); };
const POWER = {
  klipper: ['Restart Klipper?', 'The printer forgets where the head is, and what was measured and not saved.', 'Restart Klipper', 'printer.firmware_restart'],
  reboot: ['Restart the Raspberry Pi?', 'Printer and screen are back in about a minute.', 'Restart the Pi', 'machine.reboot'],
  off: ['Switch off?', 'The heaters go off and the Raspberry Pi shuts down. Then you can cut the power. It comes back when the power does.', 'Switch off', 'machine.shutdown'],
};
acts.power = (k) => { const [title, text, yes, method] = POWER[k]; set({ sheet: { k: 'confirm', title, text, yes, no: 'Back', good: k !== 'off', run: async () => {
  // Somebody else may have started a print since the question came up, or
  // while the heaters went off
  const stop = async (text) => { if (!(await printsNow())) return false; toast(text); return true; };
  if (await stop('A print is running. Nothing was switched off.')) return;
  if (k === 'off') { await gcode('TURN_OFF_HEATERS'); if (await stop('A print has started, so the printer stays on. Its heaters were turned off: look at it.')) return; }
  if (k !== 'klipper') set({ off: k });
  if (!(await rpc(method))) set({ off: null });
} } }); };

// --- the dark screen ---------------------------------------------------
let touched = Date.now(), was = null;
export const touch = () => { touched = Date.now(); };
acts.dark = () => set({ sleep: true });
acts.wake = () => { touch(); set({ sleep: false }); };
// Whatever asks for somebody keeps it awake, or wakes it
const calls = () => !!(s.prompt || s.errors.length || s.klippy !== 'ready' || s.link !== 'up' || ui.off || ui.flow || ['run', 'hand', 'next'].includes(ui.cal?.state) || s.p.indx_toolchanger?.notice || s.p.indx_toolchanger?.state === 'unknown_nozzle');
export function nap() {
  const st = s.p.print_stats?.state || '';
  if (was === null) was = st;
  if (calls() || st !== was) { was = st; touch(); if (ui.sleep) set({ sleep: false }); return; }
  const min = s.prefs.sleep, on = printing() && s.prefs.print === 'on';
  if (!ui.sleep && min && !on && Date.now() - touched > min * 60000) set({ sleep: true });
}
const bright = () => ui.slide?.name === 'bright' ? ui.slide.v : s.prefs.bright;
// On the Raspberry Pi the display's own light is set, by pi/kiosk.py (?light=1).
// Elsewhere a black layer stands for it.  The light is sent again every 20
// seconds: so kiosk.py knows that the page is alive.
const lamp = new URLSearchParams(location.search).get('light') === '1';
let lit = null, sending = false;
const level = () => !ui.sleep ? bright() : printing() && s.prefs.print === 'show' ? Math.min(20, bright()) : 0;
async function light(again) {
  if (!lamp || sending || (!again && lit === level())) return;
  const l = level(); sending = true;
  try { await fetch('/light', { method: 'PUT', body: JSON.stringify({ level: l }) }); lit = l; } catch { lit = null; }   // the next round tries again
  sending = false;
  if (lit !== null && lit !== level()) light();
}
if (lamp) { setInterval(light, 1000); setInterval(() => light(true), 20000); }
export const shade = () => { light(); return lamp ? '' : `<div class="shade" style="opacity:${((100 - bright()) * .0078).toFixed(2)}"></div>`; };
export function asleep() {
  const st = s.p.print_stats || {}, p = s.p.virtual_sdcard?.progress || 0, est = s.files?.find((f) => f.path === st.filename)?.meta?.estimated_time, n = held();
  return printing() && s.prefs.print === 'show' ? `<button class="night" data-act="wake" aria-label="Wake the screen"><b>${Math.floor(p * 100)}<small>%</small></b><i><u style="width:${p * 100}%"></u></i><span>${n >= 0 ? `<em style="background:${esc(tool(n).color || '#3a5a66')}"></em>` : ''}${st.state === 'paused' ? 'Paused' : est ? `${hm(est - st.print_duration)} left` : fname(st.filename)}</span></button>`
    : `<button class="night off" data-act="wake" aria-label="Wake the screen"><span>${clock()}</span></button>`;
}
