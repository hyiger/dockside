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
//
// A camera behind go2rtc has no single pictures: what it gives is the
// moving picture, H.264 in MP4 pieces over go2rtc's websocket, which the
// browser plays (Media Source).  That is shown as soon as the page is, since
// it is all there is; it is ended as the single pictures are.
import { s } from '../store.js';
import { ui, set, acts, btn, esc, icon, printing, timeLeft, leftText } from '../ui.js';

const EVERY = 2000, OLD = 8000, LATE = 10000;
// One for the page: which camera, the address that is shown, when the last
// picture came, what went wrong
const c = { n: 0, src: '', at: 0, since: 0, asked: 0, err: '', live: false, timer: null, due: null, from: '', shows: '', nth: 0, of: '' };   // (of: which camera all of this is about.  asked: when the picture that is on its way was asked for.  from, shows: the stream that is played, and the address it was asked for with)
export const cams = () => s.cams || [];
// Which camera it is: its name and where its pictures come from, and not its place in the list.  The list can
// change while one is looked at: then that one is shown on, wherever it is in it by now.  When it is not there
// any more, the one that is shown instead begins anew: the picture and its age belong to the one before (begin)
const which = (w) => (w ? JSON.stringify([w.name, w.snap, w.stream, w.relay]) : '');
const place = () => { const i = cams().findIndex((w) => which(w) === c.of); return i >= 0 ? i : Math.min(c.n, cams().length - 1); };
const now = () => cams()[place()] || null;
const other = () => c.of !== which(now());
function begin() { if (v.ms) quit(); clearTimeout(v.again); v.again = null; drop(); c.nth++; Object.assign(c, { n: Math.max(0, place()), of: which(now()), at: 0, since: Date.now(), asked: 0, err: '', src: '', from: '', shows: '', live: false }); }
// (not while the screen is dark: its page is not drawn then.  When it wakes the page is drawn and begins anew)
const shown = () => ui.viewer?.tab === 'cam' && !!now() && !ui.sleep;
const moving = (w) => /mjpe?g|ipstream/i.test(w?.service || '') && !!w?.stream;

// --- the moving picture of go2rtc ----------------------------------------------
// (the kinds that go2rtc is told this browser can play, as go2rtc's own page tells them)
const CODECS = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'hvc1.1.6.L153.B0', 'mp4a.40.2', 'mp4a.40.5', 'flac', 'opus'];
const v = { ws: null, ms: null, sb: null, queue: [], moved: 0, again: null, url: '' };   // (url: the relay that is played)
const video = () => document.querySelector('video[data-cam]');
function play(w) {
  quit();
  const can = typeof MediaSource !== 'undefined' ? CODECS.filter((x) => MediaSource.isTypeSupported(`video/mp4; codecs="${x}"`)) : [];
  if (!can.some((x) => /^(avc1|hvc1)/.test(x))) { c.err = 'This browser can’t play the camera stream'; return set({}); }
  const ms = v.ms = new MediaSource(); v.url = w.relay; c.src = URL.createObjectURL(ms); c.at = 0; c.since = Date.now(); v.moved = 0;
  ms.addEventListener('sourceopen', () => {
    if (v.ms !== ms) return;
    const ws = v.ws = new WebSocket(w.relay); ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ type: 'mse', value: can.join() }));
    ws.onmessage = (e) => {
      if (v.ws !== ws) return;
      if (typeof e.data !== 'string') { v.queue.push(e.data); return feed(); }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'mse' && !v.sb) { try { v.sb = ms.addSourceBuffer(m.value); v.sb.mode = 'segments'; v.sb.addEventListener('updateend', feed); } catch { c.err = 'This browser can’t play the camera stream'; quit(); set({}); } }
      else if (m.type === 'error') fail();   // (go2rtc says so and may leave the connection open)
    };
    // (the relay or the camera went away: said, and asked for again while the page is looked at)
    ws.onclose = () => { if (v.ws === ws) fail(); };
  }, { once: true });
  set({});
}
// The pieces into the browser, one after the other.  It keeps a quarter of a minute at most, and
// plays the newest: a picture that lags behind is no live picture.
function feed() {
  const sb = v.sb; if (!sb || sb.updating) return;
  if (v.queue.length) {
    const n = v.queue.reduce((a, b) => a + b.byteLength, 0), all = new Uint8Array(n); let o = 0;
    for (const b of v.queue) { all.set(new Uint8Array(b), o); o += b.byteLength; }
    v.queue = []; try { sb.appendBuffer(all); } catch { /* full, or the page is gone: the next piece tries again */ } return;
  }
  const b = sb.buffered, el = video(); if (!b.length) return;
  const end = b.end(b.length - 1);
  if (el && end - el.currentTime > 3) el.currentTime = end - 0.3;
  if (end - b.start(0) > 15) { try { sb.remove(b.start(0), end - 5); } catch { /* busy: next time */ } }
  if (el?.paused) el.play().catch(() => {});
}
// It does not answer: said, the connection ended, and asked for again in 3 s while the page is looked at
function fail() {
  quit(); if (!shown()) return;
  c.err = 'The camera isn’t responding'; set({});
  v.again = setTimeout(() => { const w = now(); if (shown() && !v.ms && w?.relay && document.visibilityState === 'visible') play(w); }, 3000);
}
function quit() {
  const ws = v.ws; v.ws = null; clearTimeout(v.again); v.again = null;
  if (ws) { ws.onclose = null; ws.close(); }
  if (v.ms && c.src.startsWith('blob:')) URL.revokeObjectURL(c.src);
  v.ms = null; v.sb = null; v.queue = []; v.url = ''; if (c.src.startsWith('blob:')) c.src = '';
}
// Whether it moves: once a second while it is looked at.  Still for ten seconds is not answering.
function watch() {
  const el = video(); if (!el || !v.ms) return;
  // (moving is a picture that is there and whose time goes on: a connection that brings nothing is not Live)
  if (el.readyState >= 2 && el.videoWidth > 0 && el.currentTime > v.moved + .01) { v.moved = el.currentTime; const was = !c.at || c.err; c.at = Date.now(); c.err = ''; if (was) set({}); return; }   // (a picture that moves says that all is well, whatever was said before, of this camera or another)
  if (Date.now() - (c.at || c.since) > LATE) fail();   // (still for ten seconds, whatever was said before: begun anew)
  else if (c.at && Date.now() - c.at > 2500) set({});
}

