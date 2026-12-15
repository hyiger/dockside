// Files: pictures, then one file with what it needs and a start
import { s, rpc, gcode } from '../store.js';
import { ui, set, acts, icon, btn, esc, hm, fname, tool, tools, head, back, ink, printing, macro, toast } from '../ui.js';
import { thumb } from './home.js';

export function files() {
  if (ui.file) return one(s.files?.find((f) => f.path === ui.file));
  const list = s.files;
  return head('Files', list ? `${list.length} on the printer, newest first` : 'Reading', `<button class="chip" data-act="cols">${icon('grid', 30)}Size</button>`) +
    `<div class="files scroll n${ui.cols}" data-grid="1">${(list || []).map((f) => `<button class="f" data-act="file" data-long="fmenu" data-arg="${esc(f.path)}" data-key="${esc(f.path)}"><div class="pic">${thumb(f)}</div><strong>${fname(f.path)}</strong><span>${f.meta?.estimated_time ? hm(f.meta.estimated_time) : '--'}${f.meta?.uses?.length > 1 ? `, ${f.meta.uses.length} tools` : ''}</span></button>`).join('') || '<p class="empty">No files yet. Send one from the slicer, or drop it into Mainsail.</p>'}</div>`;
}
// What stands between the file and a print: by tool that it uses
export function check(f) {
  const n = tools().length;
  return (f.meta?.uses || []).map((u) => {
    const t = u.tool < n ? tool(u.tool) : null;
    const bad = !t ? 'This printer does not have this tool' : t.empty ? 'Empty' : u.type && t.type !== u.type ? `${t.type} is loaded` : '';
    return { ...u, t, bad, stale: t && !bad && t.stale };
  });
}
function one(f) {
  if (!f) return head('Files', '', '') + '<p class="empty">This file is gone.</p>';
  const m = f.meta || {}, uses = check(f), bad = uses.filter((u) => u.bad), stale = uses.filter((u) => u.stale), late = macro('PRINT_AFTER').file;
  return `<header>${back('file')}<h1>${fname(f.path)}</h1><div class="r"><button class="chip" data-act="del" data-arg="${esc(f.path)}" ${printing() && s.p.print_stats.filename === f.path ? 'disabled' : ''}>${icon('trash', 30)}Delete</button></div></header><div class="one"><div class="l"><button class="thumb" data-act="view" data-arg="${esc(f.path)}" aria-label="Larger picture">${thumb(f)}</button>
   <dl class="facts"><div><dt>Time</dt><dd>${m.estimated_time ? hm(m.estimated_time) : '--'}</dd></div><div><dt>Filament</dt><dd>${m.filament_weight_total ? m.filament_weight_total.toFixed(1) + ' g' : '--'}</dd></div><div><dt>Bed</dt><dd>${m.first_layer_bed_temp ? m.first_layer_bed_temp + '°' : '--'}</dd></div></dl></div>
   <div class="needs"><h2>${bad.length ? `${bad.length} of ${uses.length} tools do not match` : stale.length ? 'Filament matches' : 'Ready to print'}</h2>
   <ul class="scroll">${uses.map((u) => `<li><b class="num" style="background:${esc(u.t?.color || '#22363e')};color:${ink(u.t?.color || '#22363e')}">${u.tool}</b><span>${esc(u.type || 'Any')}<small>${u.weight ? u.weight.toFixed(1) + ' g' : ''}</small></span><em class="${u.bad ? 'w' : u.stale ? 'w' : 'good'}">${u.bad ? icon('warn', 28) + esc(u.bad) : u.stale ? icon('warn', 28) + 'Not measured' : icon('check', 28) + esc(u.t.name)}</em></li>`).join('')}</ul></div></div>
   <div class="acts two">${btn('Start later', 'later', { arg: f.path, ico: 'clock', off: printing() || !!late })}${btn(bad.length ? 'Print anyway' : 'Start print', 'start', { arg: f.path, cls: bad.length ? 'warn' : 'primary', ico: 'play', hold: true, off: printing() || s.running > 0, sub: printing() ? 'A print is running' : 'Hold to start' })}</div>`;
}
acts.cols = () => set({ cols: { 4: 5, 5: 6, 6: 2, 2: 3, 3: 4 }[ui.cols] });
acts.fmenu = (p) => set({ sheet: { k: 'fmenu', file: p } });
acts.fopen = (p) => set({ sheet: null, file: p });
acts.del = (p) => set({ sheet: { k: 'confirm', title: `Delete ${p.replace(/\.gcode$/, '')}?`, text: 'It is gone from the printer for good.', yes: 'Delete', no: 'Keep it', run: async () => { if (await rpc('server.files.delete_file', { path: 'gcodes/' + p })) { set({ file: null }); toast('Deleted'); } } } });
acts.file = (p) => set({ file: p || null });
acts.start = async (p) => { set({ view: 'home', file: null }); await rpc('printer.print.start', { filename: p }); };
acts.later = (p) => set({ sheet: { k: 'later', file: p } });
acts.laterrun = async (h) => { const f = ui.sheet.file; set({ sheet: null, view: 'home', file: null }); if (await gcode(`PRINT_AFTER FILE="${f}" HOURS=${h}`)) toast(`Starts in ${h} h`); };
