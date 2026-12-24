// Files: pictures, then one file with what it needs and a start
import { s, rpc, gcode, readFile, loadFiles, fileNow, sentAgain, needOf, renew, whole, jobKnown, live, addError, loadHistory, syncPlate, readSpools, nameThere } from '../store.js';
import { ui, set, acts, icon, btn, esc, hm, fname, tool, tools, head, back, ink, printing, occupied, macro, toast, clock, radio, radios, tabIs, tablist, sameAs, sensed } from '../ui.js';
import { openKeys } from './keys.js';
import { openPicker } from './filament.js';
import { plateClear, later, note, waiting, canMap, joinsItself, AS_SLICED, firstTime, stepTime, timeText } from './plate.js';
import { thumb } from './home.js';

// Two lines for a name, broken where its parts meet.  If that is not
// enough the middle goes: the end is what tells two versions apart.
const ROOM = { 2: 70, 3: 46, 4: 34, 5: 26, 6: 21 };
const short = (p) => { const n = p.split('/').pop().replace(/\.gcode$/i, ''), max = ROOM[ui.cols]; return esc(n.length > max ? `${n.slice(0, max - 10)}…${n.slice(-9)}` : n).replace(/[_.-]/g, '$&<wbr>'); };
// The whole name, for who hears the list instead of seeing it
const called = (f) => [f.path.replace(/\.gcode$/i, ''), f.meta?.estimated_time && hm(f.meta.estimated_time), f.meta?.uses?.length > 1 && `${f.meta.uses.length} tools`].filter(Boolean).join(', ');
const tile = (f, note = '') => `<button class="f" data-act="file" data-long="fmenu" data-arg="${esc(f.path)}" data-key="${esc(f.path)}" aria-label="${esc(called(f))}${note ? ', ' + note : ''}"><div class="pic">${thumb(f)}</div><strong>${short(f.path)}</strong><div class="fm"><span>${f.meta?.estimated_time ? hm(f.meta.estimated_time) : '--'}</span>${note ? `<span class="w">${note}</span>` : f.meta?.uses?.length > 1 ? `<span>${f.meta.uses.length} tools</span>` : ''}</div></button>`;
// What finds a file among many, at the right of the headline
const seek = () => `<button class="chip sq" data-act="find" aria-label="Search by name">${icon('search', 30)}</button><button class="chip sq ${ui.only?.type || ui.only?.tools ? 'on' : ''}" data-act="sheet" data-arg="lfilter" aria-label="Filter files by material or number of tools">${icon('filter', 30)}</button>`;
export function files() {
  if (ui.file) return one(s.files?.find((f) => f.path === ui.file));
  if (sought() && ui.lib !== 'done') return search();
  const tabs = `<div class="tabs lib" ${tablist('Files')}>${[['new', 'Newest'], ['name', 'A–Z'], ['done', 'History']].map(([k, l]) => `<button class="${ui.lib === k ? 'on' : ''}" ${tabIs(ui.lib === k)} data-act="lib" data-arg="${k}">${l}</button>`).join('')}</div>`, size = `<button class="chip" data-act="cols">${icon('grid', 30)}Tile size</button>`;
  if (ui.lib === 'done') return head('Files', '', tabs) + printed();
  const { dirs, list } = shelf(), dir = ui.lib === 'name' && ui.dir, n = list?.length;
  return (dir ? `<header>${back('dir', dir.split('/').slice(0, -1).join('/'))}<h1>${esc(dir.split('/').pop())}</h1><span class="sub">${n} file${n === 1 ? '' : 's'}</span><div class="r">${tabs}${size}</div></header>` : head('Files', list ? `${s.files.length} on printer` : 'Loading…', tabs + seek() + size)) +
    `<div class="files scroll n${ui.cols}" data-grid="1" data-key="${ui.lib} ${esc(ui.dir)}">${dirs.map(([d, k]) => `<button class="f dir" data-act="dir" data-arg="${esc(d)}" data-key="dir ${esc(d)}" aria-label="Folder ${esc(d)}, ${k} file${k === 1 ? '' : 's'}"><div class="pic">${icon('folder', 84)}</div><strong>${short(d)}</strong><div class="fm"><span>${k} file${k === 1 ? '' : 's'}</span></div></button>`).join('')}${(list || []).map((f) => tile(f)).join('') || (dirs.length ? '' : s.listed === false ? `<div class="empty"><p>Couldn’t retrieve the printer’s file list.</p>${btn('Try again', 'reread', { cls: 'slim primary' })}</div>` : `<p class="empty">${dir ? 'This folder is empty.' : 'No files yet. Send a file from your slicer or drag it into Mainsail.'}</p>`)}</div>`;
}
// --- one file among many ---------------------------------------------------------
// ui.find: the words that its name or folder has to have, all of them, in any
// order and in small or capital letters.  ui.only: a material that it prints
// with, or how many tools it needs.  That is in what the printer says of a
// file: one that it has not told of yet is neither left out nor taken for a
// match.  It comes after the others, and says that it was not read.
const sought = () => !!(ui.find || ui.only?.type || ui.only?.tools);
const fits = (f) => { const o = ui.only || {}; if (!o.type && !o.tools) return true; const u = f.meta?.uses; if (!u) return null; return (!o.type || u.some((x) => sameAs(x.type, o.type) || x.type === o.type)) && (!o.tools || (o.tools === 1 ? u.length === 1 : u.length > 1)); };
function found() {
  const words = ui.find.toLowerCase().split(/\s+/).filter(Boolean), yes = [], open = [];
  for (const f of s.files || []) { const p = f.path.toLowerCase(); if (!words.every((w) => p.includes(w))) continue; const k = fits(f); if (k) yes.push(f); else if (k === null) open.push(f); }
  return { yes, open };
}
const sayOnly = () => { const o = ui.only || {}; return [o.type, o.tools === 1 ? 'one tool' : o.tools ? 'multiple tools' : ''].filter(Boolean); };
function search() {
  const { yes, open } = found(), what = [ui.find && `\u201c${ui.find}\u201d`, ...sayOnly()].filter(Boolean).join(', '), all = s.files?.length ?? 0;
  const size = `<button class="chip" data-act="cols">${icon('grid', 30)}Tile size</button>`;
  return `<header>${back('unfind')}<h1>${esc(what)}</h1><span class="sub">${s.files ? `${yes.length} of ${all}${open.length ? `, ${open.length} pending` : ''}` : 'Loading…'}</span><div class="r">${seek()}${size}</div></header>
    <div class="files scroll n${ui.cols}" data-grid="1" data-key="find ${esc(what)}">${yes.map((f) => tile(f)).join('')}${open.map((f) => tile(f, 'Details pending')).join('') || (yes.length ? '' : `<div class="empty"><p>${ui.find ? `No files match ${esc(what)}.` : `No files match ${esc(what)}.`}</p>${btn('Show all files', 'unfind', { cls: 'slim primary' })}</div>`)}</div>`;
}
acts.find = () => openKeys({ title: 'Search files', value: ui.find, max: 40, plain: true, note: 'Part of a file or folder name. Every word must match.', done: (v) => set({ find: v, libAt: null }) });
acts.unfind = () => set({ find: '', only: null, libAt: null });
// The materials that the files are known to print with, the most used first
const kinds = () => { const n = new Map(); for (const f of s.files || []) for (const x of new Set((f.meta?.uses || []).map((u) => u.type).filter(Boolean))) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 10); };
export function filterSheet(box) {
  const o = ui.only || {}, unread = (s.files || []).filter((f) => !f.meta).length, ks = kinds();
  return box('Filter files', `<div class="srow"><span>Material</span><div class="group tight" ${radios('Material')}>${btn('Any', 'only', { arg: 'type,', on: !o.type })}${ks.map((k) => btn(k, 'only', { arg: `type,${k}`, on: o.type === k })).join('')}</div></div>
    <div class="srow"><span>need</span><div class="group tight" ${radios('Number of tools')}>${btn('Any', 'only', { arg: 'tools,0', on: !o.tools })}${btn('One tool', 'only', { arg: 'tools,1', on: o.tools === 1 })}${btn('Multiple tools', 'only', { arg: 'tools,2', on: o.tools === 2 })}</div></div>
    ${unread ? `<p class="dimt">${unread} file${unread === 1 ? ' has' : 's have'} no details yet. ${unread === 1 ? 'It stays' : 'They stay'} visible until the printer reports which materials and tools ${unread === 1 ? 'it requires' : 'they require'}.</p>` : ''}`, btn('Done', 'sheet', { cls: 'primary' }), 'wide');
}
acts.only = (a) => { const [k, v] = a.split(','), o = { ...(ui.only || {}), [k]: k === 'tools' ? +v : v }; set({ only: o.type || o.tools ? o : null, libAt: null }); };
// Back from a file to where the list was.  (The list is drawn anew: the place is put back after it.)
export function listAgain() { const el = document.querySelector('.files.scroll'); if (el && ui.libAt != null && !ui.file) { if (narrow()) scrollTo(0, ui.libAt); else el.scrollTop = ui.libAt; ui.libAt = null; } }
// "Newest" shows all files, wherever they are.  "A–Z" goes by folder.
function shelf() {
  if (!s.files || ui.lib !== 'name') return { dirs: [], list: s.files };
  const at = ui.dir ? ui.dir + '/' : '', dirs = new Map(), list = [], abc = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  for (const f of s.files) if (f.path.startsWith(at)) { const [first, ...rest] = f.path.slice(at.length).split('/'); if (rest.length) dirs.set(at + first, (dirs.get(at + first) || 0) + 1); else list.push(f); }
  return { dirs: [...dirs].sort((a, b) => abc(a[0], b[0])), list: list.sort((a, b) => abc(a.path, b.path)) };
}
acts.lib = (k) => { set({ lib: k, dir: '' }); if (k === 'done' && s.history?.failed) loadHistory(); };
acts.dir = (d) => set({ dir: d });
// --- what was printed, and how it went ----------------------------------
const END = { completed: ['Finished', 'good', 'check'], cancelled: ['Canceled', '', 'close'], error: ['Error', 'w', 'warn'], klippy_shutdown: ['Printer stopped', 'w', 'warn'], in_progress: ['Printing now', '', 'play'] };
const day = (t) => { const d = new Date(t * 1000), n = new Date(), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() && { year: 'numeric' }) })} ${clock(d)}`; };
const spent = (j) => { const mm = j.filament_used, m = j.metadata || {}; return !mm ? '--' : `${(mm / 1000).toFixed(1)} m${m.filament_total > 0 && m.filament_weight_total > 0 ? `, ${(m.filament_weight_total * mm / m.filament_total).toFixed(1)} g` : ''}`; };
function printed() {
  const h = s.history;
  if (!h) return '<p class="empty">Loading history…</p>';
  if (h.none) return '<p class="empty">Print history is unavailable. Enable [history] in Moonraker’s configuration to track prints.</p>';
  if (h.failed) return `<div class="empty"><p>Couldn’t load print history.</p>${btn('Try again', 'rehistory', { cls: 'slim primary' })}</div>`;
  if (!h.jobs.length) return '<p class="empty">No prints yet.</p>';
  return `<div class="jobs scroll">${h.jobs.map((j) => { const f = fileOf(j.filename), gone = s.files ? !f : j.exists === false, [end, cls, ico] = END[j.status] || ['Interrupted', 'w', 'warn'];
    return `<button class="job" data-act="file" data-arg="${esc(j.filename)}" data-key="${esc(j.job_id)}" ${gone ? 'disabled' : ''}><div class="pic">${f ? thumb(f) : icon('files', 40)}</div><span class="nm"><strong>${fname(j.filename)}</strong><small>${day(j.start_time)}${gone ? ', file deleted' : ''}</small></span><span class="end ${cls}">${icon(ico, 28)}${end}</span><span>${j.status === 'in_progress' ? '--' : hm(j.total_duration)}</span><span>${spent(j)}</span>${gone ? '<i></i>' : icon('right', 30)}</button>`; }).join('')}</div>`;
}
acts.rehistory = () => loadHistory();
// --- which tool prints which colour ------------------------------------
// "to" is by the number that the file uses: the tool that does it.  Every
// tool does one, as the printer has it, so choosing a tool that is taken
// swaps the two.  "join" is by tool: the one that goes on when it is empty,
// and "lost" why one that was chosen for that does not any more.  All of it
// is for one version of the file ("rev").
const count = () => tools().length;
// (its time and its size, as the file cache compares them: a file sent again
// can keep its time)
export const revOf = (f) => (f ? `${f.modified}:${f.size}` : null);
// ... and on this screen also how often the printer has said that it was sent again: that can leave
// both as they were
const verOf = (f) => (f ? `${revOf(f)}#${sentAgain(f.path)}` : null);
const asSliced = (f) => ({ file: f.path, rev: verOf(f), to: Array.from({ length: count() }, (_, i) => i), join: {}, lost: {} });
const mapOf = (f) => (ui.map?.file === f.path && ui.map.rev === verOf(f) && ui.map.to.length === count() ? ui.map : asSliced(f));
const changedMap = (m) => m.to.some((t, i) => t !== i);
const nozzleOf = (f, i) => { const d = f.meta?.nozzle_diameter, l = Array.isArray(d) ? d : String(d ?? '').split(/[;,]/).map(Number); return l[i] || l[0] || null; };
const misfit = (f, u, t) => { const d = nozzleOf(f, u.tool); return t.empty ? 'Empty' : u.type && t.type !== u.type ? `${t.type} loaded` : d && t.noz && Math.abs(t.noz.diameter - d) > .01 ? `${t.noz.diameter} mm nozzle` : ''; };
export function check(f, m = mapOf(f)) {
  return (f.meta?.uses || []).map((u) => {
    const t = u.tool < count() ? tool(m.to[u.tool]) : null, bad = t ? misfit(f, u, t) : `This printer has no T${u.tool}`;
    // What is on the spool, where that is known.  The tool that goes on
    // when this one is empty counts, but it is said apart.
    // A spool that Filament DB does not have any more says nothing of what
    // is left, and a backup of that kind covers nothing.
    // (a sensor that works and sees no filament at the inlet: what the spool has does not count)
    const join = t ? m.join[t.n] ?? null : null, jt = join != null ? tool(join) : null, more = jt ? jt.left : 0, vacant = !!t && !bad && sensed(t.n) === false, known = t && !bad && !vacant && t.left != null && u.weight > 0, few = known && t.left < u.weight;
    return { ...u, t, none: !t, bad, stale: t && !bad && t.stale, join, few, more, vacant, gone: !!(t && !bad && t.gone && u.weight > 0), short: few && (join == null || jt.gone || (more != null && t.left + more < u.weight)) };
  });
}
// Why tool b can not go on when tool n is empty: it has to have the same
// filament, fit the file, and not be at work itself
function unfit(f, m, n, b) {
  const uses = check(f, { ...m, join: {} }), u = uses.find((x) => x.t?.n === n), t = tool(b), fs = s.p.indx_filament_sensors, st = fs?.sensors?.[n];
  if (!joinsItself()) return 'won’t switch automatically';
  if (!u || uses.some((x) => x.t?.n === b)) return 'already assigned';
  if (['not_calibrated', 'disconnected'].includes(st) || fs?.enabled?.[n] === false) return `T${n} has no active filament sensor`;
  // (its own sensor, where that works, knows better than what is registered)
  if (sensed(b) === false) return 'no filament at its inlet';
  return (t.empty ? 'empty' : misfit(f, u, t)) || (t.type !== tool(n).type ? `${t.type} loaded` : '');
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
const notNow = (f) => (!s.listed ? (s.listed === false ? 'File details unavailable' : 'Reading file…') : !f ? 'File no longer available' : occupied() ? 'Print in progress' : !f.meta ? (f.failed ? 'File details unavailable' : 'Reading file…') : check(f).some((u) => u.none) ? 'Required tool unavailable' : !plateClear() ? 'Is the plate clear?' : '');
// ... and why not later
export function notLater(f) {
  const why = notNow(f), m = f && mapOf(f);
  if (why) return why;
  if (macro('PRINT_AFTER').file || waiting()) return 'Another print is scheduled';
  return changedMap(m) || Object.keys(m.join).length ? 'Original tool assignments only' : '';
}
// Why a delayed print that waited for the plate is not set again.  It was
// looked at before, and the file can be another one since.
export async function notAgain(w) {
  const sent = sentAgain(w.file), f = await fileNow(w.file);
  return f === null ? 'Couldn’t retrieve the printer’s file list' : unlike(w, f, sent);
}
// ... as far as this screen knows by now (sent: how often the file had been sent when it was looked at)
export function unlike(w, f = fileOf(w.file), sent = sentAgain(w.file)) {
  if (!f) return 'The file was deleted';
  // (one kept before the size was: its time alone does not say it)
  if (typeof w.rev !== 'string') return 'Couldn’t verify whether the file has changed';
  if (revOf(f) !== w.rev || sentAgain(w.file) !== sent || (w.need && f.meta && needOf(f.meta) !== w.need)) return 'The file has changed since you scheduled it';
  return { 'File details unavailable': 'Couldn’t read the file details' }[notNow(f)] || notNow(f) || (macro('PRINT_AFTER').file ? 'Another print is scheduled' : '');
}
function one(f) {
  if (!f) return `<header>${back('file')}<h1>${fname(ui.file)}</h1></header>${s.files && s.listed ? '<p class="empty">This file is no longer available.</p>' : '<p class="empty">Loading…</p>'}`;
  const unread = !f.meta || !s.listed, failed = s.listed === false || (s.listed && f.failed);
  const meta = f.meta || {}, m = mapOf(f), uses = check(f, m), bad = uses.filter((u) => u.bad), none = uses.some((u) => u.none), stale = uses.filter((u) => u.stale), few = uses.filter((u) => u.short), lost = uses.filter((u) => u.gone && !u.short), vacant = uses.filter((u) => u.vacant), odd = bad.length || vacant.length || few.length || lost.length, clear = !unread && !none && !printing() && !plateClear(), no = notNow(f), later = notLater(f), own = changedMap(m) || Object.keys(m.join).length > 0;
  const better = canMap() && bad.length && check(f, matched(f)).filter((u) => u.bad).length < bad.length;
  const num = (n, c) => `<b class="num" style="background:${esc(c || '#22363e')};color:${ink(c || '#22363e')}">${n}</b>`;
  return `<header>${back('file')}<h1>${fname(f.path)}</h1><div class="r"><button class="chip" data-act="del" data-arg="${esc(f.path)}" ${printing() && s.p.print_stats.filename === f.path ? 'disabled' : ''}>${icon('trash', 30)}Delete</button></div></header><div class="one"><div class="l"><button class="thumb" data-act="view" data-arg="${esc(f.path)}" aria-label="Enlarge preview">${thumb(f)}</button>
   <dl class="facts"><div><dt>Estimated time</dt><dd>${meta.estimated_time ? hm(meta.estimated_time) : '--'}</dd></div><div><dt>Filament</dt><dd>${meta.filament_weight_total ? meta.filament_weight_total.toFixed(1) + ' g' : '--'}</dd></div><div><dt>Bed</dt><dd>${meta.first_layer_bed_temp ? meta.first_layer_bed_temp + '°' : '--'}</dd></div></dl></div>
   <div class="needs"><div class="nhead"><h2>${unread ? (failed ? 'Couldn’t read this file' : 'Reading file…') : bad.length ? `Tool mismatches (${bad.length} of ${uses.length})` : vacant.length ? `No filament at the sensor of ${vacant.map((u) => `T${u.t.n}`).join(', ')}` : few.length ? `${few.map((u) => `T${u.t.n}`).join(', ')} ${few.length > 1 ? 'have' : 'has'} too little filament` : lost.length ? `Amount unknown on ${lost.map((u) => `T${u.t.n}`).join(', ')}` : stale.length || clear ? 'Filament matches' : 'Ready to print'}</h2>${failed ? btn('Try again', 'reread', { arg: f.path, cls: 'slim primary' }) : better ? btn('Match tools', 'mapauto', { arg: f.path, cls: 'slim primary' }) : own ? btn('Reset to sliced settings', 'mapreset', { arg: f.path, cls: 'slim' }) : ''}</div>
   <ul class="scroll">${uses.map((u) => `<li><button class="mrow" data-act="maptool" data-arg="${u.tool}" ${canMap() && !u.none ? '' : 'disabled'}>${num(u.tool, u.color)}<span>${esc(u.type || 'Any material')}<small>${u.weight ? u.weight.toFixed(1) + ' g' : ''}</small></span>${icon('right', 26)}${u.none ? '<b class="num">?</b>' : num(u.t.n, u.t.color)}<em class="${u.bad || u.vacant || u.stale || u.short || u.gone ? 'w' : ''}">${u.bad ? icon('warn', 26) + esc(u.bad) : u.vacant ? icon('warn', 26) + 'No filament at sensor' : u.stale ? icon('warn', 26) + 'Check offsets' : u.short ? icon('warn', 26) + 'Low filament' : u.gone ? icon('warn', 26) + (u.t.away ? 'Filament DB unavailable' : 'Spool not in Filament DB') : esc(u.t.name)}${u.none || u.t.empty ? '' : `<small class="${u.few ? 'w' : ''}">${grams(u.t)}</small>`}${u.join != null ? `<small class="then">then T${u.join}${tool(u.join).left != null ? `, ${tool(u.join).left} g` : ''}</small>` : u.t && m.lost[u.t.n] ? `<small class="then w">${esc(m.lost[u.t.n])}</small>` : ''}</em></button></li>`).join('')}</ul>
   <p class="dimt">${unread ? (s.listed === false ? 'Dockside can’t start this print without the printer’s file list.' : failed ? 'Dockside can’t start this print because it couldn’t identify the required tools.' : 'You can start the print once the printer reports which tools the file requires.') : none ? `The file uses a tool number this printer doesn’t have. Slice it again for a printer with ${count()} tools.` : canMap() ? 'File on the left, printer on the right. Tap a row to change it.' : 'This printer doesn’t have [indx_tool_mapping] enabled. Tool assignments are fixed.'}</p></div></div>
   <div class="acts ${clear ? 'three' : 'two'}">${clear ? btn('Plate is clear', 'plateok', { cls: 'primary', ico: 'check', off: s.running > 0, sub: s.plate?.unread ? 'Plate status unavailable' : 'Previous print removed' }) : ''}${btn('Start later', 'later', { arg: f.path, ico: 'clock', off: !!later, sub: later })}${btn(odd ? 'Print anyway' : 'Start print', 'start', { arg: f.path, tag: tagOf(f.path), cls: clear ? '' : odd ? 'warn' : 'primary', ico: 'play', hold: true, off: !!no || s.running > 0, sub: no || 'Hold to start' })}</div>`;
}
const grams = (t) => (t.left == null ? 'Amount unknown' : t.away ? `${t.left} g when last read` : t.weighed ? `${t.left} g at last weighing` : `${t.left} g left`);
export const fileOf = (p) => s.files?.find((f) => f.path === p);
acts.reread = (p) => { if (s.listed === false) return void loadFiles(); const f = fileOf(p); if (f) readFile(f); };
acts.mapauto = (p) => { const f = fileOf(p); if (f?.meta) set({ map: matched(f) }); };
acts.mapreset = () => set({ map: null });
acts.maptool = (g) => set({ sheet: { k: 'map', g: +g, file: ui.file, rev: verOf(fileOf(ui.file)) } });
// (the row that the dialog is about has to be there still)
const rowOf = (o) => { const f = fileOf(o.file); return !o.gone && f?.meta && verOf(f) === o.rev && check(f).some((u) => u.tool === o.g && u.t) ? f : null; };
acts.mapto = (a) => { const [g, t] = a.split(',').map(Number), f = rowOf(ui.sheet); if (f) set({ map: prune(f, swap(mapOf(f), g, t)) }); };
acts.mapjoin = (a) => { const [n, t] = a.split(',').map(Number), f = rowOf(ui.sheet); if (!f) return; const m = mapOf(f), join = { ...m.join }, lost = { ...m.lost }; delete lost[n]; if (t < 0) delete join[n]; else join[n] = t; set({ map: { ...m, join, lost } }); };
export function mapSheet(box, o) {
  const { g } = o, f = rowOf(o);
  if (!f) { o.gone = true; return box('This file has changed', '<p>The file was replaced or deleted. Your tool selections no longer apply.</p>', btn('Close', 'sheet', { cls: 'primary' })); }
  const m = mapOf(f), uses = check(f, m), u = uses.find((x) => x.tool === g), by = new Map(uses.filter((x) => x.t).map((x) => [x.t.n, x.tool])), now = u.t, sp = spare(f, m, now.n);
  return box(`Tool ${g} in the file<em>${esc(u.type)}${u.weight ? `, ${u.weight.toFixed(1)} g` : ''}</em>`, `<div class="mapg" ${radios(`Printer tool to use for tool ${g} in the file`)}>${tools().map((t) => { const why = misfit(f, u, t), o = by.get(t.n); return `<button class="${t.n === now.n ? 'on' : ''} ${why ? 'no' : ''}" ${radio(t.n === now.n)} data-act="mapto" data-arg="${g},${t.n}"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span><strong>${t.empty ? 'Empty' : esc(t.type)}</strong><small class="${/nozzle/.test(why) ? 'w' : ''}">${/nozzle/.test(why) ? esc(why) : o != null && t.n !== now.n ? `Swap with file tool ${o}` : esc(t.name)}</small>${t.empty ? '' : `<small class="${u.weight && t.left != null && t.left < u.weight ? 'w' : ''}">${grams(t)}</small>`}</span></button>`; }).join('')}</div>
   ${misfit(f, u, now) ? remedy(f, u, now) : ''}${!joinsItself() ? `<p class="dimt">If T${now.n} runs out of filament, follow the printer’s prompts to change it. Automatic tool switching is unavailable.</p>` : `<div class="srow"><span>If T${now.n} runs out</span><div class="group" ${radios(`If T${now.n} runs out`)}>${btn('Prompt me', 'mapjoin', { arg: `${now.n},-1`, on: m.join[now.n] == null })}${sp.map((t) => btn(`Switch to T${t.n}`, 'mapjoin', { arg: `${now.n},${t.n}`, sub: grams(t), on: m.join[now.n] === t.n })).join('')}</div></div>${m.lost[now.n] ? `<p class="w">${esc(m.lost[now.n])}. Choose another backup tool.</p>` : ''}${sp.length ? '' : `<p class="dimt">No other available tool can take over with ${esc(now.type || 'this filament')}.</p>`}`}${misfit(f, u, now) ? '' : remedy(f, u, now)}`, btn('Done', 'sheet', { cls: 'primary' }), 'wide');
}
// (in the sheet: before the tool that goes on when it is what the chosen tool lacks, after it otherwise)
// What does not fit can be put right from here: the filament of the tool by
// its steps, after which this file is here again with what was chosen for
// it; the nozzle by saying which one is on.  Not while something runs.
function remedy(f, u, now) {
  const why = misfit(f, u, now), off = occupied() || s.running > 0, noz = /nozzle/.test(why), want = nozzleOf(f, u.tool);
  return `<div class="srow"><span>T${now.n} ${now.empty ? 'is empty' : `has ${esc(now.type)} loaded`}</span><div class="group">${now.empty ? btn(`Load ${u.type || 'filament'}`, 'mapfil', { arg: `load,${now.n}`, off, cls: why ? 'primary' : '' }) : btn('Change', 'mapfil', { arg: `change,${now.n}`, off, cls: why && !noz ? 'primary' : '' }) + btn('Unload', 'mapfil', { arg: `unload,${now.n}`, off })}${noz ? btn('Update nozzle settings', 'mapnoz', { arg: now.n, off, sub: want ? `File requires a ${want} mm nozzle` : '' }) : ''}</div></div>
   ${now.stale ? `<p class="dimt w">Measure the offsets for T${now.n} under Care → Calibration → Tool offsets.</p>` : ''}`;
}
acts.mapfil = (a) => { const [kind, n] = a.split(','); if (!rowOf(ui.sheet) || occupied()) return set({}); const f = rowOf(ui.sheet), want = check(f).find((u) => u.tool === ui.sheet.g)?.type; ui.back = { file: ui.file }; openPicker(kind, [+n], want); if (!ui.picker) ui.back = null; };
acts.mapnoz = (n) => set({ sheet: { k: 'nzone', n: +n } });
// Back at the file.  It is looked at as it is now: a file that was replaced
// in the meantime is another one, and what was chosen for the old one is not
// taken over to it.  (Tools that go on for one another are looked at by watchMap.)
export function backToFile() {
  const b = ui.back, f = fileOf(b.file); ui.back = null;
  if (ui.file !== b.file) return;   // (somebody went elsewhere)
  ui.view = 'files';
  if (!f) setTimeout(() => toast('File no longer available'), 0);   // (after this drawing: it is called from within one)
  else if (ui.map?.file === f.path && ui.map.rev !== verOf(f)) { ui.map = null; setTimeout(() => toast('The file changed. Tool assignments have been reset to the slicer settings.'), 0); }
}
// Sent before every start: what the print before had set must not stay
export const mapScript = (m) => [AS_SLICED, ...(changedMap(m) ? [...m.to.map((t, g) => `M863 M P${t} L${g}`), 'M863 E1'] : []), ...Object.entries(m.join).map(([a, b]) => `M864 J A${a} B${b}`)].join('\n');
acts.cols = () => set({ cols: { 4: 5, 5: 6, 6: 2, 2: 3, 3: 4 }[ui.cols] });
// A dialog about a file is about that version of it.  Another one may be sent while it is open, and
// is asked for anew before anything is done with it.
const about = (p) => ({ file: p, rev: ui.sheet?.file === p && ui.sheet.rev !== undefined ? ui.sheet.rev : verOf(fileOf(p)) });
export const replaced = (o) => { if (!['fmenu', 'later', 'confirm'].includes(o.k) || !o.file || o.rev == null || !s.listed) return false; if (verOf(fileOf(o.file)) !== o.rev) o.gone = true; return !!o.gone; };
const NOT = { gone: 'The file was already deleted.', other: 'The file was replaced. Review the new one first.', unknown: 'Couldn’t check whether the file has changed. Try again.' };
const same = (now, rev) => (now === null ? 'unknown' : !now ? 'gone' : verOf(now) !== rev ? 'other' : '');
acts.fmenu = (p) => set({ sheet: { k: 'fmenu', ...about(p) } });
acts.fopen = (p) => set({ sheet: null, file: p });
acts.del = (p) => { const { rev } = about(p); set({ sheet: { k: 'confirm', file: p, rev, title: `Delete ${p.replace(/\.gcode$/, '')}?`, text: 'This permanently deletes the file from the printer.', yes: 'Delete', no: 'Keep file', run: async () => {
  const why = same(await fileNow(p), rev); if (why) return addError(NOT[why], 'File wasn’t deleted');
  if (await rpc('server.files.delete_file', { path: 'gcodes/' + p })) { set({ file: null }); toast('File deleted'); }
} } }); };
// (where the list is: its own place, or that of the page when the page is what is scrolled, in a narrow window)
const narrow = () => document.documentElement.classList.contains('narrow');
acts.file = (p) => set({ file: p || null, map: null, ...(p ? { libAt: narrow() ? scrollY : document.querySelector('.files.scroll')?.scrollTop ?? null } : {}) });
// What its page says of it: the same file, tools, spools and warnings?  (also the spool as the printer
// has it: that comes before the record that the page shows is read again)
const spoolIn = (t) => t && [t.n, t.type, t.name, t.vendor, t.color, t.sid, t.db?.spool, nameThere(t.n)];
const says = (p) => { watchMap(); const f = fileOf(p); return JSON.stringify([f && verOf(f), notNow(f), f?.meta ? check(f).map((u) => [u.tool, u.type, u.weight, spoolIn(u.t), u.bad, u.vacant, u.short, u.join != null && spoolIn(tool(u.join)), u.stale, u.gone]) : 0]); };
// The same in short, on the button that starts it: what somebody who holds it has seen
const tagOf = (p) => { let h = 0; for (const c of says(p)) h = (h * 31 + c.charCodeAt(0)) | 0; return String(h); };
// STOP, a lost connection or a stop of Klipper since it was pressed: it
// does not go on, and a new start needs a new press
const stopped = (e) => { if (s.era === e) return false; addError('STOP was pressed or the printer stopped before the print started. Start it again if you still want it.', 'Print didn’t start'); return true; };
acts.start = async (p, { tag } = {}) => {
  const e = s.era, no = () => { const why = notNow(fileOf(p)); if (why) toast(why); return why; };
  const seen = ui.map, was = says(p), other = () => { if (says(p) === was && ui.map === seen) return false; set({ view: 'files', file: p, sheet: null }); toast('The print settings changed. Review them before continuing.'); return true; };
  if (no()) return;
  // (changed while the button was held, and not drawn yet)
  if (tag !== undefined && tag !== tagOf(p)) { set({ view: 'files', file: p, sheet: null }); return toast('The print settings changed. Review them before continuing.'); }
  // Somebody may have changed a tool in this moment
  const fresh = await renew(['filaments', 'indx_nozzles', 'indx_filament_sensors', 'print_stats', 'indx_toolchanger']); if (stopped(e)) return;
  if (!fresh) return addError('Couldn’t check which filaments are loaded. Try again.', 'Print didn’t start');
  if (!jobKnown(fresh) || !whole(fresh, ['print_stats'])) return addError('Couldn’t check whether a print is active. Try again.', 'Print didn’t start');
  if (!whole(fresh, ['filaments', 'indx_nozzles', 'indx_filament_sensors'])) return addError('Couldn’t check which filaments are loaded. Try again.', 'Print didn’t start');
  // ... or have sent another version of the file, or named another spool
  const [listed] = await Promise.all([fileNow(p), readSpools()]); if (stopped(e)) return;
  if (listed === null) return addError('Couldn’t retrieve the printer’s file list. Try again.', 'Print didn’t start');
  if (no() || other()) return;
  const m = mapOf(fileOf(p)); set({ view: 'home', file: null });
  // When it does not start, its tools must not stay for the next one
  const own = canMap() && (changedMap(m) || Object.keys(m.join).length > 0), undo = () => { if (own && !occupied() && live()) return gcode(AS_SLICED); };
  if (canMap() && !(await gcode(mapScript(m))) || stopped(e) || no() || other()) return undo();
  set({ map: null }); if (!(await rpc('printer.print.start', { filename: p }))) await undo(); };
export const waits = (m) => (m % 60 ? `${m} min` : `${m / 60} h`);
acts.later = (p) => set({ sheet: { k: 'later', ...about(p) } });
// (at a time of day instead of after a while: the same dialog, with that moment in it)
acts.latertime = () => { const o = ui.sheet; if (o?.k === 'later') set({ sheet: { ...o, at: o.at ? null : firstTime() } }); };
acts.laterstep = (m) => { const o = ui.sheet; if (o?.k === 'later' && o.at) set({ sheet: { ...o, at: stepTime(o.at, +m) } }); };
export const PAST = 'That time has passed. Choose another time.';
export const passed = (at) => at - Date.now() < 5000;
// (after so many minutes, or 'at': at the time that the dialog shows)
acts.laterrun = async (m) => {
  const o = ui.sheet, f = o.file, why = notLater(fileOf(f)), was = says(f), e = s.era, at = m === 'at' ? o.at : undefined; if (replaced(o)) return set({}); if (why) return toast(why); if (at && passed(at)) return toast(PAST);
  const [now] = await Promise.all([fileNow(f), readSpools()]), fresh = await renew(['print_stats', 'indx_toolchanger']); if (stopped(e)) return set({ sheet: null }); if (ui.sheet !== o) return;
  if (!jobKnown(fresh) || !whole(fresh, ['print_stats'])) return set({ sheet: null }), addError('Couldn’t check whether a print is active. Try again.', 'Print wasn’t scheduled');
  if (now === null) return set({ sheet: null }), addError('Couldn’t retrieve the printer’s file list. Try again.', 'Print wasn’t scheduled');
  const not = same(now, o.rev); if (not) return set({ view: 'files', file: f, sheet: null }), addError(NOT[not], 'Print wasn’t scheduled');
  const rev = revOf(now), need = needOf(now.meta);
  if (says(f) !== was || notLater(now)) return set({ view: 'files', file: f, sheet: null }), toast('The print settings changed. Review them before continuing.');
  if (at && passed(at)) return toast(PAST);
  // (what another screen has scheduled, or said of the plate, since this page was read)
  await syncPlate(); if (stopped(e)) return set({ sheet: null }); if (ui.sheet !== o) return;
  // Is it still what was looked at?  Asked here, and once more right before it goes to the printer:
  // whatever is asked in between takes its time
  const halt = () => {
    const not = same(fileOf(f), o.rev), no = !not && notLater(fileOf(f));
    if (not) return set({ view: 'files', file: f, sheet: null }), addError(NOT[not], 'Print wasn’t scheduled'), true;
    if (no) return set(macro('PRINT_AFTER').file ? { view: 'home', file: null, sheet: null } : { sheet: null }), toast(no), true;
    if (says(f) !== was) return set({ view: 'files', file: f, sheet: null }), toast('The print settings changed. Review them before continuing.'), true;
    return false;
  };
  if (halt()) return;
  if (at && passed(at)) return toast(PAST);
  set({ sheet: null, view: 'home', file: null }); const old = s.plate?.due, d = await later({ file: f, rev, need }, { minutes: +m, at, e, halt });
  if (d) { note(d, old); toast(at ? `Scheduled for ${timeText(at)}` : `Scheduled to start in ${waits(+m)}`); }
};
