// The rules that keep hands, tools and prints safe, each of them once, as a function of its facts and of
// nothing else: no page decides them for itself, and test/rules.mjs goes through the cases of each one
// without a browser.  What is not known is null or undefined, and never counts as good.  docs/SAFETY.md
// has them as tables.

// --- filament -------------------------------------------------------------
// Has a tool still what it had when somebody looked at it?  was, is: { type, id, roll, look }, each of them '' or missing
// where nobody has said it (id: which filament, roll: which spool of it, look: its vendor, name and color).  '' it has, or:
//   other  other filament
//   spool  another spool of the same filament
//   lost   which one it was, was known then, and nobody knows it now: it can be the same one, and nothing says so
// What nobody had said then can be said later: that is no change.  Nor is another name of the same filament, or a spool
// that was only entered under another filament
export function sameSpool(was, is) {
  if (!was || !is || was.type !== is.type) return 'other';
  if (was.roll && is.roll && was.roll === is.roll) return '';
  if (was.id && is.id ? was.id !== is.id : was.look && is.look && was.look !== is.look) return 'other';
  if (was.roll && is.roll) return 'spool';
  return was.roll || ((was.id || was.look) && !is.id && !is.look) ? 'lost' : '';
}

// --- hands ---------------------------------------------------------------
// The X and Y motors, by what Klipper says of its steppers ([stepper_x], and a second one of an axis is
// [stepper_x1]).  'on' as soon as one is, 'off' only when it says so of both axes, else 'unknown'
export function motors(steppers) {
  const of = (axis) => Object.entries(steppers || {}).filter(([k]) => new RegExp(`^stepper_${axis}\\d*$`).test(k)).map(([, v]) => v), x = of('x'), y = of('y');
  if ([...x, ...y].includes(true)) return 'on';
  return [x, y].every((l) => l.length && l.every((v) => v === false)) ? 'off' : 'unknown';
}
// May somebody push the head into dock n by hand now, and may that be measured?  '' yes, or why not:
//   contact  the printer is not there         other   it does not wait for this dock (any more)
//   print    a print runs                     moving  something moves, or is about to
//   job      not known whether one runs       on      a motor holds the head
//                                             motors  not known whether one does
//   quiet    it has not said a moment ago that it stands still
// waiting: the dock that the printer waits for (null: none).  busy: the changer.  working: any command
// fresh: it was asked a moment ago, and answered at once.  A printer that says nothing looks the same as one that
// stands still.  moves: the speed that it measures is not 0, whatever its commands say (null: it doesn't say)
// (n undefined: a hand at the head that is about no dock)
export function handStep(n, { live, fresh, printing, waiting, busy, working, moves, motors: m }) {
  if (!live) return 'contact';
  if (fresh !== true) return 'quiet';
  if (printing !== false) return printing ? 'print' : 'job';
  if (n !== undefined && waiting !== n) return 'other';
  if (busy !== false || working !== false || moves === true) return 'moving';
  if (moves !== false) return 'quiet';
  return m === 'off' ? '' : m === 'on' ? 'on' : 'motors';
}
// Whose hand is it?  The printer can't tell its screens apart: while a dock waits for the push, each of them could measure it,
// also one in another room.  So the screen that begins that step notes it in the record of all screens, and only that one
// asks for the push and can measure.  Another one, also the same after it was loaded anew, takes over first, and that is a
// note as well.  Who has it reads the record all the time, and an answer counts for a moment only: so the new one waits
// for longer than that before it asks for a hand or moves anything.  By then the first one has seen it, or can't read it
// and moves nothing either.
//   dock    the dock that waits, or 'setup' for those of the printer's own setup
//   note    { dock, by } of the record
//   me      this screen, where it began that step or took it over, otherwise null
//   fresh   was the record read a moment ago?
//   since   ms since it was taken over here (null: begun here)
// '' it is this screen's, 'theirs', 'soon' (just taken over), 'unread'
export const HANDOVER = 5000;
export function whoseHand({ dock, note = null, me = null, fresh, since = null }) {
  if (fresh !== true) return 'unread';
  if (me === null || note?.by !== me || note.dock !== dock) return 'theirs';
  return since !== null && !(since >= HANDOVER) ? 'soon' : '';
}
// May a hand go in for a tool change of a print that failed?  '' yes, or why not:
//   contact, quiet   as above                    other   it is not known to be about that change (same) any more
//   moving           something moves, or is about to
//   hot, heat        the nozzle heater is on, or not known to be off
//   on, motors       a motor holds the head, or not known whether one does (push: only where the head has to be pushed)
// (the print is paused for it, so that is no reason here.  The heat comes before the motors: it takes the longest)
export function changeStep({ live, fresh, same, busy, working, moves, heater, push, motors: m }) {
  if (!live) return 'contact';
  if (fresh !== true) return 'quiet';
  if (same !== true) return 'other';
  if (busy !== false || working !== false || moves === true) return 'moving';
  if (moves !== false) return 'quiet';
  if (heater !== 0) return heater > 0 ? 'hot' : 'heat';
  return !push || m === 'off' ? '' : m === 'on' ? 'on' : 'motors';
}
// What has to be done by hand before anything here moves the head, or lets it be moved later: a print,
// now or at its time, a tool, a calibration.  '' nothing, or:
//   measuring  the printer waits for a hand at a dock (waiting)
//   nozzle     a nozzle is off the head and not back in its dock, or nobody knows which one the head holds (nozzle):
//              somebody is asked to put it back by hand.  Only for a print (print: does one start by it, now or at
//              its time?), as the tools that are fetched and put away meanwhile are the way out of it
//   dock       the head was put into a dock (dock: the record of all screens), and nothing says it is out
//              (told: the printer keeps that itself, and moves nothing until somebody has told it)
//   setup      the same, by the printer's own setup (aside)
//   screws     the docks are screwed tight: no tool may be fetched or put away (tools: is one?)
//   tight      the same, for docks that were calibrated without that setup (tight: the record of all screens)
//   record     that record can not be read (read: false), and X and Y are not homed
//   unsure     the head is no matter, but whether the screws are tight can not be read (noted: false)
// homed: X and Y, and it lasted.  One that has only begun can fail, with the head where it was
export function byHandFirst({ waiting = null, nozzle = false, print = false, dock = null, told = false, homed, aside, screws, tight, tools = true, read = true, noted = true }) {
  if (waiting !== null) return 'measuring';
  if (print && nozzle) return 'nozzle';
  if (dock !== null && (told || homed !== true)) return 'dock';
  if (homed !== true && aside) return 'setup';
  if (tools && screws) return 'screws';
  if (tools && tight) return 'tight';
  if (homed !== true && read === false) return 'record';
  return tools && noted === false ? 'unsure' : '';
}
// Is the printhead empty?  A dock is measured with an empty one: the printer puts a tool that is in it away first, into a
// dock whose screw somebody has just been asked to tighten for this.  '' it is, or:
//   tool    one is in it (tool: its number, -1: none)
//   nozzle  one that the printer can't name (state)
//   unread  nobody knows
export const headEmpty = ({ tool, state } = {}) => (state === 'unknown_nozzle' ? 'nozzle' : !Number.isInteger(tool) ? 'unread' : tool >= 0 ? 'tool' : '');
// Would a command that moves the head wait behind another one now?  Klipper runs them one after the other, whoever sent
// them, and what it checks of one it checks only when its turn comes.  So the head would move just as the one before has
// ended, and that is when somebody else is asked to reach in.  It isn't sent then.
//   mine     a command of this screen is under way      busy     the changer
//   working  the printer says that commands run (null: it doesn't say).  It goes on saying so for half a second after
//            the last move, and that is no other command where the same button is tapped several times in a row:
//   since    ms since the last tap of an arrow, or of a feed by hand, has ended here (null: this is neither of them.  Less
//            than 0: the clock was set, and nobody knows)
//   moves    the speed that the printer measures is not 0 (null: it doesn't say)
export const TAIL = 1000;
export const waitsBehind = ({ mine, busy, working, moves, since = null }) => mine !== false || busy !== false || (working !== false && !(working === true && moves === false && since !== null && since >= 0 && since < TAIL));
// Has a dock been given up, so that a print which is due would start into it?  Not while the printer waits
// at the dock (it refuses a start by itself then), and not in the middle of something: that may home
export const givenUp = ({ waiting = null, dock = null, homed, working, printing }) => dock !== null && waiting === null && homed === false && working === false && printing === false;

