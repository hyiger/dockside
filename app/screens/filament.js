// Filament: what goes in, look it over, start.  Begins on Home, with one
// tool from its sheet or with several that are selected.
import { s, readOwn } from '../store.js';
import { choices, choice, ownTypes, editFilament } from './fils.js';
import { fdbOn } from './fdb.js';
import { ui, set, acts, icon, btn, esc, tools, tool, back, printing, materials, sameAs, radio, radios } from '../ui.js';
import { startFlow } from './flow.js';

export const filling = () => (ui.picker.to || ui.picker.keep ? review() : picker());

// Stands at the left of Home while tools are selected
export function selection() {
  const sel = [...ui.sel].sort(), ts = sel.map(tool), off = s.running > 0, full = ts.filter((t) => !t.empty), none = ts.filter((t) => t.empty);
  return `<div class="side seln"><h2>${sel.length === 1 ? `Tool ${sel[0]}` : sel.length ? `${sel.length} tools` : 'Tap the tools'}<button class="x" data-act="selend" aria-label="Done selecting">${icon('close', 36)}</button></h2>
   <div class="pair"><button class="chip" data-act="selfull">All loaded</button><button class="chip" data-act="selempty">All empty</button></div>
   <p>${sel.length > 1 ? `T${sel.join(', T')}, one after another` : ''}</p>
   ${btn(none.length ? `Load ${none.length > 1 ? none.length + ' empty' : 'T' + none[0].n}` : 'Load', 'pick', { arg: 'load', cls: full.length ? '' : 'primary', off: off || !none.length })}${btn(full.length > 1 ? `Change ${full.length}` : 'Change', 'pick', { arg: 'change', cls: full.length ? 'primary' : '', off: off || !full.length })}
   <div class="pair">${btn('Unload', 'pick', { arg: 'unload', off: off || !full.length })}${btn('Purge', 'pick', { arg: 'purge', off: off || !full.length })}</div></div>`;
}
acts.selfrom = (n) => { if (!printing()) set({ selecting: true, sel: new Set([...(ui.selecting ? ui.sel : []), +n]), sheet: null }); };
acts.select = () => set({ selecting: true, sel: new Set() });
acts.selend = () => set({ selecting: false, sel: new Set() });
acts.sel = (n) => { ui.sel.has(+n) ? ui.sel.delete(+n) : ui.sel.add(+n); set({}); };
acts.selfull = () => set({ sel: new Set(tools().filter((t) => !t.empty).map((t) => t.n)) });
acts.selempty = () => set({ sel: new Set(tools().filter((t) => t.empty).map((t) => t.n)) });

// (want: the material that is asked for, where somebody came for one: a file that needs it)
export function openPicker(kind, list, want) {
  const ts = list.map(tool).filter((t) => (kind === 'load' ? t.empty : !t.empty)).map((t) => t.n);
  if (!ts.length) return;
  const had = tool(ts[0]).type;
  readOwn();   // (your own filaments, also what another screen has added since)
  set({ view: 'home', sheet: null, picker: { kind, tools: ts, type: want && kind !== 'unload' && materials().includes(want) ? want : kind === 'change' && had ? had : materials().includes('PLA') ? 'PLA' : materials()[0] || 'PLA', to: null, keep: kind === 'unload' || kind === 'purge', nozzle: null } });
}
acts.pick = (kind) => openPicker(kind, [...ui.sel].sort());