// (a stream goes on coming for a picture that is not on the page any more, until the browser clears it
// away: so it is ended here)
let playing = null;
const drop = () => { for (const el of [playing, ...document.querySelectorAll('img[data-cam][data-key^="cam live"]')]) el?.removeAttribute('src'); playing = null; };
const anew = (w) => { drop(); c.at = 0; c.asked = Date.now(); c.nth++; c.src = c.shows = `${w.stream}${w.stream.includes('?') ? '&' : '?'}dockside=${Date.now()}`; set({}); };
// A new picture.  The address changes with the time, or the browser shows the one it has.
function fetchNow() {
  const w = now(); if (!w || !shown() || document.visibilityState !== 'visible') return; if (other()) begin();
  // (another camera in its place, when the list changed: the one that is played is ended)
  if (w.relay) { if (v.ms && v.url === w.relay) watch(); else if (!v.again || v.url) play(w); return; }
  if (v.ms) quit();
  if (c.live && moving(w)) {
    // (a stream that answers and sends nothing is no picture: it runs when the first one is there.
    // After ten seconds without, that is said, and it is asked for again; the snapshots are a tap away.
    // Whether more pictures come after the first the browser does not say, and a scene that stands still
    // looks the same: so it is never called live here, and Refresh asks for it anew.  Every question has
    // an element of its own (c.nth): the old one still has the size of its last picture)
    const el = document.querySelector('img[data-cam]');
    if (el) playing = el;
    if (c.from !== w.stream || c.src !== c.shows) { drop(); c.from = w.stream; c.src = c.shows = w.stream; c.nth++; c.asked = Date.now(); c.at = 0; return set({}); }
    if (el?.naturalWidth > 0) { if (!c.at || c.err) { c.at = Date.now(); c.err = ''; set({}); } return; }
    if (c.asked && Date.now() - c.asked < LATE) return;
    c.err = 'The camera isn’t sending video'; return anew(w);
  }
  c.shows = '';
  if (!w.snap) { c.err = moving(w) ? 'No snapshot URL is configured for this camera' : `Dockside doesn’t support ${w.service || 'this camera type'} yet`; return set({}); }
  // (a picture that is still on its way is waited for: over a slow line every new question would
  // throw the last one away, and none would ever come.  After ten seconds it is given up)
  if (c.asked && Date.now() - c.asked < LATE) return;
  if (c.asked) c.err = 'The camera isn’t responding';
  c.asked = Date.now(); c.src = w.snap + (/^data:/.test(w.snap) ? '' : (w.snap.includes('?') ? '&' : '?') + 'dockside=' + Date.now()); set({});
}
// (each tick: the page is still the camera's and is on the screen, or what fetches for it ends.  Something that
// lies over the page, as the steps of a filament change, takes its place on the screen and ends it too)
const drawn = () => !!document.querySelector('main .stage.cam');
function start() { stop(); begin(); c.timer = setInterval(() => (shown() && drawn() ? fetchNow() : stop()), now()?.relay ? 1000 : EVERY); fetchNow(); }
// (what was seen before is not seen now: a page that comes back says Live only for a new picture)
function stop() { clearInterval(c.timer); c.timer = null; quit(); drop(); c.src = ''; c.asked = 0; c.at = 0; c.live = false; }
// (a picture that was asked for before, of another camera maybe, can come late: it is not this one)
const ours = (el) => !other() && el.getAttribute('src') === c.src;
// (the events of a picture do not rise through the page: they are caught on their way down)
if (typeof document !== 'undefined') {
  document.addEventListener('load', (e) => { if (e.target?.dataset?.cam && shown() && ours(e.target)) { if (c.live && e.target.tagName === 'IMG') playing = e.target; c.at = Date.now(); c.asked = 0; c.err = ''; set({}); } }, true);
  // (the moving picture that can not be played any more is begun anew, as a relay that goes away)
  document.addEventListener('error', (e) => { if (!e.target?.dataset?.cam || !shown() || !ours(e.target)) return; if (e.target.tagName === 'VIDEO') return fail(); c.asked = 0; c.err = 'The camera isn’t responding'; set({}); }, true);
  // (a page that nobody sees keeps no picture: the moving one would go on coming from the camera.
  // It is asked for again when the page is seen)
  document.addEventListener('visibilitychange', () => { if (!shown()) return; if (document.visibilityState === 'visible') fetchNow(); else { quit(); drop(); c.src = ''; c.asked = 0; set({}); } });
}

