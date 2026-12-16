// Dockside: puts the pages together and hands taps to the actions
import { morph } from './morph.js';
import { s, connect, onChange, rpc } from './store.js';
import { ui, set, acts, icon, printing, esc } from './ui.js';
import { home, afterPrint } from './screens/home.js';
import { files } from './screens/files.js';
import { control } from './screens/control.js';
import { care } from './screens/care.js';
import { busy, sample } from './screens/calibrate.js';
import { flow, dialog, followPrompt } from './screens/flow.js';
import { sheet } from './screens/sheets.js';
import { fatal, trouble } from './screens/problem.js';
import { settings, nap, touch, shade, asleep } from './screens/settings.js';
import { viewer } from './screens/bed.js';
import { listen } from './gestures.js';
import { Moonraker } from './api/moonraker.js';

const q = new URLSearchParams(location.search), root = document.getElementById('screen');
const VIEWS = { home, files, control, care, settings };
const NAV = [['home', 'home', 'Home'], ['files', 'files', 'Files'], ['control', 'control', 'Control'], ['care', 'care', 'Care'], ['settings', 'settings', 'Settings']];

function view() {
  afterPrint();
  if (ui.sleep) return asleep();
  const dead = fatal();
  if (!dead) followPrompt(); else { ui.flow = null; ui.sheet = null; ui.picker = null; ui.hushed = null; ui.viewer = null; ui.selecting = false; ui.cal = null; }
  sample();
  if (printing()) ui.selecting = false;
  const inFlow = !dead && ui.flow, calRuns = !dead && busy(), plain = !dead && s.prompt && !inFlow, locked = dead || inFlow || plain || calRuns;
  const otherOverlay = dead ? '' : trouble() || (plain ? dialog(s.prompt) : '');
  const sheetOverlay = !dead && !otherOverlay && !plain && ui.sheet ? sheet() : '';
  const over = otherOverlay || sheetOverlay;
  if (calRuns) ui.view = 'care';
  return `<nav class="${locked ? 'locked' : ''}">${NAV.map(([k, i, l]) => `<button class="${ui.view === k && !locked ? 'on' : ''}" data-act="go" data-arg="${k}" ${locked ? 'disabled' : ''} ${sheetOverlay ? 'tabindex="-1"' : ''}>${icon(i, 36)}${k === 'home' && printing() ? 'Print' : l}</button>`).join('')}
   <button class="stop ${ui.armed ? 'armed' : ''}" data-act="estop" ${s.link !== 'up' || s.klippy === 'shutdown' ? 'disabled' : ''}>${icon('stop', 36)}${ui.armed ? 'AGAIN' : 'STOP'}</button></nav>
   <main class="${inFlow ? 'inflow' : 'v-' + ui.view}" ${sheetOverlay ? 'inert' : ''}>${dead || (inFlow ? flow() : ui.viewer ? viewer() : VIEWS[ui.view]())}</main>${over ? `<div class="over">${over}</div>` : ''}
   ${ui.armed ? '<div class="arm">Tap STOP again. Heaters and motors go off at once, and a print is lost.</div>' : ui.toast ? `<div class="toast">${esc(ui.toast.text)}</div>` : ''}${shade()}`;
}

// Drawn at once after a tap, and at most 4 times a second otherwise
let due = 0, last = 0;
let activeSheet = null, sheetKind = null, sheetOpener = null;
const draw = () => {
  clearTimeout(due); due = 0; last = performance.now();
  const focused = document.activeElement;
  morph(root, view());
  const panel = root.querySelector('[data-sheet]');
  const kind = panel ? ui.sheet.k : null;
  if (panel && !activeSheet && !sheetOpener && root.contains(focused)) sheetOpener = focused;
  if (panel && (panel !== activeSheet || kind !== sheetKind || document.activeElement === document.body)) {
    panel.querySelector('h2').focus({ preventScroll: true });
  } else if (!panel && activeSheet) {
    if ((!document.activeElement || document.activeElement === document.body) &&
        sheetOpener?.isConnected && !sheetOpener.disabled && !sheetOpener.closest('[inert]')) {
      sheetOpener.focus({ preventScroll: true });
    }
    sheetOpener = null;
  }
  activeSheet = panel; sheetKind = kind;
};

