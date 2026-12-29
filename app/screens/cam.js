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
// A camera behind go2rtc is shown as its moving picture as soon as the page is
// there: H.264 in MP4 pieces over go2rtc's websocket, which the browser plays
// (Media Source).  It is ended as the single pictures are.  go2rtc makes single
// pictures too, with more work for each than a camera that has them itself: so
// they are taken where the moving one doesn't come.  Where it fails again and
// again they are offered, and somebody chooses.
//
// An iPhone has no Media Source.  Since iOS 17.1 it has a kind of its own, Managed Media Source,
// which is taken only where the usual one can't play: a computer, an iPad and an Android phone play
// as they always did.  Where neither can, go2rtc is asked for single pictures (/api/frame.jpeg).
import { s } from '../store.js';
import { ui, set, acts, btn, esc, icon, printName, hm } from '../ui.js';

const EVERY = 2000, OLD = 8000, LATE = 10000, STEADY = 20000;
// One for the page: which camera, the address that is shown, when the last
// picture came, what went wrong
const CANT = 'This browser can’t play the camera stream', SILENT = 'The camera isn’t responding', NEITHER = 'The camera isn’t sending video or snapshots';
const c = { n: 0, src: '', at: 0, since: 0, asked: 0, err: '', live: false, timer: null, due: null, from: '', shows: '', nth: 0, of: '' };   // (of: which camera all of this is about.  asked: when the picture that is on its way was asked for.  from, shows: the stream that is played, and the address it was asked for with)
export const cams = () => s.cams || [];
// Which camera it is: its name and where its pictures come from, and not its place in the list.  The list can
// change while one is looked at: then that one is shown on, wherever it is in it by now.  When it is not there
// any more, the one that is shown instead begins anew: the picture and its age belong to the one before (begin)
const which = (w) => (w ? JSON.stringify([w.name, w.snap, w.stream, w.relay]) : '');
const place = () => { const i = cams().findIndex((w) => which(w) === c.of); return i >= 0 ? i : Math.min(c.n, cams().length - 1); };
const now = () => cams()[place()] || null;
// What is known of this camera for as long as the viewer is open, also while its other pages are shown.  still: somebody has
// chosen its single pictures.  last: when the last good picture came, of either kind.  fails: how often its stream has failed,
// until it has run for a while
const mem = () => { const all = ui.viewer ? (ui.viewer.cams ||= {}) : {}; return (all[which(now())] ||= { still: false, last: 0, fails: 0 }); };
// (of a stream of single pictures the browser tells only the first one, so nobody knows when its last one came)
const came = () => { c.at = Date.now(); mem().last = c.live ? 0 : c.at; };
const other = () => c.of !== which(now());
function begin() { if (v.ms) quit(); clearTimeout(v.again); v.again = null; drop(); c.nth++; Object.assign(c, { n: Math.max(0, place()), of: which(now()), at: 0, since: Date.now(), asked: 0, err: '', src: '', from: '', shows: '', live: false }); }
// (not while the screen is dark: its page is not drawn then.  When it wakes the page is drawn and begins anew)
const shown = () => ui.viewer?.tab === 'cam' && !!now() && !ui.sleep;
const moving = (w) => /mjpe?g|ipstream/i.test(w?.service || '') && !!w?.stream;

