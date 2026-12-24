// Is the plate clear?  The printer can not see it, so somebody has to say
// so after every print, before the next one can be started here.
//
// s.plate, kept in Moonraker's database, so that it outlives this page:
//   clear   somebody said so, and no print has begun since
//   job     the print that it was said after
//   mark    { id, jobs, hosts } when it was said: which start of Klipper
//           (the changer's extruded_id) and how many prints of files
//           (print_stats.job_count) and of hosts (host_prints) there had
//           been.  Another number, or another start, is another print
//           since, also one that ended while no screen looked.
//   due     { file, at, rev, need, id }: the delayed print that a screen has
//           set up, which version of the file was looked at for it, what
//           that one asked of the printer (needOf: its tools), and the
//           printer's number of it (undefined: it does not count them)
//   wait    { file, at, rev, need, id }: a delayed print that was taken back
//           from the printer, because the last one may still lie there
// Every screen of the printer uses this record, and none is told when another one changes it.  So it
// is read anew before something is done with it that can not be taken back: before a delayed print is
// canceled, set again or given up.
import { s, gcode, refusal, statusNow, addError, live, setPlate, savePlate, syncPlate, sentAgain, needOf, readFile, jobSince, lookOnly, quote } from '../store.js';
import { set, acts, icon, btn, esc, deg, fname, clock, printing, occupied, macro, toast } from '../ui.js';
import { notAgain, unlike, revOf, passed, PAST } from './files.js';

const st = () => s.p.print_stats || {};
export const over = () => ['complete', 'cancelled', 'error'].includes(st().state);
const job = () => `${st().filename} ${Math.round(st().total_duration || 0)}`;
const mark = () => { const tc = s.p.indx_toolchanger || {}; return { id: tc.extruded_id ?? null, jobs: st().job_count ?? null, hosts: tc.host_prints ?? null }; };
// A print since it was said?  Not known (another start of Klipper) is yes
const since = () => { const m = s.plate?.mark, now = mark(); return !!m && ['id', 'jobs', 'hosts'].some((k) => (m[k] ?? null) !== now[k]); };
export const plateClear = () => !!s.plate && !occupied() && s.plate.clear !== false && (!over() || s.plate.job === job()) && !since();
export const waiting = () => s.plate?.wait || null;
const due = (w) => w.at && w.at - Date.now() > 60000;

