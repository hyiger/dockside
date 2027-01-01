// Problems: no connection, Klipper stopped, a nozzle that is lost or
// not known, a command that was refused
import { s, gcode, chamberLost, PLUG, fanLine, clearErrors, pageGone, lastMessage, oneError, forPrint, quietly, rpc, job, session, statusNow, live, addError, renew, toldIn, thisJob, thisPause, samePause, printDo, onLine, looksFor, standsOn, steady, inDoubt, askFirst } from '../store.js';
import { changeStep, motors } from '../rules.js';
import { retry, fanFirst, FAN_ASK, PICK_FAN, PICK_SAYS } from './home.js';
import { carryOn } from './flow.js';
import { dueSays, dueBtn } from './plate.js';
import { busy, stillIn } from './calibrate.js';
import { haveReadings } from './readings.js';
import { ui, set, acts, icon, btn, heatBtn, esc, tools, held, occupied, hostJob, fault, failedChange, asksChange, radio, radios, seen, toast, heldUp, pausedWith, changeLeft, atWork, runsCommand, xy, messageOf, whyLast, MOTORS, FRESH, macro, faultText } from '../ui.js';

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
// No connection can come of this address, so nothing is said of one that is being made or was lost
//   (an address can come from anybody, and be of any length)
const barred = ({ why, host }) => (why === 'https' ? page('calm', 'warn', 'This copy of Dockside can’t reach the printer', `<p class="why">${esc(host.slice(0, 120))}</p><p>This page was opened with https. The browser doesn’t let such a page connect to a printer in your network.</p><p>Open the printer’s own copy instead, usually at <b>http://${esc(host.replace(/:\d*$/, '').slice(0, 60))}/dockside/</b>, or start Dockside on your computer.</p>`)
  : page('calm', 'warn', 'The printer’s address is wrong', `<p class="why">${esc(host.slice(0, 120))}</p><p>Dockside was opened with this address, and it can’t connect to it. Correct what follows <b>printer=</b> in the browser’s address bar. It has to be a name or an IP address with a port, such as 192.168.1.20:7125.</p>`));
export function fatal() {
  if (s.link !== 'up' || s.klippy === 'ready') from = 0;
  if (ui.off === 'off') return page('calm', 'check', 'Raspberry Pi shutting down', `<p>Wait for the green light on the Raspberry Pi to go out before turning off the power.</p>${s.simulated ? '<p class="dimt">Reload the page to restart the simulator.</p>' : ''}`);
  if (ui.off === 'reboot') return page('calm', 'clock', 'Restarting the Raspberry Pi', '<p>This takes about a minute.</p>');
  const doubt = inDoubt();   // (it is said here too, and stays for when the connection is back)
  if (s.link !== 'up' && s.barred) return barred(s.barred);
  if (s.link !== 'up') return page('calm', 'clock', s.link === 'connecting' ? 'Connecting to the printer' : 'Printer connection lost', s.link === 'connecting' ? '' : `${doubt ? `<p class="why">${esc(doubt.title)}\n${esc(doubt.text)}</p>` : ''}<p>Dockside will reconnect automatically. A print can continue while this screen is offline.</p>`, s.link !== 'connecting' && haveReadings() ? btn('Last readings', 'readings', { ico: 'eye' }) : '');
  if (s.klippy === 'ready') return s.synced ? '' : page('calm', 'clock', 'Checking printer status', `${s.syncError ? `<p class="why">${esc(s.syncError)}</p>` : ''}<p>Printer controls are unavailable until the status updates. You can still use STOP if it’s enabled.${s.syncError ? ' Dockside will keep trying.' : ''}</p>`, haveReadings() ? btn('Last readings', 'readings', { ico: 'eye' }) : '');
  if (s.klippy === 'startup' || s.klippy === 'disconnected') {
    from ||= performance.now(); if (performance.now() - from < SLOW) return page('calm', 'clock', 'The printer is starting', '<p>This takes a few seconds.</p>');
    return page('calm', 'warn', 'Klipper hasn’t started', '<p>Klipper is the software that controls the printer. It should be ready within a minute. Restart it, or restart the Raspberry Pi.</p><p>If neither helps, its log file in Mainsail says why.</p>', btn('Restart Pi', 'revive', { arg: 'pi', hold: true, tag: `${s.klippy} ${from}`, sub: 'Hold' }) + btn('Restart Klipper', 'revive', { arg: 'klipper', cls: 'primary', hold: true, tag: `${s.klippy} ${from}`, sub: 'Hold' }));
  }
  from = 0;
  // (a start that failed has no print that it ended and nothing in its way: its reason says what to put right.  All of them send
  // a hand to the printer, and what was hot a moment ago still is: that comes first, and no reading is needed for it)
  const lines = s.klippyMessage.split('\n').filter(Boolean), webhook = /webhooks request/.test(lines[0] || ''), why = `<p class="why">${webhook ? 'Emergency stop activated. Heaters and motors are off.' : esc(lines[0] || 'No reason reported')}</p>`;
  const foot = btn('Last readings', 'readings', { ico: 'eye' }) + btn('Restart firmware', 'restart', { cls: 'primary', hold: true, tag: seen(s.klippy, s.klippyMessage), sub: 'Hold' });
  if (s.klippy === 'error') return page('red', 'warn', 'Klipper couldn’t start', `${why}<p>Klipper is the software that controls the printer. Nothing can heat or move until it starts.</p><p class="w">If the printer was in use, the nozzle and the bed may still be hot.</p><p>Fix what the message says, then restart the firmware. If that doesn’t help, turn the printer off and on again.</p>`, foot);
  return page('red', 'stop', webhook ? 'Emergency stop' : 'Printer shut down', `${why}<p class="w">The nozzle and the bed may still be hot.</p><p>${webhook ? '' : 'Heaters and motors are off. '}Any active print has ended and can’t be resumed. Check the printer and clear any obstructions before restarting.</p>`, foot);
}
// (only while it is stopped: the button can be held over the moment in which it is ready again)
acts.restart = () => (s.link === 'up' && s.klippy !== 'ready' ? rpc('printer.firmware_restart') : set({}));

