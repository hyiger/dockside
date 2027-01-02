// Files: pictures, then one file with what it needs and a start
import { s, rpc, gcode, can, readFile, loadFiles, fileNow, knownOf, sentAgain, needOf, readSizes, sizesOf, sizesAsked, sizesNoted, renew, whole, jobKnown, live, addError, loadHistory, syncPlate, doubtPlate, readSpools, readProfiles, renewFdb, fdbDue, spoolsRead, nameThere, spoolNow, quote, senses, reads, looksFor, printCount, askTime, NOTIME, samePlate, sameVersion, stillHas, endedBy, LOST, onChange, steady, noHeat } from '../store.js';
import { ui, set, acts, icon, btn, heatBtn, esc, hm, printFile, wholeName, cutAt, fname, folder, allOf, tool, tools, head, back, ink, printing, occupied, macro, toast, clock, timeText, radio, radios, tabIs, tablist, sameAs, suits, sensed, unsensed, atRest, atWork, worksOn, waitsNow, stillMoves, STILL, byHand, handFirst, headAsks, recoverText, toHear } from '../ui.js';
import { offsetsHold, tookOver, chainOf, chainPut, lasting, sameSpool, harmless } from '../rules.js';
import { openKeys } from './keys.js';
import { openPicker } from './filament.js';
import { loadsNow } from './flow.js';
import { closeFirst, restPace, plateClear, vouched, later, note, waiting, plateTag, plateSub, canMap, keepsPlan, joinsItself, AS_SLICED, firstTime, stepTime } from './plate.js';
import { thumb } from './home.js';
import { morph } from '../morph.js';
import { windowAt, windowTo } from '../gestures.js';