// Which tool does the work of which is for one print.  A delayed one is as
// sliced, so what is set is put back when it is sent.  A printer that notes
// the mapping with the delayed print (INDX_TOOL_MAPPING KEEP=1, the port
// since 2026-12-18) puts that back at the start by itself.  For one from
// before, the screen does it right before its time (another screen may have
// set something since) and when somebody says here that the plate is clear;
// with this screen off nobody does: see NEEDS.md.
export const AS_SLICED = 'M863 R\nM864 R';
export const mapped = () => { const m = s.p.indx_tool_mapping; return !!(m?.enabled || m?.joins?.length); };
export const canMap = () => !!s.have?.has('indx_tool_mapping');
export const keeps = () => canMap() && (s.p.indx_tool_mapping?.kept !== undefined || !!s.cmds?.has('INDX_TOOL_MAPPING'));
// Does the printer go on with a joined tool by itself when one is empty?
// The mapping alone does not say so: if the filament sensors have a
// runout_gcode, that runs instead, and M600 asks somebody.  Not known is no.
export const joinsItself = () => { const g = s.runout?.replace(/[#;].*/g, '').trim(); return canMap() && g != null && (!g || /\bINDX_SPOOL_JOIN\b/i.test(g)); };
let putBack = 0;
function beforeDue(file) {
  const d = itsDue(file, macro('PRINT_AFTER').id);
  if (!mapped() || s.p.indx_tool_mapping?.kept || occupied() || lookOnly() || !d || d.at - Date.now() > 45000 || Date.now() - putBack < 5000) return;
  putBack = Date.now(); gcode(AS_SLICED);
}

// Before every drawing.  A print has begun, or ended while this screen was
// off: what was said before is not true any more.
let asked = '', learning = '';
// A delayed print that was set at another screen: what that one has noted of it is read here.  The note
// can come late, or the reading fail, so it is read again, less and less often, until it is there: without
// it nobody here would see that the file was replaced
function learn(file, id, key, wait = 1500) {
  const e = s.era, done = () => s.era !== e || !isSet(file, id) || itsDue(file, id); learning = key;
  setTimeout(async () => {
    if (learning !== key) return;
    if (!done()) await syncPlate();
    if (learning !== key) return;
    if (done()) learning = ''; else learn(file, id, key, Math.min(2 * wait, 60000));
  }, wait);
}
export function watchPlate() {
  if (!s.plate || !st().state) return;
  if (s.plate.clear !== false && (occupied() || (over() && s.plate.job !== job()) || since())) setPlate({ clear: false, job: null, mark: null });
  // (kept from before there was a mark: it counts from now)
  else if (s.plate.clear !== false && !s.plate.mark && !s.plate.unread && Object.values(mark()).some((v) => v != null)) setPlate({ mark: mark() });
  // Its time may come before somebody has looked: so it waits here.  (The
  // printer asks by itself then, for when no screen is on; CANCEL=1 ends
  // that question too.)  Not while the printer has not said what was kept
  // here: nothing is known of the plate then, and the printer's own check
  // stays as it is.
  const { file, id } = macro('PRINT_AFTER'), key = file ? `${file} ${id ?? ''}` : '';
  if (file) beforeDue(file);
  if (!file || plateClear()) asked = '';
  if (!file) return;
  if (!itsDue(file, id) && learning !== key && !s.plate.unread) learn(file, id, key);
  if (s.plate.unread || occupied() || lookOnly()) return;
  if (!plateClear()) { if (asked !== key) { asked = key; takeBack(file, id); } }
  else if (outdated(s.plate.due, file, id) && dropping !== key) { dropping = key; dropLate(file, id, key); }
  else if (s.listed && itsDue(file, id) && looked !== `${s.era} ${key}`) look(file, id, looked = `${s.era} ${key}`);
}
// While this screen was away nobody told it that the file was sent again, and the new one can have the
// time and the size of the old one.  So on every connection it is read anew, until there is an answer:
// other tools than were noted, or than this screen had read before, are another file (outdated)
let looked = '';
async function look(file, id, key, wait = 3000) {
  const f = s.files?.find((x) => x.path === file), on = () => looked === key && isSet(file, id);
  if (f && (f.meta || f.failed) && await readFile(f, f.meta ? 'look' : false)) return set({});
  setTimeout(() => on() && look(file, id, key, Math.min(2 * wait, 60000)), wait);
}
export const cancelOf = (id) => `PRINT_AFTER CANCEL=1${id == null ? '' : ` ID=${id}`}`;   // (that one: the printer refuses when another one waits by now)
const itsDue = (file, id) => { const d = s.plate?.due; return d?.file === file && (d.id == null || id == null || d.id === id) ? d : null; }, isSet = (file, id) => { const m = macro('PRINT_AFTER'); return m.file === file && m.id === id; };
// What is noted of a delayed print goes with it, and nothing that is noted of another one: the answer of
// the printer can come late, and another screen can have set the next one by then.  d: what was noted of
// it (a printer that does not count them, or a note without the number: that same file, version and time)
const forget = (file, id, d) => { const it = (x) => !x || (x.id == null || id == null ? sameWait(x, d) : x.file === file && x.id === id); return it(s.plate?.due) ? setPlate({ due: null }, it) : Promise.resolve(true); };
// d is noted, unless another screen has noted a newer one since (or this same one).  old: the note that was
// there when it was set, whatever its number is: the printer counts from the beginning when it starts anew
export const note = (d, old) => setPlate({ due: d }, (x) => !x || (sameWait(x, old) && x.id === old.id) || (d.id != null && (x.id == null || x.id < d.id)));
const unwaited = (w) => setPlate({ wait: null }, (x) => !x || sameWait(x, w));
export async function cancelLater(id) {
  const { file } = macro('PRINT_AFTER'), d = itsDue(file, id);
  if (await gcode(cancelOf(id))) forget(file, id, d);
}
// What the printer has set now: { file, id, delay }, or null when it does not say
const armed = () => statusNow({ 'gcode_macro PRINT_AFTER': ['file', 'id', 'delay'] }).then((r) => { const m = r?.['gcode_macro PRINT_AFTER']; return typeof m?.file === 'string' ? m : null; }, () => null);
// (another screen can have said since that the plate is clear, and have set it for that reason.  While
// the record can not be read the printer's own question before the start stays as it is)
async function takeBack(file, id) {
  const e = s.era, read = await syncPlate();
  if (s.era !== e || !isSet(file, id)) return;
  if (!read) return void setTimeout(() => { asked = ''; set({}); }, 3000);
  if (occupied() || plateClear()) return set({});
  const d = itsDue(file, id); if (!(await gcode(cancelOf(id)))) return;
  // (another screen can have taken it back at the same moment, and somebody can have given it up there)
  if (await syncPlate() && (waiting()?.file === file || (d && !itsDue(file, id)))) return;
  setPlate({ wait: { file, at: d?.at ?? null, rev: d?.rev ?? null, ...(d?.need ? { need: d.need } : {}), ...(id == null ? {} : { id }) } }); forget(file, id, d);
}
// The file that it is set for was replaced since somebody looked at it.  Nobody has seen what is in the
// new one, so it is canceled, and set again only after another look.  dropping: which one it is about,
// so that it is said once
let dropping = '';
const outdated = (d, file, id) => { if (!d || d !== itsDue(file, id)) return false; const f = s.listed && s.files?.find((x) => x.path === file); return d.rev === 'replaced' || (!!f && typeof d.rev === 'string' && revOf(f) !== d.rev) || (!!f?.meta && !!d.need && needOf(f.meta) !== d.need); };
async function dropLate(file, id, key, tries = 0) {
  const e = s.era, again = (t) => setTimeout(() => dropping === key && s.era === e && dropLate(file, id, key, tries + 1), t), name = file.replace(/\.gcode$/i, '');
  // (another screen can have looked at the new file and set it again)
  const read = await syncPlate(); if (s.era !== e) { dropping = ''; return; }
  if (!isSet(file, id) || occupied() || (read && !outdated(s.plate.due, file, id))) { dropping = ''; return set({}); }
  const d = itsDue(file, id), no = await refusal(cancelOf(id)), now = await armed(); if (s.era !== e) { dropping = ''; return; }
  if (now && (now.file !== file || now.id !== id)) {
    dropping = ''; forget(file, id, d);
    return addError(`${name} was replaced after it was scheduled, so the scheduled print was canceled. Review the new file, then schedule it again.`, 'Scheduled print canceled');
  }
  // (tried again soon, and then now and then: the printer reports each refusal by itself)
  if (!tries) addError(`${name} was replaced after it was scheduled, and the printer didn’t confirm that the scheduled print was canceled. It may still start by itself. Cancel it on the Home page, or restart Klipper.${no ? ` ${no}` : ''}`, 'Check the scheduled print');
  again(tries ? 60000 : 5000);
}
let setting = false;
const sameWait = (a, b) => !!a && !!b && ['file', 'at', 'rev'].every((k) => (a[k] ?? null) === (b[k] ?? null));
acts.plateok = async () => {
  const e = s.era, seen = waiting();
  if (setting) return;
  // (it is said of the plate as it is now: with the prints that there were until this moment, however
  // late it is kept)
  const said = { clear: true, job: over() ? job() : null, mark: mark() };
  // (a delayed print that another screen has taken back is not known here: it is shown then)
  if (!seen) { setPlate(said); return void syncPlate(); }
  setting = true; try { await setAgain(e, seen, said); } finally { setting = false; }
};
const elsewhere = (w) => toast(w ? 'The scheduled print was changed on another screen. Check it, then confirm the plate again.' : 'Another screen already canceled or started the scheduled print');
async function setAgain(e, seen, said) {
  // (a print since then, also one that is over by now: the plate is not clear any more, and it stays waiting)
  const turned = jobSince(), printed = () => { const now = mark(); return turned() || Object.keys(now).some((k) => now[k] !== said.mark[k]); };
  const full = () => { setPlate({ clear: false, job: null, mark: null }); addError('Another print ran after you confirmed the plate. Check the plate, then confirm it again.', 'Print wasn’t scheduled'); };
  // What waits by now: another screen can have canceled it, or set it again
  const read = await syncPlate(); if (s.era !== e) return;   // STOP or a stop of the printer meanwhile: it stays waiting
  if (printed()) return full();
  if (!read) return addError('Couldn’t check the scheduled print with the printer. Try again.', 'Print wasn’t scheduled');
  const w = waiting(); if (w && !sameWait(w, seen)) return elsewhere(w);
  const kept = setPlate(said); if (!w) return elsewhere(null);
  // Its time is over: somebody starts it, or not.  And so it is when the
  // file is not any more what was looked at when it was set.
  const open = (sheet = null) => { unwaited(waiting() || w); set({ view: 'files', file: w.file, sheet }); };
  if (!due(w)) return open();
  // (the same one, also when this screen has just found out that its file was replaced)
  const still = () => sameWait(waiting(), w) || sameWait(waiting(), { ...w, rev: 'replaced' });
  const sent = sentAgain(w.file), why = await notAgain(w);
  if (s.era !== e) return;
  if (printed()) return full();
  if (!still()) return;   // somebody took it back meanwhile
  if (why) return open({ k: 'notset', file: w.file, why });
  if (!due(w)) return open();
  // (the other screens have to find the clear plate when they see that it is set, or they take it back)
  await Promise.race([kept, new Promise((f) => setTimeout(f, 5000))]);
  if (!(await syncPlate()) || s.era !== e || !still()) return s.era === e && !waiting() ? elsewhere(null) : undefined;
  if (!due(w)) return open();
  // (it stays waiting here until the printer has it: a refusal can be tried again)
  const halt = () => { if (printed()) return full(), true; const no = unlike(w, undefined, sent); return !!no && (open({ k: 'notset', file: w.file, why: no }), true); };
  if (halt()) return;
  const old = s.plate.due, d = await later(w, { at: w.at, e, sent, halt });
  if (!d) return void syncPlate();
  // (taken back while the printer was setting it, or the file was sent again: it has to go from there
  // too.  Not when another screen has set the same one at the same moment: one of the two is left)
  await syncPlate(); const other = s.plate.due, both = !waiting() && d.id != null && other?.file === d.file && other.at === d.at && other.id != null && other.id !== w.id;
  if (!sameWait(waiting(), w) && !both) { if (await gcode(cancelOf(d.id)) && !waiting()) toast('The scheduled print was canceled'); return; }
  note(d, old); unwaited(w); toast(`Scheduled for ${timeText(w.at)}`);
}
// (also at the printer, if it has that same print set for that same time: one that could not be canceled
// before, or that is being set at this moment, here or at another screen.  Not a different one)
acts.unwait = async () => {
  const w = waiting(), e = s.era; if (!w) return;
  const read = await syncPlate(), now = waiting(); if (s.era !== e) return;
  if (read && now && !sameWait(now, w)) return elsewhere(now);
  if (now) unwaited(now);
  const { file, id } = macro('PRINT_AFTER'), d = s.plate?.due;
  if (file === w.file && (now || !read || (itsDue(file, id) === d && d?.at === w.at))) gcode(cancelOf(id)); else if (!now) elsewhere(null);
};
// A time of day for it, as a moment: the printer has no clock and takes a wait, of 24 hours at most.
// So each time there is comes once, today or tomorrow, and what is stepped is the moment itself: when
// the clocks change in between, the time shown is still the one at which it starts.
const DAY = 864e5, SOON = 60000, MIN = 60000;
export const firstTime = (now = Date.now()) => Math.ceil((now + 36e5) / (5 * MIN)) * 5 * MIN;
export function stepTime(at, minutes, now = Date.now()) {
  at += minutes * MIN;
  if (at < now + SOON) { at += DAY; while (at > now + DAY) at -= MIN; } else if (at > now + DAY) { at -= DAY; while (at < now + SOON) at += MIN; }
  return at;
}
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
// (a day has 23 hours when the clocks go forward: then less than 24 hours can end on the day after tomorrow)
const daysTo = (at) => Math.max(0, Math.round((midnight(new Date(at)) - midnight(new Date())) / DAY)), weekday = (at) => new Date(at).toLocaleDateString('en-US', { weekday: 'long' });
export const dayText = (at) => ['Today, ', 'Tomorrow, '][daysTo(at)]?.concat(weekday(at)) ?? weekday(at);
export const timeText = (at) => `${clock(new Date(at))}${['', ' tomorrow'][daysTo(at)] ?? ` on ${weekday(at)}`}`;
// After so many minutes, or at that moment (at).  halt: is it still what was looked at?  Asked last of
// all, right before it goes out; it says itself why not.
// { file, at, rev, need, id }: what the printer has set now, to be noted (due).  Or false
export async function later({ file, rev, need }, { minutes, at, e = s.era, sent = sentAgain(file), halt } = {}) {
  // The printer has one delayed print, and another one takes its place without a question.  So one that
  // another screen has set since is looked for: in the answer of the printer, and in what it has told
  // since, which can be newer than that answer.  (idWas: it counts them, one by one)
  let idWas = null; const others = async () => { const m = await armed(), now = macro('PRINT_AFTER'), ids = [m?.id, now.id].filter((x) => x != null); idWas = ids.length ? Math.max(...ids) : null; return !!(m?.file || now.file); };
  const taken = () => { toast('A print was scheduled on another screen meanwhile. No command was sent.'); return false; };
  if (await others()) return s.era === e && taken(); if (s.era !== e) return false;   // STOP or a stop of the printer since it was asked
  // (what is noted of one before goes first: it is about another version of the file, maybe)
  const old = s.plate?.due;
  if (old) { await Promise.race([forget(old.file, old.id, old), new Promise((f) => setTimeout(f, 5000))]); if (s.era !== e) return false; if (await others()) return s.era === e && taken(); if (s.era !== e) return false; }
  const mine = idWas == null ? null : idWas + 1;
  if (halt?.()) return false;
  // (each question before this one takes its time: how long it is until then counts from here)
  if (at && passed(at)) { toast(PAST); return false; }
  const until = at || Date.now() + minutes * 60000;
  // (the mapping second: if a print runs the printer refuses the first
  // line, and that print keeps its tools.  A printer that notes the mapping
  // has noted in that first line what was there, maybe from somebody else:
  // so it notes again, what was looked at here.)
  const secs = Math.max(1, Math.round((until - Date.now()) / 1000));
  const no = await refusal([`PRINT_AFTER FILE=${quote(file)} MINUTES=${Math.floor(secs / 60)}${secs % 60 ? ` SECONDS=${secs % 60}` : ''}`, ...(canMap() ? [AS_SLICED] : []), ...(keeps() ? ['INDX_TOOL_MAPPING KEEP=1'] : [])].join('\n'));
  // (sent again while the printer was setting it: what it has set is not what was looked at)
  if (no === null) {
    const m = await armed(), again = sentAgain(file) !== sent, own = !m || (m.file === file && (mine == null || m.id === mine));
    // (this answer can come late, and by now there is one that another screen has set, before this one or
    // since.  It is noted here only when all that is noted is true of that one too: the same version of the
    // file for the same time, as when two screens have set the same one again)
    if (!own && !(m.file === file && !again && Math.abs(Date.now() + m.delay * 1000 - until) < 30000)) { toast(m.file ? 'The scheduled print was changed on another screen. Check it on the Home page.' : occupied() ? 'The scheduled print already started' : 'The scheduled print was canceled'); return false; }
    const id = own ? mine : m.id;
    return { file, at: until, rev: again ? 'replaced' : rev, ...(need ? { need } : {}), ...(id == null ? {} : { id }) };
  }
  if (!live()) return false;
  // The first line sets the print, so a later one that is refused leaves it set, with the tools of
  // somebody else.  What the printer has now says which line it was.
  // (the printer counts them: one that another screen has set since is not this one)
  let id; const what = async () => { const m = await armed(); id = m?.id; return m?.file ?? null; };
  let has = await what();
  if (has === file && (mine == null || id === mine)) { await refusal(cancelOf(id)); has = await what(); if (has === '') { addError(`The printer refused to set the tools for it, so the scheduled print was canceled. ${no}`, 'Print wasn’t scheduled'); return false; } }
  if (has === null || has === file) addError(`${file.replace(/\.gcode$/i, '')} may still start by itself, and with the wrong tools. Cancel it on the Home page, or restart Klipper. ${no}`, 'Check the scheduled print');
  else addError(`The printer refused it. ${no}`, 'Print wasn’t scheduled');
  return false;
}
// The delayed print that the printer has, and when, if this screen set it
// (two lines: a long name is cut, and not the time)
export const lateText = () => { const { file: f, id } = macro('PRINT_AFTER'), d = itsDue(f, id); return !f ? '' : `<span class="late"><span>${fname(f)}</span> <span${outdated(d, f, id) ? ' class="w">was replaced and may still start' : `>${macro('PRINT_AFTER').asking ? 'needs a clear plate' : `is scheduled${d ? ` for ${timeText(d.at)}` : ''}`}`}</span></span>`; };
export const waitText = () => { const w = waiting(); return !w ? '' : due(w) ? `${fname(w.file)} is due at ${timeText(w.at)} and needs a clear plate` : `${fname(w.file)} needs a clear plate`; };

// On the page of a print that is over
export function plateRow() {
  const bed = s.p.heater_bed?.temperature, ok = plateClear();
  return `<div class="plate ${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'plate', 52)}<span><strong>${ok ? 'The plate is clear' : 'Remove the print from the plate'}</strong><em>${waitText() || (ok && lateText()) || `Bed temperature is ${deg(bed)}.${ok ? ' Ready for the next print.' : bed > 40 ? ' Most prints release more easily once the plate cools.' : ''}`}</em></span>${ok ? '' : btn('Plate is clear', 'plateok', { cls: 'primary', ico: 'check', off: s.running > 0 })}</div>`;
}
