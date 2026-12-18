// Filament: what goes in, look it over, start.  Begins on Home, with one
// tool from its sheet or with several that are selected.
import { s } from '../store.js';
import { LIBRARY } from '../library.js';
import { ui, set, acts, icon, btn, esc, tools, tool, back, printing } from '../ui.js';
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

const order = ['PLA', 'PETG', 'ASA', 'ABS', 'TPU', 'PC', 'PA'];
export function openPicker(kind, list) {
  const ts = list.map(tool).filter((t) => (kind === 'load' ? t.empty : !t.empty)).map((t) => t.n);
  if (!ts.length) return;
  const had = tool(ts[0]).type;
  set({ view: 'home', sheet: null, picker: { kind, tools: ts, type: kind === 'change' && had ? had : 'PLA', to: null, keep: kind === 'unload' || kind === 'purge', nozzle: null } });
}
acts.pick = (kind) => openPicker(kind, [...ui.sel].sort());

function picker() {
  const { kind, tools: ts, type } = ui.picker, have = s.p.filaments?.available || [], types = order.filter((t) => have.includes(t));
  return `<header>${back('unpick')}<h1>What goes into ${ts.length > 1 ? `tools ${ts.join(', ')}` : `tool ${ts[0]}`}?</h1></header>
   <div class="types">${types.map((t) => `<button class="chip ${t === type ? 'on' : ''}" data-act="type" data-arg="${t}">${t}</button>`).join('')}</div>
   <div class="spools scroll">${LIBRARY.map((x, i) => [x, i]).filter(([x]) => x.type === type).map(([x, i]) => `<button class="sp" data-act="spool" data-arg="${i}" data-key="${i}"><i style="background:${x.color}"></i><strong>${esc(x.name)}</strong><span>${esc(x.vendor)}${s.simulated ? `, ${x.left} g` : ''}</span></button>`).join('')}
   <button class="sp" data-act="spool" data-arg="-1" data-key="none"><i class="none"></i><strong>Any ${esc(type)}</strong><span>No colour</span></button></div>`;
}
acts.unpick = () => set({ picker: null });
acts.type = (t) => set({ picker: { ...ui.picker, type: t } });
// (the grams of the list are examples: on a real printer nobody has weighed
// that spool, and what is left on it is not known)
const fromList = (x) => { if (!x || s.simulated) return x; const { left, ...spool } = x; return spool; };
acts.spool = (i) => set({ picker: { ...ui.picker, to: fromList(LIBRARY[+i]) || { type: ui.picker.type, name: 'No colour set', vendor: '', color: '#8fa6ad' } } });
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
   ${one && to ? `<div class="nozrow"><span>Nozzle</span>${[null, ...NOZZLES].map((z) => `<button class="chip ${z === nozzle ? 'on' : ''}" data-act="noz" data-arg="${z || ''}">${z ? z.replace('HF', ' HF') : `Keep ${esc(one.nozzle)}`}</button>`).join('')}</div>` : ''}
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
