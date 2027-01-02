// Guided steps.  The macro leads: it works, asks through a prompt, and
// works on.  This page puts each prompt of a known macro into its place
// in the row of steps; a prompt it does not know gets a plain dialog.
import { s, onChange, gcode, forPrint, fanLine, promptLine, sameTool, stillHas, takeError, takeRefusal, refused, pageGone, clearErrors, lastMessage, headed, onLine, setSpool, readSpools, spoolsRead, nameThere, spoolNow, ofPrinter, keyOf, seeNames, unnamed, unsavedSpool, coolAfter, can, renew, addError, lookOnly, toldIn, job, session, asSeen, live, atRest, steady, commandsHeld, noDoubt, notSent, noHeat, consoleRead } from '../store.js';
import { AS_SLICED, canMap, keeps, dueSpools, startsSoon, dueSays, dueFirst, dueBtn, dueSlot } from './plate.js';
import { rollIn, rollText } from './fdb.js';
import { rollIs, spoolKey, tint } from '../rules.js';
import { ui, set, acts, icon, btn, esc, deg, tool, sensed, macro, head, held, printing, occupied, sameAs, toast, heldUp, askHand, handFirst, headFull, atWork, fault, faultText, changeLeft, goOnBtn, handWhy, watchHand, HANDS, messageOf, whose, takeHand, WHOSE, TAKE, inDock, seen, binAsks, justAs, worksOn, waitsNow, stillMoves, onlyAlone, hostJob, WAIT } from '../ui.js';
import { binFill } from './care.js';
import { goesOn } from './setup.js';
import { fanStopped, fanFirst, fansRun } from './home.js';

const STEPS = {
  load: [['pick', 'Pick up the tool'], ['push', 'Insert filament'], ['feed', 'Heat and feed'], ['check', 'Check the color'], ['dock', 'Park the tool']],
  change: [['unload', 'Unload old filament'], ['pull', 'Remove filament'], ['pick', 'Pick up the tool'], ['push', 'Insert new filament'], ['feed', 'Heat and feed'], ['check', 'Check the color'], ['dock', 'Park the tool']],
  unload: [['unload', 'Unload'], ['out', 'Remove filament']],
  purge: [['feed', 'Heat and purge'], ['dock', 'Park the tool']],
  clean: [['feed', 'Purge, cool and wipe'], ['dock', 'Park the tool']],
  m600: [['unload', 'Pause and unload'], ['swap', 'Replace filament'], ['feed', 'Heat and feed'], ['check', 'Check the color'], ['resume', 'Resume printing']],
  cold: [['prep', 'Get ready'], ['tube', 'Remove the PTFE tube'], ['push', 'Insert light-colored PLA'], ['flush', 'Flush'], ['check', 'Check the flow'], ['pack', 'Pack and cool PLA'], ['pull', 'Extract the PLA plug'], ['out', 'Remove the strand'], ['look', 'Inspect the tip']],
};
const TITLE = { load: 'Load', change: 'Change', unload: 'Unload', purge: 'Purge', clean: 'Clean', m600: 'Filament change', cold: 'Cold pull' };
// By the g-code of a prompt's button: which flow, at which step it asks,
// and which step begins when it is pressed
const CMD = {
  _CHANGE_FILAMENT_LOAD: ['change', 'pull', 'pick'], _CHANGE_ALL_LOAD: ['change', 'pull', 'pick'],
  _LOAD_FILAMENT_RUN: ['load', 'push', 'feed'], _LOAD_FILAMENT_DONE: ['load', 'check', 'dock'], _LOAD_FILAMENT_AGAIN: ['load', 'check', 'feed'],
  _PRINT_CHANGE_LOAD: ['m600', 'swap', 'feed'], _PRINT_CHANGE_RESUME: ['m600', 'check', 'resume'], _PRINT_CHANGE_PURGE: ['m600', 'check', 'feed'],
  _COLD_PULL_PICK: ['cold', 'prep', 'tube'], _COLD_PULL_FILAMENT: ['cold', 'tube', 'push'], _COLD_PULL_FLUSH: ['cold', 'push', 'flush'], _COLD_PULL_PURGE: ['cold', 'flush', 'flush'], _COLD_PULL_PACK: ['cold', 'check', 'pack'],
  _COLD_PULL_PULL: ['cold', 'pull', 'pull'], _COLD_PULL_DOCK: ['cold', 'out', 'look'], _COLD_PULL_FINISH: ['cold', 'look', 'look'],
};
const word = (g) => g.trim().split(/\s+/)[0];
const buttons = (p) => [...p.groups.flat(), ...p.footer];
export const known = (p) => p && buttons(p).map((b) => CMD[word(b.gcode)]).find(Boolean);
// The printer's offer to load filament that was pushed into an empty tool: which tool (-1: not one).  It is
// the same one, with its number, when it says which spool was held to the reader since (SCAN=)
const ofScan = (g) => /^_AUTOLOAD_SPOOL\b.*\bSCAN=/i.test(g.trim());
export const offerOf = (p) => { const g = p && buttons(p).find((b) => word(b.gcode).toUpperCase() === '_AUTOLOAD_LOAD' || ofScan(b.gcode))?.gcode, m = g && /\bTOOL=(\d+)/i.exec(g); return m ? +m[1] : -1; };
// Which offer it is.  The printer numbers them (OFFER=, in every button), and refuses an answer to one
// that is over: so the number goes with every answer that is put together here, too.  One without a
// number is told from the next one of the same tool by when it came
const offerNo = (p) => buttons(p).map((b) => /\bOFFER=(\d+)/i.exec(b.gcode)?.[1]).find(Boolean) ?? null;
export const offerIs = (p) => (offerOf(p) < 0 ? '' : `T${offerOf(p)} ${offerNo(p) ?? `at ${p.at}`}`);
export const answerTo = (p) => `TOOL=${offerOf(p)}${offerNo(p) == null ? '' : ` OFFER=${offerNo(p)}`}`;

// (all but the filament change of a print are for a printer that prints nothing, whoever sends the
// print: a review can be open since before it began.  how: see gcode)
// Two people can be at two screens, and a command waits until the printer is done with the one before: what goes into a tool or
// comes out of it is for what the tool had when it was pressed
export const asTheyAre = (tools) => tools.map((n) => stillHas(n, false)).join('');
export async function startFlow(flow, script, how) {
  if (flow.kind !== 'm600' && occupied()) return toast('Print in progress. Nothing was sent.');
  if (noHeat(script)) return toast(noHeat().text); if (flow.kind !== 'm600' && heldUp()) return;   // (all of them fetch a tool, and put it away)
  set({ flow: { ...flow, step: STEPS[flow.kind][0][0], state: 'work', note: '', before: counts() } }); kept = null;
  await follow(script, true, how, flow.kind === 'm600' ? undefined : onlyAlone());
}
// How many loads and changes the printer has counted: the ones that begin now have the next numbers
const counts = () => ({ LOAD: macro('LOAD_FILAMENT').load, CHANGE: macro('CHANGE_FILAMENT').change });
// The connection is lost in the middle of a load or a change, as when a phone goes dark while somebody
// pushes the filament in.  What was chosen for it is kept here and goes on with its own question, when that
// is asked again: the same one by its number, and before it had one, a newer one than there was
//   Which filament change of a print it is: its number, where the printer counts them, and its pause and its print.  All that is
// chosen in one says so (of), and is for that one alone: the same tool can be at its next one when the connection is back
let kept = null;
const changeOf = () => { const m = macro('M600'); return `${job()} ${m.pause ?? ''} ${m.change ?? ''}`; }, ofNow = (x) => !x.of || x.of === changeOf();
export function putAside() {
  const f = ui.flow; if (s.link !== 'up') { if (f && !over()) kept = { ...f, of: f.of ?? changeOf(), ...(f.state === 'ask' && f.shown?.sent && f.shown.then ? { state: 'work', step: f.shown.then } : {}) }; } else if (s.klippy !== 'ready') kept = tube = null;
  ui.flow = null;
}
function sure(f, p, n) {
  return f.kind === 'm600' || Object.entries(numberOf(p, n)).every(([x, no]) => { const k = x.split(' ')[0], from = f.before?.[k]; return f.numbers?.[x] !== undefined ? f.numbers[x] === no : (from === undefined || no > from) && (k !== 'LOAD' || turnOf(f, n)); });
}
// A tool that no load has asked for yet, and the connection was away: is this load the one that was chosen here?  In a
// row its turn comes only when the tools before it are loaded, so a row that was given up meanwhile shows.  And a printer
// that notes the spool of a load has the one that the command had (ids, see filament.js), or none if that had none
const turnOf = (f, n) => { const { spool: x } = macro('LOAD_FILAMENT'); return f.tools.slice(0, f.tools.indexOf(n)).every((m) => !tool(m).empty) && (!x || (x.spool_id || x.filament_id || x.name || '') === (f.ids?.[n] || '')); };
// The connection went while a command ran: nobody knows how far it is, and it goes on.  That is no failure: see putAside
const cut = (ok, f) => !ok && s.link !== 'up' && !['purge', 'clean', 'unload'].includes(f?.kind);
// ... and while the tool was being parked, after somebody has said that the filament came out: no question of it
// comes any more, and its last line can have come when nobody was here to read it.  Its number says which load it was
function missed() {
  if (!ui.flow && kept?.kind === 'm600') return missed600(kept);
  const f = ui.flow ? null : kept, n = f?.tool, no = f?.numbers?.[`LOAD ${n}`], lf = macro('LOAD_FILAMENT'); if (f?.step !== 'dock' || no === undefined) return;
  if (lf.load === no ? lf.waiting || lf.check : !(lf.load > no && lf.tool !== n)) return;
  if (f.tools.length < 2) kept = null; if (chosenFor(f, n)) nameLate(f, n);
}
// ... and the filament change of a print, which somebody has gone on with at another screen.  Only here it was said which spool
// goes in, and only that change is meant: it is over, and the tool has what went in then
function missed600(f) {
  const m = macro('M600'), { same, plain, ...to } = f.to || {}, n = f.tool; if (!to.name || m.step !== '') return;
  kept = null; if (ofNow(f) && m.tool === n && !tool(n).empty) { named = null; nameLate({ to, tools: [n] }, n); }
}
// ... or somebody else has answered, and all of it is over: no question comes that would say so
let alone = 0;
function ended() {
  const lf = macro('LOAD_FILAMENT'), q = macro('_FILAMENT_QUEUE');
  if (ui.flow || !['load', 'change'].includes(kept?.kind) || s.prompt || atWork() || lf.waiting || lf.check || lf.active || q.waiting || q.loads?.length || macro('CHANGE_FILAMENT').waiting) { alone = 0; return; }
  if (!alone) { alone = performance.now(); setTimeout(() => set({}), SILENT + 50); return; }
  if (performance.now() - alone >= SILENT) { alone = 0; const f = kept; kept = null; unconfirmed(f); }
}
// A tool of a load that was begun here, and the load ended while this screen was away.  What was chosen for it is not written
// then: somebody can have put something else in, or have given it up.  So if nobody has named it either, that is said.  And so it
// is if this screen has named it while the load asked (said) and the tool has another name: the screen that began the load can't
// know of that one, and has written what it was begun with.  (now: the tool that is asked about.  It takes a moment, as another
// screen can be at it.  And while a question is up nobody would see it, and the answer to that one takes away what was said
// before: so it waits for the end of the row)
async function unconfirmed(f, now = -1) {
  const e = s.era, was = [...begins], of = f.tools.filter((n) => n !== now && !tool(n).empty && fits(f, n)); if (!of.length) return;
  do { await nap(3000); if (s.era !== e) return; } while (s.prompt || (ui.flow && !over()) || !(await readSpools()));
  const ts = of.filter((n) => begins[n] === was[n] && !tool(n).empty && fits(f, n) && (!spoolNow(n) || (f.said?.[n] && !isIt(n, f.said[n])))); if (!ts.length) return;
  addError(ts.length > 1 ? `Couldn’t confirm which spools are in ${ts.map((n) => `T${n}`).join(', ')}. Set each one on its tool’s page.` : `Couldn’t confirm which spool is in T${ts[0]}. Set it on the tool’s page.`, DOUBT(ts.join(', T')));
}
async function follow(script, first, how, still) {
  const nozzle = s.p.extruder?.target, ok = await gcode(script, still, how); let f = ui.flow; if (cut(ok, f)) return;
  // (the print was canceled while the change waited for a temperature.  What there is to say of it is on the print's page)
  if (ok === null && f?.kind === 'm600') return finish();
  // (a purge that fails has nothing that still wants the heat)
  if (!ok && ['purge', 'clean'].includes(f?.kind) && !notSent(lastMessage()?.text)) { const e = s.errors; s.errors = []; await coolAfter({ nozzle }); const hot = s.errors.at(-1)?.text; s.errors = hot ? [...e, { ...e.at(-1), text: [e.at(-1)?.text, hot].filter(Boolean).join(' ') }] : e; f = ui.flow; }
  if (!f) return;
  // (a question that is not of this flow does not keep it open)
  if (!ok) { if (!known(s.prompt)) set({ flow: { ...f, state: 'failed', note: takeError() } });
    // (refused, as the printer is at a load that somebody has begun elsewhere: that one has nothing of what was chosen here)
    else if (first) set({ flow: { ...f, to: null, each: undefined, ids: undefined, from: undefined, before: undefined, put: null, note: takeError() } }); }
  else if (!known(s.prompt) && f.state === 'work') ready();
}
let late = 0;   // answers to other questions that wait for their turn
const ready = () => { if (late) ui.flow.ready = true; else finish(); };
function finish(now) {
  const f = ui.flow; if (!f) return;
  if (f.kind === 'm600' || f.kind === 'cold') { const o = { flow: null, view: f.kind === 'cold' ? 'care' : 'home' }; return now ? void Object.assign(ui, o) : set(o); }   // (now: while the page is being drawn)
  set({ flow: { ...f, state: 'done', step: STEPS[f.kind].at(-1)[0] } });
}

