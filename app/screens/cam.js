// The camera of the printer, for whoever is not standing beside it.
//
// Moonraker lists the cameras (server.webcams.list).  This page shows one of
// them, and only while it is looked at: a picture that is fetched anew every
// two seconds, which is little work for a Raspberry Pi, or the moving
// picture when somebody asks for it.  When the page is left, or the browser
// shows something else, there is no picture element any more, and with it
// no connection to the camera.
//
// A picture of the camera is never taken for the model's picture or the
// other way round: the page says how old what it shows is, and says so when
// the camera does not answer.
import { s } from '../store.js';
import { ui, set, acts, btn, esc, icon, printing, timeLeft, leftText } from '../ui.js';

const EVERY = 2000, OLD = 8000, LATE = 10000;
// One for the page: which camera, the address that is shown, when the last
// picture came, what went wrong
const c = { n: 0, src: '', at: 0, since: 0, asked: 0, err: '', live: false, timer: null, due: null };   // (asked: when the picture that is on its way was asked for)
export const cams = () => s.cams || [];
const now = () => cams()[Math.min(c.n, cams().length - 1)] || null;
const shown = () => ui.viewer?.tab === 'cam' && !!now();
const moving = (w) => /mjpe?g|ipstream/i.test(w?.service || '') && !!w?.stream;

// A new picture.  The address changes with the time, or the browser shows the one it has.
function fetchNow() {
  const w = now(); if (!w || !shown() || document.visibilityState !== 'visible') return;
  if (c.live && moving(w)) { if (c.src !== w.stream) { c.src = w.stream; set({}); } return; }
  if (!w.snap) { c.err = 'This camera has no address for single pictures'; return set({}); }
  // (a picture that is still on its way is waited for: over a slow line every new question would
  // throw the last one away, and none would ever come.  After ten seconds it is given up)
  if (c.asked && Date.now() - c.asked < LATE) return;
  if (c.asked) c.err = 'The camera does not answer';
  c.asked = Date.now(); c.src = w.snap + (/^data:/.test(w.snap) ? '' : (w.snap.includes('?') ? '&' : '?') + 'dockside=' + Date.now()); set({});
}
function start() { stop(); Object.assign(c, { at: 0, since: Date.now(), asked: 0, err: '', src: '' }); c.timer = setInterval(() => (shown() ? fetchNow() : stop()), EVERY); fetchNow(); }
function stop() { clearInterval(c.timer); c.timer = null; c.src = ''; c.asked = 0; c.live = false; }
// (the events of a picture do not rise through the page: they are caught on their way down)
if (typeof document !== 'undefined') {
  document.addEventListener('load', (e) => { if (e.target?.dataset?.cam && shown()) { c.at = Date.now(); c.asked = 0; c.err = ''; set({}); } }, true);
  document.addEventListener('error', (e) => { if (e.target?.dataset?.cam && shown()) { c.asked = 0; c.err = 'The camera does not answer'; set({}); } }, true);
  // (a page that nobody sees keeps no picture: the moving one would go on coming from the camera.
  // It is asked for again when the page is seen)
  document.addEventListener('visibilitychange', () => { if (!shown()) return; if (document.visibilityState === 'visible') fetchNow(); else { c.src = ''; c.asked = 0; set({}); } });
}

// The picture, and under it what it is, how the print stands, and the way to pause
export function camStage() {
  const w = now(), turn = w ? `transform:rotate(${w.rot || 0}deg) scale(${w.flipH ? -1 : 1},${w.flipV ? -1 : 1})` : '';
  if (!w) return '<div class="stage cam"><p class="empty">This printer has no camera now.</p></div>';
  // (this page is drawn, and nothing fetches for it: the camera was taken away while it was looked
  // at, and is there again.  Begun after this drawing, since beginning draws)
  if (!c.timer && !c.due) c.due = setTimeout(() => { c.due = null; if (shown() && !c.timer) start(); }, 0);
  // (a camera that is turned by a quarter is fitted as it stands then: its width into the height of the page)
  const quarter = Math.abs(w.rot || 0) % 180 === 90;
  return `<div class="stage cam">${c.src ? `<img data-cam="1" class="${quarter ? 'quarter' : ''}" data-key="cam ${c.live ? 'live' : 'still'}" src="${esc(c.src)}" alt="Picture of the camera ${esc(w.name)}" draggable="false" style="${turn}">` : ''}${c.err || (!c.at && Date.now() - c.since > LATE) ? `<p class="camsay w">${icon('warn', 34)}${esc(c.err || 'No picture has come yet')}</p>` : !c.at ? '<p class="camsay">Asking the camera</p>' : ''}</div>`;
}
export function camBar() {
  const w = now(); if (!w) return '';
  const st = s.p.print_stats?.state, left = timeLeft(), age = c.at ? Math.round((Date.now() - c.at) / 1000) : null, old = !c.live && c.at && Date.now() - c.at > OLD;
  const what = c.err ? 'No picture' : c.live ? 'Moving picture' : age == null ? 'No picture yet' : old ? `The picture is ${age} s old` : 'A picture every 2 s';
  const job = printing() ? `${Math.floor((s.p.virtual_sdcard?.progress || 0) * 100)}%${st === 'paused' ? ', paused' : left ? `, ${leftText(left)} left` : ''}` : '';
  return `<div class="obar"><span class="${c.err || old ? 'w' : ''}"><b>${esc(w.name)}</b>${what}${job ? ` · ${job}` : ''}</span>${cams().length > 1 ? btn('Next camera', 'camnext') : ''}${moving(w) ? btn(c.live ? 'Single pictures' : 'Moving picture', 'camlive', { sub: c.live ? '' : 'More work for the Pi' }) : ''}${st === 'printing' ? btn('Pause', 'pause', { ico: 'pause', off: s.running > 0 }) : ''}</div>`;
}
acts.viewcam = (file) => { set({ viewer: { file: file || s.p.print_stats?.filename || '', tab: 'cam' }, object: null }); start(); };
acts.camnext = () => { c.n = (Math.min(c.n, cams().length - 1) + 1) % cams().length; start(); };
acts.camlive = () => { c.live = !c.live; c.at = 0; c.asked = 0; c.since = Date.now(); c.err = ''; fetchNow(); };
// (called when the page is on a camera, and when it is not any more)
export const camShown = (on) => { if (on && !c.timer) start(); else if (!on && c.timer) stop(); };
