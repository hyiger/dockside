// Home: the printer when it does not print, and the print when it does
import { heightText, letHeight } from './height.js';
import { backs, stands, backupSays, poorBackups } from './files.js';
import { unwrap } from '../api/moonraker.js';
import { s, gcode, chamber, chamberLost, plugNow, takeError, clearErrors, rpc, fileUrl, lookOnly, readProfiles, job, session, toldSince, statusNow, addError, renew, live, afterCut, commandsOpen, commandsHeld, askFirst, endedBy, LOST, asSeen, alike, thisJob, thisPause, samePause, printDo, forPrint, looksFor, sentAgain } from '../store.js';
import { filling, selection } from './filament.js';
import { startsSoon, plateRow, waiting, cancelLater, lateText, waitText, leftToDo, plateClear, plateTag, mapped, over, mark, canTidy, tidiesUp, tidyUp } from './plate.js';
import { setupSays } from './setup.js';
import { pullOpen, askOpen, askGone, binBack, binAway, askAway, calAway, titleOf } from './flow.js';
import { cams } from './cam.js';
import { reached, printFile, printName, ui, set, acts, icon, btn, esc, deg, hm, clock, heatBtn, timeLeft, leftText, finishText, titled, plainName, tools, tool, held, printing, occupied, hostJob, macro, cols, toolCard, swatch, head, fault, faultText, recover, recoverText, failedChange, pressed, seen, toast, atRest, atWork, worksOn, workLine, KEEP_OUT, coolDown, pausedWith, wrongTool, changeLeft, goOnBtn, objectsLeft, allSkipped, binAsks, toHear } from '../ui.js';

const lit = () => (s.p['led chamber_light']?.color_data?.[0]?.[3] || 0) > 0;
// (the camera of the printer, when it has one, at any time: in a print the page of the print has it
// beside the picture of the model)
const topRight = () => `${cams().length && !printing() ? `<button class="lamp" data-act="viewcam" aria-label="Camera">${icon('cam', 36)}</button>` : ''}<button class="lamp ${lit() ? 'lit' : ''}" data-act="light" data-arg="${lit() ? 0 : 1}" ${pressed(lit())} aria-label="Chamber light">${icon('light', 36)}</button><b>${clock()}</b>`;
// Also a tool in its dock can have a temperature waiting for it
const hot = () => s.p.extruder?.target > 0 || s.p.heater_bed?.target > 0 || !!s.p.indx_toolchanger?.targets?.some((t) => t > 0);
acts.cooldown = () => (occupied() ? toast('Print in progress') : coolDown('TURN_OFF_HEATERS'));
// (on: what the button said when it was tapped, and not the other way round from how it is by then)
acts.light = (on) => gcode(`SET_LED LED=chamber_light WHITE=${+on ? 0.5 : 0}\nSET_PIN PIN=aux_light VALUE=${+on ? 1 : 0}`);

export function temps(cls = '') {
  const { extruder: e = {}, heater_bed: b = {} } = s.p, n = held();
  const one = (k, ico, label, o, act) => `<button class="temp ${o.target > 0 ? 'hot' : ''}" data-act="${act}" data-arg="${k}" ${act ? '' : 'disabled'}><span>${icon(ico, 28)}${label}</span><b>${deg(o.temperature)}</b><i>${o.target > 0 ? 'to ' + deg(o.target) : act === 'heat' && o.temperature != null ? 'off' : ''}</i></button>`;
  return `<div class="temps ${cls}">${one('nozzle', 'nozzle', n >= 0 ? `Nozzle T${n}` : 'Nozzle', n >= 0 ? e : { temperature: null }, n >= 0 ? 'heat' : '')}${one('bed', 'bed', 'Bed', b, 'heat')}${one('heat', 'chamber', 'Chamber', { temperature: chamber() }, 'readings')}</div>`;   // (the chamber has no heater: a tap shows how it went)
}

// What the printer does about a chamber that is too hot, or that it can not read ('' nothing)
// (aloud: for who hears it.  Nothing that is read out has a number in it that changes by itself: it would be read again
// with each degree.  A sensor that says 0 has lost its plug, maybe: that is the only thing that a hand can do about it, and it is said
// with the printer switched off, and only when plugNow in store.js says so.  Who hears it isn't told anew each time that the head has
// stopped.  steady: whatever is due, for who asks whether this is still the same trouble)
const chamberText = (aloud = false, steady = false) => {
  const c = s.p.chamber_protection, off = c?.state === 'critical', lost = chamberLost(); if (!c?.state || c.state === 'ok') return '';
  if (lost === 'plug' && (steady || (aloud ? !(occupied() || startsSoon()) : plugNow()))) return `Switch off, check chamber sensor plug: ${off ? 'heaters off' : 'fans at full speed'}`;   // (longer doesn't fit there)
  return `${lost ? 'Chamber temperature unavailable' : aloud ? 'The chamber is too warm' : `Chamber at ${Math.round(c.temperature)} °C`}: ${off ? 'heaters off, fans at full speed' : 'fans at full speed'}`;
};
// The small fan on the printhead that keeps the filament above the nozzle cold: the printer saw it stand still, and not turn since
// (its question is gone as soon as anybody closes it, at any screen, and a screen that is opened since has never seen it)
export const fanStopped = () => !!s.p.indx_heatbreak_fan?.stalled;
const fanText = () => (fanStopped() ? 'The heat break fan stopped turning' : '');
// A tap says what it means and what to do.  (more: what else is to be said there, as whose print it is)
const fanRow = (more = '') => (fanStopped() ? `<button class="late" data-act="sheet" data-arg="fan"><span class="w">${fanText()}</span>${more ? ` <span>${more}</span>` : ''}</button>` : '');
// The other fans that a print needs, which a newer printer watches as well (indx_fan_watch.stopped).  The print goes on
export const FANS = { print: ['print fan', 'The print fan cools the plastic. Without it, overhangs and small parts can sag.'], dock: ['dock fan', 'The dock fan cools the tools in the docks. It’s behind them.'],
  chamber: ['chamber fan', 'At least one of the two chamber fans isn’t turning. The chamber may get too warm.'], filter: ['filter fan', 'The filter fan cleans the air of the chamber. The print itself doesn’t need it.'] };
