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
//
// With a mouse or a trackpad: pinch on the trackpad, or ctrl and wheel.
import { ui, set, acts } from './ui.js';

const at = new Map();          // fingers that are down
let g = null;                  // the gesture under way
let spent = false;             // the lift that follows is no tap
const k = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--k')) || 1;
const point = (e) => ({ x: e.clientX / k(), y: e.clientY / k() });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const usable = (e) => { const el = e.target.closest?.('[data-act]'); return el && !el.disabled ? el : null; };
const run = (el, name, extra) => acts[name]?.(el.dataset.arg ?? '', extra);

function drop() {
  if (!g) return;
  clearTimeout(g.timer); if (g.el) delete g.el.dataset.held;
  if (g.sheet) { g.sheet.style.transform = ''; delete g.sheet.dataset.moving; }
  if (g.kind === 'slide') ui.slide = null;
  g = null;
}
export const zoomStyle = () => `transform:translate(${ui.zoom.x.toFixed(1)}px,${ui.zoom.y.toFixed(1)}px) scale(${ui.zoom.k.toFixed(3)})`;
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
  el.querySelector('output').textContent = v === 0 && zero ? zero : v + unit;
  return v;
}

export function listen(root) {
  root.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const p = point(e); spent = false; at.set(e.pointerId, p);
    if (at.size === 2) {
      const [a, b] = [...at.values()], zoom = e.target.closest('[data-zoom]'), grid = e.target.closest('[data-grid]');
      drop(); spent = true;
      if (zoom || grid) g = { kind: 'pinch', zoom, grid, d: dist(a, b), k: ui.zoom.k, cols: ui.cols, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    if (at.size > 2) return;
    drop();
    const el = usable(e), slide = e.target.closest('[data-slide]:not([data-off])'), long = e.target.closest('[data-long]'), zoom = e.target.closest('[data-zoom]');
    if (slide) g = { kind: 'slide', el: slide, p, v: +slide.dataset.value, now: +slide.dataset.value };
    else if (el?.dataset.hold) {
      el.dataset.held = '1';
      g = { kind: 'hold', el, p, timer: setTimeout(() => { drop(); spent = true; run(el, el.dataset.act); }, 600) };
    } else if (long && !long.disabled) {
      long.dataset.held = '1';
      g = { kind: 'long', el: long, p, t: e.timeStamp, timer: setTimeout(() => { const sel = long.dataset.sweep; drop(); spent = true; run(long, long.dataset.long, { ...p, el: long }); if (sel) g = { kind: 'sweep', p }; }, 500) };
    } else if (zoom) g = { kind: 'pan', zoom, p, last: p };
    else g = { kind: 'free', p, t: e.timeStamp, sheet: null, can: e.target.closest('[data-drag]') };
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
    if (!at.delete(e.pointerId) || !g) return;
    const q = g, p = point(e), dx = p.x - q.p?.x, dy = p.y - q.p?.y;
    if (q.kind === 'pinch') { if (!at.size) g = null; return; }
    drop();
    if (cancelled) return;
    if (q.kind === 'slide') {
      spent = true;
      // a touch that does not slide: one step towards the finger
      if (!q.moved) { const r = q.el.getBoundingClientRect(), { min, max, step } = q.el.dataset, x = (p.x - r.x / k()) / (r.width / k()); q.now = slideTo(q.el, q.v + (x > (q.v - min) / (max - min) ? 1 : -1) * step); ui.slide = null; }
      acts[`slide-${q.el.dataset.slide}`]?.(q.now);
    } else if (q.sheet) { if (dy > 130) acts.sheet(''); }
    else if (q.kind === 'free' && Math.abs(dx) > 110 && Math.abs(dx) > 2 * Math.abs(dy) && e.timeStamp - q.t < 700) { spent = true; acts.flick(dx > 0 ? -1 : 1); }
  };
  addEventListener('pointerup', (e) => end(e, false));
  addEventListener('pointercancel', (e) => end(e, true));

  root.addEventListener('click', (e) => { if (spent) { spent = false; return; } const el = usable(e); if (el && !el.dataset.hold) run(el, el.dataset.act); });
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
  // Keyboard: Enter held, as a finger
  root.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.repeat) return; const el = usable(e); if (el?.dataset.hold) { e.preventDefault(); drop(); el.dataset.held = '1'; g = { kind: 'hold', el, timer: setTimeout(() => { drop(); run(el, el.dataset.act); }, 600) }; } });
  root.addEventListener('keyup', () => { if (g?.kind === 'hold') drop(); });
}
