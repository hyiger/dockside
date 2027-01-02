// The safety rules (app/rules.js), case by case: no browser, no printer.
//   node test/rules.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { motors, handStep, changeStep, byHandFirst, headEmpty, givenUp, offsetsHold, tookOver, chainOf, chainPut, lasting, rollIs, spoolBy, spoolKey, spoolNote, boardSays, sameHeat, sameSpool, whoseHand, HANDOVER, waitsBehind, TAIL, statusIn, finite, tint, heatAfter, changeHeat } from '../app/rules.js';

let bad = 0, n = 0;
const is = (what, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAILED ${what}\n  got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); } };
const NOT_KNOWN = [undefined, null];

// --- the motors: "off" is only what the printer says of both axes
for (const [said, want] of [
  [{ stepper_x: false, stepper_y: false }, 'off'], [{ stepper_x: true, stepper_y: false }, 'on'], [{ stepper_x: false, stepper_y: true }, 'on'], [{ stepper_x: true, stepper_y: true }, 'on'],
  [{ stepper_x: false, stepper_y: false, stepper_x1: true }, 'on'], [{ stepper_x: false, stepper_x1: false, stepper_y: false, stepper_y1: false }, 'off'], [{ stepper_x: false, stepper_y: false, stepper_z: true, extruder: true }, 'off'],
  [{ stepper_x: false }, 'unknown'], [{ stepper_y: false }, 'unknown'], [{ stepper_x: true }, 'on'], [{ stepper_x: null, stepper_y: false }, 'unknown'], [{ stepper_x: 0, stepper_y: 0 }, 'unknown'], [{ stepper_z: false }, 'unknown'], [{}, 'unknown'], [undefined, 'unknown'], [null, 'unknown'],
]) is(`motors ${JSON.stringify(said)}`, motors(said), want);

// --- a hand at a dock: each fact alone takes the "yes" away, wrong as well as not known
const FINE = { live: true, fresh: true, printing: false, waiting: 2, busy: false, working: false, moves: false, motors: 'off' };
is('hand: all is well', handStep(2, FINE), '');
for (const [k, v, want] of [['live', false, 'contact'], ['live', undefined, 'contact'], ['fresh', false, 'quiet'], ['fresh', undefined, 'quiet'], ['moves', true, 'moving'], ['moves', undefined, 'quiet'], ['moves', null, 'quiet'], ['printing', true, 'print'], ['printing', undefined, 'job'], ['printing', null, 'job'], ['waiting', null, 'other'], ['waiting', undefined, 'other'], ['waiting', 3, 'other'], ['waiting', 0, 'other'],
  ['busy', true, 'moving'], ['busy', undefined, 'moving'], ['working', true, 'moving'], ['working', undefined, 'moving'], ['motors', 'on', 'on'], ['motors', 'unknown', 'motors'], ['motors', undefined, 'motors']]) is(`hand: ${k} ${v}`, handStep(2, { ...FINE, [k]: v }), want);
is('hand: dock 0 is one', handStep(0, { ...FINE, waiting: 0 }), '');
// every combination: "yes" for that one only
let yes = 0; for (const live of [true, false]) for (const fresh of [true, false]) for (const moves of [true, false, null]) for (const printing of [true, false, undefined]) for (const waiting of [2, 3, null]) for (const busy of [true, false, undefined]) for (const working of [true, false]) for (const m of ['on', 'off', 'unknown']) if (handStep(2, { live, fresh, moves, printing, waiting, busy, working, motors: m }) === '') yes++;
is('hand: one combination of 1944', yes, 1);
// (whose hand it is: every value of each fact, and only with all of them right it is this screen's)
{
  const OURS = { dock: 2, note: { dock: 2, by: 'a' }, me: 'a', fresh: true, since: null }, of = (o) => whoseHand({ ...OURS, ...o });
  is('whose: begun here', of({}), ''); is('whose: dock 0', of({ dock: 0, note: { dock: 0, by: 'a' } }), ''); is('whose: the setup', of({ dock: 'setup', note: { dock: 'setup', by: 'a' } }), '');
  for (const [what, o, want] of [['nobody has noted it', { note: null }, 'theirs'], ['another screen', { note: { dock: 2, by: 'b' } }, 'theirs'], ['another dock', { note: { dock: 5, by: 'a' } }, 'theirs'], ['a dock of the setup', { note: { dock: 'setup', by: 'a' } }, 'theirs'], ['not begun here', { me: null }, 'theirs'], ['neither has a name', { me: null, note: { dock: 2, by: null } }, 'theirs'], ['nor a note', { me: undefined, note: { dock: 2 } }, 'theirs'],
    ['not read', { fresh: false }, 'unread'], ['nothing said of that', { fresh: undefined }, 'unread'], ['just taken over', { since: 0 }, 'soon'], ['a moment too early', { since: HANDOVER - 1 }, 'soon'], ['a clock that went back', { since: -9000 }, 'soon'], ['no time', { since: NaN }, 'soon'], ['long enough ago', { since: HANDOVER }, '']]) is(`whose: ${what}`, of(o), want);
  is('whose: the wait is longer than an answer counts', HANDOVER > 2 * 1500, true);
}
is('hand: about no dock', [handStep(undefined, { ...FINE, waiting: null }), handStep(undefined, { ...FINE, waiting: undefined, moves: true })].join(), ',moving');
// (nothing that moves the head is sent behind a command that runs.  Only what is tapped several times in a row may go out in the
// half second in which the printer still says "Printing" after the last of those)
{
  const REST = { mine: false, busy: false, working: false, moves: false, since: null }, of = (o) => waitsBehind({ ...REST, ...o });
  is('behind: at rest', of({}), false); is('behind: at rest, after an arrow', of({ since: 100 }), false); is('behind: a hand that moves the head is no command', of({ moves: true }), false);
  for (const [what, o] of [['a command of this screen', { mine: true }], ['the changer', { busy: true }], ['a command of another screen', { working: true }], ['the same, long after an arrow', { working: true, since: TAIL }], ['the same, and the head moves', { working: true, since: 100, moves: true }], ['the same, and nobody says whether it does', { working: true, since: 100, moves: null }], ['the same, with a clock that was set back', { working: true, since: -9000 }], ['an arrow that is under way itself', { mine: true, working: true, since: 100 }], ['the changer, right after an arrow', { busy: true, working: true, since: 100 }]]) is(`behind: ${what}`, of(o), true);
  is('behind: the end of an arrow', of({ working: true, since: 100 }), false);
  for (const x of NOT_KNOWN) is(`behind: what is not known (${x}) is no rest`, ['mine', 'busy', 'working'].map((k) => [of({ [k]: x }), of({ [k]: x, since: 100 })]).flat(), Array(6).fill(true));
}