// --- heat ----------------------------------------------------------------
// What does Resume do with a temperature that somebody sets for the nozzle in this pause?  The printer notes the one of the
// moment that it pauses.  If it turns the nozzle off in the pause, for the idle timeout, a heat break fan that stopped or a
// full waste bin, Resume goes back to what was noted, whatever was set since: the same for a pause before the first layer.
// pause: 'PAUSE', 'M25' for one of the file alone or of a computer (what was noted is a lower limit there), or '' for none
// noted: that temperature, 0 for none.  off: did it turn the nozzle off?  change: a filament change of this pause isn't finished: true
// if Resume waits for it, false if Resume or the change can go on, or null for none
//   back   Resume goes back to what was noted        till   it keeps this one, until the printer turns the nozzle off
//   keeps  it keeps this one                         least  it keeps this one, unless what was noted is more
//   unknown  nobody can say it                       ''     there is no pause
//   change  the change goes on first, and at a temperature of its own (changeHeat)
export function heatAfter({ pause, noted, off, change = null }) {
  if (pause === 'M25') return noted > 0 ? 'least' : 'keeps';
  if (!pause) return ''; if (change !== null) return change ? 'change' : 'unknown';
  if (noted == null || off == null || (off && !(noted > 0))) return 'unknown';
  return off ? 'back' : noted > 0 ? 'till' : 'keeps';
}
// A filament change notes as it begins what it heats the nozzle to (temp) and what the print had (own: 0 for one that is too cold to
// extrude).  It goes on at the first, whatever is set since, and leaves the print at its own where that is lower.  Then comes Resume, which
// can go back to what the pause has noted, as above.  [what the change goes on at, what the print can go on at...], [] if nobody can say it
export function changeHeat({ temp, own, noted, off }) {
  if (!(temp > 0) || noted == null || off == null) return [];
  const left = own > 0 && own < temp ? own : temp; return [temp, ...new Set(noted > 0 ? (off ? [noted] : [left, noted]) : [left])];
}

