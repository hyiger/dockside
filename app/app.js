// Dockside: puts the pages together and hands taps to the actions
import { morph } from './morph.js';
import { s, connect, onChange, estop, eraOver, job, lookOnly, live, setSpool, spoolNow, renameSpools } from './store.js';
import { watchPace, ui, set, acts, HOLD, icon, printing, occupied, esc, fault, toast, headAsks, asksChange, handFirst, atWork, worksOn, followScrews } from './ui.js';
import { home, afterPrint, watchWord, watchFans, unheard, repeats, REPEATS } from './screens/home.js';
import { watchPlate } from './screens/plate.js';
import { files, watchMap, keepAt, listAgain, backToFile } from './screens/files.js';
import { control, tabBeside } from './screens/control.js';
import { care } from './screens/care.js';
import { busy, sample, followDock, followRow } from './screens/calibrate.js';
import { flow, dialog, followPrompt, known, offerOf, offerIs, watchSpool, watchPull, closeOver, putAside, askAway } from './screens/flow.js';
import { putBack, stray, scanFor } from './screens/filament.js';
import { typing } from './screens/keys.js';
import { filaments } from './screens/fils.js';
import { sheet, scanIn } from './screens/sheets.js';
import { fatal, trouble, unstopped, freshGuess, watchChamber, watchFan } from './screens/problem.js';
import { settings, nap, touch, wakeKey, shade, asleep } from './screens/settings.js';
import { viewer, watchViewer } from './screens/bed.js';
import { readings, trouble$ } from './screens/readings.js';
import { listen, settle, seen, windowAt, windowTo } from './gestures.js';
import { Moonraker } from './api/moonraker.js';

const q = new URLSearchParams(location.search), root = document.getElementById('screen');
const VIEWS = { home, files, control, care, settings };
const NAV = [['home', 'home', 'Home'], ['files', 'files', 'Files'], ['control', 'control', 'Control'], ['care', 'care', 'Care'], ['settings', 'settings', 'Settings']];

// A page with a mistake in it must not take the others with it, and STOP
// least of all
const safely = (draw, instead) => { try { return draw(); } catch (e) { reportError(e); return instead; } };
let dueAt = null;
const ARMED = 'Tap again within 4 seconds to shut off the heaters and motors. You won’t be able to resume the print.', HALTING = 'STOP sent. Waiting for the printer to confirm.';
const BROKEN = `<div class="prob">${icon('warn', 92)}<h1>Dockside couldn’t display this page</h1><p>This error doesn’t stop the printer. Choose another page.</p></div>`;