// A touch can open a sheet without focusing its button. Remember the trigger,
// but only if the action actually opened a sheet.
root.addEventListener('click', (e) => {
  if (ui.sheet || activeSheet) return;
  const trigger = e.target.closest?.('button:not(:disabled)');
  if (trigger) queueMicrotask(() => { if (ui.sheet) sheetOpener = trigger; });
}, true);

root.addEventListener('keydown', (e) => {
  if (!activeSheet || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') {
    e.preventDefault(); acts.sheet(''); return;
  }
  if (e.key !== 'Tab') return;
  // STOP is intentionally available outside the dialog, so just cycle through
  // its controls and STOP rather than marking the dialog aria-modal.
  const stops = [...activeSheet.querySelectorAll('button:not(:disabled)')];
  const stop = root.querySelector('nav .stop:not(:disabled)');
  if (stop) stops.push(stop);
  const at = stops.indexOf(document.activeElement);
  const next = at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
  if (stops[next]) { e.preventDefault(); stops[next].focus(); }
});
let gone = false;   // the connection was lost: what comes back has started again
onChange((why) => {
  if (s.link !== 'up') gone = true; else if (gone) { gone = false; ui.off = null; }
  if (ui.sleep && why !== 'status') nap();
  if (why === 'ui' || why === 'run' || why === 'line' || why === 'klippy' || why === 'link') { if (due) clearTimeout(due); due = setTimeout(draw, 0); }
  else if (!due) due = setTimeout(draw, Math.max(0, 250 - (performance.now() - last)));
});
setInterval(() => !due && draw(), 15000);   // the clock
setInterval(nap, 1000);
for (const n of ['pointerdown', 'keydown']) addEventListener(n, touch, true);

// The emergency stop: two taps in the same place within 4 seconds.  One
// stray touch does nothing, hammering on it does.
let armedAt = 0;
acts.estop = () => {
  const t = performance.now();
  if (ui.armed && t - armedAt > 120) { set({ armed: 0 }); return rpc('printer.emergency_stop'); }
  armedAt = t; set({ armed: t });
  setTimeout(() => ui.armed === t && set({ armed: 0 }), 4000);
};

// A flick sideways: back where there is a way back, else the next tab
acts.flick = (d) => {
  if (ui.sheet || s.prompt || ui.flow || s.link !== 'up' || s.klippy !== 'ready') return;
  if (d < 0 && ui.viewer) return acts.unview();
  if (d < 0 && ui.picker) return ui.picker.to ? acts.respool() : acts.unpick();
  if (d < 0 && ui.selecting) return acts.selend();
  if (d < 0 && ui.file) return acts.file('');
  if (ui.cal) return d < 0 ? acts.uncal() : undefined;
  if (ui.view === 'care') return acts.caretab(d > 0 ? 'cal' : 'up');
  if (ui.view === 'control') acts.ctab(d > 0 ? 'air' : 'move');
};
listen(root);

// ?printer=<host>:7125          the real one, looking only
//             &control=1        ... and allowed to act
// otherwise the simulated one:  ?tools=4  ?speed=3  ?scene=print
if (q.get('printer')) {
  connect(new Moonraker(q.get('printer'), { control: q.get('control') === '1' }));
} else {
  const { SimPrinter } = await import('./sim/printer.js');
  await import('./sim/calibrations.js');
  const sim = window.sim = new SimPrinter({ tools: +(q.get('tools') || 8), speed: +(q.get('speed') || 1) });
  s.simulated = true;
  connect(sim);
  const go = q.get('scene'); if (go) setTimeout(() => (sim.scenarios[go] || sim.more[go])?.call(sim), 600);
  document.querySelector('#bench')?.addEventListener('click', (e) => { const b = e.target.closest('[data-sim]'); if (b) (sim.scenarios[b.dataset.sim] || sim.more[b.dataset.sim])?.call(sim); });
}
if (q.has('view')) ui.view = q.get('view');
window.dockside = { ui, s, acts, set };
draw();