// Two lines for a name, broken where its parts meet.  If that is not
// enough the middle goes: the end is what tells two versions apart.
const ROOM = { 2: 70, 3: 46, 4: 34, 5: 26, 6: 21 };
//   (as other names are cut to the same: what of it they do not have is shown then)
const inShort = (p) => p.split('/').pop().replace(/\.gcode$/i, ''), cut = (n, max) => (n.length > max ? `${n.slice(0, max - 10)}…${n.slice(-9)}` : n);
let cuts = { of: null };
const alikeTo = (n, max) => {
  if (cuts.of !== s.files || cuts.max !== max) { cuts = { of: s.files, max, by: new Map() }; for (const x of new Set((s.files || []).map((f) => inShort(f.path)))) { const c = cut(x, max); cuts.by.set(c, [...(cuts.by.get(c) || []), x]); } }
  return (cuts.by.get(cut(n, max)) || []).filter((x) => x !== n);
};
//   (and always how it begins: that is what the part is)
const short = (p) => { const n = inShort(p), max = ROOM[ui.cols], others = n.length > max ? alikeTo(n, max) : [], k = Math.floor(max * .4), on = (x) => x.slice(k); return esc(others.length ? n.slice(0, k) + cutAt(on(n), others.map(on), max - k) : cut(n, max)).replace(/[_.-]/g, '$&<wbr>'); };
// The whole name, for who hears the list instead of seeing it
const called = (f) => [f.path.replace(/\.gcode$/i, ''), f.meta?.estimated_time && hm(f.meta.estimated_time), f.meta?.uses?.length > 1 && `${f.meta.uses.length} tools`].filter(Boolean).join(', ');
// (lone: in a list of one folder, which says it already)
const tile = (f, note = '', lone = false) => `<button class="f" data-act="file" data-long="fmenu" data-arg="${esc(f.path)}" data-key="${esc(f.path)}" aria-label="${esc(called(f))}${note ? ', ' + note : ''}"><div class="pic">${thumb(f)}</div><strong>${short(f.path)}</strong>${lone || !folder(f.path) ? '' : `<small class="in">${esc(folder(f.path, ROOM[ui.cols])).replace(/[_./-]/g, '$&<wbr>')}</small>`}<div class="fm"><span>${f.meta?.estimated_time ? hm(f.meta.estimated_time) : '--'}</span>${note ? `<span class="w">${note}</span>` : f.meta?.uses?.length > 1 ? `<span>${f.meta.uses.length} tools</span>` : ''}</div></button>`;
const shelfTile = ([d, k]) => `<button class="f dir" data-act="dir" data-arg="${esc(d)}" data-key="dir ${esc(d)}" aria-label="Folder ${esc(d)}, ${k} file${k === 1 ? '' : 's'}"><div class="pic">${icon('folder', 84)}</div><strong>${short(d)}</strong><div class="fm"><span>${k} file${k === 1 ? '' : 's'}</span></div></button>`;
// The list itself.  Of more than MANY only the tiles near the window are there: with thousands of them each drawing would
// keep a small computer so busy that STOP answers late.  Those above and below are one empty space each, as high as they
// are (every row has the height that the style says), so the list is as long as it was, and scrolls the same.
//   parts: [[the files, how one is drawn], ...].  part: which of its tiles are there now, in whole rows
const MANY = 100, FIRST = 60;
let all = { key: '', n: 0, at: null }, part = { from: 0, to: FIRST, cols: 0 };
const space = (key, rows) => (rows > 0 ? `<i data-key="//${key}" aria-hidden="true" style="grid-area:span ${rows}/1/auto/-1"></i>` : '');
const tiles = () => { const { from, to, cols } = part; return space('above', from / cols) + Array.from({ length: Math.min(to, all.n) - from }, (_, i) => all.at(from + i)).join('') + space('below', Math.ceil(all.n / cols) - Math.ceil(to / cols)); };
function grid(key, parts, none) {
  const n = parts.reduce((a, [l]) => a + l.length, 0), many = n > MANY, cols = narrow() && part.cols ? part.cols : ui.cols;
  // (another list begins at its top.  With another tile size a row begins elsewhere)
  if (key !== all.key || part.from >= n) part = { from: 0, to: FIRST }; part = { from: part.from - part.from % cols, to: Math.ceil(part.to / cols) * cols, cols };
  all = { key, n, at: (i) => { for (const [l, draw] of parts) { if (i < l.length) return draw(l[i]); i -= l.length; } } };
  return `<div class="files scroll n${ui.cols}" data-grid="1" data-key="${key}" ${many ? 'data-part="1"' : ''}>${many ? tiles() : parts.map(([l, draw]) => l.map((x) => draw(x)).join('')).join('') || none}</div>`;
}
// Which of them have to be there: more than a screen above and below, chosen anew once less than half of one is left.
// True if those are others than before.  (A phone's page is drawn smaller than its style says: a tile tells by how much)
// The first of them in the window, and how far its row is scrolled: with another tile size the same files stay in view then,
// as the browser sees to it for a list that is whole.  (Not on a phone: there it is the page that scrolls)
let place = {};
function keepPlace(el, cols, row, at) {
  if (place.el !== el) place = { el }; else if (place.cols !== cols) el.scrollTop += (Math.floor(place.i / cols) + place.off - at()) * row;
  const now = at(), on = Math.max(0, Math.floor(now + .02)); place = { el, cols, i: Math.floor(place.i / cols) === on ? place.i : on * cols, off: now - on };
}
function moved(el) {
  const css = getComputedStyle(el), cols = css.gridTemplateColumns.split(' ').length, high = el.querySelector('.f').getBoundingClientRect().height * (1 + parseFloat(css.rowGap) / parseFloat(css.gridAutoRows)), box = el.getBoundingClientRect(), top = Math.max(0, box.top);
  const now = () => (top - el.firstElementChild.getBoundingClientRect().top) / high; if (narrow()) place = {}; else keepPlace(el, cols, parseFloat(css.gridAutoRows) + parseFloat(css.rowGap), now);
  const seen = Math.max(1, (Math.min(innerHeight, box.bottom) - top) / high), at = now(), rows = Math.ceil(all.n / cols);
  if (cols === part.cols && (!part.from || part.from / cols <= at - seen / 2) && (part.to >= all.n || part.to / cols >= at + seen * 1.5)) return false;
  part = { from: Math.min(rows - 1, Math.max(0, Math.floor(at - seen * 1.5))) * cols, to: Math.max(1, Math.ceil(at + seen * 2.5)) * cols, cols }; return true;
}
const partly = () => document.querySelector('.files[data-part]');
addEventListener('scroll', () => { const el = partly(); if (el && moved(el)) set({}); }, true);
// What finds a file among many, at the right of the headline
const seek = () => `<button class="chip sq" data-act="find" aria-label="Search by name">${icon('search', 30)}</button><button class="chip sq ${ui.only?.type || ui.only?.tools ? 'on' : ''}" data-act="sheet" data-arg="lfilter" aria-label="Filter files by material or number of tools">${icon('filter', 30)}</button>`;
export function files() {
  if (ui.file) return one(s.files?.find((f) => f.path === ui.file));
  if (sought() && ui.lib !== 'done') return search();
  const tabs = `<div class="tabs lib" ${tablist('Files')}>${[['new', 'Newest'], ['name', 'A–Z'], ['done', 'History']].map(([k, l]) => `<button class="${ui.lib === k ? 'on' : ''}" ${tabIs(ui.lib === k)} data-act="lib" data-arg="${k}">${l}</button>`).join('')}</div>`, size = `<button class="chip" data-act="cols">${icon('grid', 30)}Tile size</button>`;
  if (ui.lib === 'done') return head('Files', '', tabs) + printed();
  const { dirs, list } = shelf(), dir = ui.lib === 'name' && ui.dir, n = list?.length;
  return (dir ? `<header>${back('dir', dir.split('/').slice(0, -1).join('/'))}<h1>${esc(dir.split('/').pop())}</h1><span class="sub">${n} file${n === 1 ? '' : 's'}</span><div class="r">${tabs}${size}</div></header>` : head('Files', listed(s.files && `${s.files.length} on printer`), tabs + seek() + size)) +
    grid(`${ui.lib} ${esc(ui.dir)}`, [[dirs, shelfTile], [list || [], (f) => tile(f, '', ui.lib === 'name')]], s.listed === false ? `<div class="empty"><p>Couldn’t retrieve the printer’s file list.</p>${btn('Try again', 'reread', { cls: 'slim primary' })}</div>` : `<p class="empty">${!s.listed ? 'Loading…' : dir ? 'This folder is empty.' : 'No files yet. Send a file from your slicer or drag it into Mainsail.'}</p>`);
}
// (s.listed: has the list been read since the connection?  null: it is being read, false: it could not be.
// What was read before is still shown, and nothing is said of what is on the printer now)
const listed = (text) => (s.listed ? text : s.listed === false ? '<span class="w">Couldn’t read the file list</span>' : 'Loading…');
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
  return `<header>${back('unfind')}<h1>${esc(what)}</h1><span class="sub">${listed(`${yes.length} of ${all}${open.length ? `, ${open.length} pending` : ''}`)}</span><div class="r">${seek()}${size}</div></header>
    ${grid(`find ${esc(what)}`, [[yes, (f) => tile(f)], [open, (f) => tile(f, 'Details pending')]], s.listed ? `<div class="empty"><p>No files match ${esc(what)}.</p>${btn('Show all files', 'unfind', { cls: 'slim primary' })}</div>` : s.listed === false ? `<div class="empty"><p>Couldn’t retrieve the printer’s file list.</p>${btn('Try again', 'reread', { cls: 'slim primary' })}</div>` : '<p class="empty">Loading…</p>')}`;
}
acts.find = () => openKeys({ title: 'Search files', value: ui.find, max: 40, plain: true, note: 'Part of a file or folder name. Every word must match.', done: (v) => set({ find: v, libAt: null }) });
acts.unfind = () => set({ find: '', only: null, libAt: null });
// The materials that the files are known to print with, the most used first
const kinds = () => { const n = new Map(); for (const f of s.files || []) for (const x of new Set((f.meta?.uses || []).map((u) => u.type).filter(Boolean))) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 10); };
export function filterSheet(box) {
  const o = ui.only || {}, unread = (s.files || []).filter((f) => !f.meta).length, ks = kinds();
  return box('Filter files', `<div class="srow"><span>Material</span><div class="group tight" ${radios('Material')}>${btn('Any', 'only', { arg: 'type,', on: !o.type })}${ks.map((k) => btn(k, 'only', { arg: `type,${k}`, on: o.type === k })).join('')}</div></div>
    <div class="srow"><span>Tools</span><div class="group tight" ${radios('Number of tools')}>${btn('Any', 'only', { arg: 'tools,0', on: !o.tools })}${btn('One tool', 'only', { arg: 'tools,1', on: o.tools === 1 })}${btn('Multiple tools', 'only', { arg: 'tools,2', on: o.tools === 2 })}</div></div>
    ${unread ? `<p class="dimt">${unread} file${unread === 1 ? ' has' : 's have'} no details yet. ${unread === 1 ? 'It stays' : 'They stay'} visible until the printer reports which materials and tools ${unread === 1 ? 'it requires' : 'they require'}.</p>` : ''}`, btn('Done', 'sheet', { cls: 'primary' }), 'wide');
}
acts.only = (a) => { const [k, v] = a.split(','), o = { ...(ui.only || {}), [k]: k === 'tools' ? +v : v }; set({ only: o.type || o.tools ? o : null, libAt: null }); };
// Back from a file, from the dark screen, or once the connection is back, to where the list was.  (The list is drawn anew: the place is put
// back after it, and the tiles that belong there with it, before anybody sees the page: moved.  What had the focus is looked for after that.  True: it was put back)
const listAt = () => { const el = document.querySelector('.files.scroll'); return el && (narrow() ? windowAt() : { x: 0, y: el.scrollTop }); };
export const keepAt = () => { ui.libAt = listAt() || ui.libAt; };
export function listAgain() {
  const near = () => { const el = partly(); if (el && moved(el)) morph(el, tiles()); }, el = document.querySelector('.files.scroll'); near();
  if (!el || !ui.libAt || ui.file) return false;
  if (narrow()) windowTo(ui.libAt); else el.scrollTop = ui.libAt.y; ui.libAt = null; near(); return true;
}
// "Newest" shows all files, wherever they are.  "A–Z" goes by folder.
// (put in order once for each list that the printer gives: that takes long with many)
let shelved = {};
function shelf() {
  if (!s.files || ui.lib !== 'name') return { dirs: [], list: s.files };
  if (shelved.of === s.files && shelved.n === s.files.length && shelved.dir === ui.dir) return shelved;
  const at = ui.dir ? ui.dir + '/' : '', dirs = new Map(), list = [], abc = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  for (const f of s.files) if (f.path.startsWith(at)) { const [first, ...rest] = f.path.slice(at.length).split('/'); if (rest.length) dirs.set(at + first, (dirs.get(at + first) || 0) + 1); else list.push(f); }
  return shelved = { of: s.files, n: s.files.length, dir: ui.dir, dirs: [...dirs].sort((a, b) => abc(a[0], b[0])), list: list.sort((a, b) => abc(a.path, b.path)) };
}
acts.lib = (k) => { set({ lib: k, dir: '' }); if (k === 'done' && s.history?.failed) loadHistory(); };
acts.dir = (d) => set({ dir: d });
// --- what was printed, and how it went ----------------------------------
const END = { completed: ['Finished', 'good', 'check'], cancelled: ['Canceled', '', 'close'], error: ['Error', 'w', 'warn'], klippy_shutdown: ['Printer stopped', 'w', 'warn'], in_progress: ['Printing now', '', 'play'] };
const day = (t) => { const d = new Date(t * 1000), n = new Date(), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() && { year: 'numeric' }) })} ${clock(d)}`; };
const spent = (j) => { const mm = j.filament_used, m = j.metadata || {}; return !mm ? '--' : `${(mm / 1000).toFixed(1)} m${m.filament_total > 0 && m.filament_weight_total > 0 ? `, ${(m.filament_weight_total * mm / m.filament_total).toFixed(1)} g` : ''}`; };
// (the history knows a file by its name only: one that was sent again since is not what was printed.  Its time
// and its size are in what was kept of it then)
const replacedSince = ({ metadata: m }, f) => !!f && ((m?.size != null && f.size != null && m.size !== f.size) || (m?.modified != null && f.modified != null && Math.abs(m.modified - f.modified) > 1));
function printed() {
  const h = s.history;
  if (!h) return '<p class="empty">Loading history…</p>';
  if (h.none) return '<p class="empty">Print history is unavailable. Enable [history] in Moonraker’s configuration to track prints.</p>';
  if (h.failed) return `<div class="empty"><p>Couldn’t load print history.</p>${btn('Try again', 'rehistory', { cls: 'slim primary' })}</div>`;
  if (!h.jobs.length) return '<p class="empty">No prints yet.</p>';
  const all = h.jobs.map((j) => j.filename);
  return `<div class="jobs scroll">${h.jobs.map((j) => { const f = fileOf(j.filename), gone = s.listed ? !f : j.exists === false, other = !gone && replacedSince(j, f), [end, cls, ico] = END[j.status] || ['Interrupted', 'w', 'warn'];
    return `<button class="job" data-act="file" data-arg="${esc(j.filename)}" data-key="${esc(j.job_id)}" ${gone ? 'disabled' : ''}><div class="pic">${f && !other ? thumb(f) : icon('files', 40)}</div><span class="nm"><strong>${fname(j.filename)}</strong><small>${folder(j.filename, 30, all) ? `${esc(folder(j.filename, 30, all))}, ` : ''}${day(j.start_time)}${gone ? ', file deleted' : other ? ', file replaced since' : ''}</small></span><span class="end ${cls}">${icon(ico, 28)}${end}</span><span>${j.status === 'in_progress' ? '--' : hm(j.total_duration)}</span><span>${spent(j)}</span>${gone ? '<i></i>' : icon('right', 30)}</button>`; }).join('')}</div>`;
}
acts.rehistory = () => loadHistory();
// --- which tool prints which colour ------------------------------------
// "to" is by the number that the file uses: the tool that does it.  Every
// tool does one, as the printer has it, so choosing a tool that is taken
// swaps the two.  "join" is by tool: the one that goes on when it is empty
// (chainOf: and the one after that), and "lost", by the first tool of such an
// order, why one that was chosen for that does not any more.  All of it is
// for one version of the file ("rev").
const count = () => tools().length;
// (its time and its size, as the file cache compares them: a file sent again
// can keep its time)
export const revOf = (f) => (f ? `${f.modified}:${f.size}` : null);
// ... and on this screen also how often the printer has said that it was sent again: that can leave
// both as they were
const verOf = (f) => (f ? `${revOf(f)}#${sentAgain(f.path)}` : null);
const asSliced = (f) => ({ file: f.path, rev: verOf(f), to: Array.from({ length: count() }, (_, i) => i), join: {}, lost: {} });
const mapOf = (f) => (ui.map?.file === f.path && ui.map.rev === verOf(f) && ui.map.to.length === count() ? ui.map : asSliced(f));
const changedMap = (m) => m.to.some((t, i) => t !== i), own = (m) => changedMap(m) || Object.keys(m.join).length > 0;
// What somebody chose for a print that starts later (plan: { to, join }), kept with it at the printer and in
// what is noted of it.  Without a plan it is as sliced.
// And in both cases what each of its tools had when it was looked at (has: held), but for a tool that did not fit:
// that was to be put right, and what is wrong with it then is looked at anyway.  (A note of before has it in its plan)
//   (the filament's own number where it has one, and that of the roll: its name can be corrected.  A tool of which
// nobody has said which filament it is can be named later, also one that was loaded as any filament of its material)
const has = (n) => { const t = tool(n), named = spoolNow(n) && t.name !== 'No color set'; return t.empty ? null : { type: t.type, id: t.db?.filament ? `db ${t.db.filament}` : t.sid ? `own ${t.sid}` : '', ...(t.db?.spool ? { roll: String(t.db.spool) } : {}), look: named ? [t.vendor, t.name, t.color].join('|') : '' }; };
// ('' or what is not so any more, see sameSpool.  A tool that is being loaded gets its spool at the end, and the printer
// begins no print until then.  And a roll that is maybe in it, see nameIn in flow.js, is still the one that was chosen)
const turned = (n, was) => { const x = sameSpool(was, has(n)); return x === 'lost' && (loadsNow(n) || (was.roll && String(tool(n).db?.maybe ?? '') === was.roll)) ? '' : x; };
// ... as text, for who has to put it back ('' it has no name, and the material is the same)
const wasIn = (n, was) => { const [vendor, name = ''] = (was?.look || '').split('|'); return name || was?.type !== tool(n).type ? [vendor, was?.type, name].filter((x, i) => x && (i === 2 || !name.toLowerCase().includes(x.toLowerCase()))).join(' ') : ''; };
const planned = (m) => (own(m) ? { to: m.to, join: m.join } : null);
const hadNow = (f, m) => Object.fromEntries(check(f, m).flatMap((u) => (u.t && !u.bad ? [u.t.n, ...u.chain] : [])).map((n) => [n, has(n)]));
export const planMap = (f, d) => ({ ...asSliced(f), ...(d?.plan?.to?.length === count() ? harmless({ to: d.plan.to, join: d.plan.join || {} }) : {}) });
// ... and has it tools of its own that nobody can name here?  Then nothing is said of single ones: as it was sliced is not how it prints
export const planLost = (d) => !!d?.plan && d.plan.to?.length !== count();
// Why it would not print any more what somebody has looked at
function planFault(f, d) {
  const p = d?.plan, was = d?.has !== undefined ? d.has : p?.has, had = was || {};
  // (a note that was damaged in the database, see noteIn in store.js: what can't be compared any more can have changed)
  if (p && !p.to) return 'Its tool assignments can’t be read';
  if (was === null) return 'Its tools may have different filament now';
  if (p?.lost && !keptAs(f, d)) return 'Its tool assignments couldn’t be confirmed';
  if (p && p.to?.length !== count()) return 'the printer has another number of tools now';
  // (a backup of another material by now: what it is to have says more than that it has changed)
  // (held against what the file asks for, or what the first one had: it can be that one that has changed)
  const off = s.runout === undefined ? [] : Object.entries(p?.join || {}).map(([a, b]) => [+a, b, unfit(f, planMap(f, d), +a, b)]).filter((x) => x[2]);
  const bad = off.filter((x) => BOTH.test(x[2])).map(([a, b]) => backupNeeds(f, planMap(f, d), a, b, (x) => had[x]?.type)).find(Boolean); if (bad) return bad;
  const n = spoolsRead() ? Object.keys(had).find((x) => +x < count() && turned(+x, had[x])) : undefined;
  if (n !== undefined) { const is = wasIn(+n, had[n]); return { spool: `T${n} has a different spool now`, other: is ? `T${n} no longer has ${is}` : `T${n} ${had[n] ? 'has' : 'may have'} different filament now`, lost: `T${n}’s ${had[n]?.roll ? 'spool' : 'filament'} is now unknown` }[turned(+n, had[n])]; }
  if (!p) return '';
  // (what the printer does when a filament ends is asked of it after a connection: until then nobody knows)
  if (Object.keys(p.join || {}).length && s.runout === undefined) return NOBACKUP;
  return off.length ? blame(...off[0]) : '';
}
const NOBACKUP = 'Checking whether the printer switches to the backup by itself';
// (one number for a file is that of its first tool: what the others were sliced for is read from the file)
const nozzleOf = (f, i) => {
  const d = f.meta?.nozzle_diameter, own = sizesOf(f), l = own?.length ? own : Array.isArray(d) ? d : String(d ?? '').split(/[;,]/).map(Number);
  return l[i] || (l.length === 1 && (i === 0 || own?.length) && l[0]) || null;
};
// ... and where that can't be read: a nozzle of another size than the first one is for somebody to look at
// ('asked': that is being read now, 'unread': it couldn't be.  '' there is nothing to look at)
const unsized = (f, u, t) => { const d = +f.meta?.nozzle_diameter; return !!t?.noz && d > 0 && nozzleOf(f, u.tool) === null && Math.abs(t.noz.diameter - d) > .01 ? (sizesAsked(f) ? 'asked' : sizesOf(f)?.length === 0 ? 'unread' : '') : ''; };
const offSize = (f, u, t) => { const d = nozzleOf(f, u.tool); return !!(d && t.noz) && Math.abs(t.noz.diameter - d) > .01; };
const misfit = (f, u, t) => (t.empty ? 'Empty' : u.type && !suits(u.type, t.type) ? `${t.type} loaded` : offSize(f, u, t) ? `${t.noz.diameter} mm nozzle` : '');
// ... and with both sides of it, for who has to put it right: what the file asks for there, and what the tool has.  This is
// only for what is shown.  A scheduled print keeps its faults as faultsOf words them, and they are held against those of
// later, also at a screen with a Dockside of before: so that wording stays.  (by: whose work it is, where a tool of the
// printer does that of another one.  A number alone doesn't say then which of the two is meant.  A nozzle that doesn't fit is
// said beside the filament too: else somebody loads what it needs, and it still doesn't fit)
const sides = (f, u, t = u.t, by = '') => {
  const bad = misfit(f, u, t), noz = `a ${nozzleOf(f, u.tool)} mm nozzle`; if (!bad) return '';
  if (/nozzle$/.test(bad)) return `needs ${noz}${by} · has ${t.noz.diameter} mm`;
  return twice(f, u, t) ? `needs ${u.type || 'filament'} and ${noz}${by} · ${t.empty ? 'empty' : `has ${t.type}`}, ${t.noz.diameter} mm` : `needs ${u.type || 'filament'}${by} · ${t.empty ? 'empty' : bad}`;
};
const twice = (f, u, t) => { const bad = misfit(f, u, t); return !!bad && !/nozzle$/.test(bad) && offSize(f, u, t); };
// (so that has been seen, too, by who schedules it, in the words that faultsOf has for it once the filament fits.  Also a size
// that couldn't be read: that comes out then as well)
export const besides = (f, m = mapOf(f)) => check(f, m).filter((u) => u.t && u.bad).map((u) => (twice(f, u, u.t) ? `T${u.t.n}: ${u.t.noz.diameter} mm nozzle` : unsized(f, u, u.t) === 'unread' ? `T${u.t.n}: ${UNSIZED}` : '')).filter(Boolean);
export const needs = (f, u) => `T${u.t.n} ${sides(f, u, u.t, u.t.n === u.tool ? '' : ` for file tool ${u.tool}`)}`;
const inFull = (f, m, x) => { const u = x && check(f, m).find((y) => y.t && y.bad && x === `T${y.t.n}: ${y.bad}`); return u ? needs(f, u) : x; };
export function check(f, m = mapOf(f)) {
  const all = f.meta?.uses || [], roll = (u) => (u.tool < count() ? tool(m.to[u.tool]).db?.spool : null);
  return all.map((u) => {
    // (a roll that is registered in two tools of the file has to do for both)
    const one = u.weight > 0 && roll(u), same = one ? all.filter((x) => x.weight > 0 && roll(x) === one) : [], shared = same.length > 1 ? same.map((x) => m.to[x.tool]) : null, need = shared ? same.reduce((a, x) => a + x.weight, 0) : u.weight;
    const t = u.tool < count() ? tool(m.to[u.tool]) : null, bad = t ? misfit(f, u, t) : `This printer has no T${u.tool}`;
    // What is on the spool, where that is known.  The tools that go on
    // when this one is empty count, each roll once, but it is said apart.
    // A spool that Filament DB does not have any more says nothing of what
    // is left, and a backup of that kind covers nothing.
    // (a sensor that works and sees no filament at the inlet: what the spool has does not count.  One that
    // works and gives no reading is not the same: blind.  A dock that was never measured: undock)
    const chain = t ? chainOf(m.join, t.n) : [], next = chain.map(tool), vacant = !!t && !bad && sensed(t.n) === false, known = t && !bad && !vacant && t.left != null && u.weight > 0, few = known && t.left < need;
    const stock = t && u.weight > 0 ? lasting(need, [t, ...next].map((x) => ({ n: x.n, left: x.left, gone: x.gone, roll: x.db?.spool }))) : null;
    return { ...u, t, none: !t, bad, undock: !!t && t.undocked, blind: !!t && unsensed(t.n), unsized: !bad && unsized(f, u, t) === 'unread', sizing: !bad && unsized(f, u, t) === 'asked', stale: t && !bad && t.stale, chain, stock, need, shared, jstale: next.some((x) => x.stale), few, vacant, gone: !!(t && !bad && t.gone && u.weight > 0), short: few && stock.ends === null && stock.unknown === null };
  });
}
// Is it noticed when the filament of tool n ends?
const noticed = (n) => { const fs = s.p.indx_filament_sensors; return !fs || (senses(fs, n) && reads(fs, n)); };
const INLET = 'no filament at its inlet';
// Why tool b can not go on when tool n is empty, whatever is printed: this is about the tools as they are
// now, and is asked before a print and during it (the print page, a tool's sheet).  first: the tool that the order
// began with, which has what the file needs, unless that is known (want: the material that the file asks for there)
// (hard: the printer does not switch then.  It looks at neither the material nor the inlet of the next tool: in a
// print that runs it switches to that one all the same, and somebody has to be told in time.  A newer one looks at
// both, and holds the material against that of the tool that has run out ('join_material').  not: what it should have)
function handover(n, b, first = n, want = '') {
  const a = tool(first), t = tool(b), ran = tool(n), looks = looksFor('join_material'), no = (why, hard = true, not = '') => ({ why, hard, not });
  if (!joinsItself()) return no('won’t switch automatically');
  // (its end has to be noticed for that: a sensor that is off, or a board that answers no more, or that was
  // read only when Klipper started, notices none)
  if (!noticed(n)) return no(`T${n} has no working filament sensor`);
  if (t.undocked) return no('its dock isn’t measured');
  // (what the printer does with offsets that are not measured is set there: with 'error' it declines the
  // tool at the moment that it is needed.  Otherwise it goes on, and the page says so beside it)
  if (t.stale && s.stalePolicy === 'error') return no('its offsets aren’t measured');
  if (a.noz && t.noz && Math.abs(t.noz.diameter - a.noz.diameter) > .01) return no(`${t.noz.diameter} mm nozzle`, true, `${a.noz.diameter} mm`);
  // (its own sensor, where that works, knows better than what is registered)
  if (sensed(b) === false) return no(INLET, looks);
  if (looks && !t.empty && !ran.empty && !suits(ran.type, t.type)) return no(`${t.type} loaded`, true, ran.type);
  if (unsensed(b)) return no('no reading from its sensor', false);
  // (a tool that has taken over needn't have what the file asks for: the one after it is no worse for that)
  return t.empty ? no('empty', false) : !a.empty && !suits(a.type, t.type) && !(want && suits(want, t.type)) ? no(`${t.type} loaded`, false, want || a.type) : no('', false);
}
// What a backup lacks that the first tool has.  Which of it the file asks for only the printer learns, when it
// prints: it may decline the tool then.  So it is said, and somebody decides
export const lesser = (n, b) => { const a = tool(n).noz, t = tool(b).noz; return !a || !t ? '' : [a.high_flow && !t.high_flow && 'isn’t high-flow', a.hardened && !t.hardened && 'isn’t hardened'].filter(Boolean).join(' and '); };
// ... and for this file: it has to fit that too, and not be at work itself, nor wait for another one.  (n can be a
// backup, with b as the one after it.  A roll that is registered in both is there once, and that is so for the orders of
// two tools of the file, too: the first of them has it, or, when one is chosen (picks), the one that has it already)
function unfit(f, m, n, b, picks = false) {
  const uses = check(f, { ...m, join: {} }), u = uses.find((x) => x.t && (x.t.n === n || chainOf(m.join, x.t.n).includes(n))), roll = tool(b).db?.spool;
  if (joinsItself() && (!u || uses.some((x) => x.t?.n === b) || Object.entries(m.join).some(([k, v]) => v === b && +k !== n))) return 'already assigned';
  const { why } = handover(n, b, u?.t.n), not = why || misfit(f, u, tool(b)); if (not || !roll) return not;
  const before = chainOf(m.join, u.t.n), twin = [...uses.map((x) => x.t?.n), ...(before.includes(n) ? before.slice(0, before.indexOf(n) + 1) : []), ...uses.filter((x, i) => x.t && x !== u && (picks || i < uses.indexOf(u))).flatMap((x) => chainOf(m.join, x.t.n))].find((x) => x != null && x !== b && tool(x).db?.spool === roll);
  return twin === undefined ? '' : `same spool as T${twin}`;
}
// (which tool it is about: one that can't go on, or the one before it, whose end nobody would notice)
const blame = (n, b, why) => (why.startsWith(`T${n} `) ? why : `T${b}: ${why}`);
// (... and away from the page of the file, where its row says what it needs: with that)
const BOTH = /^empty$| loaded$| nozzle$/i;
// (had: what the tools are to have where the file names no material.  '' when the backup itself is right)
const backupNeeds = (f, m, n, b, had) => { const u = check(f, m).find((x) => x.t && (x.t.n === n || x.chain.includes(n))), both = u && sides(f, { ...u, type: u.type || had(u.t.n) || '' }, tool(b), ' as a backup'); return both ? `T${b} ${both}` : ''; };
// (one that has taken over already is no backup any more: the tool before it has no part in the print then.  A tool
// that waits for one that waits has one)
export const joinsNow = () => {
  const { enabled, gcode_to_tool: to, joins } = s.p.indx_tool_mapping || {}, all = joins || []; if (!enabled || !Array.isArray(to)) return all;
  const by = Object.fromEntries(all), on = new Set(to.flatMap((n) => [n, ...chainOf(by, n)])); return all.filter(([n]) => on.has(n));
};
// ... and all that go on after tool n in it, one after the other: [{ n, why, hard, off: the one before it at which the
// printer stops, or null }]
const whose = (by, b) => by.find((j) => j[1] === b)?.[0];
// The tools that the file of the print uses, as they stand for it now: { n, type: what it asks for there } ([]: not known,
// null: not read yet, as on a page that was just opened)
const usedNow = () => { const tm = s.p.indx_tool_mapping, f = printFile(); return (f ? !f.meta && !f.failed : s.listed === null) ? null : (f?.meta?.uses || []).map((u) => ({ n: tm?.enabled ? tm.gcode_to_tool?.[u.tool] : u.tool, type: u.type || '' })); };
// The tool whose work tool n goes on with in it: the first one of its order that the file uses.  (Where that is none, or is
// not known, the first one of all)
const headOf = (by, n) => { const used = (usedNow() || []).map((u) => u.n); let at = null; for (let i = 0; i <= by.length; i++) { if (used.includes(n)) at = n; const up = whose(by, n); if (up === undefined) break; n = up; } return at ?? n; };
export const nextNow = (n) => {
  const by = joinsItself() ? joinsNow() : [], l = chainOf(Object.fromEntries(by), n), first = headOf(by, n), want = usedNow()?.find((u) => u.n === first)?.type; let off = null;
  // (two names of one material, and the printer's temperatures for them aren't read yet: whether it takes the one for the
  // other is not known, so it is no "Ready")
  const names = (a, b) => looksFor('join_material') && !s.profiles && !a.empty && !b.empty && aliased([a.type, b.type]) ? { why: `${b.type} loaded`, not: a.type } : {};
  return l.map((b, i) => { const ran = i ? l[i - 1] : n, x = { n: b, ...handover(ran, b, first, want), off }; if (!x.why) Object.assign(x, names(tool(ran), tool(b))); if (x.why && x.hard) off ??= b; return x; });
};
// Are two of these names the same material?  (TPU is FLEX.)  Only the temperatures that the printer has for each say whether
// it takes one for the other
const aliased = (types) => { const l = [...new Set(types.filter(Boolean).map((x) => String(x).toUpperCase()))]; return l.some((a, i) => l.slice(i + 1).some((b) => sameAs(a, b))); };
// So they are read, once with each connection, where a tool is about to do the work of another one: on the page of a file,
// and while a print has backups
onChange(() => {
  if (s.profiles || s.profilesNote || !live() || !can('LIST_FILAMENTS')) return;   // (a Klipper that has stopped would refuse it, and every screen would hear that)
  const f = ui.file ? fileOf(ui.file) : null, runs = !f && occupied() && joinsItself() && joinsNow().length; if (!f && !runs) return;
  if (aliased([...tools().filter((t) => !t.empty).map((t) => t.type), ...(f ? f.meta?.uses || [] : usedNow() || []).map((u) => u.type)])) readProfiles();
});
// The tool that tool b waits for, as a list: { n: whose, and why, hard and off as above }
export const backs = (b) => {
  const by = joinsItself() ? joinsNow() : [], n = whose(by, b); if (n === undefined) return [];
  return nextNow(headOf(by, n)).filter((x) => x.n === b).map((x) => ({ ...x, n, why: x.off !== null ? `T${x.off} can’t take over` : x.why }));
};
// ... and how that one stands, in words
export const lackText = ({ why, not }) => `${why}${not ? `, not ${not}` : ''}`;
export const stands = (x) => (x.off !== null ? `Not reached: ${x.why}` : !x.why ? 'Ready' : `${x.hard ? 'Can’t take over' : 'Check it'}: ${lackText(x)}`);
// What is wrong with the backups of the print that runs, for the page of the print: [{ prev: the tool that has to run
// out first, n, why, hard, not }], in the order of their tools, so that a tool change does not turn the words around.
// What lies behind a tool at which the printer stops is never reached: that one is what to look at.  (A tool that
// the file does not use never runs out in this print.  Which it uses is not known of every file, and until it has been
// read nothing is said)
export const poorBackups = () => {
  if (!printing() || !joinsItself()) return [];
  const by = joinsNow(), used = usedNow()?.map((u) => u.n); if (!used) return [];
  return [...new Set(by.map(([n]) => headOf(by, n)))].filter((n) => !used.length || used.includes(n)).sort((a, b) => a - b)
    .flatMap((n) => nextNow(n).filter((x) => x.why && x.off === null).map((x) => ({ ...x, prev: whose(by, x.n) })));
};
// (one that notices nothing when it ends: that is a fault of the tool before)
const deaf = ({ prev, why }) => why.startsWith(`T${prev} `);
// ... in words: what to look at, and what happens then
const poor = (x) => { const { prev, n, why, hard } = x, is = lackText(x); return deaf(x) ? [why, `If it runs out, the printer won’t switch to T${n}.`]
  : hard ? [`Backup T${n} can’t take over: ${is}`, `If T${prev} runs out, the print pauses.`] : [`Check backup T${n}: ${is}`, `If T${prev} runs out, the printer may still switch to it.`]; };