function view() {
  // (each on its own: a mistake in one of them must not keep the page from being drawn)
  if (s.synced) for (const w of [watchWord, watchPace, afterPrint, watchChamber, watchFan, watchFans, watchPlate, watchMap, watchSpool, askAway, watchViewer, worksOn]) safely(w);
  if (s.klippy === 'shutdown') { ui.halt = null; ui.armed = 0; }   // it has stopped (also when somebody has gone on tapping)
  if (ui.sheet?.over && fault() !== ui.sheet.over) ui.sheet = null;
  // (the question about the fan goes with the print that it is asked for, and with the printer's own question that it is about)
  if ((ui.sheet?.of !== undefined && ui.sheet.of !== job()) || (ui.sheet?.asks && ui.sheet.asks !== s.prompt)) ui.sheet = null;
  if (ui.hushed && fault() !== ui.hushed) ui.hushed = null;   // that one is over: the next one asks again
  // (a question that was asked before a failed tool change had its own, or before a nozzle was lost, such as "Cancel this print?":
  // it would come up again under the finger once that is put right or put away, and "It's fixed, resume" was about the fan alone)
  const due = fault(); if (due !== dueAt) { dueAt = due; if (due && ui.sheet?.k === 'confirm') ui.sheet = null; }
  const dead = fatal(); safely(freshGuess);
  if (!dead) { safely(followDock); safely(followScrews); } safely(() => followRow(dead));
  if (ui.sheet?.k === 'head' && !headAsks()) ui.sheet = null;   // (known since, or settled)
  // (not while something runs, as a home counts as done only a while later then: the question went away under the finger that had just
  // canceled the scheduled print in it, and what was below it got the next press)
  if (ui.sheet?.k === 'screws' && !atWork() && !['tight', 'unsure'].includes(handFirst()?.k)) ui.sheet = null;
  if (['times', 'fans'].includes(ui.sheet?.k) && ui.sheet.job !== job()) ui.sheet = null;   // (the time of a print goes with it, and so do its fans)
  if (ui.sleep) return asleep();
  if (!dead) { safely(followPrompt); safely(watchPull); } else { putAside(); ui.sheet = null; ui.picker = null; ui.hushed = null; ui.viewer = null; ui.selecting = false; ui.cal = null; ui.back = null; ui.keys = null; ui.fil = null; ui.fils = null; ui.hue = null; ui.cat = null; }
  safely(sample);
  if (occupied()) {
    ui.selecting = false; if (!dead) closeOver();
    // What was being chosen for a tool was for a printer that prints nothing
    if (ui.picker && !dead) { ui.picker = null; setTimeout(() => toast('A print has started. The filament choice was closed.'), 0); }
  }
  // The printer offers to load filament that was pushed into an empty tool.  While a load of that
  // tool is being chosen here, the offer waits behind it, and the load that is chosen answers it.
  // (The choice that was begun from the offer is over when the offer is.)
  const offer = offerOf(s.prompt);
  if (ui.picker?.offer >= 0 && offerIs(s.prompt) !== ui.picker.asked) ui.picker = null;
  if (!dead) stray();   // (a tool that is being chosen for has something else since)
  putBack(dead);
  const choosing = !dead && offer >= 0 && !s.prompt.sent && ui.picker?.kind === 'load' && ui.picker.tools.includes(offer);
  const inFlow = !dead && ui.flow, calRuns = !dead && busy(), answered = inFlow && offer >= 0 && !!s.prompt.sent;   // (until the printer has put it away)
  const plain = !dead && s.prompt && !known(s.prompt) && !choosing && !answered && !asksChange(s.prompt), locked = dead || inFlow || plain || calRuns || choosing;
  if (!dead) { scanFor(!!(plain || inFlow || calRuns)); scanIn(!!plain); }   // (a spool that was held to the printer's reader)
  // The readings lie over the fault they were opened from.  Another fault,
  // or a question of the printer, puts them away.
  if (ui.readings && !dead) { const now = trouble$(); if ((s.prompt && !asksChange(s.prompt)) || ui.flow || calRuns || (now !== '|' && now !== ui.readings.from)) ui.readings = null; else ui.readings.from = now; }
  // (until the printer has said that it stopped, nothing that is shown can be pressed, but STOP: it may still do what it is told)
  const waits = ui.halt?.state === 'sent', over = ui.halt && !waits ? unstopped() : dead || ui.readings ? '' : safely(() => (['head', 'screws'].includes(ui.sheet?.k) || ui.sheet?.over ? sheet() : trouble() || (ui.sheet?.asks ? sheet() : plain ? dialog(s.prompt) : ui.sheet ? sheet() : '')), '');
  const look = lookOnly();
  // (a filament that was put right from the page of a file: when its steps are over, or were not
  // begun, that page is here again with what was chosen on it)
  if (ui.back && !ui.picker && !ui.flow && !dead) backToFile();
  if (calRuns) ui.view = 'care';
  // (a calibration that runs, also one that another screen began, has the page: the editor and its
  // keyboard wait behind it with what was typed, and come back when it is over)
  const edits = calRuns ? '' : ui.keys ? 'keys' : ui.fil || ui.fils ? 'fils' : '';
  return `<nav class="${locked ? 'locked' : ''}" aria-label="Pages">${NAV.map(([k, i, l]) => `<button class="${ui.view === k && !locked ? 'on' : ''}" data-act="go" data-arg="${k}" ${ui.view === k && !locked ? 'aria-current="page"' : ''} ${locked ? 'disabled' : ''}>${icon(i, 36)}${k === 'home' && printing() ? 'Print' : l}</button>`).join('')}
   ${look ? `<button class="stop none" disabled aria-label="View-only mode. Emergency stop is unavailable on this screen.">${icon('eye', 36)}<b>View only</b><span>STOP disabled</span></button>` : `<button class="stop ${ui.armed ? 'armed' : ''}" data-act="estop" ${ui.armed ? 'aria-label="Again: STOP the printer"' : ''} ${s.link !== 'up' || s.klippy === 'shutdown' ? 'disabled' : ''}>${icon('stop', 36)}${ui.armed ? 'AGAIN' : 'STOP'}</button>`}</nav>
   <main class="${inFlow ? 'inflow' : edits ? 'v-' + edits : 'v-' + esc(ui.view)}" ${over || ui.halt ? 'inert' : ''}>${safely(() => (ui.readings ? readings(dead) : dead || (inFlow ? flow() : edits === 'keys' ? typing() : edits ? filaments() : ui.viewer ? viewer() : VIEWS[ui.view]())), BROKEN)}</main>${over ? `<div class="over" ${waits ? 'inert' : ''}>${over}</div>` : ''}
   ${ui.armed && ui.unarmed !== ui.armed ? `<div class="arm" data-act="unarm">${ARMED}</div>` : waits ? `<div class="arm">${HALTING}</div>` : ui.toast ? `<div class="toast">${esc(ui.toast.text)}</div>` : ''}${shade()}`;
}

