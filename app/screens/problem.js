// Problems: no connection, Klipper stopped, a nozzle that is lost or
// not known, a command that was refused
import { s, gcode, forPrint, rpc, job, session, statusNow, live, addError, thisJob, printDo, onLine } from '../store.js';
import { fanFirst } from './home.js';
import { carryOn } from './flow.js';
import { busy } from './calibrate.js';
import { haveReadings } from './readings.js';
import { ui, set, acts, icon, btn, esc, tools, held, occupied, hostJob, fault, failedChange, asksChange, radio, radios, seen, toast, heldUp, pausedWith, changeLeft, atWork, FRESH } from '../ui.js';

const look = () => `<button class="chip look" data-act="readings">${icon('eye', 30)}Readings</button>`;
const page = (cls, ico, title, body, foot = '') => `<div class="prob ${cls}">${icon(ico, 92)}<h1>${title}</h1>${body}${foot ? `<div class="acts">${foot}</div>` : ''}</div>`;

// Takes the whole page: there is nothing else to do
let from = 0; const SLOW = 60000;   // from: since when Klipper is on its way
// (the service, as Klipper itself is not there to be asked)
acts.revive = async (k) => {
  if (s.link !== 'up' || s.klippy === 'ready') return set({});
  if (k === 'pi') set({ off: 'reboot' }); else from = 0;
  if (await rpc(k === 'pi' ? 'machine.reboot' : 'machine.services.restart', k === 'pi' ? {} : { service: 'klipper' }) === null && s.link === 'up') { set({ off: null }); from = 1; toast('That didn’t work. Turn the printer off and on again.'); }
};
export function fatal() {
  if (s.link !== 'up' || s.klippy === 'ready') from = 0;
  if (ui.off === 'off') return page('calm', 'check', 'Raspberry Pi shutting down', `<p>Wait for the green light on the Raspberry Pi to go out before turning off the power.</p>${s.simulated ? '<p class="dimt">Reload the page to restart the simulator.</p>' : ''}`);
  if (ui.off === 'reboot') return page('calm', 'clock', 'Restarting the Raspberry Pi', '<p>This takes about a minute.</p>');
  if (s.link !== 'up') return page('calm', 'clock', s.link === 'connecting' ? 'Connecting to the printer' : 'Printer connection lost', s.link === 'connecting' ? '' : '<p>Dockside will reconnect automatically. A print can continue while this screen is offline.</p>', s.link !== 'connecting' && haveReadings() ? btn('Last readings', 'readings', { ico: 'eye' }) : '');
  if (s.klippy === 'ready') return s.synced ? '' : page('calm', 'clock', 'Checking printer status', `${s.syncError ? `<p class="why">${esc(s.syncError)}</p>` : ''}<p>Printer controls are unavailable until the status updates. You can still use STOP if it’s enabled.${s.syncError ? ' Dockside will keep trying.' : ''}</p>`, haveReadings() ? btn('Last readings', 'readings', { ico: 'eye' }) : '');
  if (s.klippy === 'startup' || s.klippy === 'disconnected') {
    from ||= Date.now(); if (Date.now() - from < SLOW) return page('calm', 'clock', 'The printer is starting', '<p>This takes a few seconds.</p>');
    return page('calm', 'warn', 'Klipper hasn’t started', '<p>Klipper is the software that controls the printer. It should be ready within a minute. Restart it, or restart the Raspberry Pi.</p><p>If neither helps, its log file in Mainsail says why.</p>', btn('Restart Pi', 'revive', { arg: 'pi', hold: true, tag: `${s.klippy} ${from}`, sub: 'Hold' }) + btn('Restart Klipper', 'revive', { arg: 'klipper', cls: 'primary', hold: true, tag: `${s.klippy} ${from}`, sub: 'Hold' }));
  }
  from = 0;
  const lines = s.klippyMessage.split('\n').filter(Boolean), webhook = /webhooks request/.test(lines[0] || '');
  return page('red', 'stop', webhook ? 'Emergency stop' : 'Printer shut down', `<p class="why">${webhook ? 'Emergency stop activated. Heaters and motors are off.' : esc(lines[0] || 'No reason reported')}</p><p>${webhook ? 'Any active print has ended and can’t be resumed.' : 'Heaters and motors are off. Any active print has ended and can’t be resumed.'} Check the printer and clear any obstructions before restarting.</p>`, btn('Last readings', 'readings', { ico: 'eye' }) + btn('Restart firmware', 'restart', { cls: 'primary', hold: true, tag: seen(s.klippy, s.klippyMessage), sub: 'Hold' }));
}
// (only while it is stopped: the button can be held over the moment in which it is ready again)
acts.restart = () => (s.link === 'up' && s.klippy !== 'ready' ? rpc('printer.firmware_restart') : set({}));

