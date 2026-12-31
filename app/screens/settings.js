// Settings: this screen, the network, and switching off.  One page, no
// levels below it.
import { s, rpc, gcode, turnOff, setPref, chooseAuto, prefsUnsaved, retryPrefs, job, jobNow, addError, since, LOST } from '../store.js';
import { ui, set, acts, icon, btn, slider, esc, deg, hm, occupied, hostJob, held, tool, head, macro, clock, timeLeft, leftText, titled, toast, radio, radios, fdbNow, failedChange } from '../ui.js';
import { fdbOn, fromDb } from './fdb.js';
import { lateToo } from './plate.js';
import { troubled, troubles } from './home.js';

const seg = (label, act, now, list) => `<div class="seg" ${radios(label)}>${list.map(([v, l]) => `<button class="${String(now) === String(v) ? 'on' : ''}" ${radio(String(now) === String(v))} data-act="${act}" data-arg="${v}">${l}</button>`).join('')}</div>`;
export const addresses = () => Object.entries(s.sys?.network || {}).flatMap(([k, v]) => (v.ip_addresses || []).filter((a) => a.family === 'ipv4' && !a.is_link_local).map((a) => [/^e/.test(k) ? 'Ethernet' : 'Wi-Fi', a.address]));

export function settings() {
  const p = s.prefs, net = addresses(), auto = macro('AUTOLOAD').enabled, beep = s.p.indx_beeper?.enabled, off = occupied();
  return head('Settings', prefsUnsaved() ? '<span class="w" role="status">Changes aren’t saved on the printer yet</span>' : '', (prefsUnsaved() ? btn('Save again', 'prefsave', { cls: 'slim primary' }) : '') + btn('Sleep now', 'dark', { cls: 'slim' })) + `<div class="set"><div class="card">
    ${slider('bright', 'Brightness', p.bright, { min: 10, step: 10 })}
    <div class="srow"><span>Sleep after (min)</span>${seg('Minutes before the screen sleeps', 'psleep', p.sleep, [[2, '2'], [10, '10'], [30, '30'], [0, 'Never']])}</div>
    <div class="srow"><span>During a print</span>${seg('During a print', 'pprint', p.print, [['show', 'Show progress'], ['dark', 'Screen off'], ['on', 'Stay on']])}</div>
    <div class="srow"><span>Clock</span>${seg('Clock', 'ph24', p.h24, [[true, '14:30'], [false, '2:30 PM']])}</div>
    <p>The sleep timer starts after your last touch. Tap to wake the screen. Prompts, errors and new warnings also wake it.</p>
    ${beep === undefined ? '' : `<button class="trow tog" data-act="pbeep" data-arg="${beep ? 0 : 1}" role="switch" aria-checked="${!!beep}"><span>Beep when the printer needs you</span><i class="sw2 ${beep ? 'on' : ''}"></i></button>`}</div>
   <div class="col"><div class="card"><button class="trow tog" data-act="pauto" data-arg="${auto ? 0 : 1}" role="switch" aria-checked="${!!auto}" ${auto === undefined ? 'disabled' : ''}><span>Offer to load new filament</span><i class="sw2 ${auto ? 'on' : ''}"></i></button>
     <button class="trow" data-act="fils"><span>Filaments</span><b>${fdbOn() ? `${fromDb().length} spools ${fdbNow() ? 'in Filament DB' : 'last read'}` : s.own.list.length ? `${s.own.list.length} saved` : 'Add filament'}</b>${icon('right', 30)}</button>
     <button class="trow" data-act="sheet" data-arg="about"><span>About and messages</span><b>${s.log.length ? `Messages (${s.log.length})` : ''}</b>${icon('right', 30)}</button></div>
    <div class="card net"><h2>${esc(s.sys?.hostname || 'Network')}</h2>${net.length ? net.map(([k, a]) => `<p><span>${k}</span><b>${esc(a)}</b></p>`).join('') : s.sys?.network ? '<p>No IP address</p>' : s.sys?.late ? '<p class="w">Couldn’t read the network address</p>' : '<p>Reading the network address…</p>'}<p class="dimt">Open Mainsail on your computer at http://${esc(s.sys?.hostname || 'klipper')}.local</p></div>
    <div class="trio">${btn('Restart Klipper', 'power', { arg: 'klipper', off })}${btn('Restart Pi', 'power', { arg: 'reboot', off })}${btn('Shut down Pi', 'power', { arg: 'off', off, cls: 'bad' })}</div></div></div>`;
}
acts.prefsave = () => retryPrefs();
acts.psleep = (v) => setPref({ sleep: +v });
acts.pprint = (v) => setPref({ print: v });
acts.ph24 = (v) => setPref({ h24: v === 'true' });
acts['slide-bright'] = (v) => setPref({ bright: v });
acts.pauto = (v) => chooseAuto(v === '1');
// (the printer keeps this one itself.  Switched on, it beeps, so that one hears what to listen for: that does
// not hold up a print)
acts.pbeep = (v) => gcode(`BEEPER ENABLE=${v === '1' ? '1 TEST=1' : 0}`);
const POWER = {
  klipper: ['Restart Klipper?', 'Restarting Klipper clears unsaved calibration results. You’ll need to home the printer again.', 'Restart Klipper', 'printer.firmware_restart'],
  reboot: ['Restart the Raspberry Pi?', 'The printer and screen should be ready again in about a minute.', 'Restart Pi', 'machine.reboot'],
  off: ['Shut down the Raspberry Pi?', 'The heaters will turn off and the Raspberry Pi will shut down. Wait for shutdown to finish before disconnecting power. Restore power to restart.', 'Shut down Pi', 'machine.shutdown'],
};
acts.power = (k) => { const [title, text, yes, method] = POWER[k]; set({ sheet: { k: 'confirm', title, text: text + lateToo(), yes, no: 'Back', good: k !== 'off', rest: true, run: async () => {
  // Somebody else may have started a print since the question came up, or
  // while the heaters went off.  If the printer does not say, nothing is done.
  // STOP meanwhile ends it as well: a restart would take the printer out of the stop.
  const gone = since(), halted = () => { if (gone()) addError(`${gone()}Nothing was restarted or shut down.${gone() === LOST ? ' Try again.' : ''}`, 'Restart or shutdown canceled'); return gone(); };
  const stop = async (text, done = '') => { const { runs, why } = await jobNow(); if (halted()) return true; if (runs === null) addError(`Couldn’t check whether a print is active (${why}). ${done}Check the printer or try again.`, 'Restart or shutdown canceled'); else if (runs) toast(text); return runs !== false; };
  if (await stop('Print in progress. Restart or shutdown canceled.')) return;
  // (a Klipper that has stopped has no heater on, and takes no command)
  if (k === 'off' && s.klippy === 'ready') {
    // (not the heaters of a print that has begun in this moment: see turnOff)
    // (a command of another screen can have begun in this moment, and this one waits behind it, for minutes maybe.  Nobody expects
    // the Pi to go down after that: it stays on, and that is said now)
    const no = await Promise.race([turnOff('TURN_OFF_HEATERS'), new Promise((r) => { setTimeout(() => r({ late: true }), 5000); })]); if (halted()) return; if (no?.runs) return toast('Print in progress. Restart or shutdown canceled.');
    if (no?.late) return addError('The printer hasn’t turned off the heaters yet. It may be busy with something else. The Raspberry Pi stays on. Try again when the printer is done.', 'Restart or shutdown canceled');
    if (no) return addError(`Couldn’t turn off the heaters. ${no.no || no.why || ''}`.trim(), 'Restart or shutdown canceled');
    if (await stop('A print started after the heaters turned off. Shutdown canceled. Check the printer now.', 'The heaters were turned off. ')) return;
  }
  if (k !== 'klipper') set({ off: k });
  // (the answer can be lost with the connection, as it goes down: that is no "no")
  if (!(await rpc(method)) && s.link === 'up') set({ off: null });
} } }); };

