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
//   due     { file, at, rev }: the delayed print that this screen has set
//           up, and which version of the file was looked at for it
//   wait    { file, at, rev }: a delayed print that was taken back from the
//           printer, because the last one may still lie there
import { s, gcode, refusal, statusNow, addError, live, setPlate, lookOnly, quote } from '../store.js';
import { set, acts, icon, btn, esc, deg, fname, clock, printing, occupied, macro, toast } from '../ui.js';
import { notAgain } from './files.js';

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
  const d = s.plate.due;
  if (!mapped() || s.p.indx_tool_mapping?.kept || occupied() || lookOnly() || d?.file !== file || d.at - Date.now() > 45000 || Date.now() - putBack < 5000) return;
  putBack = Date.now(); gcode(AS_SLICED);
}

// Before every drawing.  A print has begun, or ended while this screen was
// off: what was said before is not true any more.
let asked = '';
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
  const file = macro('PRINT_AFTER').file;
  if (file) beforeDue(file);
  if (!file) asked = '';
  else if (!s.plate.unread && !occupied() && !plateClear() && asked !== file && !lookOnly()) {
    asked = file; const d = s.plate.due;
    gcode('PRINT_AFTER CANCEL=1').then((ok) => ok && setPlate({ wait: { file, at: d?.file === file ? d.at : null, rev: d?.file === file ? d.rev ?? null : null } }));
  }
}
let setting = false;
acts.plateok = async () => {
  const e = s.era, w = waiting(); setPlate({ clear: true, job: over() ? job() : null, mark: mark() });
  if (!w || setting) return;
  // Its time is over: somebody starts it, or not.  And so it is when the
  // file is not any more what was looked at when it was set.
  const open = (sheet = null) => { setPlate({ wait: null }); set({ view: 'files', file: w.file, sheet }); };
  if (!due(w)) return open();
  setting = true; const why = await notAgain(w).finally(() => { setting = false; });
  if (s.era !== e) return;   // STOP or a stop of the printer meanwhile: it stays waiting
  if (waiting() !== w) return;   // somebody took it back meanwhile
  if (why) return open({ k: 'notset', file: w.file, why });
  if (!due(w)) return open();
  // (it stays waiting here until the printer has it: a refusal can be tried again)
  setting = true; const ok = await later(w.file, w.rev, (w.at - Date.now()) / 60000, w.at, e).finally(() => { setting = false; });
  if (!ok) return;
  // (taken back while the printer was setting it, or the file was sent again: it has to go from there too)
  if (waiting() !== w) { if (await gcode('PRINT_AFTER CANCEL=1') && !waiting()) toast('The scheduled print was canceled'); return; }
  setPlate({ wait: null }); toast(`Scheduled for ${timeText(w.at)}`);
};
// (also at the printer, if it has that print set: one that could not be canceled before, or that is
// being set at this moment)
acts.unwait = () => { const w = waiting(); setPlate({ wait: null }); if (w && macro('PRINT_AFTER').file === w.file) gcode('PRINT_AFTER CANCEL=1'); };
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
export async function later(file, rev, minutes, at = Date.now() + minutes * 60000, e = s.era) {
  if (s.era !== e) return false;   // STOP or a stop of the printer since it was asked
  const { file: had, id: idWas } = macro('PRINT_AFTER');
  // (the mapping second: if a print runs the printer refuses the first
  // line, and that print keeps its tools.  A printer that notes the mapping
  // has noted in that first line what was there, maybe from somebody else:
  // so it notes again, what was looked at here.)
  const secs = Math.max(1, Math.round(minutes * 60));
  const no = await refusal([`PRINT_AFTER FILE=${quote(file)} MINUTES=${Math.floor(secs / 60)}${secs % 60 ? ` SECONDS=${secs % 60}` : ''}`, ...(canMap() ? [AS_SLICED] : []), ...(keeps() ? ['INDX_TOOL_MAPPING KEEP=1'] : [])].join('\n'));
  if (no === null) { setPlate({ due: { file, at, rev } }); return true; }
  if (!live()) return false;
  // The first line sets the print, so a later one that is refused leaves it set, with the tools of
  // somebody else.  What the printer has now says which line it was.
  // (the printer counts them: one that another screen has set since is not this one)
  let id; const armed = () => statusNow({ 'gcode_macro PRINT_AFTER': ['file', 'id'] }).then((r) => { const m = r?.['gcode_macro PRINT_AFTER']; id = m?.id; return m?.file ?? null; }, () => null);
  let has = await armed();
  if (has === file && !had && (idWas == null || id === idWas + 1)) { await refusal('PRINT_AFTER CANCEL=1'); has = await armed(); if (has === '') { addError(`The printer refused to set the tools for it, so the scheduled print was canceled. ${no}`, 'Print wasn’t scheduled'); return false; } }
  if (has === null || has === file) addError(`${file.replace(/\.gcode$/i, '')} may still start by itself, and with the wrong tools. Cancel it on the Home page, or restart Klipper. ${no}`, 'Check the scheduled print');
  else addError(`The printer refused it. ${no}`, 'Print wasn’t scheduled');
  return false;
}
// The delayed print that the printer has, and when, if this screen set it
// (two lines: a long name is cut, and not the time)
export const lateText = () => { const f = macro('PRINT_AFTER').file, d = s.plate?.due; return !f ? '' : `<span class="late"><span>${fname(f)}</span> <span>${macro('PRINT_AFTER').asking ? 'needs a clear plate' : `is scheduled${d?.file === f ? ` for ${timeText(d.at)}` : ''}`}</span></span>`; };
export const waitText = () => { const w = waiting(); return !w ? '' : due(w) ? `${fname(w.file)} is due at ${timeText(w.at)} and needs a clear plate` : `${fname(w.file)} needs a clear plate`; };

// On the page of a print that is over
export function plateRow() {
  const bed = s.p.heater_bed?.temperature, ok = plateClear();
  return `<div class="plate ${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'plate', 52)}<span><strong>${ok ? 'The plate is clear' : 'Remove the print from the plate'}</strong><em>${waitText() || (ok && lateText()) || `Bed temperature is ${deg(bed)}.${ok ? ' Ready for the next print.' : bed > 40 ? ' Most prints release more easily once the plate cools.' : ''}`}</em></span>${ok ? '' : btn('Plate is clear', 'plateok', { cls: 'primary', ico: 'check', off: s.running > 0 })}</div>`;
}