// What was chosen on this screen is for its own tools.  A question can be of a load that somebody began
// elsewhere, of another tool or of the same one once more: that one has nothing of it.
// The tools that a question is about, as the macros say it (all of a row, while its old filaments are out)
const row = () => (macro('_FILAMENT_QUEUE').loads || []).map((l) => /\bTOOL=(\d+)/i.exec(l)?.[1]).filter(Boolean).map(Number);
const about = ([kind, step], p) => (kind === 'm600' ? [macro('M600').tool] : kind === 'cold' ? [macro('COLD_PULL').tool] : step !== 'pull' ? [macro('LOAD_FILAMENT').tool] : buttons(p).some((b) => word(b.gcode) === '_CHANGE_ALL_LOAD') ? row() : [macro('CHANGE_FILAMENT').tool]);
// Its number, where the printer gives one: the buttons of each load, change and cold pull have their own
const numberOf = (p, n) => { for (const b of buttons(p)) { const m = /\b(LOAD|CHANGE|PULL)=(\d+)/.exec(b.gcode); if (m) return { [m[1] === 'LOAD' ? `LOAD ${n}` : m[1]]: +m[2] }; } return {}; };
const isOf = (f, k, on, p) => !!f && !['done', 'failed'].includes(f.state) && (f.kind === k[0] || (f.kind === 'change' && k[0] === 'load')) && (f.kind !== 'm600' || ofNow(f)) && on.every((n) => (f.tools || [f.tool]).includes(n)) && Object.entries(numberOf(p, on[0])).every(([x, no]) => (f.numbers?.[x] ?? no) === no);

// What began it, by the name that a command has which was lost with the connection (nowInDoubt in store.js)
const STARTS = { load: 'Load', change: 'Change filament', m600: 'Change filament', cold: 'Cold pull' };

// A prompt came, or went: the flow goes to its step
export function followPrompt() {
  // A question of something else came in between, and the macro still waits
  // for the answer to its own: that one again
  if (!s.prompt && ui.flow?.state === 'ask' && ui.flow.covered && waits(ui.flow)) s.prompt = ui.flow.shown.sent ? ui.flow.shown : { ...ui.flow.shown, at: steady() };
  comeBack(); quiet(); missed(); ended(); if (overThen()) { pageGone(); s.prompt = null; ui.flow = null; }
  newly();   // (one that is asked again right here is there from now on, and not only from the next word of the printer)
  const k = known(s.prompt);
  if (k) {
    tube = null;
    if (givenUp && givenUp.shown !== s.prompt) givenUp = null;   // (another load)
    // (the question can be here before the macro's own words of it: until those are there it can look like
    // another one's.  So the flow that was on the page is kept as long as this question is asked)
    const p = s.prompt, on = about(k, p), back = !ui.flow && kept ? [kept.put?.f, kept].find((x) => x && isOf(x, k, on, p) && sure(x, p, on[0])) : null, was = back || (ui.flow?.put?.p === p ? ui.flow.put.f : ui.flow), own = isOf(was, k, on, p); if (was) was.put = null;
    const kind = own ? was.kind : k[0], n = on.length === 1 ? on[0] : own ? was.tool : on[0] ?? 0;
    if (!ui.flow || own !== (ui.flow === was) || ui.flow.kind !== kind || ui.flow.step !== k[1] || ui.flow.state !== 'ask' || ui.flow.tool !== n)
      ui.flow = { ...(own ? was : { tools: on.length ? on : [n], put: { p, f: was } }), kind, step: k[1], tool: n, state: 'ask', note: ui.flow?.shown === p ? ui.flow.note : '', gone: !!back && own && kept.step === k[1] && kept.tool === n && kept.gone };
    if (['load', 'change'].includes(kept?.kind)) unconfirmed(kept, on.length === 1 ? n : -1);
    if (back && own) noDoubt(STARTS[kind], ...(kept.asked && kept.asked !== k[1] ? ['Answer to a question'] : []));
    kept = null; ui.flow.asked = k[1];
    ui.flow.numbers = { ...ui.flow.numbers, ...numberOf(p, n) }; if (kind === 'm600') ui.flow.of = changeOf();
    ui.flow.shown = s.prompt; ui.flow.covered = false;
    // The sensor can not tell the new filament from the old: only after
    // the inlet was empty once is it the new one.  A page that has not seen that says only that there is filament,
    // and asks for a look
    const seen = tool(n).seen;
    if (seen === false) ui.flow.gone = true;
    else if (seen && /sees no filament/.test(ui.flow.note)) ui.flow.note = '';
  } else if (s.prompt && ui.flow?.state === 'ask') { if (ui.flow.step === 'look') putOff(); else ui.flow.covered = true; }
  else if (ui.flow?.state === 'ask') goOn();
  // (a spool that is being chosen for a tool is for that tool alone: the next question can be of another one)
  if (ui.sheet?.k === 'spoolin' && !stillAsks(ui.sheet)) ui.sheet = null;
  // Led from elsewhere, and over: nobody here waits for its end.  (A load
  // and a change say so, see below.)
  if (ui.flow?.state === 'work' && !s.running && ({ cold: () => (macro('COLD_PULL').step ?? 'none') === 'none', m600: () => !printing() || !macro('M600').step }[ui.flow.kind]?.())) finish(true);
}
// The last page of a cold pull sends a hand to the PTFE tube, and the printer is free by then: it can ask something else over it, as
// whether to load what was pushed into an empty tool.  That can be answered at another screen or in Mainsail, and the head fetches a
// tool then.  Here that is known only a moment after the question is gone.  So this page goes as soon as the other question is there, and
// not with its answer.  It is back when nothing is asked any more, no load has begun since, and the printer, asked anew, stands still.
// (A question that is only put away here, see putAway, can still be answered elsewhere.)
//   (pull: which cold pull it is of.  load, active: the last load before)
// Nor is it back once its Finish was pressed, and that can be at another screen: the printer then says that a question is over while
// none is there any more.  (ends: how many were over when the other question was last seen here, so its own end is one more.)  What
// was said while this screen was away nobody knows: after that it is only kept while the same question is still asked (over, of)
let tube = null;
const asksNow = () => s.prompt || askAway(), wordsOf = (p) => JSON.stringify([p.title, p.texts, p.groups, p.footer]), overIt = (p) => ({ over: wordsOf(p), of: session(), ends: s.ends });
function tubeOver(x) {
  const p = asksNow(); if (x.of !== session()) { if (!consoleRead()) return false; if (!p || wordsOf(p) !== x.over) return true; }
  if (p) Object.assign(x, overIt(p)); return s.ends > x.ends + 1;
}
const pullNow = () => { const m = macro('COLD_PULL'); return `${m.tool} ${m.pull ?? ''}`; }, loadNow = () => { const { load, active } = macro('LOAD_FILAMENT'); return { load, active: !!active }; };
const passed = (x) => { const { load, active } = loadNow(); return load !== x.load || (active && !x.active) || pullNow() !== x.pull; };
const stands = () => live() && consoleRead() && !s.prompt && !askAway() && !ui.flow && !atWork() && !occupied();
function putOff() { const { shown } = ui.flow; ui.flow = null; tube = shown.sent ? null : { shown, pull: pullNow(), ...loadNow(), ...overIt(s.prompt) }; }
async function comeBack() {
  const x = tube; if (!x || !live()) return; if (passed(x) || tubeOver(x)) { tube = null; return; } if (x.asks || !stands()) return;
  x.asks = true; const st = await renew(['gcode_macro LOAD_FILAMENT', 'gcode_macro COLD_PULL', 'indx_toolchanger', 'idle_timeout', 'print_stats', 'pause_resume'], true); if (!st) await nap(1000); x.asks = false;
  if (st && tube === x && !passed(x) && !tubeOver(x) && stands()) s.prompt = { ...x.shown, at: steady() };
  set({});
}
// "Working" is on the page, and nothing has run for some seconds.  Either the question was put away in another
// interface (the X in Mainsail) and the macro still waits for its answer: then it is asked here again.  Or the
// step ended with an error at another screen, and no more is said of it: then nothing goes on
let idle = 0;
function quiet() {
  const f = ui.flow; if (f?.state !== 'work' || f.kind === 'cold' || s.prompt || atWork()) { idle = 0; return; }
  if (!idle) { idle = performance.now(); setTimeout(() => set({}), SILENT + 50); return; }
  if (performance.now() - idle < SILENT) return;
  idle = 0; if (f.shown && f.asked && waits({ kind: f.kind, step: f.asked })) { s.prompt = { ...f.shown, sent: 0, then: undefined, at: steady() }; if (f.put?.p === f.shown) f.put.p = s.prompt; return; }
  ui.flow = { ...f, state: 'failed', note: takeRefusal() || 'The printer stopped before this was done.' };
}
// The question of a filament change whose print is over, canceled at another screen: nothing takes it away
// at the printer, and no answer to it is taken any more
let late600 = 0;
function overThen() {
  if (known(s.prompt)?.[0] !== 'm600' || (occupied() && macro('M600').step !== '')) { late600 = 0; return false; }
  if (!late600) { late600 = performance.now(); setTimeout(() => set({}), 1550); }
  if (performance.now() - late600 < 1500) return false;
  late600 = 0; return true;
}
// The question was taken: the step that the answer begins runs, or the flow
// is over.  Answered elsewhere, in Mainsail, it is the next one.
function goOn() {
  const f = ui.flow, p = f.shown, list = STEPS[f.kind], i = list.findIndex((x) => x[0] === f.step);
  const step = p?.sent && p.then !== undefined ? p.then : list[Math.min(i + 1, list.length - 1)][0];
  ui.flow = step === null ? null : { ...f, state: 'work', covered: false, step };
}
// Nothing of this flow goes on
const over = () => !ui.flow || ['done', 'failed'].includes(ui.flow.state);
// ... nor of one whose question is covered by an offer to load, if the printer doesn't wait for its answer.  (The last one of a cold
// pull is off the page by then, see putOff)
export const givesWay = () => over() || (ui.flow.state === 'ask' && ui.flow.covered && !waits(ui.flow));
// Does the macro still wait for the answer to this step?
const COLD = { prep: 'pick', tube: 'filament', push: 'flush', flush: 'purge', check: 'pack', pull: 'pull', out: 'dock', look: 'none' };
function waits({ kind, step }) {
  if (kind === 'cold') return (macro('COLD_PULL').step || 'none') === COLD[step];
  if (kind === 'm600') return printing() && macro('M600').step === { swap: 'unloaded', check: 'loaded' }[step];
  const lf = macro('LOAD_FILAMENT');
  return !!(step === 'pull' ? macro('CHANGE_FILAMENT').waiting || macro('_FILAMENT_QUEUE').waiting : step === 'push' ? lf.waiting : lf.check);
}
// A cold pull that the printer holds open while its question is nowhere any more: put away in another
// interface, or too long ago for what Moonraker still has.  Until it is ended the printer refuses every
// load, change and print.  (Not while a step of it runs, wherever it was begun: its question comes at
// its end, and the printer says that commands run.  So only when nothing has run for some seconds.)
const SILENT = 3000; let silent = 0, silentOf = '';
const pullStep = () => !['none', ''].includes(macro('COLD_PULL').step ?? 'none');
const asks = () => (s.prompt ? '' : pullStep() ? 'pull' : lostAsk()?.lines.join() || '');
const openStep = () => (s.running || s.p.idle_timeout?.state === 'Printing' ? '' : asks());
const long = () => silent && silentOf === openStep() && performance.now() - silent >= SILENT;
// (what was found to be gone stays gone while something else runs for a moment, as the light: until the printer waits for
// something else, or asks.  A load and a change say so when they go on, a cold pull only at the end of its step)
let gone = ''; export const askGone = () => !!gone && gone === asks();
export const pullOpen = () => (long() && silentOf === 'pull' ? { tool: macro('COLD_PULL').tool, pull: macro('COLD_PULL').pull ?? null } : null);
// ... and a load or a filament change.  With those the printer says all that its question was about: what it waits for, the
// tool, and its number, where it numbers them.  So the question can be asked here again, with the same buttons.  (While this
// page still knows it, it is asked again by itself: see quiet.  A page that was loaded anew, or was without a connection, has
// only this)
function lostAsk() {
  const lf = macro('LOAD_FILAMENT'), cf = macro('CHANGE_FILAMENT'), of = (k, no) => (no > 0 ? ` ${k}=${no}` : ''), n = lf.tool, nozzle = /\bNOZZLE=(\S+)/.exec(cf.nozzle)?.[1];
  const q = (says, title, texts, ...btns) => ({ says, lines: [`begin ${title}`, ...texts.map((x) => `text ${x}`), ...btns.map((x) => `footer_button ${x}`), 'show'] });
  if (lf.waiting) return q(`The load of T${n} isn’t finished`, `Load ${lf.material ? `${lf.material} into ` : ''}tool ${n}`, ['Push the filament into the tool until it reaches the drive gears. Do not force it.'], `Continue|_LOAD_FILAMENT_RUN${of('LOAD', lf.load)}|primary`, `Abort|_LOAD_FILAMENT_ABORT${of('LOAD', lf.load)}|error`);
  if (lf.check) return q(`The load of T${n} isn’t finished`, `Load tool ${n}`, ['Did filament come out of the nozzle in the right color?', 'If not, push the filament further in until it reaches the drive gears, then press Feed again.'], `Yes|_LOAD_FILAMENT_DONE${of('LOAD', lf.load)}|primary`, `Feed again|_LOAD_FILAMENT_AGAIN${of('LOAD', lf.load)}|secondary`, `Abort|_LOAD_FILAMENT_ABORT${of('LOAD', lf.load)}|error`);
  if (macro('_FILAMENT_QUEUE').waiting) return q('The filament change isn’t finished', `Change the filament in tools ${row().join(', ')}`, ['The tools are unloaded. Pull the old filament out of each one by hand.', 'Press Continue and the printer will pick up each tool in turn and ask for its new filament at the waste bin.'], `Continue|_CHANGE_ALL_LOAD${of('CHANGE', cf.change)}|primary`, `Abort|_CHANGE_ALL_ABORT${of('CHANGE', cf.change)}|error`);
  if (cf.waiting) return q(`The filament change of T${cf.tool} isn’t finished`, `Change filament in tool ${cf.tool}`, [`Pull the old filament out of tool ${cf.tool}.${nozzle ? ` Change the nozzle of tool ${cf.tool} now: ${nozzle}.` : ''} Do not insert the new filament yet. The tool will be picked up and taken to the waste bin first.`], `Continue|_CHANGE_FILAMENT_LOAD${of('CHANGE', cf.change)}|primary`, `Abort|_CHANGE_FILAMENT_ABORT${of('CHANGE', cf.change)}|error`);
  return null;
}
export const askOpen = () => (askGone() && gone !== 'pull' ? lostAsk() : null);
acts.askagain = () => { const q = askOpen(); if (q) for (const l of q.lines) promptLine(`// action:prompt_${l}`); set({}); };
export function watchPull() {
  if (long()) gone = silentOf; else if (gone !== asks()) gone = '';
  const now = openStep(); if (!now) { silent = 0; return; }
  if (!silent || silentOf !== now) { silent = performance.now(); silentOf = now; setTimeout(() => set({}), SILENT + 50); }
  else if (pullOpen() && ui.flow?.kind === 'cold' && ui.flow.state === 'work') Object.assign(ui, { flow: null, view: 'care', sheet: { k: 'pullopen' } });
}
// (that one: the printer refuses the number of an earlier one)
acts.pullend = () => { const o = pullOpen(); set({ sheet: null }); if (o) gcode(`_COLD_PULL_ABORT${o.pull == null ? '' : ` PULL=${o.pull}`}`).then((ok) => ok && toast('Cold pull ended')); };