// A dialog that asks for an answer.  "key" says which one it is: a new one
// takes the focus of the keyboard.  (Not aria-modal: STOP is outside of it.)
export const ask = (key, title, body, foot, { cls = '', esc: away = '' } = {}) => `<div class="veil"><section class="dlg ${cls}" role="dialog" aria-labelledby="dlg-title" data-dlg="${esc(key)}" data-esc="${away}"><h2 tabindex="-1">${title}</h2><div class="body">${body}</div><div class="acts">${foot}</div></section></div>`;
const heading = (text) => `${icon('warn', 44)}<span id="dlg-title">${text}</span>${look()}`;
const docks = () => `<div class="docks n${tools().length}" ${radios('Select the tool’s dock')}>${tools().map((t) => `<button class="${ui.guess === t.n ? 'on' : ''}" ${radio(ui.guess === t.n)} data-act="guess" data-arg="${t.n}" aria-label="Dock ${t.n}"><i style="background:${esc(t.color || '#3a5a66')}"></i><b>${t.n}</b></button>`).join('')}</div>`;
// A print that waits without a tool in the head: which one goes on
const pickBtn = (n = ui.guess) => heatBtn(n == null ? 'Pick up tool' : `Pick up T${n}`, 'repick', { arg: n ?? '', cls: 'primary', hold: true, tag: seen(fault(), job()), off: n == null || s.running > 0, sub: 'Hold' }, 'SCREEN_PICK');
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
//   A command that still runs can move the head next, also one that waits for a temperature now.  And where a hand has to
// push the head, that is only while the motors of X and Y are off, and as long as the printer asks about that same change
// (saw: what the last answer said of all that).  A step that the printer has noted says how it was then, and not how it is.
// What an answer leaves out is not known (null), and so no reason to put a hand in
let win = null, eye = 0, asks = 0, dull = 0;   // win: { about, of, at, pos, sure, said, hot, last, heard, saw }, the second that is being watched
const LOOK = { motion_report: ['live_velocity', 'live_position'], extruder: ['target'], stepper_enable: ['steppers'], idle_timeout: ['state'], indx_toolchanger: ['busy', 'change_due'] };
const sawOf = (p) => ({ busy: p.indx_toolchanger?.busy ?? null, working: runsCommand(p), number: p.indx_toolchanger?.change_due?.number ?? null, motors: motors(p.stepper_enable?.steppers) });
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
    win = { about: now, of, at: 0, pos: null, sure: false, said: same && win.said, hot: same ? win.hot : null, last: same ? win.last : 0, heard: same ? win.heard : 0, saw: same ? win.saw : null };
  if (!eye) eye = setTimeout(lookAgain, 0);
  return win.sure && steady() - win.last < FRESH && win.saw?.working === false && p.idle_timeout?.state !== 'Printing';
}
// (by itself, and not by the drawings of the page: they come often or not at all.  And the next question doesn't wait for the
// answer: with a slow connection there would be a gap after each, and the page would send a hand in and take it back every
// second, with a button that nobody can hold.  Only the first answer is waited for)
function lookAgain() {
  const w = win; if (!w || fault() !== w.about || ui.hushed === w.about || w.of !== session() || !live()) { if (w && w.of !== session()) win = null; eye = 0; return; }
  eye = setTimeout(lookAgain, w.sure ? 500 : 300); if (asks < (w.heard ? 3 : 1)) hear(w);
}
async function hear(w) {
  const asked = steady(), began = performance.now(); asks++; const got = await statusNow(LOOK).catch(() => null); asks--;
  const p = steady() - asked < FRESH ? got : null, m = p?.motion_report, at = place(m), t = p?.extruder?.target;
  // (a later question can be answered first: what comes after that is older, and says nothing any more)
  if (win === w && w.of === session() && asked >= w.heard) {
    const was = `${w.sure} ${w.said} ${w.hot} ${steady() - w.last < FRESH} ${JSON.stringify(w.saw)}`; w.heard = asked; if (at) { w.last = asked; clearTimeout(dull); dull = setTimeout(() => set({}), FRESH - (steady() - asked) + 20); } w.said = !!at; w.hot = Number.isFinite(t) ? t : null; w.saw = p ? sawOf(p) : null;
    if (!at || goes(m, w.pos)) { w.pos = null; w.sure = false; }
    else if (!w.pos) { w.pos = at; w.at = performance.now(); }
    else if (began - w.at >= 1000) w.sure = true;
    if (was !== `${w.sure} ${w.said} ${w.hot} ${steady() - w.last < FRESH} ${JSON.stringify(w.saw)}`) set({});
  }
}
// The heater of the nozzle: its target, 0 only when the status and the last answer both say so, null when either says nothing
const heats = () => { const t = s.p.extruder?.target, a = win?.hot; return t > 0 ? t : a > 0 ? a : t === 0 && a === 0 ? 0 : null; };
// Nothing moves any more, and only a command is still under way, such as one that waits for a temperature: that is said, as
// nobody would see what "once motion stops" waits for
const calm = () => !!win?.sure && steady() - win.last < FRESH && !runsOn() && !half() && (!!win.saw?.working || s.p.idle_timeout?.state === 'Printing');
// (alone: the printer pauses by itself for a nozzle that is gone, and not for one that it can't tell)
const moving = (alone = true) => { const runs = runsOn(), e = lastMessage(); return `<p class="w hands">${runs ? 'The print is still running. ' : ''}The printhead may move. Keep your hands out of the printer.</p>${whyLast(e)}<p>${runs ? (e || !alone ? 'Pause the print here or use STOP on the left.' : 'The printer should pause automatically. If it doesn’t, pause the print here or use STOP on the left.') : untold() ? 'The file stopped, but the printer isn’t reporting whether the print is fully paused, so recovery can’t continue from here. Pause or cancel the print at the printer or in Mainsail.' : half() ? 'The file stopped, but the printer hasn’t confirmed a full pause. Recovery needs one. Hold Pause fully. The printhead may move to its parking place.' : calm() ? 'Recovery will continue when the printer has finished its current command.' : told() ? 'Recovery will continue once motion stops.' : 'The printer isn’t reporting whether the printhead is moving, so recovery can’t continue from here.'}</p>`; };

