// Filament: pick the tools, pick what goes in, look it over, start
import { s } from '../store.js';
import { LIBRARY } from '../library.js';
import { ui, set, acts, icon, btn, esc, tools, tool, cols, toolCard, head, back, ink, printing } from '../ui.js';
import { startFlow, art } from './flow.js';

export function filament() {
  if (ui.picker) return ui.picker.to || ui.picker.keep ? review() : picker();
  const list = tools(), sel = [...ui.sel].filter((n) => n < list.length).sort(), ts = sel.map(tool), off = printing() || s.running > 0;
  const full = ts.filter((t) => !t.empty), none = ts.filter((t) => t.empty), one = ts.length === 1 ? ts[0] : null;
  return head('Filament', sel.length ? '' : 'Tap one tool, or several', `<button class="chip" data-act="selfull">All loaded</button><button class="chip" data-act="selempty">All empty</button>`) +
   `<div class="fil"><div class="tools c${cols(list.length)}">${list.map((t) => toolCard(t, 'sel', { on: ui.sel.has(t.n) })).join('')}</div>
    <div class="side"><h2>${one ? `Tool ${one.n}` : sel.length ? `${sel.length} tools` : 'No tool chosen'}</h2><p>${printing() ? 'A print is running. Change its filament on the print page.' : one ? (one.empty ? 'Nothing loaded' : `${esc(one.vendor)} ${esc(one.type)}<br>${esc(one.name)}`) : sel.length ? `Tools ${sel.join(', ')}, one after another` : 'Choose at the left what to load, change or unload.'}</p>
    ${ts.length && !full.length ? btn('Load', 'pick', { arg: 'load', cls: 'primary', off }) : btn('Change', 'pick', { arg: 'change', cls: 'primary', off: off || !full.length || none.length > 0 })}
    ${full.length && none.length ? btn(`Load ${none.length} empty`, 'pick', { arg: 'load', off }) : ''}
    ${btn('Unload', 'pick', { arg: 'unload', off: off || !full.length })}${btn('Purge 25 mm', 'pick', { arg: 'purge', off: off || !full.length })}</div></div>`;
}
acts.sel = (n) => { ui.sel.has(+n) ? ui.sel.delete(+n) : ui.sel.add(+n); set({}); };
acts.selfull = () => set({ sel: new Set(tools().filter((t) => !t.empty).map((t) => t.n)) });
acts.selempty = () => set({ sel: new Set(tools().filter((t) => t.empty).map((t) => t.n)) });

const order = ['PLA', 'PETG', 'ASA', 'ABS', 'TPU', 'PC', 'PA'];
export function openPicker(kind, list) {
  const ts = list.map(tool).filter((t) => (kind === 'load' ? t.empty : !t.empty)).map((t) => t.n);
  if (!ts.length) return;
  const had = tool(ts[0]).type;
  set({ view: 'filament', sheet: null, picker: { kind, tools: ts, type: kind === 'change' && had ? had : 'PLA', to: null, keep: kind === 'unload' || kind === 'purge', nozzle: null } });
}
acts.pick = (kind) => openPicker(kind, [...ui.sel].sort());

function picker() {
  const { kind, tools: ts, type } = ui.picker, have = s.p.filaments?.available || [], types = order.filter((t) => have.includes(t));
  return `<header>${back('unpick')}<h1>What goes into ${ts.length > 1 ? `tools ${ts.join(', ')}` : `tool ${ts[0]}`}?</h1></header>
   <div class="types">${types.map((t) => `<button class="chip ${t === type ? 'on' : ''}" data-act="type" data-arg="${t}">${t}</button>`).join('')}</div>
   <div class="spools scroll">${LIBRARY.map((x, i) => [x, i]).filter(([x]) => x.type === type).map(([x, i]) => `<button class="sp" data-act="spool" data-arg="${i}" data-key="${i}"><i style="background:${x.color}"></i><strong>${esc(x.name)}</strong><span>${esc(x.vendor)}</span></button>`).join('')}
   <button class="sp" data-act="spool" data-arg="-1" data-key="none"><i class="none"></i><strong>Any ${esc(type)}</strong><span>No colour</span></button></div>`;
}
acts.unpick = () => set({ picker: null });
acts.type = (t) => set({ picker: { ...ui.picker, type: t } });
acts.spool = (i) => set({ picker: { ...ui.picker, to: LIBRARY[+i] || { type: ui.picker.type, name: 'No colour set', vendor: '', color: '#8fa6ad' } } });
acts.respool = () => set({ picker: ui.picker.keep ? null : { ...ui.picker, to: null } });

const NOZZLES = ['0.25', '0.4', '0.4HF', '0.6', '0.6HF', '0.8'];
const heat = { PLA: 215, PETG: 240, TPU: 230, ASA: 260, ABS: 255, PC: 275, PA: 285 };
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
  set({ picker: null, sel: new Set() });
};