// --- what a hand has to do first
const FREE = { waiting: null, dock: null, homed: false, aside: false, screws: false, tools: true, read: true };
is('first: nothing', byHandFirst(FREE), '');
for (const [o, want] of [
  [{ waiting: 0 }, 'measuring'], [{ waiting: 5, homed: true }, 'measuring'], [{ dock: 0 }, 'dock'], [{ dock: 7 }, 'dock'], [{ dock: 7, homed: true }, ''], [{ dock: 7, homed: undefined }, 'dock'],
  [{ aside: true }, 'setup'], [{ aside: true, homed: true }, ''], [{ screws: true }, 'screws'], [{ screws: true, homed: true }, 'screws'], [{ screws: true, tools: false }, ''], [{ dock: 1, aside: true, screws: true }, 'dock'],
  [{ tight: true }, 'tight'], [{ tight: true, homed: true }, 'tight'], [{ tight: true, tools: false }, ''], [{ tight: true, screws: true }, 'screws'], [{ tight: true, dock: 2 }, 'dock'], [{ tight: true, read: false }, 'tight'], [{ tight: true, read: false, tools: false }, 'record'],
  [{ noted: false }, 'unsure'], [{ noted: false, homed: true }, 'unsure'], [{ noted: false, tools: false }, ''], [{ noted: false, read: false }, 'record'], [{ noted: false, read: false, homed: true }, 'unsure'], [{ noted: false, tight: true }, 'tight'],
  [{ nozzle: true, print: true }, 'nozzle'], [{ nozzle: true, print: true, homed: true }, 'nozzle'], [{ nozzle: true, print: true, dock: 3, told: true }, 'nozzle'], [{ nozzle: true, print: true, waiting: 1 }, 'measuring'], [{ nozzle: true }, ''], [{ nozzle: true, homed: true }, ''], [{ nozzle: true, dock: 3 }, 'dock'], [{ print: true }, ''],
  [{ nozzle: true, print: true, tight: true }, 'nozzle'], [{ nozzle: true, tight: true }, 'tight'],
  [{ read: false }, 'record'], [{ read: false, homed: true }, ''], [{ read: false, dock: 3 }, 'dock'], [{ waiting: 1, dock: 1, read: false }, 'measuring'],
]) is(`first: ${JSON.stringify(o)}`, byHandFirst({ ...FREE, ...o }), want);

// --- an empty printhead, before a dock is measured
for (const [said, want] of [[{ tool: -1, state: 'ready' }, ''], [{ tool: -1, state: 'unchecked' }, ''], [{ tool: -1 }, ''], [{ tool: 0, state: 'ready' }, 'tool'], [{ tool: 7 }, 'tool'], [{ tool: -1, state: 'unknown_nozzle' }, 'nozzle'], [{ tool: 3, state: 'unknown_nozzle' }, 'nozzle'],
  [{ tool: null, state: 'ready' }, 'unread'], [{ state: 'ready' }, 'unread'], [{ tool: '-1' }, 'unread'], [{}, 'unread'], [undefined, 'unread']]) is(`empty head: ${JSON.stringify(said)}`, headEmpty(said), want);

// --- a dock that was given up, for a print that is due
const UP = { waiting: null, dock: 2, homed: false, working: false, printing: false };
is('given up', givenUp(UP), true); is('given up: dock 0', givenUp({ ...UP, dock: 0 }), true);
for (const o of [{ dock: null }, { waiting: 2 }, { homed: true }, { homed: undefined }, { working: true }, { working: undefined }, { printing: true }, { printing: undefined }]) is(`not given up: ${JSON.stringify(o)}`, givenUp({ ...UP, ...o }), false);

// --- offsets that are not measured
for (const p of ['error', 'warn', 'off', 'none', 'reading', 'failed', undefined, null, 'something new']) is(`measured offsets, ${p}`, offsetsHold(false, p), '');
for (const [p, want] of [['error', 'stale'], ['warn', ''], ['off', ''], ['none', ''], ['reading', 'reading'], ['failed', 'failed'], [undefined, 'reading'], [null, 'reading'], ['something new', 'reading']]) is(`offsets not measured, ${p}`, offsetsHold(true, p), want);

// --- a tool that took over
const FOUR = [0, 1, 2, 3];
for (const [what, o, want] of [
  ['nothing happened', { set: FOUR, now: FOUR, joins: [], count: 0 }, true], ['nothing happened, and it is another one', { set: FOUR, now: [1, 0, 2, 3], joins: [[0, 1]], count: 0 }, false],
  ['T1 for T0', { set: FOUR, now: [1, -1, 2, 3], joins: [[0, 1]], count: 1 }, true], ['T1 for T0, and none is null', { set: FOUR, now: [1, null, 2, 3], joins: [[0, 1]], count: 1 }, true], ['T0 for T1', { set: FOUR, now: [-1, 0, 2, 3], joins: [[1, 0]], count: 1 }, true],
  ['the other way round', { set: FOUR, now: [1, 0, 2, 3], joins: [[0, 1]], count: 1 }, false], ['no such join', { set: FOUR, now: [1, -1, 2, 3], joins: [[2, 3]], count: 1 }, false], ['no joins', { set: FOUR, now: [1, -1, 2, 3], joins: [], count: 1 }, false],
  ['of a mapping', { set: [2, 1, 0, 3], now: [3, 1, 0, -1], joins: [[2, 3]], count: 1 }, true], ['one after the other', { set: FOUR, now: [2, -1, -1, 3], joins: [[0, 1], [1, 2]], count: 2 }, true], ['two tools, in any order', { set: FOUR, now: [2, 3, -1, -1], joins: [[0, 2], [1, 3]], count: 2 }, true],
  ['one of two', { set: FOUR, now: [0, 3, 2, -1], joins: [[0, 2], [1, 3]], count: 1 }, true], ['more were counted than there are', { set: FOUR, now: [1, -1, 2, 3], joins: [[0, 1]], count: 2 }, false],
  ['and somebody changed it, too', { set: FOUR, now: [1, -1, 3, 2], joins: [[0, 1]], count: 1 }, false], ['reset', { set: [1, 0, 2, 3], now: FOUR, joins: [[1, 2]], count: 1 }, false],
  ['not counted', { set: FOUR, now: [1, -1, 2, 3], joins: [[0, 1]], count: undefined }, false], ['counted back', { set: FOUR, now: [1, -1, 2, 3], joins: [[0, 1]], count: -1 }, false], ['not told', { set: FOUR, now: undefined, joins: [[0, 1]], count: 1 }, false], ['cut short', { set: FOUR, now: [1, -1], joins: [[0, 1]], count: 1 }, false], ['joins not told', { set: FOUR, now: [1, -1, 2, 3], joins: undefined, count: 1 }, false],
]) is(`took over: ${what}`, tookOver(o), want);
is('took over: eight tools, all of them', tookOver({ set: [0, 1, 2, 3, 4, 5, 6, 7], now: [7, -1, -1, -1, -1, -1, -1, -1], joins: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]], count: 7 }), true);