// Narrow, when the window is small: every page has a layout for it (index.html says how large the
// window is, and tells when that changes)
let page = '';
const shape = () => {
  const was = document.documentElement.classList.contains('narrow'), on = document.documentElement.classList.toggle('narrow', document.documentElement.dataset.small === '1');
  if (was !== on) scrollTo(0, 0);   // (from the one kind of page to the other)
  document.documentElement.classList.toggle('low', on && document.documentElement.dataset.low === '1');
  // (a narrow page is scrolled as a whole: another page begins at its top, also one that opens from
  // a page, as a calibration from its list, the editor of a filament, its colors or the keyboard)
  const now = [ui.view, ui.file, ui.viewer?.file, ui.viewer?.tab, ui.viewer?.fresh, ui.dir, ui.lib, ui.find, !!ui.picker, ui.picker?.at, !!(ui.picker?.done || ui.picker?.to), printing(), ui.care, ui.control, ui.cal?.k, !!ui.readings, ui.readings?.tab, !!ui.fils, ui.fil ? ui.fil.id || 'new' : '', !!ui.hue, ui.keys?.title, !!ui.flow].join('|');
  if (now !== page) { page = now; if (on) scrollTo(0, 0); }
};
addEventListener('dockside-fit', shape);
// For who hears the screen instead of seeing it: what comes up by itself, takes no focus and is no page.  It lies beside
// the screen and stays there, as a page is drawn anew and the dimmed screen takes the place of all of them.  Each
// thing is a line of its own, and only one that comes is read: not again with every status of the printer, not because
// another one is over, and not because a temperature in it is another one.
//   Two of them: the second one doesn't wait for what is being read.  It has what is over in a moment, and what somebody
// has to know who may have a hand in the printer
const ear = (cls, how) => { const e = document.createElement('div'); e.className = cls; for (const k in how) e.setAttribute(k, how[k]); return e; };
const calm = ear('ear', { 'aria-live': 'polite' }), loud = ear('ear loud', { role: 'alert', 'aria-atomic': 'false' }); root.after(calm, loud);
const how = ear('', { id: 'hold-how', hidden: '' }); how.textContent = HOLD; loud.after(how);   // (what every button that has to be held is described by)
const but = (text) => text.replace(/\d+\s*°/g, '°');
function say(e, lines) {
  const now = new Map(lines.filter(Boolean).map((x) => [but(x), x])), there = [...e.children].map((p) => [but(p.textContent), p]);
  for (const [k, p] of there) if (!now.has(k)) p.remove();
  for (const [k, x] of now) if (!there.some(([was]) => was === k)) e.append(Object.assign(document.createElement('p'), { textContent: x }));
}
function tell() {
  // (mute: that the printer still moves is shown at once, and read only when it takes longer than a moment, see worksOn in ui.js)
  const all = (q) => [...root.querySelectorAll(q)].filter((e) => !e.matches('.mute')).map((e) => e.textContent.trim());
  // (a dialog of a fault, the question about the head, a question of the printer, and the steps of a dock that is measured
  // say when to reach in, and when not to, and why the printer has refused an answer.  Their words turn around while they
  // are open, and the focus is on the title all the time)
  const cal = ui.cal?.state, asks = (fault() && ui.hushed !== fault()) || ['head', 'screws', 'plate', 'fan', 'fans'].includes(ui.sheet?.k);
  // (a dialog that opens leaves the focus on STOP, if it is there: then its title is read out, and at once if it is about
  // STOP or about a hand in the printer)
  const missed = document.activeElement?.matches('.stop') ? all('.over #dlg-title') : [], now = ui.halt || asks;
  const urgent = [ui.armed && ARMED, ...(now ? missed : []), safely(repeats, false) && REPEATS, ...all(`${asks ? '.over .dlg' : '.over .dlg.plain'} .body :is(p.w,p.why)`), ...(cal === 'aside' ? all('.calp .say p') : cal === 'hand' || (occupied() && !['run', 'temp'].includes(cal)) ? all('.calp .say p.w') : [])];
  say(loud, urgent);
  // (while the printer is gone or has stopped, that is all there is to say: how its print stands then is what it said last,
  // or comes of the stop.  What was read before is kept, so that it isn't read again with the connection)
  const was = [...calm.children].map((p) => but(p.textContent)), wrong = safely(unheard, []).filter((x) => live() || was.includes(but(x)));
  // (a calibration that runs changes its title many times a second.  When it asks, fails or is done, that is said, and why it failed)
  say(calm, [...missed, ...all('.prob h1, .inflow .say h2, .inflow .say p.w, .stage.cam p.w, header .out, .calp .say .out'), ...(cal === 'run' ? [] : all(cal === 'failed' ? '.calp .say :is(h2, h2 + p)' : '.calp .say h2')), ...wrong, ui.halt?.state === 'sent' ? HALTING : ui.toast?.text].filter((x) => !urgent.includes(x)));
}
// Why a press did nothing stands on its page, and that can be out of sight from the button: on a phone, or in a dialog that
// was read to its end.  So it is brought into sight, once, when it comes.  Not with a page that opens: that begins at its top
let toldIt = [], atPage = '', atDlg = '';
function inSight() {
  const over = root.querySelector('.over .dlg'), key = `${page}|${s.prompt?.at ?? ''}`, opens = over ? over.dataset.dlg !== atDlg : key !== atPage;
  const all = [...root.querySelectorAll('p.came,.over .dlg p.why')], come = all.filter((e) => !toldIt.includes(e.textContent)), here = come.filter((e) => !over || over.contains(e));
  atDlg = over?.dataset.dlg || ''; if (!over) atPage = key; toldIt = all.filter((e) => !come.includes(e) || here.includes(e)).map((e) => e.textContent);
  if (opens || !here[0]) return;
  here[0].scrollIntoView({ block: 'nearest' });
  // (what says to keep the hands out stands above it, and comes first where there is no room for both)
  over?.querySelector('p.hands')?.scrollIntoView({ block: 'nearest' });
}
// A phone's page that is enlarged is more than its window: what opens, or comes up by itself, is brought there with its title.  Else
// somebody looks at the middle of another page, or, after STOP, at nothing at all
//   Not a page that is back.  Of one that the dark screen or a lost connection has taken away, the same part is put into the window again
// (away: where that was, and top: how far the page itself was scrolled, as a dialog goes by that), and a list is where it was (listAgain).
// Nor one whose button was brought into sight (focusAgain).  back: one of these
const large = () => document.documentElement.classList.contains('large');
let open$ = [], away = null, back = false;
function pageAgain() {
  back = listAgain(); if (ui.sleep || !live()) return; const was = away; away = null;
  if (was && was.page === page && large()) { scrollTo(0, was.top); windowTo(was); back = true; }
}
function inWindow() {
  if (ui.sleep) return;   // (what has come up behind the dark screen is brought there when that is gone)
  const over = root.querySelector('.over .dlg'), was = open$, now = open$ = [page, over?.dataset.dlg || '', !!root.querySelector('main>.prob')]; if (!large()) return;
  if (over ? now[1] !== was[1] : !back && (now[0] !== was[0] || now[2] !== was[2])) (over || root.querySelector('main')).querySelector('h1,h2')?.scrollIntoView({ block: 'start', inline: 'start' });
}
// Drawn at once after a tap, and at most 4 times a second otherwise
let due = 0, last = 0;
const draw = () => {
  clearTimeout(due); due = 0; last = performance.now(); const had = slept === undefined ? focused() : slept; if (ui.sleep || !live()) leave(had);
  // (what opens a dialog: looked at before that lies over it.  What others have written has no "<" in here)
  const html = view(); if (!open && had && html.includes('<div class="over"')) had.near = isSeen(had.el);
  morph(root, html); shape(); settle(); pageAgain(); slept = ui.sleep ? had : undefined; if (!ui.sleep) focusAgain(had); inSight(); inWindow(); tell();
};
// With a keyboard: the focus stays on what had it, wherever that is once the page is drawn anew.  A button that is gone, or that
// is another one by now, doesn't hand it on: the next Enter would press something that nobody has chosen.  It goes to the title
// of what is there then, where Enter does nothing and which is read out, and so it does with a page or a dialog that opens.  A
// dialog gives it back when it closes.  The page below is inert meanwhile.  STOP is not, and nothing takes the focus away from it.
//   waits: what can't have it now and may get it back: a button that is off for a moment (the browser takes the focus from it, and
// says nothing), or all of a page behind the dimmed screen or a lost connection (that one is read out by itself, see tell)
//   leave: such a page is drawn anew when it is back, from its top (but for an enlarged one: pageAgain).  So the list of the files is put back to where it was, and what
// had the focus is brought into sight again if it was in sight (seen): the next Enter presses it.  If it wasn't, the page stays as it is.
// That is for the drawing in which the page is back, also if that button is off then: later somebody may have moved the page.
// What opened a dialog was in sight if it was so when that came up (near): it has the focus once the dialog is gone, which can be with the
// connection
//   part: the bar, the page or the dialog.  What does the same in another one of them is another button, and the bar can be reached
// while a dialog is open
//   STOP is off without a connection, and only then can something else have it: a dialog that opens meanwhile, which gives it back.
// Once it is on again it comes before what opened a dialog, and before a page or a dialog that opens
//   slept: the dark screen takes the place of all that, and what had the focus has it again once it is gone.  It is brought into sight
// as after a lost connection, and also if a key has woken the screen.  Not a title: Enter does nothing there.  (undefined: it isn't dark,
// null: nothing had it)
//   nth: which one it is of those there that do the same: a page can have two ways to the times
let open = '', opener = null, waits = null, shown = '', slept;
const mark = (e) => ({ el: e, act: e.dataset.slide || e.dataset.act, arg: e.dataset.arg, part: e.closest('nav,main,.over')?.localName });
const same = (o) => (e) => { const x = mark(e); return x.act === o.act && x.part === o.part && (x.arg === o.arg || (e === o.el && e.matches('[role=switch],[aria-pressed]'))); };   // (a switch says in its arg what it would do next)
const like = (o) => (!o?.act ? [] : [...root.querySelectorAll('button[data-act],[tabindex="0"]')].filter((e) => same(o)(e) && !e.closest('[inert]')));
// (all of it: in the window, also that of an enlarged page, not cut off by its list, and under nothing else)
const isSeen = (e) => { const r = e.getBoundingClientRect(), v = visualViewport, x = r.x + r.width / 2, y = r.y + r.height / 2; return [[r.left + 2, y], [r.right - 2, y], [x, r.top + 2], [x, r.bottom - 2]].every(([a, b]) => a > v.offsetLeft && a < v.offsetLeft + v.width && b > v.offsetTop && b < v.offsetTop + v.height && e.contains(document.elementFromPoint(a, b))); };
const leave = (had) => { keepAt(); away ??= large() && { page, top: scrollY, ...windowAt() }; if (had?.el.isConnected) had.seen = isSeen(had.el); if (opener) opener.seen = opener.near; };   // (the last moment in which the page is there)
const focused = () => { const e = document.activeElement; if (e === document.body) return waits; if (!root.contains(e)) return null; const o = mark(e); return { ...o, nth: like(o).indexOf(e) }; };
function focusAgain(had) {
  const d = root.querySelector('.over .dlg'), key = d?.dataset.dlg || '', opens = key !== open, asks = opens && !!d, turns = page !== shown, now = document.activeElement;
  if (opens && !open) opener = had;
  const o = (!d && !turns && !had?.el.matches('.stop') && opener) || had; if (!d) opener = null;   // (on another page there is nothing to give it back to)
  open = key; shown = page; waits = null;
  if (asks) { const b = d.querySelector('.body'); if (b) b.scrollTop = 0; }   // the one before may have been read to its end
  if (now?.matches('.stop:enabled') || (now !== document.body && !root.contains(now)) || (!o && !asks)) return;
  const all = like(o), is = o?.el.isConnected && same(o)(o.el) ? o.el : all[o?.nth] || all[0];
  const to = asks && !is?.matches('.stop:enabled') ? null : is, stays = to && !(turns && to.matches('nav :not(.stop),h1')), h = stays ? to : d ? d.querySelector('h2') : root.querySelector('main h1');
  if (stays && to === now && !to.disabled) return;
  const hid = stays && o.seen && !isSeen(h); if (hid) back = true;
  now.blur(); if (!h || h.closest('.prob')) { waits = o; return; }
  if (h.disabled) { if (hid) h.scrollIntoView({ block: 'nearest' }); waits = { ...o, el: h, seen: false }; return; }
  if (h.matches('h1,h2')) h.tabIndex = -1; h.focus({ preventScroll: !hid });
}
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.repeat) return;
  const away = root.querySelector('.over .dlg')?.dataset.esc; if (away) { e.preventDefault(); acts[away](''); }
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
// (drawn at once: a page that is busy hears of several keys together, and the next one is for STOP if that had the focus)
for (const n of ['keydown', 'keyup']) addEventListener(n, (e) => { if (!wakeKey(e)) return; if (slept) slept.seen = true; draw(); }, true);