const pauseIt = () => btn('Pause the print', 'pause', { cls: 'primary', ico: 'pause', off: s.running > 0 });
const fullBtn = (now) => btn('Pause fully', 'fullpause', { cls: 'primary', ico: 'pause', hold: true, tag: seen(now, job()), off: s.running > 0, sub: 'Hold' });
// (for the print that it was asked for, and only while that is still paused by its file alone.  Whether it
// is a full pause then is what the printer says, as with every other one)
acts.fullpause = async () => {
  const of = thisJob(), was = `${fault()} ${job()} ${session()}`, same = () => was === `${fault()} ${job()} ${session()}`;
  clearErrors(); const p = await askFirst(statusNow({ print_stats: ['state'], pause_resume: ['is_paused'] })).catch(() => null);
  if (!same() || !half() || (p?.print_stats?.state && p.print_stats.state !== 'paused') || p?.pause_resume?.is_paused === true) { set({}); return toast('The print status changed. Nothing was sent.'); }
  if (!p?.print_stats?.state || typeof p.pause_resume?.is_paused !== 'boolean') return addError('Couldn’t check how the print is paused. Try again.');
  return printDo('pause', of);
};

// STOP was pressed twice, and the printer did not say that it stopped
export const unstopped = () => { const { state, why } = ui.halt, no = state === 'failed'; return ask(`halt ${state}`, `${icon('warn', 44)}<span id="dlg-title">${no ? 'Couldn’t send STOP' : 'Emergency stop unconfirmed'}</span>`, `${why ? `<p class="why">${esc(why)}</p>` : ''}<p>${no ? 'The printer may still be running.' : 'STOP sent. The printer hasn’t confirmed that it stopped.'} The printer may still move or heat up.</p><p>If the printer needs to stop immediately, turn it off at the power switch.</p>`, btn('Close', 'unhalt') + btn('Retry STOP', 'rehalt', { cls: 'bad', off: s.link !== 'up' })); };