// --- an order of backup spools
for (const [join, n, want] of [[{}, 0, []], [undefined, 0, []], [{ 0: 2 }, 0, [2]], [{ 0: 2, 2: 1 }, 0, [2, 1]], [{ 0: 2, 2: 1 }, 2, [1]], [{ 0: 2, 2: 1 }, 1, []], [{ 3: 0, 0: 1 }, 3, [0, 1]], [{ 0: 1, 1: 0 }, 0, [1]], [{ 0: 1, 1: 2, 2: 1 }, 0, [1, 2]], [{ 0: 0 }, 0, []], [{ 0: null }, 0, []]]) is(`order after T${n} in ${JSON.stringify(join)}`, chainOf(join, n), want);
for (const [what, join, i, t, want] of [
  ['the first one', {}, 0, 2, { 0: 2 }], ['another first one', { 0: 2 }, 0, 1, { 0: 1 }], ['one after it', { 0: 2 }, 1, 1, { 0: 2, 2: 1 }], ['nobody after it', { 0: 2, 2: 1 }, 1, -1, { 0: 2 }], ['nobody at all', { 0: 2, 2: 1 }, 0, -1, {}],
  ['the second one first: they change places', { 0: 2, 2: 1 }, 0, 1, { 0: 1, 1: 2 }], ['the last of three first', { 0: 1, 1: 2, 2: 3 }, 0, 3, { 0: 3, 3: 2, 2: 1 }], ['another one in the middle, and the last one stays', { 0: 1, 1: 2, 2: 3 }, 1, 4, { 0: 1, 1: 4, 4: 3 }], ['the same again', { 0: 2, 2: 1 }, 0, 2, { 0: 2, 2: 1 }],
  ['one that comes before: no loop', { 0: 2, 2: 1 }, 2, 2, { 0: 2, 2: 1 }], ['the tool itself: no loop', { 0: 2 }, 1, 0, { 0: 2 }], ['behind a gap', {}, 1, 2, {}], ['the order of another tool stays', { 0: 2, 2: 1, 5: 6 }, 0, 3, { 0: 3, 3: 1, 5: 6 }],
]) { const was = JSON.stringify(join); is(`place ${i} is T${t}: ${what}`, chainPut(join, 0, i, t), want); is(`... and what there was is left alone (${what})`, JSON.stringify(join), was); }
// (whatever is pressed, in any order: each tool has one place at most, and the order never comes back to where it was)
{ let join = {}, seed = 7, wrong = 0; const any = (k) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  for (let i = 0; i < 4000; i++) { join = chainPut(join, 0, any(8), any(9) - 1); const l = chainOf(join, 0); if (new Set([0, ...l]).size !== l.length + 1 || Object.keys(join).length !== l.length || l.length > 7) wrong++; }
  is('4000 random presses: one order, no loops', wrong, 0); }
const sp = (n, left, o = {}) => ({ n, left, ...o });
for (const [what, need, list, want] of [
  ['one is enough', 9, [sp(0, 12)], { have: 12, ends: 0, unknown: null }], ['one is not', 9, [sp(0, 6)], { have: 6, ends: null, unknown: null }], ['two are', 9, [sp(0, 6), sp(2, 3)], { have: 9, ends: 2, unknown: null }], ['only three are', 9, [sp(0, 6), sp(2, 2), sp(1, 2)], { have: 10, ends: 1, unknown: null }],
  ['three are not', 9, [sp(0, 6), sp(2, 1), sp(1, 1)], { have: 8, ends: null, unknown: null }], ['one behind the end', 9, [sp(0, 6), sp(2, 5), sp(1, 100)], { have: 111, ends: 2, unknown: null }], ['one behind the end, not known', 9, [sp(0, 6), sp(2, 5), sp(1, null)], { have: 11, ends: 2, unknown: null }],
  ['not known in the middle', 9, [sp(0, 6), sp(2, null), sp(1, 100)], { have: 106, ends: null, unknown: 2 }], ['the first is not known', 9, [sp(0, null), sp(2, 100)], { have: 100, ends: null, unknown: 0 }], ['one that is gone has nothing', 9, [sp(0, 6), sp(2, null, { gone: true }), sp(1, 4)], { have: 10, ends: 1, unknown: null, gone: 2 }],
  ['one roll in two tools', 9, [sp(0, 6, { roll: 'a' }), sp(2, 6, { roll: 'a' })], { have: 6, ends: null, unknown: null }], ['... and another one', 9, [sp(0, 6, { roll: 'a' }), sp(2, 6, { roll: 'a' }), sp(1, 3, { roll: 'b' })], { have: 9, ends: 1, unknown: null }], ['two without a number are two', 9, [sp(0, 6), sp(2, 6)], { have: 12, ends: 2, unknown: null }], ['none', 9, [], { have: 0, ends: null, unknown: null }],
  ['one that is gone, and not enough', 9, [sp(0, 6), sp(2, null, { gone: true })], { have: 6, ends: null, unknown: null, gone: 2 }], ['one that is gone behind the end', 9, [sp(0, 9), sp(2, null, { gone: true })], { have: 9, ends: 0, unknown: null }],
]) is(`filament: ${what}`, lasting(need, list), { have: want.have, ends: want.ends, unknown: want.unknown, gone: want.gone ?? null });

// --- whose roll it is
for (const [o, want] of [[{ read: true, others: [] }, 'free'], [{ read: true, others: [3] }, 'taken'], [{ read: false, others: [3] }, 'unknown'], [{ read: false, others: [] }, 'unknown'], [{ read: undefined, others: [] }, 'unknown']]) is(`roll ${JSON.stringify(o)}`, rollIs(o), want);

