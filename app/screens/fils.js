// Your own filaments: material, name, vendor and colour, for the tools and
// for the list to choose from when one is loaded.  They are kept at the
// printer (store: s.own), so every screen of it has the same.  With Filament
// DB on, the list is the spools of Filament DB instead (screens/fdb.js).
import { s, keepOwn, dropOwn, hideExamples, readOwn, ownNow, notKept, renameSpools, readProfiles, lookOnly } from '../store.js';
import { LIBRARY, fromList } from '../library.js';
import { ui, set, acts, esc, btn, back, slider, materials, profileOf, sameAs, toast, radio, radios, loadable } from '../ui.js';
import { openKeys } from './keys.js';
import { fdbOn, fromDb, kindsDb, fdbPage, fdbState } from './fdb.js';
import { catalogue } from './catalogue.js';

// --- colours ------------------------------------------------------------
const SWATCHES = ['#f1efe8', '#d9d9d6', '#b9bcc0', '#8d9399', '#4b5054', '#26282c', '#e3dccb', '#c8a165', '#7a4a2b', '#b0652b',
  '#c9252d', '#8e1b26', '#f26a2e', '#f4c71d', '#fff27a', '#c9a227', '#b7d433', '#4ea84a', '#1f6b3a', '#5d6b3a',
  '#17857f', '#3fc1c9', '#7ec8e3', '#1c72c4', '#1f3a8a', '#6a3fb5', '#9c86c4', '#d63f97', '#eba9bd', '#cfd8d8'];