// The picture, and under it what it is, how the print stands, and the way to pause
export function camStage() {
  const w = now(), turn = w ? `transform:rotate(${w.rot || 0}deg) scale(${w.flipH ? -1 : 1},${w.flipV ? -1 : 1})` : '';
  if (!w) return '<div class="stage cam"><p class="empty">No camera available.</p></div>';
  // (this page is drawn, and nothing fetches for it: the camera was taken away while it was looked
  // at, and is there again.  Begun after this drawing, since beginning draws)
  if (!c.timer && !c.due) c.due = setTimeout(() => { c.due = null; if (shown() && !c.timer) start(); }, 0);
  // (the list of cameras changed while this page is shown: what is played is not this camera any more)
  else if (c.timer && !c.due && (other() || (v.ms && v.url !== w.relay))) c.due = setTimeout(() => { c.due = null; fetchNow(); }, 0);
  // (a camera that is turned by a quarter is fitted as it stands then: its width into the height of the page)
  const quarter = Math.abs(w.rot || 0) % 180 === 90;
  const pic = w.relay ? `<video data-cam="1" class="${quarter ? 'quarter' : ''}" data-key="cam video" src="${esc(c.src)}" muted autoplay playsinline disablepictureinpicture aria-label="Live video from ${esc(w.name)}" style="${turn}"></video>`
    : `<img data-cam="1" class="${quarter ? 'quarter' : ''}" data-key="cam ${c.live ? `live ${c.nth}` : `still ${c.nth}`}" src="${esc(c.src)}" alt="${c.live ? 'Video stream' : 'Snapshot'} from ${esc(w.name)}" draggable="false" style="${turn}">`;
  return `<div class="stage cam ${quarter ? 'upright' : ''}">${c.src && !other() ? pic : ''}${other() ? '<p class="camsay">Connecting to the camera</p>' : c.err || (!c.at && !c.live && Date.now() - c.since > LATE) ? `<p class="camsay w">${icon('warn', 34)}${esc(c.err || 'Waiting for the first image')}</p>` : !c.at ? `<p class="camsay">${w.relay || c.live ? 'Connecting to the camera' : 'Requesting snapshot'}</p>` : ''}</div>`;
}
export function camBar() {
  const w = now(); if (!w) return '';
  const st = s.p.print_stats?.state, left = timeLeft(), mine = !other(), age = mine && c.at ? Math.round((Date.now() - c.at) / 1000) : null, old = !other() && !c.live && !w.relay && c.at && Date.now() - c.at > OLD;
  const what = !mine ? 'Connecting' : c.err ? 'No image' : w.relay ? (c.at && Date.now() - c.at < 2500 ? 'Live' : c.at ? 'Video stalled' : 'Connecting') : c.live ? (c.at ? 'Video stream' : 'Connecting') : age == null ? 'No image yet' : old ? `Last image received ${age} s ago` : 'Snapshot every 2 s';
  const job = printing() ? `${Math.floor((s.p.virtual_sdcard?.progress || 0) * 100)}%${st === 'paused' ? ', paused' : left ? `, ${leftText(left)} left` : ''}` : '';
  return `<div class="obar"><span class="${(mine && c.err) || old ? 'w' : ''}"><b>${esc(w.name)}</b>${what}${job ? ` · ${job}` : ''}</span>${cams().length > 1 ? btn('Next camera', 'camnext') : ''}${moving(w) && !w.relay && c.live ? btn('Refresh', 'camanew', { sub: 'If it looks frozen' }) : ''}${moving(w) && !w.relay ? btn(c.live ? 'Snapshots' : 'Video stream', 'camlive', { sub: c.live ? '' : 'Uses more Pi resources' }) : ''}${st === 'printing' ? btn('Pause', 'pause', { ico: 'pause', off: s.running > 0 }) : ''}</div>`;
}
acts.viewcam = (file) => { set({ viewer: { file: file || s.p.print_stats?.filename || '', tab: 'cam' }, object: null }); start(); };
acts.camnext = () => { c.n = (place() + 1) % cams().length; c.of = ''; start(); };
acts.camanew = () => { const w = now(); if (w && c.live && moving(w) && !w.relay) { c.err = ''; c.since = Date.now(); anew(w); } };
acts.camlive = () => { drop(); c.live = !c.live; c.at = 0; c.asked = 0; c.since = Date.now(); c.err = ''; fetchNow(); };
// (called when the page is on a camera, and when it is not any more)
export const camShown = (on) => { if (on && !c.timer) start(); else if (!on && c.timer) stop(); };