// --- the moving picture of go2rtc ----------------------------------------------
// (the kinds that go2rtc is told this browser can play, as go2rtc's own page tells them)
const CODECS = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'hvc1.1.6.L153.B0', 'mp4a.40.2', 'mp4a.40.5', 'flac', 'opus'];
// (url: the relay that is played.  held: the browser wants a tap before it plays.  cant: the relay whose picture this browser took and could not play.  got: when the last piece came.  runs: since when it moves)
const v = { ws: null, ms: null, sb: null, queue: [], moved: 0, again: null, url: '', held: false, managed: false, cant: '', got: 0, runs: 0 };
const video = () => document.querySelector('video[data-cam]');
// What plays it here: the usual Media Source wherever it can, else the iPhone's own.  null: nothing does
function player() {
  for (const [of, managed] of [[globalThis.MediaSource, false], [globalThis.ManagedMediaSource, true]]) {
    const can = of ? CODECS.filter((x) => of.isTypeSupported(`video/mp4; codecs="${x}"`)) : [];
    if (can.some((x) => /^(avc1|hvc1)/.test(x))) return { of, managed, can };
  }
  return null;
}
// A camera of go2rtc that is shown as single pictures, and where they are: beside its websocket, as go2rtc has them
const stills = (w) => !!w?.relay && (mem().still || v.cant === w.relay || !player());
const snapOf = (w) => w.snap || (w.relay ? w.relay.replace(/^ws/, 'http').replace('/api/ws?', '/api/frame.jpeg?') : '');
// (single pictures of a camera that never gave one: then it is the browser that can't show it, or there is nothing of either kind)
const silent = () => (!stills(now()) || c.at || mem().last ? SILENT : mem().still ? NEITHER : CANT);
function play(w) {
  quit();
  const by = player(); if (!by) return;
  const { can } = by, ms = v.ms = new by.of(); v.managed = by.managed; v.url = w.relay; c.src = URL.createObjectURL(ms); c.at = 0; c.since = v.got = Date.now(); v.moved = v.runs = 0;
  ms.addEventListener('sourceopen', () => {
    if (v.ms !== ms) return;
    const ws = v.ws = new WebSocket(w.relay); ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ type: 'mse', value: can.join() }));
    ws.onmessage = (e) => {
      if (v.ws !== ws) return;
      if (typeof e.data !== 'string') { v.got = Date.now(); v.queue.push(e.data); return feed(); }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'mse' && !v.sb) { try { v.sb = ms.addSourceBuffer(m.value); v.sb.mode = 'segments'; v.sb.addEventListener('updateend', feed); } catch { v.cant = w.relay; quit(); Object.assign(c, { at: 0, asked: 0, since: Date.now() }); pace(); fetchNow(); } }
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
  if (el?.paused && !v.held) run(el);   // (not with every piece while it is held: watch asks then)
}
// The browser is asked to play.  An iPhone that saves its battery may refuse before there is a tap: that is said, and
// not that the camera is silent.  (what an earlier connection was answered does not count for this one)
function run(el) {
  const ms = v.ms;
  el.play().then(() => { if (v.ms === ms && v.held) { v.held = false; c.since = Date.now(); set({}); } },
    (e) => { if (e?.name === 'NotAllowedError' && v.ms === ms && !v.held) { v.held = true; mem().fails = 0; c.err = ''; set({}); } });   // (the stream is there: no fault of it)
}
// It does not answer: said, the connection ended, and asked for again in 3 s while the page is looked at
function fail() {
  quit(); if (!shown()) return;
  if (!other()) mem().fails++; c.err = SILENT; set({});
  v.again = setTimeout(() => { const w = now(); if (shown() && !v.ms && w?.relay && !stills(w) && document.visibilityState === 'visible') play(w); }, 3000);
}
function quit() {
  const ws = v.ws; v.ws = null; clearTimeout(v.again); v.again = null;
  if (ws) { ws.onclose = null; ws.close(); }
  if (v.ms && c.src.startsWith('blob:')) URL.revokeObjectURL(c.src);
  v.ms = null; v.sb = null; v.queue = []; v.url = ''; v.held = false; if (c.src.startsWith('blob:')) c.src = '';
}
// Whether it moves: once a second while it is looked at.  Still for ten seconds is not answering.
function watch() {
  const el = video(); if (!el || !v.ms) return;
  // (it waits for a tap, and not for the camera, as long as that goes on sending.  Asked again each time, for it may play by
  // itself again by now; and also when it does: Safari lets every video play for 5 s after a tap anywhere, and for good
  // only one that is asked to in that time)
  if (v.held) { if (Date.now() - v.got > LATE) return fail(); run(el); if (el.paused) return; v.held = false; c.at = 0; c.since = Date.now(); }
  // (moving is a picture that is there and whose time goes on: a connection that brings nothing is not Live)
  if (el.readyState >= 2 && el.videoWidth > 0 && el.currentTime > v.moved + .01) { v.moved = el.currentTime; const was = !c.at || c.err; came(); c.err = ''; v.runs ||= c.at; if (c.at - v.runs > STEADY) mem().fails = 0; if (was) set({}); return; }   // (a picture that moves says that all is well, whatever was said before, of this camera or another)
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
  if (w.relay && !stills(w)) { if (v.ms && v.url === w.relay) watch(); else if (!v.again || v.url) play(w); return; }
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
    if (el?.naturalWidth > 0) { if (!c.at || c.err) { came(); c.err = ''; set({}); } return; }
    if (c.asked && Date.now() - c.asked < LATE) return;
    c.err = 'The camera isn’t sending video'; return anew(w);
  }
  c.shows = '';
  const snap = snapOf(w);
  if (!snap) { c.err = moving(w) ? 'No snapshot URL is configured for this camera' : `Dockside doesn’t support ${w.service || 'this camera type'} yet`; return set({}); }
  // (a picture that is still on its way is waited for: over a slow line every new question would
  // throw the last one away, and none would ever come.  After ten seconds it is given up)
  if (c.asked && Date.now() - c.asked < LATE) return;
  if (c.asked) c.err = silent();
  c.asked = Date.now(); c.src = snap + (/^data:/.test(snap) ? '' : (snap.includes('?') ? '&' : '?') + 'dockside=' + Date.now()); set({});
}
// (each tick: the page is still the camera's and is on the screen, or what fetches for it ends.  Something that
// lies over the page, as the steps of a filament change, takes its place on the screen and ends it too)
const drawn = () => !!document.querySelector('main .stage.cam');
const pace = () => { clearInterval(c.timer); const w = now(); c.timer = setInterval(() => (shown() && drawn() ? fetchNow() : stop()), w?.relay && !stills(w) ? 1000 : EVERY); };
// No picture is kept, and so none is shown any more: when the last one came is noted with the camera (mem)
const forget = () => { drop(); Object.assign(c, { src: '', asked: 0, at: 0 }); };
const anewIn = () => { begin(); pace(); fetchNow(); };
function start() { stop(); v.cant = ''; anewIn(); }
// (what was seen before is not seen now: a page that comes back says Live only for a new picture)
function stop() { clearInterval(c.timer); c.timer = null; quit(); forget(); c.live = false; }
// (a picture that was asked for before, of another camera maybe, can come late: it is not this one)
const ours = (el) => !other() && el.getAttribute('src') === c.src;
// (the events of a picture do not rise through the page: they are caught on their way down)
if (typeof document !== 'undefined') {
  document.addEventListener('load', (e) => { if (e.target?.dataset?.cam && shown() && ours(e.target)) { if (c.live && e.target.tagName === 'IMG') playing = e.target; came(); c.asked = 0; c.err = ''; set({}); } }, true);
  // (the moving picture that can not be played any more is begun anew, as a relay that goes away)
  document.addEventListener('error', (e) => { if (!e.target?.dataset?.cam || !shown() || !ours(e.target)) return; if (e.target.tagName === 'VIDEO') return fail(); if (!c.live) c.at = 0; c.asked = 0; c.err = silent(); set({}); }, true);   // (the picture before is off the glass then.  Without any answer it stays there)
  // (a page that nobody sees keeps no picture: the moving one would go on coming from the camera.
  // It is asked for again when the page is seen)
  document.addEventListener('visibilitychange', () => { if (!shown()) return; if (document.visibilityState === 'visible') { c.since = Date.now(); fetchNow(); } else { quit(); forget(); set({}); } });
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
  // (the iPhone's own kind plays only in a picture that can't be sent to a television)
  // (Play lies on the picture and not beside Pause: it goes away with the first tap, and a second one must not meet Pause in its place)
  const plays = !!w.relay && !stills(w), pic = plays ? `<video data-cam="1" class="${quarter ? 'quarter' : ''}" data-key="cam video" src="${esc(c.src)}" muted autoplay playsinline disablepictureinpicture${v.managed ? ' disableremoteplayback' : ''} aria-label="Live video from ${esc(w.name)}" style="${turn}"></video>`
    : `<img data-cam="1" class="${quarter ? 'quarter' : ''}" data-key="cam ${c.live ? `live ${c.nth}` : `still ${c.nth}`}" src="${esc(c.src)}" alt="${c.live ? 'Video stream' : 'Snapshot'} from ${esc(w.name)}" draggable="false" style="${turn}">`;
  // (what lies on the picture stands before it in the page, and is always there: the picture comes and goes with every try, and
  // a button that is being pressed has to stay the same one.  The ways between video and snapshots lie here as Play does)
  const m = mem(), wrong = c.err || (!c.at && !c.live && !v.held && Date.now() - c.since > LATE ? 'Waiting for the first image' : '');
  const says = other() ? '<p class="camsay">Connecting to the camera</p>'
    : wrong && plays && m.fails > 1 ? `<div class="camplay" data-key="cam offer"><p class="w">${esc(wrong)}</p>${btn('Try snapshots', 'camstills', { ico: 'cam' })}</div>`
      : wrong ? `<p class="camsay w">${icon('warn', 34)}${esc(wrong)}</p>`
        : v.held ? `<div class="camplay" data-key="cam play"><p>Tap Play to start the video</p>${btn('Play', 'camplay', { ico: 'play' })}</div>`
          : !c.at ? `<p class="camsay">${plays || c.live ? 'Connecting to the camera' : 'Requesting snapshot'}</p>` : '';
  return `<div class="stage cam ${quarter ? 'upright' : ''}"><div class="onpic">${says}${m.still && player() ? `<button class="objb camb" data-act="camvideo">${icon('play', 28)}Live video</button>` : ''}</div>${c.src && !other() ? pic : ''}</div>`;
}
const ago = (at) => { const n = Math.round((Date.now() - at) / 1000); return `${n < 120 ? `${n} s` : hm(n)} ago`; };
// (stand: how the print of now stands, see standing in home.js.  It has its name here too, next to how far it is and to Pause)
export function camBar(stand, pause) {
  const w = now(); if (!w) return '';
  const mine = !other(), plays = !!w.relay && !stills(w), old = mine && !c.live && !plays && c.at && Date.now() - c.at > OLD, last = mine && mem().last;
  const what = !mine ? 'Connecting' : c.err && old ? `Last image received ${ago(c.at)}` : c.err ? `No image${last ? `, last one ${ago(last)}` : ''}` : v.held ? 'Video not started' : plays ? (c.at && Date.now() - c.at < 2500 ? 'Live' : c.at ? 'Video stalled' : 'Connecting') : c.live ? (c.at ? 'Video stream' : 'Connecting') : !c.at ? `No image yet${last ? `, last one ${ago(last)}` : ''}` : old ? `Last image received ${ago(c.at)}` : mem().still ? 'Snapshots' : w.relay ? 'Snapshots only' : 'Snapshot every 2 s';
  return `<div class="obar cam"><span><span class="${(mine && c.err) || old ? 'w' : ''}"><b>${esc(w.name)}</b> <i>${what}</i></span>${stand ? `<span class="of">${stand.file ? `<b>${printName(stand.file)}</b>` : ''}<i>${stand.text}</i></span>` : ''}</span>${cams().length > 1 ? btn('Next camera', 'camnext') : ''}${moving(w) && !w.relay && c.live ? btn('Refresh', 'camanew', { sub: 'If it looks frozen' }) : ''}${moving(w) && !w.relay ? btn(c.live ? 'Snapshots' : 'Video stream', 'camlive', { sub: c.live ? '' : 'Uses more Pi resources' }) : ''}${pause}</div>`;
}
acts.camnext = () => { c.n = (place() + 1) % cams().length; c.of = ''; start(); };
// (within the tap: that is what the browser waits for.  From the newest picture, not from where it stood)
acts.camplay = () => { const el = video(), b = v.sb?.buffered; if (!el || !v.held) return; if (b?.length) el.currentTime = Math.max(0, b.end(b.length - 1) - 0.3); run(el); };
acts.camanew = () => { const w = now(); if (w && c.live && moving(w) && !w.relay) { c.err = ''; c.since = Date.now(); anew(w); } };
acts.camlive = () => { drop(); c.live = !c.live; c.at = 0; c.asked = 0; c.since = Date.now(); c.err = ''; fetchNow(); };
// The single pictures of a camera of go2rtc instead of its stream, and back: only ever one of them.  Whoever goes back knows that it
// failed: the next time that it does they are offered at once
acts.camstills = () => { const w = now(); if (!shown() || !w?.relay || stills(w)) return; mem().still = true; anewIn(); };
acts.camvideo = () => { if (!shown() || !mem().still) return; Object.assign(mem(), { still: false, fails: 1 }); anewIn(); };
// (called when the page is on a camera, and when it is not any more)
export const camShown = (on) => { if (on && !c.timer) start(); else if (!on && c.timer) stop(); };