const hex2 = (v) => Math.round(v).toString(16).padStart(2, '0');
export function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
  const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(h * 60) % 360, s: Math.round(sat * 100), l: Math.round(l * 100) };
}
export function hex({ h, s: sat, l }) {
  const a = sat / 100 * Math.min(l / 100, 1 - l / 100), f = (n) => { const k = (n + h / 30) % 12; return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return `#${hex2(f(0) * 255)}${hex2(f(8) * 255)}${hex2(f(4) * 255)}`;
}
const valid = (c) => /^#[0-9a-f]{6}$/i.test(c);
// dark writing on a light colour, light on a dark one
export const inkOn = (c) => (valid(c) && hsl(c).l > 58 ? '#10191c' : '#f3f7f8');

// --- the list -------------------------------------------------------------
const kindOf = (x) => [x.type, x.vendor].filter(Boolean).map(esc).join(', ');
// All that can be chosen: your own first, then the examples (unless they are
// put away).  "key" is what a button carries: o<id> for your own
// With Filament DB on: its spools, and nothing else
export const choices = (many = false) => (fdbOn() ? (many ? kindsDb() : fromDb()) : [...s.own.list.map((x) => ({ ...x, key: `o${x.id}`, own: true })), ...(s.own.hide ? [] : LIBRARY.map((x, i) => ({ ...fromList(x, !s.simulated), key: String(i) })))]);
export const choice = (key) => [...choices(), ...(fdbOn() ? kindsDb() : [])].find((x) => x.key === String(key)) || null;
export const ownTypes = () => (fdbOn() ? fromDb() : s.own.list).map((x) => x.type);
const vendors = () => [...new Set([...s.own.list, ...LIBRARY].map((x) => x.vendor).filter(Boolean))];

acts.fils = () => { set({ fils: { type: null }, sheet: null }); readOwn(); };   // (what another screen has added since)
acts.filsback = () => set({ fils: null });
acts.filstype = (t) => ui.fils && set({ fils: { ...ui.fils, type: t || null } });
acts.filshide = () => hideExamples(!s.own.hide);
export function filaments() {
  if (ui.fil) return editor();
  if (ui.fils?.db) return fdbPage();
  if (fdbOn()) return dbList();
  const all = choices(), types = materials(all.map((x) => x.type)).filter((t) => all.some((x) => sameAs(x.type, t))), type = ui.fils.type, list = all.filter((x) => !type || sameAs(x.type, type));
  const tile = (x) => `<button class="sp" data-act="filedit" data-arg="${esc(x.key)}" data-key="${esc(x.key)}"><i style="background:${esc(x.color)}">${x.own ? '<em>Custom</em>' : ''}</i><strong>${esc(x.name)}</strong><span>${kindOf(x)}</span></button>`;
  return `<header>${back('filsback')}<h1>Filaments</h1><span class="sub">${s.own.unread ? 'Saved filaments unavailable' : `${s.own.list.length} saved`}${s.own.hide ? '' : `, ${LIBRARY.length} examples`}</span><div class="r">${dbBtn()}${btn(s.own.hide ? 'Show examples' : 'Hide examples', 'filshide', { cls: 'slim' })}${btn('Add filament', 'filnew', { cls: 'slim primary' })}</div></header>
   <div class="types ${types.length > 9 ? 'many scroll' : ''}" ${radios('Material')}><button class="chip ${type ? '' : 'on'}" ${radio(!type)} data-act="filstype" data-arg="">All</button>${types.map((t) => `<button class="chip ${t === type ? 'on' : ''}" ${radio(t === type)} data-act="filstype" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div>
   <div class="spools scroll">${list.map(tile).join('')}${list.length ? '' : '<p class="empty">No saved filaments yet. Select Add filament to create one.</p>'}</div>`;
}
// The list of Filament DB: as it is there, changed there
const dbBtn = () => (s.fdb && !s.fdb.none ? btn('Filament DB', 'fdbpage', { cls: 'slim' }) : '');
acts.dbspool = () => toast('Edit spools in Filament DB on your computer');
function dbList() {
  const all = fromDb(), types = materials(all.map((x) => x.type)).filter((t) => all.some((x) => sameAs(x.type, t))), type = ui.fils.type, list = all.filter((x) => !type || sameAs(x.type, type));
  const sub = (x) => [x.name.startsWith(x.vendor) ? '' : x.vendor, x.label, x.left != null ? `${x.left} g` : '', x.where].filter(Boolean).map(esc).join(', ');
  const tile = (x) => `<button class="sp" data-act="dbspool" data-key="${esc(x.key)}"><i style="background:${esc(x.color)}"></i><strong>${esc(x.name)}</strong><span>${sub(x)}</span></button>`;
  return `<header>${back('filsback')}<h1>Filaments</h1><span class="sub">${esc(s.fdb.state === 'answering' ? `${all.length} spools from Filament DB` : fdbState())}</span><div class="r">${dbBtn()}</div></header>
   <div class="types ${types.length > 9 ? 'many scroll' : ''}" ${radios('Material')}><button class="chip ${type ? '' : 'on'}" ${radio(!type)} data-act="filstype" data-arg="">All</button>${types.map((t) => `<button class="chip ${t === type ? 'on' : ''}" ${radio(t === type)} data-act="filstype" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div>
   <div class="spools scroll">${list.map(tile).join('')}${list.length ? '' : '<p class="empty">No spools are in use in Filament DB.</p>'}</div>`;
}

// --- one filament ---------------------------------------------------------
// ui.fil: { id, type, name, vendor, color, opt, then }.  No id: a new one.
// opt: where it is from in the OpenPrintTag catalogue, if it is (catalogue.js)
// was: the one that is changed, as the printer had it when it was last looked at here.  null: it is gone there
// then(spool): where it goes when it is saved (the list to load from)
const fresh = (type) => ({ id: null, type: type || materials()[0] || 'PLA', name: '', vendor: '', color: '#8d9399' });
export const editFilament = (x, then = null) => { set({ fil: { ...fresh(x?.type), ...Object.fromEntries(Object.entries(x || {}).filter(([, v]) => v != null)), then } }); readProfiles(); };
acts.filnew = () => editFilament({ type: ui.fils?.type || undefined });
// (an example is not changed: it becomes one of your own)
acts.filedit = (key) => { const x = choice(key); if (x?.own && going.has(x.id)) return toast('Still saving. Try again in a moment.'); const { id, at, type, name, vendor, color, opt } = x || {}, was = { type, name, vendor, color }; if (x) editFilament(x.own ? { id, at, ...was, opt, was } : { ...was, copy: true }); };
acts.filback = () => set({ fil: null, hue: null, cat: null });
// (what is being saved or deleted: neither from its list nor in its editor is it changed meanwhile)
const going = new Set();
// (saving: { refused, kept }: a save or a deletion that waits, and its answer, also for an
// editor that waits behind the printer's question: filament.js.  refused is what the editor is told then, with what it needs for that)
const open = () => !!ui.fil && (!ui.fil.saving || !!ui.fil.saving.refused);
export const refusedTo = (fil, o) => ({ ...fil, ...o, saving: false });
const field = (o) => open() && set({ fil: { ...ui.fil, ...o } });
acts.filtype = () => open() && openKeys({ title: 'Material', value: ui.fil.type, max: 16, upper: true, only: /[A-Z0-9+_-]/, hints: materials(ownTypes()), note: 'Choose a printer material or enter a custom name', done: (v) => v && field({ type: v }) });
acts.filname = () => open() && openKeys({ title: 'Color name', value: ui.fil.name, max: 28, done: (v) => field({ name: v }) });
acts.filvendor = () => open() && openKeys({ title: 'Vendor', value: ui.fil.vendor, max: 24, hints: vendors(), done: (v) => field({ vendor: v }) });
acts.filcolor = () => open() && set({ hue: { color: ui.fil.color, ...hsl(ui.fil.color) } });
// What is saved of one that the printer has already: what was changed here, on top of what it has by now, because another
// screen can have changed it since.  Where both have changed the same, or it was deleted there, nothing is written before
// somebody has seen that: refused says which, and with "was" as it is now the next Save is the answer
const PARTS = { type: 'material', name: 'name', vendor: 'vendor', color: 'color' };
const asks = (fil) => ['gone', 'changed'].includes(fil.refused);
async function onTop({ was, ...x }) {
  const { read, value: now } = await ownNow(x.id);
  if (!read) { notKept({ message: 'It didn’t say what it has.' }); return { refused: 'saved' }; }
  if (!now) return was ? { refused: 'gone', was: null } : { one: x };
  const all = Object.keys(PARTS), both = all.filter((k) => x[k] !== was?.[k] && now[k] !== was?.[k] && x[k] !== now[k]), parts = Object.fromEntries(all.map((k) => [k, x[k] === was?.[k] ? now[k] : x[k]]));
  return both.length ? { refused: 'changed', both, ...parts, was: now } : { one: { ...now, ...parts } };
}
acts.filsave = async (sure) => {
  if (!open()) return;   // (a second tap, when it is kept already)
  if (asks(ui.fil) && sure !== 'sure') return;   // (nor is one the answer to a question that came up under the finger)
  const { then, copy, saving, refused, both, ...x } = ui.fil; if (!x.name || !x.type) return set({});
  // (refused: the editor stays with what was typed, and no tool and no list says otherwise)
  // (by then another one can be open, with a save of its own: that is not this editor)
  const mine = {}, here = () => ui.fil?.saving === mine; set({ fil: { ...ui.fil, saving: mine, refused: false } });
  const id = x.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; going.add(id);
  const { one, ...no } = x.id ? await onTop(x) : { one: { ...x, id } }, kept = one ? await keepOwn(one) : false; going.delete(id);
  if (!kept) {
    mine.refused = one ? { refused: 'saved' } : no; if (asks(mine.refused)) readOwn();   // (the list shows what there is, too)
    if (here()) set({ fil: refusedTo(ui.fil, mine.refused) }); else if (asks(mine.refused)) toast(`Not saved: ${x.name} was ${no.refused === 'gone' ? 'deleted' : 'changed'} on another screen`);
    return;
  }
  // (a tool that has this one shows what it is now; its material is the printer's)
  renameSpools(one);
  mine.kept = true;
  // (who went back meanwhile has it in the list, and nothing goes on with it by itself)
  const goesOn = here(); if (goesOn) set({ fil: null, hue: null, cat: null }); toast(x.was ? 'Filament updated' : 'Filament added'); if (goesOn) then?.(one);
};
acts.fildel = () => open() && ui.fil.id && set({ sheet: { k: 'confirm', title: `Delete ${ui.fil.name}?`, text: 'This removes the filament from your list. Tools already loaded with it keep their current color.', yes: 'Delete', no: 'Keep filament', run: async () => {
  if (!open() || !ui.fil.id) return;
  const { id } = ui.fil, mine = {}, here = () => ui.fil?.saving === mine; set({ fil: { ...ui.fil, saving: mine, refused: false } });
  going.add(id); const gone = await dropOwn(id); going.delete(id);
  if (!gone) { mine.refused = { refused: 'deleted' }; if (here()) set({ fil: refusedTo(ui.fil, mine.refused) }); return; }
  mine.kept = true; if (here()) set({ fil: null, hue: null, cat: null }); toast('Filament deleted');
} } });

const question = (x) => (x.refused === 'gone' ? `<p class="w">This filament was deleted on another screen. Do you want to put it back?</p>${btn('Put it back', 'filsave', { arg: 'sure' })}`
  : `<p class="w">This filament was changed on another screen: ${x.both.map((k) => `${PARTS[k]} ${esc((k === 'color' ? x.was[k].toUpperCase() : x.was[k]) || 'none')}`).join(', ')}. Do you want to replace that with yours?</p>${btn('Replace', 'filsave', { arg: 'sure' })}`);
function editor() {
  if (ui.hue) return colour();
  if (ui.cat) return catalogue();
  const x = ui.fil, p = profileOf(x.type), known = materials().some((m) => m === x.type), look = lookOnly();
  const heat = !x.type ? 'The catalog doesn’t specify a material. Select one.' : p ? `For ${esc(x.type)}, the printer sets the nozzle to ${p.nozzle} °C and the bed to ${p.bed} °C${p.from !== x.type ? `, using the ${esc(p.from)} preset` : ''}.` : '', refused = x.type && !loadable(x.type);
  // what the catalogue gives as its temperatures: to know only, the printer heats as above.
  // (while a question is there it has the place of all these lines: with both, the page would be higher than the display)
  const r = (v, unit = '°') => (v[0] != null && v[1] != null ? `${v[0]}–${v[1]}${unit}` : v[1] != null ? `up to ${v[1]}${unit}` : `from ${v[0]}${unit}`);
  const said = x.opt ? [x.opt.nozzle && `nozzle ${r(x.opt.nozzle)}`, x.opt.bed && `bed ${r(x.opt.bed)}`].filter(Boolean) : [];
  const told = x.opt ? `Source — OpenPrintTag catalog${said.length ? `, which lists ${said.join(', ')}` : ''}.` : '';
  const row = (act, label, value, none) => `<button class="trow" data-act="${act}"><span>${label}</span><b class="${value ? '' : 'dimt'}">${esc(value || none)}</b></button>`;
  return `<header>${back('filback')}<h1>${x.id ? 'Edit filament' : x.copy ? 'Copy filament' : 'New filament'}</h1><span class="sub">${look ? 'View-only mode' : ''}</span><div class="r">${x.id ? btn('Delete', 'fildel', { cls: 'slim bad' }) : ''}${btn(x.id ? 'Save' : 'Add', 'filsave', { cls: 'slim primary', off: !x.name || !x.type || asks(x) })}</div></header>
   <div class="filed"><div class="sp show"><i style="background:${esc(x.color)}"></i><strong>${esc(x.name || 'Unnamed')}</strong><span>${kindOf(x)}</span></div>
    <div class="card">${x.id || fdbOn() ? '' : `<button class="trow" data-act="catopen"><span>From catalog</span><b class="dimt">OpenPrintTag</b></button>`}${row('filtype', 'Material', x.type, 'Choose')}${row('filname', 'Name', x.name, 'Enter a name')}${row('filvendor', 'Vendor', x.vendor, 'None')}
     <button class="trow" data-act="filcolor"><span>Color</span><i class="cdot" style="background:${esc(x.color)}"></i><b>${esc(x.color.toUpperCase())}</b></button>
     ${asks(x) ? question(x) : `${x.refused ? `<p class="w">${x.refused === 'deleted' ? 'This filament wasn’t deleted.' : 'This filament wasn’t saved. Your changes are still here.'}</p>` : ''}${refused ? `<p class="w">The printer doesn’t know ${esc(x.type)} and may refuse to load it. Choose the material it’s based on, or add a [filaments ${esc(x.type)}] section to the printer configuration.</p>` : `<p class="${p || !s.profiles ? '' : 'w'}">${heat || (s.profiles ? `No temperature preset for ${esc(x.type)}.` : '')}</p>${known || !x.type ? '' : `<p>${esc(x.type)} isn’t in the printer’s material list.${p && p.from !== x.type ? ` It loads as a kind of ${esc(p.from)}.` : ''}</p>`}`}${told ? `<p>${esc(told)}</p>` : ''}`}</div></div>`;
}

// --- its colour -----------------------------------------------------------
const now = () => { const u = ui.hue, sl = ui.slide; return sl && ['hue', 'sat', 'lum'].includes(sl.name) ? hex({ h: sl.name === 'hue' ? sl.v : u.h, s: sl.name === 'sat' ? sl.v : u.s, l: sl.name === 'lum' ? sl.v : u.l }) : u.color; };
const tone = (o) => { if (!ui.hue) return; const u = { ...ui.hue, ...o }; set({ hue: { ...u, color: hex(u) } }); };
acts['slide-hue'] = (v) => tone({ h: +v });
acts['slide-sat'] = (v) => tone({ s: +v });
acts['slide-lum'] = (v) => tone({ l: +v });
acts.swatch = (c) => ui.hue && set({ hue: { color: c, ...hsl(c) } });
acts.huecode = () => ui.hue && openKeys({ title: 'Hex color code', value: ui.hue.color.slice(1).toUpperCase(), max: 6, upper: true, over: true, only: /[0-9A-F]/, note: 'Enter six characters using 0–9 and A–F', done: (v) => (valid(`#${v}`) ? acts.swatch(`#${v.toLowerCase()}`) : toast('Enter a six-digit hex color code')) });
acts.hueback = () => set({ hue: null });
acts.huedone = () => { if (!ui.hue || !ui.fil) return; const c = ui.hue.color; set({ hue: null, fil: { ...ui.fil, color: c } }); };
function colour() {
  const u = ui.hue, c = now();
  return `<header>${back('hueback')}<h1>Color</h1><span class="sub">${esc(ui.fil.name)}</span><div class="r">${btn('Use this color', 'huedone', { cls: 'slim primary' })}</div></header>
   <div class="hue"><div class="left"><div class="big" style="background:${esc(c)};color:${inkOn(c)}">${esc(c.toUpperCase())}</div>${btn('Enter hex code', 'huecode')}</div>
    <div class="right"><div class="swatches" ${radios('Color')}>${SWATCHES.map((x) => `<button class="${x === u.color ? 'on' : ''}" ${radio(x === u.color)} data-act="swatch" data-arg="${x}" aria-label="Color ${x}" style="background:${x}"></button>`).join('')}</div>
     ${slider('hue', 'Hue', u.h, { max: 355, step: 5, unit: '°' })}${slider('sat', 'Saturation', u.s, { step: 5 })}${slider('lum', 'Lightness', u.l, { step: 5 })}</div></div>`;
}
