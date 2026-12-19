// Files: pictures, then one file with what it needs and a start
import { s, rpc, gcode, readFile, loadFiles, fileNow, renew, live, addError, loadHistory } from '../store.js';
import { ui, set, acts, icon, btn, esc, hm, fname, tool, tools, head, back, ink, printing, macro, toast, clock, radio, radios, tabIs, tablist } from '../ui.js';
import { plateClear, later, waiting, canMap, joinsItself, AS_SLICED } from './plate.js';
import { thumb } from './home.js';

// Two lines for a name, broken where its parts meet.  If that is not
// enough the middle goes: the end is what tells two versions apart.
const ROOM = { 2: 70, 3: 46, 4: 34, 5: 26, 6: 21 };
const short = (p) => { const n = p.split('/').pop().replace(/\.gcode$/i, ''), max = ROOM[ui.cols]; return esc(n.length > max ? `${n.slice(0, max - 10)}…${n.slice(-9)}` : n).replace(/[_.-]/g, '$&<wbr>'); };
// The whole name, for who hears the list instead of seeing it
const called = (f) => [f.path.replace(/\.gcode$/i, ''), f.meta?.estimated_time && hm(f.meta.estimated_time), f.meta?.uses?.length > 1 && `${f.meta.uses.length} tools`].filter(Boolean).join(', ');
export function files() {
  if (ui.file) return one(s.files?.find((f) => f.path === ui.file));
  const tabs = `<div class="tabs lib" ${tablist('Files')}>${[['new', 'Newest'], ['name', 'A to Z'], ['done', 'History']].map(([k, l]) => `<button class="${ui.lib === k ? 'on' : ''}" ${tabIs(ui.lib === k)} data-act="lib" data-arg="${k}">${l}</button>`).join('')}</div>`, size = `<button class="chip" data-act="cols">${icon('grid', 30)}Size</button>`;
  if (ui.lib === 'done') return head('Files', '', tabs) + printed();
  const { dirs, list } = shelf(), dir = ui.lib === 'name' && ui.dir, n = list?.length;
  return (dir ? `<header>${back('dir', dir.split('/').slice(0, -1).join('/'))}<h1>${esc(dir.split('/').pop())}</h1><span class="sub">${n} file${n === 1 ? '' : 's'}</span><div class="r">${tabs}${size}</div></header>` : head('Files', list ? `${s.files.length} on the printer` : 'Reading', tabs + size)) +
    `<div class="files scroll n${ui.cols}" data-grid="1" data-key="${ui.lib} ${esc(ui.dir)}">${dirs.map(([d, k]) => `<button class="f dir" data-act="dir" data-arg="${esc(d)}" data-key="dir ${esc(d)}" aria-label="Folder ${esc(d)}, ${k} file${k === 1 ? '' : 's'}"><div class="pic">${icon('folder', 84)}</div><strong>${short(d)}</strong><div class="fm"><span>${k} file${k === 1 ? '' : 's'}</span></div></button>`).join('')}${(list || []).map((f) => `<button class="f" data-act="file" data-long="fmenu" data-arg="${esc(f.path)}" data-key="${esc(f.path)}" aria-label="${esc(called(f))}"><div class="pic">${thumb(f)}</div><strong>${short(f.path)}</strong><div class="fm"><span>${f.meta?.estimated_time ? hm(f.meta.estimated_time) : '--'}</span>${f.meta?.uses?.length > 1 ? `<span>${f.meta.uses.length} tools</span>` : ''}</div></button>`).join('') || (dirs.length ? '' : s.listed === false ? `<div class="empty"><p>The printer does not say which files it has.</p>${btn('Try again', 'reread', { cls: 'slim primary' })}</div>` : `<p class="empty">${dir ? 'Nothing in this folder.' : 'No files yet. Send one from the slicer, or drop it into Mainsail.'}</p>`)}</div>`;
}
// "Newest" shows all files, wherever they are.  "A to Z" goes by folder.
function shelf() {
  if (!s.files || ui.lib !== 'name') return { dirs: [], list: s.files };
  const at = ui.dir ? ui.dir + '/' : '', dirs = new Map(), list = [], abc = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  for (const f of s.files) if (f.path.startsWith(at)) { const [first, ...rest] = f.path.slice(at.length).split('/'); if (rest.length) dirs.set(at + first, (dirs.get(at + first) || 0) + 1); else list.push(f); }
  return { dirs: [...dirs].sort((a, b) => abc(a[0], b[0])), list: list.sort((a, b) => abc(a.path, b.path)) };
}
acts.lib = (k) => { set({ lib: k, dir: '' }); if (k === 'done' && s.history?.failed) loadHistory(); };
acts.dir = (d) => set({ dir: d });
// --- what was printed, and how it went ----------------------------------
const END = { completed: ['Finished', 'good', 'check'], cancelled: ['Cancelled', '', 'close'], error: ['Error', 'w', 'warn'], klippy_shutdown: ['Printer stopped', 'w', 'warn'], in_progress: ['Printing now', '', 'play'] };
const day = (t) => { const d = new Date(t * 1000), n = new Date(), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() && { year: 'numeric' }) })} ${clock(d)}`; };
const spent = (j) => { const mm = j.filament_used, m = j.metadata || {}; return !mm ? '--' : `${(mm / 1000).toFixed(1)} m${m.filament_total > 0 && m.filament_weight_total > 0 ? `, ${(m.filament_weight_total * mm / m.filament_total).toFixed(1)} g` : ''}`; };
function printed() {
  const h = s.history;
  if (!h) return '<p class="empty">Reading</p>';
  if (h.none) return '<p class="empty">This printer keeps no list of past prints. Moonraker does it with [history] in its configuration.</p>';
  if (h.failed) return `<div class="empty"><p>The list of past prints can not be read.</p>${btn('Try again', 'rehistory', { cls: 'slim primary' })}</div>`;
  if (!h.jobs.length) return '<p class="empty">Nothing was printed yet.</p>';
  return `<div class="jobs scroll">${h.jobs.map((j) => { const f = fileOf(j.filename), gone = s.files ? !f : j.exists === false, [end, cls, ico] = END[j.status] || ['Cut off', 'w', 'warn'];
    return `<button class="job" data-act="file" data-arg="${esc(j.filename)}" data-key="${esc(j.job_id)}" ${gone ? 'disabled' : ''}><div class="pic">${f ? thumb(f) : icon('files', 40)}</div><span class="nm"><strong>${fname(j.filename)}</strong><small>${day(j.start_time)}${gone ? ', the file was deleted' : ''}</small></span><span class="end ${cls}">${icon(ico, 28)}${end}</span><span>${j.status === 'in_progress' ? '--' : hm(j.total_duration)}</span><span>${spent(j)}</span>${gone ? '<i></i>' : icon('right', 30)}</button>`; }).join('')}</div>`;
}
acts.rehistory = () => loadHistory();
// --- which tool prints which colour ------------------------------------
// "to" is by the number that the file uses: the tool that does it.  Every
// tool does one, as the printer has it, so choosing a tool that is taken
// swaps the two.  "join" is by tool: the one that goes on when it is empty,
// and "lost" why one that was chosen for that does not any more.  All of it
// is for one version of the file ("rev").
const count = () => tools().length;
const asSliced = (f) => ({ file: f.path, rev: f.modified, to: Array.from({ length: count() }, (_, i) => i), join: {}, lost: {} });
const mapOf = (f) => (ui.map?.file === f.path && ui.map.rev === f.modified && ui.map.to.length === count() ? ui.map : asSliced(f));
const changedMap = (m) => m.to.some((t, i) => t !== i);
const nozzleOf = (f, i) => { const d = f.meta?.nozzle_diameter, l = Array.isArray(d) ? d : String(d ?? '').split(/[;,]/).map(Number); return l[i] || l[0] || null; };
const misfit = (f, u, t) => { const d = nozzleOf(f, u.tool); return t.empty ? 'Empty' : u.type && t.type !== u.type ? `${t.type} is loaded` : d && t.noz && Math.abs(t.noz.diameter - d) > .01 ? `${t.noz.diameter} mm nozzle` : ''; };
export function check(f, m = mapOf(f)) {
  return (f.meta?.uses || []).map((u) => {
    const t = u.tool < count() ? tool(m.to[u.tool]) : null, bad = t ? misfit(f, u, t) : `No tool ${u.tool} here`;
    // What is on the spool, where that is known.  The tool that goes on
    // when this one is empty counts, but it is said apart.
    const join = t ? m.join[t.n] ?? null : null, more = join != null ? tool(join).left : 0, known = t && !bad && t.left != null && u.weight > 0, few = known && t.left < u.weight;
    return { ...u, t, none: !t, bad, stale: t && !bad && t.stale, join, few, more, short: few && (join == null || (more != null && t.left + more < u.weight)) };
  });
}
// Why tool b can not go on when tool n is empty: it has to have the same
// filament, fit the file, and not be at work itself
function unfit(f, m, n, b) {
  const uses = check(f, { ...m, join: {} }), u = uses.find((x) => x.t?.n === n), t = tool(b), fs = s.p.indx_filament_sensors, st = fs?.sensors?.[n];
  if (!joinsItself()) return 'it does not go on by itself';
  if (!u || uses.some((x) => x.t?.n === b)) return 'it is in use';
  if (['not_calibrated', 'disconnected'].includes(st) || fs?.enabled?.[n] === false) return `T${n} has no sensor`;
  return (t.empty ? 'empty' : misfit(f, u, t)) || (t.type !== tool(n).type ? `${t.type} is loaded` : '');
}
const spare = (f, m, n) => { const taken = new Set(Object.entries(m.join).filter(([k]) => +k !== n).map(([, v]) => v)); return tools().filter((t) => t.n !== n && !taken.has(t.n) && !unfit(f, m, n, t.n)); };
// Before every drawing: somebody may have put something else into the tool
// that was to go on.  Then it does not, and its grams do not count.
export function watchMap() {
  const m = ui.map; if (!m || !Object.keys(m.join).length) return;
  const f = fileOf(m.file); if (!f?.meta || mapOf(f) !== m) return;
  const join = { ...m.join }, lost = { ...m.lost };
  for (const [n, b] of Object.entries(m.join)) { const why = unfit(f, m, +n, b); if (why) { delete join[n]; lost[n] = `T${b}: ${why}`; } }
  if (Object.keys(join).length < Object.keys(m.join).length) ui.map = { ...m, join, lost };
}
const prune = (f, m) => { const at = new Set((f.meta?.uses || []).map((u) => m.to[u.tool])); return { ...m, join: Object.fromEntries(Object.entries(m.join).filter(([k, v]) => at.has(+k) && !at.has(v))) }; };
const swap = (m, g, t) => { const to = [...m.to], o = to.indexOf(t); to[o] = to[g]; to[g] = t; return { ...m, to, lost: {} }; };
const far = (a, b) => { const v = (h) => [1, 3, 5].map((i) => parseInt((h || '#808080').slice(i, i + 2), 16)), x = v(a), y = v(b); return Math.hypot((x[0] - y[0]) * .55, (x[1] - y[1]) * .77, (x[2] - y[2]) * .33); };
// The best of all ways to share out the tools: as many as can be get one
// that fits, of those ways the one where most stay as they are, and then
// the one with the nearest colours.  (Set by set of tools that are taken,
// and not one after the other: a tool given away too early can be the only
// one that fits another.)
function matched(f) {
  const uses = (f.meta?.uses || []).filter((u) => u.tool < count()), all = tools(), seen = new Map();
  const cost = uses.map((u) => all.map((t) => (misfit(f, u, t) ? null : (t.n === u.tool ? 0 : 1e5) + (far(t.color, u.color) || 0))));
  const best = (i, taken) => {
    if (i === uses.length) return { sum: 0, to: [] };
    const key = `${i} ${taken}`; if (seen.has(key)) return seen.get(key);
    const rest = best(i + 1, taken); let b = { sum: rest.sum + 1e8, to: [null, ...rest.to] };
    cost[i].forEach((c, n) => { if (c === null || taken & 1 << n) return; const r = best(i + 1, taken | 1 << n); if (r.sum + c < b.sum) b = { sum: r.sum + c, to: [n, ...r.to] }; });
    seen.set(key, b); return b;
  };
  // Who got none, and who the file does not use, has its own if it is
  // free, or one that is left over
  const m = asSliced(f), to = m.to.map(() => null), free = new Set(m.to);
  best(0, 0).to.forEach((n, i) => { if (n !== null) { to[uses[i].tool] = n; free.delete(n); } });
  to.forEach((n, g) => { if (n === null && free.delete(g)) to[g] = g; });
  return { ...m, to: to.map((n) => { if (n !== null) return n; const [x] = free; free.delete(x); return x; }) };
}
// Why a file can not be started, the same wherever it is asked.  As long as
// the printer has not said what is in the file, nobody knows if it fits.
// After a lost connection the list is one of before, until it was read again.
const notNow = (f) => (!s.listed ? (s.listed === false ? 'Not read' : 'Reading the file') : !f ? 'This file is gone' : printing() ? 'A print is running' : !f.meta ? (f.failed ? 'Not read' : 'Reading the file') : check(f).some((u) => u.none) ? 'Not on this printer' : !plateClear() ? 'Is the plate clear?' : '');
// ... and why not later
export function notLater(f) {
  const why = notNow(f), m = f && mapOf(f);
  if (why) return why;
  if (macro('PRINT_AFTER').file || waiting()) return 'Another print waits';
  return changedMap(m) || Object.keys(m.join).length ? 'Only as sliced' : '';
}
// Why a delayed print that waited for the plate is not set again.  It was
// looked at before, and the file can be another one since.
export async function notAgain(w) {
  const f = await fileNow(w.file);
  if (f === null) return 'The printer does not say which files it has';
  if (!f) return 'The file was deleted';
  if (w.rev == null) return 'It is not known whether the file is still the same';
  if (f.modified !== w.rev) return 'The file was replaced since then';
  return { 'Not read': 'The printer does not say what is in the file' }[notNow(f)] || notNow(f) || (macro('PRINT_AFTER').file ? 'Another print waits' : '');
}
function one(f) {
  if (!f) return `<header>${back('file')}<h1>${fname(ui.file)}</h1></header>${s.files && s.listed ? '<p class="empty">This file is gone.</p>' : '<p class="empty">Reading</p>'}`;
  const unread = !f.meta || !s.listed, failed = s.listed === false || (s.listed && f.failed);
  const meta = f.meta || {}, m = mapOf(f), uses = check(f, m), bad = uses.filter((u) => u.bad), none = uses.some((u) => u.none), stale = uses.filter((u) => u.stale), few = uses.filter((u) => u.short), clear = !unread && !none && !printing() && !plateClear(), no = notNow(f), later = notLater(f), own = changedMap(m) || Object.keys(m.join).length > 0;
  const better = canMap() && bad.length && check(f, matched(f)).filter((u) => u.bad).length < bad.length;
  const num = (n, c) => `<b class="num" style="background:${esc(c || '#22363e')};color:${ink(c || '#22363e')}">${n}</b>`;
  return `<header>${back('file')}<h1>${fname(f.path)}</h1><div class="r"><button class="chip" data-act="del" data-arg="${esc(f.path)}" ${printing() && s.p.print_stats.filename === f.path ? 'disabled' : ''}>${icon('trash', 30)}Delete</button></div></header><div class="one"><div class="l"><button class="thumb" data-act="view" data-arg="${esc(f.path)}" aria-label="Larger picture">${thumb(f)}</button>
   <dl class="facts"><div><dt>Time</dt><dd>${meta.estimated_time ? hm(meta.estimated_time) : '--'}</dd></div><div><dt>Filament</dt><dd>${meta.filament_weight_total ? meta.filament_weight_total.toFixed(1) + ' g' : '--'}</dd></div><div><dt>Bed</dt><dd>${meta.first_layer_bed_temp ? meta.first_layer_bed_temp + '°' : '--'}</dd></div></dl></div>
   <div class="needs"><div class="nhead"><h2>${unread ? (failed ? 'This file can not be read' : 'Reading the file') : bad.length ? `${bad.length} of ${uses.length} tools do not match` : few.length ? `${few.map((u) => `T${u.t.n}`).join(', ')} ${few.length > 1 ? 'have' : 'has'} too little filament` : stale.length || clear ? 'Filament matches' : 'Ready to print'}</h2>${failed ? btn('Try again', 'reread', { arg: f.path, cls: 'slim primary' }) : better ? btn('Match for me', 'mapauto', { arg: f.path, cls: 'slim primary' }) : own ? btn('As sliced', 'mapreset', { arg: f.path, cls: 'slim' }) : ''}</div>
   <ul class="scroll">${uses.map((u) => `<li><button class="mrow" data-act="maptool" data-arg="${u.tool}" ${canMap() && !u.none ? '' : 'disabled'}>${num(u.tool, u.color)}<span>${esc(u.type || 'Any')}<small>${u.weight ? u.weight.toFixed(1) + ' g' : ''}</small></span>${icon('right', 26)}${u.none ? '<b class="num">?</b>' : num(u.t.n, u.t.color)}<em class="${u.bad || u.stale || u.short ? 'w' : ''}">${u.bad ? icon('warn', 26) + esc(u.bad) : u.stale ? icon('warn', 26) + 'Not measured' : u.short ? icon('warn', 26) + 'Too little' : esc(u.t.name)}${u.none || u.t.empty ? '' : `<small class="${u.few ? 'w' : ''}">${grams(u.t)}</small>`}${u.join != null ? `<small class="then">then T${u.join}${tool(u.join).left != null ? `, ${tool(u.join).left} g` : ''}</small>` : u.t && m.lost[u.t.n] ? `<small class="then w">${esc(m.lost[u.t.n])}</small>` : ''}</em></button></li>`).join('')}</ul>
   <p class="dimt">${unread ? (s.listed === false ? 'The printer does not say which files it has, so this one can not be started from here.' : failed ? 'The printer does not say which tools this file needs, so it can not be started from here.' : 'It can be started once the printer has said which tools it needs.') : none ? `This file is made for a printer with more tools than ${count()}. Slice it again.` : canMap() ? 'File at the left, printer at the right. Tap a row to take another tool.' : 'This printer can not swap tools: [indx_tool_mapping] is not in its configuration.'}</p></div></div>
   <div class="acts two">${clear ? btn('Plate is clear', 'plateok', { cls: 'primary', ico: 'check', off: s.running > 0, sub: s.plate?.unread ? 'The printer did not say' : 'The last print is off' }) : btn('Start later', 'later', { arg: f.path, ico: 'clock', off: !!later, sub: later })}${btn(bad.length || few.length ? 'Print anyway' : 'Start print', 'start', { arg: f.path, cls: clear ? '' : bad.length || few.length ? 'warn' : 'primary', ico: 'play', hold: true, off: !!no || s.running > 0, sub: no || 'Hold to start' })}</div>`;
}
const grams = (t) => (t.left == null ? 'Stock unknown' : `${t.left} g left`);
export const fileOf = (p) => s.files?.find((f) => f.path === p);
acts.reread = (p) => { if (s.listed === false) return void loadFiles(); const f = fileOf(p); if (f) readFile(f); };
acts.mapauto = (p) => { const f = fileOf(p); if (f?.meta) set({ map: matched(f) }); };
acts.mapreset = () => set({ map: null });
acts.maptool = (g) => set({ sheet: { k: 'map', g: +g, file: ui.file, rev: fileOf(ui.file)?.modified } });
// (the row that the dialog is about has to be there still)
const rowOf = (o) => { const f = fileOf(o.file); return !o.gone && f?.meta && f.modified === o.rev && check(f).some((u) => u.tool === o.g && u.t) ? f : null; };
acts.mapto = (a) => { const [g, t] = a.split(',').map(Number), f = rowOf(ui.sheet); if (f) set({ map: prune(f, swap(mapOf(f), g, t)) }); };
acts.mapjoin = (a) => { const [n, t] = a.split(',').map(Number), f = rowOf(ui.sheet); if (!f) return; const m = mapOf(f), join = { ...m.join }, lost = { ...m.lost }; delete lost[n]; if (t < 0) delete join[n]; else join[n] = t; set({ map: { ...m, join, lost } }); };
export function mapSheet(box, o) {
  const { g } = o, f = rowOf(o);
  if (!f) { o.gone = true; return box('This file has changed', '<p>The printer has another version of it now, or it is gone. What was chosen here does not count any more.</p>', btn('Close', 'sheet', { cls: 'primary' })); }
  const m = mapOf(f), uses = check(f, m), u = uses.find((x) => x.tool === g), by = new Map(uses.filter((x) => x.t).map((x) => [x.t.n, x.tool])), now = u.t, sp = spare(f, m, now.n);
  return box(`Tool ${g} of the file<em>${esc(u.type)}${u.weight ? `, ${u.weight.toFixed(1)} g` : ''}</em>`, `<div class="mapg" ${radios(`Tool of the printer for tool ${g} of the file`)}>${tools().map((t) => { const why = misfit(f, u, t), o = by.get(t.n); return `<button class="${t.n === now.n ? 'on' : ''} ${why ? 'no' : ''}" ${radio(t.n === now.n)} data-act="mapto" data-arg="${g},${t.n}"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span><strong>${t.empty ? 'Empty' : esc(t.type)}</strong><small class="${/nozzle/.test(why) ? 'w' : ''}">${/nozzle/.test(why) ? esc(why) : o != null && t.n !== now.n ? `Swaps with ${o}` : esc(t.name)}</small>${t.empty ? '' : `<small class="${u.weight && t.left != null && t.left < u.weight ? 'w' : ''}">${grams(t)}</small>`}</span></button>`; }).join('')}</div>
   ${!joinsItself() ? `<p class="dimt">When T${now.n} is empty the print stops and asks you for new filament. This printer does not go on with another tool by itself.</p>` : `<div class="srow"><span>When T${now.n} is empty</span><div class="group" ${radios(`When T${now.n} is empty`)}>${btn('Ask me', 'mapjoin', { arg: `${now.n},-1`, on: m.join[now.n] == null })}${sp.map((t) => btn(`T${t.n} goes on`, 'mapjoin', { arg: `${now.n},${t.n}`, sub: grams(t), on: m.join[now.n] === t.n })).join('')}</div></div>${m.lost[now.n] ? `<p class="w">${esc(m.lost[now.n])}. Choose again.</p>` : ''}${sp.length ? '' : `<p class="dimt">No other tool has ${esc(now.type || 'this filament')} to spare.</p>`}`}`, btn('Done', 'sheet', { cls: 'primary' }), 'wide');
}
// Sent before every start: what the print before had set must not stay
export const mapScript = (m) => [AS_SLICED, ...(changedMap(m) ? [...m.to.map((t, g) => `M863 M P${t} L${g}`), 'M863 E1'] : []), ...Object.entries(m.join).map(([a, b]) => `M864 J A${a} B${b}`)].join('\n');
acts.cols = () => set({ cols: { 4: 5, 5: 6, 6: 2, 2: 3, 3: 4 }[ui.cols] });
acts.fmenu = (p) => set({ sheet: { k: 'fmenu', file: p } });
acts.fopen = (p) => set({ sheet: null, file: p });
acts.del = (p) => set({ sheet: { k: 'confirm', title: `Delete ${p.replace(/\.gcode$/, '')}?`, text: 'It is gone from the printer for good.', yes: 'Delete', no: 'Keep it', run: async () => { if (await rpc('server.files.delete_file', { path: 'gcodes/' + p })) { set({ file: null }); toast('Deleted'); } } } });
acts.file = (p) => set({ file: p || null, map: null });
// What its page says of it: the same file, tools and warnings?
const says = (p) => { watchMap(); const f = fileOf(p); return JSON.stringify([f?.modified, f?.size, notNow(f), f?.meta ? check(f).map((u) => [u.t?.n, u.bad, u.short, u.join]) : 0]); };
acts.start = async (p) => {
  const no = () => { const why = notNow(fileOf(p)); if (why) toast(why); return why; };
  const seen = ui.map, was = says(p), other = () => { if (says(p) === was && ui.map === seen) return false; set({ view: 'files', file: p, sheet: null }); toast('Something has changed. Look at it again'); return true; };
  if (no()) return;
  // Somebody may have changed a tool in this moment
  if (!(await renew(['filaments', 'indx_nozzles', 'indx_filament_sensors', 'print_stats']))) return addError('It does not say what is in its tools now. Try it again.', 'The print was not started');
  // ... or have sent another version of the file
  if (await fileNow(p) === null) return addError('It does not say which files it has now. Try it again.', 'The print was not started');
  if (no() || other()) return;
  const m = mapOf(fileOf(p)); set({ view: 'home', file: null });
  // When it does not start, its tools must not stay for the next one
  const own = canMap() && (changedMap(m) || Object.keys(m.join).length > 0), undo = () => { if (own && !printing() && live()) return gcode(AS_SLICED); };
  if (canMap() && !(await gcode(mapScript(m))) || no() || other()) return undo();
  set({ map: null }); if (!(await rpc('printer.print.start', { filename: p }))) await undo(); };
acts.later = (p) => set({ sheet: { k: 'later', file: p } });
acts.laterrun = async (h) => {
  const o = ui.sheet, f = o.file, why = notLater(fileOf(f)), rev = fileOf(f)?.modified, was = says(f); if (why) return toast(why);
  const now = await fileNow(f); if (ui.sheet !== o) return;
  if (now === null) return set({ sheet: null }), addError('It does not say which files it has now. Try it again.', 'The print was not set');
  if (says(f) !== was || notLater(now)) return set({ view: 'files', file: f, sheet: null }), toast('Something has changed. Look at it again');
  set({ sheet: null, view: 'home', file: null }); if (await later(f, rev, h * 60)) toast(`Starts in ${h} h`);
};