// --- which spool a tool has: the record of the screens, or what the printer keeps
{
  const none = { vendor: null, name: null, color: null, filament_id: null, spool_id: null }, red = { vendor: 'Example', name: 'Old Red', color: '#aa0000', filament_id: '', spool_id: '' }, green = { ...none, vendor: 'Example', name: 'Green', color: '#00aa00', filament_id: 'f', spool_id: 's' };
  for (const [what, o, want] of [
    ['nobody has one', { record: null, there: none }, 'record'], ['a printer that keeps none', { record: red, there: undefined }, 'record'], ['only the record', { record: red, there: none }, 'record'], ['only the printer', { record: null, there: green }, 'printer'],
    ['both the same', { record: red, there: { ...none, ...red, filament_id: null, spool_id: null } }, 'record'], ['the printer has another one', { record: red, there: green }, 'printer'], ['... the one from before the record', { record: red, there: green, before: spoolNote(green) }, 'record'], ['... another one than before the record', { record: red, there: green, before: spoolNote(red) }, 'printer'],
    ['the same one as before, and nothing was set since', { record: red, there: { ...green, changes: 4 }, before: spoolNote({ ...green, changes: 4 }) }, 'record'], ['... set there once more since', { record: red, there: { ...green, changes: 6 }, before: spoolNote({ ...green, changes: 4 }) }, 'printer'], ['... and Klipper has started since', { record: red, there: { ...green, changes: 0 }, before: spoolNote({ ...green, changes: 4 }) }, 'record'], ['... and it was set after that start', { record: red, there: { ...green, changes: 1 }, before: spoolNote({ ...green, changes: 4 }) }, 'printer'],
    ['the printer was not told of the roll', { record: green, there: { ...green, filament_id: null, spool_id: null } }, 'record'], ['the printer has forgotten it since', { record: green, there: { ...none, changes: 6 }, before: spoolNote({ ...red, changes: 4 }) }, 'printer'], ['... from none before', { record: green, there: { ...none, changes: 6 }, before: spoolNote({ ...none, changes: 4 }) }, 'printer'], ['the printer never took it', { record: green, there: { ...none, changes: 4 }, before: spoolNote({ ...none, changes: 4 }) }, 'record'], ['... and nobody knows whether', { record: green, there: { ...none, changes: 4 } }, 'record'],
    ['the same without its roll, said there since', { record: green, there: { ...green, spool_id: null, changes: 6 }, before: spoolNote({ ...none, changes: 4 }) }, 'printer'], ['forgotten here, and not there', { record: null, there: { ...green, changes: 4 }, before: spoolNote({ ...green, changes: 4 }) }, 'record'], ['... and set there once more since', { record: null, there: { ...green, changes: 6 }, before: spoolNote({ ...green, changes: 4 }) }, 'printer'],
    ['only the printer knows the roll', { record: { ...green, spool_id: '' }, there: green }, 'printer'], ['another roll of the same', { record: green, there: { ...green, spool_id: 'other' } }, 'printer'],
    // took: it has taken the one of the record, and keeps it over a restart.  So it was told something else if it has none, whatever it counts
    ['taken there, and there still', { record: red, there: { ...none, ...red, filament_id: null, spool_id: null, changes: 0 }, before: { ...spoolNote({ ...none, changes: 1 }), took: true } }, 'record'], ['taken there, and forgotten: the count is by chance the same after a restart', { record: red, there: { ...none, changes: 1 }, before: { ...spoolNote({ ...none, changes: 1 }), took: true } }, 'printer'],
    ['... forgotten, and Klipper has started since', { record: red, there: { ...none, changes: 0 }, before: { ...spoolNote({ ...none, changes: 1 }), took: true } }, 'printer'], ['... by a printer that does not count: as before', { record: red, there: none, before: { spool: '', took: true } }, 'record'], ['... never taken there', { record: red, there: { ...none, changes: 0 }, before: spoolNote({ ...none, changes: 1 }) }, 'record'],
    ['taken there, and the one from before set once more', { record: red, there: { ...green, changes: 0 }, before: { ...spoolNote({ ...green, changes: 4 }), took: true } }, 'printer'], ['taken there, and another one is on its way', { record: red, there: { ...none, changes: 0 }, before: { spool: '', took: true }, ours: true }, 'record'],
    ['said here, and on its way there', { record: red, there: green, ours: true }, 'record'], ['forgotten here, and on its way there', { record: null, there: green, ours: true }, 'record'],
  ]) is(`spool: ${what}`, spoolBy(o), want);
  is('the key of no spool', [spoolKey(null), spoolKey(undefined), spoolKey(none)], ['', '', '']); is('the key of a spool goes by its fields only', spoolKey({ material: 'PLA', changes: 3, ...green }), spoolKey(green)); is('what is noted of no spool', [spoolNote({ ...none, changes: 3 }), spoolNote(none), spoolNote(undefined)], [{ spool: '', changes: 3 }, { spool: '' }, null]);
}

// --- has a tool still what it had when a print was scheduled (hyiger/dockside#307)
{
  const of = (o) => ({ type: 'PLA', id: '', roll: '', look: '', ...o }), one = of({ id: 'db a', roll: '1', look: 'x' }), bare = of({ id: 'db a', look: 'x' }), own = of({ look: 'x' }), none = of({});
  for (const [what, was, is_, want] of [
    ['the same', one, one, ''], ['the same roll under another name', one, { ...one, look: 'y' }, ''], ['another roll of it', one, { ...one, roll: '2' }, 'spool'], ['the roll is gone', one, bare, 'lost'], ['all of it is gone', one, none, 'lost'],
    ['a filament without a roll, and all of it is gone', bare, none, 'lost'], ['only its look was known, and it is gone', own, none, 'lost'], ['named later', none, one, ''], ['its look was named later', none, own, ''], ['its roll was named later', bare, one, ''],
    ['the same roll, entered under another filament', one, of({ id: 'db b', roll: '1', look: 'z' }), ''], ['another filament', one, of({ id: 'db b', look: 'q' }), 'other'], ['another filament, with its roll', one, of({ id: 'db b', roll: '2', look: 'q' }), 'other'],
    ['another look, of nothing in a database', own, of({ look: 'y' }), 'other'], ['another material', one, of({ ...one, type: 'PETG' }), 'other'], ['an empty tool', one, null, 'other'], ['nothing was noted of it', null, one, 'other'], ['nobody ever knew', none, none, ''],
    ['its entry is gone, and it looks the same', bare, own, ''], ['its entry is gone, and it looks different', bare, of({ look: 'y' }), 'other'], ['its roll and entry are gone, and it looks the same', one, own, 'lost'], ['a note of an older Dockside, without some of it', { type: 'PLA' }, { type: 'PLA', look: 'x' }, ''],
  ]) is(`the filament of a scheduled print: ${what}`, sameSpool(was, is_), want);
}

// --- of when a reading is
for (const [st, want] of [['ok', 'now'], ['no_answer', 'last'], ['startup_only', 'start'], [undefined, 'now']]) is(`board ${st}`, boardSays(st), want);
for (const [x, o, want] of [[{ n: 3, target: 210 }, { n: 3, target: 210 }, true], [{ n: 3, target: 210 }, { n: 5, target: 210 }, false], [{ n: 3, target: 210 }, { n: 3, target: 235 }, false], [{ n: 3, target: 0 }, { n: 3, target: 210 }, false], [{ n: 3, target: null }, { n: 3, target: undefined }, true], [{ n: -1, target: 0 }, { n: -1, target: 0 }, true]]) is(`heat ${JSON.stringify([x, o])}`, sameHeat(x, o), want);

// --- a tool change of a print that failed: may a hand go in?
const DUE = { live: true, fresh: true, same: true, busy: false, working: false, moves: false, heater: 0, push: true, motors: 'off' };
is('change: all is well', changeStep(DUE), '');
for (const [k, v, want] of [['live', false, 'contact'], ['live', undefined, 'contact'], ['fresh', false, 'quiet'], ['fresh', undefined, 'quiet'], ['same', false, 'other'], ['same', undefined, 'other'], ['busy', true, 'moving'], ['busy', undefined, 'moving'], ['working', true, 'moving'], ['working', undefined, 'moving'], ['moves', true, 'moving'], ['moves', null, 'quiet'], ['moves', undefined, 'quiet'],
  ['heater', 215, 'hot'], ['heater', null, 'heat'], ['heater', undefined, 'heat'], ['motors', 'on', 'on'], ['motors', 'unknown', 'motors'], ['motors', undefined, 'motors']]) is(`change: ${k} ${v}`, changeStep({ ...DUE, [k]: v }), want);
is('change: nothing to push', ['on', 'off', 'unknown', undefined].map((m) => changeStep({ ...DUE, push: false, motors: m })).join(), ',,,');
is('change: the heat comes before the motors', changeStep({ ...DUE, heater: 215, motors: 'on' }), 'hot');
let may = 0; for (const live of [true, false]) for (const fresh of [true, false]) for (const same of [true, false]) for (const busy of [true, false, undefined]) for (const working of [true, false, undefined]) for (const moves of [true, false, null]) for (const heater of [0, 215, null]) for (const m of ['on', 'off', 'unknown']) if (changeStep({ live, fresh, same, busy, working, moves, heater, push: true, motors: m }) === '') may++;
is('change: one single state of all lets somebody push the head', may, 1);
for (const x of NOT_KNOWN) is(`change: nothing is known (${x})`, changeStep({ live: x, fresh: x, same: x, busy: x, working: x, moves: x, heater: x, push: true, motors: x }) !== '', true);
for (const x of NOT_KNOWN) is(`nothing is known (${x}): nobody puts a hand in`, handStep(2, { live: x, fresh: x, moves: x, printing: x, waiting: x, busy: x, working: x, motors: x }) !== '', true);
// --- what others have said: nothing of the status can begin an element or end an attribute, and names stay to the letter
const M = '"><i class="mark"></i>', L = '”›‹i class=”mark”›‹/i›';
is('status: text where a number or a word belongs', statusIn({ indx_toolchanger: { tool: M, head_in_dock: M, stats: { changes: M, lost_nozzles: 0 }, docks: [[M, 1], null] }, print_stats: { info: { current_layer: M, total_layer: 90 } }, 'gcode_macro COLD_PULL': { tool: M }, new_module: { says: M } }),
  { indx_toolchanger: { tool: L, head_in_dock: L, stats: { changes: L, lost_nozzles: 0 }, docks: [[L, 1], null] }, print_stats: { info: { current_layer: L, total_layer: 90 } }, 'gcode_macro COLD_PULL': { tool: L }, new_module: { says: L } });
