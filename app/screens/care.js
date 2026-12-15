// Care: what keeps the printer printing
import { s, gcode } from '../store.js';
import { ui, set, acts, icon, btn, esc, tools, tool, printing, held, head, macro, ink, toast } from '../ui.js';
import { startFlow } from './flow.js';

export const binFill = () => { const v = s.p.save_variables?.variables || {}; return (v.wastebin_fill || 0) / (v.wastebin_capacity || 3000); };
export function care() {
  const stale = tools().filter((t) => t.stale), fill = binFill(), off = printing() || s.running > 0;
  const c = (k, ico, title, sub, w = '') => `<button class="cc" data-act="sheet" data-arg="${k}">${icon(ico, 44)}<strong>${title}</strong><span class="${w}">${sub}</span></button>`;
  return head('Care', printing() ? 'Most of this waits for the print to end' : s.running ? esc(s.p.display_status?.message || 'Working') : '') + `<div class="care">
   ${c('measure', 'target', 'Tool offsets', stale.length ? `T${stale.map((t) => t.n).join(', T')} not measured` : 'All measured', stale.length ? 'w' : '')}
   ${c('cold', 'nozzle', 'Cold pull', 'For a clogged nozzle')}
   ${c('clean', 'brush', 'Clean the nozzle', 'Purge and brush')}
   ${c('nozzles', 'adjust', 'Nozzle types', 'Which nozzle each tool has')}
   <button class="cc" data-act="sheet" data-arg="bin">${icon('bin', 44)}<strong>Waste bin</strong><span class="${fill > .9 ? 'w' : ''}">${Math.round(fill * 100)}% full by count</span><div class="bar ${fill > .9 ? 'paused' : ''}"><i style="width:${Math.min(1, fill) * 100}%"></i></div></button>
   ${c('about', 'home', 'This printer', 'Voltage, boards, last messages')}</div>`;
}
acts.coldrun = (n) => { set({ sheet: null }); startFlow({ kind: 'cold', tool: +n, tools: [+n] }, `COLD_PULL TOOL=${n}`); };
acts.cleanrun = () => { set({ sheet: null }); gcode('INDX_CLEAN_NOZZLE SEQUENCE=purge_clean'); };
acts.measurerun = (all) => { set({ sheet: { k: 'measuring' } }); gcode(`INDX_TOOL_OFFSET_CALIBRATE${all ? '' : ' STALE=1'}`).then((ok) => set({ sheet: ok ? { k: 'measured' } : null })); };
acts.saveconfig = () => { set({ sheet: null }); gcode('SAVE_CONFIG'); };
acts.emptied = () => { set({ sheet: null }); gcode('WASTEBIN EMPTIED=1').then((ok) => ok && toast('The count starts again at 0')); };