// A tool change of the print that failed: somebody looks at the dock, and the printer repeats it.  Its own question
// (coreone/macros/tool_change.cfg) says the same.  This one says as well whether the head still moves and the nozzle is
// heated, before a hand goes in, and what moves the head is held.
//   Where the printer doesn't know the place of the head, a hand has to push it: not before the heater is off, and only
// while the motors of X and Y are.  The step that the printer has noted (motors_off) says that they were off when it asked,
// and they can be on again since.  So every word that sends a hand in goes by what the status and the last answer say now,
// both of them, and is gone as soon as one of them says something else, or nothing.  So do the messages that were kept:
// some end with what a hand has to do.  The printer heats the nozzle again when it repeats the change
const changeWhy = (d, safe) => {
  const w = win?.saw, all = { live: live(), fresh: !!win && steady() - win.last < FRESH, moves: safe ? false : told() ? true : null, heater: heats(), push: !!d.motors_off };
  return changeStep({ ...all, same: !!d.number, busy: !!s.p.indx_toolchanger?.busy, working: atWork(), motors: xy() }) || changeStep({ ...all, same: w?.number === d.number, busy: w?.busy, working: w?.working, motors: w?.motors });
};
// The printer has found the motors on, and has turned them off: nobody can have pushed the head.  It is said beside what
// is to be done then, and only there (n: the question that it is said in; it asks with the next number, or with the same)
let stayed = null;   // { of, was, n }
const PUSHED = /^(!! )?The X and Y motors were on, so the head couldn't be pushed/;
const stayedNow = (d) => { if (stayed && stayed.n === null && d.number && d.number !== stayed.was) stayed.n = d.number; return !!stayed && stayed.of === session() && stayed.n === d.number; };
function undone(d, now, safe) {
  const n = d.dock, park = d.kind === 'park', push = !!d.motors_off, hot = heats(), why = changeWhy(d, safe), label = push ? 'Printhead is out' : 'Try again';
  const out = btn('Cancel print', 'nochange', { cls: 'bad', ico: 'close' }) + btn('Later', 'hush', { arg: now }), foot = (body, more) => ask(now, heading(`Tool ${n} wasn’t ${park ? 'parked' : 'picked up'}`), body, out + more, { cls: 'wide' });
  const wait = (sub) => btn(label, 'none', { off: true, sub }), go = () => heatBtn(label, 'tryagain', { arg: d.number, cls: 'primary', hold: true, tag: seen(now, job()), sub: 'Hold' }), off = (cls) => btn('Turn off nozzle heater', 'nozoff', { cls, off: s.running > 0 });
  const bad = (text) => `<p class="w err">${icon('warn', 30)}<span>${text}</span></p>`;
  // (why something that was tried here did not happen: on each of its pages, or it would be gone with the next look)
  const said = `${s.prompt?.why ? `<p class="why">${esc(messageOf(s.prompt.why))}</p>` : ''}${whyLast()}`;
  if (['contact', 'quiet', 'other', 'moving'].includes(why)) return foot(`<p class="w hands">The printhead may move. Keep your hands out of the printer.</p>${said}<p>${!d.number ? 'The print is pausing. This page says what to do when the printer has stopped moving.' : why === 'quiet' && !told() ? 'The printer isn’t reporting whether the printhead is moving. This page says what to do when it does.' : 'This page says what to do when the printer has stopped moving.'}</p>`, wait('Wait for motion to stop'));
  const on = hot > 0 ? bad(`The nozzle heater is on, set to ${Math.round(hot)} °C. Don’t touch the nozzle or the printhead.`) : hot === null ? bad('Couldn’t read whether the nozzle heater is on. Don’t touch the nozzle or the printhead.') : '', maybe = hot === 0 ? ' The nozzle may still be hot.' : '';
  if (push) {
    const lost = '<p>The print is paused. The printer doesn’t know where the printhead is.</p>';
    if (['hot', 'heat'].includes(why)) return foot(`${said}${lost}${on}<p>Turn the heater off before you move the printhead. The printer heats the nozzle again when it continues.</p>`, off('primary'));
    // (what turns them off is no word about the head, and moves nothing: see changefree)
    if (why === 'on') return foot(`${said}${lost}${bad('The X and Y motors are on. Don’t push the printhead.')}<p>${freeing() ? 'Turn them off first. That doesn’t move or heat anything. This page then says what to do by hand.' : 'They can’t be turned off from here while the print is paused. If they stay on, cancel the print.'}</p>`, freeing() ? btn('Turn motors off', 'changefree', { arg: d.number, cls: 'primary', off: undoing || s.running > 0 }) : wait('Motors are on'));
    if (why === 'motors') return foot(`${said}${lost}${bad('Couldn’t read whether the X and Y motors are off. Don’t push the printhead.')}<p>Dockside keeps asking the printer. You can also cancel the print.</p>`, wait('Waiting for the motor status'));
    return foot(`${said}${stayedNow(d) ? '<p>The X and Y motors were on, so the printhead couldn’t be moved by hand. They’re off now.</p>' : ''}<p>The print is paused. The printer doesn’t know where the printhead is, so the X and Y motors are off.</p>
      <p>If the printhead is in a dock, pull it straight out. Then push it to the middle of the bed.${maybe}</p><p>${park ? `Check that dock ${n} is empty and clean.` : `Check that the nozzle of tool ${n} sits straight in dock ${n}.`}</p><p>Take your hands out, then hold <b>Printhead is out</b>. The printer homes, repeats the tool change and continues the print.</p>`, go());
  }
  const loose = hot === 0 ? '' : 'don’t touch it before the heater is off.';
  return foot(`${said}<p>The print is paused. ${park ? `The printhead may still be holding the nozzle.${maybe}` : `Check that the nozzle of tool ${n} sits straight in dock ${n}, all the way down, and that nothing is in its way.`}</p>${on}
    <p>${park ? `Check that dock ${n} is empty and clean. If the nozzle is loose or fell off, ${loose || `put it in dock ${n}.`}` : `If the nozzle fell off or hangs from the printhead, ${loose || `put it back in dock ${n}.${maybe}`}`}</p><p>Take your hands out, then hold <b>Try again</b>. The printer homes X and Y, repeats the tool change and continues the print.</p>`, (hot === 0 ? '' : off('')) + go());
}
acts.nochange = () => { clearErrors(); set({ hushed: fault() }); acts.cancel(); };
// The same looked at once more, right before a command goes out, also one that had to wait: the page is put away by then,
// and what it watches with it.  Only from the answer: put into the status, a movement or a command that is over by then
// could stay there for good
async function changeLook(n, push) {
  const from = steady(), p = await askFirst(statusNow({ ...LOOK, ...FAN_ASK() })).catch(() => null), v = p?.motion_report?.live_velocity;
  return { p, why: changeStep({ live: live(), fresh: !!p && steady() - from < FRESH, ...sawOf(p || {}), same: p?.indx_toolchanger?.change_due?.number === n, moves: Number.isFinite(v) ? Math.abs(v) > .01 : null, heater: p?.extruder?.target ?? null, push }) };
}
// (the number: the printer does nothing for an earlier question.  It takes a while, and the print goes on after it.  When
// it fails again the printer asks again, with the next number, and that page comes by itself)
//   For the printer this command with the motors off is the word that a hand has pushed the head out, and it homes.  So it
// goes out only from the page that asks for that hand, with everything as that page needs it, at the press and still when
// it is sent.  Motors that come on after that it finds itself, and asks once more
acts.tryagain = (n) => {
  const now = fault(), of = session(), d = failedChange(), push = !!d?.motors_off, here = () => failedChange()?.number === +n && !!failedChange().motors_off === push && session() === of, may = (why) => !why || (!push && ['hot', 'heat'].includes(why));
  if (!here() || !+n || !may(changeWhy(d, still(now)))) return set({});
  clearErrors(); set({ hushed: now });
  const back = (text) => { if (ui.hushed === now) set({ hushed: null }); if (text) toast(text); };
  return fanFirst(async (fine) => {
    const { p, why } = await changeLook(+n, push);
    if (!here()) return toast('The printer status changed. Nothing was sent.');
    if (!may(why)) return back(['hot', 'heat'].includes(why) ? 'Couldn’t confirm that the nozzle heater is off. Nothing was sent.' : ['on', 'motors'].includes(why) ? 'Couldn’t confirm that the X and Y motors are off. Nothing was sent.' : 'The printer status changed. Nothing was sent.');
    if (!fine(p)) return fine.ask();
    stayed = null; retry.n = +n;
    const sent = await gcode(`${fanLine(fine.said())}INDX_RETRY_CHANGE CHANGE=${+n}`, async () => { const x = await changeLook(+n, push); return here() && may(x.why) && (fine(x.p) || fine.no); }).finally(() => { retry.n = null; });
    if (sent === false && here()) { back(); if (live() && !fine()) fine.ask(); }
  }, { text: 'The printer saw it stop. Repeating the tool change heats the nozzle and continues the print. If the fan still isn’t turning, filament softens above the nozzle and clogs it.', yes: 'It’s fixed, continue' });
};
// Turns the motors of X and Y off in that pause, and says nothing about the head.  M84 and SET_STEPPER_ENABLE are refused
// in a paused print.  And the command that repeats the change must not be used for it: should the motors go off by
// themselves just before its turn, it homes, with a hand inside, heats the nozzle and goes on with the print.  One that
// lists 'change_ask' takes ASK=1 with it: motors off, and the question once more, with the next number.  It does nothing
// else, wherever the head is.  (One that doesn't list it would ignore that word, and repeat the change)
//   Without that it is INDX_DOCK_ASIDE, which never moves or heats anything either, and needs a dock that the printer has
// noted.  With the motors on it turns them off and refuses, which is what is wanted.  With motors that have gone off
// meanwhile it takes it as the word that the head is out, which nobody has said: so that is noted here, and asked for when
// the print is over
//   (once at a time: a second tap while the printer is still being asked would send it twice, and the printer would take the
// second INDX_DOCK_ASIDE, which finds the motors off, as the word that the head is out)
const freeing = () => looksFor('change_ask') || toldIn() !== null;
let undoing = false;
acts.changefree = async (n) => {
  const d = failedChange(), of = session(), dock = toldIn(), asks = looksFor('change_ask'), here = () => failedChange()?.number === +n && session() === of && (asks || toldIn() === dock), on = async () => here() && (await changeLook(+n, true)).why === 'on' && here();
  if (undoing || !d?.motors_off || !+n || !here() || !freeing() || atWork()) return set({});
  undoing = true; clearErrors(); set({});
  try {
    // (what the status says of them can be older than the answer: the page would go on offering this for nothing)
    if (!(await on())) { await renew(['stepper_enable', 'extruder'], true); return toast('The printer status changed. Nothing was sent.'); }
    const no = await quietly(asks ? `INDX_RETRY_CHANGE CHANGE=${+n} ASK=1` : `INDX_DOCK_ASIDE DOCK=${dock}`, on);
    if (asks && no === null) { stayed = { of, was: +n, n: null }; return void (await renew(['indx_toolchanger'], true)); }
    if (no === null) { await renew(['indx_toolchanger'], true); if (toldIn() === null) stillIn(dock); return; }
    if (asks || !PUSHED.test(no)) return live() ? addError(no, MOTORS) : undefined;
    stayed = { of, was: null, n: +n };
  } finally { undoing = false; set({}); }
};
// (the printer says that on every screen, and what turned them off can have come from another one: INDX_DOCK_ASIDE, which
// refuses with it and asks nothing anew, or the change itself, which asks with the next number.  That refusal is no fault,
// and it ends with where to push the head, for that moment.  So no screen keeps it: the page of the change says it)
onLine((text) => {
  const d = failedChange(); if (!d || !PUSHED.test(text)) return; const aside = /pushed out of dock \d/.test(text);
  if (aside) s.errors = s.errors.filter((e) => !PUSHED.test(e.text)); stayed = { of: session(), was: aside ? null : d.number, n: aside ? d.number : null };
});