// (what is a name or a message there is compared, and said to the printer again)
for (const st of [{ exclude_object: { objects: [{ name: M }], excluded_objects: [M], current_object: M } }, { print_stats: { filename: M, message: M } }, { display_status: { message: M } }, { filaments: { loaded: [M], slots: [{ name: M }] } }, { save_variables: { variables: { fil_spool0: { name: M } } } }, { 'gcode_macro PRINT_AFTER': { file: M } }, { 'gcode_macro LOAD_FILAMENT': { material: M, spool: { name: M } } },
  // and what it says as a rule is not touched at all
  { indx_toolchanger: { tool: -1, state: 'ready', targets: [0, 215.5], notice: null, print_active: false, change_due: { tool: 2, number: 1 } }, toolhead: { homed_axes: 'xyz' }, empty: {} }]) is(`status: ${Object.keys(st)[0]} as it is`, statusIn(st), st);
is('status: none', [statusIn(undefined), statusIn({}), statusIn({ webhooks: null })], [undefined, {}, { webhooks: null }]);
for (const [v, want] of [[0, 0], [-1, -1], [740.5, 740.5], ['740', 740], [' 1e2 ', 100], ['', null], [' ', null], [M, null], ['740 g', null], [Infinity, null], ['1e999', null], [NaN, null], [null, null], [undefined, null], [true, null], [[5], null], [{}, null]]) is(`number: ${JSON.stringify(v)}`, finite(v), want);
for (const [v, want] of [['#FF8000', '#FF8000'], ['#ff8000ff', '#ff8000ff'], ['ff8000', 'ff8000'], ['orange', 'orange'], [' #ff8000 ', '#ff8000'], ['', null], [M, null], ['red;inset:0', null], ['url(x)', null], [null, null], [undefined, null], [7, null]]) is(`color: ${v}`, tint(v), want);
// --- a nozzle temperature that is set in a pause: what Resume does with it.  Nothing that isn't known counts as "it stays"
for (const [x, want] of [[{ pause: '', noted: 215, off: true }, ''], [{ pause: 'PAUSE', noted: 215, off: true }, 'back'], [{ pause: 'PAUSE', noted: 215, off: false }, 'till'], [{ pause: 'PAUSE', noted: 0, off: false }, 'keeps'], [{ pause: 'PAUSE', noted: 0, off: true }, 'unknown'],
  [{ pause: 'M25', noted: 0, off: true }, 'keeps'], [{ pause: 'M25', noted: 215, off: false }, 'least'], ...NOT_KNOWN.flatMap((v) => [[{ pause: 'PAUSE', noted: v, off: false }, 'unknown'], [{ pause: 'PAUSE', noted: 215, off: v }, 'unknown'], [{ pause: 'PAUSE', noted: v, off: v }, 'unknown']])]) is(`heat in a pause: ${JSON.stringify(x)}`, heatAfter(x), want);
// (a filament change that isn't finished comes first.  Only its last moves can be left out, and then nobody can say it)
for (const [x, want] of [[{ change: true }, 'change'], [{ change: true, off: true }, 'change'], [{ change: true, noted: undefined }, 'change'], [{ change: false }, 'unknown'], [{ change: null }, 'till'], [{ change: true, pause: '' }, '']]) is(`heat in a filament change: ${JSON.stringify(x)}`, heatAfter({ pause: 'PAUSE', noted: 215, off: false, ...x }), want);
for (const [x, want] of [[{}, [215, 215]], [{ off: true }, [215, 215]], [{ temp: 235, own: 235 }, [235, 235, 215]], [{ temp: 235, own: 235, off: true }, [235, 215]], [{ own: 205, noted: 205 }, [215, 205]], [{ own: 0, noted: 170, off: true }, [215, 170]], [{ own: 0, noted: 0 }, [215, 215]], [{ own: undefined }, [215, 215]],
  [{ temp: 0 }, []], ...NOT_KNOWN.flatMap((v) => [[{ temp: v }, []], [{ noted: v }, []], [{ off: v }, []]])]) is(`what a filament change goes on at: ${JSON.stringify(x)}`, changeHeat({ temp: 215, own: 215, noted: 215, off: false, ...x }), want);