export const fansOut = () => { const l = s.p.indx_fan_watch?.stopped; return Array.isArray(l) && occupied() ? l.filter((k) => FANS[k]) : []; };
export const fansText = () => { const l = fansOut(); return !l.length ? '' : l.length === 1 ? `The ${FANS[l[0]][0]} isn’t turning` : `${l.length} fans aren’t turning: ${l.join(', ')}`; };
// The printer looks at them only while it prints, and forgets a warning whenever a print begins, goes on or ends, whether or
// not that fan turns (indx_fan_watch.py).  So a list that has become empty says that they turn only where the print ran on
// all the while: the warning was there some seconds after it began to run, by when an old one is gone, and went without
// a word of a pause since.  (stretch: since when it runs, warned: the last warning, with the stretch that it was seen in)
const SETTLED = 3000; let stretch = null, warned = null;
export const fansTold = () => Array.isArray(s.p.indx_fan_watch?.stopped);
export const fansRun = () => (hostJob() ? !!s.p.indx_toolchanger?.host_print : s.p.print_stats?.state === 'printing') && !s.p.pause_resume?.is_paused;
export function watchFans() {
  const of = `${session()} ${job()}`;
  if (!fansRun()) stretch = null;
  else if (stretch?.of !== of || stretch.told()) stretch = { of, at: performance.now(), told: toldSince('print_stats state', 'pause_resume is_paused', 'indx_toolchanger host_print', 'indx_toolchanger print_active') };
  if (fansOut().length) warned = stretch && performance.now() - stretch.at > SETTLED ? stretch : null;
  else if (!fansTold() || warned !== stretch) warned = null;
}
export const fansTurn = () => fansTold() && !fansOut().length && !!warned && warned === stretch;
const fansRow = (more = '') => (fansOut().length ? `<button class="late" data-act="sheet" data-arg="fans"><span class="w">${fansText()}</span>${more ? ` <span>${more}</span>` : ''}</button>` : '');
// (its question can be put away.  A tap here brings it back: a print that a computer sends has no Resume here)
const binRow = () => (binAway() ? '<button class="late" data-act="askback"><span class="w">The waste bin is full</span></button>' : '<span class="w">The waste bin is full</span>');
// (and any other question that this screen couldn't answer: it is still open at the printer.  With something more urgent in the
// place of this line there is the chip.  more: as with the fan)
const askRow = (more = '') => { const p = askAway(); return `<button class="late" data-act="askback"><span class="w">Still open: ${esc(titleOf(p) || p.texts[0] || 'a message from the printer')}</span>${more ? ` <span>${more}</span>` : ''}</button>`; };
const askChip = () => (askAway() && !binAway() ? '<button class="chip alarm" data-act="askback">Show prompt</button>' : '');
// What heats the nozzle for a print, or lets it go on, with that fan standing still: somebody has to say first that it was
// seen to.  A print is paused only once for it, and the printer finds out that it turns only when the nozzle is hot again
// (over: asked from a page that lies over everything else, so it lies over that page, and goes with it)
//   That word is about this stall of it, in this print.  The fan can stop, or stop once more, while an answer of the printer
// is waited for.  So run gets fine: whether the nozzle may still be heated as far as the fan goes (p: an answer that was
// asked for since), to be asked after each wait and when the command goes out.  fine.no: what is said when it may not.
// fine.said(): has somebody said so?  Then the printer isn't told to look at the fan itself, as it goes by the same stall
// until the nozzle is hot.  fine.ask() asks the question (again)
//   (of: the print that it is asked for.  It goes with that print, whoever ends it: see app.js)
export function fanFirst(run, says) {
  const go = (said) => { const fine = (p) => (fanStopped() ? !!said?.() : p?.indx_heatbreak_fan?.stalled !== true); return run(Object.assign(fine, { ask, said: () => !!said?.(), no: 'The heat break fan stopped turning.' })); };
  //   (one that turns and stops once more while the question is open is not the one that was looked at)
  const ask = () => { const since = toldSince('indx_heatbreak_fan stalled'); set({ sheet: { k: 'confirm', title: 'Is the heat break fan fixed?', no: 'Not yet', good: true, of: job(), over: fault() && ui.hushed !== fault() ? fault() : null, ...says, run: () => { if (fanStopped() && since()) { ask(); return toast('The heat break fan stopped again. Check it once more.'); } const of = `${session()} ${job()}`, told = toldSince('indx_heatbreak_fan stalled'); return go(() => of === `${session()} ${job()}` && !told()); } } }); };
  return fanStopped() ? ask() : go(null);
}
// (what is asked of the printer for it.  One without that watch is not asked)
export const FAN_ASK = () => (s.p.indx_heatbreak_fan ? { indx_heatbreak_fan: ['stalled'] } : {});
// Why the printer has paused this print: its filament is stuck, or the tool pulls none.  Its message is gone as soon as anybody
// closes it, and the printer says it for as long as that pause lasts.  (Not while that tool gets another filament: then that is
// what the pause is about)
const stuckNow = () => { const x = s.p.indx_stuck_filament, tc = s.p.indx_toolchanger || {}; return x && x.stuck_tool != null && occupied() && (s.p.print_stats?.state === 'paused' || s.p.pause_resume?.is_paused) && (tc.job == null || x.stuck_job === tc.job) && !changeLeft() ? x : null; };
const stuckText = () => { const x = stuckNow(); return !x ? '' : x.cause === 'empty' ? `T${x.stuck_tool} isn’t feeding` : `T${x.stuck_tool}’s filament is stuck`; };
// Something else that is wrong, beside the fan and not in its place
const beside = (text) => (fanStopped() ? fanRow(`<span class="w">${text}</span>`) : `<span class="w">${text}</span>`);
// A backup that the print can not just go on with.  A tap leads to the tool whose order it is
const backupRow = () => { const b = backupSays(); return b ? `<button class="late" data-act="tool" data-arg="${b.tool}"><span class="w">${esc(b.what)}</span> <span>${esc(b.then)}</span></button>` : ''; };
// What is wrong while a print waits or goes on, the most urgent first: [what tells it from anything else, its words].  (Each
// fan by itself, and the chamber without its degrees: what changes by itself, or becomes less, is nothing new.  See nap)
const undone = () => (changeLeft()?.waits ? 'The filament change isn’t finished' : allSkipped() ? 'All objects are skipped' : '');
export const troubles = () => [[fault(), faultText()], [binAsks() && 'bin', 'The waste bin is full'], [chamberText(true, true), chamberText()], [fanText(), fanText()], [stuckText(), stuckText()], ...fansOut().map((k) => [k, stuckText() || fansText()]), [undone(), undone()], ...poorBackups().map((x) => [`${x.n} ${x.why}`, backupSays().what])].filter(([k]) => k);
// ... and the first of it, for where there is no room for more: the dark screen
export const troubled = () => troubles()[0]?.[1] || '';
// How a print stands that doesn't run: the title of its page
const STANDS = { paused: 'Paused', complete: 'Finished', cancelled: 'Canceled', error: 'Print stopped due to an error' };
// ... and any print of now, beside the picture of the camera: its file (one of a computer has none here) and how far it is
export function standing() {
  const st = s.p.print_stats || {}, left = timeLeft(), waits = !!s.p.pause_resume?.is_paused;
  if (printing()) return { file: st.filename, text: `${Math.floor((s.p.virtual_sdcard?.progress || 0) * 100)}%${st.state === 'paused' ? ', paused' : left ? `, ${leftText(left)} left` : ''}` };
  if (hostJob()) return { file: '', text: s.p.indx_toolchanger?.host_print ? `A computer is sending this print${waits ? ', and it’s paused' : ''}` : 'Paused without a print' };
  return over() ? { file: st.filename, text: STANDS[st.state] } : null;
}
// ... and that it is a new one, for the heading of a page that was open before (watchViewer in bed.js): only where that page is
// about this print, and not on the picture of a file from Files
export const freshNote = () => { const v = ui.viewer; return v?.fresh && (v.print || v.tab !== 'pic') && v.file === (standing()?.file ?? '') ? v.fresh : ''; };
// ... and one of a computer, or a pause that no print has
const hostWaits = () => hostJob() && !!(s.p.pause_resume?.is_paused || !s.p.indx_toolchanger?.host_print);
// ... and has it come to that while somebody listens?  What was so when this page was opened is read with the page, and
// nothing has happened.  (When the connection is back it counts what was known before it was lost)
let found = null;   // { at: how it stood then, same: and still does }
const turned = () => { const at = hostJob() ? hostWaits() : s.p.print_stats?.state; if (!found) { if (!s.synced) return false; found = { at, same: true }; } if (at !== found.at) found.same = false; return !found.same; };
// A tool change that failed is repeated: what moves then starts at once.  Only that, and nothing else that is at work while
// the question is there (a heater turned off, a head that somebody jogs, and Klipper itself counts the last move for half
// a second more).  So it goes by what this screen has sent (retry.n), or by the changer at work, for the change with that
// number.  Between the home and the change the printer looks for its nozzle, and the changer is at rest: so it is kept
export const REPEATS = 'Repeating the tool change. Keep your hands out of the printer.', retry = { n: null };
let again = null;   // (the number of the change that is being repeated)
export const repeats = () => { const n = failedChange()?.number || null; again = n && atWork() && (again === n || retry.n === n || s.p.indx_toolchanger?.busy) ? n : null; return !!again; };
// What a print waits for, or what is wrong with it, that has no dialog of its own: the most urgent first.  The top of its
// page shows the first of these, and who hears the screen is told all of them (unheard).
// (what was pressed and waits comes first: it says that STOP ends it now.  A filament change has pages of its own while
// it goes on here, and is not "not finished" then, nor in the moment before the first of them, when the printer begins it)
const amiss = (aloud = false) => {
  const st = s.p.print_stats || {}, queued = waits();
  return [(asked('cancel') || asked('pause')) && queued, repeats() && REPEATS, changeLeft()?.waits && !(aloud && (ui.flow || atWork())) && 'The filament change isn’t finished', ['sure', 'likely'].includes(wrongTool()) && `Paused with T${pausedWith()}, but T${held()} is in the printhead`,
    chamberText(aloud), stuckText(), st.state === 'error' && !(aloud && !turned()) && unwrap(st.message), queued].filter(Boolean);
};
// The page of the print is there: it runs, or it is over and nobody has closed it.  (while the printer waits for an answer that
// no page asks for, it refuses to close that one too: then Home is there, with the way out, and the summary comes back after it)
export const printThere = () => printing() || (!hostJob() && over() && !askGone() && setupSays().k !== 'waits');
// The amber lines of such a row, as text.  (one that begins with a name, as that of a file, is one sentence)
const amber = (html) => [...Object.assign(document.createElement('div'), { innerHTML: html }).children].filter((e) => e.matches('.w') || e.querySelector('.w')).map((e) => (e.matches('.w') ? e.textContent : [...e.children].filter((x) => !x.matches('.still')).map((x) => x.textContent).join(e.firstElementChild?.matches('.w') ? '. ' : ' ')));
// What comes up by itself and no dialog says, for who hears the screen (tell in app.js).  A dialog takes the focus to its
// title, so that one is heard.  Whoever puts something new at the top of Home or of the print puts it in here, too
// (a page that is open goes to the next print by itself, and only its heading says so: see watchViewer in bed.js)
export const unheard = () => {
  const b = backupSays(), news = turned(), next = (ui.viewer?.print || freshNote()) && ui.viewer.fresh && `${ui.viewer.fresh}${standing()?.file ? `: ${plainName(standing().file)}` : ''}`;
  if (!printThere()) return [next, news && hostWaits() && STANDS.paused, ...(fault() ? [chamberText(true)] : amber(status(true))), leftToDo()].filter(Boolean).map(toHear);
  return [next, news && STANDS[s.p.print_stats.state], ...amiss(true), fanText(), fansText(), allSkipped() && 'All objects are skipped', b && `${b.what}${b.what.endsWith('.') ? '' : '.'} ${b.then}`, ...(over() ? amber(waitText() || lateText()) : []), leftToDo()].filter(Boolean).map(toHear);
};
// A printhead that stopped on a heat fault keeps that over a restart, and the printer refuses to heat its nozzle until
// somebody has cleared it.  (a printer that doesn't say: nothing)
export const headFaults = () => { const l = s.p.indx_head?.latched_faults; return Array.isArray(l) ? l : []; };
const headRow = () => '<button class="late" data-act="sheet" data-arg="changer"><span class="w">The printhead stopped on a heat fault</span> <span>The nozzle can’t heat until it’s cleared.</span></button>';
function status(aloud = false) {
  const p = s.p, n = held(), late = macro('PRINT_AFTER').file;
  if (fault()) return `<span class="w">${esc(faultText())}</span>`;
  if (chamberText()) return beside(chamberText(aloud));
  if (headFaults().length) return headRow();
  // (the setup of the printer: what it waits for or does comes before the word of the printer's
  // own display, which is the name of the step only; that it is not done yet comes after it)
  const up = setupSays(aloud), says = up.text && up.k !== 'done' ? (up.warn ? `<span class="w">${esc(up.text)}</span>` : esc(up.text)) : '';
  if (says && ['waits', 'runs'].includes(up.k)) return says;
  // (a print that a host sends, or a pause with no print: nothing here is free.  How it stands comes behind what is wrong with
  // it, as this page has no Resume for it)
  const there = (go) => (p.indx_toolchanger?.host_print ? `A computer is sending this print${!p.pause_resume?.is_paused ? '' : go ? '. Resume it there.' : ', and it’s paused'}` : 'Paused without a print');
  if (hostJob() && binAsks()) return `${fanStopped() ? `${fanRow()} ` : ''}${binRow()}`;
  if (hostJob() && stuckText()) { const w = `<span class="w">${stuckText()}</span>`; return fanStopped() ? fanRow(`${w}. ${there()}`) : `<span class="late">${w} <span>${there(true)}</span></span>`; }
  if (hostJob() && (fanStopped() || fansOut().length)) return (fanStopped() ? fanRow : fansRow)(there());
  if (hostJob()) return askAway() ? askRow(there(true)) : there(true);
  // (before the last word of its steps, that the display of the printer still shows)
  if (pullOpen()) return beside(`The cold pull of T${pullOpen().tool} isn’t finished`);
  if (askOpen()) return beside(askOpen().says);
  if (askAway()) return askRow();
  // (what the printer's own display shows is about what it does now: a step that failed leaves it there)
  if (worksOn() && !aloud) return workLine();   // (where it is heard: tell in app.js)
  if (p.display_status?.message && (atWork() || s.prompt || ui.flow)) return esc(p.display_status.message);
  if (fanStopped()) return fanRow();
  if (says) return says;
  if (waiting()) return waitText();
  if (late) return lateText();
  const bed = p.heater_bed;
  if (bed?.target > 0 && bed.temperature < bed.target - 2) return 'Heating bed';
  return n >= 0 ? `T${n} in printhead` : 'No tool in printhead';
}

