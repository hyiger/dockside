// Dockside: puts the pages together and hands taps to the actions
import { morph } from './morph.js';
import { s, connect, onChange, rpc } from './store.js';
import { ui, set, acts, icon, printing, esc } from './ui.js';
import { home } from './screens/home.js';
import { files } from './screens/files.js';
import { filament } from './screens/filament.js';
import { control } from './screens/control.js';
import { care } from './screens/care.js';
import { flow, dialog, followPrompt } from './screens/flow.js';
import { sheet } from './screens/sheets.js';
import { fatal, trouble } from './screens/problem.js';
import { Moonraker } from './api/moonraker.js';

const q = new URLSearchParams(location.search), root = document.getElementById('screen');
const VIEWS = { home, files, filament, control, care };
const NAV = [['home', 'home', 'Home'], ['files', 'files', 'Files'], ['filament', 'filament', 'Filament'], ['control', 'control', 'Control'], ['care', 'care', 'Care']];

function view() {
  const dead = fatal();
  if (!dead) followPrompt(); else { ui.flow = null; ui.sheet = null; ui.picker = null; ui.hushed = null; }
  const inFlow = !dead && ui.flow, plain = !dead && s.prompt && !inFlow, locked = dead || inFlow || plain;
  const over = dead ? '' : trouble() || (plain ? dialog(s.prompt) : ui.sheet ? sheet() : '');
  return `<nav class="${locked ? 'locked' : ''}">${NAV.map(([k, i, l]) => `<button class="${ui.view === k && !locked ? 'on' : ''}" data-act="go" data-arg="${k}" ${locked ? 'disabled' : ''}>${icon(i, 36)}${k === 'home' && printing() ? 'Print' : l}</button>`).join('')}
   <button class="stop ${ui.armed ? 'armed' : ''}" data-act="estop" ${s.link !== 'up' || s.klippy === 'shutdown' ? 'disabled' : ''}>${icon('stop', 36)}${ui.armed ? 'AGAIN' : 'STOP'}</button></nav>
   <main class="${inFlow ? 'inflow' : 'v-' + ui.view}">${dead || (inFlow ? flow() : VIEWS[ui.view]())}</main>${over ? `<div class="over">${over}</div>` : ''}
   ${ui.armed ? '<div class="arm">Tap STOP again. Heaters and motors go off at once, and a print is lost.</div>' : ui.toast ? `<div class="toast">${esc(ui.toast.text)}</div>` : ''}`;
}

// Drawn at once after a tap, and at most 4 times a second otherwise
let due = 0, last = 0;
const draw = () => { clearTimeout(due); due = 0; last = performance.now(); morph(root, view()); };
onChange((why) => {
  if (why === 'ui' || why === 'run' || why === 'line' || why === 'klippy' || why === 'link') { if (due) clearTimeout(due); due = setTimeout(draw, 0); }
  else if (!due) due = setTimeout(draw, Math.max(0, 250 - (performance.now() - last)));
});
setInterval(() => !due && draw(), 15000);   // the clock

// The emergency stop: two taps in the same place within 4 seconds.  One
// stray touch does nothing, hammering on it does.
let armedAt = 0;
acts.estop = () => {
  const t = performance.now();
  if (ui.armed && t - armedAt > 120) { set({ armed: 0 }); return rpc('printer.emergency_stop'); }
  armedAt = t; set({ armed: t });
  setTimeout(() => ui.armed === t && set({ armed: 0 }), 4000);
};

const act = (el) => acts[el.dataset.act]?.(el.dataset.arg ?? '');
const target = (e) => { const el = e.target.closest?.('[data-act]'); return el && !el.disabled ? el : null; };
// A hold acts while the finger is still down: where it lifts then is
// another page, and that lift is not a tap on it
let spent = false;
root.addEventListener('click', (e) => { if (spent) { spent = false; return; } const el = target(e); if (el && !el.dataset.hold) act(el); });
// Hold: the fill of the button is the half second that is left
let holding = null;
const release = () => { if (!holding) return; clearTimeout(holding.timer); delete holding.el.dataset.held; holding = null; };
const press = (el) => {
  release(); el.dataset.held = '1';
  holding = { el, timer: setTimeout(() => { release(); spent = true; act(el); }, 600) };
};
root.addEventListener('pointerdown', (e) => { spent = false; const el = target(e); if (el?.dataset.hold) press(el); });
for (const n of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(n, release);
root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) { const el = target(e); if (el?.dataset.hold) press(el); } });
root.addEventListener('keyup', () => { release(); spent = false; });
root.addEventListener('contextmenu', (e) => e.preventDefault());

// ?printer=klipper.local:7125   the real one, looking only
//             &control=1        ... and allowed to act
// otherwise the simulated one:  ?tools=4  ?speed=3  ?scene=print
if (q.get('printer')) {
  connect(new Moonraker(q.get('printer'), { control: q.get('control') === '1' }));
} else {
  const { SimPrinter } = await import('./sim/printer.js');
  const sim = window.sim = new SimPrinter({ tools: +(q.get('tools') || 8), speed: +(q.get('speed') || 1) });
  connect(sim);
  const go = q.get('scene'); if (go) setTimeout(() => sim.scenarios[go]?.(), 600);
  document.querySelector('#bench')?.addEventListener('click', (e) => { const b = e.target.closest('[data-sim]'); if (b) sim.scenarios[b.dataset.sim]?.(); });
}
if (q.has('view')) ui.view = q.get('view');
window.dockside = { ui, s, acts, set };
draw();