// A print that is scheduled is canceled as soon as a nozzle is lost, or one is there that nobody knows: see plate.js.  The
// printer can refuse that, and a screen that only looks can't do it.  As long as it can start no hand goes in, and nobody is
// sent to the docks, whatever was said last.  (a page of its own: it begins at its top, however far the one before was read)
const mayStart = (now, title) => { const d = macro('PRINT_AFTER'); return d.file && !occupied() && ask(`due ${now}`, heading(title), dueSays(d, now === 'unknown' ? 'recover the nozzle' : 'return the nozzle to its dock', whyLast()), btn('Later', 'hush', { arg: now }) + dueBtn(d, { ico: 'close' })); };

// Opens over the page
export function trouble() {
  // (what may still move comes first: behind this there can be a page that asks for a hand, as at a dock, and that one is there
  // again as soon as the connection is)
  if (inDoubt()) return messages();
  const tc = s.p.indx_toolchanger || {}, now = fault(), due = failedChange(), safe = now && ui.hushed !== now ? still(now) : (win = null);
  if (due && ui.hushed !== now) return undone(due, now, safe);
  if (now === 'unknown' && ui.hushed !== now && !tc.busy) {
    const timer = mayStart(now, faultText()); if (timer) return timer;
    const pick = ui.guess;
    return ask('unknown', heading('Which nozzle is in the printhead?'), `<p>The printer detects a nozzle but can’t identify it. Find the empty dock and tap its number.</p>
     ${docks()}${safe ? whyLast() : moving(false)}`, btn('Later', 'hush', { arg: 'unknown' }) + (runsOn() ? pauseIt() : half() && !untold() ? fullBtn(now) : '') + btn(pick == null ? 'Park nozzle' : `Park in dock ${pick}`, 'parkin', { cls: 'primary', hold: true, tag: seen(now, pick, job()), off: pick == null || !safe || s.running > 0, sub: 'Hold to park. The printer checks the dock first.' }), { cls: 'wide' });
  }
  if (now && now !== 'unknown' && ui.hushed !== now) {
    // (in a filament change: the printer goes on with that one, and refuses any other pick)
    const left = changeLeft(), n = left ? `${left.tool}` : /T(\d+)/.exec(now)?.[1];
    if (!safe) return ask(`lost ${now}`, heading(n ? `The nozzle for tool ${n} fell off` : 'The nozzle fell off the printhead'), moving(), btn('Later', 'hush', { arg: tc.notice }) + (runsOn() ? pauseIt() : half() && !untold() ? fullBtn(now) : btn('Pick up tool', 'none', { off: true, sub: calm() ? 'The printer is busy' : 'Wait for motion to stop' })));
    const timer = mayStart(now, n ? `Tool ${n} fell off the head` : 'The nozzle fell off the printhead'); if (timer) return timer;
    const hot = heats(), again = n ? heatBtn(`Pick up T${n} from its dock`, 'repick', { arg: n, cls: 'primary', hold: true, tag: seen(now, job()), off: left ? atWork() : s.running > 0, sub: 'Hold' }, 'SCREEN_PICK') : pickBtn();
    if (hot !== 0) return ask(`lost ${now}`, heading(n ? `Tool ${n} fell off the head` : 'The nozzle fell off the printhead'), `${whyLast()}<p class="w err">${icon('warn', 30)}<span>${hot > 0 ? `The nozzle heater is on, set to ${Math.round(hot)} °C.` : 'The printer isn’t reporting whether the nozzle heater is off.'} Don’t touch the nozzle or the printhead.</span></p><p>${hot > 0 ? 'Turn the heater off before returning the nozzle to its dock.' : 'Recovery will continue once the printer reports that the heater is off.'}</p>`, btn('Later', 'hush', { arg: tc.notice }) + (hot > 0 ? btn('Turn off nozzle heater', 'nozoff', { cls: 'primary', off: s.running > 0 }) : btn('Pick up tool', 'none', { off: true, sub: 'Wait for the heater status' })));
    return ask(`lost ${now}`, heading(n ? `Tool ${n} fell off the head` : 'The nozzle fell off the printhead'), `${whyLast()}<p>${occupied() ? 'The print is paused. ' : ''}The heater is off, but the nozzle may still be hot.</p><p>Let the nozzle cool. Return it by hand to its original dock (${n ?? 'select the dock below'}), then have the printhead pick it up again.${left ? ' The filament change continues after that.' : ''}</p>${n ? '' : docks()}`, btn('Later', 'hush', { arg: tc.notice }) + again, { cls: n ? '' : 'wide' });
  }
  // (what was read on one of the pages above, or on that of a filament change, went with it: it was put away with Later, or
  // it is settled)
  const free = (!s.prompt || asksChange(s.prompt)) && (!busy() || ui.cal?.state === 'aside'); if (free) pageGone();
  // (a calibration says itself what went wrong.  Not where it waits for the head to be moved out of a dock:
  // a print that may start by itself, or motors that did not go off, matter there)
  return free ? messages() : '';
}
// All that nobody has read yet, the last one first: OK is for all of them
function messages() {
  const e = s.errors.at(-1); if (!e) return '';
  const rest = s.errors.slice(0, -1).filter((x, i, l) => !oneError(x.text, e.text) && l.findIndex((y) => oneError(y.text, x.text)) === i).reverse();
  return ask(`error ${s.errors.length} ${e.text}`, heading(esc(e.title || 'Printer rejected the command')), `<p class="why">${esc(messageOf(e.text))}</p>${rest.length ? `<p>Before that:</p>${rest.map((x) => `<p class="why">${x.title ? `${esc(x.title)}\n` : ''}${esc(messageOf(x.text))}</p>`).join('')}` : ''}`, btn('OK', 'ok', { cls: 'primary' }), { esc: 'ok' });
}
// The printer watches its chamber by itself.  When that gets too hot it turns the heaters off and ends the print, and
// all that is left to see of it is a print that was canceled.  So it is said, once, and stays until somebody has read it
let hot = null;
export function watchChamber() {
  const c = s.p.chamber_protection || {}, was = hot; hot = c.state ?? null;
  if (hot !== 'critical' || was === 'critical') return;
  const did = 'The printer turned off the heaters and canceled any print that was running. Its fans stay at full speed until';
  if (c.temperature == null) addError(`The chamber temperature hasn’t been read for several minutes. ${did} it can be read again.${chamberLost() === 'plug' ? ` ${PLUG}` : ''}`, 'Chamber temperature lost');
  else addError(`The chamber reached ${Math.round(c.temperature)} °C. ${did} the chamber ${c.recovery_temp > 0 ? `is below ${Math.round(c.recovery_temp)} °C` : 'has cooled'}. Check the chamber before you print again.`, 'Chamber too hot');
}
// So with the small fan of the printhead.  In a print the printer pauses, and asks.  Without one it turns the nozzle off, and
// only its console says why.  (such a message can be read hours later, right before a scheduled print or while one runs: so it
// asks for no hand itself.  The page of that fan does, and only while there is time for it: see startsSoon)
let stood = null;
export function watchFan() {
  const now = s.p.indx_heatbreak_fan?.stalled ?? null, was = stood; stood = now;
  if (now && was === false && !occupied()) addError('The small fan on the printhead isn’t turning. It keeps the filament above the nozzle cold, and without it the nozzle clogs. Until it turns again, the printer keeps the nozzle heater off while nothing is printing. The nozzle may still be hot. Tap OK, then “The heat break fan stopped turning” on the Home page to see what to do.', 'Heat break fan stopped');
}
// (it only takes heat away, so nothing else that has changed meanwhile is a reason not to.  But a print that goes on by then
// would go on with a cold nozzle)
acts.nozoff = async () => { clearErrors(); const o = ui.sheet, ok = await forPrint('M104 S0', () => !runsOn() || 'The print is running again.', { state: 'PAUSE,M25', other: 'Another print started just as the nozzle heater was turned off. Check its nozzle temperature.' }); if (ok && o?.k === 'head') { o.cold = true; set({}); } return ok; };
// (a dock that was tapped is the answer to that question, and to none that comes after it)
const question = () => { const { print, pause } = standsOn(); return `${session()} ${fault() || ''} ${occupied() ? print + pause : ''}`; };
acts.guess = (n) => set({ guess: +n, guessOf: question() });
export const freshGuess = () => { if (ui.guess != null && ui.guessOf !== question()) ui.guess = null; };
// (in the pause of a print it is for that pause only: the next print, or this one after it went on, can have another nozzle in
// its head by then, and that one would go into the dock that was tapped here)
acts.parkin = () => {
  const n = ui.guess, now = fault(), of = job(), more = thisPause(), its = samePause(), script = `INDX_PARK_NOZZLE DOCK=${n}`; if (failedChange()) return set({}); if (!occupied() && heldUp()) return; if (now && !still(now)) return set({});
  clearErrors(); set({ guess: null }); if (!occupied()) return gcode(script);
  return forPrint(script, (p) => job() === of && its(p) && !failedChange() && fault() === now && (!now || still(now)), { state: 'PAUSE,M25', more, title: 'Check the tool', other: `Another print started just as the printer was told to park the nozzle in dock ${n}. Check that the right tool is in the printhead.` });
};
// (from the question about a lost nozzle, or from the one about a paused print without a tool)
acts.repick = (n) => {
  const lost = fault() && ui.hushed !== fault(), o = ui.sheet;
  if (failedChange()) return set({});   // (the printer picks a tool only with that change)
  if (!occupied() && heldUp()) return;   // (in a print its tools have been fetched all along)
  if (lost ? !still(fault()) || (fault() !== 'unknown' && heats() !== 0) : o?.k !== 'pick' || o.gone || o.other || o.job !== job() || !pickable() || (pausedWith() !== null && +n !== pausedWith())) return set({});
  const left = lost && changeLeft(); if (left?.lost) { const now = fault(); return +n === left.tool ? carryOn(() => fault() === now && still(now) && (now === 'unknown' || heats() === 0)) : set({}); }
  // (in the pause of a print the printer heats the nozzle again as soon as it has picked that tool up.  Without a print the
  // printer keeps it off by itself while that fan stands still)
  const now = lost ? fault() : null, of = job(), more = thisPause(), same = () => job() === of && !failedChange() && (now ? fault() === now && still(now) && (now === 'unknown' || heats() === 0) : pickable() && (pausedWith() === null || +n === pausedWith()));
  // (and it is for that pause only: the next print can have lost another one by then)
  const pick = async (fine) => {
    if (!same()) return toast('The printer status changed. Nothing was sent.');
    clearErrors(); set({ guess: null, sheet: null }); if (!fine) return gcode(`SCREEN_PICK TOOL=${n}`);
    if (!(await forPrint(`SCREEN_PICK TOOL=${n}`, () => (fine() ? held() < 0 && same() : fine.no), { state: 'PAUSE,M25', more, turns: !fine.said(), ...PICK_SAYS(n) })) && live() && same() && !fine()) fine.ask();
  };
  return occupied() ? fanFirst(pick, PICK_FAN) : pick();
};
acts.hush = (k) => set({ hushed: k, guess: null });
acts.ok = () => { s.errors = []; set({}); };