// --- tools ---------------------------------------------------------------
// Offsets that are not measured for the nozzle of a tool.  policy: what the printer does with those,
// 'error', 'warn' or 'off', 'none' (it knows no such thing), or 'reading' and 'failed': not known yet
// '' it prints with them, 'stale' it refuses, 'reading' or 'failed' nobody knows
export const offsetsHold = (stale, policy) => (!stale ? '' : policy === 'error' ? 'stale' : ['warn', 'off', 'none'].includes(policy) ? '' : policy === 'failed' ? 'failed' : 'reading');

// Tools that take over for one another.  set: which tool each tool of the file had when the print was
// sent, now: which it has.  joins: [tool, the one that goes on for it].  count: how many times one has
// taken over since.  Do those explain what there is now?  (as INDX_SPOOL_JOIN of the printer does it: the
// tool of the file gets the other one, and one that had that gets none, -1)
export function tookOver({ set, now, joins, count }) {
  if (!Array.isArray(set) || !Array.isArray(now) || set.length !== now.length || !(count >= 0) || count > 16) return false;
  const key = (l) => l.map((x) => x ?? -1).join(); let can = new Map([[key(set), set.map((x) => x ?? -1)]]);
  for (let i = 0; i < count; i++) {
    const next = new Map();
    for (const l of can.values()) for (const [a, b] of joins || []) { const g = l.indexOf(a); if (g < 0) continue; const to = l.map((x, j) => (j === g ? b : x === b ? -1 : x)); next.set(key(to), to); }
    can = next;
  }
  return can.has(key(now));
}

