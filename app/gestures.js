// What fingers do.  Every gesture has a button somewhere that does the
// same; a gesture is the quick way, never the only one.
//
//   tap               data-act                    when the finger lifts, however long it was down
//   hold a button     data-act with data-hold     0.6 s, starts what moves or heats.  What can't be a hold is told how
//   long press        data-long                   0.5 s, the action gets the place
//   slide             data-slide                  sideways, relative: a touch alone changes one step
//   pinch, drag       data-zoom, data-grid        zoom and pan; pictures per row
//   pinch             anywhere else on a phone    the browser enlarges the page
//   drag down         data-drag                   puts a sheet away
//   flick sideways    anywhere else               back, or the next tab
//   anything          in the dark                 wakes the screen, and does nothing else
//
// With a mouse or a trackpad: pinch on the trackpad, or ctrl and wheel.
// With a keyboard: Enter for a tap, held for a hold, the arrows on a bar.
import { ui, set, acts, toast, looks, LOOK, HOLD, scale, commands } from './ui.js';
import { standsOn, steady } from './store.js';

const at = new Map();          // fingers that are down
let g = null;                  // the gesture under way
let spent = false;             // the lift that follows is no tap
let down = null;               // { el, by, id, x, y, t, early, soft, unsure, far, unclear, finger, till }: what the finger came down on, where and when, and whether that had only just come up (unsure: see waits.  soft: the browser may make no tap of it.  far: it has gone too far for one.  unclear: the browser may have scrolled with it, see strays.  till: how long after the lift its tap can come)
const before = new Map();      // the same for fingers before that one, whose taps are still to come: a page that is busy hears of two quick taps as of two fingers, and then of two taps
let up = null, told = false;   // where it lifted, until that has been looked at; and whether the browser tells of it as a touch, too
const took = new Set();        // fingers that have pressed already when they lifted: the tap that the browser may make of one is no second one
let paid = null;               // what the last of them came down on (as down), if the browser makes a tap of it at all
const steps = new Map();       // what fingers have done on a bar, where it isn't clear whether the browser has scrolled with them: { till, go }, for the tap that says it hasn't
let last = 0, firm = false;    // whose tap it is, where the browser doesn't say; and whether that finger has pressed for longer than a tap
const k = scale;
const point = (e) => ({ x: e.clientX / k(), y: e.clientY / k() });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// STOP has a way of its own: see pressStop
const isStop = (el) => !!el && ['estop', 'rehalt'].includes(el.dataset.act);
const button = (at) => { const el = at?.closest?.('[data-act]'); return el && !el.disabled ? el : null; };
const usable = (e) => button(e.target);
// A finger that comes down just beside a button is one on it: the browser gives it to that button (up to NEAR px away), and still says
// where the finger is.  Looked up by that place there would be nothing.  So for as long as that button is there, and no further away than
// it was (by), it is the one that is pressed
const NEAR = 16, gap = (el, { clientX: x, clientY: y }) => { const r = el.getBoundingClientRect(); return Math.hypot(Math.max(r.left - x, x - r.right, 0), Math.max(r.top - y, y - r.bottom, 0)); };
const hit = (d, at, least = d.by + 1) => (d.by && d.el.isConnected && !d.el.disabled && !d.el.closest('[inert]') && gap(d.el, at) <= least ? d.el : button(document.elementFromPoint(at.clientX, at.clientY)));
const own = (e, what) => (large() ? null : e.target.closest(what));   // (where a gesture is this page's: see pin)
const run = (el, name, extra) => { rest(); typed = null; acts[name]?.(el.dataset.arg ?? '', extra ?? (el.dataset.tag === undefined ? undefined : { tag: el.dataset.tag })); };
// What a finger or a key holds is the button it came down on, for as long
// as it can be pressed: not another one that took its place, and not one
// that a question has covered.  data-tag is what stands behind the button (what a file needs and
// what is loaded, for a start): when that changes, so has what the finger said yes to.  So it is when
// the button says something else than it did when the hold began ("Heat to 215 °C").
//   And all of it stands on something that need not be seen on it: the print, the pause, the filament change, the dock that the head
// is in (standsOn).  A Resume that is held is for the pause that was there when the finger came down, and not for the next one of the
// same print.  It is as it was drawn last (settle): what is told and not drawn yet is something that nobody has seen
let drawn = standsOn();
const under = (el) => { const { act, hold } = el.dataset, { print, pause, change, dock } = drawn; return isStop(el) ? '' : hold ? JSON.stringify([print, pause, change, dock]) : act === 'headclear' || act === 'dockaside' ? JSON.stringify([print, dock]) : commands(el) || el.dataset.slide ? print : ''; };
const id = (el) => [el.dataset.act, el.dataset.arg, el.dataset.tag, el.dataset.long, el.dataset.slide, el.dataset.hold ? el.textContent : '', el.closest('.dlg')?.dataset.dlg, under(el)].join('|');
const there = (el, was) => el.isConnected && !el.disabled && !el.dataset.off && !el.closest('[inert]') && id(el) === was;
// A list of what a hold says yes to: is there more of it below?
const more = (el) => el.toggleAttribute('data-more', el.scrollHeight - el.clientHeight - el.scrollTop > 2);
// A page or a list that was flicked glides on, and a finger that comes down then stops it, and rests there to read.  What is
// under it has slid there, and nobody has chosen it: that finger presses, holds and moves nothing.  Nor does a hold go on when the
// page moves under it: a page that is busy tells that it glides only after the finger
//   (a jump or two is no glide: a page that begins at its top, or a message that is brought into sight.  But it is one when the last finger
// has thrown it: a page that is busy for a third of a second at a time tells of one jump, and that was all of the glide.  On a phone the
// bar and the dialogs stay in their place while the page glides)
//   It is at rest when it has been in the same place for a tenth of a second (REST), and the page has seen that: in two frames that far apart.
// When it hears of a move says nothing: that can be a quarter of a second later.  What a frame shows was so at the time of that frame (t) at
// the latest.  But that time can be newer than what it shows.  Sure is only that the browser begins no frame before the page is done with the
// last one (heard): so what still is in the same place was there until then.
//   A page that is busy hears of a finger before it hears of the move that came first.  So until then every finger can be one that stops the
// glide, the second of two quick taps as much as the first.  One that comes sooner than that after a move does nothing.  For another one
// the next frames tell what it was (see waits)
const REST = 100, THROWN = 2500, ENDS = 'onscrollend' in window;   // (what a finger has thrown goes on for 2 s at most)
let glide = { of: [], at: '', n: 0, t: 0, over: true };   // what is scrolled, and where that was last; how often it has moved without a rest, since when it is in that place, and whether the browser is done with it (see soft)
let swept = false;             // what moves, or has moved last, was scrolled or thrown by a finger
let takes = false, stirs = 0;  // the browser scrolls with the finger that is on the glass; and when that has moved last, by what it still tells of it
let laid = false;              // the last one has rested before it lifted: so it is known since when the page is at rest, and the next frames only say where
let open = false, owed = false;   // the browser wasn't done with the last glide when this finger came down; so it says that once more than it is meant for this one
let frame = 0, frames = 0;     // up to when all was in its place, by the last frame; and the next one, for as long as it isn't known that all is at rest
let late = [];                 // what waits for a frame: each says whether it still does (see waits)
const slides = (el) => glide.of.some((of) => of.contains(el) && !(of === document && el.closest(large() ? 'nav' : 'html.narrow :is(nav,.over)')));
const rests = (t) => Math.min(t, frame) - glide.t >= REST, still = (el, t) => rests(t) || !slides(el), glides = (el, t) => (swept || glide.n > 3) && !still(el, t);
const lies = (el) => { const r = el.getBoundingClientRect(); return { x: r.x - (vv?.offsetLeft || 0), y: r.y - (vv?.offsetTop || 0) }; };   // (on the glass)
const place = () => JSON.stringify(glide.of.map((of) => (of === document ? lies(root$) : [of.scrollLeft, of.scrollTop])));
function watch(heard = 0) {
  frames ||= requestAnimationFrame((t) => {
    const at = place(); if (at !== glide.at) { glide.at = at; if (!laid) glide.t = Math.max(t, glide.t); }
    frames = 0; frame = heard; if (rests(frame)) laid = false; late = late.filter((wait) => wait()); if (late.length || !rests(frame)) watch(performance.now());
  });
}
// What a finger has done on something of which it isn't known yet whether it was at rest (unsure) counts once a frame shows that it was.  If it
// wasn't, that finger has only stopped it.  Nor does it count when it has been gone for too long by then, or when STOP or a key came after it
function waits(d, go) {
  if (!d?.unsure || still(d.unsure, d.t)) return false;
  late.push(() => { const not = d.t - glide.t < REST || d.till < performance.now(); if (!not && !still(d.unsure, d.t)) return true; if (not) set({}); else go(); });
  watch(); return true;
}
// The browser begins to scroll with a finger.  Of what, it says with the first move only: so it is all that can be scrolled there
function scrolled(target) {
  const of = narrow() || large() ? [document] : []; for (let e = target; e?.parentElement; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) of.push(e);
  return of;
}
function sweeps(of, t) {
  swept = takes = true; laid = false; stirs = 0; owed = open; open = false; glide = { of, n: 1, t: Math.max(t, glide.t), over: !ENDS }; glide.at = place(); watch();
}
// A page that is busy for as long as a finger is on the glass isn't told that the browser has taken it: only that it has lifted, and all the places
// where it was (strays).  Nor does where it lifts say much: it can be back where it came down.  So here is what the browser goes by.  It scrolls
// with a finger that has gone further than SLIP (8 px in Chrome on a phone, up to FAR elsewhere), in the direction that this one had then, and only if it
// may do that there (pans, by touch-action in style.css).  With a bar that is dragged sideways it doesn't.  Further than FAR it has, in each of them.
//   It says so as soon as the page has answered the move with which it took the finger.  So a page that heard of such a move TOLD ms or longer before the
// finger lifted knows: nothing was said, so that one wasn't taken (a bar, a button under a finger that rolls).  Heard of later, or only after the finger
// had gone, it isn't clear: then it counts as one that has thrown something, and presses nothing by itself.  A tap that the browser makes of it after
// all says that it has not scrolled with it, and presses: see doubt
const SLIP = 7, FAR = 15, LATE = 50, TOLD = 100;
const went = new Map();        // the fingers on the glass: { x, y, t: where each came down, and when; far: how far it has been from there; up, side: in which direction when the browser made up its mind (hid: it can have gone anywhere); over: when the page heard of the last move with which it can have done so; late: how late the page has heard of it at most; asks: whether it went further than for a tap is what the move of its touch says, if there is one }
//   And all the places where it was the browser tells only to a page that came over https, which one of a printer seldom does.  Else it is the last one, and a finger
// that went up and came back, or along a bow, while the page was busy, looks as if it had hardly moved.  So one that has moved in a moment that the page has missed
// (by its frames: beat) can have done anything, if that was long enough for it (BACK), also one that is aside by then.  But a browser can tell more than it says: Chrome sends
// the move of a touch only once the finger has gone further than for a tap, and right after that of the pointer.  Without one it has only trembled (asks).  And one that is
// far aside on a bar has dragged that (aside): nobody comes there on the way back
const BACK = 80;
let beat = 0, beats = 0;
function counts() { beats ||= requestAnimationFrame((t) => { beats = 0; beat = t; if (went.size) counts(); }); }   // (t: when the frame began, as it can take long itself)
const guess = (f) => { f.asks = false; f.hid = true; f.over = performance.now(); }, aside = (f, e) => g?.kind === 'slide' && Math.abs(e.clientX - f.x) > Math.max(2 * FAR, 2 * Math.abs(e.clientY - f.y));
function strays(e, f = went.get(e.pointerId)) {
  if (f) { f.asks = false; if (aside(f, e)) f.hid = false; }
  if (f && !e.getCoalescedEvents && e.type === 'pointermove' && !aside(f, e) && performance.now() - Math.max(beat, f.t) > BACK) { if (told) f.asks = true; else guess(f); }
  if (f) for (const c of [...(e.getCoalescedEvents?.() || []), e]) {
    const x = Math.abs(c.clientX - f.x), y = Math.abs(c.clientY - f.y), far = Math.hypot(x, y) * (vv?.scale || 1);
    if (far > SLIP && f.far < 2 * FAR) { if (f.far <= FAR) f[y >= x ? 'up' : 'side'] = true; if (far > f.far) f.over = performance.now(); }   // (on from exactly FAR it has not begun yet, and in a browser that somebody has made smaller it begins later)
    f.far = Math.max(f.far, far); f.late = Math.max(f.late, performance.now() - c.timeStamp);
  }
}
function pans(el, up) {
  for (let e = el; e; e = e.parentElement) { const { touchAction: may, overflowY: of } = getComputedStyle(e); if (!(up ? /auto|manipulation|pan-y/ : /auto|manipulation|pan-x/).test(may)) return false; if (/auto|scroll/.test(of)) break; }
  return true;
}
// What was known before a finger lifted of which it isn't clear whether it has thrown something.  If the browser makes a tap of it, it has not, and that holds again
let doubt = null;
function doubts(finger, of) { const was = { glide, swept, laid, stirs, owed, open }, first = doubt?.now === glide ? doubt : null; sweeps(of, performance.now()); takes = false; doubt = { finger, was, now: glide, first }; }
// (a page that is busy can hear of several such fingers before the tap of the first one.  Each tap takes back what was guessed of its own finger, and a later guess
// stands on what was known before that)
function clears(finger) {
  for (let d = doubt, next = null; d; next = d, d = d.first) if (d.finger === finger) {
    if (next) { next.was = d.was; next.first = d.first; return; }
    if (d.now === glide) ({ glide, swept, laid, stirs, owed, open } = d.was); doubt = d.first; return;
  }
}
// That finger lifts.  One that has rested before that has thrown nothing: the page stays where it is, and the next finger counts at once
function throws(t) {
  if (!takes) return;
  takes = false; laid = !!stirs && t - stirs >= REST; glide.t = laid ? stirs : Math.max(t, glide.t); watch();
}
// What a finger has thrown goes on in the browser after that, for up to two seconds.  So it does where the page has come to its end, and
// where nothing of it moves at all: after a flick, a sheet that was pulled down or a bar that was dragged.  The next finger stops that,
// and Chromium on Linux, which is what the display runs, makes no tap of it.  So that one presses when it lifts (see lift).  Not on what
// glides itself, or has just done so: there it is as on every other page
let thrown = 0;                // when a finger has lifted that had gone further than a tap does (FAR), and the browser didn't say that it scrolls with it
const soft = (el, t) => (thrown && t - thrown < THROWN) || (!glide.over && t - glide.t < THROWN && !slides(el));
const moved = (of) => {
  const on = glide.of.includes(of), rest = rests(frame); if (rest && !takes) swept = false;
  glide = { of: on || !swept ? [of] : [...glide.of, of], at: on && !glide.of[1] ? glide.at : '', n: on && !rest ? glide.n + 1 : 1, t: glide.t, over: !ENDS };   // (what else moves while something glides doesn't end that)
  watch();
  if (g?.y && of.contains(g.el) && dist(lies(g.el), g.y) > 3) { drop(); spent = true; }
};
addEventListener('scroll', (e) => {
  const of = e.target; if (shots.at(-1)?.at.get(of) !== rolled(of)) slip();   // (else a drawing has moved it, see shoot)
  moved(of); if (of.matches?.('.re>.scroll')) more(of);
}, true);
addEventListener('scrollend', () => { if (owed) owed = false; else glide.over = true; }, true);
// On a phone two fingers enlarge the page, as they do on every other one, where they have no use of their own here: on the large picture,
// the bed and the files they have.  While it is enlarged (html.large in style.css) the browser has all of what fingers do but a tap and a
// hold: one finger moves the page, also from a bar or from the picture, and two make it small again.  Else there would be places that
// nobody comes away from.
//   STOP has to be in the window then, too, and the browser enlarges and moves all that is on the page.  So the bar with STOP, and what is
// said for a moment, are drawn against that: they stay where they are on the glass, and as large.  (--vx and the others: by how much, in
// the screen's own pixels.  A phone that is turned can have the wide screen by then, in the middle of its window)
const vv = window.visualViewport, root$ = document.documentElement, large = () => root$.classList.contains('large'), narrow = () => root$.classList.contains('narrow');
function pin() {
  const { scale: n, offsetLeft: x, offsetTop: y, height: h } = vv, on = n > 1.001 && document.body.classList.contains('live'); if (!on && !large()) return;
  root$.classList.toggle('large', on); slip();
  const o = narrow() ? { x: 0, y: 0 } : document.getElementById('fit').getBoundingClientRect(), by = { x: x + o.x / n - o.x, y: y + o.y / n - o.y, b: y + h - h * n };
  for (const k$ in by) root$.style.setProperty(`--v${k$}`, `${by[k$] / k()}px`); root$.style.setProperty('--vs', 1 / n);
}
vv?.addEventListener('resize', pin); vv?.addEventListener('scroll', () => { pin(); if (large()) moved(document); });
addEventListener('dockside-fit', () => vv && queueMicrotask(pin));   // (another layout, once it is there)
// Where the window is on the page.  In one that is enlarged it has a place of its own beside scrollY, and scrollTo leaves that alone.  So a
// mark is brought into its corner there, as a title is (inWindow in app.js)
export const windowAt = () => ({ x: vv.pageLeft, y: vv.pageTop });
export function windowTo({ x, y }) {
  if (vv.scale < 1.001) return scrollTo(0, y);
  const e = document.createElement('span'); e.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:1px;height:1px`; document.body.append(e); e.scrollIntoView({ block: 'start', inline: 'start' }); e.remove();
}
// What has only just come under a finger is not what that was put down for.  The second of two quick taps lands on what the first
// one has brought up, or has uncovered, and a tap on a page lands on the question that came in that moment.  So a finger presses
// only what was there, in that place, for the half second before it came down, by what each drawing had put on the glass.
//   There: drawn, and with no dialog over it, nor what is said of STOP.  In that place: what a drawing has moved under the finger is new to it too, and
// what somebody has scrolled or zoomed is not.
//   A finger that goes on tapping in one place goes on with what was there when it began.  That has an end (ROW): whoever still taps on
// Pause then means it.  In the dark nobody has seen anything of the page, so after that nothing of it can be pressed, and for longer.
//   What only leads to another page is new only where the last tap was: whoever knows the way is not to be slowed down.  The same for
// what is held and for a bar that is dragged.  They are seen meanwhile: so a hold begins when that half second is over, if the finger
// is still there, and a bar counts if it was there for that long when the finger lifts (looked).  In a dialog everything is new, its
// Close too: it can come up by itself.
//   Never STOP: that comes before all of this (see pressStop).  Nor the keys, but after the dark: they are typed blindly, each beside the
// last one, they send nothing, and what they do is seen at once.  Nor the same button again, such as a step or an arrow: if it has stayed there since, it is
// what was meant, whatever it says by now.  Nor a switch, whichever way it stands
const NEW = 500, AWAKE = 800, ROW = 1500, PLACE = 60, KEYS = new Set(['key', 'keydel', 'keyspace', 'keyshift', 'keylayer']), PRESS = '#screen [data-act], #screen [data-slide], #screen [data-long]';
let shots = [];                // the last drawings: { t, dark, at, all: [{ el, key, r }], slid }, each on the glass until the next one (at: how far everything was scrolled.  arm: what lay over the rest.  slid: a finger has moved it since)
let tapped = null;             // where a finger came down last, and when; since when it taps in that place (from), and what it has pressed there (key)
const which = (el) => [el.dataset.act, el.matches('[role=switch],[aria-pressed]') ? '' : el.dataset.arg, el.dataset.long, el.dataset.slide, el.closest('.dlg')?.dataset.dlg].join('|');
const slip = () => { for (const q of shots) q.slid = true; }, rolled = (of) => (of === document ? scrollY : of.scrollTop);
function shoot() {
  const t = performance.now();
  shots.push({ t, dark: ui.sleep, arm: document.querySelector('.arm')?.getBoundingClientRect(), at: new Map([document, ...document.querySelectorAll('#screen :is(main,.scroll,.say,.path,.dlg .body)')].map((of) => [of, rolled(of)])), all: [...document.querySelectorAll(PRESS)].filter((el) => !el.closest('[inert]')).map((el) => ({ el, key: which(el), r: el.getBoundingClientRect() })) });
  while (shots[1]?.t < t - 2 * ROW) shots.shift();   // (a page that is busy hears of a finger later)
}
const follows = (e) => { const p = point(e), t = e.timeStamp, near = !!tapped && dist(p, tapped) < PLACE, on = near && t - tapped.t < NEW; return { ...p, t, near, from: on ? tapped.from : t, again: on ? tapped.key : null, was: tapped?.t, key: null }; };
// (was it dark at some moment of the last 0.8 seconds?  Whoever has lit it)
const dusk = (t) => shots.some((q, i) => q.dark && !(shots[i + 1]?.t < t - AWAKE));
function early(el, e, { near, from, again, was } = follows(e)) {
  const t = e.timeStamp; if (!el || isStop(el) || ui.sleep) return false;
  if (dusk(t)) return true;
  if (KEYS.has(el.dataset.act) || (!near && (el.dataset.hold || el.dataset.slide || !(commands(el) || el.closest('.over'))))) return false;
  const key = which(el), now = shots.at(-1)?.all.find((o) => o.el === el), i = shots.findLastIndex((q) => q.t <= (key === again ? was : Math.max(t - ROW, Math.min(t - NEW, from)))); if (i < 0 || now?.key !== key) return true;
  // (what has moved it since the last drawing was somebody's finger)
  const r = el.getBoundingClientRect(), x = e.clientX - r.x + now.r.x, y = e.clientY - r.y + now.r.y, on = ({ r: b }) => x > b.left - 16 && x < b.right + 16 && y > b.top - 16 && y < b.bottom + 16;
  const hidden = (b) => b && !el.matches('.arm') && e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom;
  return shots.slice(i).some((q) => hidden(q.arm) || !q.all.some((o) => o.key === key && (q.slid || on(o))));
}
// (one that is held or dragged: has it been there for long enough by now, since the finger came down there?)
const looked = (el, { clientX, clientY }, t) => !early(el, { clientX, clientY, timeStamp: t }, { near: true, from: t });
// The same for a keyboard that is there.  What had the focus has it again after the dark, and nobody has seen yet what that is.  So for as
// long as a finger presses nothing, no key does either: it would move the head, pause the print, close a dialog or take the focus on.  And
// one that came down before that does nothing until it lifts: not its repeats, and not the lift, which is what presses a button with the
// space bar.
//   But STOP: Enter and the space bar press that where it has the focus.  With the key that wakes the screen it takes three.
// (true: this key is not for the page.  keys.js hears it before wakeKey in settings.js does: it can be asked twice for one)
const idle = new Set();        // the keys that are down and do nothing
export function blind(e) {
  const key = e.code || e.key; if (e.type === 'keyup') return idle.delete(key);
  if (ui.sleep || (dusk(e.timeStamp) && !((e.key === 'Enter' || e.key === ' ') && isStop(document.activeElement)))) idle.add(key); else if (!e.repeat) idle.delete(key);
  return idle.has(key);
}
// (for the tests, that are faster than a hand: what is there now has been looked at)
export const seen = () => { shots = []; shoot(); shots[0].t = -Infinity; swept = false; glide.n = 0; };   // (nor is what a test brings into sight itself a glide, however often it does)
// After every drawing: lets go of what is not there any more, and marks a
// dialog whose text is longer than the screen
export function settle() {
  drawn = standsOn();
  // (first, before anything is measured: what a screen that only looks can not do)
  for (const el of document.querySelectorAll(PRESS)) if (looks(el) && !el.disabled && !el.dataset.off) { el.dataset.look = '1'; el.setAttribute('aria-disabled', 'true'); }
  const b = document.querySelector('.dlg .body'); if (b) b.toggleAttribute('data-more', b.scrollHeight > b.clientHeight + 1);
  for (const el of document.querySelectorAll('.re>.scroll')) more(el);
  if (g?.el && !there(g.el, g.id)) {
    // (the same button, and something else behind it.  One that is off by now says itself why)
    if (g.kind === 'hold' && g.el.isConnected && !g.el.disabled && g.el.dataset.act === g.act && id(g.el) !== g.id) setTimeout(() => toast(CHANGED), 0);
    drop(); spent = true;
  }
  if (typed && !there(typed.el, typed.id)) { clearTimeout(typed.timer); if (!typed.t) ui.slide = null; typed = null; }
  refit(); queueMicrotask(shoot);   // (once this drawing is over: a message can still be brought into sight, which moves the page)
}
const JUST = 'This has just changed. Check it, then tap again.';
const CHANGED = 'This changed while you were holding. Check it, then hold again.';
// What the printer has told and is not drawn yet.  A page is drawn some times a second only, so before
// something goes out to the printer the page is drawn as things are now, and what was pressed has to be
// there still, with the same behind it.  (listen: the page gives this)
let upToDate = () => {};
function hold(el, more) {
  const was = id(el); el.dataset.held = '1';
  const mine = g = { kind: 'hold', el, id: was, act: el.dataset.act, ...more, timer: 0 }, due = performance.now() + 600, go = () => { upToDate(); if (g !== mine) return; drop(); spent = true; if (there(el, was)) run(el, el.dataset.act); };
  // (a page that was busy until now hears only with its next frame where the finger has gone meanwhile, and after that that the browser scrolls with it)
  mine.timer = setTimeout(() => { if (performance.now() - due < 5 || !scrolled(el).length) return go(); requestAnimationFrame(() => { if (g !== mine) return; if ([...went.values()].some((f) => performance.now() - f.over < TOLD)) mine.timer = setTimeout(go, TOLD); else go(); }); }, 600);
}
// (a tap that sends something: the same.  STOP is none of them, nothing comes before it, and it goes by when it was pressed)
function tap(el, t) {
  if (commands(el)) { const was = id(el); upToDate(); if (!there(el, was)) return void (el.isConnected && !el.disabled && toast(JUST)); }
  run(el, el.dataset.act, isStop(el) ? { t } : undefined);
}

function drop() {
  if (!g) return;
  clearTimeout(g.timer); if (g.el) delete g.el.dataset.held;
  if (g.sheet) { g.sheet.style.transform = ''; delete g.sheet.dataset.moving; }
  if (g.kind === 'slide') unslide();
  g = null;
}
// (a bar that sends nothing shows again what it had before the finger)
const unslide = () => { if (ui.slide) { ui.slide = null; set({}); } };
export const zoomStyle = () => `transform:translate(${ui.zoom.x.toFixed(1)}px,${ui.zoom.y.toFixed(1)}px) scale(${ui.zoom.k.toFixed(3)})`;
// A picture that is enlarged, and has another size now (a warning came, or the buttons of an object): what was in its middle stays there
let size = null;   // { box, w, h }
function refit() {
  const box = document.querySelector('[data-zoom]'), was = size, w = box?.clientWidth, h = box?.clientHeight; size = box && { box, w, h };
  if (!box || was?.box !== box || ui.zoom.k <= 1 || !was.h || (was.w === w && was.h === h)) return;
  const e = box.querySelector('svg,img'), v = e?.viewBox?.baseVal, a = (v?.width || e?.naturalWidth || 1) / (v?.height || e?.naturalHeight || 1), r = Math.min(w / a, h) / Math.min(was.w / a, was.h), { k: n, x, y } = ui.zoom;
  const to = (z, from, now) => now / 2 - n * (now / 2 + ((from / 2 - z) / n - from / 2) * r);
  ui.zoom = { k: n, x: to(x, was.w, w), y: to(y, was.h, h) }; zoomTo(box, n, 0, 0);
}
function zoomTo(box, scale, cx, cy, dx = 0, dy = 0) {
  const z = ui.zoom, n = Math.min(6, Math.max(1, scale)), w = box.clientWidth, h = box.clientHeight; slip();
  // the point under the fingers stays under them, and the edge of the
  // picture never comes inside
  const x = cx - (cx - z.x) * n / z.k + dx, y = cy - (cy - z.y) * n / z.k + dy;
  ui.zoom = { k: n, x: Math.min(0, Math.max(w - w * n, x)), y: Math.min(0, Math.max(h - h * n, y)) };
  box.firstElementChild.setAttribute('style', zoomStyle());
}
const inside = (box, p) => { const r = box.getBoundingClientRect(), s = k(); return { x: p.x - r.x / s, y: p.y - r.y / s }; };

export function slideTo(el, v) {
  const { min, max, step, unit, zero } = el.dataset, lo = +min, hi = +max;
  v = Math.min(hi, Math.max(lo, Math.round(v / step) * step));
  ui.slide = { name: el.dataset.slide, v };
  el.style.setProperty('--v', (v - lo) / (hi - lo));
  const says = v === 0 && zero ? zero : v + unit;
  el.querySelector('output').textContent = says; el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', says);
  return v;
}

// A step of a bar: the next of its values on that side.  Something else can have set one that the bar doesn't have: another
// screen, a console or the file.  Then a step counts only if it leads onto the bar.  The nearest end of the bar would be further
// than anybody has asked for, and can be on the other side
const outside = ({ dataset: { min, max } }, v) => v < +min || v > +max;
const stepOf = (el, v, n) => { const { step } = el.dataset, to = ((n > 0 ? Math.floor : Math.ceil)(v / step) + n) * step; return outside(el, v) && outside(el, to) ? null : to; };
const beyond = (el, v) => { const { min, max, unit } = el.dataset; toast(`${el.getAttribute('aria-label')} is ${v}${unit}, outside the range of this bar (${min} to ${max}${unit}). Slide the bar to change it.`); };

// The arrows on a bar.  It shows every step at once and sends the last one
// when the keys rest, so that a key held down is one command and not fifty.
const STEP = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 };
// Until the printer says the new value, the next step goes on from what was
// sent.  That is for this bar only, and over once it shows another value.
let typed = null;              // { el, id, v, seen, timer, t }: t is when it was sent
const value = (el) => +el.dataset.value;
const pending = (el) => (typed && typed.el === el && there(el, typed.id) && (!typed.t || (steady() - typed.t < 1500 && typed.seen.has(value(el)))) ? typed : null);
function slideKey(el, key) {
  const { min, max } = el.dataset, was = pending(el), v = was ? was.v : value(el), to = key === 'Home' ? +min : key === 'End' ? +max : stepOf(el, v, STEP[key]);
  if (to === null) return beyond(el, v);
  clearTimeout(typed?.timer);
  typed = { el, id: id(el), step: key in STEP, seen: was?.seen || new Set([value(el)]), v: slideTo(el, to), timer: setTimeout(rest, 350) };
}
function rest() {
  if (!typed || typed.t) return;
  clearTimeout(typed.timer); ui.slide = null;
  if (there(typed.el, typed.id)) send(typed); else typed = null;
}
function send(q) {
  typed = q; q.t = steady(); q.seen.add(q.v);
  Promise.resolve(acts[`slide-${q.el.dataset.slide}`]?.(q.v, q.step && q.seen)).then((ok) => { if (ok === false && typed === q) typed = null; });   // refused
}

// STOP is pressed in a hurry: with a second finger or the heel of the hand on the glass, or with a
// finger that slips.  None of that may keep it from being pressed, and a browser makes no tap of such a
// touch.  So it counts when the finger lifts on it, wherever on it or just beside (see hit), whatever the others do.  A finger that was
// down already when another one pressed it does nothing more: a palm on STOP is one press, not two.
//   While another finger scrolls, and for as long as that one stays on the glass, a browser tells of a new finger as a touch
// only, and not as a pointer.  So both are listened to.  Told twice, it is one that was down already when it pressed.
//   When it was is what the browser says of the finger (timeStamp), not when it is this page's turn: a page that is busy hears
// of several taps at once, and they would look like one hand
const stops = new Map();       // fingers that came down on STOP (a pointer by its number, a touch by "t" and its own): which one it was, and when
let pressed = 0;               // when a finger has pressed it last
let echo = [];                 // when each has lifted that came down on it: the tap that the browser makes of one is no second one
const onStop = (el, at, t) => ({ el, by: gap(el, at), act: el.dataset.act, t });
function pressStop(key, at, t) {
  const was = stops.get(key); if (!was || !stops.delete(key)) return;
  took.add(key); down = null; if (!echo.some((q) => Math.abs(q.of - was.t) < 30)) echo.push({ of: was.t, t: performance.now() });   // (its pointer and its touch are one)
  const el = hit(was, at, NEAR);
  if (!isStop(el) || el.dataset.act !== was.act || was.t <= pressed) return;
  pressed = t; run(el, was.act, { t });
}

// The dark screen has no STOP, so whatever comes down on it has to bring that back, also what a browser makes no tap of (see STOP).
// It wakes when the first finger lifts: a hand can stay on the glass.  Until then nothing of that touch is a gesture, as
// nobody can see the page that it would be for, and what is left of it does nothing on the page that comes up
let woke = false;              // the touch that lifts now has woken the screen
function wakes(e) {
  if (!ui.sleep || !(at.delete(e.pointerId) || stops.delete(e.pointerId))) return false;
  drop(); spent = woke = true; down = null; acts.wake(); return true;
}

export function listen(root, fresh) {
  if (fresh) upToDate = fresh;
  root.addEventListener('pointerdown', (e) => {
    if (e.button && !ui.sleep) return;
    // (the first finger on the glass: whatever was down before is not, also when nobody said that it lifted)
    if (e.isPrimary) { at.clear(); stops.clear(); }
    const lost = soft(e.target, e.timeStamp), stills = e.pointerType !== 'mouse' && glides(e.target, e.timeStamp), unsure = stills && (e.timeStamp - glide.t >= REST || doubt?.now === glide); open = !glide.over; takes = false; thrown = 0; if (e.isPrimary) went.clear(); went.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0, up: false, side: false, over: 0, late: performance.now() - e.timeStamp }); if (!e.getCoalescedEvents) counts();
    took.delete(e.pointerId); up = null; told = firm = woke = false; const stop = usable(e);
    for (const [n, d] of before) if (d.till < performance.now()) before.delete(n);
    const d = down?.till ? down : paid; paid = null;
    if (d && d.finger !== e.pointerId) { before.set(d.finger, { ...d, spent: spent || took.has(d.finger), waits: performance.now() - e.timeStamp > LATE }); if (d === down) down = null; }   // (a mouse is always the same one)
    if (isStop(stop)) { late = []; steps.clear(); stops.set(e.pointerId, onStop(stop, e, e.timeStamp)); tapped = follows(e); if (at.size) { drop(); spent = true; } return; }
    const where = tapped = follows(e), isNew = (el) => early(el, e, where);
    const p = point(e); rest(); spent = false; at.set(e.pointerId, p);
    if (stops.size || ui.sleep) { drop(); spent = true; return; }
    if (at.size === 1) { const el = usable(e); down = { el, by: el && gap(el, e), id: el && id(el), x: e.clientX, y: e.clientY, t: e.timeStamp, finger: e.pointerId, early: isNew(el), soft: lost, unsure: unsure && e.target }; if (el && !down.early) where.key = which(el); }
    if (at.size === 2) {
      const [a, b] = [...at.values()], zoom = own(e, '[data-zoom]'), grid = own(e, '[data-grid]');
      drop(); spent = true;
      if (zoom || grid) g = { kind: 'pinch', zoom, grid, d: dist(a, b), k: ui.zoom.k, cols: ui.cols, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    if (at.size > 2) return;
    drop();
    if (stills && !unsure) { spent = true; return; }
    // (what has only just come up: the hold begins once it has been there for long enough.  And what may still glide: once it is known that it doesn't)
    const soon = (el, kind, start) => { if (!isNew(el) && !unsure) return start(); g = { kind, el, id: id(el), act: el.dataset.act, p, y: lies(el), t: e.timeStamp, timer: setInterval(() => { if (looked(el, e, performance.now()) && (!unsure || still(el, e.timeStamp))) { drop(); start(); } }, 50) }; };
    const el = usable(e), slide = e.target.closest('[data-slide]:not([data-off])'), long = e.target.closest('[data-long]'), zoom = own(e, '[data-zoom]');
    if (slide && looks(slide)) { spent = true; toast(LOOK); }
    else if (slide) { const was = pending(slide), v = was ? was.v : value(slide); g = { kind: 'slide', el: slide, id: id(slide), fresh: isNew(slide) && e, unsure: unsure && slide, y: unsure && lies(slide), t: e.timeStamp, p, v, now: v, tap: true, least: outside(slide, v) ? slide.clientWidth * slide.dataset.step / (slide.dataset.max - slide.dataset.min) : 0, seen: was?.seen || new Set([value(slide)]) }; }
    else if (el?.dataset.hold) { if (!looks(el)) soon(el, 'hold', () => hold(el, { p, y: lies(el) })); }   // (a screen that only looks: the lift says why)
    else if (long && !long.disabled) soon(long, 'long', () => {
      long.dataset.held = '1';
      g = { kind: 'long', el: long, id: id(long), p, y: lies(long), t: e.timeStamp, timer: setTimeout(() => { const sel = long.dataset.sweep, was = g.id; upToDate(); if (g?.el !== long) return; drop(); spent = true; if (!there(long, was)) return; if (looks(long)) return toast(LOOK); run(long, long.dataset.long, { ...p, el: long }); if (sel) g = { kind: 'sweep', p }; }, 500) };
    }); else if (zoom) g = { kind: 'pan', zoom, p, last: p };
    else g = { kind: 'free', p, t: e.timeStamp, sheet: null, can: e.target.closest('.body[data-more]') ? null : e.target.closest('[data-drag]') };   // (a long text is for reading: there a finger scrolls)
  });

  addEventListener('pointermove', (e) => {
    if (!at.has(e.pointerId)) return;
    const p = point(e); at.set(e.pointerId, p); strays(e);
    if (!g) return;
    const dx = p.x - g.p?.x, dy = p.y - g.p?.y, far = Math.hypot(dx, dy);
    if (g.kind === 'pinch' && at.size >= 2) {
      const [a, b] = [...at.values()], d = dist(a, b), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (g.zoom) { const c = inside(g.zoom, mid); zoomTo(g.zoom, g.k * d / g.d, c.x, c.y, mid.x - g.mid.x, mid.y - g.mid.y); g.mid = mid; g.d = d; g.k = ui.zoom.k; }
      else { const n = Math.min(6, Math.max(2, Math.round(g.cols * g.d / d))); if (n !== ui.cols) set({ cols: n }); }
    } else if (g.kind === 'slide') {
      // (one that goes more up or down than sideways is there to scroll, whether there is something to scroll or not.  It means no
      // other value, so the bar shows what it had.  least: from a value outside of the bar it takes a step's width to be a slide, as
      // that brings it to the end of the bar at once)
      if (far > 8) g.moved = true;
      g.side = Math.abs(dx) > Math.abs(dy); g.tap = !g.moved || (g.side && Math.abs(dx) < g.least);
      if (!g.side || g.tap) unslide(); else { const r = g.el.clientWidth, { min, max } = g.el.dataset; g.now = slideTo(g.el, g.v + dx / r * (max - min)); }
    } else if (g.kind === 'hold') { if (far > 60) drop(), spent = true; }
    else if (g.kind === 'long') { if (far > 14) { const q = g; drop(); g = { kind: 'free', p: q.p, t: q.t, can: null }; } }
    else if (g.kind === 'pan') { if (far > 8) { spent = true; zoomTo(g.zoom, ui.zoom.k, 0, 0, p.x - g.last.x, p.y - g.last.y); } g.last = p; }
    else if (g.kind === 'sweep') { const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sweep]'); if (el && !ui.sel.has(+el.dataset.arg)) { ui.sel.add(+el.dataset.arg); set({}); } }
    else if (g.kind === 'free' && g.can && !g.sheet && dy > 14 && dy > Math.abs(dx)) { g.sheet = g.can; g.sheet.dataset.moving = '1'; spent = true; }
    if (g?.sheet) g.sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
  });

  const end = (e, cancelled, unclear) => {
    if (cancelled === true) down = null; else if (down) down.till = performance.now() + 700;
    if (!at.delete(e.pointerId) || !g) return;
    const q = g, p = point(e), dx = p.x - q.p?.x, dy = p.y - q.p?.y;
    if (q.kind === 'pinch') { if (!at.size) g = null; return; }
    const sends = !cancelled && q.kind === 'slide' && (q.tap || (q.side && !(large() && e.pointerType !== 'mouse'))) && !(q.fresh && (q.tap || !looked(q.el, q.fresh, e.timeStamp))); if (sends) ui.slide = null;   // (it goes on showing what goes out.  Where the page is enlarged a finger has moved that, and not the bar)
    drop();
    if (cancelled) return;
    if (q.kind === 'slide') {
      spent = true; if (!sends) return;
      const go = () => {
        // a touch that does not slide: one step towards the finger.  (outside of the bar its knob says nothing of the value: then it is the
        // half of the bar that is touched)
        if (q.tap) {
          const r = q.el.getBoundingClientRect(), { min, max } = q.el.dataset, x = (p.x - r.x / k()) / (r.width / k()), to = stepOf(q.el, q.v, x > (outside(q.el, q.v) ? .5 : (q.v - min) / (max - min)) ? 1 : -1);
          if (to === null) return beyond(q.el, q.v);
          q.now = slideTo(q.el, to); ui.slide = null;
        }
        // (nor does one that slips a little and ends where it began)
        send({ el: q.el, id: q.id, v: q.now, seen: q.seen, step: q.tap || Math.abs(q.now - q.v) <= +q.el.dataset.step });
      };
      q.till = performance.now() + 700; const does = () => { if (!waits(q, () => there(q.el, q.id) && go())) go(); };
      // (the bar was under a finger that may have scrolled the page: a step counts once the browser makes a tap of it, as it does on a button.  By then the one before it can have gone out)
      if (unclear && (q.tap || Math.abs(dx) <= 8)) steps.set(e.pointerId, { till: q.till, go: () => { if (!there(q.el, q.id)) return; const was = q.tap && pending(q.el); if (was) { q.v = was.v; q.seen = was.seen; } does(); } });
      else does();
    } else if (q.sheet) { if (dy > 130) acts.sheet(''); }
    else if (q.kind === 'free' && Math.abs(dx) > 110 && Math.abs(dx) > 2 * Math.abs(dy) && e.timeStamp - q.t < 700) { spent = true; acts.flick(dx > 0 ? -1 : 1); }
  };
  // (one that the browser may have taken, and said nothing of it: see strays.  The browser begins to scroll once the page has answered, so what it
  // does with that finger is still to come, whenever that has lifted.  One that it has taken for sure is over as it is with pointercancel: it was there
  // to scroll, and presses nothing when it lifts, however long it was down.  If the browser makes a tap of it all the same, it hasn't)
  addEventListener('pointerup', (e) => {
    last = e.pointerId; const f = went.get(last), mine = down?.finger === last ? down : {}; let of = null, taken = false; went.delete(last);
    if (f && e.pointerType !== 'mouse') {
      strays(e, f); if (f.far >= FAR) { thrown = e.timeStamp; mine.far = true; }
      const up = (f.up || f.hid) && pans(e.target, true), side = (f.side || f.hid) && pans(e.target, false);
      if ((up || side) && e.timeStamp - f.over < TOLD) { of = scrolled(e.target); mine.unclear = true; taken = f.late > LATE && f.far >= FAR && (f.hid ? up && side : up === f.up && side === f.side) && of.some((el) => el !== document || large() || root$.scrollHeight > root$.clientHeight + 1); }
    }
    if (wakes(e)) return;
    pressStop(last, e, e.timeStamp); const here = at.has(last); end(e, taken && 'taken', !!of?.length);
    if (of) doubts(last, of);
    if (here && !taken && e.pointerType !== 'mouse') { up = e; if (!told) lift(); }
  });
  // (took: where the page is busy, a browser can say that of the next finger, and make a tap of that all the same: by then something else has slid there)
  addEventListener('pointercancel', (e) => { if (e.pointerType !== 'mouse') sweeps(scrolled(e.target), e.timeStamp); went.delete(e.pointerId); took.add(e.pointerId); if (wakes(e)) return; stops.delete(e.pointerId); end(e, true); });
  // (a browser makes a mouse of the finger once it is up, which would take the focus to what has come up under it.  So
  // there is no tap of it either, nor of one that has slipped: the next one is that of a screen reader, and counts.  Not while more of the
  // hand is on the glass)
  root.addEventListener('touchend', (e) => { if (!woke) return; if (e.cancelable) e.preventDefault(); if (!e.touches.length) spent = false; });

  // (a tap is for what the button was when the finger came down on it.  The page can be drawn anew before it
  // lifts, with another button in that place or the same one for something else.  Not STOP: nothing keeps that from being
  // pressed.  A key and a screen reader tap without a finger.  So do a voice, a switch and the space bar, and none of them can
  // hold a button that way: that is said, or it would look broken)
  // (beside: it was let go next to its button, on what that lies on, as to call the tap off)
  // (early: it had only just come up when the finger came down, and nobody has seen it.  What is there now says that itself)
  const other = (el, d) => (!d || !el || d.till < performance.now() || isStop(el) ? '' : d.early ? 'early' : d.id === id(el) ? '' : [...el.querySelectorAll('[data-act]')].some((x) => id(x) === d.id) ? 'beside' : 'changed');
  // (unsure: by the frame that tells, what the page took to be under the finger can turn out to be somewhere else)
  const press = (el, d, t) => { if (waits(d, () => { const is = hit(d, { clientX: d.x, clientY: d.y }); d.till = Infinity; if (is === el) press(el, d, t); else if (is) toast(JUST); })) return; const o = other(el, d); if (o) return void (o === 'changed' && toast(JUST)); if (el && looks(el)) return toast(LOOK); if (el?.dataset.hold) return void (d || toast(HOLD)); if (el) tap(el, t); };
  root.addEventListener('click', (e) => {
    // (a finger on STOP has pressed it already, see pressStop.  Where the tap has no number it isn't known whose it is, and it is no second one)
    echo = echo.filter((q) => performance.now() - q.t < 700); if (e.detail && e.pointerId === undefined && isStop(usable(e)) && echo.shift()) return;
    // (Safari has no number for it: then it is the first one that has come down there and still waits for its tap, as they come one after the other.  One
    // waits only where the page is busy, and heard of the next finger before that tap: else that has come, or there is none)
    const n = e.pointerId ?? [...before].find(([, d]) => d.waits && !d.far && d.till > performance.now() && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 2 * FAR)?.[0] ?? last, old = before.get(n);
    if (e.detail) { clears(n); const step = steps.get(n); steps.delete(n); if (step?.till > performance.now()) step.go(); before.delete(n); if (paid?.finger === n) paid = null; if (took.has(n)) return; if (old) return void (old.spent || press(usable(e), old, e.timeStamp)); }   // (that of a finger before the last one)
    // (what the last finger did is nothing to a key or a screen reader)
    const d = e.detail ? down : null, was = spent && !!e.detail; down = null; spent = false; if (!was) press(usable(e), d, e.timeStamp);
  });
  // A browser makes no tap of a touch that takes longer than its own long press (0.7 s in Chrome on a phone, 0.65 s elsewhere, less on some phones), and
  // nobody is told: a Pause that was pressed firmly did nothing.  So a finger that stays longer than for a tap presses when it
  // lifts.  Up to its long press the browser makes a tap of it all the same: that comes down on what the page has there by then,
  // and presses nothing (took), nor does it take the focus from a dialog that has just opened (mousedown).  The same for a short one that
  // the browser may take for something else (soft).  But not one that the browser may have scrolled with (unclear): if it hasn't, its tap says so, and presses.
  // On the display only lists scroll, of files and of what can be chosen, and none of that moves anything: there one that slips a little still counts
  //   (the page was busy, and the tap of a finger before this one is still to come: that comes first, as it may be for what this one depends on, such as the
  // step of a move.  So this one is looked at again until that has come, unless its own tap is there first.  Where the first one gets none, nobody knows what it
  // was for: then this one has to be made again, and that is said)
  //   (a finger that has hardly moved is where it came down: a browser takes that place for all of a tap, and moves it onto a button
  // that the finger was only near.  One that rolls while it stays is still on its button, and one that slides is not)
  //   (a phone lets a page start a video at the end of a touch, and not when a pointer lifts: so it is that, where there is a touch.
  // What the finger came down on is told of it, also when it is on the page no more by then)
  const lift = (after) => {
    const e = up, d = down; up = null; if (!e || !d || spent || (e.timeStamp - d.t < 300 && !d.soft)) return;
    const b = [...before.values()].find((b) => b.waits && !b.spent && !b.far && b.el && b.till > performance.now());
    if (b) return void setTimeout(() => { if (down !== d || up) return; if (before.get(b.finger) === b && b.till <= performance.now()) return void toast(JUST); up = e; lift(true); }, 30);
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y), still = far < 15; if (d.unclear && (!still || narrow() || large())) return;
    const el = hit(d, still ? { clientX: d.x, clientY: d.y } : e);
    if (el && (still || (e.timeStamp - d.t >= 300 && far < 30 && id(el) === d.id))) { took.add(e.pointerId); paid = e.timeStamp - d.t < 700 ? d : null; down = null; firm = true; press(el, after ? { ...d, till: Math.max(d.till, performance.now() + 50) } : d); }   // (after: what it came down on still has to be the same)
  };
  root.addEventListener('mousedown', (e) => { if (firm) e.preventDefault(); });
  root.addEventListener('dblclick', (e) => { const box = e.target.closest('[data-zoom]'); if (box) { const c = inside(box, point(e)); zoomTo(box, ui.zoom.k > 1.2 ? 1 : 2.5, c.x, c.y); } });
  // Two fingers belong to this page, not to the browser, but where they enlarge it (see pin).  One of them on STOP presses that
  const ours = () => (large() ? '.stop' : narrow() ? '.stop,[data-zoom],[data-grid]' : '*');
  const ended = (e) => { told = false; if (!e.touches.length) throws(e.timeStamp); lift(); }, moves = (e) => { stirs = e.timeStamp; for (const f of went.values()) if (f.asks) guess(f); };
  root.addEventListener('touchstart', (e) => {
    told = true; e.target.addEventListener('touchend', ended, { once: true }); e.target.addEventListener('touchmove', moves, { passive: true });
    if (e.touches.length > 1 && e.cancelable && [...e.touches].some((f) => f.target.closest?.(ours()))) e.preventDefault();
    const stop = usable(e); if (isStop(stop)) for (const f of e.changedTouches) stops.set(`t${f.identifier}`, onStop(stop, f, e.timeStamp));
  }, { passive: false });
  addEventListener('touchend', (e) => { for (const f of e.changedTouches) pressStop(`t${f.identifier}`, f, e.timeStamp); });
  addEventListener('touchcancel', (e) => { for (const f of e.changedTouches) stops.delete(`t${f.identifier}`); });
  let turned = 0;
  root.addEventListener('wheel', (e) => {
    const box = own(e, '[data-zoom]'), grid = own(e, '[data-grid]');
    if (box) { e.preventDefault(); const c = inside(box, point(e)); zoomTo(box, ui.zoom.k * Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .003)), c.x, c.y); }
    else if (e.ctrlKey && (grid || !(narrow() || large()))) { e.preventDefault(); if (grid && Math.abs(turned += e.deltaY) > 25) { set({ cols: Math.min(6, Math.max(2, ui.cols + Math.sign(turned))) }); turned = 0; } }
  }, { passive: false });
  for (const n of ['contextmenu', 'dragstart', 'selectstart']) root.addEventListener(n, (e) => e.preventDefault());
  root.addEventListener('keydown', (e) => {
    down = null; late = []; steps.clear();
    const bar = e.target.closest('[data-slide]:not([data-off])');
    if (bar && (e.key in STEP || e.key === 'Home' || e.key === 'End')) { e.preventDefault(); return looks(bar) ? toast(LOOK) : slideKey(bar, e.key); }
    rest();
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // A key held down repeats, and a browser makes a tap of every repeat:
    // STOP would confirm itself
    if (e.repeat) return e.key === 'Enter' || e.target.tagName !== 'BUTTON' ? e.preventDefault() : undefined;
    spent = false;
    const el = usable(e);
    if (el?.dataset.hold) { if (e.key === 'Enter') { e.preventDefault(); drop(); if (looks(el)) toast(LOOK); else hold(el, { key: true }); } }
    else if (el && el === e.target && el.tagName !== 'BUTTON') { e.preventDefault(); run(el, el.dataset.act); }   // an object on the bed
  });
  root.addEventListener('focusout', (e) => { rest(); if (g?.key && g.el === e.target) drop(); });
  addEventListener('blur', () => { if (g?.kind === 'hold') drop(); });   // the key comes up in another window
  root.addEventListener('keyup', (e) => { if (g?.kind !== 'hold') return; const brief = g.key && e.key === 'Enter'; drop(); if (brief) toast(HOLD); });
}