export function home() {
  // (the filament for the printer's offer is chosen in front of the summary of a print that is over)
  if (!printing() && ui.picker?.offer >= 0) return filling();
  // (a print of a host, or a pause that is held without a print, leaves print_stats at the end of the file
  // before it.  What the printer does now comes first: the summary of that file is for a printer at rest)
  if (printThere()) return print();
  if (ui.picker) return filling();
  const list = tools(), many = ui.selecting, busy = atWork(), host = hostJob(), up = setupSays(), fresh = up.k === 'new', held = host && loosePause();
  // (a printer that is not set up is not "Ready": the word is for one that can print, and nobody's command is at work there)
  // (the cancel of a scheduled print is the last of them, as that of one that waits for the plate: a second press on "Plate is clear" must
  // not cancel what the first one has just set)
  return head(host ? (hostWaits() ? 'Paused' : 'Printing') : busy ? 'Working' : up.head || 'Ready', status(), recover() + (held ? '<button class="chip alarm" data-act="endpause">End pause</button>' : '') + (host && binAway() ? '<button class="chip alarm" data-act="askback">Continue print</button>' : askChip()) + (pullOpen() ? '<button class="chip alarm" data-act="sheet" data-arg="pullopen">End cold pull</button>' : '') + (askOpen() ? '<button class="chip alarm" data-act="askagain">Show prompt</button>' : '') + (up.label && !fresh && !askOpen() && !(up.k === 'waits' && calAway()) ? `<button class="chip ${up.alarm ? 'alarm' : ''}" data-act="setup" data-arg="${up.arg}" ${host || s.running > 0 ? 'disabled' : ''}>${up.label}</button>` : '') + (waiting() ? (host ? '' : `<button class="chip alarm" data-act="plateok" data-tag="${esc(plateTag())}" ${atWork() ? 'disabled' : ''}>Plate is clear</button>`) + `<button class="chip" data-act="unwait" data-tag="${esc(plateTag())}" aria-label="Cancel the scheduled print">Cancel</button>` : '') + (many || host || waiting() || (up.label && !fresh) ? '' : `<button class="chip" data-act="select">${icon('many', 30)}Select tools</button>`) + (macro('PRINT_AFTER').file && !waiting() ? `<button class="chip" data-act="unlater" data-arg="${esc(macro('PRINT_AFTER').id ?? '')}" aria-label="Cancel the scheduled print">Cancel</button>` : '') + topRight()) +
    `<div class="home">${many ? selection() : `<div class="left">${temps()}<div class="pair">${heatBtn('Preheat', 'preheat', { off: host || s.running > 0 })}${btn('Cool down', 'cooldown', { off: host || s.running > 0 || !hot() })}</div>${fresh ? btn(up.label, 'setup', { arg: up.arg, cls: 'primary big', ico: 'target', off: host || s.running > 0 }) : btn('Print a file', 'go', { arg: 'files', cls: 'primary big', ico: 'play' })}</div>`}
    <div class="tools c${cols(list.length)}">${list.map((t) => toolCard(t, many ? 'sel' : 'tool', { on: many && ui.sel.has(t.n) })).join('')}</div></div>`;
}