// --- backup spools --------------------------------------------------------
// join: by tool, the one that goes on when that one is empty.  So several of them are an order: T0, then T2, then T1.
// The tools that go on after tool n, in that order.  (one that comes a second time ends it: there are no loops)
export function chainOf(join, n) { const out = []; for (let x = join?.[n]; x != null && x !== n && !out.includes(x); x = join[x]) out.push(x); return out; }
// The same with tool t at place i after tool n (t < 0: nobody goes on there, and the order ends).  One that comes
// later in it changes places with it, and one that comes before has its place already: nothing changes then
export function chainPut(join, n, i, t) {
  const was = chainOf(join, n), list = [...was], at = list.indexOf(t);
  if (t === n || i > was.length || (at >= 0 && at < i)) return join;
  if (t < 0) list.length = i; else { if (at > i) list[at] = list[i]; list[i] = t; }
  const out = { ...join }; for (const x of [n, ...was]) delete out[x];
  [n, ...list].forEach((x, k, l) => { if (k) out[l[k - 1]] = x; });
  return out;
}
// How far does the filament go?  need: grams, spools: [{ n, left, roll, gone }] in the order that they are used
// (left: null is not known.  A roll that is registered in two tools is there once, and one that is gone counts for nothing)
// have: what is known of them together, ends: the tool that the last gram comes from, or null, and unknown: the
// first one before that of which nobody knows how much is on it.  Neither of them: it is not enough, as far as anybody
// knows (gone: the first one that did not count, before the end)
export function lasting(need, spools) {
  let have = 0, ends = null, unknown = null, lost = null; const rolls = new Set();
  for (const { n, left, roll, gone } of spools) {
    if (gone) { if (ends === null) lost ??= n; continue; }
    if (roll && rolls.has(roll)) continue;
    if (roll) rolls.add(roll);
    if (left == null) { if (ends === null) unknown ??= n; continue; }
    have += left; if (ends === null && unknown === null && have >= need) ends = n;
  }
  return { have, ends, unknown, gone: lost };
}

// --- spools --------------------------------------------------------------
// Whose is a roll that somebody chose for tool n?  read: was the record of all screens read, now and in
// time?  others: the tools that have it by that.  A record that was not read says nothing of the others
// either way: neither that they have it still, nor that they have not
// 'free' it is this tool's, 'taken' another one has it, 'unknown'
export const rollIs = ({ read, others }) => (read !== true ? 'unknown' : others.length ? 'taken' : 'free');
// Which spool does a tool have?  The screens share a record of it, and tell the printer.  The printer keeps
// one too, and can have it from elsewhere: a load at its own screen, a spool held to its reader, the console.
// record, there (the printer's): { vendor, name, color, filament_id, spool_id }, as the printer writes them,
// or null.  before: what the printer had when the record was made, as spoolNote gives it.  ours: what this
// screen says is on its way to the printer, or not kept yet
// 'printer' if it was told something since then that is not the record: another spool, or that it has none.  (An
// id that the printer lacks is no difference as long as nobody knows that anything was said since: it can have been
// told by a screen that sent none.  One that only the printer has is)
const SPOOL_NAMES = ['vendor', 'name', 'color'], SPOOL_IDS = ['filament_id', 'spool_id'];
export const spoolKey = (x) => (x && [...SPOOL_NAMES, ...SPOOL_IDS].some((k) => x[k]) ? JSON.stringify([...SPOOL_NAMES, ...SPOOL_IDS].map((k) => x[k] || null)) : '');
// (the printer counts how often a tool's spool was set or forgotten, from 0 when Klipper starts: another number, and not 0, is
// something that was said since.  So is filament that is back at a sensor that it had left in a print or a load: it may be
// another one.  (Before hyiger/coreone-indx-klipper#590 that was counted as it left.)  A newer one counts every material as well,
// also the same once more.  An older printer does not count, and there the record counts.
// took: the printer has taken the spool of the record and saved it.  It keeps that over a restart, so if it has none now, or the one of
// before once more, it was told so since then, whatever its count is)
export const spoolNote = (x) => (x ? { spool: spoolKey(x), ...(x.changes >= 0 ? { changes: x.changes } : {}) } : null);
export const spoolBy = ({ record, there, before = null, ours = false }) => {
  if (!there || ours) return 'record';
  const is = spoolKey(there), since = there.changes > 0 && before?.changes >= 0 && there.changes !== before.changes, took = there.changes >= 0 && !!before?.took, old = is === before?.spool && !since && !took;
  if (!is) return record && (since || took) ? 'printer' : 'record';
  if (!record) return old ? 'record' : 'printer';
  const agree = SPOOL_NAMES.every((k) => (record[k] || '') === (there[k] || '')) && SPOOL_IDS.every((k) => (there[k] || '') === (record[k] || '') || (!there[k] && !since));
  return agree || old ? 'record' : 'printer';
};