// The emergency stop: two taps in the same place within 4 seconds.  One
// stray touch does nothing, hammering on it does.  Whether the printer has
// stopped is what its status says, not that the command was sent.
//   (t: when it was pressed.  On a page that is busy that is before it is told of it, and two taps are told at once)
let armedAt = 0;
acts.estop = (_, { t = performance.now() } = {}) => {
  if (lookOnly()) return toast('View-only mode. You can’t stop the printer from this screen.');
  if (ui.armed && t - armedAt > 120) return halt();
  armedAt = t; set({ armed: t });
  setTimeout(() => ui.armed === t && set({ armed: 0 }), 4000);
};
// (a tap on what is said of it puts that away, for whatever lies under it.  STOP waits on: it is no answer to that)
acts.unarm = () => set({ unarmed: ui.armed });
async function halt() {
  eraOver();   // a start that still waits for an answer ends here, whatever STOP did
  const h = { state: 'sent', why: '' }, to = (o) => { if (ui.halt === h) { Object.assign(h, o); set({}); } };
  set({ armed: 0, halt: h }); setTimeout(() => h.state === 'sent' && to({ state: 'late' }), 2500);
  const why = await estop(); if (why !== null) to({ state: 'failed', why });
}
acts.rehalt = () => { halt(); };
acts.unhalt = () => set({ halt: null });