export const thumb = (f) => {
  // (the printer names it from the folder that the file is in)
  const t = f?.meta?.thumbnails?.at(-1)?.relative_path;
  // (a file that is sent again has its new picture under the same name: the version in the address keeps the browser from
  // showing the one that it has)
  if (t) return `<img src="${esc(t.startsWith('data:') ? fileUrl(t) : `${fileUrl(f.path.slice(0, f.path.lastIndexOf('/') + 1) + t)}?v=${f.modified}-${sentAgain(f.path)}`)}" alt="" draggable="false">`;
  const u = f?.meta?.uses || [];
  return `<div class="nothumb">${icon('files', 56)}<span>No preview</span>${u.length ? `<div class="dots">${u.map((x) => `<i style="background:${esc(x.color || '#8fa6ad')}"></i>`).join('')}</div>` : ''}</div>`;
};

// The printer does one thing after the other, and while it heats up for a print that takes minutes: Pause and
// Cancel print wait for that too.  So what was sent and has not begun is said, and only the same button is off
const sent = { pause: 0, cancel: 0 };   // (pressed: it can still be held back here)
// (a newer one says itself what waits for its turn, also what another screen has sent.  A cancel ends a wait for a
// temperature then, so what is left to wait for is a step that has to come to its end)
const queues = (k) => { const n = s.p.pause_resume?.[`${k}_job`]; return Number.isInteger(n) && n === s.p.indx_toolchanger?.job; }, asked = (k) => sent[k] > 0 || queues(k);
const order = async (k, fn) => { sent[k]++; set({}); try { return await fn(); } finally { sent[k]--; set({}); } };
const IS = { pause: /^PAUSE\b|\.pause$/, cancel: /^CANCEL_PRINT\b|\.cancel$/ }, gone = (k) => commandsOpen(IS[k]) || queues(k);
// (what is over in a second is not worth a word)
const began = {}, lasts = (k, is) => { if (!is) { began[k] = 0; return false; } if (!began[k]) { began[k] = performance.now(); setTimeout(() => set({}), 1300); } return performance.now() - began[k] >= 1200; };
function waits() {
  const st = s.p.print_stats?.state, here = st === 'printing' || (st === 'paused' && asked('cancel'));   // (Resume heats up first, and it is a pause until then)
  const open = lasts('open', here && (commandsOpen() || queues('cancel') || queues('pause'))), held = lasts('held', here && (commandsHeld() || ['cancel', 'pause'].some((k) => asked(k) && !gone(k))));
  for (const [k, name] of [['cancel', 'Cancel'], ['pause', 'Pause']]) {
    if (open && gone(k)) return `${name} sent. The printer finishes the current step first.${k === 'cancel' ? ' STOP ends it now.' : ''}`;
    if (held && asked(k) && !gone(k)) return `${name} not sent yet. Checking the connection.`;
  }
  return held && commandsHeld() ? 'Not sent yet. Checking the connection.' : open ? 'Sent. The printer finishes the current step first.' : '';
}
const paceText = () => { const g = s.p.gcode_move || {}, at = (v) => Math.round((v ?? 1) * 100), a = at(g.speed_factor), b = at(g.extrude_factor); return [a !== 100 && `Speed ${a}%`, b !== 100 && `Flow ${b}%`, heightText()].filter(Boolean).join(', '); };
// The word on the printer's display that was there before a print: a step that failed has left it
let stale = '';
export function watchWord() { const word = s.p.display_status?.message || ''; if (!printing()) stale = atWork() ? '' : word; else if (word !== stale) stale = ''; }