// --- readings ------------------------------------------------------------
// Of when is what the filament sensors say?  state: of the board that reads them all
// 'now', 'last' it does not answer any more, 'start' it was read when Klipper started and never since
export const BOARD = { last: 'No answer from the sensor board. Its last readings are shown.', start: 'Read only when Klipper started. Changes since then aren’t shown.' };
export const boardSays = (state) => (state === 'no_answer' ? 'last' : state === 'startup_only' ? 'start' : 'now');
// Is a sample of the nozzle one of what is shown now: of this tool, and with this target?  (a target that
// is not reported is no other one)
export const sameHeat = (x, { n, target }) => x.n === n && (x.target ?? null) === (target ?? null);

// --- time ----------------------------------------------------------------
// Has the printer's computer run on since a time was noted (by, see clockBy in plate.js), or was it started anew?  Only then its
// clock that nobody sets begins at nothing, and its time of day counts instead.  Started anew, it was started later than the note
// was written: so by its time of day later than before by all that it had been on by then (on, in s).  Anything less, or earlier, is a
// time of day that was put right, by however much, and says nothing.
//   up, time   those two clocks now, in s.  id: which start of Klipper this is.  heard: those that this page has seen without having
//              lost the connection, which no start of that computer leaves standing
// by.on is missing in a note of an older version: there a minute has to do.  null: nobody can say
const SLACK = 60000;
export function ranOn({ by, up, time = null, id = null, heard = [] }) {
  if (by.id != null && (by.id === id || heard.includes(by.id))) return true;
  if (by.on != null && up < by.on - 2) return false;
  if (by.time == null || time == null) return null;
  const later = (time - up) * 1000 - (by.up - by.time);
  return by.on == null ? Math.abs(later) < SLACK : later < Math.max(SLACK, by.on * 1000);
}

// --- what others have said -----------------------------------------------
// The printer's status is numbers, yes or no, and words, and a page writes them as they are.  Nothing sees to it that they are:
// a variable of a macro takes any text, and so may the next version of a module (hyiger/dockside#366).  So what could begin an
// element or end an attribute becomes a character that only looks like it, before any page has it.  The value itself stays,
// and isn't taken for "nothing": a head_in_dock that is no number is still a head in a dock
const LIKE = { '<': '‹', '>': '›', '"': '”' };
export const harmless = (v) => (typeof v === 'string' ? v.replace(/[<>"]/g, (c) => LIKE[c]) : Array.isArray(v) ? v.map((x) => harmless(x))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [harmless(k), harmless(x)])) : v);
// ... but for these: names, messages and what somebody has typed.  They are compared, and said to the printer again, so they
// have to be to the letter, and it is for the page to write them with esc().  (true: all of that object)
const TEXTS = { exclude_object: true, filaments: true, filament_stock: true, save_variables: true, configfile: true, webhooks: ['state_message'], print_stats: ['filename', 'message'], virtual_sdcard: ['file_path'],
  display_status: ['message'], indx_toolchanger: ['notice', 'pause_hint', 'hands_on'], indx_head: ['faults', 'latched_faults'], indx_heater_selftest: ['nozzle_message', 'bed_message'],
  'gcode_macro PRINT_AFTER': ['file'], 'gcode_macro LOAD_FILAMENT': ['material', 'spool'], 'gcode_macro CHANGE_FILAMENT': ['type', 'nozzle'], 'gcode_macro _FILAMENT_QUEUE': ['loads'], 'gcode_macro CALIBRATE_PRINTER': ['names'] };
export const statusIn = (st) => st && Object.fromEntries(Object.entries(st).map(([o, said]) => [o, TEXTS[o] === true || !said ? said : Object.fromEntries(Object.entries(said).map(([k, v]) => [k, TEXTS[o]?.includes(k) ? v : harmless(v)]))]));
// A number, also one that is told as text, or null
export const finite = (v) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };
// A color, by its number or its name, or null.  It goes into a style, where other text could move what it stands on
export const tint = (v) => /^\s*(#?\w+)\s*$/.exec(typeof v === 'string' ? v : '')?.[1] || null;