// A dialog that asks for an answer.  "key" says which one it is: a new one
// takes the focus of the keyboard.  (Not aria-modal: STOP is outside of it.)
export const ask = (key, title, body, foot, { cls = '', esc: away = '' } = {}) => `<div class="veil"><section class="dlg ${cls}" role="dialog" aria-labelledby="dlg-title" data-dlg="${esc(key)}" data-esc="${away}"><h2 tabindex="-1">${title}</h2><div class="body">${body}</div><div class="acts">${foot}</div></section></div>`;
const heading = (text) => `${icon('warn', 44)}<span id="dlg-title">${text}</span>${look()}`;
const docks = () => `<div class="docks n${tools().length}" ${radios('Select the tool’s dock')}>${tools().map((t) => `<button class="${ui.guess === t.n ? 'on' : ''}" ${radio(ui.guess === t.n)} data-act="guess" data-arg="${t.n}" aria-label="Dock ${t.n}"><i style="background:${esc(t.color || '#3a5a66')}"></i><b>${t.n}</b></button>`).join('')}</div>`;
// A print that waits without a tool in the head: which one goes on
const pickBtn = (n = ui.guess) => btn(n == null ? 'Pick up tool' : `Pick up T${n}`, 'repick', { arg: n ?? '', cls: 'primary', hold: true, tag: seen(fault(), job()), off: n == null || s.running > 0, sub: 'Hold' });
// (only in the pause that it is asked in: see moved() and changed() in sheets.js)
export const pickable = () => s.p.print_stats?.state === 'paused' && !failedChange() && held() < 0 && pausedWith() !== -1 && !s.p.indx_toolchanger?.busy;
// (a printer that has noted it goes on with that one only)
export const pickSheet = (box) => (pausedWith() !== null ? box(`Pick up T${pausedWith()}?`, `<p>The printhead is empty. This print was paused with T${pausedWith()}. Make sure it’s in its dock.</p>`, btn('Back', 'sheet') + pickBtn(pausedWith())) : box('Which tool was printing?', `<p>The printhead is empty. Select the tool that was active when the print paused. Make sure it’s in its dock.</p>${docks()}`, btn('Back', 'sheet') + pickBtn(), 'wide'));