export const backupSays = () => {
  const [x, ...more] = poorBackups(); if (!x) return null; const at = (y) => (deaf(y) ? y.prev : y.n), [what, then] = poor(x), also = [...new Set(more.map(at))].filter((n) => n !== at(x));
  return { tool: x.prev, what: also.length ? `${what}. Also check ${also.length > 2 ? `${also.length} more` : tnames(also)}.` : what, then };
};
// ... and what helps then, for the sheet of a tool: about the first thing that is wrong in the order that it is in ('' there
// is nothing).  While a print runs nothing can be loaded into another tool, and nothing set there: filament that is out can
// be pushed in again (not where there is none), and else the tool before it needs a new spool in time
export const inTime = (n) => {
  const by = joinsNow(), first = headOf(by, n), x = poorBackups().find((y) => headOf(by, y.prev) === first); if (!x) return '';
  return deaf(x) ? `The printer won’t notice when T${x.prev} is empty, so change its filament before that.`
    : x.why === INLET && !tool(x.n).empty ? `Push the filament of T${x.n} back into its inlet, or change the filament of T${x.prev} before it runs out.` : `T${x.n} can’t be changed now, so change the filament of T${x.prev} before it runs out.`;
};
// The tools that can be at place i after tool n: none that has its place before that, or in the order of another tool.
// (one that comes later changes places with what is there)
const spare = (f, m, n, i = 0) => { const l = chainOf(m.join, n), prev = i ? l[i - 1] : n, others = Object.keys(m.join).filter((k) => +k !== n && !l.includes(+k)).map((k) => m.join[k]); return tools().filter((t) => t.n !== n && !l.slice(0, i).includes(t.n) && !others.includes(t.n) && !unfit(f, { ...m, join: chainPut(m.join, n, i, t.n) }, prev, t.n, true)); };
// The order as far as every tool in it fits: with the first that doesn't it is over, and those behind it are not put
// in its place.  lost: which one it was
function sound(f, m) {
  const uses = check(f, m), lost = { ...m.lost }, is = { ...m, join: {}, lost };
  for (const u of uses) u.chain.forEach((b, i) => { is.join[i ? u.chain[i - 1] : u.t.n] = b; });
  for (const u of uses) for (let i = 0, n = u.t?.n; i < u.chain.length; n = u.chain[i++]) { const b = u.chain[i], why = unfit(f, is, n, b); if (why) { lost[u.t.n] = blame(n, b, why); for (const x of [n, ...u.chain.slice(i)]) delete is.join[x]; break; } }
  return is;
}
// Before every drawing: somebody may have put something else into the tool
// that was to go on.  Then it does not, and its grams do not count.
export function watchMap() {
  const m = ui.map; if (!m || !Object.keys(m.join).length) return;
  const f = fileOf(m.file); if (!f?.meta || mapOf(f) !== m) return;
  const is = sound(f, m); if (Object.keys(is.join).length < Object.keys(m.join).length) ui.map = is;
}
// Other tools for the file (m, was: before that).  A tool that it still uses keeps its backups, as far as none of them
// has got work of its own, and what was said of them
const prune = (f, m, was) => {
  const used = (x) => new Set((f.meta?.uses || []).map((u) => x.to[u.tool])), at = used(m), before = used(was), join = {}, lost = Object.fromEntries(Object.entries(was.lost).filter(([k]) => at.has(+k) && before.has(+k)));
  for (const n of at) if (before.has(n)) for (let a = n, l = chainOf(was.join, n); l.length; a = l.shift()) { if (at.has(l[0])) { lost[n] = `T${l[0]}: already assigned`; break; } join[a] = l[0]; }
  return { ...m, join, lost };
};
const swap = (m, g, t) => { const to = [...m.to], o = to.indexOf(t); to[o] = to[g]; to[g] = t; return { ...m, to, lost: {} }; };
const far = (a, b) => { const v = (h) => [1, 3, 5].map((i) => parseInt((h || '#808080').slice(i, i + 2), 16)), x = v(a), y = v(b); return Math.hypot((x[0] - y[0]) * .55, (x[1] - y[1]) * .77, (x[2] - y[2]) * .33); };
// The best of all ways to share out the tools: as many as can be get one
// that fits, then one with filament at its sensor, then one that has enough
// and is measured, of those ways the one where most stay as they are, and
// then the one with the nearest colours.  (Set by set of tools that are taken,
// and not one after the other: a tool given away too early can be the only
// one that fits another.)
function matched(f) {
  const uses = (f.meta?.uses || []).filter((u) => u.tool < count()), all = tools(), seen = new Map();
  const cost = uses.map((u) => all.map((t) => (misfit(f, u, t) || t.undocked || barStale(t) ? null : (sensed(t.n) === false || unsensed(t.n) ? 1e7 : 0) + (u.weight > 0 && t.left != null && t.left < u.weight ? 1e6 : 0) + (t.stale ? 9e5 : 0) + (t.n === u.tool ? 0 : 1e5) + (far(t.color, u.color) || 0))));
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
// Is that way better than the one there is?  It has to give more tools that fit, or more with filament at
// the sensor and nothing new to warn of
const tally = (uses) => { const n = (fn) => uses.filter(fn).length, bad = (u) => u.bad || u.undock || (u.t && barStale(u.t)), gap = (u) => u.vacant || u.blind; return { bad: n(bad), gap: n(gap), odd: n((u) => bad(u) || gap(u) || u.short || u.gone || u.stale) }; };
function better(f, uses) {
  const now = tally(uses); if (!canMap() || !(now.bad || now.gap)) return false;
  const then = tally(check(f, matched(f))); return then.bad < now.bad || (then.bad === now.bad && then.gap < now.gap && then.odd < now.odd);
}
// Why a file can not be started, the same wherever it is asked.  As long as
// the printer has not said what is in the file, nobody knows if it fits.
// After a lost connection the list is one of before, until it was read again.
// (m: with which tools, when it is not what is chosen on its page now)
const notNow = (f, m) => (!s.listed ? (s.listed === false ? 'File details unavailable' : 'Reading file…') : !f ? 'File no longer available' : occupied() ? 'Print in progress' : !f.meta ? (f.failed ? 'File details unavailable' : 'Reading file…') : check(f, m).some((u) => u.none) ? 'Required tool unavailable' : noHeat()?.label || cannot(f, m) || (plateClear() ? '' : 'Is the plate clear?'));
// (a tool that the printer would not pick up or print with, or nobody knows if there is filament in it, and
// what its setup has left to do by hand)
// (what the printer does with offsets that are not measured is asked of it after every connection.  Until it
// has said so nobody knows if it would print with them, also with those of a tool that goes on for another)
const barStale = (t) => offsetsHold(t.stale, s.stalePolicy) === 'stale';
const POLICY = { reading: 'Checking the printer’s offset setting', failed: 'Couldn’t read the printer’s offset setting' };
const policyAsked = (uses) => (uses.some((u) => u.stale || u.jstale || u.t?.stale) ? POLICY[offsetsHold(true, s.stalePolicy)] || '' : '');
const cannot = (f, m) => byHand(true, true) || unready(f, m);
// (a nozzle that came off, or that nobody knows, has a page of its own, which says what to do: who wants to print is
// brought there, also after "Later".  Everything else is said here)
const noNozzle = (why) => { const h = handFirst(true, true); return h?.k === 'nozzle' && why === h.label; };
// (a button has room for the name of it only)
export const atLength = (why) => (why && why === noHeat()?.label ? noHeat().text : why);
const refuse = (why) => (noNozzle(why) ? acts.recover() : toast(atLength(why)));
function unready(f, m) {
  const uses = check(f, m), dock = uses.find((u) => u.undock), blind = uses.find((u) => u.blind), stale = uses.find((u) => u.t && barStale(u.t));
  return dock ? `T${dock.t.n}’s dock isn’t measured` : blind ? `No reading from T${blind.t.n}’s sensor` : stale ? `T${stale.t.n}’s offsets aren’t measured` : policyAsked(uses);
}
// ... and why not later
export function notLater(f) {
  const why = notNow(f), m = f && mapOf(f);
  if (why) return why;
  if (macro('PRINT_AFTER').file || waiting()) return 'Another print is scheduled';
  return own(m) && !keepsPlan() ? 'Original tool assignments only' : '';
}
// What every start goes by, now, later or set again, asked of the printer anew and all in the same way:
// the file, the spools and the plate, and last what it says of its tools and its print.  An answer that
// does not come, or only half, is no "all is well".  why: what could not be known, and nothing is sent
// then.  now: the file as it is there.  plate: could its record be read?
// (and the temperatures of two names of one material, where the file, a tool and its backups have different ones of them:
// without those the two pass for the same)
const twoNames = (u) => !!u.t && aliased([u.type, ...[u.t, ...u.chain.map(tool)].filter((t) => !t.empty).map((t) => t.type)]), namesDiffer = (f, m) => (f?.meta ? check(f, m) : []).some(twoNames);
// (the spools of Filament DB are part of it: what is on them is asked for anew when one of them has a part in
// the print, and once more when the bridge has told of a change meanwhile.  Without an answer they show what
// was read last as that, and the page says so before anything is printed by it)
const rolls = (f, m) => (f?.meta ? check(f, m) : []).some((u) => u.t?.db?.spool || u.chain.some((n) => tool(n).db?.spool));
// (w: a print that waits, which goes with its own tools, or as it is sliced, whatever is chosen on its page)
async function askAll(p, w = null) {
  await readSizes(fileOf(p));
  const m = (f) => (w && f?.meta ? planMap(f, w) : undefined), uses = () => { const f = fileOf(p); return rolls(f, m(f)); }, differ = (f) => namesDiffer(f, m(f));
  const [now, spools, plate] = await Promise.all([fileNow(p), readSpools(), syncPlate(), !s.profiles && differ(fileOf(p)) && readProfiles()]);
  // (the time for the spools counts from here: a slow list of the files takes nothing of it)
  const till = steady() + 6000; let st; for (let i = 0; i < 3; i++) { if (uses()) { const slow = setTimeout(() => toast('Checking the filament amounts…'), 1000); await renewFdb(till); clearTimeout(slow); } st = await renew(['filaments', 'indx_nozzles', 'indx_filament_sensors', 'print_stats', 'indx_toolchanger', 'indx_tool_mapping']); if (!uses() || !fdbDue()) break; }
  const f = fileOf(p), why = st && (!jobKnown(st) || !whole(st, ['print_stats'])) ? 'Couldn’t check whether a print is active. Try again.'
    : !st || !whole(st, ['filaments', 'indx_nozzles', 'indx_filament_sensors', 'indx_toolchanger']) ? 'Couldn’t check which filaments are loaded. Try again.'
      : now === null ? 'Couldn’t retrieve the printer’s file list. Try again.' : !spools ? 'Couldn’t check how much filament is left. Try again.'
        : !s.profiles && can('LIST_FILAMENTS') && differ(f) ? `Couldn’t check whether the printer treats these materials alike${s.profilesNote && s.profilesNote !== 'reading' ? ` (${s.profilesNote})` : ''}. Try again, or change the tool’s material to the one in the file.`
          : uses() && fdbDue() ? UPDATING : '';
  return { now, plate, why };
}
export const UPDATING = 'The filament amounts are still being updated. Try again.';
const NOPOLICY = 'Couldn’t check whether the printer accepts tools whose offsets aren’t measured. Try again.';
const NOPLATE = 'Couldn’t check with the printer whether the plate is clear. Try again.';
// Why a delayed print that waited for the plate is not set again (no).  It was
// looked at before, and the file and the tools can be other ones since.
// blind: that could not be found out
// (Filament DB was not read yet or does not answer: what is on its spool is not known now, and that is no
// fault of the print.  A tool with such a spool shows that there was a bridge to it, also when none answers
// now.  Is it switched off, or does it answer without that spool, then nothing more will be known)
// (the same for what is to be done by hand first, for a chamber that is too hot or isn't read, and for what the printer has not said yet: it goes on waiting)
export const unsure = (no) => { const wait = [noHeat(), handFirst(true, true)].find((x) => no && no === x?.label); if (wait) return wait.text; if (Object.values(POLICY).includes(no)) return NOPOLICY; if (no === NOBACKUP) return 'Couldn’t check whether the printer switches to the backup by itself. Try again.'; const n = /^T(\d+): (?:remaining filament unknown|filament amount not up to date)$/.exec(no)?.[1]; return n && tool(+n).away && s.fdb?.enabled !== false ? `Couldn’t check how much filament is left on T${n}. Try again, or cancel the scheduled print and start the file yourself.` : ''; };
export async function notAgain(w) {
  const sent = sentAgain(w.file), { now, plate, why } = await askAll(w.file, w);
  if (why || !plate) return { blind: why || NOPLATE };
  const no = unlike(w, now, sent), blind = unsure(no); return blind ? { blind } : { no };
}
const UNSIZED = 'nozzle size couldn’t be checked';
// What does not fit a file, for each tool.  What somebody has seen of that
// and scheduled all the same is noted with the delayed print (seen)
export const faultsOf = (f, m = mapOf(f)) => check(f, m).flatMap((u) => (!u.t ? [] : [u.bad, u.vacant && 'no filament at its sensor', u.short && 'low filament', u.gone && 'remaining filament unknown', u.unsized && UNSIZED, u.stale && 'offsets not measured'].filter(Boolean).map((x) => `T${u.t.n}: ${x}`).concat(u.chain.flatMap((n) => [tool(n).stale && `T${n}: offsets not measured`, lesser(u.t.n, n) && `Backup T${n}: ${lesser(u.t.n, n)}`].filter(Boolean)))));
// What each tool of a file, and each backup of one, is recorded with, for the printer to look at once more right before it starts:
// another spool there needs another look, also one of the same material
export const sameSpools = (f, m = mapOf(f)) => [...new Set(f?.meta ? check(f, m).flatMap((u) => (u.t ? [u.t.n, ...u.chain] : [])) : [])].map((n) => stillHas(n)).join('');
// (an amount that is one of before: Filament DB does not answer.  Its page says so, and so it has been seen
// there.  It is no fault of the tool, and no reason to take a print back.  Switched off, it will say nothing
// more, and that is no reason to wait for it either: see unlike)
export const oldAmounts = (f, m = mapOf(f)) => check(f, m).flatMap((u) => (u.t ? [u.t, ...u.chain.map(tool)] : [])).filter((t) => t.away && t.left != null).map((t) => `T${t.n}: filament amount not up to date`);
// Is what is on its spools on its way at this moment?
export const weighing = (w) => { const x = fileOf(w.file); return rolls(x, x?.meta ? planMap(x, w) : undefined) && fdbDue(); };
// Is that file the one that was looked at then?
export const sameFile = (w, f) => revOf(f) === w.rev && !(w.need && f.meta && needOf(f.meta) !== w.need);
export const CHANGED = 'The file has changed since you scheduled it', UNSURE = 'Couldn’t verify whether the file has changed';
// ... as far as this screen knows by now (sent: how often the file had been sent when it was looked at)
export function unlike(w, f = fileOf(w.file), sent = sentAgain(w.file)) {
  if (!f) return 'The file was deleted';
  // (one kept before the size was: its time alone does not say it)
  if (typeof w.rev !== 'string') return UNSURE;
  if (!sameFile(w, f) || sentAgain(w.file) !== sent) return CHANGED;
  // (... and kept before it was noted when somebody looked at it: nobody can tell the printer that then.  Now isn't it)
  if (!w.looked && looksFor('file')) return UNSURE;
  sizesNoted(f, w.sizes); const m = planMap(f, w), no = notNow(f, m);
  return { 'File details unavailable': 'Couldn’t read the file details' }[no] || no || (macro('PRINT_AFTER').file ? 'Another print is scheduled' : '') || (planLost(w) ? '' : inFull(f, m, [...faultsOf(f, m), ...(s.fdb?.enabled === false ? [] : oldAmounts(f, m))].find((x) => !w.seen?.includes(x)))) || planFault(f, w) || (w.plan && !keepsPlan() ? 'This printer can’t store tool assignments with a scheduled print' : '');
}
// What is wrong with the tools of one that the printer has set, and nobody has seen when it was set, or ''.
// (grave: only what it must not start with.  Too little filament ends in a pause, as ever.  And a note of before
// Dockside looked at the nozzle sizes (it has no 'has') says nothing of them, so nobody could have seen that)
export function unfitNow(d, f, grave) {
  if (!f?.meta) return '';
  if (sameFile(d, f)) sizesNoted(f, d.sizes); readSizes(f); if (planLost(d)) return planFault(f, d);
  const m = planMap(f, d), no = unready(f, m);   // (what it does with offsets, it says in a moment: that hides nothing else)
  return (Object.values(POLICY).includes(no) ? '' : no) || inFull(f, m, faultsOf(f, m).find((x) => !d.seen?.includes(x) && !(grave && (/low filament|unknown$|not measured$|^Backup/.test(x) || (!d.has && x.endsWith(UNSIZED)))))) || known(planFault(f, d));
}
// What is still to be done for one that is scheduled, or that waits for the plate, in one line ('' nothing).  Somebody has seen
// it and scheduled it all the same, as the filament can be changed after that too: so it is no fault, and it isn't
// forgotten either.  (Offsets, and amounts that nobody knows: with those somebody has said that it can print.  Where filament
// and nozzle are both wrong there is only room for what it needs)
export function toDo(d, f) {
  if (!d || !f?.meta || !sameFile(d, f) || planLost(d)) return '';
  sizesNoted(f, d.sizes); readSizes(f);
  const l = check(f, planMap(f, d)).filter((u) => u.t && (u.bad || u.vacant || u.short)).sort((a, b) => a.t.n - b.t.n), [u] = l;
  return !u ? '' : l.length > 1 ? `Still to do: ${l.length > 4 ? `${l.length} tools` : tnames(l.map((x) => x.t.n))}` : `T${u.t.n} ${u.bad ? (twice(f, u, u.t) ? sides(f, u).split(' · ')[0] : sides(f, u)) : u.vacant ? 'has no filament at its sensor' : 'has too little filament'}`;
}
const known = (x) => (x === NOBACKUP ? '' : x);
const num = (n, c) => `<b class="num" style="background:${esc(c || '#22363e')};color:${ink(c || '#22363e')}">${n}</b>`;
// Which tool prints what of a file, and who goes on for it, for a dialog.  d: what is noted of a delayed print (its
// own tools).  Without it: as it is chosen now, and what is wrong with that is said beside it already
export function planList(f, d) {
  if (!f?.meta) return '';
  const m = d ? planMap(f, d) : mapOf(f), say = (t) => [t.type || 'Empty', t.name].filter(Boolean).join(' '), faults = d ? faultsOf(f, m) : [];
  return `<ul class="plan" aria-label="Tool assignments">${check(f, m).map((u) => { const w = u.t ? faults.filter((x) => x.startsWith(`T${u.t.n}: `) || u.chain.some((n) => x.includes(`T${n}: `))).map((x) => (u.bad && x === `T${u.t.n}: ${u.bad}` ? sides(f, u).replace('needs', 'Needs') : x.replace(`T${u.t.n}: `, ''))) : [];
    return `<li><span class="nums" role="img" aria-label="Tool ${u.tool} in the file, ${u.t ? `T${u.t.n}` : 'no tool'} in the printer">${num(u.tool, u.color)}${icon('right', 22)}${u.t ? num(u.t.n, u.t.color) : num('?')}</span><span>${u.t ? esc(say(u.t)) : 'Not available'}${u.chain.map((n, i) => `<small>${i ? 'Then' : 'Backup'} T${n}, ${esc(say(tool(n)))}</small>`).join('')}${w.length ? `<small class="w">${esc(w.join(', '))}</small>` : ''}</span></li>`; }).join('')}</ul>`;
}
// ... and where there is no room for that: what was changed on the page behind the dialog
export function planBrief(f) {
  const uses = check(f, mapOf(f)), mine = uses.filter((u) => !u.t || u.t.n !== u.tool || u.chain.length), rest = uses.length - mine.length;
  return `<div class="brief" aria-label="Tool assignments">${mine.map((u) => `<span class="nums" role="img" aria-label="Tool ${u.tool} in the file, ${u.t ? `T${u.t.n}` : 'no tool'} in the printer${u.chain.map((n, i) => `, ${i ? 'then' : 'backup'} T${n}`).join('')}">${num(u.tool, u.color)}${icon('right', 22)}${u.t ? num(u.t.n, u.t.color) : num('?')}${u.chain.map((n) => `<small>then</small>${num(n, tool(n).color)}`).join('')}</span>`).join('')}${rest ? `<small>${rest === 1 ? 'The other tool is' : 'The others are'} as sliced</small>` : ''}</div>`;
}
// Were tools chosen for it that are not as it was sliced?
export const chosen = (f) => !!f?.meta && own(mapOf(f));
function one(f) {
  if (!f) return `<header>${back('file')}<h1>${fname(ui.file)}</h1></header>${s.files && s.listed ? '<p class="empty">This file is no longer available.</p>' : '<p class="empty">Loading…</p>'}`;
  const unread = !f.meta || !s.listed, failed = s.listed === false || (s.listed && f.failed); readSizes(f);
  const meta = f.meta || {}, m = mapOf(f), uses = check(f, m), bad = uses.filter((u) => u.bad), none = uses.some((u) => u.none), stale = uses.filter((u) => u.stale || u.jstale), undock = uses.filter((u) => u.undock), unmeasured = uses.filter((u) => u.t && barStale(u.t)), asked = policyAsked(uses), hand = handFirst(true, true), cold = noHeat(), blind = uses.filter((u) => u.blind), names = (l) => l.map((u) => `T${u.t.n}`).join(', '), few = uses.filter((u) => u.short), lost = uses.filter((u) => u.gone && !u.short), vacant = uses.filter((u) => u.vacant), unsize = uses.filter((u) => u.unsized), sizing = uses.filter((u) => u.sizing), mixed = !s.profiles && can('LIST_FILAMENTS') && uses.some(twoNames), odd = bad.length || vacant.length || few.length || lost.length || unsize.length, clear = !unread && !none && !occupied() && !plateClear(), no = notNow(f), later = notLater(f), mine = own(m), off = noNozzle(no), go = odd ? 'Print anyway' : 'Start print';
  return `<header>${back('file')}<h1>${fname(f.path)}</h1><div class="r"><button class="chip" data-act="del" data-arg="${esc(f.path)}" ${printing() && s.p.print_stats.filename === f.path ? 'disabled' : ''}>${icon('trash', 30)}Delete</button></div></header><div class="one"><div class="l"><button class="thumb" data-act="view" data-arg="${esc(f.path)}" aria-label="Enlarge preview">${thumb(f)}</button>
   ${allOf(f.path) || f.path.length > 30 ? wholeName(f.path) : ''}<dl class="facts"><div><dt>Estimated time</dt><dd>${meta.estimated_time ? hm(meta.estimated_time) : '--'}</dd></div><div><dt>Filament</dt><dd>${meta.filament_weight_total ? meta.filament_weight_total.toFixed(1) + ' g' : '--'}</dd></div><div><dt>Bed</dt><dd>${meta.first_layer_bed_temp ? meta.first_layer_bed_temp + '°' : '--'}</dd></div></dl></div>
   <div class="needs"><div class="nhead"><h2>${unread ? (failed ? 'Couldn’t read this file' : 'Reading file…') : bad.length ? `Tool mismatches (${bad.length} of ${uses.length})` : cold ? cold.label : hand ? esc(hand.label) : undock.length ? `Dock not measured for ${names(undock)}` : unmeasured.length ? `Offsets not measured for ${names(unmeasured)}` : blind.length ? `No sensor reading for ${names(blind)}` : asked ? asked : vacant.length ? `No filament at the sensor of ${names(vacant)}` : unsize.length ? `Check the nozzle size of ${names(unsize)}` : few.length ? `${few.map((u) => `T${u.t.n}`).join(', ')} ${few.length > 1 ? 'have' : 'has'} too little filament` : lost.length ? `Amount unknown on ${lost.map((u) => `T${u.t.n}`).join(', ')}` : sizing.length ? `Checking the nozzle size for ${names(sizing)}…` : mixed ? (!s.profilesNote || s.profilesNote === 'reading' ? 'Checking materials…' : 'Couldn’t check the materials') : stale.length || clear ? 'Filament matches' : 'Ready to print'}</h2>${failed ? btn('Try again', 'reread', { arg: f.path, cls: 'slim primary' }) : better(f, uses) ? btn('Match tools', 'mapauto', { arg: f.path, cls: 'slim primary' }) : ['setup', 'screws'].includes(hand?.k) ? btn('Resume setup', 'setup', { arg: 'go', cls: 'slim primary', off: occupied() || s.running > 0 || !!s.prompt }) : off ? btn(recoverText(), 'recover', { cls: 'slim primary' }) : ['tight', 'unsure'].includes(hand?.k) ? btn('Check', 'screwask', { cls: 'slim primary', off: occupied() }) : headAsks() ? btn('Check', 'headask', { cls: 'slim primary', off: occupied() }) : hand ? '' : undock.length ? btn('Measure docks', 'cal', { arg: 'docks', cls: 'slim primary', off: occupied() || s.running > 0 }) : unmeasured.length ? btn('Measure offsets', 'cal', { arg: 'offsets', cls: 'slim primary', off: occupied() || s.running > 0 }) : blind.length ? btn('Try again', 'resense', { cls: 'slim primary', off: s.running > 0 }) : mine ? btn('Reset to sliced settings', 'mapreset', { arg: f.path, cls: 'slim' }) : ''}</div>
   <ul class="scroll">${uses.map((u) => `<li><button class="mrow" data-act="maptool" data-arg="${u.tool}" ${u.t && u.bad ? `aria-describedby="needs-${u.tool}"` : ''} ${canMap() && !u.none ? '' : 'disabled'}>${num(u.tool, u.color)}<span>${esc(u.type || 'Any material')}<small>${u.weight ? u.weight.toFixed(1) + ' g' : ''}</small>${u.t && offSize(f, u, u.t) ? `<small>${nozzleOf(f, u.tool)} mm nozzle</small>` : ''}</span>${icon('right', 26)}${u.none ? '<b class="num">?</b>' : num(u.t.n, u.t.color)}<em class="${u.bad || u.undock || u.blind || u.vacant || u.stale || u.short || u.gone || u.unsized || u.sizing ? 'w' : ''}">${u.bad ? icon('warn', 26) + esc(u.bad) : u.undock ? icon('warn', 26) + 'Dock not measured' : u.blind ? icon('warn', 26) + 'No sensor reading' : u.vacant ? icon('warn', 26) + 'No filament at sensor' : u.unsized || u.sizing ? icon('warn', 26) + `${u.t.noz.diameter} mm nozzle?` : u.stale ? icon('warn', 26) + 'Check offsets' : u.short ? icon('warn', 26) + 'Low filament' : u.gone ? icon('warn', 26) + (u.t.away ? 'Filament DB unavailable' : 'Spool not in Filament DB') : esc(u.t.name)}${u.none || u.t.empty ? '' : `<small class="${u.few ? 'w' : ''}">${grams(u.t)}</small>`}${u.chain.length ? `<small class="then ${u.jstale || lacks(u) ? 'w' : ''}">then ${tnames(u.chain, ', ')}${u.jstale ? ', check offsets' : lacks(u) ? ', check nozzle' : u.chain.every((n) => tool(n).left != null) ? `, ${sum(u.chain)} g${u.chain.some((n) => tool(n).away) ? ' when last read' : ''}` : ''}</small>` : ''}${u.t && m.lost[u.t.n] ? `<small class="then w">${esc(m.lost[u.t.n])}</small>` : ''}</em></button>${u.t && u.bad ? `<span id="needs-${u.tool}" hidden>${esc(toHear(needs(f, u)))}</span>` : ''}</li>`).join('')}</ul>
   <p class="dimt">${unread ? (s.listed === false ? 'Dockside can’t start this print without the printer’s file list.' : failed ? 'Dockside can’t start this print because it couldn’t identify the required tools.' : 'You can start the print once the printer reports which tools the file requires.') : none ? `The file uses a tool number this printer doesn’t have. Slice it again for a printer with ${count()} tools.` : cold ? cold.text : unsize.length ? `Dockside couldn’t read which nozzle size the file was sliced for on ${unsize.length > 1 ? 'these tools' : 'this tool'}. ${unsize.map((u) => `T${u.t.n} has a ${u.t.noz.diameter} mm nozzle`).join(', ')}. Check it in your slicer before you print.` : canMap() ? 'File on the left, printer on the right. Tap a row to change it.' : 'This printer doesn’t have [indx_tool_mapping] enabled. Tool assignments are fixed.'}</p></div></div>
   <div class="acts ${clear ? 'three' : 'two'}">${clear ? btn('Plate is clear', 'plateok', { cls: 'primary', ico: 'check', tag: plateTag(), off: atWork(), sub: atWork() ? 'The printer is still moving' : plateSub() || (s.plate?.unread ? 'Plate status unavailable' : 'Previous print removed') }) : ''}${off ? btn('Start later', 'recover', { ico: 'clock', sub: no }) + btn(go, 'recover', { ico: 'play', sub: no }) : btn('Start later', 'later', { arg: f.path, ico: 'clock', off: !!later, sub: later }) + btn(go, 'start', { arg: f.path, tag: tagOf(f.path), cls: clear ? '' : odd ? 'warn' : 'primary', ico: 'play', hold: true, off: !!no || s.running > 0 || (waitsNow() && worksOn()), sub: no || (worksOn() ? STILL : 'Hold to start') })}</div>`;
}
const grams = (t) => (t.left == null ? 'Amount unknown' : t.away ? `${t.left} g when last read` : t.weighed ? `${t.left} g at last weighing` : `${t.left} g left`);
// (of an order of tools: does one of them lack what the first one has, and what they have together)
const lacks = (u) => u.chain.some((n) => lesser(u.t.n, n)), round = (x) => +x.toFixed(1), sum = (l) => round(l.reduce((a, n) => a + (tool(n).left || 0), 0));
const tnames = (l, last = ' and ') => l.map((n) => `T${n}`).reduce((a, x, i) => (i ? `${a}${i === l.length - 1 ? last : ', '}${x}` : x), '');
// What of them is needed, for the dialog and the one of a later start
// (lack: rounded up, so that it is never 0.  Amounts that Filament DB gave before are said to be that)
export const enough = (u) => {
  const all = [u.t.n, ...u.chain], { have, ends, unknown, gone } = u.stock, who = unknown ?? (ends === null ? gone : null), lack = Math.ceil((u.need - have) * 10 - 1e-6) / 10;
  const need = u.shared ? `${tnames(u.shared)} need ${round(u.need)} g from the same spool` : `Needs ${round(u.need)} g`, together = `${tnames(all)} have ${round(have)} g together`, old = all.some((n) => tool(n).away) ? ' Filament DB isn’t answering, so these amounts can be out of date.' : '';
  return (who !== null ? `${need}. How much is left on T${who} isn’t known.` : ends === null ? `${need}, but ${together}. That’s ${lack} g too little.` : ends === u.t.n ? `${need}, and T${u.t.n} has enough by itself.` : `${need}. ${together}. The print should finish on T${ends}.`) + old;
};
// ... and in the dialog of a later start, for one that is not enough
export const lacking = (u) => { const { have, gone } = u.stock, more = u.chain.length > 1 ? 'backups' : 'backup';
  return u.shared ? `${tnames(u.shared)} need ${u.need.toFixed(1)} g from the same spool, and ${u.chain.length ? `with ${more} there are` : 'it has'} ${round(have)} g left` : gone !== null ? `T${u.t.n} has ${u.t.left} g left and needs ${u.need.toFixed(1)} g, and how much is left on T${gone} isn’t known` : u.chain.length ? `T${u.t.n} and its ${more} have ${round(have)} g left and need ${u.need.toFixed(1)} g` : `T${u.t.n} has ${u.t.left} g left and needs ${u.need.toFixed(1)} g`; };
export const fileOf = (p) => s.files?.find((f) => f.path === p);
acts.reread = (p) => { if (s.listed === false) return void loadFiles(); const f = fileOf(p); if (f) readFile(f); };
acts.resense = () => renew(['indx_filament_sensors', 'indx_toolchanger']);
acts.mapauto = (p) => { const f = fileOf(p); if (f?.meta) set({ map: matched(f) }); };
acts.mapreset = () => set({ map: null });
acts.maptool = (g) => set({ sheet: { k: 'map', g: +g, file: ui.file, rev: verOf(fileOf(ui.file)) } });
// (the row that the dialog is about has to be there still)
const rowOf = (o) => { const f = fileOf(o.file); return !o.gone && f?.meta && verOf(f) === o.rev && check(f).some((u) => u.tool === o.g && u.t) ? f : null; };
acts.mapto = (a) => { const [g, t] = a.split(',').map(Number), f = rowOf(ui.sheet); if (f) set({ map: prune(f, swap(mapOf(f), g, t), mapOf(f)) }); };
// (the place after tool n in the order of the tool that the dialog is about)
acts.mapjoin = (a) => { const [n, t] = a.split(',').map(Number), f = rowOf(ui.sheet); if (!f) return; const m = mapOf(f), first = m.to[ui.sheet.g], i = [first, ...chainOf(m.join, first)].indexOf(n); if (i < 0) return; const lost = { ...m.lost }; delete lost[first]; set({ map: { ...m, join: chainPut(m.join, first, i, t), lost } }); };
export function mapSheet(box, o) {
  const { g } = o, f = rowOf(o);
  if (!f) { o.gone = true; return box('This file has changed', '<p>The file was replaced or deleted. Your tool selections no longer apply.</p>', btn('Close', 'sheet', { cls: 'primary' })); }
  const m = mapOf(f), uses = check(f, m), u = uses.find((x) => x.tool === g), by = new Map(uses.filter((x) => x.t).map((x) => [x.t.n, x.tool])), now = u.t, sp = spare(f, m, now.n), after = [now.n, ...u.chain];
  // Who goes on when it is empty, and then, one row for each
  const turn = (n, i) => { const l = i ? spare(f, m, now.n, i) : sp, is = u.chain[i]; return i && !l.length ? '' : `<div class="srow"><span>${i ? `Then, if T${n} runs out` : `If T${n} runs out`}</span><div class="group" ${radios(`If T${n} runs out`)}>${btn('Prompt me', 'mapjoin', { arg: `${n},-1`, on: is == null })}${l.map((t) => btn(`Switch to T${t.n}`, 'mapjoin', { arg: `${n},${t.n}`, sub: grams(t), on: is === t.n })).join('')}</div></div>`; };
  return box(`Tool ${g} in the file<em>${esc(u.type)}${u.weight ? `, ${u.weight.toFixed(1)} g` : ''}${tools().some((t) => offSize(f, u, t)) ? `, ${nozzleOf(f, g)} mm nozzle` : ''}</em>`, `<div class="mapg" ${radios(`Printer tool to use for tool ${g} in the file`)}>${tools().map((t) => { const why = misfit(f, u, t), o = by.get(t.n), warn = offSize(f, u, t) ? `${t.noz.diameter} mm nozzle` : t.undocked ? 'Dock not measured' : t.empty ? '' : unsensed(t.n) ? 'No sensor reading' : sensed(t.n) === false ? 'No filament at sensor' : ''; return `<button class="${t.n === now.n ? 'on' : ''} ${why ? 'no' : ''}" ${radio(t.n === now.n)} data-act="mapto" data-arg="${g},${t.n}"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span><strong>${t.empty ? 'Empty' : esc(t.type)}</strong><small class="${warn ? 'w' : ''}">${warn ? esc(warn) : o != null && t.n !== now.n ? `Swap with file tool ${o}` : esc(t.name)}</small>${t.empty ? '' : `<small class="${u.weight && t.left != null && t.left < u.weight ? 'w' : ''}">${grams(t)}</small>`}</span></button>`; }).join('')}</div>
   ${misfit(f, u, now) ? remedy(f, u, now) : ''}${!joinsItself() ? `<p class="dimt">If T${now.n} runs out of filament, follow the printer’s prompts to change it. Automatic tool switching is unavailable.</p>` : `${after.map(turn).join('')}${m.lost[now.n] && noticed(now.n) ? `<p class="w">${esc(m.lost[now.n])}.${spare(f, m, now.n, u.chain.length).length ? ' Choose another backup tool.' : ''}</p>` : ''}${u.chain.length && u.stock && !u.bad && !u.vacant && !u.gone ? `<p class="${u.stock.ends === null ? 'w' : 'dimt'}">${enough(u)}</p>` : ''}${u.chain.map((n) => `${tool(n).stale ? `<p class="w">The offsets for T${n} aren’t measured. Measure them under Care → Calibration → Tool offsets.</p>` : ''}${lesser(now.n, n) ? `<p class="w">The nozzle in T${n} ${lesser(now.n, n)}. If the file needs that, the printer pauses instead of switching.</p>` : ''}`).join('')}${sp.length ? '' : `<p class="dimt">${noticed(now.n) ? `No other available tool can take over with ${esc(now.type || 'this filament')}.` : `T${now.n} has no working filament sensor, so the printer can’t switch to another tool when it runs out.`}</p>`}`}${misfit(f, u, now) ? '' : remedy(f, u, now)}`, btn('Done', 'sheet', { cls: 'primary' }), 'wide mapd');
}
// (in the sheet: before the tool that goes on when it is what the chosen tool lacks, after it otherwise)
// What does not fit can be put right from here: the filament of the tool by
// its steps, after which this file is here again with what was chosen for
// it; the nozzle by saying which one is on.  Not while something runs.
function remedy(f, u, now) {
  const why = misfit(f, u, now), off = occupied() || s.running > 0, noz = offSize(f, u, now), want = nozzleOf(f, u.tool);
  return `<div class="srow"><span>T${now.n} ${now.empty ? 'is empty' : sensed(now.n) === false ? `is set to ${esc(now.type)}, but its sensor sees no filament` : `has ${esc(now.type)} loaded`}</span><div class="group">${now.empty ? heatBtn(`Load ${u.type || 'filament'}`, 'mapfil', { arg: `load,${now.n}`, off, cls: why ? 'primary' : '' }) : heatBtn('Change', 'mapfil', { arg: `change,${now.n}`, off, cls: why && !/nozzle/.test(why) ? 'primary' : '' }) + heatBtn('Unload', 'mapfil', { arg: `unload,${now.n}`, off })}${noz ? btn('Update nozzle settings', 'mapnoz', { arg: now.n, off, sub: want ? `File requires a ${want} mm nozzle` : '' }) : ''}</div></div>
   ${now.undocked ? `<p class="dimt w">The printer can’t pick up T${now.n} until its dock is measured under Care → Calibration → Tool docks.</p>` : now.stale ? `<p class="dimt w">Measure the offsets for T${now.n} under Care → Calibration → Tool offsets.</p>` : ''}`;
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
export const mapScript = (m) => [AS_SLICED, ...(changedMap(m) ? [...m.to.map((t, g) => `M863 M P${t} L${g}`), 'M863 E1'] : []), ...Object.entries(m.join).map(([a, b]) => `M864 J A${a} B${b}`)].join('\n');   // (each spool of an order with the one after it)
acts.cols = () => set({ cols: { 4: 5, 5: 6, 6: 2, 2: 3, 3: 4 }[ui.cols] });
// A dialog about a file is about that version of it.  Another one may be sent while it is open, and
// is asked for anew before anything is done with it.
const about = (p) => ({ file: p, rev: ui.sheet?.file === p && ui.sheet.rev !== undefined ? ui.sheet.rev : verOf(fileOf(p)) });
export const replaced = (o) => { if (!['fmenu', 'later', 'confirm'].includes(o.k) || !o.file || o.rev == null || !s.listed) return false; if (verOf(fileOf(o.file)) !== o.rev) o.gone = true; return !!o.gone; };
const NOT = { gone: 'The file was already deleted.', other: 'The file was replaced. Review the new one first.', unknown: 'Couldn’t check whether the file has changed. Try again.', read: 'Dockside can read the file’s details now. Review them first.' };
const same = (now, rev) => (now === null ? 'unknown' : !now ? 'gone' : verOf(now) !== rev ? 'other' : '');
acts.fmenu = (p) => set({ sheet: { k: 'fmenu', ...about(p) } });
acts.fopen = (p) => { ui.sheet = null; acts.file(p); };
// (what can't be read can't be told from another file either.  It can be deleted all the same, by somebody who has been told so.
// With an answer by then it is compared with what was read before, and without that somebody looks at it first)
acts.del = (p) => { const { rev } = about(p), f = fileOf(p), blind = !!f?.failed && !f.meta, seen = knownOf(f); set({ sheet: { k: 'confirm', file: p, rev, title: `Delete ${p.replace(/\.gcode$/, '')}?`, text: `This permanently deletes the file from the printer.${[macro('PRINT_AFTER').file, waiting()?.file].includes(p) ? ' It’s scheduled to print, and that print won’t start without it.' : ''}${blind ? ' Dockside can’t read this file’s details, so it can’t tell if the file is replaced before it’s deleted.' : ''}`, yes: 'Delete', no: 'Keep file', run: async () => {
  const now = await fileNow(p), why = same(now, rev) || (!now.meta && !blind ? 'unknown' : now.meta && blind && !seen ? 'read' : ''); if (why) return addError(NOT[why], 'File wasn’t deleted');
  if (await rpc('server.files.delete_file', { path: 'gcodes/' + p })) { set({ file: null }); toast('File deleted'); }
} } }); };
// (where the list is: its own place, or that of the page when the page is what is scrolled, in a narrow window)
const narrow = () => document.documentElement.classList.contains('narrow');
acts.file = (p) => { set({ file: p || null, map: null, ...(p ? { libAt: listAt() } : {}) }); if (p && !s.profiles && namesDiffer(fileOf(p))) readProfiles(); };
// What its page says of it: the same file, tools, spools and warnings?  (also the spool as the printer
// has it: that comes before the record that the page shows is read again.  And with backups on which of them it ends)
const spoolIn = (t) => t && [t.n, t.type, t.name, t.vendor, t.color, t.sid, t.db?.spool, nameThere(t.n)];
const says = (p) => { watchMap(); const f = fileOf(p); return JSON.stringify([f && verOf(f), notNow(f), f?.meta ? check(f).map((u) => [u.tool, u.type, u.weight, spoolIn(u.t), u.bad, u.undock, u.blind, u.vacant, u.short, u.chain.length && u.stock && [u.stock.ends, u.stock.unknown, u.stock.gone], u.chain.map((n) => [spoolIn(tool(n)), lesser(u.t.n, n), !!tool(n).away]), u.jstale, u.stale, u.gone, u.unsized, !!u.t?.away]) : 0, f?.meta ? besides(f) : 0]); };
// The same in short, on the button that starts it: what somebody who holds it has seen
export const tagOf = (p) => { let h = 0; for (const c of says(p)) h = (h * 31 + c.charCodeAt(0)) | 0; return String(h); };
// STOP, a lost connection or a stop of Klipper since it was pressed: it
// does not go on, and a new start needs a new press
// (sent: it had gone out by then.  The printer can have begun it, and nobody knows until it answers again.
// Has the printer itself stopped, then no print goes on)
const stopped = (e, sent) => { if (s.era === e) return false; const lost = endedBy(e) === LOST; if (sent && s.klippy !== 'ready') return addError('The printer stopped while the print was being started, so that print has ended. Check the plate and the printhead before you start it again.', 'Print stopped'), true; if (sent) return addError(`${lost ? 'The connection was lost' : 'STOP was pressed'} while the print was being started. The print may be running. Check the printer before you start it again.`, 'Check the print'), true; addError(`${lost ? 'The connection was lost' : 'STOP was pressed or the printer stopped'} before the print started. Start it again if you still want it.`, 'Print didn’t start'); return true; };
// (one at a time: a second press while the first one is still being checked would find its print running)
let starting = false;
acts.start = async (p, o) => {
  if (starting) return toast('Dockside is still checking the print');
  starting = true; try { await begin(p, o); } finally { starting = false; }
};
async function begin(p, { tag } = {}) {
  // (jobs, at: the plate and the file are looked at from here on.  See samePlate and sameVersion)
  const e = s.era, jobs = printCount(), no = () => { const why = notNow(fileOf(p)); if (why) refuse(why); return why; };
  const seen = ui.map, was = says(p), other = () => { if (says(p) === was && ui.map === seen) return false; set({ view: 'files', file: p, sheet: null }); toast('The print settings changed. Review them before continuing.'); return true; };
  if (no() || stillMoves()) return;   // (the button stays on for a second: a hold over a change of the page says that, see settle in gestures.js)
  // (changed while the button was held, and not drawn yet)
  if (tag !== undefined && tag !== tagOf(p)) { set({ view: 'files', file: p, sheet: null }); return toast('The print settings changed. Review them before continuing.'); }
  // Somebody may have changed a tool in this moment, sent another version of the file, or named another spool
  // (it can take some seconds, and who has gone to something else meanwhile does not wait for a print)
  const page = () => JSON.stringify([ui.view, ui.file]), from = page();
  const at = await askTime(); if (stopped(e)) return; if (at === null && looksFor('file')) return addError(NOTIME, 'Print didn’t start');
  const { plate, why } = await askAll(p); if (stopped(e)) return;
  if (page() !== from) return occupied() ? toast('Print in progress') : addError(`${p.replace(/\.gcode$/i, '')} didn’t start because you left the page while Dockside was checking it.`, 'Print didn’t start');
  if (why) return addError(why, 'Print didn’t start');
  // (the record of the plate can not be read, and nobody has said it at this screen since it was connected)
  if (!plate && !vouched()) { doubtPlate(); set({ view: 'files', file: p, sheet: null }); return addError('Couldn’t check with the printer whether the plate is clear. Look at the plate and confirm it, or try again.', 'Print didn’t start'); }
  if (no() || other() || stillMoves()) return;   // (somebody can have begun something meanwhile)
  const m = mapOf(fileOf(p)), mine = own(m), joined = s.p.indx_tool_mapping?.join_count; set({ view: 'home', file: null, map: null });
  // (that plate, those spools and that version of the file: a newer printer looks once more, right before it changes a tool, and when it opens
  // the file.  With one that doesn't, what has come in between is said afterwards)
  const ver = verOf(fileOf(p)), first = samePlate(jobs) + sameSpools(fileOf(p), m), which = sameVersion(fileOf(p), at), go = `SDCARD_PRINT_FILE FILENAME=${quote(p)}${which}`;
  const afterwards = async () => {
    if (!(await renew(['print_stats', 'indx_toolchanger'])) || s.era !== e) return; const n = printCount();
    if (!samePlate(jobs) && jobs !== null && n !== null && n > jobs + 1) addError('Another print ran just before this one started, so the plate may not be clear. Check it right away, and cancel the print if something is on the plate.', 'Check the plate');
    if (!which && fileOf(p) && verOf(fileOf(p)) !== ver) addError('The file was replaced just as the print started. The printer may be printing a version that you haven’t reviewed. Check the print, or cancel it.', 'Check the print');
  };
  // (refused: its page is there again, with the file and the plate as they are now, for another look and another press)
  const review = async () => {
    if (!(first || which) || s.era !== e || !live() || occupied()) return; await fileNow(p);
    if (s.era === e && ui.view === 'home' && !ui.file && !ui.sheet && !occupied()) set({ view: 'files', file: p, map: verOf(fileOf(p)) === ver ? seen : null });
  };
  if (!canMap()) {
    if (first || which) { if (!(await gcode(atRest(`${first}${closeFirst()}${`${restPace()}\n${go}`.trim()}`)))) return stopped(e, true) || review(); return afterwards(); }
    if (restPace() && !(await gcode(atRest(restPace().trim())))) return; if (!(await rpc('printer.print.start', { filename: p }))) return void stopped(e, true); return afterwards();
  }
  // The tools and the start go out as one script: the printer runs nothing of anybody else before that
  // is done.  In two steps, what another screen sets in between would be what is printed with
  // (and the printer looks first whether it is free: a print that began in this moment keeps its tools)
  if (await gcode(atRest(`${first}${closeFirst()}${mapScript(m)}${restPace()}\n${go}`))) {
    const st = await renew(['indx_tool_mapping']);
    // (a tool that has taken over for another one since is no other screen)
    if (st && s.era === e && !asMapped(m) && !tookOn(m, joined)) addError('The tool assignments were changed on another screen while the print was starting. Check which tools it uses, or cancel it.', 'Check the print');
    return afterwards();
  }
  if (stopped(e, true)) return; if (!mine) return review();
  // When it does not start, its tools must not stay for the next one.  (What somebody else has set since does)
  const read = await renew(['indx_tool_mapping']); if (s.era !== e || !live() || occupied()) return;
  // (one message is shown at a time: this one says why it did not start, too)
  if (!read) { const why = s.errors.at(-1)?.text; return addError(`The print didn’t start${why ? ` (${why})` : ''}, and Dockside couldn’t check which tools are assigned now. Start the next print from this screen, or restart Klipper to clear them.`, 'Check the tool assignments'); }
  if (asMapped(m, true)) await gcode(atRest(AS_SLICED));
  return review();
}
// Is it set at the printer as it was sent?  (part: or some of the tools that go on for others)
export function asMapped(m, part = false, of = s.p.indx_tool_mapping) {
  const { enabled, gcode_to_tool: to, joins } = of || {}, other = changedMap(m);
  return (enabled === undefined || !!enabled === other) && (!other || !Array.isArray(to) || m.to.every((t, g) => to[g] === t)) && (!Array.isArray(joins) || ((part || joins.length === Object.keys(m.join).length) && joins.every(([a, b]) => m.join[a] === b)));
}
// ... or kept at the printer with a delayed print?  undefined: it does not say which tools it keeps, or nobody can read any more
// which ones were chosen
export function keptAs(f, d) {
  if (planLost(d)) return undefined;
  const { kept, kept_tools: to, kept_joins: joins } = s.p.indx_tool_mapping || {}; if (!kept || !Array.isArray(to)) return undefined;
  return asMapped(planMap(f, d), false, { enabled: to.some((t, i) => t !== i), gcode_to_tool: to, joins });
}
// ... or as it was sent, and since then one of its tools has gone on for another one, as often as the printer
// has counted?  (the last runout that it knows of is no sign of that: it can be of any print before)
function tookOn(m, before) {
  const { enabled, gcode_to_tool: now, joins, join_count: n } = s.p.indx_tool_mapping || {}, list = Object.entries(m.join).map(([a, b]) => [+a, +b]);
  if (!enabled || !(n > before) || !Array.isArray(joins) || joins.length !== list.length || !joins.every(([a, b]) => m.join[a] === b)) return false;
  return tookOver({ set: m.to, now, joins: list, count: n - before });
}
export const waits = (m) => (m % 60 ? `${m} min` : `${m / 60} h`);
acts.later = (p) => set({ sheet: { k: 'later', ...about(p) } });
// (at a time of day instead of after a while: the same dialog, with that moment in it)
acts.latertime = () => { const o = ui.sheet; if (o?.k === 'later') set({ sheet: { ...o, at: o.at ? null : firstTime() } }); };
acts.laterstep = (m) => { const o = ui.sheet; if (o?.k === 'later' && o.at) set({ sheet: { ...o, at: stepTime(o.at, +m) } }); };
export const PAST = 'That time has passed. Choose another time.';
export const passed = (at) => at - Date.now() < 5000;
// (after so many minutes, or 'at': at the time that the dialog shows)
acts.laterrun = async (m) => {
  const o = ui.sheet, f = o.file, why = notLater(fileOf(f)), was = says(f), e = s.era, jobs = printCount(), at = m === 'at' ? o.at : undefined; if (replaced(o)) return set({}); if (why) return refuse(why); if (at && passed(at)) return toast(PAST);
  const looked = await askTime(); if (stopped(e)) return set({ sheet: null }); if (ui.sheet !== o) return; if (looked === null && looksFor('file')) return set({ sheet: null }), addError(NOTIME, 'Print wasn’t scheduled');
  const { now, plate, why: blind } = await askAll(f); if (stopped(e)) return set({ sheet: null }); if (ui.sheet !== o) return;
  if (blind || !plate) return set({ sheet: null }), addError(blind || NOPLATE, 'Print wasn’t scheduled');
  const not = same(now, o.rev); if (not) return set({ view: 'files', file: f, sheet: null }), addError(NOT[not], 'Print wasn’t scheduled');
  const map = mapOf(now), rev = revOf(now), need = needOf(now.meta), seen = [...faultsOf(now, map), ...besides(now, map), ...oldAmounts(now, map)], plan = planned(map), has = hadNow(now, map), sizes = sizesOf(now);
  // Is it still what was looked at?  Asked here, and once more right before it goes to the printer:
  // whatever is asked in between takes its time
  const halt = () => {
    const not = same(fileOf(f), o.rev), no = !not && notLater(fileOf(f));
    if (not) return set({ view: 'files', file: f, sheet: null }), addError(NOT[not], 'Print wasn’t scheduled'), true;
    if (no) return set(macro('PRINT_AFTER').file ? { view: 'home', file: null, sheet: null } : { sheet: null }), refuse(no), true;
    // (what is on the spools has changed, and is on its way: nobody has seen that)
    if (says(f) !== was || (rolls(fileOf(f)) && fdbDue())) return set({ view: 'files', file: f, sheet: null }), toast('The print settings changed. Review them before continuing.'), true;
    return false;
  };
  if (halt()) return;
  if (at && passed(at)) return toast(PAST);
  set({ sheet: null, view: 'home', file: null }); const old = s.plate?.due, d = await later({ file: f, rev, looked, need, seen, plan, has, sizes }, { minutes: +m, at, e, halt, jobs });
  // (not scheduled: its page is there again, with what was chosen for it.  Not where something else is on its way)
  if (ui.map?.file === f && !ui.file) set(d ? { map: null } : ui.view === 'home' && fileOf(f) && !occupied() && !macro('PRINT_AFTER').file ? { view: 'files', file: f } : {});
  // (refused, maybe as its file or the plate is another one by now: its page is there with that)
  else if (!d && (looksFor('jobs') || looksFor('file')) && live() && s.era === e && !occupied() && !macro('PRINT_AFTER').file) { await fileNow(f); if (ui.view === 'home' && !ui.file && !ui.sheet && fileOf(f) && !occupied()) set({ view: 'files', file: f }); }
  if (d) { note(d, old); toast(at ? `Scheduled for ${timeText(at)}` : `Scheduled to start in ${waits(+m)}`); }
};