// --- the dark screen ---------------------------------------------------
// (not by the clock: a Raspberry Pi gets the time from the network, and that can put its clock forward by hours while somebody stands here)
let touched = performance.now(), was = null;
export const touch = () => { touched = performance.now(); };
// What is wrong with a print that goes on asks for nobody.  So it wakes the screen once, when it is new, and the sleep timer starts
// anew.  What was there in the last ten minutes is not new: a fan that sticks comes and goes.  But it is once the print has been
// paused, has gone on or is another one: somebody may have seen to it.  (told: when each of them was there last)
const told = new Map(), SAME = 600000;
const fresh = () => { const t = performance.now(), all = troubles().map(([k]) => k), is = all.some((k) => !(t - told.get(k) < SAME)); for (const k of all) told.set(k, t); return is; };
// (what is wrong by then stands on the dark screen, and doesn't wake it again a moment later)
acts.dark = () => { fresh(); set({ sleep: true }); };
acts.wake = () => { touch(); set({ sleep: false }); };
// Any key wakes it as well, and does nothing else.  It is still down when the page comes up and what had the focus has it again:
// so nothing of it gets there until it lifts, neither its repeats nor the lift, which is what presses a button with the space bar.
// (A repeat wakes nothing: Enter on "Sleep now" can still be down.  ui.woke: keys.js hears the keys before this.  True: this one has woken it)
export function wakeKey(e) {
  if (e.type === 'keydown' && !e.repeat) ui.woke = ui.sleep;
  if (!ui.woke) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (ui.sleep) { acts.wake(); return true; }
  if (e.type === 'keyup') ui.woke = false;
}
// Whatever asks for somebody keeps it awake, or wakes it
const calls = () => !!(s.prompt || s.errors.length || s.klippy !== 'ready' || s.link !== 'up' || !s.synced || ui.halt || ui.off || ui.flow || ['head', 'screws'].includes(ui.sheet?.k) || ['run', 'hand', 'next', 'aside', 'temp'].includes(ui.cal?.state) || failedChange() || s.p.indx_toolchanger?.notice || s.p.indx_toolchanger?.state === 'unknown_nozzle');
export function nap() {
  // (a print of a host leaves print_stats at standby: job() tells of its begin and its end)
  // (nor of its pause)
  const st = `${s.p.print_stats?.state || ''} ${job()}${hostJob() && s.p.pause_resume?.is_paused ? ' paused' : ''}`;
  if (was === null) was = st;
  if (calls() || st !== was || fresh()) { if (st !== was) told.clear(); was = st; touch(); if (ui.sleep) set({ sleep: false }); return; }
  const min = s.prefs.sleep, on = occupied() && s.prefs.print === 'on';
  if (!ui.sleep && min && !on && performance.now() - touched > min * 60000) set({ sleep: true });
}
const bright = () => ui.slide?.name === 'bright' ? ui.slide.v : s.prefs.bright;
// On the Raspberry Pi the display's own light is set, by pi/kiosk.py (?light=1).
// Elsewhere a black layer stands for it.  The light is sent again every 20
// seconds: so kiosk.py knows that the page is alive.
const lamp = new URLSearchParams(location.search).get('light') === '1';
let lit = null, sending = false;
const shows = () => occupied() && s.prefs.print === 'show';
const level = () => !ui.sleep ? bright() : shows() || troubled() ? Math.min(20, bright()) : 0;
async function light(again) {
  if (!lamp || sending || (!again && lit === level())) return;
  const l = level(); sending = true;
  // (only what kiosk.py says it has set is set: the screen can be dark still.  If not, the next round, a second later, tries again)
  try { const r = await fetch('/light', { method: 'PUT', body: JSON.stringify({ level: l }) }); lit = r.ok && (await r.json()).light === true ? l : null; } catch { lit = null; }
  sending = false;
  if (lit !== null && lit !== level()) light();
}
if (lamp) { setInterval(light, 1000); setInterval(() => light(true), 20000); }
export const shade = () => { light(); return lamp ? '' : `<div class="shade" style="opacity:${((100 - bright()) * .0078).toFixed(2)}"></div>`; };
export function asleep() {
  const st = s.p.print_stats || {}, p = s.p.virtual_sdcard?.progress || 0, left = timeLeft(), n = held();
  // (how far a print of a computer is, or when it ends, nobody here knows: what is known is what it is and
  // how hot the nozzle is now)
  const why = troubled(), warn = why ? `<span class="w">${esc(why)}</span>` : '';   // (what a print waits for, or what it goes on without)
  // (the name of the button is all that is heard of it, so what it shows is in there)
  const wake = (...says) => `data-act="wake" aria-label="${esc(['Wake the screen', ...says, why].filter(Boolean).join('. '))}"`;
  if (shows() && hostJob()) { const paused = !!s.p.pause_resume?.is_paused, x = s.p.extruder?.temperature, is = s.p.indx_toolchanger?.host_print ? (paused ? 'Paused by computer' : 'Printing from computer') : 'Paused without a print', what = `${n >= 0 ? `T${n}` : 'No tool in printhead'}${n >= 0 && x != null ? `, ${deg(x)}` : ''}`;
    return `<button class="night host" ${wake(is, what)}><b>${is}</b><span>${n >= 0 ? `<em style="background:${esc(tool(n).color || '#3a5a66')}"></em>` : ''}${what}</span>${warn}</button>`; }
  const how = st.state === 'paused' ? 'Paused' : left ? `${leftText(left)} left` : '';
  return shows() ? `<button class="night" ${wake(`${Math.floor(p * 100)}%`, how)}><b>${Math.floor(p * 100)}<small>%</small></b><i><u style="width:${p * 100}%"></u></i><span>${n >= 0 ? `<em style="background:${esc(tool(n).color || '#3a5a66')}"></em>` : ''}${how || titled(st.filename)}</span>${warn}</button>`
    : `<button class="night off" ${wake()}><span>${clock()}</span>${warn}</button>`;
}
