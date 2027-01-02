// Is the plate clear?  The printer can not see it, so somebody has to say
// so after every print, before the next one can be started here.
//
// s.plate, kept in Moonraker's database, so that it outlives this page:
//   clear   somebody said so, and no print has begun since.  Not there: nobody has said anything of the plate yet, as
//           on a printer that Dockside is new to.  That is not known, and so not clear
//   job     the print that it was said after
//   mark    { id, jobs, hosts } when it was said: which start of Klipper
//           (the changer's extruded_id) and how many prints of files
//           (print_stats.job_count) and of hosts (host_prints) there had
//           been.  Another number, or another start, is another print
//           since, also one that ended while no screen looked.
//   due     { file, at, by, rev, looked, need, seen, id }: the delayed print that a screen has
//           set up, for when (by the clock of that screen, and by: how far that one is ahead
//           of the printer's, see clockBy), which version of the file was looked at for it and
//           when (looked: by the clock of the printer, which refuses one that was written since,
//           see sameVersion), what that one asked of the printer (needOf: its tools), what did not
//           fit it and somebody has seen (faultsOf), and the printer's
//           number of it (undefined: it does not count them).  delay: the
//           wait that is sent, as long as the printer has not said the
//           number: then the two tell which one it is, or looked does (fits).  It is noted before
//           the printer is asked for it (later), as the page that asks can be gone before the answer
//   dock    the dock that the head was put into by hand (calibrate.js), until it is out of it
//   screws  true: they were tightened to calibrate a dock from Care or a console, and nobody has said yet that they are
//           loose again (tightNoted in store.js).  [1, 4]: the same, and the screen that measures them has these docks left
//   wait    { file, at, by, rev, looked, need, seen, id }: a delayed print that was taken back
//           from the printer, because the last one may still lie there
//   dropped { file, id, at, mark, what, then } or { file, id, at, by, mark, restart }: the last delayed print that a
//           screen has canceled by itself, or that a restart has, with what that screen said of it: the others
//           say the same (cameOf).  Who cancels one by hand notes nothing here.  Or { file, id, mark, said }: one that
//           the printer didn't start when its time came, with its own words
// Every screen of the printer uses this record, and none is told when another one changes it.  So it
// is read anew before something is done with it that can not be taken back: before a delayed print is
// canceled, set again or given up.
import { s, plugWhile, gcode, refusal, quietly, caughtUp, statusNow, addError, live, setPlate, savePlate, syncPlate, sentAgain, needOf, readFile, fileNow, jobSince, afterCut, lookOnly, quote, session, putIn, keepsDock, covers, looksFor, itsTime, upTime, printerTime, samePlate, sameVersion, onLine, NOT_STARTED, whyNotStarted, keepShown, keptShown, oddNote, connected, toldIn } from '../store.js';
import { ui, set, acts, icon, btn, esc, deg, plainName, timeText, daysTo, weekday, printing, occupied, macro, toast, atWork, worksOn, atRest, seen, lostHome, heldUp, askHand, handFirst, fault } from '../ui.js';
import { givenUp, ranOn } from '../rules.js';
import { CHANGED, notAgain, unlike, unsure, unfitNow, toDo, weighing, UPDATING, revOf, sameFile, passed, PAST, sameSpools, planMap, mapScript, asMapped, keptAs, fileOf } from './files.js';
import { setup } from './setup.js';