// What stands at the top of the page of a print: the most urgent of what is wrong with it, or its name
function printSays() {
  const p = s.p, st = p.print_stats, over = !printing(), wrongs = esc(amiss()[0] || ''), backup = over ? '' : backupRow();
  // (the fan is said beside all of them)
  return repeats() ? `<span class="w">${wrongs}</span>` : fault() ? `<span class="w">${esc(faultText())}</span>` : wrongs ? (over ? `<span class="w">${wrongs}</span>` : beside(wrongs)) : binAsks() && !over ? `${fanStopped() ? `${fanRow()} ` : ''}${binRow()}` : fanStopped() ? fanRow() : allSkipped() ? '<span class="w">All objects are skipped. Nothing more is printed.</span>' : fansOut().length && !over ? fansRow() : askAway() ? askRow() : backup ? backup : over && worksOn() ? `<span class="w out">${KEEP_OUT}</span>` : p.display_status?.message && p.display_status.message !== stale && !over ? esc(p.display_status.message) : printName(st.filename);
}
// The same in one line, for the page that lies over that one or over Home: somebody can look at the camera for a whole print.
// Only what is wrong.  A tap opens what it opens there, and where that is nothing, that page: it has the buttons for it
// (but: what the page says itself)
export function warnLine(but = '') {
  const html = printThere() ? printSays() : status(), text = amber(html).join(' · ').replace(/\.\. /g, '. '); if (!text || (but && text.startsWith(but))) return '';
  const opens = Object.assign(document.createElement('div'), { innerHTML: html }).querySelector('[data-act]')?.dataset;
  return `<button class="warnline" data-act="${fault() ? 'recover' : opens?.act || 'toprint'}" data-arg="${esc(fault() ? '' : opens?.arg || '')}">${icon('warn', 30)}<span class="w">${esc(text)}</span>${icon('right', 30)}</button>`;
}
// Pause is for the print that is shown with it: when another one has taken its place, a tap that was meant for the first does nothing (tag)
export const pauseBtn = (cls = '') => btn('Pause', 'pause', { cls, ico: 'pause', tag: seen(job()), off: asked('pause') || asked('cancel') });