// The filament change of a print.  When the old filament is out, the tool's
// spool is not that one any more: colour, name and what is left are not
// known until somebody names the new one, also when the change is led from
// the printer's own screen or from elsewhere.  Every screen that sees the
// filament come out says so, and all say the same; nobody can have named the
// new spool yet, that is written at the end only.  (A page that is loaded
// when the filament is out already has not seen it come out, and leaves
// what is kept as it is.)
let lastStep; const out = {};
export const wasIn = (n) => (out[n] && ofNow(out[n]) ? out[n].was : null);   // the spool that came out in this change, for "the same kind"
// The spool that was named for the change of a tool.  Kept here and not with
// the steps on the page: the printer's status can say that the change is over
// before its last line comes, and the page is put away with the status.
let named = null;
export const nameSpool = (tool, to) => { named = to ? { tool, to, of: changeOf() } : null; };
// A load that begins, from wherever, puts something into the tool that nobody has named yet: what was
// kept for it is over (the printer forgets its own at that moment too: when the load asks for the filament,
// or, on a newer port, when it feeds it, see watchFed).  Its end only names it, and
// only at the screen where it was chosen.  A screen that merely sees "is loaded" reads what is kept:
// it can not know whether somebody named it.
// The same for a screen that comes when the load runs already (opened, reloaded, or without its
// connection when it began), and the kept spools can be read later than that: until then it waits.
// (always: also when this screen knows of none, as another one can have named one that was not read here.
// One that could not be forgotten yet is not shown any more, and what was named after it neither)
const past = new Map();   // the tools whose kept spool is over: { still, always, first } (first: do this before it goes)
// (but: it is this one's after all)
function forgetOver() {
  if (past.size && spoolsRead()) for (const [n, x] of [...past]) { past.delete(n); if (x.still() && !x.but?.() && (s.spools[n] || x.always || unsavedSpool(n))) { x.first?.(); setSpool(n, null, x.still); } }
}
const names = (n, to) => { past.delete(n); setSpool(n, to); };
// At the end of a load or a change: the spool that was chosen here is in tool n now.  A roll of Filament
// DB can have been given to another tool since it was chosen, also at another screen, and it can only be
// in one of them: so what is kept is read anew first (not for long: the printer's own record is told
// anyway).  Has another tool got it, this one keeps which filament it is, and not the roll.  Could it not be
// read, the roll is kept as one that is maybe in it (db.maybe, which counts as no roll), until somebody
// knows: see findOut.  Both are said.
const begins = [];   // by tool: how many loads and changes have begun
const begun = (n, x) => { begins[n] = (begins[n] || 0) + 1; past.set(n, x); };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
// (still: is what it was decided for still so?  Resolves to true, false when that is not so any more, or null when
// this screen has said something newer of the tool, or a load has begun)
const naming = [];   // by tool: how often this screen has said what is in it
async function nameIn(n, { to, tools = [n], still = () => true }) {
  const nth = naming[n] = (naming[n] || 0) + 1; if (!still()) return false;
  if (!to?.db?.spool || tools.length > 1) { names(n, rollOf({ to, tools }, n)); return true; }
  const was = begins[n], id = to.db.spool; past.delete(n);
  // (an answer that does not come, or not in time, says nothing of where the roll is: then nobody knows)
  const read = await Promise.race([readSpools(), nap(3000).then(() => false)]);
  if (begins[n] !== was || naming[n] !== nth) return null;   // (another load of it has begun: this one is over)
  if (!still()) return false;
  const is = rollIs({ read, others: withRoll(n, id) });
  if (is === 'free') keepRoll(n, to, was);
  else { names(n, { ...noRoll(to), db: { filament: to.db.filament, ...(is === 'unknown' ? { maybe: id } : {}) } }); doubtRoll(n, to, withRoll(n, id)[0], is === 'unknown'); }
  return true;
}
// The filament that is in a tool already, as somebody says: only what is noted of it changes.  (other: it is another
// material than the one that is noted.  The printer forgets the spool of a tool whose material is set, also when it is
// the same: so it is set only then, and the spool comes after it)
//   All of it takes a moment, and somebody can say something else of the tool in it, at another screen or at the
// printer.  That is newer, and stays.  (What this one does itself is no such thing: the material that it sets, and that the
// printer has no spool for it then.)  Resolves as nameIn does, and to null when the printer has refused it
export async function assign(n, to, other) {
  naming[n] = (naming[n] || 0) + 1;   // (one of this screen that is still on its way is over)
  const was = begins[n], noted = () => { const x = s.spools[n]; return x ? JSON.stringify([x.type, x.name, x.vendor, x.color, x.id, x.db]) : ''; }, slot = () => s.p.filaments?.slots?.[n]?.spool_id || '';
  const had = noted(), id = slot(), type = tool(n).type, is = (a, b) => `${a}`.toUpperCase() === `${b}`.toUpperCase() || sameAs(a, b);
  const still = () => !tool(n).empty && ['', had].includes(noted()) && ['', id].includes(slot()) && [type, to.type].some((x) => is(x, tool(n).type));
  let told = false;
  if (other) { const x = await overwrites(n, to.type, `while ${to.type} was being saved, and that was overwritten`, () => gcode(atRest(`${stillHas(n)}SET_FILAMENT TOOL=${n} TYPE=${to.type}`))); if (!x.ok) return null; told = x.said; await renew(['filaments'], true); }   // (its status comes later than its answer, and the spool goes with what is recorded now)
  if (begins[n] !== was) return null;   // (a load of it has begun: that says what is in it)
  const done = await nameIn(n, { to, still }); return told ? null : done;   // (told: that is the word on it)
}
// Sends what records tool n with that material (type).  A printer that can't look at that (stillHas) writes it over whatever
// the tool is recorded with by then, also over "empty".  That was newer, and it is seen only until then: in the status, and
// where both come in one moment only on the console.  So both are watched, and it is said as soon as it is overwritten
const overs = new Set();
export async function overwrites(n, type, how, send) {
  const by = (a, b) => `${a}`.toUpperCase() === `${b}`.toUpperCase(), now = () => s.p.filaments?.loaded?.[n], was = now(); let newer = '', done = false, said = false;
  const saw = (x) => {
    if (!x || done) return;
    if (!by(x, type)) { if (![was, type].some((y) => by(x, y) || sameAs(x, y))) newer = x; return; }
    done = true; if (newer) { said = true; addError(`${newer === '---' ? `T${n} was recorded as empty` : `Somebody recorded ${newer} for T${n}`} ${how}. Check what is in the tool.`, 'Check the tool'); }
  };
  const me = { n, saw }, look = setInterval(() => saw(now()), 50); overs.add(me);
  try { const ok = await send(); if (ok) saw(type); return { ok, said }; } finally { clearInterval(look); overs.delete(me); }
}
onLine((text) => { const m = /^Tool (\d+): (?:(material cleared)|'?(.+?)'?(?: \(parameters from | -- | was saved, but ))/.exec(text); if (m) for (const x of overs) if (x.n === +m[1]) x.saw(m[2] ? '---' : m[3]); });
// It is written, and then looked at once more.  Another screen can have said the same of another tool in this
// very moment and found nothing either, or meanwhile, when this one could write it only later: the one that
// looks last sees both, and then it is not this tool's.  So this look has to come, however long it takes
// (mine: the record of all screens still says what was written here, and the printer has no newer one.  Its own slot
// can be behind the record, and a newer choice, of another screen or at the printer, is nothing to take away)
async function keepRoll(n, to, was) {
  const id = to.db.spool, mine = () => begins[n] === was && !tool(n).empty && [s.spools[n], spoolNow(n)].every((x) => x?.db?.spool === id); await setSpool(n, to);
  for (let wait = 500; mine(); wait = Math.min(2 * wait, 30000)) {
    if (!unsavedSpool(n) && await readSpools() && !unsavedSpool(n)) {
      if (!mine() || !withRoll(n, id).length) return;
      const at = withRoll(n, id)[0]; setSpool(n, noRoll(to)); return doubtRoll(n, to, at);
    }
    await nap(wait);
  }
}
// The rolls that are maybe in a tool.  They are in the record of all screens, so that this goes on when the
// page is loaded anew, or its screen is off.  As soon as the record can be read again it is settled, as long
// as the tool still has that (somebody can have named something else)
const finding = new Map();   // the tools that it is looked for: { id }
function findOut() {
  if (!spoolsRead() || lookOnly()) return;
  for (const n of tools$()) { const id = tool(n).db?.maybe; if (id && finding.get(n)?.id !== id) { const x = { id }; finding.set(n, x); find(n, id).finally(() => { if (finding.get(n) === x) finding.delete(n); }); } }
}
async function find(n, id) {
  const was = begins[n], mine = () => begins[n] === was && !tool(n).empty && tool(n).db?.maybe === id;
  for (let wait = 3000; ; wait = Math.min(2 * wait, 30000)) {
    await nap(wait); if (!mine()) return settled(n);
    if (unsavedSpool(n) || !(await readSpools())) continue; if (!mine()) return settled(n);
    const { maybe, ...db } = s.spools[n].db, to = { ...s.spools[n], db }, at = withRoll(n, id)[0]; settled(n);
    if (at === undefined) return keepRoll(n, { ...to, db: { ...db, spool: id } }, was);
    setSpool(n, to); return doubtRoll(n, to, at);
  }
}
const tools$ = () => Array.from({ length: s.p.indx_toolchanger?.tool_count || 0 }, (_, i) => i);
const rollAt = (n, id) => !tool(n).empty && [tool(n).db?.spool, s.p.filaments?.slots?.[n]?.spool_id].includes(id);
// The other tools that have it, as far as is known
const withRoll = (n, id) => tools$().filter((x) => x !== n && rollAt(x, id));
const DOUBT = (n) => `Check the spool in T${n}`;
// (what was said while nobody knew is over when it is known, or does not matter any more)
const settled = (n) => { const l = s.errors.filter((x) => !(x.title === DOUBT(n) && x.keeps)); if (l.length !== s.errors.length) { s.errors = l; set({}); } };
function doubtRoll(n, to, at, keeps = false) {
  const what = [to.name, to.label].filter(Boolean).join(', '); settled(n);
  addError(`${keeps ? `Dockside couldn’t check whether another tool has the spool you chose for T${n} (${what}).` : `The spool you chose for T${n} (${what}) has been assigned to T${at} meanwhile.`} T${n} keeps the filament’s name and color, but its remaining weight isn’t tracked. ${keeps ? 'Dockside keeps trying.' : 'Check which tool has the spool.'}`, DOUBT(n));
  const e = s.errors.at(-1); if (keeps && e?.title === DOUBT(n)) e.keeps = true;
}
// The tool that a load is at: from its question until the printer has done all that follows from the answer, and for a moment
// more, as its spool is named at the end.  By what is seen, and not only by the printer's word for it (active): an older one
// doesn't have that, it is over before the tool is parked, and it stays after a load that ended with an error
let loads = -1, rests = 0;
function watchLoads() {
  const lf = macro('LOAD_FILAMENT');
  if (lf.waiting || lf.check || (lf.active && atWork())) { loads = lf.tool; rests = 0; } else if (loads < 0 || atWork()) rests = 0;
  else if (!rests) { rests = performance.now(); setTimeout(() => set({}), SILENT + 50); } else if (performance.now() - rests >= SILENT) loads = -1;
}
export const loadsNow = (n) => loads === n;
let lastLoad, lastFed, lastSlots, load = false, era;   // load: this screen has seen one begin
// A port since hyiger/coreone-indx-klipper#417 says whether a load has fed anything (fed), and notes what the tool
// gets at that moment, not when it asks for the filament.  Until then the tool has what it had, and keeps it if the
// load is aborted.  With it the printer notes the spool, if one was chosen on its own screen (spool).
// Its loads have numbers that go on over a restart, and "fed" stays until the next one.  So each is taken once,
// by its number, and also by a screen that was not there: a phone in a pocket, or a load at the printer's own screen.
const notesFed = () => macro('LOAD_FILAMENT').fed !== undefined;
function watchFed(lf, first) {
  const nth = lf.fed ? `${lf.load}` : '', id = lf.spool?.spool_id || '', t = lf.tool;
  if (!nth || nth === lastFed) return;
  // (the printer notes the load first, and then the tool: until it has both, this waits.  When a screen comes it
  // gets all at once, and what the tool has is another spool: named since)
  if ((s.p.filaments?.slots?.[t]?.spool_id || '') !== id) { if (first) lastFed = nth; return; }
  lastFed = nth;
  // (seen only now, and the tool has a name that isn't the load's own: named since.  And the record of the very spool
  // that the printer has loaded is no old one)
  if (!id && (first || !lf.active) && nameThere(t) && nameThere(t) !== spoolKey(lf.spool)) return;
  begun(t, { always: !first, still: Object.assign(unnamed(t), { there: true }), but: () => !!s.spools[t] && (id ? s.spools[t].db?.spool === id : first && keyOf(s.spools[t]) === nameThere(t)) });
}
function watchLoad(first) {
  const lf = macro('LOAD_FILAMENT'), n = lf.waiting ? lf.tool : -1, was = lastLoad; lastLoad = n;
  if (first) load = false;
  // (check: it was fed when this screen came, and the printer does not say "active".  A tool that the
  // printer has a name for was named since, or its load has not come to it)
  const came = first ? lf.waiting || lf.check || lf.active : lf.check && !load;
  if (notesFed()) watchFed(lf, first);
  else if ((n >= 0 && was !== n) || came) { const t = lf.tool; load = true; if (t >= 0 && !(came && nameThere(t))) begun(t, { always: !first, still: unnamed(t) }); }
  // (the printer was told of a spool, by this screen or another: the records have it by now)
  const slots = JSON.stringify(s.p.filaments?.slots?.map((x) => [x?.vendor, x?.name, x?.color, x?.spool_id]) ?? null), had = lastSlots; lastSlots = slots;
  if (had !== undefined && had !== slots) setTimeout(readSpools, 500);
}
// Several tools that were loaded with one choice have the same filament, and not the same roll:
// which roll is in which tool nobody has said, so neither is what is left on it.
// (nor of one that has got into another tool since it was chosen)
const noRoll = (to) => { const { left, label, where, db, ...x } = to; return { ...x, db: { filament: db.filament } }; };
export const rollOf = ({ to, tools: ts }, n = ts?.[0]) => (!to?.db?.spool || (!(ts?.length > 1) && rollIn(to.db.spool, [n]) < 0) ? to : noRoll(to));
export function watchSpool() {
  seeNames(); const first = era !== s.era; era = s.era; if (first) loads = -1;
  watchLoads(); watchLoad(first); watchChange(first); forgetOver(); findOut();
}
function watchChange(first) {
  const m = macro('M600'), n = m.tool, now = `${m.step || ''}:${n}`, was = lastStep, of = changeOf();
  lastStep = now;
  if (!(n >= 0) || !(first ? m.step && m.step !== 'unloading' : was !== now && m.step === 'unloaded')) return;
  if (!first && /^(unloading)?:/.test(was)) { out[n] = null; named = null; }   // a new change, not the load of this one again
  // (a screen that comes now, and the printer has a spool that no screen has noted: it can be the new one already)
  begun(n, { always: !first, first: () => { if (spoolNow(n)) out[n] = { was: tool(n), of }; }, still: unnamed(n), but: () => first && ofPrinter(n) });
}

// Nothing is in a tool that the printer has a material for: it forgets that (nothing moves or
// heats), and so does the spool here once the printer says so, unless a load has begun since.
// (it is for the time without a print: one that has begun meanwhile can be printing with this tool.  same: what else has to
// be as it was, by itself the material that is forgotten.  more: that, for the printer to look at in the moment in which it clears)
export async function forget(n, same, more = sameTool(n)) {
  const still = unnamed(n), { type } = tool(n);
  if (!(await forPrint(`CLEAR_FILAMENT TOOL=${n}`, same || (() => tool(n).type === type), { more, other: justAs(`marked T${n} as empty`, `Check whether this print uses T${n}.`) }))) return false;
  for (const end = steady() + 3000; !tool(n).empty && steady() < end;) await new Promise((r) => setTimeout(r, 50));
  past.set(n, { always: true, still }); forgetOver();
  return true;
}
// A load notes its material in the printer when it begins, and an abort leaves it there.  Nothing
// was fed by then, so a tool that was empty before is empty again: this one, once the printer says
// that it did abort (an Abort that came too late says nothing of the kind, and the tool is loaded).
// It is for that one Abort: { tool, shown } goes when the printer refuses it, a moment after it was
// done without those words, and when another load asks something.
// (A port that notes it when it feeds has left the tool as it was, and knows more of it than "empty": that
// filament was taken out, so that a print does not take its own material for what is in there now)
let givenUp = null;
const wasEmpty = (f) => f?.step === 'push' && !notesFed() && can('CLEAR_FILAMENT') && !occupied() && (f.kind === 'change' || !!f.from?.find((x) => x.n === f.tool)?.empty || sensed(f.tool) === false);

// Is it the spool that was chosen here that went into tool n?  Of a load of this screen, once for each of
// its tools, and only if the printer has the material that was chosen: anything else was loaded elsewhere
// (each: in a row where every tool gets a filament of its own)
// (said: somebody has named it here while the load asked, see spoolin in sheets.js)
const ofTool = (f, n) => (f?.said?.[n] ? { to: f.said[n], tools: [n] } : f?.each ? { to: f.each[n] ?? null, tools: [n] } : f);
// The spool that the printer has noted for the load that runs: of a load that was told so (SPOOL=), or led from its own
// screen.  It gives it to the tool by itself when it feeds.  null: it has none, or keeps none
const heldBy = () => { const { spool: x, material } = macro('LOAD_FILAMENT'); return !x || !(x.spool_id || x.name || x.vendor || x.color) ? null : { type: x.type || material || '', vendor: x.vendor || '', name: x.name || [x.vendor, x.type].filter(Boolean).join(' '), color: tint(x.color) || '#8fa6ad', ...(x.filament_id || x.spool_id ? { db: { filament: x.filament_id || null, spool: x.spool_id || null } } : {}) }; };
// What a spool is asked for (the sheet, see spoolask): this tool, in this load or change.  Is it still that?  (Until its end:
// somebody can have said at another screen that the filament came out, and what is chosen here is taken all the same)
export const asksFor = (f) => ({ kind: f.kind === 'change' ? 'load' : f.kind, tool: f.tool, no: (f.kind === 'm600' ? f.numbers?.CHANGE : f.numbers?.[`LOAD ${f.tool}`]) ?? null });
export const stillAsks = (o) => { const f = ui.flow, x = f && asksFor(f); return !!x && ['push', 'swap', 'feed', 'check', 'dock', 'resume'].includes(f.step) && !['done', 'failed'].includes(f.state) && ['kind', 'tool', 'no'].every((k) => x[k] === o[k]); };
function fits(f, n) {
  const { to } = ofTool(f, n) || {};
  if (!to || !['load', 'change'].includes(f.kind) || !f.tools?.includes(n) || f.told?.includes(n)) return false;
  const type = tool(n).type; return !(type && to.type && type.toUpperCase() !== to.type.toUpperCase() && !sameAs(type, to.type));
}
function chosenFor(f, n) {
  if (!fits(f, n)) return false;
  f.told = [...(f.told || []), n]; return true;
}
// What somebody has named here while the load asked is newer than what it was begun with.  But the screen where it began
// writes that at the end, and knows nothing of this one: so this one comes after it, and looks once more whether it has
// stayed, as that screen can be slow.  (Not over what was said of the tool here since, nor after another load of it)
async function nameLast(n, { same, plain, ...to }) {
  let nth = naming[n] = (naming[n] || 0) + 1, had = null; const was = begins[n], type = tool(n).type;
  for (const ms of [1500, 3000]) {
    await nap(ms); if (had !== null) await readSpools();
    if (begins[n] !== was || naming[n] !== nth || tool(n).empty || tool(n).type !== type) return;
    if (had !== null && had === keyOf(spoolNow(n))) return;
    const done = nameIn(n, { to }); nth = naming[n]; await done; had = keyOf(spoolNow(n));
  }
}
// What was chosen for a load is written at its end, and this screen can come to that late: its connection was lost, or a phone
// had its page stand still.  Has the tool a name by then, and not the one that was chosen for it, somebody has said it since:
// what it had before was forgotten with the load.  That is newer
async function nameLate(f, n) {
  const x = ofTool(f, n); if (f.said?.[n]) return nameLast(n, x.to);
  const was = begins[n], nth = naming[n]; await Promise.race([readSpools(), nap(3000)]); if (begins[n] !== was || naming[n] !== nth) return;
  if (!spoolNow(n) || isIt(n, x.to)) nameIn(n, x);
}
// Has tool n that spool?  (its roll says it, also under another name)
const isIt = (n, to) => { const is = spoolNow(n); return !!is && (keyOf(is) === keyOf(to) || (!!is.db?.spool && is.db.spool === to.db?.spool)); };
// What the macros say at the end of a tool
onLine((text) => {
  // (its question was answered, and the connection lost before the end)
  const f = ui.flow || (kept && kept.numbers?.[`LOAD ${kept.tool}`] === macro('LOAD_FILAMENT').load ? kept : null); let m;
  if ((m = /^Load aborted\. Tool (\d+)/.exec(text)) && givenUp?.tool === +m[1]) { const n = givenUp.tool; givenUp = null; forget(n).then((ok) => ok && toast(`Tool ${n} is marked as empty`)); }
  if ((m = /^Tool (\d+) is loaded\./.exec(text))) { if (chosenFor(f, +m[1])) nameLate(f, +m[1]); else setTimeout(readSpools, 1000); }
  else if ((m = /^Tool (\d+) is unloaded/.exec(text))) { past.set(+m[1], { always: true, still: unnamed(+m[1]) }); forgetOver(); }
  // (another spool is in the tool now: the one that was named here.  A
  // screen where nobody named one writes nothing, or it would take away
  // the answer given at another screen: it reads what is kept.  That the
  // old spool is gone was said when it came out, see watchSpool)
  else if ((m = /^Filament change of tool (\d+) done/.exec(text))) { const { same, plain, ...to } = [named, f?.kind === 'm600' && f].find((x) => x && x.tool === +m[1] && ofNow(x) && x.to)?.to || {}; named = null; if (to.name) nameIn(+m[1], { to }); else setTimeout(readSpools, 1000); }
  // Led from elsewhere: nothing of ours ends with it
  // (the end of one tool is not that of a row.  Aborted is all of it, though the status can still have the row of before)
  const all = /^(Load|Change) aborted/.test(text), one = /^(Tool \d+ is loaded\.|Cold pull (?:aborted|stopped|of tool \d+ ended)|Filament change of tool \d+ done)/.test(text);
  if (f && !s.running && (all || (one && !macro('_FILAMENT_QUEUE').loads?.length))) { kept = null; set({ flow: null }); }
});

// A command can be done before the screen hears that its question is closed
const closed = async (shown, ms) => { for (const end = steady() + ms; s.prompt === shown && steady() < end;) await new Promise((r) => setTimeout(r, 50)); return s.prompt !== shown; };
// A question that was answered from a page of this screen and is still open afterwards was not
// taken (the printer refused the answer): its buttons can be pressed again
export const notTaken = async (shown) => { if (!(await closed(shown, 3000))) { shown.sent = 0; set({}); } };
// One answer for each question.  It can have to wait until the printer has
// done what it is at, and the question is open until then: it can be
// answered again when the printer has refused the answer, or when it is
// still there long after the command has ended.
// Most of them move the head, heat or feed, for a printer that prints nothing: a print can have begun
// since the question came.  Only the filament change of a print goes on in one, and every way out.
const IDLE = (cmd) => goesOn(cmd) || /^(_AUTOLOAD_(LOAD|SPOOL)|_RELEASE_NOZZLE_RUN|_PRINT_AFTER_CLEAR)$/.test(cmd) || (!!CMD[cmd] && CMD[cmd][0] !== 'm600' && cmd !== '_COLD_PULL_FINISH');
// A stuck nozzle goes into the dock that the question names, or that somebody picks when the printer does
// not know the nozzle (its docks are then in the text and not at the foot): not if it is another one by
// now, or none
function otherNozzle(p, g) {
  const cmd = word(g), dock = +/\bDOCK=(\d+)/.exec(g)?.[1], there = s.p.indx_head?.nozzle_present, n = held();
  if (p.turned?.()) return 'A print has started since this question. Cancel, then start again.';
  if (there !== undefined && there !== 'present') return 'The printhead isn’t holding a nozzle.';
  if (p.footer.some((b) => word(b.gcode) === cmd)) return n === dock ? '' : `The printhead ${n >= 0 ? `now holds T${n}` : `no longer holds T${dock}`}. Cancel, then start again.`;
  return n >= 0 || p.moved?.() ? 'The nozzle in the printhead has changed since this question. Cancel, then start again.' : '';
}
// Why this answer is not sent now, or ''
// (the printer's own setup asks for a hand at a dock, too: its words are for a printer that stands still.  What it says
// before the first dock only tells what is to come, and that the screws have to be tight: that is for any time)
const DOCKHAND = /^\s*(_CAL_DOCK_(MEASURE|ASIDE)\b|_CAL_CLOSE\b.*\bDOCK=\d)/i, atDock = (p) => !!p && (buttons(p).some((b) => DOCKHAND.test(b.gcode)) || /\bmotors are off\b[^]*\bpush the head\b/i.test(p.texts.join('\n')));
// (the docks are measured with an empty head there, too: the button that begins it waits for that.  The printer parks no
// tool while its setup waits for an answer)
const DOCKS = /^\s*_CAL_DOCKS_START\b/i;
// (motors that can't be read: nobody can say that the head went into the dock, so it isn't measured.  That it is out of it, somebody can)
const KEEP = 'Keep your hands out of the printer. ';
// (the answers after which the head moves are for the screen whose hand it is, as on Dockside's own page: see whoseHand in
// rules.js.  The one that begins the docks has it for all of them.  Nothing moves after the others)
const MOVES = /^\s*_CAL_DOCK_(MEASURE|ASIDE)\b/i, byHand = (p) => buttons(p).some((b) => MOVES.test(b.gcode)), notMine = (p) => (byHand(p) && !occupied() ? whose('setup') : '');
const BEGINS = /^\s*_CAL_(DOCKS_START|AGAIN|SKIP|GO)\b/i, leads = (g) => BEGINS.test(g) && (DOCKS.test(g) || /\bSTEP=docks\b/i.test(g) || inDock() || s.p['gcode_macro CALIBRATE_PRINTER']?.step === 'docks') && (s.p.indx_toolchanger?.calibrating ?? null) === null;
const barred = (p, g) => { const cmd = word(g); if (MOVES.test(g) && notMine(p)) return `${KEEP}${WHOSE[notMine(p)]}${notMine(p) === 'theirs' ? ` ${TAKE}` : ''}`; if (DOCKHAND.test(g) && !occupied()) { const why = handWhy(); if (why && (why !== 'motors' || /^_CAL_DOCK_MEASURE$/i.test(cmd))) return KEEP + HANDS[why]; } if (DOCKS.test(g) && !occupied() && headFull()) return `${headFull()} To do that, tap Stop. Then resume setup.`; if (noHeat(g)) return noHeat().text; return !IDLE(cmd) ? '' : occupied() ? `${atDock(p) ? KEEP : ''}Print in progress. ${goesOn(cmd) ? 'Setup' : 'You'} can continue after it ends.` : cmd === '_RELEASE_NOZZLE_RUN' ? otherNozzle(p, g) : ''; };
// ... or what has to be done by hand before it.  (A printer that keeps the dock itself asks for the head in its
// setup, and goes on with nothing before: an answer to that is the one that it waits for)
// (it doesn't know of docks that were calibrated from Care, see tightNoted: its steps that fetch a tool wait for that, too)
const FETCHES = /^\s*(_CAL_(TOOLS_\w+|(HEIGHT|BIN|OFFSETS|BED|SHAPER)_RUN)\b|_ST_HEAT_RUN\b.*\bTOOL=\d)/i, ofScrews = () => { const h = handFirst(); return ['tight', 'unsure'].includes(h?.k) ? h : null; };
const hands = (g) => { const cmd = word(g).toUpperCase(), sets = goesOn(cmd), first = IDLE(cmd) || cmd === '_PRINT_AFTER_CLEAR' ? handFirst(!sets, cmd === '_PRINT_AFTER_CLEAR') || (sets && FETCHES.test(g) ? ofScrews() : null) : null; return /^_CAL_/.test(cmd) && sets && toldIn() !== null ? null : first; };
//
// The finger that tapped the page below does not answer the question
// that just came up.  For how long it has been there is counted here, by the clock that nobody sets, and not from its time
// (at, that is of steady(), see store.js): a clock that is put forward would end that half second at once.  A question that
// comes back, whoever brings it, gets another time, and so another half second
const since = new WeakMap();
const newly = () => { const p = s.prompt; if (p && since.get(p)?.at !== p.at) since.set(p, { at: p.at, t: performance.now() }); return !!p && performance.now() - since.get(p).t < 500; };
onChange(newly);
const ON_FAN = { text: 'The printer saw it stop. Continuing heats the nozzle again. If the fan still isn’t turning, filament softens above the nozzle and clogs it.', yes: 'It’s fixed, continue' };
let fanSaid = null;   // { at, fine }: the question at which somebody has said so, and for which stall of the fan
// (after these nothing moves: where one of them is all that is under way, the page that it was given on warns of nothing, see words)
const RESTS = /^(RESPOND|_\w+_(FINISH|CLOSE|LATER|NEVER|EMPTIED|EXTENDED))$/;
const fanFine = (shown) => !fanStopped() || (fanSaid?.at === shown && fanSaid.fine());
acts.prompt = async (g) => {
  const shown = s.prompt; if (!shown || newly() || shown.sent) return;
  const no = barred(shown, g); if (no) { set({}); return toast(no); }
  // (the last answer of a change lets the print go on.  The nozzle is hot by then: a fan that turned would have been seen)
  if (/^_PRINT_CHANGE_RESUME$/i.test(word(g)) && !fanFine(shown)) return fanFirst((fine) => { if (s.prompt !== shown) return toast('The printer status changed. Nothing was sent.'); fanSaid = { at: shown, fine }; return acts.prompt(g); },
    { title: 'Resume without the heat break fan?', text: 'The printer still doesn’t see the fan turning, and it may not pause this print for the fan again. Without it, filament softens above the nozzle and clogs it.', yes: 'Resume anyway', good: false });
  // ("Load again", where the printer has paused a print as nothing came out: it takes the filament out hot, and a fan that
  // stands still is a likely reason for just that.  And "Continue" in a filament change that waited so long that the printer
  // has turned the nozzle off: that heats it again.  The page about the fan lies over that question)
  if ((/^M600$/i.test(word(g)) || (/^_PRINT_CHANGE_(LOAD|PURGE)$/i.test(word(g)) && !(s.p.extruder?.target > 0))) && occupied() && !fanFine(shown)) return fanFirst((fine) => { if (s.prompt !== shown) return toast('The printer status changed. Nothing was sent.'); fanSaid = { at: shown, fine }; return acts.prompt(g); }, { asks: shown, ...ON_FAN });
  // (this question lies over all other windows, so it is put away for that long.  What it said of the last try is read by then)
  if (binGoes(g) && !fanFine(shown)) { clearErrors(); putAway(shown, true); return fanFirst((fine) => { if (binAway() !== shown) return toast('The printer status changed. Nothing was sent.'); away = null; fanSaid = { at: shown, fine }; s.prompt = shown; return acts.prompt(g); },
    { text: 'The printer saw it stop. Continuing the print heats the nozzle. If the fan still isn’t turning, filament softens above the nozzle and clogs it.', yes: 'It’s fixed, continue' }); }
  // (an answer after which the head moves, or fetches a tool: not from within a dock.  That is every one
  // but the ways out and those within a print, as a printer that is not homed homes for it.  The printer's own
  // setup asks for its hands itself)
  const cmd = word(g).toUpperCase(), sets = goesOn(cmd), first = hands(g);
  if (first?.k === 'nozzle') return acts.recover(); if (askHand(first?.k)) return; if (!sets && first) { set({}); return toast(first.text); }
  if (starts(g) && stillMoves()) return set({});
  const k = CMD[word(g)], abort = /_(ABORT|DISMISS)$/.test(word(g));
  // A material in the printer's offer: the vendor and color come next, and then the load
  const into = word(g).toUpperCase() === '_AUTOLOAD_LOAD' ? offerOf(shown) : -1, type = /\bFILAMENT=(\S+)/i.exec(g)?.[1];
  if (into >= 0 && type && givesWay()) return acts.autopick(`${offerIs(shown)},${type}`);
  // (a filament change that a question of the printer offers is for the print that it was asked in)
  if (cmd === 'M600' && !/\bJOB=/i.test(g)) g += shown.of || '';
  // (the printer looks once more itself: at the fan, for what heats the nozzle in a print or lets it go on, and for a print that is
  // due, at the spools that it was scheduled with)
  const checks = cmd === '_PRINT_AFTER_CLEAR' ? dueSpools() : occupied() && (/^(M600|_PRINT_CHANGE_(LOAD|PURGE|RESUME))$/.test(cmd) || binGoes(g)) ? fanLine(fanStopped()) : '';
  // (which screen begins the docks is kept first, or they don't begin.  For the others it is as good as they can)
  if (leads(g)) {
    shown.sent = steady(); set({}); const kept = await takeHand('setup', false); shown.sent = 0; if (s.prompt !== shown) return toast('The printer status changed. Nothing was sent.');
    if (!kept && DOCKS.test(g)) { set({}); return toast('The printer didn’t save that a dock calibration begins, so nothing was sent. Try again.'); } if (barred(shown, g)) return set({});
  }
  clearErrors(); shown.rests = RESTS.test(cmd) && !binGoes(g);
  if (ui.flow?.state === 'ask' && known(shown) && (k || abort)) {
    const mine = () => ui.flow?.state === 'ask' && ui.flow.shown === shown;
    givenUp = word(g) === '_LOAD_FILAMENT_ABORT' && wasEmpty(ui.flow) ? { tool: ui.flow.tool, shown } : null;
    const up = givenUp, end = () => { if (givenUp === up) givenUp = null; };
    shown.then = abort ? null : k[2]; shown.sent = steady(); ui.flow.note = ''; set({});
    const ok = await gcode(checks + g);
    if (up) { if (ok) setTimeout(end, 3000); else end(); }   // (its words can come a little after it is done)
    if (cut(ok, ui.flow)) return;
    // (an offer that somebody has only closed in Mainsail is still open at the printer, and it then doesn't say that this page is over)
    if (ok && cmd === '_COLD_PULL_FINISH' && !(await closed(shown, 1500)) && s.prompt === shown) promptLine('// action:prompt_end');
    if (ok ? !(await closed(shown, 10000)) : s.prompt === shown || (mine() && ui.flow.covered)) {
      shown.sent = 0; if (mine() && !ok) ui.flow.note = takeError();
      return set({});
    }
    if (mine()) goOn();
    if (ok === null && ui.flow?.kind === 'm600') return finish();
    if (!ok && ui.flow && !known(s.prompt)) set({ flow: { ...ui.flow, state: 'failed', note: takeError() } });
    else if (ok && !known(s.prompt) && ui.flow?.state === 'work') ready();
    else set({});
    return;
  }
  // Any other question
  const alone = starts(g) ? onlyAlone(() => hands(g)?.label || '') : undefined; shown.sent = steady(); late++;
  if (/^_AUTOLOAD_(LOAD|SPOOL)$/.test(cmd) && givesWay()) ui.flow = null;   // a new load: the page of the last one is done with
  // (a delayed print is as sliced.  A printer that keeps the tools with it puts them back by itself; for one
  // that does not they are set behind the answer: an answer that is refused changes nobody's tools)
  const ok = await gcode(checks + (cmd === '_PRINT_AFTER_CLEAR' && canMap() && !keeps() ? `${g}\n${AS_SLICED}` : g), alone);
  const open = () => { shown.sent = 0; shown.tried = true; };   // (it is still asked, whatever that answer did: see stuck)
  late--; if (!ok) open(); else closed(shown, 3000).then((c) => { if (!c) { open(); set({}); } });
  // It had to wait, and so it has closed the next question of the macro
  // instead of its own: nobody can have answered that one yet
  if (ok && !s.prompt && s.ended !== shown && known(s.ended) && !s.ended.sent) s.prompt = { ...s.ended, at: steady() };
  if (!late && ui.flow?.ready) { ui.flow.ready = false; if (!known(s.prompt) && ui.flow.state === 'work') finish(); }
  if (!ok && ui.flow?.state === 'ask' && known(s.prompt)) ui.flow.note = takeError();
  set({});
};
const look = { primary: 'primary', error: 'bad', warning: 'warn', info: '', secondary: '' };
// Answers that start a print or send the head into a dock are held, as on a page.  So is the load of a spool
// that was held to the reader, or chosen from the printer's own list: nothing is asked after it
const HOLD = /^(_PRINT_AFTER_CLEAR|_RELEASE_NOZZLE_RUN|M600)$/i, LOADS = /^\s*_AUTOLOAD_SPOOL\b.*\b(SCAN|SPOOL)=/i;
// Those are not sent behind another command either (waitsBehind in rules.js).  The other answers are: while a load, a change, a
// cold pull or a step of its setup waits for one, the printer refuses whatever a screen would begin beside it
const starts = (g) => !occupied() && (/^(_PRINT_AFTER_CLEAR|_RELEASE_NOZZLE_RUN|_AUTOLOAD_LOAD)$/i.test(word(g)) || LOADS.test(g));
// (each of these lets a print go on that was paused for the full bin.  Without such a pause they only set the count.  The
// question comes a moment before the status that says so: "Go on anyway" is there in such a pause only)
const binGoes = (g) => (binAsks() || (occupied() && !!s.prompt && buttons(s.prompt).some((b) => /^_WASTEBIN_GO_ON$/i.test(word(b.gcode))))) && /^_WASTEBIN_(EMPTIED|GO_ON|EXTENDED)$/i.test(word(g));
const onHold = (g) => HOLD.test(word(g)) || LOADS.test(g) || binGoes(g), behind = (g) => onHold(g) && starts(g) && waitsNow();
const pb = (p) => (b) => { const hold = onHold(b.gcode); return btn(b.label, 'prompt', { arg: b.gcode, cls: look[b.color] ?? '', hold, sub: hold ? 'Hold' : '', off: !!p.sent || (hold && (s.running > 0 || behind(b.gcode))) || !!barred(p, b.gcode) }); };
// (said once, for the first of its buttons that is off.  The ways out stay.  That the printer still moves isn't said where words does it)
const whyOff = (p) => { const no = buttons(p).map((b) => barred(p, b.gcode)).find(Boolean) || (unsafe(p) ? KEEP + HANDS[occupied() ? 'print' : handWhy()] : worksOn() && (!handFor(p) || dueAt(p)) && buttons(p).some((b) => behind(b.gcode)) ? WAIT : ''); return no ? `<p class="w err">${icon('warn', 30)}<span>${esc(no)}</span></p>` : ''; };
// A question that sends a hand into the printer and keeps no scheduled print from starting.  (Those of a load, of a cold pull under way and of
// a calibration do: the printer waits for them.)  While such a print can start by itself, see startsSoon, the warning is there in place of
// these words, and once it has started nobody is sent in either.  Its answers stay.  [which one, what is to be done, the words that ask for it, what
// can be answered all the same (null: this one is asked about that print, which waits for it)]
const has = (re) => (p) => buttons(p).some((b) => re.test(word(b.gcode)));
const BYHAND = [[has(/^_COLD_PULL_FINISH$/i), 'inspect the tip and reattach the PTFE tube', /\b(tip|tube)\b/i, 'If that’s done already, tap Finish.'],
  [has(/^_WASTEBIN_EMPTIED$/i), 'empty the waste bin', /\bempty (it|the bin)\b/i, 'If it’s empty already, tap Emptied.'],
  [has(/^_ST_HEAT_RUN$/i), 'clear the bed', /\bclear everything\b/i, 'Start the test only if the bed is clear already.'],
  [has(/^_SETUP_START$/i), 'get the printer ready for this', /\bin its dock\b/i, 'Start only if every nozzle is in its dock already, the printhead is empty and the bed is clear.'],
  [has(/^_PRINT_AFTER_CLEAR$/i), 'clear the plate', /\bremove the other print\b/i, null],
  [has(/^_HEATBREAK_FAN_CLOSE$/i), 'check the fan', /\bcheck the fan\b/i, ''],
  [has(/^_FILAMENT_STUCK_CLOSE$/i), 'check the filament', /\b(spool|trim)\b/i, ''],
  [has(/^_RELEASE_NOZZLE_RUN$/i), 'check that dock', /\bmust be empty\b/i, 'Release the nozzle only if the dock that it came from is empty already.'],
  [(p) => atDock(p) && ['none', '', undefined].includes(macro('CALIBRATE_PRINTER').step), 'move the printhead', /\bpush the head\b/i, '']];
const handFor = (p) => BYHAND.find(([is]) => is(p)), dueAt = (p) => ((handFor(p)?.[3] ?? null) !== null ? startsSoon() : null);
// (Pause lies under the question, and once that is gone nothing asks for the bin.  A print that a computer sends is paused there)
const isBin = has(/^_WASTEBIN_EMPTIED$/i), there = () => (hostJob() ? ' at the computer' : '');
const laterBin = () => `To empty the waste bin, tap Later and pause the print${there()}. Then tap Bin emptied under Care, Waste bin.`;
// (that the head moves for something else, in place of what there is to do by hand.  Shown at once, and read aloud when it takes longer: tell in app.js)
const moving = (says = 'The printer is still moving.') => `<p class="w err${worksOn() ? '' : ' mute'}">${icon('warn', 30)}<span>${KEEP}${says}</span></p>`;
// (nor is anybody sent in while the head moves or something heats, whoever began it: the printer asks some of it only after it has fetched the tool.
// In a pause it can move as well, for a filament change from another screen.  The print itself has to be paused before a hand goes in.
// begun: another print than when it asked.  To the bin that is nothing: it is as full for that one.  And what the printer does only at rest waits for the
// end of each print, also where this page has heard of the question after that began: a pause is no use to it, and what lies on the bed is the print)
const atRestOnly = has(/^(_ST_HEAT_RUN|_SETUP_START|_RELEASE_NOZZLE_RUN|_PRINT_AFTER_CLEAR)$/i);
function words(p, first) {
  const [, before, asks, all] = handFor(p) || [], due = before && dueAt(p), begun = before && !isBin(p) && occupied() && (p.turned?.() || atRestOnly(p)), print = begun || (before && fansRun()), moves = before && atWork(!!p.sent && p.rests), l = (x) => x.map((t) => `<p>${esc(t)}</p>`).join(''); if (!due && !print && !moves) return l(p.texts);
  const rest = p.texts.filter((t) => !asks.test(t));   // (none of them asks for it: the printer has other words by now, and all of them go)
  return `${due ? first(due, before) : print ? `<p class="w err">${icon('warn', 30)}<span>${KEEP}Print in progress.</span></p>` : moving(buttons(p).some((b) => behind(b.gcode)) ? WAIT : undefined)}${rest.length < p.texts.length ? l(rest) : ''}${due && all ? `<p>${all}</p>` : print && !begun ? `<p>${isBin(p) ? laterBin() : `Pause the print${there()} before you ${before}.`}</p>` : ''}`;
}
// Some steps ask without a way out, as the next one is always due.  Not when a print came in between: the
// macro that waits can be ended then, which leaves that print alone.  Nor when every answer has to wait for
// something that is done on another page, such as the screws of the docks, or for the chamber, as all of them heat
const END = { load: ['End load', '_LOAD_FILAMENT_ABORT', 'LOAD'], change: ['End load', '_LOAD_FILAMENT_ABORT', 'LOAD'], cold: ['End cold pull', '_COLD_PULL_ABORT', 'PULL'] };
function wayOut(f, p) {
  const e = END[f.kind], all = buttons(p), waits = (b) => ['setup', 'screws', 'measuring'].includes(hands(b.gcode)?.k); if (!e || !all.length || !all.every((b) => (occupied() ? barred(p, b.gcode) : waits(b) || noHeat(b.gcode)))) return [];
  const no = all.map((b) => new RegExp(`\\b${e[2]}=\\d+`).exec(b.gcode)?.[0]).find(Boolean);
  return [{ label: e[0], color: 'error', gcode: `${e[1]}${no ? ` ${no}` : ''}` }];
}
// The way on at the right, the way out at the left
// (each button of the question for the full bin goes on with the print.  Here it can also be put away: to cancel the print,
// or to look first.  Resume brings it back)
// (for as long as it is that pause.  The status says so a moment after the question: until it has, it may still come.  A
// connection that was lost brings its question back by itself)
//   Any other question can be put away when this screen can't answer it: it has no button that can be pressed, or one was and
// it is still there, as the printer refused it.  Else a print that runs could only be stopped behind it.  That is no answer:
// the printer goes on asking until it says that it is over (s.ends), and the page names it for that long.  (The guided steps
// have ways out of their own)
let away = null; const SOON = 5000, awayOf = (bin) => `${session()}${bin ? ` ${job()}` : ''}`;
const putAway = (p, bin) => { away = { p, bin, of: awayOf(bin), at: performance.now(), told: false, ends: s.ends }; s.prompt = null; };
export const askAway = () => {
  if (away?.bin && binAsks()) away.told = true;
  if (away && (s.prompt || away.of !== awayOf(away.bin) || (away.bin ? !binAsks() && (away.told || performance.now() - away.at > SOON) : away.ends !== s.ends))) away = null;
  return away?.p || null;
};
export const binAway = () => (askAway() && away.bin ? away.p : null);
// (a question of the printer's setup: Home has a button of its own for that, and one is enough)
export const calAway = () => !!askAway() && buttons(away.p).some((b) => /^_CAL_/i.test(word(b.gcode)));
const binOnly = (p) => buttons(p).length > 0 && buttons(p).every((b) => binGoes(b.gcode)), stuck = (p) => !known(p) && (!!p.tried || buttons(p).every((b) => occupied() && barred(p, b.gcode)));
const leaves = (p) => !p.sent && (binOnly(p) ? binAsks() : stuck(p));
acts.asklater = () => { const p = s.prompt; if (p && leaves(p)) putAway(p, binOnly(p)); set({}); };
acts.askback = () => { const p = askAway(); if (p) { away = null; p.at = steady(); s.prompt = p; } set({}); };
export const binBack = () => { if (!binAway() || binFill() < 1) return false; acts.askback(); return true; };
const foot = (p, more = [], out = '', slot = dueSlot(dueAt(p), p)) => `<div class="acts ${slot ? 'slots' : 'two'}">${slot}${out}${binOnly(p) || stuck(p) ? btn('Later', 'asklater', { off: !leaves(p) }) : ''}${[...more, ...p.footer].sort((a, b) => (a.color === 'primary') - (b.color === 'primary')).map(pb(p)).join('')}</div>`;
// (said when it takes longer than a moment)
const queued = (p) => (p.sent && steady() - p.sent > 700 ? `<p class="sense">${icon('clock', 30)}Response ${commandsHeld() ? 'not sent yet. Checking the connection.' : 'sent. The printer will process it after the current operation.'}</p>` : '');

export function flow() {
  // (a row of unloads or purges is one command: which tool it is at is in
  // the message of the printer)
  const now = ui.flow.tools?.length > 1 && /\bT(\d+)$/.exec(s.p.display_status?.message || '')?.[1];
  const f = now && ui.flow.state === 'work' ? { ...ui.flow, tool: +now } : ui.flow, p = ui.flow.covered ? ui.flow.shown : s.prompt, list = STEPS[f.kind], at = list.findIndex((x) => x[0] === f.step), done = f.state === 'done', slot = f.state === 'failed' ? dueSlot(dueNow(f), ui.flow, f.state) : '';
  // (coming: a load that has not fed yet, and the tool has what it had)
  const lf = macro('LOAD_FILAMENT'), coming = lf.fed === false && f.step === 'push' && f.kind !== 'cold' ? tint(lf.spool?.color) || '#8fa6ad' : null;
  const t = tool(f.tool >= 0 ? f.tool : 0), was = f.from?.find((x) => x.n === f.tool) || (f.kind === 'm600' ? wasIn(f.tool) : null), oldC = was?.color || (f.kind === 'm600' ? t.color : null), newC = ofTool(f, f.tool).to?.color || coming || (f.kind === 'cold' ? '#f1efe8' : f.kind === 'unload' ? null : t.color || oldC);
  const left = macro('_FILAMENT_QUEUE').loads?.map((l) => /TOOL=(\d+)/.exec(l)?.[1]).filter(Boolean) || [];
  // (the change of a print has no Abort, and without a new filament there is no other way on: the way out is that of the print)
  const ends = f.kind === 'm600' ? btn('Cancel print', 'cancel', { cls: 'bad', ico: 'close' }) : '';
  return `<header><h1>${TITLE[f.kind]} <span>tool ${f.tool >= 0 ? f.tool : ''}</span></h1><span class="sub">${left.length ? `Next up: tool${left.length > 1 ? 's' : ''} ${left.join(', ')}` : ''}</span></header>
  <div class="flow"><ol class="steps">${list.map(([k, l], i) => `<li class="${done || i < at ? 'past' : i === at ? (f.state === 'ask' ? 'ask' : 'now') : ''}"><i>${done || i < at ? icon('check', 26) : i + 1}</i>${l}</li>`).join('')}</ol>
  <div class="art">${art(f.step, esc(oldC), esc(newC), f.tool, f.state)}</div><div class="say ${f.state === 'ask' && p?.texts.join('').length > 240 ? 'long' : ''}">${f.state === 'ask' && p ? asking({ ...f, note: messageOf(f.note) }, p) : done ? finished(f) : f.state === 'failed' ? failed(f) : working(f)}</div></div>
  ${f.state === 'ask' && p ? (f.kind === 'm600' && fault() ? `<div class="acts two">${ends}${btn('Recover nozzle', 'recover', { cls: 'primary', ico: 'warn', off: s.running > 0 })}</div>` : astray(f) ? `<div class="acts two">${ends}${goOnBtn(astray(f))}</div>` : foot(p, wayOut(f, p), ends)) : done ? `<div class="acts two">${(f.each ? f.tools : [f.tool]).some((n) => tool(n).stale) && !['unload', 'purge', 'clean'].includes(f.kind) ? btn('Measure offsets', 'measure', { ico: 'target' }) : dueNow(f) ? dueBtn(dueNow(f), { cls: '', ico: 'close' }) : '<i></i>'}${btn('Done', 'flowend', { cls: 'primary' })}</div>` : f.state === 'failed' ? `<div class="acts ${slot ? 'slots' : 'two'}">${slot}${s.p.extruder?.target > 0 && !printing() ? btn('Cool down', 'cooldown', { off: s.running > 0 }) : again(f) ? btn('Close', 'flowend') : slot ? '' : '<i></i>'}${again(f) ? goOnBtn(again(f)) : btn('Close', 'flowend', { cls: dueNow(f) ? '' : 'primary' })}</div>` : '<div class="acts note">This step can’t be paused. In an emergency, tap STOP twice.</div>'}`;
}
// (what came up behind a question, and why something that was begun on its page was not sent: with its heading, as it can be about something else)
const came = (e) => (!e ? '' : `<p class="w err came">${icon('warn', 30)}<span>${esc(headed(e))}${esc(messageOf(e.text))}</span></p>`);
function asking(f, p) {
  const sensor = ['push', 'swap'].includes(f.step) && f.kind !== 'cold', seen = tool(f.tool).seen, fresh = f.step !== 'swap' || f.gone || f.fed;
  // (which filament the load is for: chosen here, or known to the printer.  Else it is asked here: the screen that knows it can
  // have been loaded anew, or be gone.  In a change of a print it is asked in any case.  Not at a screen that only looks: it can't tell
  // the printer, and would show here what nobody else has)
  const load = ['load', 'change'].includes(f.kind) && ['push', 'check'].includes(f.step), said = f.said?.[f.tool], is = load && !said ? f.each?.[f.tool] || (f.to ? null : heldBy()) : null;
  const asks = !lookOnly() && (f.kind === 'm600' ? ['swap', 'check'].includes(f.step) : load && !f.to && !is), into = f.kind === 'm600' ? f.to : said;
  const off = f.kind === 'm600' && (fault() ? `${faultText()}. Return the nozzle to its dock first.` : astray(f) ? (astray(f).lost ? 'The printhead is empty. Continue the change to pick the tool up again.' : 'The nozzle isn’t in the waste bin. Continue the change to move it back there.') : '');
  return `<h2>${esc(p.title)}</h2>${off ? `<p class="w err">${icon('warn', 30)}<span>${esc(off)}</span></p>` : `${whyOff(p)}${is ? `<p class="forit"><i style="background:${esc(is.color)}"></i>${esc([is.type, is.name, rollText(is)].filter(Boolean).join(', '))}</p>` : ''}${words(p, dueFirst)}`}${p.groups.map((g) => `<div class="group">${g.map(pb(p)).join('')}</div>`).join('')}
    ${asks && load && !into ? `<p>This screen doesn’t know which spool it is.</p>` : ''}${asks ? `<button class="spoolin" data-act="spoolask">${into ? `<i style="background:${esc(into.color || '#8fa6ad')}"></i><span>New spool <b>${esc([into.name, rollText(into)].filter(Boolean).join(', '))}</b></span>` : `<i class="none"></i><span>Which spool are you loading?</span>`}${icon('right', 26)}</button>` : ''}
    ${queued(p) || (f.note ? `<p class="w err came">${icon('warn', 30)}<span>${esc(f.note)}</span></p>` : sensor && seen !== null ? `<p class="sense ${seen && fresh ? 'good' : ''}">${icon(seen && fresh ? 'check' : 'filament', 30)}${!seen ? 'No filament detected at the inlet' : fresh ? 'Filament detected at the inlet' : 'There’s filament at the inlet. Make sure it’s the new one.'}</p>` : '')}${p.why && p.why !== f.note ? came({ text: p.why }) : ''}${refused()?.text !== f.note ? came(refused()) : ''}`;
}
function working() {
  const e = s.p.extruder || {}, hot = e.target > 0, cools = hot && e.temperature > e.target + 5, k = hot ? Math.min(1, Math.max(0, (e.temperature - 25) / (e.target - 25))) : 0;
  return `<h2>${esc(s.p.display_status?.message || (ui.flow?.kind === 'clean' ? 'Cleaning the nozzle' : 'Working'))}</h2><div class="bignum ${hot ? 'hot' : ''}"><b>${held() >= 0 ? deg(e.temperature) : '--'}</b><span>${hot ? `Nozzle ${cools ? 'cooling' : 'heating'} to ${deg(e.target)}` : 'Nozzle heater off'}</span></div><div class="bar hotbar"><i style="width:${k * 100}%"></i></div><p>Keep your hands out of the printer.</p>`;
}
// (what is left to do by hand is said only when no scheduled print can start by itself: see startsSoon.  After one that failed that is to look at it)
const dueNow = (f) => (f.state === 'failed' || ['unload', 'clean'].includes(f.kind) ? startsSoon() : null);
const leftFor = (f, says, hand, before) => { const due = dueNow(f); return due ? `<p>${says}</p>${dueFirst(due, before)}` : atWork() ? `<p>${says}</p>${moving()}` : `<p>${says} ${hand}</p>`; };
function finished(f) {
  const t = tool(f.tool), many = f.tools?.length > 1;
  if (f.kind === 'unload') return `<h2>${many ? `Tools ${f.tools.join(', ')} are unloaded` : `Tool ${f.tool} is unloaded`}</h2>${leftFor(f, 'The filament tip is now 55 mm from the nozzle.', 'Pull the filament out of each unloaded tool by hand.', 'pull the filament out')}${many || t.seen === null ? '' : `<p class="sense ${t.seen ? '' : 'good'}">${icon(t.seen ? 'filament' : 'check', 30)}${t.seen ? 'Filament still detected' : 'No filament detected'}</p>`}`;
  if (f.kind === 'clean') return `<h2>Cleaning complete</h2><p>The printer purged the nozzle, wiped it on the brush while the filament was soft, and parked the tool.</p>${leftFor(f, 'Burnt-on plastic can stay on.', 'Clean that off by hand.', 'clean the nozzle by hand')}`;
  if (f.kind === 'purge') return `<h2>Purge complete</h2><p>The printer purged 25 mm of filament into the waste bin, wiped the nozzle, and parked the tool.</p>`;
  // (what was chosen here is written a moment later, see nameLate and nameLast.  told: the printer has loaded what was chosen for it)
  const went = (n) => { const x = tool(n), to = f.said?.[n] || (f.told?.includes(n) && ofTool(f, n).to); return spoolNow(n) || !to?.name ? x : { ...x, vendor: to.vendor, name: to.name, color: to.color || x.color }; };
  if (many && f.each) return `<h2>Tools ${f.tools.join(', ')} are loaded</h2>${f.tools.some((n) => tool(n).stale) ? `<p class="w err">${icon('warn', 30)}<span>Measure the offsets of ${f.tools.filter((n) => tool(n).stale).map((n) => `T${n}`).join(', ')} before printing with multiple tools.</span></p>` : ''}${f.tools.map(went).map((x) => `<p class="forit"><i style="background:${esc(x.color)}"></i>T${x.n}: ${esc([x.type, x.name].filter(Boolean).join(', '))}</p>`).join('')}`;
  const { vendor, name } = went(f.tool);
  return `<h2>${many ? `Tools ${f.tools.join(', ')} are loaded` : `Tool ${f.tool} is loaded`}</h2><p>${esc([...[vendor, t.type].filter((x) => x && !` ${name} `.toLowerCase().includes(` ${x.toLowerCase()} `)), name].filter(Boolean).join(' '))}</p>${t.stale ? `<p class="w err">${icon('warn', 30)}<span>Measure the offsets for this nozzle before printing with multiple tools.</span></p>` : ''}`;
}
// The change of a print stopped in the middle: M600 goes on with it, where it stopped
const again = (f) => { const left = f.kind === 'm600' && changeLeft(); return left && left.tool === f.tool ? left : null; };
// ... and nothing else does, when its nozzle came off or left the bin while a question of it is asked
const astray = (f) => { const left = !fault() && !s.prompt?.sent && again(f); return left && !atWork() && (left.lost || s.p.indx_nozzle_cleaner?.in_cleaner === false) ? left : null; };
// (from here, from the print's page, and from the one about a nozzle that came off.  The new filament can be in the tool
// already: the sensor doesn't tell it from the old one)
// (the printer is asked first whether it is this change still: somebody can have gone on with it, or with the print, at
// another screen)
let asksOn = false;
// (ok: what has to hold still when the fan has been asked about)
export const carryOn = (ok) => (changeLeft() && !atWork() ? fanFirst((fine) => (!ok || ok() ? changeOn(fine, ok) : toast('The printer status changed. Nothing was sent.')), ON_FAN) : set({}));
acts.changeon = () => carryOn();
const changeOn = async (fine, ok) => {
  const left = changeLeft(), of = job(), still = () => { const x = changeLeft(); return !!x && (!ok || ok()) && !atWork() && ['tool', 'step', 'change', 'lost', 'script'].every((k) => x[k] === left[k]) && (fine() || fine.no); }; if (asksOn || !left || atWork()) return set({});
  clearErrors(); asksOn = true; const no = await asSeen(still)(); asksOn = false;
  if (no && live() && job() === of && !fine()) return fine.ask();   // (a print that has ended meanwhile: that is what is said)
  if (no) { set({}); return live() ? addError(no, 'Filament change not continued') : undefined; }
  const n = left.tool, f = ui.flow?.kind === 'm600' && ui.flow.tool === n ? ui.flow : null; if (known(s.prompt)?.[0] === 'm600') s.prompt = null;
  startFlow({ kind: 'm600', tool: n, tools: [n], from: f?.from ?? [tool(n)], to: f?.to ?? null, fed: !!(f?.fed || f?.gone) || !['unloading', 'unloaded'].includes(left.step) }, fanLine(fine.said()) + left.script);
};
// (a printer that has refused it at once has moved nothing: then it isn't sent to the waste bin)
const failed = (f) => `<h2>Operation failed</h2>${dueNow(f) ? dueFirst(dueNow(f), 'check the printer') : ''}<p class="w err">${icon('warn', 30)}<span>${esc(messageOf(f.note))}</span></p><p>${s.p.extruder?.target > 0 ? `The nozzle heater is still set to ${deg(s.p.extruder.target)}.` : 'The nozzle heater is off.'}${['purge', 'clean', 'load', 'change'].includes(f.kind) && !((notSent(f.note) || /, so nothing was done\b/.test(f.note)) && s.p.indx_nozzle_cleaner?.in_cleaner === false) ? ' The printhead may still be in the waste bin. Select Home under Control to move it out.' : ''}</p>${dueNow(f) ? '' : atWork() ? moving() : `<p>${again(f) ? 'Check the printer. Then continue the filament change where it stopped.' : 'Check the printer before trying again.'}</p>`}`;
acts.flowend = () => set({ flow: null });
// A print has begun: what the page of a load, unload or cleaning says at its end is to be done by hand in the
// printer, and that is over.  (Called while the page is being drawn)
export function closeOver() {
  const f = ui.flow; if (!f || f.kind === 'm600' || !['done', 'failed'].includes(f.state)) return;
  ui.flow = null;
  setTimeout(() => (f.state === 'failed' && f.note ? addError(`${f.note.replace(/[^.!?]$/, '$&.')} A print has started since. Keep your hands out of the printer.`, `${TITLE[f.kind]} T${f.tool} failed`) : toast('A print has started. Keep your hands out of the printer.')), 0);
}
acts.measure = () => { set({ flow: null }); acts.cal('offsets'); };

// (a hand at a dock is asked for only while handStep says yes, as on Dockside's own page: see watchHand.  In a print the
// answer is no without asking)
const unsafe = (p) => { if (!atDock(p)) return false; watchHand(() => live() && !occupied() && atDock(s.prompt)); return occupied() || handWhy() !== '' || notMine(p) !== ''; };
// (its title is part of what it asks for)
export const titleOf = (p) => (unsafe(p) ? p.title.replace(/\bpush the head into dock (\d+)/i, 'Dock $1').replace(/\bpush the head\b.*/i, 'Printhead position') : p.title);
// The plain dialog, for every other prompt
export const dialog = (p) => `<div class="veil"><section class="dlg plain" role="dialog" aria-labelledby="dlg-title" data-dlg="prompt ${p.at}" data-esc="${leaves(p) ? 'asklater' : ''}"><h2 tabindex="-1"><span id="dlg-title">${esc(titleOf(p))}</span></h2><div class="body">${whyOff(p)}${unsafe(p) && !dueAt(p) ? '' : words(p, dueSays)}${p.why ? `<p class="w err">${icon('warn', 30)}<span>${esc(messageOf(p.why))}</span></p>` : ''}${notMine(p) === 'theirs' ? `<div class="group">${btn('Take over', 'docktake', { arg: 'setup', tag: seen(p.at), hold: true, off: !!p.sent, sub: 'Hold' })}</div>` : ''}${p.groups.map((g) => `<div class="group">${g.map(pb(p)).join('')}</div>`).join('')}${offerOf(p) >= 0 && !buttons(p).some((b) => ofScan(b.gcode)) ? `<div class="group">${btn('Another material', 'autopick', { arg: offerIs(p), ico: 'filament', off: !!p.sent })}</div>` : ''}${queued(p)}${came(lastMessage())}</div>${foot(p)}</section></div>`;

// The tool, its drive gears and the strand: what the hand has to do
export function art(step, oldC, newC, n, state) {
  const body = '#3a5a66', line = '#5d818e', C = 130;
  const strand = (c, y1, y2) => (c ? `<rect x="${C - 9}" y="${y1}" width="18" height="${y2 - y1}" rx="3" fill="${c}" stroke="#ffffff30" stroke-width="1.500"/>` : '');
  const arrow = (up) => { const y = 64; return `<g transform="translate(196 ${y})" fill="none" stroke="#ffb257" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="${up ? 'M0 60V0M-20 20 0 0l20 20' : 'M0 0v60M-20 40 0 60l20-20'}"/></g>`; };
  const look = { pull: [strand(oldC, 0, 118), arrow(true)], out: [strand(oldC || newC, 0, 118), arrow(true)], swap: [strand(newC, 0, 148), arrow(false)], push: [strand(newC, 0, 160), arrow(false)], tube: ['', arrow(true)],
    unload: [strand(oldC, 0, 250), ''], pick: ['', ''], dock: [strand(newC, 0, 388), ''], resume: [strand(newC, 0, 388), ''], prep: ['', ''], pack: [strand(newC, 0, 388), ''], look: ['', ''] }[step] || [strand(newC, 0, 388), ''];
  const drop = ['feed', 'check', 'flush'].includes(step) && newC ? `<path d="M130 404c10 8-14 14-4 24s22 4 16 16-30 6-34 14" fill="none" stroke="${newC}" stroke-width="9" stroke-linecap="round"/>` : '';
  return `<svg viewBox="0 0 260 480" aria-hidden="true">
   <rect x="${C - 20}" y="118" width="40" height="22" rx="5" fill="${line}"/><rect x="70" y="138" width="120" height="78" rx="12" fill="${body}"/>
   <g fill="${body}"><rect x="74" y="228" width="112" height="16" rx="6"/><rect x="74" y="254" width="112" height="16" rx="6"/><rect x="74" y="280" width="112" height="16" rx="6"/><rect x="74" y="306" width="112" height="16" rx="6"/><rect x="102" y="214" width="56" height="112"/><path d="M88 330h84v30l-28 28v10h-28v-10l-28-28z"/></g>
   <rect x="${C - 12}" y="140" width="24" height="250" fill="#0f1d23"/>${look[0]}
   <g fill="#93abb3" stroke="#0f1d23" stroke-width="3"><circle cx="${C - 27}" cy="178" r="18"/><circle cx="${C + 27}" cy="178" r="18"/></g><g fill="#0f1d23"><circle cx="${C - 27}" cy="178" r="5"/><circle cx="${C + 27}" cy="178" r="5"/></g>
   ${drop}${look[1]}${n >= 0 ? `<g><circle cx="34" cy="296" r="27" fill="#e6f0f2"/><text x="34" y="307" text-anchor="middle" font-size="32" font-weight="700" fill="#0d191e">${n}</text></g>` : ''}</svg>`;
}