function picker() {
  const { kind, tools: ts, type } = ui.picker, types = materials([type, ...ownTypes()]);   // (all that the printer reports, what the tool has, and those of your own filaments)
  return `<header>${back('unpick')}<h1>What goes into ${ts.length > 1 ? `tools ${ts.join(', ')}` : `tool ${ts[0]}`}?</h1></header>
   <div class="types ${types.length > 10 ? 'many scroll' : ''}" ${radios('Material')}>${types.map((t) => `<button class="chip ${t === type || (!types.includes(type) && sameAs(t, type)) ? 'on' : ''}" ${radio(t === type || (!types.includes(type) && sameAs(t, type)))} data-act="type" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div>
   <div class="spools scroll">${choices().filter((x) => sameAs(x.type, type)).map((x) => `<button class="sp" data-act="spool" data-arg="${esc(x.key)}" data-key="${esc(x.key)}"><i style="background:${esc(x.color)}">${x.own ? '<em>Yours</em>' : ''}</i><strong>${esc(x.name)}</strong><span>${[x.name.startsWith(x.vendor) ? '' : x.vendor, x.label, x.left != null ? `${x.left} g` : ''].filter(Boolean).map(esc).join(', ')}</span></button>`).join('')}
   <button class="sp" data-act="spool" data-arg="-1" data-key="none"><i class="none"></i><strong>Any ${esc(type)}</strong><span>No colour</span></button>
   ${fdbOn() ? '' : '<button class="sp add" data-act="spoolnew" data-key="new" aria-label="Add your own"><i aria-hidden="true">+</i><strong>Add your own</strong><span>Name and colour</span></button>'}</div>`;
}
acts.unpick = () => set({ picker: null });
acts.type = (t) => set({ picker: { ...ui.picker, type: t } });
const asSpool = (x) => { if (!x) return null; const { key, own, ...spool } = x; return spool; };
acts.spool = (key) => set({ picker: { ...ui.picker, to: { ...(asSpool(choice(key)) || { name: 'No colour set', vendor: '', color: '#8fa6ad' }), type: ui.picker.type } } });   // (the material under the name that the printer said)
// A new one of your own, for this material: when it is kept, it is the one that goes in
acts.spoolnew = () => { const p = ui.picker; editFilament({ type: p.type }, (one) => ui.picker === p && set({ picker: { ...p, type: one.type, to: { ...one } } })); };
acts.respool = () => set({ picker: ui.picker.keep ? null : { ...ui.picker, to: null } });

const NOZZLES = ['0.25', '0.4', '0.4HF', '0.6', '0.6HF', '0.8'];
function review() {
  const { kind, tools: ts, to, nozzle } = ui.picker, one = ts.length === 1 ? tool(ts[0]) : null, t0 = tool(ts[0]);
  const verb = { load: 'Load', change: 'Change', unload: 'Unload', purge: 'Purge' }[kind], what = one ? `tool ${one.n}` : `${ts.length} tools`;
  const steps = {
    change: ['Heats and unloads the old filament', 'You pull it out by hand', `The tool goes to the waste bin, and you push in the ${to?.type}`, 'It is fed and purged, you check the colour'],
    load: ['The tool goes to the waste bin', `You push in the ${to?.type}`, 'It is fed and purged, you check the colour'],
    unload: ['Heats the nozzle and pulls the filament back 55 mm', 'The tool goes back into its dock', 'You pull the filament out by hand'],
    purge: ['Heats the nozzle over the waste bin', 'Pushes 25 mm of filament through', 'The tool goes back into its dock'],
  }[kind];
  const blob = (c, label, sub) => `<div class="blob"><i style="background:${esc(c)}"></i><strong>${esc(label)}</strong><span>${esc(sub)}</span></div>`;
  return `<header>${back('respool')}<h1>${verb} ${what}</h1></header><div class="rev"><div class="swap">${kind !== 'load' ? blob(t0.color, one ? t0.type : `${ts.length} tools`, one ? t0.name : ts.join(', ')) : ''}${to && kind !== 'load' ? icon('right', 56) : ''}${to ? blob(to.color, to.type, to.name) : ''}</div>
   <ol>${steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
   ${one && to ? `<div class="nozrow" ${radios('Nozzle')}><span>Nozzle</span>${[null, ...NOZZLES].map((z) => `<button class="chip ${z === nozzle ? 'on' : ''}" ${radio(z === nozzle)} data-act="noz" data-arg="${z || ''}">${z ? z.replace('HF', ' HF') : `Keep ${esc(one.nozzle)}`}</button>`).join('')}</div>` : ''}
   <div class="acts two">${btn('Back', 'respool')}${btn(`${verb} ${what}`, 'run', { cls: 'primary', hold: true, sub: 'Hold to start. The printer moves and heats.' })}</div>`;
}
acts.noz = (z) => set({ picker: { ...ui.picker, nozzle: z || null } });
acts.run = () => {
  const { kind, tools: ts, to, nozzle } = ui.picker, one = ts.length === 1, list = ts.join(','), nz = nozzle ? ` NOZZLE=${nozzle}` : '', ty = to ? ` FILAMENT=${to.type}` : '';
  const script = {
    load: one ? `LOAD_FILAMENT TOOL=${list}${ty}${nz}` : `LOAD_ALL TOOLS=${list}${ty}`,
    change: one ? `CHANGE_FILAMENT TOOL=${list}${ty}${nz}` : `CHANGE_ALL TOOLS=${list}${ty}`,
    unload: one ? `UNLOAD_FILAMENT TOOL=${list}` : `UNLOAD_ALL TOOLS=${list}`,
    purge: ts.map((t) => `PURGE_FILAMENT TOOL=${t}`).join('\n'),
  }[kind];
  startFlow({ kind, tool: ts[0], tools: ts, to, from: ts.map(tool) }, script);
  set({ picker: null, selecting: false, sel: new Set() });
};