const st = () => s.p.print_stats || {};
export const over = () => ['complete', 'cancelled', 'error'].includes(st().state);
const job = () => `${st().filename} ${Math.round(st().total_duration || 0)}`;
export const mark = () => { const tc = s.p.indx_toolchanger || {}; return { id: tc.extruded_id ?? null, jobs: st().job_count ?? null, hosts: tc.host_prints ?? null }; };
// A print since it was said?  Not known (another start of Klipper) is yes
const moved = (m, now = mark()) => ['id', 'jobs', 'hosts'].some((k) => (m[k] ?? null) !== now[k]), since = () => !!s.plate?.mark && moved(s.plate.mark);
// (unread: what the record says now is not known, only what it said before this connection)
export const plateClear = () => !!s.plate && !s.plate.unread && !occupied() && s.plate.clear === true && (!over() || s.plate.job === job()) && !since();
// ... or was it said to be full, or has a print run since?  Of a plate that nobody has said anything of yet that isn't known
// either: no print is taken back from the printer for that, which looks itself whether another one ran since it was set
const isFull = () => s.plate.clear != null && !plateClear();
// Has somebody said so at this screen, since it was connected?  Then that holds also while the record can not be read
let vouch = '';
export const vouched = () => vouch === session() && plateClear();
export const waiting = () => s.plate?.wait || null;
// To home Z the bed rises to the nozzle, and then the head goes over the middle of the plate.  With a print that
// is still there that is a collision, so nobody homes Z from here before somebody has said that the plate is
// clear: since the last print, or since the printer was started.  go: what waits for that answer
export const plateFirst = (go) => { if (plateClear()) return false; set({ sheet: { k: 'plate', go } }); return true; };
// What goes with "Plate is clear", wherever that button is: the print that waits for it is set again by it
export const plateTag = () => seen(waiting()?.file ?? null, waiting()?.at ?? null);
const brief = (x) => (x.length > 16 ? `${x.slice(0, 15)}…` : x);
export const plateSub = () => { const w = waiting(); return !w ? '' : due(w) ? `Schedules ${brief(plainName(w.file, 12))} again` : ''; };
const due = (w) => timed(w, left(w)) && left(w) > 60000;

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
// (does it say so itself?  Only then can one be set with other tools than it was sliced for)
export const keepsPlan = () => canMap() && typeof s.p.indx_tool_mapping?.kept === 'boolean';
export const keeps = () => canMap() && (s.p.indx_tool_mapping?.kept !== undefined || !!s.cmds?.has('INDX_TOOL_MAPPING'));
// Does the printer go on with a joined tool by itself when one is empty?
// The mapping alone does not say so: if the filament sensors have a
// runout_gcode, that runs instead, and M600 asks somebody.  Not known is no.
export const joinsItself = () => { const g = s.runout?.replace(/[#;].*/g, '').trim(); return canMap() && g != null && (!g || /\bINDX_SPOOL_JOIN\b/i.test(g)); };
// (the printer looks first whether it is free: these are the tools of whatever prints by then.  One that can
// not look, or not for the print of a computer, gets nothing sent unasked, and the print is taken off it instead: see late)
let putBack = -Infinity;
export const canTidy = () => covers('host');
// (a printer that notes for which print the tools were set puts them back itself when that one is over)
export const tidiesUp = () => s.p.indx_tool_mapping?.job !== undefined;
// The printer starts nothing after a print that ended with an error, before that one is closed (virtual_sdcard:
// not in state 'error').  Whoever says that the plate is clear and starts another one is done with it.  (Only
// behind a line that is refused in the print of a file: it would end that print, and no other)
export const closeFirst = () => (st().state === 'error' && s.cmds?.has('_SCREEN_CHECK') ? 'SDCARD_RESET_FILE\n' : '');
// The speed and the flow that somebody has set in a print (Adjust) are for that one, and Klipper keeps them
export const restPace = () => { const g = s.p.gcode_move || {}, off = (v) => typeof v === 'number' && Math.abs(v - 1) > .001; return (off(g.speed_factor) ? '\nM220 S100' : '') + (off(g.extrude_factor) ? '\nM221 S100' : ''); };
export const tidyUp = () => quietly(atRest(AS_SLICED));
// A delayed print is set for a moment (at) by the clock of one screen.  Another screen can have quite another one, and any
// of them can be put right while it waits.  So it is noted with it how far that clock was ahead of the printer's, in ms:
// of the one that nobody sets (up, see upTime), and of its time of day (time), which counts when that computer was started
// anew since.  id: the start of Klipper that it was noted in.  on: how long that computer had been on by then, in s, see ranOn
// in rules.js.  ms: how long it was until then
const clockBy = (at, ms) => { const up = upTime(), time = printerTime(), ahead = (t) => Math.round(at - ms - t * 1000); return up == null ? null : { id: mark().id, on: Math.round(up), up: ahead(up), ...(time == null ? {} : { time: ahead(time) }) }; };
// How long until then, by the printer's clock.  null: nothing was noted of that, as by an older version of this page.
// (after another start of Klipper the clock that nobody sets counts as well, unless that computer was started anew: then its time of
// day does.  The printer waits 24 h at most: what is further off is no time that somebody has noted)
let heard = { conn: -1, ids: [] };   // (the starts of Klipper on this connection)
const hears = () => { const id = mark().id, conn = connected(); if (heard.conn !== conn) heard = { conn, ids: [] }; if (live() && id != null && !heard.ids.includes(id)) heard.ids.push(id); };
const can = (ms) => (ms <= DAY + MIN ? ms : null), byIts = (d) => can(itsWait(d)), itsWait = ({ at, by }) => {
  const up = upTime(), time = printerTime(); if (!by || up == null) return null;
  if (ranOn({ by, up, time, id: mark().id, heard: heard.conn === connected() ? heard.ids : [] })) return at - by.up - up * 1000;
  return by.time != null && time != null ? at - by.time - time * 1000 : null;
};
const left = (x) => byIts(x) ?? x.at - Date.now();
// ... and for the one that the printer has now: was it set while this screen was connected, then without such a note it counts
// with the wait that the printer names
// (toldAt: when the printer told of it here, and a second later it is drawn once more, see early.  Long ago: it was there before this
// page, or before this connection)
let newKey = null, newEra = 0, startsAt = null, toldAt = -Infinity;
function clocked(key, delay) {
  if (key !== newKey) { const here = newKey !== null && newEra === s.era && !!key; startsAt = here && delay > 0 && upTime() != null ? upTime() + delay : null; toldAt = here ? performance.now() : -Infinity; if (here) setTimeout(() => set({}), 1020); }
  newKey = key; newEra = s.era;
}
const toStart = () => (startsAt == null ? null : (startsAt - upTime()) * 1000), until = (d) => byIts(d) ?? toStart() ?? d.at - Date.now();
// Is there a time at all (ms: until then)?  And how long until the last look before it may be due: when the clock that it was noted
// with says nothing, as in a note that was damaged (by: null, see noteIn in store.js), that of this screen is no reason to wait, or that look
// could come after the start.  It is now, then
const timed = (d, ms) => d?.at != null && can(ms ?? until(d)) !== null, lookIn = (d) => byIts(d) ?? toStart() ?? (d.by === undefined && timed(d) ? until(d) : 0);
// That moment by the clock of this screen, to be shown beside it.  It is the one that was chosen where both clocks agree, and
// else it stays as it was shown, or it would go a minute back and forth: what the printer says takes a moment, and not always the same
let shownAt = { of: null, at: 0 };
const startOf = (x, ms = left(x)) => {
  const at = Date.now() + ms; if (!x.at) return x.at;
  if (shownAt.of !== x.at || Math.abs(at - shownAt.at) > 45000) shownAt = { of: x.at, at: Math.abs(at - x.at) < 30000 ? x.at : Math.round(at / 5000) * 5000 };
  return shownAt.at;
};
// Two screens can say of the same plate that it is clear, at the same moment, and one of them has set the print again
// that waits here too.  Is what the printer has now that same print, for that same time?  (Its number is a new one:
// one that is only just taken back has the number that it had.  What the printer doesn't say the note of it does)
const isBack = (w) => { const m = macro('PRINT_AFTER'), d = itsDue(m.file, m.id), ms = !m.file ? null : newKey === `${m.file} ${m.id ?? ''}` ? toStart() : m.delay > 0 ? m.delay * 1000 : null;
  return !!w?.at && m.file === w.file && m.id != null && m.id !== w.id && (d ? d.at === w.at : ms != null && Math.abs(ms - left(w)) < 30000); };
const nearly = (d) => !!d && lookIn(d) < 45000, othersSet = () => mapped() && !s.p.indx_tool_mapping?.kept;
function beforeDue(file) {
  const d = itsDue(file, macro('PRINT_AFTER').id);
  if (!othersSet() || !canTidy() || occupied() || lookOnly() || !nearly(d) || performance.now() - putBack < 5000) return;
  putBack = performance.now(); tidyUp();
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
  // (one that is not read yet can have been said since, at another screen: only a print that runs counts then)
  if (s.plate.clear !== false && (occupied() || (!s.plate.unread && ((over() && s.plate.job !== job()) || since())))) setPlate({ clear: false, job: null, mark: null });
  // (kept from before there was a mark: it counts from now)
  else if (s.plate.clear === true && !s.plate.mark && !s.plate.unread && Object.values(mark()).some((v) => v != null)) setPlate({ mark: mark() });
  // Its time may come before somebody has looked: so it waits here.  (The
  // printer asks by itself then, for when no screen is on; CANCEL=1 ends
  // that question too.)  Not while the printer has not said what was kept
  // here: nothing is known of the plate then, and the printer's own check
  // stays as it is.
  // (who only looks can't say that the plate is clear, and nobody tells it that somebody has)
  if (lookOnly() && !s.plate.unread && isFull() && !occupied()) readAgain();
  let why; const { file, id } = macro('PRINT_AFTER'), key = file ? `${file} ${id ?? ''}` : '';
  hears(); clocked(key, macro('PRINT_AFTER').delay); if (kept === undefined) { shown ||= keptShown(); kept = null; }
  if (!s.plate.unread) { named(); if (file) confirmed(file, id); else restarted(id); strayed(file, id); }
  begun(file, id);
  if (cutOff) cutBack(file, id);
  // (set again at another screen: it waits for no plate any more, as soon as the note of it says so too.  Not one whose
  // tools are in doubt, as its setting was cut off: that one is canceled, and waits on)
  // (nor before its number is noted: the screen that sets it goes by that, see setAgain)
  const back = file && !s.plate.unread && !setting && !naming ? itsDue(file, id) : null; if (back && !back.plan?.lost && isBack(waiting())) unwaited(waiting());
  if (key) { const start = mark().id, at = itsDue(file, id)?.at; if (shown?.key !== key || shown.start !== start) shown = { key, file, id, start }; if (at) shown.at = at; shown.cut = null; shown.era = s.era; following = ''; }
  // (a print runs: it is that one.  For who was away then it can also be another one, and that one wasn't started)
  else if (occupied() && !away()) shown = null; else if ((shown || waiting()) && !following) follow(shown?.key || 'wait');   // (one that waits: it goes on after that print)
  keep();
  if (file) beforeDue(file);
  if (!file || !isFull()) asked = '';
  if (!file) return;
  if (!itsDue(file, id) && learning !== key && !s.plate.unread) learn(file, id, key);
  if (occupied() || lookOnly()) return;
  // (this one the printer says, and not the record of the plate.  Somebody may have a hand in there at any moment)
  if (nozzleOff()) { if (dropping !== key) { dropping = key; dropLate(file, id, key); } return; }
  askSoon(file, id, key); if (s.plate.unread) return;
  // (whoever has set it: it would home with the head in there)
  const hand = dockLeft() ? DOCK : itsDue(file, id) ? '' : setupLeft(); if (hand) { if (dropping !== key && lasts(key, hand, hand === DOCK ? 1500 : 5000)) { dropping = key; dropLate(file, id, key); } return; }
  if (isFull()) { if (asked !== key) { asked = key; takeBack(file, id); } }
  else if (dropping !== key && (why = lasts(key, outdated(s.plate.due, file, id)))) { dropping = key; dropLate(file, id, key); }
  else if (s.listed && itsDue(file, id) && looked !== `${s.era} ${key}`) look(file, id, looked = `${s.era} ${key}`);
}
let reading = false;
function readAgain() { if (reading) return; reading = true; setTimeout(async () => { if (isFull() && !occupied() && live()) await syncPlate(); reading = false; set({}); }, 10000); }
// One that was set with tools of its own has begun: does it print with them?  Not every printer says what it has
// kept, and somebody can have made it keep something else since.  (Not when its beginning was not seen here)
let theirs = null;
function begun(file, id) {
  const count = s.p.indx_tool_mapping?.join_count, d = itsDue(file, id);
  // (while another print runs, also one of this same file, what comes of it is no beginning: the printer drops it)
  if (file) { theirs = d?.plan && !occupied() ? { file, plan: d.plan, count, era: s.era } : null; return; }
  if (!theirs) return;
  const f = fileOf(theirs.file), is = printing() && st().filename === theirs.file, now = performance.now();
  if (!f || theirs.era !== s.era || (occupied() && !is) || (is && (asMapped(planMap(f, theirs)) || count !== theirs.count))) { theirs = null; return; }
  const k = is ? 'odd' : 'over'; if (!theirs[k]) { theirs[k] = now; setTimeout(() => set({}), 2200); return; }
  if (now - theirs[k] < 2000) return;
  if (is) addError(`${theirs.file.replace(/\.gcode$/i, '')} started with other tool assignments than you chose. Check which tools it uses, or cancel it.`, 'Check the print');
  // (its time came, and the printer has put its tools back and then not started it: they are not for the next print)
  else if (canTidy() && !lookOnly() && asMapped(planMap(f, theirs))) tidyUp();
  theirs = null;
}
// Klipper forgets a delayed print when it starts again, and says nothing of that: the number of the last one is
// 0 then, and what is noted here has one, for a time that is still to come.  Is it the number of the note and there
// is no print any more, it was canceled somewhere else, and the note is over: the next start has nothing to do with
// it.  (What is noted here, or at another screen, can come before the printer's status: only what stays so counts)
let odd = { key: '', at: 0 };
function restarted(id) {
  // (lost: it was numbered, as it has no delay any more, and that number can't be read now, or nothing of the note.  This screen may have
  // seen which one it was.  The note goes in any case: it would be held against the next print, whoever sets that)
  const d = s.plate.due ?? (oddNote() ? {} : null), key = `${s.era} ${id} ${d?.file} ${d?.id}`, lost = !!d && d.id == null && d.delay == null && (id != null || !d.file), was = lost && (!d.file || shown?.file === d.file) ? shown : d, file = d?.file ?? was?.file;
  if (!(d?.id || lost) || (id !== 0 && !lost && id !== d.id) || own || adrift || cutOff || setting || occupied() || lookOnly() || waiting()) return void (odd.key = '');
  if (odd.key !== key) { odd = { key, at: performance.now() }; setTimeout(() => set({}), 3100); return; }
  if (!odd.at || performance.now() - odd.at < 3000) return;
  odd.at = 0; const g = id === 0 && file && (!timed(d, left(d)) || left(d) >= 0) ? { file, id: was?.id ?? null, at: d.at ?? null, ...(d.by ? { by: d.by } : {}), mark: mark(), restart: true } : null;
  if (g) setPlate({ dropped: g }); forget(d.file, d.id, d); if (g) tell(g);
}
// (said before a restart that somebody asks for)
// (for the answer that starts it now: its spools, as they are recorded when somebody gives that answer)
export const dueSpools = () => { const { file, id } = macro('PRINT_AFTER'), f = fileOf(file); return f ? sameSpools(f, planMap(f, itsDue(file, id))) : ''; };
export const lateToo = () => { const { file, id } = macro('PRINT_AFTER'), d = itsDue(file, id); return file ? ` This also cancels the scheduled print of ${plainName(file)}${timed(d) ? ` (${timeText(startOf(d, until(d)))})` : ''}.` : ''; };
// The printer has no delayed print any more, and this screen did not do that: it began, or was canceled, or
// another screen took it back, as the plate is not clear.  Nobody tells which, and what the other one notes
// of it can come late.  So the record is read some times more; and as long as it says that one waits for
// the plate, now and then, as that can be answered at another screen too.  Only read: nothing is set again
// shown: the delayed print that is on this screen, until it is known what came of it: { key, file, id, start (of
// Klipper), at, mine: somebody cancels it here, cut: what was to be said of it when the connection was lost, era: the
// connection in which the printer had it last }.  It is kept in this browser too (kept: what is there now): a phone that was
// asleep loads the page anew
// reads: how often it was read, fails: how often it could not be.  Without an answer nothing is known, so that is no
// reason to give up, however long it lasts; and whoever has something to note can't do it sooner either, so there is more time for it then
let shown = null, following = '', kept;
const away = () => !!shown && shown.era !== s.era, keep = () => { const x = shown && JSON.stringify({ ...shown, era: undefined }); if (x !== kept) keepShown(kept = x); };
function follow(key, reads = 0, fails = 0, wait = 500) {
  const e = s.era, on = () => following === key && s.era === e && !macro('PRINT_AFTER').file, end = () => { if (following === key) following = ''; }; following = key;
  setTimeout(async () => {
    if (!on()) return end();
    const read = !setting && await syncPlate(); if (!on()) return end();
    if (occupied() && !away()) return end();
    if (read) { cameOf(); if (away() && !(await missedHere())) fails++; if (!on()) return end(); reads++; } else fails++;
    // (its note is gone, and there is none that says why: that one can be on its way.  Not when it was canceled here)
    if ((!waiting() || occupied()) && (reads > 5 || (!s.plate?.due && (!shown || shown.mine || reads > (fails ? 5 : 3))))) { shown = null; keep(); return end(); }
    follow(key, reads, fails, read ? Math.min(500 * 2 ** reads, 30000) : 3000);
  }, wait);
}
// Another screen has canceled the one that was shown here, and has noted why: somebody at this one has to hear that
// too.  Only of that very print (the printer counts them from the beginning when Klipper starts anew, so its number
// says it only with that start; one that a restart has canceled was shown before it), and only as long as it is the
// last word: not after another print has begun or was scheduled.  Without such a note nothing is said
function cameOf() {
  const x = shown, m = macro('PRINT_AFTER'); if (!x) return;
  // (what the printer has said itself stays true, whatever has printed since)
  const its = (g) => !!g?.mark && g.id != null && g.file === x.file && g.id === x.id && g.mark.id != null && (g.said ? x.start === g.mark.id && (m.id === 0 || isLast(x)) : !moved(g.mark))
    && (g.said || (g.restart ? m.id === 0 && x.start !== g.mark.id && (g.at == null || g.at === x.at) : m.id === g.id && x.start === g.mark.id && typeof g.what === 'string'));
  const g = [s.plate.dropped, x.cut].find(its); if (waiting()?.file === x.file) shown = null; else if (g && !x.mine) { shown = null; if (g === x.cut) setPlate({ dropped: g }); tell(g); }
}
// The printer says only once why it didn't start one when its time came, to the screens that are there (that is a message then,
// see line in store.js).  The others find it here
// (a restart of Klipper since then sets its number to 0.  Another one that was set since shows in the number, or in the console)
const isLast = (x) => { const m = macro('PRINT_AFTER'); return !m.file && x.id != null && x.start != null && m.id === (x.start === mark().id ? x.id : 0); };
onLine((text) => {
  const said = text.startsWith('!! ') ? text.slice(3) : '', file = NOT_STARTED.exec(said)?.[1]; if (!file) return;
  const id = macro('PRINT_AFTER').id ?? null, g = { file, id, mark: mark(), said };
  if (id != null && s.plate) setPlate({ dropped: g }); told = keyOf(g); isTold(g);
});
// ... and when nobody was there, in the console that Moonraker keeps, as long as it goes back to then.  Is it not there, nothing is
// said: why it is gone nobody knows.  False: there was no answer, so it is asked for again
async function missedHere() {
  const x = shown; if (x.searched || x.mine || !isLast(x)) return true;
  const said = await whyNotStarted(); if (said === null) return false; if (shown !== x || !isLast(x)) return true;
  x.searched = true; if (NOT_STARTED.exec(said)?.[1] !== x.file) return true;
  const g = { file: x.file, id: x.id, mark: { ...mark(), id: x.start }, said }; setPlate({ dropped: g }); tell(g); return true;
}
// (once for each of them, whoever finds it out first: this screen by itself, or from the record.  The number of one
// that a restart has canceled is given out again after it)
let told = '';
const keyOf = (g) => (g.id != null && g.mark.id != null ? `${g.mark.id} ${g.file} ${g.id} ${!!g.restart}` : '');
const isTold = (g) => { if (shown && shown.file === g.file && (shown.id ?? null) === g.id) shown = null; keep(); };
function tell(g) {
  const of = keyOf(g); isTold(g); if (of && told === of) return; told = of;
  if (g.said) return addError(g.said, 'Scheduled print didn’t start');
  addError(g.restart ? (timed(g, left(g)) ? `${plainName(g.file)} was scheduled for ${timeText(startOf(g))} and won’t start. The printer restarted, which cancels a scheduled print. Schedule it again if you still want it.`
    // (its time may have come before that, with no screen there)
    : `${plainName(g.file)} was scheduled, but its start time can’t be read. The printer restarted, which cancels a scheduled print. If it hasn’t been printed yet, schedule it again.`)
    : `${g.file.replace(/\.gcode$/i, '')} ${g.what}, so the scheduled print was canceled.${g.then || ''}`, 'Scheduled print canceled');
}
// A delayed print that was set here, and the printer's answer did not come: which number it has is taken
// from what the printer tells of it since.  It has to be the same file, set to wait for as long as was sent,
// and not one that was there before (ids).  adrift: { d, old, ids, era }, one whose sending was cut off, so
// that nobody knows if it was set at all: with the next connection the printer says so
let adrift = null;
// While one is being set, the first that the printer tells of and that can be it is it (id).  The answer can
// come late, and by then another screen may have canceled it and set the same file for as long again
let own = null;
// (one that was canceled keeps its number at the printer, and has no file any more)
const isOwn = (m, o) => (o.id != null ? m?.file === o.d.file && m.id === o.id : isIt(m, o.d, o.ids));
const isIt = (m, d, ids = []) => m?.file === d.file && (m.delay == null || Math.abs(m.delay - d.delay) < 1) && (m.id == null || !ids.includes(m.id));
// ... and is it the one that was noted before it was sent, by a page that may be gone since?  A printer that says for which look at
// the file it was set names it exactly: nobody else sends that one, and a console none.  Another one names only the
// wait, and that is a bit shorter where the writing of the note took long.  Is the note much older than the print, it is of one
// that the printer never got, and this is another one that waits as long: hardly a command stands behind others for that long
const LONG = 900000, tooOld = (d) => { const by = byIts(d); return by != null && !macro('PRINT_AFTER').asking && (toStart() ?? 0) - by > LONG; };
const inTime = (m, d) => m.delay == null || (m.delay < d.delay + 1 && m.delay > d.delay - 20);
const lookOf = (m) => +(/ SEEN=([\d.]+)/.exec(m.seen)?.[1] ?? 0), fits = (m, d) => m?.file === d.file && (d.looked && typeof m.seen === 'string' && looksFor('file') ? Math.abs(lookOf(m) - d.looked) < .01 : inTime(m, d) && !tooOld(d));
// Is what is noted of the print that the printer has now nothing that can be read?  Where the printer says that Dockside has set it
// (ours), that one can't be checked before it starts, so it is canceled in time, as every one that can't.  Its number is there only once
// at such a printer: with that number and another file the note is of it, too.  Another printer doesn't tell it from a print of
// somewhere else, which is nothing to cancel.  So Home says it, and what doesn't fit of its tools: as the printer keeps them for
// it, or as it was sliced
const ours = () => looksFor('file') && lookOf(macro('PRINT_AFTER')) > 0, unreadable = (file, id) => !!file && !itsDue(file, id) && (oddNote() || (ours() && id != null && s.plate?.due?.id === id));
function unfitOdd(file) {
  const f = fileOf(file), { kept, kept_tools: to, kept_joins: joins } = s.p.indx_tool_mapping || {}; return f ? unfitNow({ file, ...(kept && Array.isArray(to) ? { plan: { to, join: Object.fromEntries(joins || []) } } : {}) }, f, true) : '';
}
const numbered = ({ delay, ...d }, id) => ({ ...d, ...(id == null ? {} : { id }) });
// (the printer counts from when it got to it, and that can have been behind another command: whoever sees that moment
// puts right by how much the clock of that page was ahead.  A few seconds don't matter, and are left as they are: so two
// screens that do it at the same moment note the same)
const SLOW = 5000;
function onTime(d) {
  const by = byIts(d), to = toStart(), off = by == null || to == null || !inTime(macro('PRINT_AFTER'), d) ? 0 : Math.round(by - to);
  return Math.abs(off) < SLOW ? d : { ...d, by: { ...d.by, up: d.by.up + off, ...(d.by.time == null ? {} : { time: d.by.time + off }) } };
}
let naming = null;
function named() {
  const m = macro('PRINT_AFTER'), d = s.plate.due;
  if (own && own.id == null && m.id != null && isIt(m, own.d, own.ids)) own.id = m.id;
  if (d && d.delay != null && d.id == null && m.id != null && fits(m, d)) { const is = naming = setPlate({ due: numbered(onTime(d), m.id) }, (x) => !x || (sameWait(x, d) && x.id == null)).then(() => { if (naming === is) naming = null; set({}); }); }
  if (!adrift || !live() || s.era === adrift.era) return;
  const a = adrift; adrift = null; if (!isOwn(m, a)) return;
  note(numbered(a.d, m.id), a.old);
  // (one whose tools are in doubt is canceled again.  Has it waited for the plate, it waits on)
  if (sameWait(waiting(), a.d) && !a.d.plan?.lost) unwaited(a.d);
}
// A note without a number, and the printer has none that it fits: the page that wrote it is gone, and the printer has refused
// that print, or was never asked, or it has begun.  The command can still wait behind another one, so an empty line is
// sent behind that: by its answer the printer has got to it
let stray = '';
function strayed(file, id) {
  const e = s.era, d = s.plate.due, key = `${e} ${d?.file} ${d?.at}`; if (!d || d.id != null || d.delay == null || itsDue(file, id) || own || adrift || setting || occupied() || lookOnly() || !live()) return void (stray = '');   // (one that has stopped answers every line with an error, on every console)
  if (stray === key) return; stray = key;
  setTimeout(async () => {
    const on = () => stray === key && s.era === e && live(), m = on() && await caughtUp() && on() ? await armed() : null;
    if (on() && m && !fits(m, d)) unnoted(d); if (stray === key) stray = '';
  }, 10000);
}
// A screen that was here all the time has not read such a note.  What the printer refuses it says to every screen, also what a
// page has sent that is gone by then: so the record is read after that.  Not at once, as a page that is still there takes
// its own note back
let rereads = 0;
onLine((text) => { if (!rereads && text.startsWith('!! ') && !lookOnly()) rereads = setTimeout(() => { rereads = 0; if (live() && s.plate && !s.plate.unread) syncPlate(); }, 3000); });
// Its setting was cut off, and now the printer says that it has the tools that were chosen: it is set as every
// other one, and waits for no plate any more
function confirmed(file, id) {
  const d = itsDue(file, id), f = fileOf(file); if (!d?.plan?.lost || !f || !keptAs(f, d)) return;
  setPlate({ due: { ...d, plan: { ...d.plan, lost: undefined } } }, (x) => !x || (sameWait(x, d) && (x.id == null || x.id === d.id))); if (sameWait(waiting(), d)) unwaited(d);   // (its number can be on its way there: named)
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
const itsDue = (file, id) => { const d = s.plate?.due; return d && d.file === file && (d.id == null || id == null || d.id === id) && (d.delay == null || fits(macro('PRINT_AFTER'), d)) ? d : null; }, isSet = (file, id) => { const m = macro('PRINT_AFTER'); return m.file === file && m.id === id; };
// What is noted of a delayed print goes with it, and nothing that is noted of another one: the answer of
// the printer can come late, and another screen can have set the next one by then.  d: what was noted of
// it (a printer that does not count them, or a note without the number: that same file, version and time)
const isNote = (file, id, d) => (x) => !x || (x.id == null || id == null ? sameWait(x, d) : x.file === file && x.id === id);
const goes = (it) => (it(s.plate?.due) ? setPlate({ due: null }, it) : Promise.resolve(true)), forget = (file, id, d) => goes(isNote(file, id, d));
// (one that was noted before it was sent, and is not set.  id: the number that it had at the printer.  Not by its version:
// a screen that has heard that the file was sent again says so in it)
const unnoted = (d, id = null) => goes((x) => !x || (x.file === d.file && (x.id == null ? x.at === d.at : x.id === id)));
// d is noted, unless another screen has noted a newer one since (or this same one).  old: the note that was
// there when it was set, whatever its number is: the printer counts from the beginning when it starts anew
// (the one that was there before it was sent says less: maybe another screen has given it its number by now)
export const note = (d, old) => setPlate({ due: d }, (x) => !x || (sameWait(x, old) && x.id === old.id) || (x.id == null && x.file === d.file && x.at === d.at)
  || (d.id != null && (x.id == null || x.id < d.id || (x.id === d.id && x.file === d.file && ((d.plan && !d.plan.lost && (!x.plan || x.plan.lost)) || (d.rev === 'replaced' && x.rev !== d.rev))))));
const unwaited = (w) => setPlate({ wait: null }, (x) => !x || sameWait(x, w));
// (somebody cancels it at this screen: nothing is to be said of it here)
async function byHand(id) { const x = shown && (shown.id ?? null) === (id ?? null) ? shown : null; if (x) x.mine = true; const ok = await gcode(cancelOf(id)); if (x && !ok) x.mine = false; return ok; }
export async function cancelLater(id) {
  const { file } = macro('PRINT_AFTER'), d = itsDue(file, id);
  if (await byHand(id)) forget(file, id, d);
  else if (!live()) afterCut(() => isSet(file, id), `The connection was lost before the scheduled print was canceled. ${plainName(file)} is still scheduled. Cancel it again if you don’t want it.`, 'Scheduled print not canceled');
}
// What the printer has set now: { file, id, delay }, or null when it does not say
// (null is not "none": that is an answer with an empty file)
const armed = () => statusNow({ 'gcode_macro PRINT_AFTER': ['file', 'id', 'delay', 'seen'] }).then((r) => { const m = r?.['gcode_macro PRINT_AFTER']; return typeof m?.file === 'string' ? m : null; }, () => null);
// (another screen can have said since that the plate is clear, and have set it for that reason.  While
// the record can not be read the printer's own question before the start stays as it is)
async function takeBack(file, id) {
  const e = s.era, read = await syncPlate();
  if (s.era !== e || !isSet(file, id)) return;
  if (!read) return void setTimeout(() => { asked = ''; set({}); }, 3000);
  if (occupied() || !isFull()) return set({});
  // (the connection can be lost before the answer: then nobody knows whether it was canceled, and the printer
  // says so with the next one)
  const d = itsDue(file, id), was = JSON.stringify(mark()); if (!(await gcode(cancelOf(id)))) { if (s.era !== e || !live()) { cutOff = { file, id, d, was }; asked = ''; } return; }
  // (another screen can have taken it back at the same moment, and somebody can have given it up there)
  if (await syncPlate() && (waiting()?.file === file || (d && !itsDue(file, id)))) return;
  setPlate({ wait: waitOf(file, id, d) }); forget(file, id, d);
}
// One whose taking back was cut off.  The printer has it still: it is taken back again, as every one.  It has
// none: it was canceled, and waits for the plate as it was to, unless somebody has settled it otherwise since
let cutOff = null;
function cutBack(file, id) {
  if (!live() || s.plate.unread) return;
  const { d, was, ...it } = cutOff; cutOff = null;
  // (was: a print has begun since, maybe this one, or Klipper started anew and has forgotten it)
  if (file || occupied() || lookOnly() || waiting() || was !== JSON.stringify(mark()) || (d && !sameWait(s.plate.due, d))) return;
  setPlate({ wait: waitOf(it.file, it.id, d) }); if (d) forget(it.file, it.id, d);
}
// (what its tools had, and the nozzles that it was sliced for, as somebody has looked at it)
// (has: null is what can't be read any more, and stays that)
const looks = (d) => ({ ...(d?.has !== undefined ? { has: d.has } : {}), ...(d?.sizes?.length ? { sizes: d.sizes } : {}) });
// (whether the printer got its tools does not matter any more: they are sent again with it)
const waitOf = (file, id, d) => ({ file, at: d?.at ?? null, ...(d?.by ? { by: d.by } : {}), rev: d?.rev ?? null, ...(d?.looked ? { looked: d.looked } : {}), ...(d?.need ? { need: d.need } : {}), ...(d?.seen ? { seen: d.seen } : {}), ...(d?.plan ? { plan: { ...d.plan, lost: undefined } } : {}), ...looks(d), ...(id == null ? {} : { id }) });
// The file that it is set for was replaced since somebody looked at it.  Nobody has seen what is in the
// new one, so it is canceled, and set again only after another look.  dropping: which one it is about,
// so that it is said once
// The same when the file is gone, and when its tools are not any more what somebody has seen: that can be put
// right until shortly before its time (SOONEST), and is said until then (tell).  A sensor can be silent for
// a moment, too: what is wrong with the tools has to last
// The head was put into a dock, and the calibration given up there: the printer does not know that any more, and
// would home for the print.  Nobody can tell when somebody will move it away, so the print is not kept.  (One
// that keeps the dock itself starts nothing: there is time to move the head until shortly before.  See outdated)
const DOCK = 'dock', dockLeft = () => !keepsDock() && givenUp({ waiting: s.p.indx_toolchanger?.calibrating ?? null, dock: putIn(), homed: !lostHome(), working: atWork(), printing: occupied() });
// A nozzle that came off, or that nobody knows: its page asks somebody to put it back by hand, and the printer starts at
// the time all the same.  So that one isn't kept either
const NOZZLE = 'nozzle', nozzleOff = () => handFirst(true, true)?.k === NOZZLE;
// The same after the printer's own setup was left there.  That is put right on the Home page, so one with a time
// that is known here is kept until shortly before (outdated)
// (TIGHT: docks that were calibrated from Care, see tightNoted in store.js.  The printer doesn't know of those)
const SETUP = 'setup', SCREWS = 'screws', TIGHT = 'tight', setupLeft = () => { const k = occupied() || atWork() || ['waits', 'runs'].includes(setup().k) ? '' : handFirst()?.k; return [SETUP, SCREWS, TIGHT].includes(k) ? k : ''; };
// Can a scheduled print start by itself in the next minutes, or at a time that nobody knows here (also with a note of it that was
// damaged, where only the clock of this screen says that there is time: see lookIn)?  The printer looks at nothing
// that only a screen knows, so as long as it can, no page sends a hand into the printer: it says so, and offers to cancel that
// print first (dueSays, dueBtn).  Hours before there is time for the hand, and nobody is urged to cancel anything.  null, or
// { file, id }.  (Not one that waits for a clear plate.  And at a dock that is being calibrated, or that the printer keeps
// itself, it starts nothing)
const NEAR = 600000;
export function startsSoon() {
  const { file, id, asking } = macro('PRINT_AFTER'), d = itsDue(file, id), ms = d ? lookIn(d) : toStart(); if (!file || asking || occupied() || toldIn() !== null || (s.p.indx_toolchanger?.calibrating ?? null) !== null) return null;
  return ms === null || ms <= NEAR ? { file, id } : null;
}
plugWhile(() => !occupied() && !startsSoon() && !worksOn());   // (see plugNow in store.js.  Switching the printer off comes first there, so a short command doesn't take it away: a screen reader would begin anew with each)
const dueText = (d) => `${esc(plainName(d.file))} is still scheduled and can start by itself. Keep your hands out of the printer.`;
// (dueSays: in a dialog, dueFirst: on a page.  before: what somebody would do by hand.  why: how the last try to cancel it went, where
// nothing else says that)
const CANCEL = (before) => `<p>Cancel the scheduled print before you ${before}.</p>`;
export const dueSays = (d, before, why = '') => `<p class="w hands">${dueText(d)}</p>${why}${CANCEL(before)}`;
export const dueFirst = (d, before) => `<p class="w err out">${icon('warn', 30)}<span>${dueText(d)}</span></p>${CANCEL(before)}`;
export const dueBtn = (d, o = {}) => btn('Cancel scheduled print', 'unlater', { arg: d.id ?? '', cls: 'primary', ...o, tag: seen(d.file, d.id), off: s.running > 0 });
// The place that it has among the buttons.  It stays empty once that print is canceled, for as long as the dialog or the page is there
// (o: what is remembered of that, k: which page of it): who taps twice comes a moment later, and must not press what says that somebody
// has looked.  The text above is shorter by then and moves the row, so such a button is never in line above or below this one, either
export const dueSlot = (d, o, k = true) => { if (d) o.due = k; return d ? dueBtn(d) : o.due === k ? '<i></i>' : ''; };
// Whether the head was left in a dock can not be read: that is no reason to take a print back, and somebody
// can look before it is due.  Asked once, where nothing else is open
// (it can not be read, and so neither can when the print is due, on a page that was loaded since: then at once.
// Right after a connection the answer is on its way)
const BLIND = ['record', 'unsure'];   // (or whether the screws of the docks are tight)
let askedHead = '', blindAt = 0;
function askSoon(file, id, of) {
  const d = itsDue(file, id), key = `${s.era} ${of}`; if (!BLIND.includes(handFirst()?.k)) { blindAt = 0; return; }
  if (askedHead === key || (d ? lookIn(d) > NEAR : !s.plate.unread) || ui.sheet || ui.flow || ui.cal || ui.keys || s.prompt || s.errors.length) return;
  if (!blindAt) { blindAt = performance.now(); setTimeout(() => set({}), 5200); } if (performance.now() - blindAt < 5000) return;
  askedHead = key; setTimeout(() => { if (isSet(file, id) && !ui.sheet && BLIND.includes(handFirst()?.k)) askHand(handFirst().k); });
}
let dropping = '', doubt = null;
const lasts = (key, why, ms = 5000) => {
  if (!why || (REASON[why] && ![KEPT, LOST, ODD].includes(why))) return doubt = null, why;   // (a delayed print is told of a moment before what is kept with it)
  if (doubt?.key !== key || doubt.why !== why) { doubt = { key, why, at: performance.now() }; setTimeout(() => set({}), ms + 200); }
  return performance.now() - doubt.at > ms ? why : '';
};
const SOONEST = 90000;
function outdated(d, file, id, tell) {
  if (own?.era === s.era) return '';   // (it is being set at this moment, by this screen, and has its tools only after that)
  if (unreadable(file, id)) return tell || (ours() && (toStart() ?? 0) < SOONEST) ? ODD : '';
  if (!d || d !== itsDue(file, id) || !s.listed) return d?.rev === 'replaced' && d === itsDue(file, id) ? 'was replaced' : '';
  const f = s.files?.find((x) => x.path === file);
  if (!f) return 'was deleted';
  // (kept before the size was, it is only its time.  A number that isn't that time is no version of this file, also one that was damaged)
  if (d.rev === 'replaced' || (typeof d.rev === 'number' ? !(Math.abs(f.modified - d.rev) < .001) : revOf(f) !== d.rev) || (f.meta && d.need && needOf(f.meta) !== d.need)) return 'was replaced';
  // (nothing puts that right again)
  // (a printer that says which tools it keeps knows it better than the connection that was lost)
  const as = keptAs(f, d); if (as === false || (d.plan && s.p.indx_tool_mapping?.kept === false)) return KEPT; if (d.plan?.lost && !as) return LOST;
  // (which commands the printer has is asked for again until it says so: for as long as there is time)
  if (nearly(d) && othersSet() && !canTidy() && (s.cmds || lookIn(d) < 20000)) return 'other tool assignments are set';
  // (what somebody has to do by hand first, too.  At a dock that is being calibrated the printer refuses a
  // start by itself, and a dock that was given up is looked at before all of this)
  const hand = handFirst(true, true); if (tell && hand && hand.k !== 'measuring') return hand.label;
  // (not while that setup goes on: the printer refuses a start then, and it can be done in time)
  if (!tell && lookIn(d) < SOONEST && ([DOCK, TIGHT].includes(hand?.k) || ([SETUP, SCREWS].includes(hand?.k) && !['waits', 'runs'].includes(setup().k)))) return hand.k;
  return tell || lookIn(d) < SOONEST ? unfitNow(d, f, !tell) : '';
}
const late = (file, id) => (nozzleOff() ? NOZZLE : dockLeft() ? DOCK : (!itsDue(file, id) && setupLeft()) || outdated(s.plate.due, file, id));
// (what the messages say of it)
const ODD = 'What was noted about it can’t be read', LOST = 'lost', KEPT = 'kept', REASON = { 'was replaced': ['was replaced after it was scheduled', ' Review the new file, then schedule it again.'], 'was deleted': ['was deleted after it was scheduled', ''], [ODD]: ['can’t be checked because what was noted about it can’t be read', ' Schedule it again.'], [LOST]: ['may not have its tool assignments because the connection was lost', ' Schedule it again.'], [KEPT]: ['lost its tool assignments at the printer', ' Schedule it again.'] };
const HANDS = { [SETUP]: ['can’t start while the printhead may be in a dock', ' Tap Resume setup on the Home page, then schedule it again.'], [SCREWS]: ['can’t start while the dock screws are tight', ' Tap Resume setup on the Home page, then schedule it again.'], [TIGHT]: ['can’t start while the dock screws are tight', ' Tap Check dock screws on the Home page, then schedule it again.'] };
// (one that has waited for the plate waits on, and is set again behind that answer)
const reason = (x) => (x === NOZZLE ? [fault() === 'unknown' ? 'can’t start while the nozzle in the printhead is unknown' : 'can’t start while a nozzle is off the printhead', ' Recover the nozzle, then schedule it again.'] : x === LOST && waiting() ? [REASON[LOST][0], ' It’s scheduled again after you confirm that the plate is clear.'] : x === DOCK ? [`can’t start while the printhead may be in dock ${putIn()}`, ' Move the printhead away from the dock, then schedule it again.'] : REASON[x] || HANDS[x]) || [`no longer matches the tools (${x})`, ' Check the tools, then schedule it again.'];
// (why: as it is by then, and not as it was when it began.  Is there no reason any more, it stays)
async function dropLate(file, id, key, tries = 0) {
  const e = s.era, again = (t) => setTimeout(() => dropping === key && s.era === e && dropLate(file, id, key, tries + 1), t), name = file.replace(/\.gcode$/i, '');
  // (another screen can have looked at the new file and set it again)
  await syncPlate(); if (s.era !== e) { dropping = ''; return; }
  const why = late(file, id); if (!isSet(file, id) || occupied() || !why) { dropping = ''; return set({}); }
  const d = itsDue(file, id), [what, then] = reason(why), g = { file, id: id ?? null, at: d?.at ?? null, mark: mark(), what, then }, no = await refusal(cancelOf(id)), now = await armed();
  // (cut off: the printer can have canceled it all the same, and says so with the next connection)
  if (s.era !== e) { dropping = ''; if (shown?.key === key) shown.cut = g; return; }
  if (now && (now.file !== file || now.id !== id)) {
    // (why, for the other screens.  Not of one that has begun in this moment, or that waits for the plate now)
    dropping = ''; if (no === null && !occupied() && waiting()?.file !== file) setPlate({ dropped: g }); forget(file, id, d);
    return tell(g);
  }
  // (tried again soon, and then now and then: the printer reports each refusal by itself)
  if (!tries) addError(`${name} ${what}, and the printer didn’t confirm that the scheduled print was canceled. It may still start by itself. Cancel it on the Home page, or restart Klipper.${no ? ` ${no}` : ''}`, 'Check the scheduled print');
  again(tries ? 60000 : 5000);
}
let setting = false;
const sameWait = (a, b) => !!a && !!b && ['file', 'at', 'rev'].every((k) => (a[k] ?? null) === (b[k] ?? null)) && JSON.stringify(a.has) === JSON.stringify(b.has) && samePlan(a.plan, b.plan);
const samePlan = (a, b) => (!a && !b) || (!!a && !!b && ['to', 'join', 'has'].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k])));
acts.plateok = async () => {
  const e = s.era, seen = waiting();
  if (setting) return;
  // (it is said of the plate as it is now: with the prints that there were until this moment, however
  // late it is kept)
  const said = { clear: true, job: over() ? job() : null, mark: mark() }; if (occupied()) return toast('Print in progress'); if (atWork()) return toast(MOVES); vouch = session();
  // (a delayed print that another screen has taken back is not known here: it is shown then)
  if (!seen) { setPlate(said); return void syncPlate(); }
  setting = true; try { await setAgain(e, seen, said); } finally { setting = false; set({}); }
};
const TWICE = 'Another screen has scheduled this print meanwhile. Check it on the Home page.';
export const MOVES = 'The printer is still moving. Keep your hands out until it stops.';
const elsewhere = (w) => toast(w ? 'The scheduled print was changed on another screen. Check it, then confirm the plate again.' : 'Another screen already canceled or started the scheduled print');
async function setAgain(e, seen, said) {
  // (a print since then, also one that is over by now: the plate is not clear any more, and it stays waiting)
  const turned = jobSince(), printed = () => { const now = mark(); return turned() || Object.keys(now).some((k) => now[k] !== said.mark[k]); };
  const full = () => { setPlate({ clear: false, job: null, mark: null }); addError('Another print ran after you confirmed the plate. Check the plate, then confirm it again.', 'Print wasn’t scheduled'); };
  // What waits by now: another screen can have canceled it, or set it again
  await itsTime(); const read = await syncPlate(); if (s.era !== e) return;   // STOP or a stop of the printer meanwhile: it stays waiting
  if (printed()) return full();
  if (!read) return addError('Couldn’t check the scheduled print with the printer. Try again.', 'Print wasn’t scheduled');
  if (waiting() && heldUp(true, true)) return;   // (it stays waiting, and the plate is said again after that)
  const w = waiting(); if (w && !sameWait(w, seen)) return elsewhere(w);
  const kept = setPlate(said); if (!w) return elsewhere(null);
  // Its time is over: somebody starts it, or not.  And so it is when the
  // file is not any more what was looked at when it was set.
  // (with the tools that were chosen for it, to be looked at again.  They are for that version of the file)
  const open = (sheet = null, same = true) => { const f = fileOf(w.file), x = waiting() || w; unwaited(x); set({ view: 'files', file: w.file, sheet, map: same && f && w.plan && sameFile(x, f) ? planMap(f, w) : null }); };
  // (one that was set outside Dockside has no time here either)
  const tooLate = () => (timed(w, left(w)) ? open() : open({ k: 'notset', file: w.file, why: 'Its start time isn’t known' }));
  if (!due(w)) return tooLate();
  // (the same one, also when this screen has just found out that its file was replaced)
  const still = () => sameWait(waiting(), w) || sameWait(waiting(), { ...w, rev: 'replaced' });
  const { jobs: files, hosts } = said.mark, jobs = Number.isInteger(files) && Number.isInteger(hosts) ? files + hosts : null;
  const sent = sentAgain(w.file), { no: why, blind } = await notAgain(w);
  if (s.era !== e) return;
  if (printed()) return full();
  if (!still()) return;   // somebody took it back meanwhile
  if (isBack(w)) return void toast(TWICE);   // (nothing is wrong with it, and it is not for this screen to say that it doesn't wait any more)
  // (it stays waiting, and "Plate is clear" tries it again)
  if (blind) return addError(blind, 'Print wasn’t scheduled');
  if (why) return open({ k: 'notset', file: w.file, why });
  if (!due(w)) return tooLate();
  // (the other screens have to find the clear plate when they see that it is set, or they take it back)
  await Promise.race([kept, new Promise((f) => setTimeout(f, 5000))]);
  if (!(await syncPlate()) || s.era !== e || !still()) return s.era === e && !waiting() ? elsewhere(null) : undefined;
  if (!due(w)) return tooLate();
  // (it stays waiting here until the printer has it: a refusal can be tried again)
  const halt = () => { if (printed()) return full(), true; if (isBack(w)) return toast(TWICE), true; if (weighing(w)) return addError(UPDATING, 'Print wasn’t scheduled'), true; const no = unlike(w, undefined, sent), hm = unsure(no); return !!no && (hm ? addError(hm, 'Print wasn’t scheduled') : open({ k: 'notset', file: w.file, why: no }), true); };
  if (halt()) return;
  // (written since somebody looked at it, and the printer says so: nobody else knows a file of the same size, time and tools
  // from the one before.  To be tried again it is no use, so it is as if it had been found here)
  const other = async () => { await fileNow(w.file); if (s.era === e && live()) open({ k: 'notset', file: w.file, why: CHANGED }, false); };
  const old = s.plate.due, d = await later(w, { at: w.at, e, sent, halt, jobs, other });
  if (!d) return void syncPlate();
  // (taken back while the printer was setting it, or the file was sent again: it has to go from there
  // too.  Not when another screen has set the same one at the same moment: one of the two is left)
  await syncPlate(); const its = s.plate.due, both = !waiting() && d.id != null && its?.file === d.file && its.at === d.at && its.id != null && its.id !== w.id;
  // (which number it has is not known: then it is not known either what a cancel would end)
  if (!sameWait(waiting(), w) && !both && d.delay != null) return addError(MAYBE(w.file), 'Check the scheduled print');
  if (!sameWait(waiting(), w) && !both) { if (await gcode(cancelOf(d.id)) && !waiting()) toast('The scheduled print was canceled'); return; }
  note(d, old); unwaited(w); toast(`Scheduled for ${timeText(startOf(w))}`);
}
// (also at the printer, if it has that same print set for that same time: one that could not be canceled
// before, or that is being set at this moment, here or at another screen.  Not a different one)
acts.unwait = async () => {
  const w = waiting(), e = s.era; if (!w) return;
  const read = await syncPlate(), now = waiting(); if (s.era !== e) return;
  if (read && now && !sameWait(now, w)) return elsewhere(now);
  if (now) unwaited(now);
  const { file, id } = macro('PRINT_AFTER'), d = itsDue(file, id);
  if (file === w.file && (d ? d.at === w.at : now || !read)) byHand(id); else if (!now) elsewhere(null);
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
export const dayText = (at) => ['Today, ', 'Tomorrow, '][Math.max(0, daysTo(at))]?.concat(weekday(at)) ?? weekday(at);
// After so many minutes, or at that moment (at).  halt: is it still what was looked at?  Asked last of
// all, right before it goes out; it says itself why not.
// jobs, looked: which plate and which version of the file somebody has gone by (samePlate, sameVersion).
// other: what to do when the printer says that it is another version, instead of saying that.
// { file, at, rev, looked, need, seen, id }: what the printer has set now, to be noted (due).  Or false
const MAYBE = (file) => `${file.replace(/\.gcode$/i, '')} may still start by itself. Check the Home page. If it’s listed there and you don’t want it, cancel it.`;
export async function later({ file, by, rev, looked = null, need, seen, plan, has, sizes }, { minutes, at, e = s.era, sent = sentAgain(file), halt, jobs = null, other } = {}) {
  // The printer has one delayed print, and another one takes its place without a question.  So one that
  // another screen has set since is looked for: in the answer of the printer, and in what it has told
  // since, which can be newer than that answer.  Without an answer nobody knows, and nothing is sent.
  // (ids: the numbers there were.  The printer gives a new one each time, and not the next one: it counts
  // its other questions with them)
  let last = null; const ids = [], free = async () => {
    const m = await armed(), now = macro('PRINT_AFTER'); if (s.era !== e) return false;   // STOP or a stop of the printer since it was asked
    if (m?.file || now.file) { toast('A print was scheduled on another screen meanwhile. No command was sent.'); return false; }
    if (!m) { addError('Couldn’t check whether another print is scheduled. No command was sent. Try again.', 'Print wasn’t scheduled'); return false; }
    const known = [m.id, now.id].filter((x) => x != null); ids.push(...known); last = known.length ? Math.max(...known) : null; return true;
  };
  if (!by) await itsTime();   // (it goes into the note, see clockBy.  A page that was just opened hasn't been told yet)
  if (!(await free())) return false;
  let from = performance.now(); const until = at || Date.now() + minutes * 60000, ahead = () => (at ? left({ at, by }) : minutes * 60000 - (performance.now() - from)), wait = () => Math.max(1, Math.round(ahead() / 1000));
  // (the mapping second: if a print runs the printer refuses the first
  // line, and that print keeps its tools.  A printer that notes the mapping
  // has noted in that first line what was there, maybe from somebody else:
  // so it notes again, what was looked at here.)
  let secs = wait(), clocks = by || clockBy(until, secs * 1000);
  const d = () => ({ file, at: until, ...(clocks ? { by: clocks } : {}), rev: sentAgain(file) === sent ? rev : 'replaced', ...(looked ? { looked } : {}), ...(need ? { need } : {}), ...(seen?.length ? { seen } : {}), ...(plan ? { plan } : {}), ...looks({ has, sizes }), delay: secs });
  // What is noted of it is written before it is sent: the answer can come late, behind another command, and this page can be closed
  // by then.  In place of the note of one before, which is about another version of the file, maybe.  Whether the printer gets the
  // tools for it isn't known yet: a screen that sees that it has them says so (confirmed)
  const old = s.plate?.due, it = own = { d: d(), old, ids, id: null, era: e }, quit = (id) => { if (own === it) own = null; unnoted(it.d, id); return false; };
  await Promise.race([setPlate({ due: plan ? { ...it.d, plan: { ...plan, lost: true } } : it.d }, old ? isNote(old.file, old.id, old) : (x) => !x), new Promise((f) => setTimeout(f, 5000))]);
  if (s.era !== e || !(await free()) || halt?.()) return quit();
  // (each question before this one takes its time: how long it is until then counts from here)
  if (at && passed(Date.now() + left({ at, by }))) { toast(PAST); return quit(); }
  if (!at) from = performance.now(); secs = wait(); it.d = d();
  // (what it refuses is said below, once)
  const no = await quietly(samePlate(jobs) + sameSpools(fileOf(file), planMap(fileOf(file), { plan })) + [`PRINT_AFTER FILE=${quote(file)}${sameVersion(fileOf(file), looked)} MINUTES=${Math.floor(secs / 60)}${secs % 60 ? ` SECONDS=${secs % 60}` : ''}${last === null ? '' : ` AFTER=${last}`}`, ...(closeFirst() ? [closeFirst().trim()] : []), ...(plan ? [mapScript({ ...plan, join: plan.join || {} })] : canMap() ? [AS_SLICED] : []), ...(keeps() ? ['INDX_TOOL_MAPPING KEEP=1'] : []), ...(plan ? [AS_SLICED] : [])].join('\n') + restPace());
  // (cut off: the printer can have set it all the same.  It says so when it answers again)
  // (with tools of its own, and without an answer to them: the lines after the first may not have been done, and
  // nobody can ask for that)
  const cut = () => { adrift = { ...it, d: plan && no !== null ? { ...d(), plan: { ...plan, lost: true } } : d() }; if (own === it) own = null; return false; };
  if (s.era !== e || !live()) return cut();
  const now = by ? null : clockBy(until, secs * 1000); if (now && !(Math.abs(now.up - clocks?.up) < SLOW)) clocks = now;   // (the printer counts from when it got to it)
  // Which one it is says the printer, in its answer or by itself.  It is asked some times: what is not
  // known is not guessed
  const told = async () => {
    for (let i = 0; ; i++) {
      const m = await armed(); if (m || s.era !== e) return m; if (isOwn(macro('PRINT_AFTER'), it)) return macro('PRINT_AFTER');
      if (i === 2) return null; await new Promise((f) => setTimeout(f, 700));
    }
  };
  let m = await told(); if (s.era !== e) return cut();
  if (!m && it.id != null) m = macro('PRINT_AFTER');   // (told of before, and it is not that one any more)
  if (own === it) own = null;
  if (no === null) {
    if (!m) return d();   // (its number is noted when the printer tells it: named)
    // (this answer can come late, and by now there is one that another screen has set, before this one or
    // since.  It is noted here only when all that is noted is true of that one too: the same version of the
    // file for the same time, as when two screens have set the same one again)
    if (isOwn(m, it) || (!plan && m.file === file && d().rev !== 'replaced' && Math.abs(m.delay * 1000 - ahead()) < 30000)) return numbered(d(), m.id);
    toast(m.file ? 'The scheduled print was changed on another screen. Check it on the Home page.' : occupied() ? 'The scheduled print already started' : 'The scheduled print was canceled'); return quit();
  }
  // (its first line was refused, or the check before it, so nothing was set, and what waits is another screen's: maybe this
  // same print)
  const none = /^PRINT_AFTER\b|, so nothing was done\b/.test(no);
  if (none && m?.file && (isOwn(m, it) || (m.file === file && Math.abs(m.delay * 1000 - ahead()) < 30000))) { toast(TWICE); return false; }
  // The first line sets the print, so a later one that is refused leaves it set, with the tools of
  // somebody else.  What the printer has now says which line it was, and only this one is taken back
  const mine = !none && isOwn(m, it);
  // (what it did set of them is not for the next print)
  if (plan && !none && canTidy()) await tidyUp();
  if (mine) { const was = m.id; await refusal(cancelOf(was)); m = await told(); if (m && !isOwn(m, it)) { addError(`The printer refused to set the tools for it, so the scheduled print was canceled. ${no}`, 'Print wasn’t scheduled'); return quit(was); } }
  // (it may be set after all: then the note stays, and says to the others what it would need)
  if (m && !mine) quit();
  if (other && /^PRINT_AFTER: the file [^]+ has changed since it was checked\b/.test(no)) await other();
  else if (!m || mine) addError(`${file.replace(/\.gcode$/i, '')} may still start by itself, and with the wrong tools. Cancel it on the Home page, or restart Klipper. ${no}`, 'Check the scheduled print');
  else addError(`The printer refused it. ${no}`, 'Print wasn’t scheduled');
  return false;
}
const lateWhy = (x) => ([LOST, KEPT].includes(x) ? REASON[x][0] : x === 'was replaced' ? 'was replaced and may still start' : x === 'was deleted' ? 'was deleted, so its scheduled print is being canceled' : `scheduled, but ${/^T\d/.test(x) ? x : x[0].toLowerCase() + x.slice(1)}`);
// The delayed print that the printer has, and when, if this screen set it
// (two lines: a long name is cut, and not the time)
// (after a lost connection the file list is not there for a moment, and then nothing is known against it: the warning stays,
// or it would be read out again)
// (that its tools are lost isn't said in the first second after the printer has told of it: it tells of the print a moment before it
// tells of them, see lasts.  Of one that was there before, it is said at once)
const early = (no) => [KEPT, LOST].includes(no) && performance.now() - toldAt < 1000;
let lateNo = null; const lateNow = (d, f, id) => { const of = `${f} ${id}`, is = outdated(d, f, id, true), no = early(is) ? '' : is; if (s.listed || no || lateNo?.of !== of) lateNo = { of, no }; return lateNo.no; };
// (what is left to do for it, below its time.  What is new and nobody has seen comes in place of that, and in amber)
const still = (d, file) => { const x = toDo(d, fileOf(file)); return x ? ` <span class="still">${esc(x)}</span>` : ''; };
// (one whose note can't be read, and that stays: what doesn't fit is what somebody can put right)
export const lateText = () => { const { file: f, id } = macro('PRINT_AFTER'), d = itsDue(f, id), no = f ? lateNow(d, f, id) : '', why = (no === ODD && !ours() && unfitOdd(f)) || no; return !f ? '' : `<button class="late" data-act="sheet" data-arg="pending"><span>${esc(plainName(f, 24))}</span> <span${no ? ` class="w">${esc(lateWhy(why))}` : `>${macro('PRINT_AFTER').asking ? 'needs a clear plate' : `is scheduled${timed(d) ? ` for ${timeText(startOf(d, until(d)))}` : ''}`}`}</span>${no ? '' : still(d, f)}</button>`; };
export const waitText = () => { const w = waiting(); return !w ? '' : `<button class="late" data-act="sheet" data-arg="pending"><span>${esc(plainName(w.file, 24))}</span> <span class="w">${due(w) ? `due ${timeText(startOf(w))}, needs a clear plate` : 'needs a clear plate'}</span>${still(w, w.file)}</button>`; };
// ... the same for who hears the screen, with the name of the file.  It is a line of its own there: so nothing else is
// read again when it goes, and it isn't when Home has something else to say for a while
export const leftToDo = () => { const w = waiting(), { file, id } = macro('PRINT_AFTER'), d = w || itsDue(file, id), x = !d || occupied() || (!w && lateNow(d, file, id)) ? '' : toDo(d, fileOf(d.file)); return x && `${plainName(d.file, 24)}: ${x}`; };

// The delayed print that there is, for the dialog about it: { file, d: what is noted of it, id, text, plate: does it wait for that }
export function pending() {
  const w = waiting(); if (w) return { file: w.file, d: w, id: null, plate: true, text: due(w) ? `Due at ${timeText(startOf(w))}. It needs a clear plate.` : 'It needs a clear plate.' };
  const m = macro('PRINT_AFTER'), d = itsDue(m.file, m.id); if (!m.file) return null;
  const no = lateNow(d, m.file, m.id), unfit = no === ODD ? unfitOdd(m.file) : '';
  return { file: m.file, d, id: m.id ?? null, plate: false, warn: no ? `It ${lateWhy(no)}.`.replace('It scheduled, but ', 'It’s scheduled, but ') + (unfit && ` ${unfit[0].toUpperCase()}${unfit.slice(1)}.`) : '', text: m.asking ? 'It needs a clear plate.' : timed(d) ? `Starts at ${timeText(startOf(d, until(d)))} if the printer is free then.` : no === ODD ? (ours() ? 'Dockside can’t check its tools, so it cancels this print shortly before its time. Cancel it now, then schedule it again.' : 'Dockside can’t check its tools before it starts. Check them yourself, or cancel it and schedule it again.') : d ? 'Its start time isn’t known here.' : !s.plate || s.plate.unread ? 'Dockside couldn’t read its start time yet.' : 'Scheduled outside Dockside, so its start time isn’t known here.' };
}

// On the page of a print that is over
const row = {};   // (see dueSlot: until somebody has said that the plate is clear)
export function plateRow() {
  // (it was said, and the print that waits for it could not be set then: that is tried again with the same button)
  const bed = s.p.heater_bed?.temperature, once = plateClear(), again = once && !!waiting() && !setting, ok = once && !again;
  // (a print that is over or canceled still parks its tool, and can move the bed and the vent)
  if (!ok && atWork()) return `<div class="plate">${icon('clock', 52)}<span><strong>The printer is still moving</strong><em>Keep your hands out until it stops.</em></span></div>`;
  if (ok || waiting()) row.due = false;
  // (one that is known to be full is taken back until somebody has said that it is clear)
  const due = !ok && s.plate?.unread ? startsSoon() : null, slot = dueSlot(due, row), beside = (clear) => (slot ? `<div>${slot}${clear}</div>` : clear);
  if (due) return `<div class="plate">${icon('warn', 52)}<span><strong>Keep your hands out of the printer</strong><em>${esc(plainName(due.file))} is still scheduled and can start by itself.</em></span>${beside('<i></i>')}</div>`;
  return `<div class="plate ${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'plate', 52)}<span><strong>${ok ? 'The plate is clear' : again ? 'Confirm the plate again' : 'Remove the print from the plate'}</strong><em>${waitText() || (ok && lateText()) || `Bed temperature is ${deg(bed)}.${ok ? ' Ready for the next print.' : bed > 40 ? ' Most prints release more easily once the plate cools.' : ''}`}</em></span>${ok ? '' : beside(btn('Plate is clear', 'plateok', { cls: 'primary', ico: 'check', tag: plateTag(), off: s.running > 0 }))}</div>`;
}