function print() {
  const p = s.p, st = p.print_stats, f = printFile(), over = !printing(), n = held();
  const prog = reached(), left = timeLeft();
  const li = st.info || {}, lh = f?.meta?.layer_height, total = li.total_layer ?? f?.meta?.layer_count ?? (lh && f.meta.object_height ? Math.round(f.meta.object_height / lh) : null), now = li.current_layer;
  const cur = n >= 0 ? tool(n) : null, tm = p.indx_tool_mapping, used = new Set((f?.meta?.uses || []).map((u) => (tm?.enabled ? tm.gcode_to_tool[u.tool] : u.tool)));
  const objs = objectsLeft().length;
  const title = STANDS[st.state] || (p.indx_toolchanger?.busy ? 'Changing tools' : st.print_duration > 0 ? 'Printing' : 'Preparing to print');
  // (what the buttons of a pause are for: a filament change that has stopped goes on, or the print does, with its tool)
  const due = failedChange(), open = changeLeft(), wrong = wrongTool(), starved = !wrong && stuckNow()?.cause === 'empty' && stuckNow().stuck_tool === n, idle = s.running > 0 || p.indx_toolchanger?.busy;
  const pick = () => heatBtn(`Pick up T${pausedWith()}`, 'fetch', { arg: pausedWith(), cls: wrong === 'mapped' ? '' : 'primary', ico: 'nozzle', hold: true, tag: seen(job(), n), off: idle, sub: 'Hold' });
  const goes = () => heatBtn('Resume', 'resume', { cls: wrong === 'likely' || starved ? '' : 'primary', ico: 'play', hold: true, tag: seen(job(), n), off: s.running > 0 });
  // (a tool that pulls no filament: another one is what it needs, and the print would go on without)
  const change = () => heatBtn(cur && !cur.empty ? `Change filament on T${n}` : 'Change filament', 'm600', { cls: starved ? 'primary' : '', ico: 'filament', off: n < 0 || s.running > 0 || !!open || wrong === 'sure' || !!due });
  const two = st.state !== 'paused' ? [pauseBtn('primary'), change()] : fault() ? [btn(recoverText(), 'recover', { cls: 'primary', ico: 'warn', off: due ? atWork() : s.running > 0 }), change()]
    : open ? (open.waits ? [goOnBtn(open), change()] : [goes(), goOnBtn(open, 'Continue change', '')]) : n < 0 && pausedWith() !== -1 ? [heatBtn('Pick up a tool', 'sheet', { arg: 'pick', cls: 'primary', ico: 'nozzle', off: idle }), change()]
      : wrong === 'likely' ? [pick(), goes()] : wrong === 'mapped' ? [goes(), pick()] : wrong ? [pick(), change()] : starved ? [change(), goes()] : [goes(), change()];
  return head(title, printSays(), (st.state === 'paused' ? '' : recover()) + askChip() + topRight()) +
  `<div class="print"><div class="shot"><button class="thumb" data-act="view" aria-label="Enlarge preview">${thumb(f)}</button>${!over && objs > 1 ? `<button class="objb" data-act="viewbed">${icon('grid', 28)}${objs} objects</button>` : ''}${cams().length ? `<button class="objb camb" data-act="viewcam">${icon('eye', 28)}Camera</button>` : ''}</div>
   <div class="prog"><div class="row ${over ? '' : 'opens'}"><b class="pct">${prog === null ? '' : `${Math.floor(prog * 100)}<small>%</small>`}</b>
     <dl>${over ? `<div><dt>Total time</dt><dd>${hm(st.total_duration)}</dd></div>` : `<div><dt>Time left</dt><dd>${leftText(left)}</dd></div><div><dt>Estimated finish</dt><dd>${finishText(left) || '--'}</dd></div>`}<div><dt>Layer</dt><dd>${now ?? '--'} <i>of ${total ?? '--'}</i></dd></div></dl>${over ? '' : `<button class="opener" data-act="sheet" data-arg="times" aria-label="Print details" aria-haspopup="dialog">${icon('right', 34)}</button>`}</div>
     <div class="bar ${st.state}"><i style="width:${(prog || 0) * 100}%"></i></div>${temps('flat')}</div>
   ${over ? plateRow() : `<div class="strip n${tools().length}">${tools().map((t) => { const bk = t.active ? [] : backs(t.n), no = bk.find((x) => x.why), idle = used.size && !used.has(t.n) && !bk.length;
    return `<button class="cell ${t.active ? 'head' : ''} ${idle ? 'idle' : ''}" data-act="tool" data-arg="${t.n}" ${t.active ? 'aria-current="true"' : ''} ${no ? `aria-label="${t.n} ${esc(t.empty ? 'Empty' : t.type)} Backup T${bk.map((x) => x.n).join(', T')}. ${esc(stands(no))}"` : ''}><div ${swatch(t, idle && !t.active)}><b>${t.n}</b></div><span>${t.empty ? 'Empty' : esc(t.type)}${bk.length ? `<small class="${no ? 'w' : ''}">${no ? icon('warn', 18) : ''}Backup T${bk.map((x) => x.n).join(', T')}</small>` : ''}</span></button>`; }).join('')}</div>`}
   <div class="acts">${over ? btn('Print again', 'again', { arg: st.filename, cls: plateClear() ? 'primary' : '', ico: 'play', off: !f || s.running > 0 }) + btn('Close', 'closejob', { ico: 'close', off: s.running > 0 })
    : two.join('') + btn('Adjust', 'adjust', { ico: 'adjust', sub: st.state === 'printing' ? paceText() : '' }) + btn('Cancel print', 'cancel', { cls: 'bad', ico: 'close', off: asked('cancel') })}</div></div>`;
}
// A pause that no print has: PAUSE was sent without one, or it is left of a print that its host has given up.
// The printer refuses all that moves until it is ended.  (it says so itself: pause_without_print)
const loosePause = () => !!s.p.indx_toolchanger?.pause_without_print;
acts.endpause = () => set({ sheet: { k: 'confirm', title: 'End this pause?', text: 'The printer is paused, but nothing is printing. Until the pause ends, it refuses to print, move or load filament. Ending it doesn’t move or heat anything.', yes: 'End pause', no: 'Back', good: true, run: () => (loosePause() ? gcode('CLEAR_PAUSE') : toast('The printer status changed. Nothing was sent.')) } });
acts.go = (v) => set({ view: v, sheet: null, keys: null, fil: null, fils: null, hue: null, file: null, picker: null, viewer: null, readings: null, dir: '', find: '', only: null, libAt: null, back: null, hand: null, selecting: false, sel: new Set(), cal: null });
// When a print is over the next one starts with its own tools.  (The end
// of the print should do it too: this screen may be off then.)
//   What is put back is what that print had: not while the printer still ends it, nor when another one has
// begun since, or somebody has set other tools.  So it is asked anew, and the printer looks once more itself.
// Tools that were not seen in that print, or a print whose end was not seen, since the connection was gone,
// are left as they are, and so is a printer that can not look: every start from here sets its own tools.
let before = '', had = '', tidying = 0;
const map$ = () => { const m = s.p.indx_tool_mapping || {}; return JSON.stringify([s.era, m.enabled, m.gcode_to_tool, m.joins]); };
// (its name goes when somebody closes it, and that is still the same print)
const tools$ = () => JSON.stringify([map$(), mark()]), named = () => s.p.print_stats?.filename || '';
export function afterPrint() {
  const st = s.p.print_stats?.state;
  if (['printing', 'paused'].includes(before) && over() && !hostJob() && mapped() && !lookOnly() && !tidiesUp() && canTidy() && had === map$()) tidy(++tidying);
  before = st; if (['printing', 'paused'].includes(st)) had = map$();
}
//   The printer can be busy, not answer, or refuse it as a question of it waits for an answer.  So it is
// tried again, less and less often, and given up after some refusals: every start from here sets its own
// tools anyway, and each refusal is said on the screens that show what the printer says
async function tidy(n) {
  const was = tools$(), file = named(), off = () => n !== tidying || occupied() || tools$() !== was || (!!named() && named() !== file);
  for (let wait = 1000, no = 0; no < 6;) {
    const busy = atWork() || !!s.prompt;
    if (!busy) { if (await renew(['print_stats', 'indx_toolchanger', 'indx_tool_mapping'])) { if (off() || await tidyUp() === null) return; no++; } wait = Math.min(2 * wait, 60000); }
    await new Promise((r) => setTimeout(r, busy ? 500 : wait)); if (off()) return;
  }
}
// (the one that is shown, and none that was set since)
acts.pendno = (a) => { set({ sheet: null }); return a === 'wait' ? acts.unwait() : acts.unlater(a); };
acts.unlater = (id) => cancelLater(id === '' ? null : +id);
// (the connection can be lost before the answer: then it is said once the printer is there again and prints on)
// (which print it is, is asked once more before one is ended: another one can have begun since somebody has said so.
// To pause it does no harm if it is another one, and has to go out at once.  Whichever had to wait goes to the same
// print only: see asSeen)
const unsure = async (k, still, text, title) => {
  const of = job(), number = thisJob(), any = () => true, sure = asSeen(any);
  const done = await order(k, async () => { const no = k === 'cancel' ? await sure() : null; if (no && live()) return addError(no, title), false; return no ? null : printDo(k, number, any); });
  if (done === null && !live()) afterCut(() => job() === of && still(), text, title);
};
acts.pause = () => { clearErrors(); letHeight(); return unsure('pause', () => s.p.print_stats?.state === 'printing', 'The connection was lost before the print was paused. It’s still running.', 'Print not paused'); };
// Two kinds of pause: PAUSE (also of M600), which RESUME ends, and M25 of a
// file, after which Klipper has no PAUSE to resume from (pause_resume says
// is_paused false) and M24 goes on (the port's M24 heats the nozzle again
// first).  Asked anew, for the same print: unknown sends nothing.
// (and for the pause that was there when it was pressed, also while the question about the fan was open.  With a nozzle that is
// lost, or not known, that comes first: the printer refuses to go on, and its page says what a hand has to know)
acts.resume = () => { const its = { more: thisPause(), same: samePause() }; return fault() ? acts.recover() : binBack() ? null : fanFirst((fine) => goOn(fine, its), { text: 'The printer saw it stop. Resuming heats the nozzle again, and the printer may not pause this print for the fan again. If it still isn’t turning, filament softens above the nozzle and clogs it.', yes: 'It’s fixed, resume' }); };
const goOn = async (fine, its) => {
  const was = s.p.print_stats || {}, mine = job(), of = thisJob(), told = toldSince('print_stats state', 'pause_resume is_paused'), e = s.era, no = () => addError('Couldn’t check how the print was paused. Try again.', 'Print didn’t resume');
  const p = await askFirst(statusNow({ print_stats: ['state', 'filename', 'job_count'], pause_resume: ['is_paused', 'pause_count'], virtual_sdcard: ['file_position'], ...(s.p.indx_toolchanger ? { indx_toolchanger: ['pause'] } : {}), ...FAN_ASK() })).catch(() => null);
  // (STOP, a lost connection or a stop of Klipper meanwhile: nothing goes on)
  if (s.era !== e) return addError(`${endedBy(e) === LOST ? 'The connection was lost' : 'STOP was pressed or the printer stopped'} before the print resumed. Resume it again if you still want it.`, 'Print didn’t resume');
  if (!p?.print_stats) return no();
  const st = p.print_stats, kept = p.pause_resume?.is_paused;
  // (the answer, and what the printer has told since: the answer can be of the print before this one)
  if (st.state !== 'paused' || st.filename !== was.filename || (st.job_count ?? null) !== (was.job_count ?? null) || job() !== mine || told() || fault() || !its.same(p) || !its.same() || s.p.print_stats.state !== 'paused') return toast('The print status changed. Nothing was sent.');
  if (typeof kept !== 'boolean') return no();
  // (the fan stopped while that was asked: the print stays paused, and somebody says first that it was seen to)
  if (!fine(p)) return fine.ask();
  // (RESUME names its print, and is told to look at the fan itself, where it can.  M24 takes no number, and goes on with whatever file is paused by then: see forPrint)
  const same = alike(), still = () => (fine() ? !fault() && same() && its.same() : fine.no), sent = await (kept ? printDo('resume', of && `${of}${its.more}${looksFor('resume_fan') && !fine.said() ? ' FAN=0' : ''}`, still) : forPrint('M24', still, { ask: false, state: 'M25', more: its.more, turns: !fine.said(), title: 'Another print may have resumed', other: 'Another print took the place of the one you resumed. If it was paused, it has gone on. Pause or cancel it if it has to wait.' }));
  // (a print that somebody has canceled meanwhile, while it was heating up, needs no word about the fan)
  if (!sent && live() && job() === mine && s.p.print_stats?.state === 'paused' && !fine()) fine.ask();
};
// Another tool is in the head than the one that this print was paused with.  (SCREEN_PICK is for an empty head only,
// in a print.  This is the command that the printer names when it refuses to resume)
// (the printer heats the tool that it picks up to what that one had in the print)
export const PICK_FAN = { text: 'The printer saw it stop. In a print, a tool that is picked up can be heated right away. If the fan still isn’t turning, filament softens above the nozzle and clogs it.', yes: 'It’s fixed, pick up' };
export const HEAT_FAN = { text: 'The printer saw it stop. If it still isn’t turning, filament softens above the hot nozzle and clogs it.', yes: 'It’s fixed, heat' };
// (what it says when that may have reached another print: see forPrint)
export const PICK_SAYS = (n) => ({ title: 'Check the tool', other: `Another print started just as the printer was told to pick up T${n}. Check that the right tool is in the printhead.` });
acts.fetch = (n) => {
  const of = job(), more = thisPause(), ok = () => job() === of && !!wrongTool() && +n === pausedWith() && !fault() && !s.p.indx_toolchanger?.busy; if (!ok()) return set({});
  return fanFirst(async (fine) => {
    if (!ok()) return toast('The printer status changed. Nothing was sent.');
    if (!(await forPrint(`INDX_PICK_TOOL TOOL=${+n}`, () => (fine() ? ok() : fine.no), { state: 'PAUSE', more, turns: !fine.said(), ...PICK_SAYS(+n) })) && live() && ok() && !fine()) fine.ask();
  }, PICK_FAN);
};
acts.cancel = () => set({ sheet: { k: 'confirm', title: 'Cancel this print?', text: 'You won’t be able to resume this print.', yes: 'Cancel print', no: 'Keep printing', run: () => (clearErrors(), unsure('cancel', occupied, 'The connection was lost before the print was canceled. It hasn’t ended. Cancel it again if you still want to.', 'Print not canceled')) } });
acts.again = (f) => set({ view: 'files', file: f, map: null });
acts.closejob = () => (occupied() ? toast('Print in progress') : gcode(atRest('SDCARD_RESET_FILE')));
acts.adjust = () => set({ sheet: { k: 'adjust' } });
acts.m600 = () => set({ sheet: { k: 'm600', tool: held() } });
acts.tool = (n) => set({ sheet: { k: 'tool', tool: +n } });
// (from the dialog Manual feed: back to it)
acts.heat = (what) => { set({ sheet: { k: 'heat', what, back: ui.sheet?.k === 'feed' ? ui.sheet : null, ...(what === 'bed' ? {} : { tool: held() }), value: Math.round((what === 'bed' ? s.p.heater_bed : s.p.extruder)?.target || 0) } }); readProfiles(); };