// A flick sideways: back where there is a way back, else the next tab
acts.flick = (d) => {
  if (ui.readings) return d < 0 ? acts.unread() : undefined;
  if (root.querySelector('main.v-keys,main.v-fils')) return;   // (a filament that is edited, and the keyboard: the page that this is for is behind them)
  if (ui.sheet || s.prompt || ui.flow || ui.halt || !live()) return;
  if (d < 0 && ui.viewer) return acts.unview();
  if (d < 0 && ui.picker) return ui.picker.to || ui.picker.done ? acts.respool() : acts.unpick();
  if (d < 0 && ui.selecting) return acts.selend();
  if (d < 0 && ui.file) return acts.file('');
  if (d < 0 && ui.view === 'files' && ui.dir) return acts.dir(ui.dir.split('/').slice(0, -1).join('/'));
  if (ui.cal) return d < 0 ? acts.uncal() : undefined;
  if (ui.view === 'care') return acts.caretab(d > 0 ? 'cal' : 'up');
  if (ui.view === 'control') acts.ctab(tabBeside(d));
};
listen(root, () => due && draw());   // (what has been told and is not drawn yet)

// ?printer=<host>:7125          the real one, looking only
//             &control=1        ... and allowed to act
// otherwise the simulated one:  ?tools=4  ?speed=3  ?scene=print
if (q.get('printer')) {
  connect(new Moonraker(q.get('printer'), { control: q.get('control') === '1' }));
} else {
  const part = (p) => p.catch((e) => { again(); throw e; });   // again, arrived: in index.html
  const { SimPrinter } = await part(import('./sim/printer.js'));
  await part(import('./sim/calibrations.js'));
  await part(import('./sim/setup.js'));
  const sim = window.sim = new SimPrinter({ tools: +(q.get('tools') || 8), speed: +(q.get('speed') || 1), runout: q.get('runout') || 'join', keep: q.get('keep') !== '0', fdb: q.get('fdb') || 'off', slots: q.get('slots') !== '0', beeper: q.get('beeper') === '1', reader: q.get('reader') === '1' });
  // (which port the printer has, the older ones first.  ?port=414 and ?port=415: with what those two brought, 2026-12-24.  ?port=next: that of
  // 2026-12-27, see there.  ?port=needs and ?port=asks: the two of 2026-12-28.  ?port=fan: since 2026-12-29.
  // ?port=back: since 2026-12-31, the newest.  See NEEDS.md, 44 to 54, and the head of sim/next.js)
  const port = q.get('port'); if (['414', '415', 'next', 'needs', 'asks', 'fan', 'back'].includes(port)) (await part(import('./sim/next.js'))).next(sim, port !== '414', ['next', 'needs', 'asks', 'fan', 'back'].includes(port), ['needs', 'asks', 'fan', 'back'].includes(port), ['asks', 'fan', 'back'].includes(port), ['fan', 'back'].includes(port), port === 'back');
  // (?port=old: with the macros of before 2026-12-20)
  if (port === 'old') (await part(import('./sim/next.js'))).old(sim);
  s.simulated = true;
  // (?catalogue=<path>: the tests' own files of the OpenPrintTag catalogue)
  if (q.get('catalogue')) (await import('./catalogue.js')).useSource(q.get('catalogue'));
  connect(sim); for (const b of document.querySelectorAll('[data-sim][hidden]')) b.hidden = !sim.more[b.dataset.sim];
  const go = q.get('scene'); if (go) setTimeout(() => (sim.scenarios[go] || sim.more[go])?.call(sim), 600);
  document.querySelector('#bench')?.addEventListener('click', (e) => { const b = e.target.closest('[data-sim]'); if (b) { (sim.scenarios[b.dataset.sim] || sim.more[b.dataset.sim])?.call(sim); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); } });
}
// (?view=files: that page first.  An address can come from anybody: only the name of a page is one)
if (Object.hasOwn(VIEWS, q.get('view'))) ui.view = q.get('view');
window.dockside = { ui, s, acts, set, setSpool, spoolNow, renameSpools, seen };
draw(); arrived();