// Nobody is asked to reach into the printer, and no tool is picked up,
// before all has stopped: no print that runs, no tool change, and a head
// that has not moved for a second.  That a nozzle was lost does not say so:
// the printer tells that first, and pauses then, if it can.
// A print of a host leaves print_stats at standby: only a pause that the
// printer says it made stops it.
// And it has to be shown: the status brings changes only, so silence can be
// a head that stands still, or one that nobody tells of.  So the printer is
// asked, again and again while this question is open: a second with the same
// place and no speed in every answer is a stand still.  No speed or no place
// is no answer.  What it answers stays here: put into the status it could
// say "moves" for good, when the status has never told of that moment.
// What was seen before the connection was lost, or before another start of the printer, does not count
// (of).  And before a hand goes in the heater has to be off: that is asked with it (hot: its target, null
// when the printer does not say).  A nozzle can be heated from elsewhere while this question is open.
// And an answer counts for a moment only: a connection that has gone silent says nothing of a stand still (last, FRESH)
let win = null, eye = 0, dull = 0;   // win: { about, of, at, pos, sure, said, hot, last }, the second that is being watched
// A file that was paused by itself (M25): the head stands where it was in the print, and the printer has not
// said that this is a pause of the print.  Only that keeps the place to go back to, so nothing goes on here
// before it is there.  It is asked for (fullpause), and never taken for granted because time has passed
const half = () => s.p.print_stats?.state === 'paused' && s.p.pause_resume?.is_paused !== true, untold = () => half() && typeof s.p.pause_resume?.is_paused !== 'boolean';
const runsOn = () => s.p.print_stats?.state === 'printing' || (hostJob() && s.p.pause_resume?.is_paused !== true);
const place = (m) => (Number.isFinite(m?.live_velocity) && Array.isArray(m?.live_position) && m.live_position.length >= 3 && m.live_position.slice(0, 3).every(Number.isFinite) ? m.live_position.slice(0, 3) : null);
const goes = (m, pos) => { const now = place(m); return !!now && (Math.abs(m.live_velocity) > .01 || (!!pos && now.some((v, i) => Math.abs(v - pos[i]) > .01))); };
const told = () => !!place(s.p.motion_report) || !!win?.said;
function still(now) {
  const p = s.p;
  // (whatever says that it can move, the status too, begins the second anew)
  const of = session(), same = win?.about === now && win.of === of;
  if (!same || runsOn() || half() || p.indx_toolchanger?.busy || goes(p.motion_report, win.pos))
    win = { about: now, of, at: Date.now(), pos: null, sure: false, said: same && win.said, hot: same ? win.hot : null, last: same ? win.last : 0 };
  if (!eye) eye = setTimeout(lookAgain, 0);
  return win.sure && Date.now() - win.last < FRESH;
}
// (by itself, and not by the drawings of the page: they come often or not at all)
async function lookAgain() {
  const w = win; if (!w || fault() !== w.about || ui.hushed === w.about || w.of !== session() || !live()) { if (w && w.of !== session()) win = null; eye = 0; return; }
  const asked = Date.now(), got = await statusNow({ motion_report: ['live_velocity', 'live_position'], extruder: ['target'] }).catch(() => null), p = Date.now() - asked < FRESH ? got : null, m = p?.motion_report, at = place(m), t = p?.extruder?.target;
  if (win === w && w.of === session()) {
    const was = `${w.sure} ${w.said} ${w.hot} ${asked - w.last < FRESH}`; if (at) { w.last = asked; clearTimeout(dull); dull = setTimeout(() => set({}), FRESH - (Date.now() - asked) + 20); } w.said = !!at; w.hot = Number.isFinite(t) ? t : null;
    if (!at || goes(m, w.pos)) { w.pos = null; w.sure = false; }
    else if (!w.pos) { w.pos = at; w.at = Date.now(); }
    else if (Date.now() - w.at >= 1000) w.sure = true;
    if (was !== `${w.sure} ${w.said} ${w.hot} ${Date.now() - w.last < FRESH}`) set({});
  }
  eye = setTimeout(lookAgain, win?.sure ? 600 : 300);
}
// The heater of the nozzle: its target, 0 only when the status and the last answer both say so, null when either says nothing
const heats = () => { const t = s.p.extruder?.target, a = win?.hot; return t > 0 ? t : a > 0 ? a : t === 0 && a === 0 ? 0 : null; };
const moving = () => { const runs = runsOn(), e = s.errors.at(-1); return `<p class="w">${runs ? 'The print is still running. ' : ''}The printhead may move. Keep your hands out of the printer.</p>${e ? `<p class="why">${esc(e.text)}</p>` : ''}<p>${runs ? (e ? 'Pause the print here or use STOP on the left.' : 'The printer should pause automatically. If it doesn’t, pause the print here or use STOP on the left.') : untold() ? 'The file stopped, but the printer isn’t reporting whether the print is fully paused, so recovery can’t continue from here. Pause or cancel the print at the printer or in Mainsail.' : half() ? 'The file stopped, but the printer hasn’t confirmed a full pause. Recovery needs one. Hold Pause fully. The printhead may move to its parking place.' : told() ? 'Recovery will continue once motion stops.' : 'The printer isn’t reporting whether the printhead is moving, so recovery can’t continue from here.'}</p>`; };