// --- a button that sends something is on the list for that (SENDS in app/ui.js), or has to be held each time.  A page
// that only looks goes by it: without it the button looks usable there, and a tap ends in an error
{
  const file = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8'), code = [file('app.js'), ...readdirSync(new URL('../app/screens', import.meta.url)).map((f) => file(`screens/${f}`))];
  const listed = new Set([.../const SENDS = new Set\(\[([\s\S]*?)\]\)/.exec(file('ui.js'))[1].matchAll(/'([^']+)'/g)].map((m) => m[1])), SAYS = /\b(gcode|rpc|turnOff|startFlow|unsure|plateFirst|headOut|refusal|acts\.(\w+))\(/g;   // (the last two before that send what they are given.  An action that goes on to another one sends what that one does)
  let seen = 0; const open = [];
  for (const text of code) for (const m of text.matchAll(/^acts\.(\w+) = /gm)) {
    const rest = text.slice(m.index + 1), end = rest.search(/^(acts|export|const|let|function|async|\/\/ ---)/m), name = m[1];
    if (![...(end < 0 ? rest : rest.slice(0, end)).matchAll(SAYS)].some((x) => !x[2] || (x[2] !== name && listed.has(x[2])))) continue;
    seen++; if (listed.has(name)) continue;
    for (const t of code) for (const b of t.matchAll(new RegExp(`(\\bbtn\\([^\\n]{0,160}?, '${name}'|data-act="${name}")([^\\n]{0,160})`, 'g'))) if (!/^(?:(?!\bbtn\().)*(hold: true|data-hold=)/.test(b[2])) open.push(name);
  }
  is('buttons that send something: found in the code', seen > 40, true); is('... and each is on the list, or is held', [...new Set(open)], []);
}
// --- 353: the clock that ages go by (steady in app/store.js): the larger of what the two clocks of the device say, and never back
{
  const own = [Date.now, performance.now]; let wall = 1e12, run = 5000; Date.now = () => wall; performance.now = () => run;
  const { steady } = await import('../app/store.js'), goes = (w, r) => { const was = steady(); wall += w; run += r; return Math.round(steady() - was); };
  is('353: it begins with the time of the device', steady(), 1e12);
  for (const [what, w, r, want] of [['both go on', 1000, 1000, 1000], ['set back by a minute', -60000 + 40, 40, 40], ['... and then as ever', 3000, 3000, 3000], ['set back by a second', -1000 + 10, 10, 10], ['set back by a day, with the next answer a second later', -864e5 + 1000, 1000, 1000],
    ['set forward', 3600e3, 40, 3600e3], ['the screen slept for a minute, and the other clock stood still', 60000, 0, 60000], ['nothing passes', 0, 0, 0]]) is(`353: ${what}`, goes(w, r), want);
  // (each of them is rounded in its own way: that adds up to nothing)
  let sum = 0; for (let i = 0; i < 1000; i++) sum += goes(i % 2 ? 100 : -90, 5); is('353: two clocks that are a little apart, a thousand times', sum, 5000);
  const from = steady(); wall -= 60000; const at = steady(); wall += 45000; is('353: set back, and then asleep for 45 s', [Math.round(at - from), Math.round(steady() - from)], [0, 45000]);
  [Date.now, performance.now] = own;
}
// --- 427: what comes out of the database (app/store.js) is of the kind that it has to be, or counts as not set
{
  const { spoolIn, ownIn, prefsIn, plateIn } = await import('../app/store.js'), FULL = { vendor: 'Acme', type: 'PLA', name: 'Coral', color: '#11aAfF', left: 5, id: 'abc', db: { filament: 'f', spool: 's' }, more: [1] };
  is('427: spool: a complete one is as it was', spoolIn(FULL), FULL); is('427: spool: one that was never weighed', spoolIn({ name: 'Coral', color: '#112233', left: null, vendor: '' }), { name: 'Coral', color: '#112233', left: null, vendor: '' });
  for (const x of [undefined, null, 5, 'Coral', [], {}, [FULL], ...[undefined, null, '', '  ', 5, {}, ['a']].map((name) => ({ ...FULL, name })), ...[undefined, null, '', 'red', '#123', '112233', 112233, ['#112233'], {}].map((color) => ({ ...FULL, color }))]) is(`427: spool: ${JSON.stringify(x)}`, spoolIn(x), null);
  for (const [k, v] of [['vendor', 5], ['type', {}], ['id', 7], ['left', '12'], ['left', NaN], ['db', 'sp-1'], ['db', { spool: 5 }]]) { const { [k]: _, ...rest } = FULL; is(`427: spool: ${k} of another kind`, spoolIn({ ...FULL, [k]: v }), rest); }
  is('427: own: a complete one is as it was', ownIn(FULL), FULL); is('427: own: nothing in it that can be used', ownIn({ type: 5, name: 7, vendor: {}, color: 1, at: 'x', opt: 3 }), { type: '', name: 'No color set', vendor: '', color: '#8d9399' }); for (const x of [null, 5, 'x', []]) is(`427: own: ${JSON.stringify(x)}`, ownIn(x), null);
  is('427: settings: good ones', prefsIn({ bright: 40, sleep: 0, print: 'on', h24: false, autoload: false }), { bright: 40, sleep: 0, print: 'on', h24: false, autoload: false }); is('427: settings: of another kind, and ones that are none', prefsIn({ bright: null, sleep: '10', print: 'x', h24: 1, autoload: null, toString: 1 }), {}); for (const x of [null, 5, 'abc', []]) is(`427: settings: ${JSON.stringify(x)}`, prefsIn(x), {});
  for (const bright of [0, -5, 101, NaN, '50']) is(`427: settings: a light of ${bright}`, prefsIn({ bright }), {});
  const WAIT = { file: 'a.gcode', at: 5 }; is('427: plate: a good one', plateIn({ clear: true, wait: WAIT, due: null, dock: 3 }), { clear: true, wait: WAIT, due: null, dock: 3 }); is('427: plate: not known is not clear', plateIn({ clear: 'yes', wait: 5, due: { file: 3 }, dock: 'x' }), { clear: false, wait: null, due: null, dock: 'x' }); is('427: plate: none', plateIn('abc'), {});
  // (a print that starts later: what it is held against is never left out, as it would start unchecked then)
  const HAS = { 1: { type: 'PLA', id: 'db 7', roll: '9', look: 'Acme|Coral|#11aaff' }, 2: { type: 'PETG', id: '', look: '' } }, NOTE = { file: 'a.gcode', at: 5, by: { id: 3, up: 1.5, time: 2.5 }, id: 4, delay: 60, looked: 7.5, rev: '1:2', need: '1 PLA', seen: ['T1: low filament'], sizes: [.4, .6], has: HAS, plan: { to: [0, 2, 1], join: { 1: 3 }, lost: true, has: HAS } }, due = (o) => plateIn({ due: { ...NOTE, ...o } }).due;
  is('427: a scheduled print: a complete note is as it was', plateIn({ wait: NOTE, due: NOTE, dropped: { ...NOTE, mark: { id: 1, jobs: 2, hosts: 3 }, what: 'was deleted', then: '' } }), { wait: NOTE, due: NOTE, dropped: { ...NOTE, mark: { id: 1, jobs: 2, hosts: 3 }, what: 'was deleted', then: '' } });
  is('427: ... and one of before all of that', plateIn({ due: { file: 'a.gcode', at: 5, rev: 12 }, wait: { file: 'a.gcode', at: null } }), { due: { file: 'a.gcode', at: 5, rev: 12 }, wait: { file: 'a.gcode', at: null } });
  for (const x of [null, 5, 'PLA', [], {}, { type: 5 }, { type: 'PLA', look: 5 }, { type: 'PLA', id: {} }, { type: 'PLA', roll: 9 }]) { is(`427: a scheduled print: what was in T1 is ${JSON.stringify(x)}`, due({ has: { ...HAS, 1: x } }), { ...NOTE, has: { ...HAS, 1: null } }); is(`427: ... in its plan: ${JSON.stringify(x)}`, due({ plan: { ...NOTE.plan, has: { ...HAS, 1: x } } }).plan.has, { ...HAS, 1: null }); }
  for (const x of [null, 5, 'abc', [HAS[1]]]) is(`427: a scheduled print: what was in all of its tools is ${JSON.stringify(x)}`, due({ has: x }), { ...NOTE, has: null });
  for (const x of [5, 'abc', [], {}, { to: 'abcdefgh' }, { to: [0, '1\nM112'] }, { to: [0, -1] }, { to: [0, 1.5] }, { to: [0, 1], join: 5 }, { to: [0, 1], join: { 1: 'x' } }, { to: [0, 1], join: { x: 1 } }, { to: [0, 1], join: [1] }]) { const { to, join } = due({ plan: x }).plan; is(`427: a scheduled print: its tools are ${JSON.stringify(x)}`, [to, join], [null, {}]); }
  for (const [o, want] of [[{ rev: {} }, { rev: '' }], [{ rev: true }, { rev: '' }], [{ rev: null }, { rev: '' }], [{ rev: undefined }, { rev: '' }], [{ rev: 5 }, { rev: 5 }], [{ need: 5 }, { need: 5 }], [{ at: '5' }, { at: null, by: undefined }], [{ at: undefined }, { at: null, by: undefined }], [{ at: '5', by: 'x' }, { at: null, by: undefined }], ...['x', 5, {}, { up: 'x' }, { up: 1, time: 'x' }, { up: 1, id: {} }].map((by) => [{ by }, { by: null }]), [{ by: null }, { by: null }], [{ by: { up: 1 } }, { by: { up: 1 } }],
    ...[['id', 'x'], ['delay', '60'], ['looked', '1 FILE=b'], ['seen', 5], ['seen', 'T1'], ['seen', [5]], ['sizes', 'abc'], ['sizes', ['0.4']], ['sizes', [0]]].map(([k, x]) => [{ [k]: x }, { [k]: undefined }])]) is(`427: a scheduled print: ${JSON.stringify(o)}`, JSON.stringify(due(o), Object.keys({ ...NOTE, up: 1, time: 1, 1: 1, 2: 1, 3: 1, type: 1, roll: 1, look: 1, to: 1, join: 1, lost: 1 })), JSON.stringify({ ...NOTE, ...want }, Object.keys({ ...NOTE, up: 1, time: 1, 1: 1, 2: 1, 3: 1, type: 1, roll: 1, look: 1, to: 1, join: 1, lost: 1 })));
  is('427: a canceled one: its words are of another kind', plateIn({ dropped: { file: 'a.gcode', at: 5, id: 4, mark: 5, what: 5, said: {}, then: [] } }).dropped, { file: 'a.gcode', at: 5, id: 4 });
}

// --- 350: has the printer's computer run on since a print was scheduled, or was it started anew?
{
  const { ranOn } = await import('../app/rules.js');
  // noted 5000 s after it was started, which was at 1000000 s by its time of day, on a screen whose clock says the same.  h: hours, in s
  const h = 3600, by = { id: 'a', on: 5000, up: 1000000000, time: 0 }, at = (up, off = 0, id = 'b') => ({ by, up, time: 1000000 + up + off, id });
  is('350: the same start of Klipper', ranOn(at(6000, 0, 'a')), true); is('350: ... also with a time of day that was put right', ranOn(at(6000, -9 * h, 'a')), true);
  is('350: Klipper was restarted', ranOn(at(6000)), true);
  for (const off of [-10 * h, -2 * h, -61, 61, 300, h]) is(`350: ... and its time of day was put right by ${off} s`, ranOn(at(6000, off)), true);
  is('350: ... by more than it had been on: that can be a new start', ranOn(at(6000, 2 * h)), false);
  is('350: ... but not for a page that has seen the old start of Klipper on this connection', ranOn({ ...at(6000, 2 * h), heard: ['a', 'b'] }), true); is('350: ... and one that has seen another one knows nothing', ranOn({ ...at(6000, 2 * h), heard: ['b'] }), false);
  // started anew 100 s after the note: it has been on for a shorter time than then, or it was started that much later
  is('350: the computer was started anew', ranOn({ by, up: 60, time: 1005000 + 100 + 60, id: 'b' }), false); is('350: ... and has been on for longer than before by now', ranOn({ by, up: 6000, time: 1005000 + 100 + 6000, id: 'b' }), false);
  is('350: ... without a time of day', ranOn({ by, up: 60, id: 'b' }), false); is('350: nobody can say', ranOn({ by, up: 6000, id: 'b' }), null);
  // just started, when it was noted: a minute has to do
  const soon = { id: 'a', on: 20, up: 1000000000, time: 0 }; is('350: noted right after its start', ranOn({ by: soon, up: 100, time: 1000100, id: 'b' }), true); is('350: ... started anew', ranOn({ by: soon, up: 100, time: 1000020 + 90 + 100, id: 'b' }), false);
  // a note of an older version
  const old = { id: 'a', up: 1000000000, time: 0 }; is('350: noted by an older version', ranOn({ by: old, up: 6000, time: 1006000, id: 'b' }), true); is('350: ... and put right by more than a minute', ranOn({ by: old, up: 6000, time: 1006061, id: 'b' }), false);
}

// --- 374: what may still move or heat after the connection was lost, by name.  there: the printer has it, and its page comes back
{
  const { doubtful } = await import('../app/store.js');
  for (const [script, want, there = want] of [['SCREEN_HOME', ['Home']], ['SCREEN_MOVE X=10', ['Move']], ['SCREEN_PICK TOOL=2', ['Pick up T2']], ['_PRINT_CHECK JOB=3 STATE=PAUSE\nINDX_PICK_TOOL TOOL=4', ['Pick up T4']], ['SCREEN_PARK', ['Park nozzle']], ['INDX_PARK_NOZZLE DOCK=1', ['Park nozzle']], ['SCREEN_FEED TOOL=1 LENGTH=-10', []],
    ['_SCREEN_CHECK\nSCREEN_PICK TOOL=1\nM140 S60\nSET_INDX_TOOL_TEMPERATURE TOOL=1 TARGET=215', ['Pick up T1', 'Heat bed to 60 °C', 'Heat T1 to 215 °C']], ['SCREEN_HOME\nBED_MESH_CALIBRATE\nM140 S0', ['Home', 'Calibration']], ['SCREEN_PICK TOOL=0\nINDX_HEATER_SELFTEST', ['Pick up T0', 'Calibration']], ['INDX_DOCK_ACCEPT DOCK=3', ['Measure dock 3']], ['INDX_DOCK_ABORT DOCK=3', []], ['INDX_DOCK_ASIDE DOCK=3', []],
    ['M140 S0', []], ['SET_INDX_TOOL_TEMPERATURE TOOL=1 TARGET=0', []], ['TURN_OFF_HEATERS', []], ['M84', []], ['PAUSE JOB=1', []], ['CANCEL_PRINT JOB=1', []], ['printer.print.pause', []], ['printer.print.cancel', []], ['PRINT_AFTER CANCEL=1', []], ['SET_LED LED=chamber_light WHITE=0.5\nSET_PIN PIN=aux_light VALUE=1', []], ['INDX_RETRY_CHANGE CHANGE=2 ASK=1', []], ['INDX_FILAMENT_SENSOR_CALIBRATE FILAMENT=1', []], ['EXCLUDE_OBJECT NAME=a', []],
    ['_LOAD_FILAMENT_ABORT LOAD=2', []], ['_AUTOLOAD_DISMISS TOOL=1', []], ['LOAD_FILAMENT TOOL=6 FILAMENT=PLA', ['Load'], []], ['UNLOAD_ALL TOOLS=1,2', ['Unload'], []], ['RESUME JOB=1 PAUSE=1', ['Resume'], []], ['printer.print.resume', ['Resume'], []], ['INDX_RETRY_CHANGE CHANGE=2', ['Finish tool change'], []], ['_LOAD_FILAMENT_RUN LOAD=2', ['Answer to a question'], []], ['CALIBRATE_PRINTER', ['Printer setup'], []]]) {
    is(`374: not confirmed: ${script.replace(/\n/g, ' | ')}`, doubtful(script, false), want); is(`374: ... and the printer has it: ${script.replace(/\n/g, ' | ')}`, doubtful(script, true), there);
  }
}
// --- 439: what heats, or starts a print or goes on with one: none of it goes out into a critical chamber.  (the last column: only in a print)
{
  const { heats, noHeat, s } = await import('../app/store.js'), print = (on) => { s.p = { print_stats: { state: on ? 'paused' : 'standby' }, chamber_protection: { state: 'critical', temperature: 70 } }; };
  const YES = ['M104 S215', 'M109 S215', 'M140 S60', 'M190 S60', '_SCREEN_CHECK\nSCREEN_PICK TOOL=1\nM140 S60\nSET_INDX_TOOL_TEMPERATURE TOOL=1 TARGET=215', 'SCREEN_HOME\nM190 S60\nINDX_CLEAN_NOZZLE FOR_PROBING=1\nBED_MESH_CALIBRATE\nM140 S0\nM104 S0', 'SCREEN_PICK TOOL=0\nINDX_HEATER_SELFTEST', 'SCREEN_HOME\nINDX_TOOL_OFFSET_CALIBRATE STALE=1', 'INDX_PA_CALIBRATE',
      'LOAD_FILAMENT TOOL=6 FILAMENT=PLA', 'LOAD_ALL FILAMENT=PLA', 'UNLOAD_FILAMENT TOOL=1', 'UNLOAD_ALL TOOLS=1,2', 'CHANGE_FILAMENT TOOL=1', 'CHANGE_ALL TOOLS=1,2', 'PURGE_FILAMENT TOOL=1', 'M600 JOB=2', 'COLD_PULL TOOL=6', '_COLD_PULL_PICK PULL=1', '_COLD_PULL_FLUSH PULL=1', '_AUTOLOAD_LOAD TOOL=1 FILAMENT=PLA', '_AUTOLOAD_SPOOL TOOL=1 SCAN=3', '_LOAD_FILAMENT_RUN LOAD=2', '_LOAD_FILAMENT_AGAIN LOAD=2', '_PRINT_CHANGE_LOAD CHANGE=1', '_PRINT_CHANGE_PURGE CHANGE=1', '_PRINT_CHANGE_RESUME CHANGE=1', '_CAL_BED_RUN CAL=1', '_CAL_OFFSETS_RUN CAL=1', '_ST_HEAT_RUN',
      'RESUME JOB=1 PAUSE=1', 'SDCARD_PRINT_FILE FILENAME="a.gcode"', 'PRINT_AFTER MINUTES=5 FILE="a.gcode"', '_PRINT_AFTER_CLEAR ID=1', 'printer.print.start', 'printer.print.resume', 'INDX_RETRY_CHANGE CHANGE=2'],
    NO = ['M104 S0', 'M140 S0', 'SET_INDX_TOOL_TEMPERATURE TOOL=1 TARGET=0', 'TURN_OFF_HEATERS', 'PAUSE JOB=1', 'CANCEL_PRINT JOB=1', 'printer.print.pause', 'printer.print.cancel', 'PRINT_AFTER CANCEL=1', 'M84', 'SCREEN_HOME', 'SCREEN_MOVE X=10', 'SCREEN_PARK', 'SCREEN_FEED TOOL=1 LENGTH=-10', 'SET_FAN_SPEED FAN=chamber_fans SPEED=1', 'M106 S255', '_LOAD_FILAMENT_ABORT LOAD=2', '_LOAD_FILAMENT_DONE LOAD=2', '_AUTOLOAD_DISMISS TOOL=1', '_COLD_PULL_ABORT PULL=1', '_COLD_PULL_FINISH PULL=1', '_CAL_STOP', '_CAL_HOME_RUN CAL=1', 'INDX_RETRY_CHANGE CHANGE=2 ASK=1',
      'SCREEN_HOME AXES=XY\nINDX_CLEANER_CALIBRATE', 'SCREEN_HOME\nSHAPER_CALIBRATE', 'INDX_DOCK_ACCEPT DOCK=3', 'INDX_FILAMENT_SENSOR_CALIBRATE FILAMENT=1', 'CALIBRATE_PRINTER', 'EXCLUDE_OBJECT NAME=a', 'CLEAR_FILAMENT TOOL=1', 'FIRMWARE_RESTART'],
    PRINT = ['SCREEN_PICK TOOL=2', 'INDX_PICK_TOOL TOOL=4', '_WASTEBIN_EMPTIED', '_WASTEBIN_GO_ON'];
  for (const [list, alone, inPrint] of [[YES, true, true], [NO, false, false], [PRINT, false, true]]) for (const l of list) for (const on of [false, true]) { print(on); is(`439: ${on ? 'in a print' : 'with no print'}: ${l.replace(/\n/g, ' | ')}`, [heats(l), !!noHeat(l)], Array(2).fill(on ? inPrint : alone)); }
  // what the printer says of the chamber, and what comes of it
  for (const [what, p, want] of [['too hot', { state: 'critical', temperature: 66, recovery_temp: 50 }, 'The chamber is too hot. The printer keeps the heaters off until the chamber is below 50 °C.'], ['... with no word about the end', { state: 'critical', temperature: 66 }, 'The chamber is too hot. The printer keeps the heaters off until the chamber has cooled.'], ['not read', { state: 'critical', temperature: null }, 'The printer can’t read the chamber temperature, so it keeps the heaters off.'], ['warm', { state: 'overheating', temperature: 62 }, undefined], ['not read for a minute', { state: 'overheating', temperature: null }, undefined], ['all right', { state: 'ok', temperature: 30 }, undefined], ['no protection', undefined, undefined]]) { s.p = { 'temperature_sensor chamber': { temperature: 27 }, chamber_protection: p }; is(`439: ${what}`, noHeat()?.text, want); }
  s.p = {};
}
// --- 406: which address the browser refuses, and why.  fails: the constructor throws that, or the attempt ends without having opened (null)
{
  const { Moonraker } = await import('../app/api/moonraker.js'), own = ['location', 'WebSocket', 'setTimeout', 'setInterval'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]), put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  for (const [protocol, host, fails, want, again] of [['http:', '127.0.0.1:71250', 'SyntaxError', 'address', false], ['http:', '127.0.0.1:22', 'SecurityError', 'address', false], ['http:', 'http://192.0.2.7:7125', null, 'address', false], ['http:', '192.0.2.7:7125', null, '', true],
    ['https:', '192.0.2.7:7125', 'SecurityError', 'https', false], ['https:', '192.0.2.7:7125', null, 'https', true], ['https:', '192.0.2.7:71250', 'SyntaxError', 'address', false], ['https:', '127.0.0.1:7125', null, '', true], ['https:', 'localhost:7125', null, '', true], ['https:', '[::1]:7125', null, '', true], ['https:', 'localhost.example:7125', null, 'https', true]]) {
    let tries = 0, closes = 0, last; put('location', { protocol }); put('setInterval', () => 0); put('setTimeout', () => { tries++; }); put('WebSocket', class { constructor() { if (fails) throw Object.assign(new Error('refused'), { name: fails }); last = this; this.readyState = 0; } });
    const m = new Moonraker(host).on('close', () => { closes++; }); m.start(); last?.onclose(); is(`406: ${protocol} ${host} ${fails || 'without an answer'}`, [m.barred, closes, tries > 0], [want, 1, again]);
    if (last) { m.start(); last.onopen(); last.onclose(); is(`406: ${protocol} ${host}, once it has opened`, m.barred, ''); }
  }
  for (const [k, d] of own) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
}
console.log(bad ? `\n${bad} of ${n} failed` : `ok   the safety rules: ${n} cases`);
process.exit(bad ? 1 : 0);
