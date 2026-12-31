// Care: what keeps the printer printing
import { s, gcode } from '../store.js';
import { ui, set, acts, icon, btn, esc, tool, occupied, head, toast, tabIs, tablist, binAsks, atWork, stillMoves, workLine } from '../ui.js';
import { startFlow, asTheyAre, pullOpen } from './flow.js';
import { calibration, calibrate, unsaved } from './calibrate.js';
import { outdated } from './sheets.js';
import { plateFirst } from './plate.js';

export const binFill = () => { const v = s.p.save_variables?.variables || {}; return (v.wastebin_fill || 0) / (v.wastebin_capacity || 3000); };
export function care() {
  if (ui.cal) return calibrate();
  const tabs = `<div class="tabs" ${tablist('Care')}>${[['up', 'Maintenance'], ['cal', 'Calibration']].map(([k, l]) => `<button class="${ui.care === k ? 'on' : ''}" ${tabIs(ui.care === k)} data-act="caretab" data-arg="${k}">${l}${k === 'cal' && unsaved().length ? '<i class="dot" role="img" aria-label="not saved"></i>' : ''}</button>`).join('')}</div>`;
  if (ui.care === 'cal') return head('Care', occupied() ? '' : workLine(), tabs) + calibration();
  const fill = binFill();
  const c = (k, ico, title, sub, w = '') => `<button class="cc" data-act="sheet" data-arg="${k}">${icon(ico, 44)}<strong>${title}</strong><span class="${w}">${sub}</span></button>`;
  return head('Care', occupied() ? 'Most maintenance tasks are unavailable during a print' : atWork() ? workLine() || 'Working' : '', tabs) + `<div class="care">
   ${pullOpen() ? c('pullopen', 'nozzle', 'Cold pull', `T${pullOpen().tool} isn’t finished`, 'w') : c('cold', 'nozzle', 'Cold pull', 'For a clogged nozzle')}
   ${c('clean', 'brush', 'Clean the nozzle', 'Purge and wipe')}
   ${c('stuck', 'target', 'Stuck nozzle', 'Nozzle won’t release from the printhead')}
   <button class="cc" data-act="sheet" data-arg="bin">${icon('bin', 44)}<strong>Waste bin</strong><span class="${fill > .9 ? 'w' : ''}">About ${Math.round(fill * 100)}% full</span><div class="bar ${fill > .9 ? 'paused' : ''}"><i style="width:${Math.min(1, fill) * 100}%"></i></div></button>
   ${c('changer', 'many', 'Tool changer', `${s.p.indx_toolchanger?.stats?.changes ?? 0} tool changes, ${s.p.indx_toolchanger?.stats?.lost_nozzles ?? 0} nozzle drops`)}
   <button class="cc" data-act="readings">${icon('eye', 44)}<strong>Readings</strong><span>Sensors, fans and temperatures</span></button></div>`;
}
acts.caretab = (k) => set({ care: k });
// (its first step homes Z, unless that is homed)
acts.coldrun = (n) => { if (!occupied() && stillMoves()) return; const go = () => startFlow({ kind: 'cold', tool: +n, tools: [+n] }, `${asTheyAre([+n])}COLD_PULL TOOL=${n}`); set({ sheet: null }); if ((s.p.toolhead?.homed_axes || '').includes('z') || !plateFirst(go)) go(); };
// The macro for the whole of it: home if need be, into the bin, heat and
// wait, purge, brush, out of the bin, and the tool into its dock.  (The
// sequence of the cleaner alone heats nothing, and stays in the bin.)
// Not the purge of a tool's page: that one brushes twice while the nozzle is hot, and the plastic
// only strings.  This is what the printer does before it measures with a nozzle, at the start of a
// print and before a bed mesh: purge, cool until the filament is soft, wipe along all of the brush,
// cool further, wipe again, and out of the bin by itself.  It leaves the nozzle warm.
const CLEAN = (n) => `SCREEN_PICK TOOL=${n}\nINDX_CLEAN_NOZZLE FOR_PROBING=1\nM104 S0\nSCREEN_PARK`;
// (the tool that the dialog names, with the filament that it had then)
acts.cleanrun = () => { const o = ui.sheet, n = o?.tool; if (o?.k !== 'clean' || outdated(o) || !(n >= 0) || tool(n).empty || occupied()) return set({}); if (stillMoves()) return; set({ sheet: null }); startFlow({ kind: 'clean', tool: n, tools: [n], from: [tool(n)] }, asTheyAre([n]) + CLEAN(n)); };
// (in a pause for the full bin it is not the answer to that question: the print stays paused)
acts.emptied = () => { set({ sheet: null }); gcode('WASTEBIN EMPTIED=1').then((ok) => ok && toast(`Waste bin count reset to 0${binAsks() ? '. Resume the print when you’re ready.' : ''}`)); };
// Whether a print pauses when the bin is full.  The printer keeps it (undefined: it doesn't do that yet)
export const binPauses = () => (s.p.indx_waste_bin ? Number(s.p.save_variables?.variables?.wastebin_pause ?? 1) !== 0 : undefined);
acts.binpause = (v) => gcode(`WASTEBIN PAUSE=${v === '1' ? 1 : 0}`);