const fullBtn = (now) => btn('Pause fully', 'fullpause', { cls: 'primary', ico: 'pause', hold: true, tag: seen(now, job()), off: s.running > 0, sub: 'Hold' });
// (for the print that it was asked for, and only while that is still paused by its file alone.  Whether it
// is a full pause then is what the printer says, as with every other one)
acts.fullpause = async () => {
  const of = thisJob(), was = `${fault()} ${job()} ${session()}`, same = () => was === `${fault()} ${job()} ${session()}`;
  s.errors = []; const p = await statusNow({ print_stats: ['state'], pause_resume: ['is_paused'] }).catch(() => null);
  if (!same() || !half() || (p?.print_stats?.state && p.print_stats.state !== 'paused') || p?.pause_resume?.is_paused === true) { set({}); return toast('The print status changed. Nothing was sent.'); }
  if (!p?.print_stats?.state || typeof p.pause_resume?.is_paused !== 'boolean') return addError('Couldn’t check how the print is paused. Try again.');
  return printDo('pause', of);
};

// STOP was pressed twice, and the printer did not say that it stopped
export const unstopped = () => { const { state, why } = ui.halt, no = state === 'failed'; return ask(`halt ${state}`, `${icon('warn', 44)}<span id="dlg-title">${no ? 'Couldn’t send STOP' : 'Emergency stop unconfirmed'}</span>`, `${why ? `<p class="why">${esc(why)}</p>` : ''}<p>${no ? 'The printer may still be running.' : 'STOP sent. The printer hasn’t confirmed that it stopped.'} The printer may still move or heat up.</p><p>If the printer needs to stop immediately, turn it off at the power switch.</p>`, btn('Close', 'unhalt') + btn('Retry STOP', 'rehalt', { cls: 'bad', off: s.link !== 'up' })); };

