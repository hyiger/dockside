// What fingers do.  Every gesture has a button somewhere that does the
// same; a gesture is the quick way, never the only one.
//
//   tap               data-act
//   hold a button     data-act with data-hold     0.6 s, starts what moves or heats
//   long press        data-long                   0.5 s, the action gets the place
//   slide             data-slide                  relative: a touch alone changes one step
//   pinch, drag       data-zoom, data-grid        zoom and pan; pictures per row
//   drag down         data-drag                   puts a sheet away
//   flick sideways    anywhere else               back, or the next tab
//   anything          in the dark                 wakes the screen, and does nothing else
//
// With a mouse or a trackpad: pinch on the trackpad, or ctrl and wheel.
// With a keyboard: Enter for a tap, held for a hold, the arrows on a bar.
import { ui, set, acts, toast, looks, LOOK, scale, commands } from './ui.js';
import { standsOn } from './store.js';

const at = new Map();          // fingers that are down
let g = null;                  // the gesture under way
let spent = false;             // the lift that follows is no tap
let down = null;               // { id, till }: what the finger came down on (till: how long after the lift its tap can come)
const k = scale;
const point = (e) => ({ x: e.clientX / k(), y: e.clientY / k() });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// STOP has a way of its own: see pressStop
const isStop = (el) => !!el && ['estop', 'rehalt'].includes(el.dataset.act);
const usable = (e) => { const el = e.target.closest?.('[data-act]'); return el && !el.disabled ? el : null; };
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
addEventListener('scroll', (e) => { if (e.target.matches?.('.re>.scroll')) more(e.target); }, true);
// After every drawing: lets go of what is not there any more, and marks a
// dialog whose text is longer than the screen
export function settle() {
  drawn = standsOn();
  // (first, before anything is measured: what a screen that only looks can not do)
  for (const el of document.querySelectorAll('#screen [data-act], #screen [data-slide], #screen [data-long]')) if (looks(el) && !el.disabled && !el.dataset.off) { el.dataset.look = '1'; el.setAttribute('aria-disabled', 'true'); }
  const b = document.querySelector('.dlg .body'); if (b) b.toggleAttribute('data-more', b.scrollHeight > b.clientHeight + 1);
  for (const el of document.querySelectorAll('.re>.scroll')) more(el);
  if (g?.el && !there(g.el, g.id)) {
    // (the same button, and something else behind it.  One that is off by now says itself why)
    if (g.kind === 'hold' && g.el.isConnected && !g.el.disabled && g.el.dataset.act === g.act && id(g.el) !== g.id) setTimeout(() => toast(CHANGED), 0);
    drop(); spent = true;
  }
  if (typed && !there(typed.el, typed.id)) { clearTimeout(typed.timer); if (!typed.t) ui.slide = null; typed = null; }
  refit();
}
const JUST = 'This has just changed. Check it, then tap again.';
const CHANGED = 'This changed while you were holding. Check it, then hold again.';
// What the printer has told and is not drawn yet.  A page is drawn some times a second only, so before
// something goes out to the printer the page is drawn as things are now, and what was pressed has to be
// there still, with the same behind it.  (listen: the page gives this)
let upToDate = () => {};
function hold(el, more) {
  const was = id(el); el.dataset.held = '1';
  const mine = g = { kind: 'hold', el, id: was, act: el.dataset.act, ...more, timer: setTimeout(() => { upToDate(); if (g !== mine) return; drop(); spent = true; if (there(el, was)) run(el, el.dataset.act); }, 600) };
}
// (a tap that sends something: the same.  STOP is none of them, nothing comes before it)
function tap(el) {
  if (commands(el)) { const was = id(el); upToDate(); if (!there(el, was)) return void (el.isConnected && !el.disabled && toast(JUST)); }
  run(el, el.dataset.act);
}

function drop() {
  if (!g) return;
  clearTimeout(g.timer); if (g.el) delete g.el.dataset.held;
  if (g.sheet) { g.sheet.style.transform = ''; delete g.sheet.dataset.moving; }
  if (g.kind === 'slide') ui.slide = null;
  g = null;
}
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
  const z = ui.zoom, n = Math.min(6, Math.max(1, scale)), w = box.clientWidth, h = box.clientHeight;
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

// The arrows on a bar.  It shows every step at once and sends the last one
// when the keys rest, so that a key held down is one command and not fifty.
const STEP = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 };
// Until the printer says the new value, the next step goes on from what was
// sent.  That is for this bar only, and over once it shows another value.
let typed = null;              // { el, id, v, seen, timer, t }: t is when it was sent
const value = (el) => +el.dataset.value;
const pending = (el) => (typed && typed.el === el && there(el, typed.id) && (!typed.t || (Date.now() - typed.t < 1500 && typed.seen.has(value(el)))) ? typed : null);
function slideKey(el, key) {
  const { min, max, step } = el.dataset, was = pending(el);
  clearTimeout(typed?.timer);
  typed = { el, id: id(el), step: key in STEP, seen: was?.seen || new Set([value(el)]), v: slideTo(el, key === 'Home' ? +min : key === 'End' ? +max : (was ? was.v : value(el)) + STEP[key] * step), timer: setTimeout(rest, 350) };
}
function rest() {
  if (!typed || typed.t) return;
  clearTimeout(typed.timer); ui.slide = null;
  if (there(typed.el, typed.id)) send(typed); else typed = null;
}
function send(q) {
  typed = q; q.t = Date.now(); q.seen.add(q.v);
  Promise.resolve(acts[`slide-${q.el.dataset.slide}`]?.(q.v, q.step && q.seen)).then((ok) => { if (ok === false && typed === q) typed = null; });   // refused
}

// STOP is pressed in a hurry: with a second finger or the heel of the hand on the glass, or with a
// finger that slips.  None of that may keep it from being pressed, and a browser makes no tap of such a
// touch.  So it counts when the finger lifts on it, wherever on it, whatever the others do.  A finger that was
// down already when another one pressed it does nothing more: a palm on STOP is one press, not two.
const stops = new Map();       // fingers that came down on STOP: which one it was, and when
let pressed = 0;               // when a finger has pressed it last
let swallow = false;           // the tap that the browser may make of the same finger is no second one
function pressStop(e) {
  const was = stops.get(e.pointerId); if (!was || !stops.delete(e.pointerId)) return;
  swallow = true; down = null;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-act]');
  if (!isStop(el) || el.disabled || el.dataset.act !== was.act || was.t <= pressed) return;
  pressed = performance.now(); run(el, was.act);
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
    swallow = woke = false; const stop = usable(e);
    if (isStop(stop)) { stops.set(e.pointerId, { act: stop.dataset.act, t: performance.now() }); if (at.size) { drop(); spent = true; } return; }
    const p = point(e); rest(); spent = false; at.set(e.pointerId, p);
    if (stops.size || ui.sleep) { drop(); spent = true; return; }
    if (at.size === 1) { const el = usable(e); down = { id: el && id(el) }; }
    if (at.size === 2) {
      const [a, b] = [...at.values()], zoom = e.target.closest('[data-zoom]'), grid = e.target.closest('[data-grid]');
      drop(); spent = true;
      if (zoom || grid) g = { kind: 'pinch', zoom, grid, d: dist(a, b), k: ui.zoom.k, cols: ui.cols, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    if (at.size > 2) return;
    drop();
    const el = usable(e), slide = e.target.closest('[data-slide]:not([data-off])'), long = e.target.closest('[data-long]'), zoom = e.target.closest('[data-zoom]');
    if (slide && looks(slide)) { spent = true; toast(LOOK); }
    else if (slide) { const was = pending(slide), v = was ? was.v : value(slide); g = { kind: 'slide', el: slide, id: id(slide), p, v, now: v, seen: was?.seen || new Set([value(slide)]) }; }
    else if (el?.dataset.hold) { if (!looks(el)) hold(el, { p }); }   // (a screen that only looks: the lift says why)
    else if (long && !long.disabled) {
      long.dataset.held = '1';
      g = { kind: 'long', el: long, id: id(long), p, t: e.timeStamp, timer: setTimeout(() => { const sel = long.dataset.sweep, was = g.id; upToDate(); if (g?.el !== long) return; drop(); spent = true; if (!there(long, was)) return; if (looks(long)) return toast(LOOK); run(long, long.dataset.long, { ...p, el: long }); if (sel) g = { kind: 'sweep', p }; }, 500) };
    } else if (zoom) g = { kind: 'pan', zoom, p, last: p };
    else g = { kind: 'free', p, t: e.timeStamp, sheet: null, can: e.target.closest('.body[data-more]') ? null : e.target.closest('[data-drag]') };   // (a long text is for reading: there a finger scrolls)
  });

  addEventListener('pointermove', (e) => {
    if (!at.has(e.pointerId)) return;
    const p = point(e); at.set(e.pointerId, p);
    if (!g) return;
    const dx = p.x - g.p?.x, dy = p.y - g.p?.y, far = Math.hypot(dx, dy);
    if (g.kind === 'pinch' && at.size >= 2) {
      const [a, b] = [...at.values()], d = dist(a, b), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (g.zoom) { const c = inside(g.zoom, mid); zoomTo(g.zoom, g.k * d / g.d, c.x, c.y, mid.x - g.mid.x, mid.y - g.mid.y); g.mid = mid; g.d = d; g.k = ui.zoom.k; }
      else { const n = Math.min(6, Math.max(2, Math.round(g.cols * g.d / d))); if (n !== ui.cols) set({ cols: n }); }
    } else if (g.kind === 'slide') {
      if (far > 8) g.moved = true;
      if (g.moved) { const r = g.el.clientWidth, { min, max } = g.el.dataset; g.now = slideTo(g.el, g.v + dx / r * (max - min)); }
    } else if (g.kind === 'hold') { if (far > 60) drop(), spent = true; }
    else if (g.kind === 'long') { if (far > 14) { const q = g; drop(); g = { kind: 'free', p: q.p, t: q.t, can: null }; } }
    else if (g.kind === 'pan') { if (far > 8) { spent = true; zoomTo(g.zoom, ui.zoom.k, 0, 0, p.x - g.last.x, p.y - g.last.y); } g.last = p; }
    else if (g.kind === 'sweep') { const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sweep]'); if (el && !ui.sel.has(+el.dataset.arg)) { ui.sel.add(+el.dataset.arg); set({}); } }
    else if (g.kind === 'free' && g.can && !g.sheet && dy > 14 && dy > Math.abs(dx)) { g.sheet = g.can; g.sheet.dataset.moving = '1'; spent = true; }
    if (g?.sheet) g.sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
  });

  const end = (e, cancelled) => {
    if (cancelled) down = null; else if (down) down.till = Date.now() + 700;
    if (!at.delete(e.pointerId) || !g) return;
    const q = g, p = point(e), dx = p.x - q.p?.x, dy = p.y - q.p?.y;
    if (q.kind === 'pinch') { if (!at.size) g = null; return; }
    drop();
    if (cancelled) return;
    if (q.kind === 'slide') {
      spent = true;
      // a touch that does not slide: one step towards the finger
      if (!q.moved) { const r = q.el.getBoundingClientRect(), { min, max, step } = q.el.dataset, x = (p.x - r.x / k()) / (r.width / k()); q.now = slideTo(q.el, q.v + (x > (q.v - min) / (max - min) ? 1 : -1) * step); ui.slide = null; }
      // (nor does one that slips a little and ends where it began)
      send({ el: q.el, id: q.id, v: q.now, seen: q.seen, step: !q.moved || Math.abs(q.now - q.v) <= +q.el.dataset.step });
    } else if (q.sheet) { if (dy > 130) acts.sheet(''); }
    else if (q.kind === 'free' && Math.abs(dx) > 110 && Math.abs(dx) > 2 * Math.abs(dy) && e.timeStamp - q.t < 700) { spent = true; acts.flick(dx > 0 ? -1 : 1); }
  };
  addEventListener('pointerup', (e) => { if (wakes(e)) return; pressStop(e); end(e, false); });
  addEventListener('pointercancel', (e) => { if (wakes(e)) return; stops.delete(e.pointerId); end(e, true); });
  // (a browser makes a mouse of the finger once it is up, which would take the focus to what has come up under it.  So
  // there is no tap of it either, nor of one that has slipped: the next one is that of a screen reader, and counts.  Not while more of the
  // hand is on the glass)
  root.addEventListener('touchend', (e) => { if (!woke) return; if (e.cancelable) e.preventDefault(); if (!e.touches.length) spent = false; });

  // (a tap is for what the button was when the finger came down on it.  The page can be drawn anew before it
  // lifts, with another button in that place or the same one for something else.  Not STOP: nothing keeps that from being
  // pressed.  A key and a screen reader tap without a finger)
  // (beside: it was let go next to its button, on what that lies on, as to call the tap off)
  const other = (el) => { const d = down; down = null; return !d || !el || d.till < Date.now() || isStop(el) || d.id === id(el) ? '' : [...el.querySelectorAll('[data-act]')].some((x) => id(x) === d.id) ? 'beside' : 'changed'; };
  root.addEventListener('click', (e) => { if (swallow && e.detail) { swallow = spent = false; return; } if (spent && !(isStop(usable(e)) && !e.detail)) { spent = false; down = null; return; } const el = usable(e); const o = other(el); if (o) return void (o === 'changed' && toast(JUST)); if (el && looks(el)) return toast(LOOK); if (el && !el.dataset.hold) tap(el); });
  root.addEventListener('dblclick', (e) => { const box = e.target.closest('[data-zoom]'); if (box) { const c = inside(box, point(e)); zoomTo(box, ui.zoom.k > 1.2 ? 1 : 2.5, c.x, c.y); } });
  // Two fingers belong to this page, not to the browser
  root.addEventListener('touchstart', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
  let turned = 0;
  root.addEventListener('wheel', (e) => {
    const box = e.target.closest('[data-zoom]'), grid = e.target.closest('[data-grid]');
    if (box) { e.preventDefault(); const c = inside(box, point(e)); zoomTo(box, ui.zoom.k * Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .003)), c.x, c.y); }
    else if (e.ctrlKey) { e.preventDefault(); if (grid && Math.abs(turned += e.deltaY) > 25) { set({ cols: Math.min(6, Math.max(2, ui.cols + Math.sign(turned))) }); turned = 0; } }
  }, { passive: false });
  for (const n of ['contextmenu', 'dragstart', 'selectstart']) root.addEventListener(n, (e) => e.preventDefault());
  root.addEventListener('keydown', (e) => {
    down = null;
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
  root.addEventListener('keyup', () => { if (g?.kind === 'hold') drop(); });
}