// A tool change of the print that failed: somebody looks at the dock, and the printer repeats it.  Its own question
// (coreone/macros/tool_change.cfg) says the same.  This one says as well whether the head still moves and the nozzle is
// heated, before a hand goes in, and what moves the head is held.
//   Where the printer doesn't know the place of the head, a hand has to push it: not before the heater is off.  The
// printer heats the nozzle again when it repeats the change
function undone(d, now, safe) {
  const n = d.dock, park = d.kind === 'park', hot = heats(), works = atWork() || !d.number, why = [s.prompt?.why, s.errors.at(-1)?.text].filter(Boolean).map((x) => `<p class="why">${esc(x)}</p>`).join('');
  const out = btn('Cancel print', 'nochange', { cls: 'bad', ico: 'close' }) + btn('Later', 'hush', { arg: now }), foot = (more) => ask(now, heading(`Tool ${n} wasn’t ${park ? 'parked' : 'picked up'}`), more[0], out + more[1], { cls: 'wide' });
  const go = (label) => btn(label, 'tryagain', { arg: d.number, cls: 'primary', hold: true, tag: seen(now, job()), off: works, sub: 'Hold' });
  if (works || (!safe && told())) return foot([`${why}<p class="w">The printhead may move. Keep your hands out of the printer.</p><p>${d.number ? 'This page says what to do when the printer has stopped moving.' : 'The print is pausing. This page says what to do when the printer has stopped moving.'}</p>`, btn(d.motors_off && d.number ? 'Printhead is out' : 'Try again', 'none', { off: true, sub: 'Wait for motion to stop' })]);
  const on = hot > 0 ? `<p class="w err">${icon('warn', 30)}<span>The nozzle heater is on, set to ${Math.round(hot)} °C. Don’t touch the nozzle or the printhead.</span></p>` : '', off = (cls) => btn('Turn off nozzle heater', 'nozoff', { cls, off: s.running > 0 });
  const first = hot > 0 ? 'turn the heater off and let it cool. Then ' : '';
  const unseen = safe ? '' : '<p class="w">The printer isn’t reporting whether the printhead is moving. Make sure it’s standing still before you reach in.</p>', maybe = hot > 0 ? '' : ' The nozzle may still be hot.';
  if (d.motors_off) return foot([`${why}<p>The print is paused. The printer doesn’t know where the printhead is, so the X and Y motors are off.</p>${unseen}${on}${hot === null ? `<p class="w err">${icon('warn', 30)}<span>Couldn’t read whether the nozzle heater is on.</span></p>` : ''}${hot !== 0 ? '<p>Turn the heater off before you move the printhead. The printer heats the nozzle again when it continues.</p>'
    : `<p>If the printhead is in a dock, pull it straight out. Then push it to the middle of the bed.${maybe}</p><p>${park ? `Check that dock ${n} is empty and clean.` : `Check that the nozzle of tool ${n} sits straight in dock ${n}.`}</p><p>Take your hands out, then hold <b>Printhead is out</b>. The printer homes, repeats the tool change and continues the print.</p>`}`, hot !== 0 ? off('primary') : go('Printhead is out')]);
  return foot([`${why}<p>The print is paused. ${park ? `The printhead may still be holding the nozzle.${maybe}` : `Check that the nozzle of tool ${n} sits straight in dock ${n}, all the way down, and that nothing is in its way.`}</p>${unseen}${on}
    <p>${park ? `Check that dock ${n} is empty and clean. If the nozzle is loose or fell off, ${first}put it in dock ${n}.` : `If the nozzle fell off or hangs from the printhead, ${first}put it back in dock ${n}.${maybe}`}</p><p>Take your hands out, then hold <b>Try again</b>. The printer homes X and Y, repeats the tool change and continues the print.</p>`, (hot > 0 ? off('') : '') + go('Try again')]);
}
acts.nochange = () => { set({ hushed: fault() }); acts.cancel(); };
// (the number: the printer does nothing for an earlier question.  It takes a while, and the print goes on after it.  When
// it fails again the printer asks again, with the next number, and that page comes by itself)
// (where a hand pushed the head, the heater has to be off at the press and still when it is sent.  The page is put away in
// between, and what it watches with it, so the printer is asked anew.  No answer, or one that says "on", brings it back)
acts.tryagain = (n) => {
  const now = fault(), of = session(), hand = failedChange()?.motors_off, here = () => failedChange()?.number === +n && session() === of, cold = () => !hand || s.p.extruder?.target === 0;
  if (!here() || !+n || atWork() || (hand && heats() !== 0)) return set({});
  set({ hushed: now });
  return fanFirst(async () => {
    const off = !hand || (await statusNow({ extruder: ['target'] }).catch(() => null))?.extruder?.target === 0;
    if (!here() || atWork()) return toast('The printer status changed. Nothing was sent.');
    if (!off || !cold()) { if (ui.hushed === now) set({ hushed: null }); return toast('Couldn’t confirm that the nozzle heater is off. Nothing was sent.'); }
    s.errors = []; if ((await gcode(`INDX_RETRY_CHANGE CHANGE=${+n}`, () => here() && cold())) === false && ui.hushed === now) set({ hushed: null });
  }, { text: 'The printer saw it stop. Repeating the tool change heats the nozzle and continues the print. If the fan still isn’t turning, filament softens above the nozzle and clogs it.', yes: 'It’s fixed, continue' });
};
// (the motors were on, so nobody can have pushed the head.  The printer has turned them off, and asks once more)
onLine((text) => { if (failedChange() && /^The X and Y motors were on, so the head couldn't be pushed/.test(text)) addError('The X and Y motors were on, so the printhead couldn’t be moved by hand. They’re off now. Move the printhead to the middle of the bed, then confirm it again.', 'Printhead not moved'); });

// Opens over the page
export function trouble() {
  const tc = s.p.indx_toolchanger || {}, now = fault(), due = failedChange(), safe = now && ui.hushed !== now ? still(now) : (win = null);
  if (due && ui.hushed !== now) return undone(due, now, safe);
  if (now === 'unknown' && ui.hushed !== now && !tc.busy) {
    const pick = ui.guess;
    return ask('unknown', heading('Which nozzle is in the printhead?'), `<p>The printer detects a nozzle but can’t identify it. Find the empty dock and tap its number.</p>
     ${docks()}${safe ? '' : moving()}`, btn('Later', 'hush', { arg: 'unknown' }) + (half() && !untold() ? fullBtn(now) : '') + btn(pick == null ? 'Park nozzle' : `Park in dock ${pick}`, 'parkin', { cls: 'primary', hold: true, tag: seen(now, pick, job()), off: pick == null || !safe || s.running > 0, sub: 'Hold to park. The printer checks the dock first.' }), { cls: 'wide' });
  }
  if (now && now !== 'unknown' && ui.hushed !== now) {
    // (in a filament change: the printer goes on with that one, and refuses any other pick)
    const left = changeLeft(), n = left ? `${left.tool}` : /T(\d+)/.exec(now)?.[1];
    if (!safe) return ask(`lost ${now}`, heading(n ? `The nozzle for tool ${n} fell off` : 'The nozzle fell off the printhead'), moving(), btn('Later', 'hush', { arg: tc.notice }) + (runsOn() ? btn('Pause the print', 'pause', { cls: 'primary', ico: 'pause', off: s.running > 0 }) : half() && !untold() ? fullBtn(now) : btn('Pick up tool', 'none', { off: true, sub: 'Wait for motion to stop' })));
    const hot = heats(), again = n ? btn(`Pick up T${n} from its dock`, 'repick', { arg: n, cls: 'primary', hold: true, tag: seen(now, job()), off: left ? atWork() : s.running > 0, sub: 'Hold' }) : pickBtn();
    if (hot !== 0) return ask(`lost ${now}`, heading(n ? `Tool ${n} fell off the head` : 'The nozzle fell off the printhead'), `${s.errors.length ? `<p class="why">${esc(s.errors.at(-1).text)}</p>` : ''}<p class="w err">${icon('warn', 30)}<span>${hot > 0 ? `The nozzle heater is on, set to ${Math.round(hot)} °C.` : 'The printer isn’t reporting whether the nozzle heater is off.'} Don’t touch the nozzle or the printhead.</span></p><p>${hot > 0 ? 'Turn the heater off before returning the nozzle to its dock.' : 'Recovery will continue once the printer reports that the heater is off.'}</p>`, btn('Later', 'hush', { arg: tc.notice }) + (hot > 0 ? btn('Turn off nozzle heater', 'nozoff', { cls: 'primary', off: s.running > 0 }) : btn('Pick up tool', 'none', { off: true, sub: 'Wait for the heater status' })));
    return ask(`lost ${now}`, heading(n ? `Tool ${n} fell off the head` : 'The nozzle fell off the printhead'), `${s.errors.length ? `<p class="why">${esc(s.errors.at(-1).text)}</p>` : ''}<p>${occupied() ? 'The print is paused. ' : ''}The heater is off, but the nozzle may still be hot.</p><p>Let the nozzle cool. Return it by hand to its original dock (${n ?? 'select the dock below'}), then have the printhead pick it up again.${left ? ' The filament change continues after that.' : ''}</p>${n ? '' : docks()}`, btn('Later', 'hush', { arg: tc.notice }) + again, { cls: n ? '' : 'wide' });
  }
  const e = s.errors.at(-1);
  // (a calibration says itself what went wrong.  Not where it waits for the head to be moved out of a dock:
  // a print that may start by itself, or motors that did not go off, matter there)
  // (all that nobody has read yet, the last one first: OK is for all of them)
  const rest = s.errors.slice(0, -1).filter((x, i, l) => x.text !== e.text && l.findIndex((y) => y.text === x.text) === i).reverse();
  if (e && (!s.prompt || asksChange(s.prompt)) && (!busy() || ui.cal?.state === 'aside')) return ask(`error ${s.errors.length} ${e.text}`, heading(esc(e.title || 'Printer rejected the command')), `<p class="why">${esc(e.text)}</p>${rest.length ? `<p>Before that:</p>${rest.map((x) => `<p class="why">${x.title ? `${esc(x.title)}\n` : ''}${esc(x.text)}</p>`).join('')}` : ''}`, btn('OK', 'ok', { cls: 'primary' }), { esc: 'ok' });
  return '';
}
// The printer watches its chamber by itself.  When that gets too hot it turns the heaters off and ends the print, and
// all that is left to see of it is a print that was canceled.  So it is said, once, and stays until somebody has read it
let hot = null;
export function watchChamber() {
  const c = s.p.chamber_protection || {}, was = hot; hot = c.state ?? null;
  if (hot !== 'critical' || was === 'critical') return;
  const did = 'The printer turned off the heaters and canceled any print that was running. Its fans stay at full speed until';
  if (c.temperature == null) addError(`The chamber temperature hasn’t been read for several minutes. ${did} it can be read again.`, 'Chamber temperature lost');
  else addError(`The chamber reached ${Math.round(c.temperature)} °C. ${did} the chamber ${c.recovery_temp > 0 ? `is below ${Math.round(c.recovery_temp)} °C` : 'has cooled'}. Check the chamber before you print again.`, 'Chamber too hot');
}
// So with the small fan of the printhead.  In a print the printer pauses, and asks.  Without one it turns the nozzle off, and
// only its console says why
let stood = null;
export function watchFan() {
  const now = s.p.indx_heatbreak_fan?.stalled ?? null, was = stood; stood = now;
  if (now && was === false && !occupied()) addError('The small fan on the printhead isn’t turning. It keeps the filament above the nozzle cold, and without it the nozzle clogs. Until it turns again, the printer keeps the nozzle heater off while nothing is printing. Check the fan for debris, then check its wiring.', 'Heat break fan stopped');
}
// (it only takes heat away, so nothing else that has changed meanwhile is a reason not to.  But a print that goes on by then
// would go on with a cold nozzle)
acts.nozoff = () => forPrint('M104 S0', () => !runsOn() || 'The print is running again.', { state: 'PAUSE,M25', other: 'Another print started just as the nozzle heater was turned off. Check its nozzle temperature.' });
// (a dock that was tapped is the answer to that question, and to none that comes after it)
const question = () => `${session()} ${fault() || ''} ${ui.sheet?.k === 'pick' ? job() : ''}`;
acts.guess = (n) => set({ guess: +n, guessOf: question() });
export const freshGuess = () => { if (ui.guess != null && ui.guessOf !== question()) ui.guess = null; };
acts.parkin = () => { const n = ui.guess; if (failedChange()) return set({}); if (!occupied() && heldUp()) return; if (fault() && !still(fault())) return set({}); set({ guess: null }); gcode(`INDX_PARK_NOZZLE DOCK=${n}`); };
// (from the question about a lost nozzle, or from the one about a paused print without a tool)
acts.repick = (n) => {
  const lost = fault() && ui.hushed !== fault(), o = ui.sheet;
  if (failedChange()) return set({});   // (the printer picks a tool only with that change)
  if (!occupied() && heldUp()) return;   // (in a print its tools have been fetched all along)
  if (lost ? !still(fault()) || (fault() !== 'unknown' && heats() !== 0) : o?.k !== 'pick' || o.gone || o.other || o.job !== job() || !pickable() || (pausedWith() !== null && +n !== pausedWith())) return set({});
  const left = lost && changeLeft(); if (left?.lost) { const now = fault(); return +n === left.tool ? carryOn(() => fault() === now && still(now) && (now === 'unknown' || heats() === 0)) : set({}); }
  s.errors = []; set({ guess: null, sheet: null }); gcode(`SCREEN_PICK TOOL=${n}`);
};
acts.hush = (k) => set({ hushed: k, guess: null });
acts.ok = () => { s.errors = []; set({}); };
