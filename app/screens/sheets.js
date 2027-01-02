// Sheets: what opens over a page, and closes again
import { s, gcode, job, jobNow, standsOn, recordOf, addError, since, can, most, notHot, noHeat, spoken, readProfiles, readOwn, spoolNow, toldIn, noteRead, live, covers, VERSION, thisJob, fanLine, sameTool, stillHas, forPrint, unread } from '../store.js';
import { heightThere, heightRow, stepHeight } from './height.js';
import { ui, set, acts, icon, btn, heatBtn, coldSays, slider, esc, whyLast, deg, hm, clock, tools, tool, sensed, macro, held, printing, occupied, hostJob, titled, allOf, materials, profileOf, sameAs, fault, seen, toast, radio, radios, atRest, coolDown, heldUp, handFirst, headAsks, headHeld, docksLeft, toolIn, headFull, screwsWhy, atWork, worksOn, waitsNow, stillMoves, onlyAlone, STILL, WAIT, loadable, handWhy, restWhy, heatNow, watchHand, HANDS, binAsks, justAs, changeOpen } from '../ui.js';
import { openPicker } from './filament.js';
import { openKeys } from './keys.js';
import { choices, choice } from './fils.js';
import { fdbOn, rollIn } from './fdb.js';
import { heatAfter, changeHeat } from '../rules.js';
import { scanned, scanFresh, scanMade, scans } from './scan.js';
import { far, feedSheet } from './feed.js';
import { startFlow, asTheyAre, overwrites, wasIn, nameSpool, forget, pullOpen, asksFor, stillAsks } from './flow.js';
import { binFill, binPauses } from './care.js';
import { timesSheet } from './times.js';
import { mapSheet, filterSheet, check, needs, planList, planLost, planBrief, chosen, faultsOf, besides, oldAmounts, lacking, backs, stands, lackText, inTime, nextNow, notLater, fileOf, replaced, waits, passed, tagOf, atLength } from './files.js';
import { dayText, pending, startsSoon, dueSays, dueBtn, dueSlot } from './plate.js';
import { fanStopped, fanFirst, HEAT_FAN, fansOut, fansText, fansRun, fansTold, fansTurn, FANS, headFaults } from './home.js';
import { pickSheet, pickable } from './problem.js';
import { keepsPlan, tidiesUp, waiting, plateTag } from './plate.js';

// (with what it is about: the print there is, and for the cleaning the tool in the head and its filament)
acts.sheet = (k) => set({ sheet: k ? { k, job: job(), ...(k === 'clean' ? inHead() : {}) } : null, guess: null });
const inHead = () => ({ tool: held(), type: held() >= 0 ? tool(held()).type : null });
// Which dialog it is: see ask() in problem.js
// (one that turned into something else is another one: the focus goes to its title, and who hears the screen hears that.  So is one that
// is asked once more, with the same words)
const name = ({ k, tool: t, n, g, file, what, title, gone, other, nth }) => [k, t ?? n ?? g ?? '', file ?? what ?? title ?? '', gone ? 'gone' : other ? 'other' : '', nth ?? ''].join(' ');
const box = (title, body, foot, cls = '') => `<div class="veil" data-act="sheet"><section class="dlg ${cls}" role="dialog" aria-labelledby="dlg-title" data-dlg="${esc(name(ui.sheet))}" data-esc="sheet" data-act="none" data-drag="1"><i class="grab"></i><h2 tabindex="-1"><span id="dlg-title">${title}</span><button class="x" data-act="sheet" aria-label="Close">${icon('close', 36)}</button></h2>${body ? `<div class="body">${body}</div>` : ''}${foot ? `<div class="acts">${foot}</div>` : ''}</section></div>`;
acts.none = () => {};
// A question about the tool in the head is only good for that tool.  In a
// print another one can come while it is open: then it has to be asked anew.
// (cleaning is for its filament as well.  And the tool that goes on with a paused print is only asked for
// while that pause lasts, the head is empty and the changer is at rest)
const moved = (o) => {
  if (o.k === 'pick') { if (!pickable()) o.gone = true; return !!o.gone; }
  if (o.k === 'clean' && o.tool < 0 && held() >= 0) Object.assign(o, inHead());   // (it said to pick one up)
  if (o.tool == null || !['m600', 'heat', 'feed', 'clean'].includes(o.k)) return false;
  if (held() !== o.tool) o.gone = true; else if (o.k === 'clean' && o.tool >= 0 && tool(o.tool).type !== o.type) o.gone ||= 'filament';
  return !!o.gone;
};
const gone = (o) => box(o.k === 'pick' ? 'No tool needs to be picked up' : o.gone === 'filament' ? `The filament in T${o.tool} changed` : `The printhead no longer holds T${o.tool}`, `<p>${o.k === 'pick' ? 'The print or the printhead changed' : o.gone === 'filament' ? 'The filament changed' : 'The active tool changed'} while this dialog was open. No command was sent.</p>`, btn('Close', 'sheet', { cls: 'primary' }));
// A question that was asked without a print is not answered for one that
// began since, nor the one about a print for the next print.
// (Which print it is: job() in store.js.)  Feeding by hand and cleaning are
// for no print at all.
// (stands: what it was asked about, see standsOn.  A print can have begun and ended, or a pause can be the next one, without having been
// drawn here.  A pause is no reason not to cancel a print)
// (heat, the change and the adjustments too: they are for the print, or for the time without one, in
// which they were opened.  The number keys come back to the same question)
const changed = (o) => { if (!['confirm', 'nzone', 'feed', 'heat', 'preheat', 'm600', 'adjust', 'pick', 'clean', 'plate', 'takeout'].includes(o.k)) return false; o.job ??= job(); const now = standsOn(), was = o.stands || now;
  if (o.job !== job()) o.other = o.job ? 'That print has ended' : 'A new print has started';
  else if (was.print !== now.print || (o.k === 'pick' && was.pause !== now.pause && pickable()) || (o.k === 'm600' && was.change !== now.change)) o.other ||= 'This has changed';
  return !!o.other;
};
const other = (o) => box(o.other, '<p>The printer’s status changed. No command was sent. Reopen the dialog to try again.</p>', btn('Close', 'sheet', { cls: 'primary' }));
// (rest: what is asked would end whatever the printer does, or wait behind it, unseen, and be done when nobody expects it any
// more.  So it is for a printer at rest, whoever has sent what runs there, and not while a question of the printer waits)
const working = (o) => !o.job && (s.running > 0 || !!s.p.indx_toolchanger?.busy || (!!o.rest && (atWork() || !!s.prompt)));

// What the printer looks at by itself when a command of this screen arrives (_SCREEN_CHECK), and what that leaves open
const guarded = () => {
  if (!s.cmds) return '';
  const says = (x) => `<p class="w">${x} Dockside checks right before it sends a command, but something can still start in that moment.${covers('host') || tidiesUp() ? '' : ' Tool assignments that a print leaves behind stay set until the next print you start here.'} Updating the printer’s macros fixes this.</p>`;
  return !s.cmds.has('_SCREEN_CHECK') ? says('This printer doesn’t check by itself whether a command is safe right now.') : !s.guard ? says('Dockside couldn’t read what this printer checks by itself.')
    : covers('host') && covers('hands') ? '' : says(`This printer has an older safety check. It doesn’t notice ${[!s.guard.host && 'a print sent from a computer', !s.guard.hands && 'a dock being calibrated by hand'].filter(Boolean).join(' or ')}.`);
};
// What sends a hand to a fan: only while nothing moves (k: the sheet that it is on).  The nozzle is close to it, and stays
// hot in a pause: that comes first
const handAt = (k, text) => { watchHand(() => ui.sheet?.k === k && live()); const why = restWhy(), heat = heatNow(); return why ? `Keep your hands out of the printer. ${HANDS[why]}` : `${heat === 0 ? 'The nozzle may still be hot.' : `${heat > 0 ? `The nozzle heater is on, set to ${Math.round(heat)} °C.` : 'Couldn’t read whether the nozzle heater is on.'} Don’t touch the nozzle.`} ${text}`; };
// (the page opens before the first answer: that nothing is known then is no reason to call out)
const alarm = (o) => { const why = restWhy(); o.told ||= why !== 'quiet'; return why && o.told ? ' class="w"' : ''; };
const CHECK = 'Check the fan for debris, then check its wiring.';
const SHEETS = {
  // Before the first move, when nobody knows whether the head was left in a dock (see handFirst in ui.js)
  // (what is to be done by hand is said only while the printer says that it stands still: watchHand.  What turns something off is in
  // the middle and "It's clear" at the right, never one in the place of the other: as where a dock was calibrated, see calibrate.js.
  // The heater comes first, also one that can't be read.  Once it was turned off here (cold) it isn't in the way of the motors.
  // And before all of it that a scheduled print can start, see startsSoon: what cancels that has a place of its own, see dueSlot.  Who has looked
  // and says that it is clear keeps that print)
  head: (o) => { watchHand(() => ui.sheet?.k === 'head' && live()); const h = headAsks(), due = startsSoon(), why = handWhy(), no = ['contact', 'print', 'quiet', 'moving', 'job'].includes(why), heat = no ? 0 : heatNow(), wait = atWork() || no, sub = wait ? (why === 'print' ? 'Print in progress' : atWork() || why === 'moving' ? 'The printer is busy' : 'Waiting for the printer') : '', next = heat === null && o.cold && headHeld(); return box('Is the printhead clear of the docks?', `${due ? dueSays(due, 'move the printhead', whyLast()) : whyLast()}<p>${h?.k === 'dock' ? `It may still be in ${toldIn() !== null ? `dock ${toldIn()}` : 'a dock'}, after a calibration or a tool change that wasn’t finished.` : 'Couldn’t check whether the printhead was left in a dock.'} Look at it before the printer moves.${h?.k !== 'record' || noteRead() ? '' : due ? ' If docks were calibrated lately, “It’s clear” also says that the dock screws are loose.' : ' If docks were calibrated lately, also check that each silver dock screw is loosened one turn.'}</p>${due ? '' : no ? `<p class="w">Keep your hands out of the printer. ${HANDS[why]}</p>` : heat !== 0 ? `<p class="w">${heat > 0 ? `The nozzle heater is on, set to ${deg(heat)}.` : 'Couldn’t read whether the nozzle heater is on.'} Don’t touch the nozzle or the printhead. ${next ? 'The X and Y motors are on, too. Turn them off next.' : 'If it’s in a dock, turn the heater off first.'}</p>` : `<p>${headHeld() || why === 'on' ? 'The X and Y motors are on. Turn them off before you touch the printhead.' : why ? 'Couldn’t read whether the X and Y motors are off. If it’s in a dock, don’t touch it yet.' : 'If it’s in a dock, pull it straight out by hand and move it to the middle of the bed.'}</p>`}`, btn('Back', 'sheet') + dueSlot(due, o) + (heat !== 0 && !next ? btn('Turn off nozzle heater', 'nozoff', { cls: headHeld() && !due ? 'primary' : '', off: wait }) : headHeld() ? btn('Turn motors off', 'dockfree', { cls: due ? '' : 'primary', off: wait, sub }) : '<i></i>') + (headHeld() ? '<i></i>' : btn('It’s clear', 'headclear', { cls: due ? '' : 'primary', off: wait, sub })), 'slots'); },
  // Before a tool is fetched or put away, after docks were calibrated without the printer's own setup (see loosened in ui.js)
  // (what is to be done by hand is said only while nothing moves, and not in a print, nor while a scheduled one can start: the
  // printer doesn't know of these screws, and starts it all the same.  With a tool in the head none of the docks that are left can
  // be measured, so it doesn't lead back to them: the screws are loosened, the tool is parked, and they are tightened again)
  screws: (o) => { watchHand(() => ui.sheet?.k === 'screws' && live()); const left = docksLeft(), full = toolIn() ? headFull() : '', due = startsSoon(), why = screwsWhy(), tight = handFirst()?.k === 'tight', timed = !!macro('PRINT_AFTER').file; return box('Are the dock screws loosened?', `${due ? dueSays(due, 'loosen the dock screws', whyLast()) : ''}<p>${tight ? 'Docks are measured with tight screws. With tight screws, a dock can’t give way when a tool comes or goes.' : 'Couldn’t check whether the dock screws are still tight from a calibration.'} Until they’re loose, ${timed ? 'Dockside doesn’t pick up or park a tool' : 'no tool is picked up or parked, and no print starts'}.</p>${tight && left.length ? `<p>Docks left to measure: ${left.join(', ')}. ${full || 'To measure them, tap Back and keep the screws tight.'}</p>` : ''}${due ? '<p>If they’re loose already, tap All loosened.</p>' : why ? `<p class="w">Keep your hands out of the printer. ${HANDS[why]}</p>` : `<p>${tight && left.length && !full ? 'Otherwise, loosen' : 'Loosen'} each silver dock screw exactly one turn, then tap All loosened.</p>`}`, btn('Back', 'sheet') + dueSlot(due, o) + btn('All loosened', 'loosened', { cls: due ? '' : 'primary', ico: due ? '' : 'check', off: !!why, sub: !why ? '' : why === 'print' ? 'Print in progress' : why === 'moving' ? 'The printer is busy' : 'Waiting for the printer' }), 'slots'); },
  // Before Z is homed (see plateFirst)
  plate: (o) => { const print = occupied(), wait = atWork(), due = startsSoon(); return box('Is the plate clear?', `${due ? dueSays(due, 'reach for the plate') : ''}<p>A print may still be on it. To home, the bed rises until the nozzle touches it, and the printhead crosses the plate. Both can hit a print.</p>${due ? '' : print || wait ? `<p class="w${print || worksOn() ? '' : ' mute'}">Keep your hands out of the printer. ${print ? HANDS.print : `${STILL}.`}</p>` : '<p>Check the plate and remove anything on it.</p>'}`, btn('Back', 'sheet') + dueSlot(due, o) + btn('Plate is clear', 'platego', { cls: due ? '' : 'primary', ico: due ? '' : 'check', hold: true, tag: seen(job()), off: print || wait, sub: print ? 'Print in progress' : wait ? STILL : 'Hold to continue' }), 'slots'); },
  confirm: (o) => { const wait = working(o), why = !wait || !o.rest ? '' : s.prompt ? 'The printer is waiting for an answer. Go back and answer it first.' : 'The printer is working. Wait until it’s done.'; return box(esc(o.title), `<p>${esc(o.text)}</p>${why && `<p class="w">${why}</p>`}`, btn(o.no || 'Back', 'sheet') + btn(o.yes, 'yes', { cls: o.good ? 'primary' : 'bad', off: wait, sub: wait ? 'The printer is busy' : '' })); },
  map: (o) => mapSheet(box, o),
  lfilter: () => filterSheet(box),
  times: () => timesSheet(box),
  // Everything about one tool
  tool: ({ tool: n }) => {
    const t = tool(n), off = occupied() || waitsNow(), feed = t.active && !occupied() && !(s.running > 0), fil = (label, k, o = {}) => heatBtn(label, 'tfil', { arg: `${k},${n}`, off, ...o });
    const move = btn(t.active ? 'Park tool' : 'Pick up tool', t.active ? 'tpark' : 'pickup', { arg: n, hold: true, tag: seen(held(), fault()), off, sub: 'Hold' });
    return box(`Tool ${n}<em>${!occupied() && worksOn() ? `<span class="w">${WAIT}</span>` : t.active ? 'In printhead' : 'In dock'}</em>`, `<div class="tinfo"><div class="big ${t.empty ? 'none' : ''}" style="${t.empty ? '' : `background:${esc(t.color)}`}"></div>
      <div class="rows">${((is) => (t.empty || occupied() || !can('SET_FILAMENT') ? `<div class="trow"><span>Filament</span><b>${is}</b></div>` : `<button class="trow" data-act="tname" data-arg="${n}" ${off ? 'disabled' : ''}><span>Filament</span><b>${is}</b>${icon('right', 30)}</button>`))(t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}${t.left != null ? `, ${t.left} g left` : ''}`)}${t.empty || occupied() || !can('CLEAR_FILAMENT') ? '' : `
      <button class="trow" data-act="forget" data-arg="${n}" ${off ? 'disabled' : ''}><span class="${sensed(n) === false ? 'w' : ''}">${sensed(n) === false ? 'No filament at sensor' : 'Nothing in this tool?'}</span><b>Mark as empty</b>${icon('right', 30)}</button>`}
      <button class="trow" data-act="nzone" data-arg="${n}" ${off ? 'disabled' : ''}><span>Nozzle</span><b>${esc(t.nozzle)}${t.hard ? ', hardened' : ''}</b>${icon('right', 30)}</button>
      <button class="trow" data-act="feed" data-arg="${n}" ${feed ? '' : 'disabled'}><span>Manual feed</span><b>${t.active ? (({ push, pull }) => (push === pull ? `Extrude or retract up to ${push} mm` : `Extrude up to ${push} mm, retract up to ${pull} mm`))(far()) : 'Pick up this tool first'}</b>${icon('right', 30)}</button>
      <button class="trow" data-act="cal" data-arg="offsets" ${off ? 'disabled' : ''}><span>Offsets</span><b class="${t.stale ? 'w' : ''}">${t.stale ? 'Not measured' : 'Measured'}</b>${icon('right', 30)}</button>${printing() ? `<div class="trow long"><span>If filament runs out</span>${((l) => { const stop = l.find((x) => x.why && x.hard), on = l.filter((x) => x !== stop && x.off === null), odd = on.filter((x) => x.why), text = [on.map((x, k) => `${k ? ', then' : 'Switch to'} T${x.n}`).join(''), ...odd.map((x) => `Check T${x.n}: ${lackText(x)}`), stop && `T${stop.n} can’t take over${on.length ? ' after that' : ''}: ${lackText(stop)}`].filter(Boolean).join('. '); return `<b class="${stop || odd.length ? 'w' : ''}">${l.length ? esc(text) : 'Prompt for filament'}</b>`; })(nextNow(n))}</div>${t.active ? '' : backs(n).map((x) => `<div class="trow"><span>Backup for T${x.n}</span><b class="${x.why ? 'w' : ''}">${esc(stands(x))}</b></div>`).join('')}` : ''}</div></div>${printing() ? `<p>Print in progress. ${esc(inTime(n))} To change filament in the active tool, open the Print page.</p>` : ''}`,
      occupied() ? '' : t.empty ? fil('Load', 'load', { cls: 'primary' }) + (stuckIn(n) ? heatBtn('Unload', 'takeout', { arg: n, off }) : '') + move : fil('Change', 'change', { cls: 'primary' }) + fil('Unload', 'unload') + fil('Purge', 'purge') + move);
  },
  // Filament in a tool that has none by the printer's record (see stuckIn)
  takeout: (o) => { const wait = atWork(); return box(`Which filament is in tool ${o.tool}?`, `<p>The sensor sees filament in this tool, but the printer has it recorded as empty. An aborted load can leave it like that. Select the material: the printer heats the nozzle for it, then retracts it.</p><div class="types many" ${radios('Material')}>${materials().filter(loadable).map((m) => `<button class="chip ${m === o.type ? 'on' : ''}" ${radio(m === o.type)} data-act="takeoutof" data-arg="${esc(m)}">${esc(m)}</button>`).join('')}</div>${coldSays()}`, btn('Back', 'sheet') + heatBtn(`Unload tool ${o.tool}`, 'takeoutgo', { cls: 'primary', hold: true, tag: seen(o.tool, o.type), off: !o.type || wait, sub: wait ? 'The printer is busy' : 'Hold to start. The printer will move and heat up.' }), 'wide'); },
  // One heater: the tile that was tapped
  pick: () => pickSheet(box),
  // In a filament change of a print: the spool that goes in.  The material stays
  spoolin: () => {
    // (a load of a tool: nothing says that it was the same filament before, and the roll that came out can go in again)
    const f = ui.flow; if (!f || !stillAsks(ui.sheet)) return '';
    const m600 = f.kind === 'm600', t = tool(f.tool), type = goesIn(f), old = m600 ? f.from?.find((x) => x.n === f.tool) || wasIn(f.tool) || t : {}, to = m600 ? f.to : f.said?.[f.tool];
    const one = (arg, color, name, sub, on, at = -1) => `<button class="${on ? 'on' : ''}" ${radio(on)} ${at >= 0 ? 'disabled' : ''} data-act="spoolin" data-arg="${esc(arg)}"><i ${color ? `style="background:${esc(color)}"` : 'class="none"'}></i><span>${esc(name)}<small>${at >= 0 ? `In T${at}. ` : ''}${esc(sub)}</small></span></button>`;
    // With Filament DB every roll is a spool of its own.  The one that came out is left out, and
    // only that one: the other rolls of the same filament are what most often goes in.  They come
    // first, each with its roll and what is left on it.  "Another roll" is for one that the
    // database does not have yet: the filament is known then, the roll is not.
    const db = fdbOn(), roll = old.db?.spool || null, kind = old.db?.filament || null;
    const sub = (x) => (x.db ? [x.name.startsWith(x.vendor) ? '' : x.vendor, x.label, x.left != null ? `${x.left} g` : '', x.where].filter(Boolean).join(', ') : x.vendor);
    const is = (x) => !!to && !to.same && (x.db ? to.db?.spool === x.db.spool : to.name === x.name && to.vendor === x.vendor && to.color === x.color);
    const list = choices().filter((x) => sameAs(x.type, type) && (db ? !roll || x.db?.spool !== roll : !(old.name === x.name && old.vendor === x.vendor))).sort((a, b) => (kind ? (b.db?.filament === kind) - (a.db?.filament === kind) : 0));
    return box(`Which spool are you loading into tool ${f.tool}?`, `<p>${m600 ? `Keep the same material (${esc(type || 'the current type')}).` : `The printer is loading ${esc(type || 'filament')}.`} Select a spool so Dockside can show its color and remaining filament when available.</p>
      ${scans() ? '<p>Or hold the spool to the reader.</p>' : ''}${ui.sheet.note ? `<p class="w err">${icon('warn', 30)}<span>${esc(ui.sheet.note)}</span></p>` : ''}<div class="spin" ${radios('Spool')}>${old.name && old.name !== 'No color set' && (!db || kind) ? one('same', old.color, db ? 'Same filament, unlisted spool' : 'Same filament, new spool', old.name, to?.same) : ''}${list.map((x) => one(x.key, x.color, x.name, sub(x), is(x), rollIn(x.db?.spool, [f.tool]))).join('')}${one('none', '', `Other ${type || 'filament'}`, 'No color', !!to?.plain)}</div>`, btn('Back', 'sheet'), 'wide');
  },
  heat: ({ what, value, tool: n, back }) => {
    const bed = what === 'bed', then = bed ? { way: '', text: '' } : resumeHeat(value), now = (bed ? s.p.heater_bed : s.p.extruder)?.temperature, sets = [['Off', 0], ...['PLA', 'PETG', 'ASA', 'TPU'].filter((m) => materials().includes(m)).map((m) => [m, profileOf(m)?.[bed ? 'bed' : 'nozzle']]).filter(([, v]) => v).sort((a, b) => a[1] - b[1])];   // (the printer's own: none, if it has not said them)
    // (what Resume does with it comes first: at the end it is out of sight on a small phone, and the button isn't)
    return box(`${bed ? 'Bed' : `Nozzle T${n}`}<em>currently ${deg(now)}</em>`, `${then.text ? `<p>${then.text}</p>` : ''}<div class="group" ${radios('Heat to')}>${sets.map(([l, v]) => btn(l, 'hset', { arg: v, on: v === value, off: v > most(what), sub: v > most(what) ? `${v}°, max. ${most(what)}°` : v ? v + '°' : '' })).join('')}</div><div class="exact"><button class="chip sq" data-act="hstep" data-arg="-1" aria-label="Decrease by 1 °C" ${value > 0 ? '' : 'disabled'}>−</button><button class="chip" data-act="hkeys" aria-label="Enter a temperature. Current target is ${value ? value + ' degrees' : 'off'}.">${icon('adjust', 30)}${value ? value + '°' : 'Off'}<small>Enter temperature</small></button><button class="chip sq" data-act="hstep" data-arg="1" aria-label="Increase by 1 °C" ${value < most(what) ? '' : 'disabled'}>+</button></div>${slider('heat', 'Heat to', value, { max: most(what), unit: '°', zero: 'Off' })}${notHot(what, value) ? `<p class="w">${notHot(what, value)}</p>` : ''}`,
      btn('Back', back ? 'hback' : 'sheet') + btn(value ? `Heat to ${value} °C` : 'Turn off', 'hgo', { cls: 'primary', hold: value > 0, tag: seen(what, n, value, then.way), off: !!notHot(what, value), sub: !value ? '' : noHeat()?.label || 'Hold' }));
  },
  // Both heaters for a material.  "on" is the tool, -1 for the bed alone.
  // The temperatures are the printer's, of the entry that the title names;
  // without them nothing is heated from here, and nothing else is taken.
  // They are asked for each time this opens, and what was read before is not
  // shown meanwhile: it can be another one by now
  preheat: ({ type, on }) => {
    const t = on >= 0 ? tool(on) : null, off = occupied() || s.running > 0, min = s.idle ? Math.round(s.idle / 60) : null, p = preset(type), why = s.profilesNote, much = p ? tooHot(p, on) : noHeat()?.text || '', moves = on >= 0 && held() !== on && waitsNow();
    const mats = materials([type, ...tools().map((x) => x.type)]), rows = Math.ceil(mats.length / 10);
    const note = `${much ? `<p class="w">${much}</p>` : ''}${t && !sameAs(t.type, type) && t.type !== type ? `<p class="w">T${on} has ${esc(t.type || 'no filament')}${t.empty ? '' : ' loaded'}. You selected ${esc(type)}.</p>` : ''}<p>${p && t && !noHeat() && held() !== on ? `The printer will pick up T${on} first. ` : ''}${min && rows < 2 && !noHeat() ? `When idle, the printer turns off the heaters after ${min} min.` : ''}</p>`;
    const source = p ? (p.from === type ? `${esc(type)} printer preset` : `${esc(type)} uses the printer’s ${esc(p.from)} preset`) + (p.custom ? ', from the printer configuration' : '') : '';
    const goal = p ? `<div class="goal"><div><span>${icon('bed', 30)}Bed</span><b>${p.bed}°</b></div><div class="${t ? '' : 'same'}"><span>${icon('nozzle', 30)}${t ? `Nozzle T${on}` : 'Nozzle'}</span><b>${t ? p.nozzle + '°' : 'Unchanged'}</b></div></div>`
      : `<div class="goal none"><p class="${why === 'reading' || (!why && !s.profiles) ? '' : 'w'}">${why === 'reading' || (!why && !s.profiles) ? 'Loading temperature presets…' : why ? `Couldn’t retrieve temperature presets (${esc(why)}).` : `No preset for ${esc(type)}.${noHeat() ? '' : ' Set the bed and nozzle temperatures manually.'}`}</p></div>`;
    const go = p ? btn(t ? `Heat bed and T${on}` : 'Heat the bed', 'phgo', { cls: 'primary', hold: true, tag: seen(type, on, t?.type, held(), p.bed, p.nozzle), off: off || !!much || moves, sub: noHeat() ? noHeat().label : !s.limits ? 'Reading the limits' : much ? 'Above the maximum' : moves && !occupied() && worksOn() ? STILL : 'Hold to start' })
      : why && why !== 'reading' ? btn('Try again', 'phread', { cls: 'primary', off: s.running > 0 }) : s.profiles ? btn('Set bed temperature', 'heat', { arg: 'bed', off }) + (held() >= 0 ? btn(`Set T${held()} temperature`, 'heat', { arg: 'nozzle', off }) : '') : btn('Heat', 'none', { cls: 'primary', off: true, sub: 'Loading presets' });
    return box(`Preheat${source ? `<em>${source}</em>` : ''}`, `<div class="group tight mats" style="--n:${Math.max(7, Math.ceil(mats.length / rows))}" ${radios('Material')}>${mats.map((k) => btn(k, 'phtype', { arg: k, cls: long(k), on: k === type || (!mats.includes(type) && sameAs(k, type)) })).join('')}</div>
     <div class="group tight" ${radios('Select heaters')}>${btn('Bed only', 'phon', { arg: -1, on: on < 0 })}${tools().map((x) => btn(`T${x.n}`, 'phon', { arg: x.n, on: x.n === on, cls: x.empty ? '' : long(x.type), off: x.empty, sub: x.empty ? 'Empty' : x.type })).join('')}</div>
     ${goal}${note}`, btn('Back', 'sheet') + go, 'wide');
  },
  // A little filament forth or back, to see whether it moves at all
  feed: ({ tool: n }) => feedSheet(box, n),
  // The printer leads through it with its own questions
  stuck: () => {
    const ok = can(RELEASE), off = occupied() || waitsNow();
    return box('Release a stuck nozzle', `<p>Use this if the nozzle won’t release from the printhead. For a clog, use Cold pull. If the nozzle fell off, follow the recovery prompt.</p>${ok ? '<p>The printer will ask for confirmation before moving. Stay nearby. The nozzle may be hot.</p>' : `<p class="w">This printer doesn’t support ${RELEASE}.</p>`}`,
      btn('Back', 'sheet') + (ok ? btn('Start', 'stuckgo', { cls: 'primary', hold: true, tag: seen(held(), s.p.indx_head?.nozzle_present), off, sub: !occupied() && worksOn() ? STILL : 'Hold to start' }) : ''));
  },
  adjust: () => {
    const g = s.p.gcode_move || {}, sp = Math.round(g.speed_factor * 100), fl = Math.round(g.extrude_factor * 100), row = (bar, what, act, on) => `<div class="arow">${bar}${btn('100%', act, { arg: 100, off: on, name: `Reset ${what} to 100%` })}</div>`;
    // (a pause has 100 % of its own, and Resume brings back what the print had: what is set now would be lost)
    if (s.p.pause_resume?.is_paused) return box('Adjust this print', slider('fan', 'Cooling', Math.round((s.p.fan?.speed || 0) * 100), { zero: 'Off' }) + '<p>You can change the ' + (heightThere() ? 'speed, flow, and nozzle height' : 'speed and flow') + ' after you resume the print. They stay as they were before the pause.</p>', btn('Done', 'sheet', { cls: 'primary' }), 'wide');
    return box('Adjust this print', row(slider('speed', 'Speed', sp, { min: 50, max: 150 }), 'speed', 'slide-speed', sp === 100) + row(slider('flow', 'Flow', fl, { min: 80, max: 120, step: 1 }), 'flow', 'slide-flow', fl === 100) + slider('fan', 'Cooling', Math.round((s.p.fan?.speed || 0) * 100), { zero: 'Off' }) + heightRow(), btn('Done', 'sheet', { cls: 'primary' }), 'wide');
  },
  fmenu: ({ file }) => box(titled(file), '', btn('Open', 'fopen', { arg: file, cls: 'primary', ico: 'play' }) + btn('Start later', 'later', { arg: file, ico: 'clock', off: !!notLater(fileOf(file)), sub: notLater(fileOf(file)) }) + btn('Delete', 'del', { arg: file, cls: 'bad', ico: 'trash', off: printing() && s.p.print_stats.filename === file })),
  m600: ({ tool: n }) => { const t = tool(n); return box(`Change filament in tool ${n}?`, `<p>The printer pauses and unloads the filament over the waste bin. Replace the filament by hand, check the purge, then select Resume print.</p><p>Use the same material (${esc(t.type || 'PLA')}).</p>${fanStopped() ? `<p class="w">The heat break fan stopped turning. ${s.p.pause_resume?.is_paused ? 'Check it first.' : 'Pause the print and check it first.'} The printer heats the nozzle for this change, and without the fan the filament softens above it and clogs it.</p>` : ''}${coldSays()}`, btn('Keep printing', 'sheet') + heatBtn('Change filament', 'm600go', { arg: n, cls: 'primary', hold: true, tag: seen(t.type, t.name, job(), fanStopped()), sub: 'Hold to start' })); },
  later: ({ file, at }) => {
    const why = notLater(fileOf(file)), uses = why ? [] : check(fileOf(file)), bad = uses.filter((u) => u.bad), list = bad.map((u) => esc(needs(fileOf(file), u))), many = list.length > 1, few = uses.filter((u) => u.short || u.vacant);
    // (all that is noted as seen has to be said here: faultsOf and oldAmounts are what is noted)
    const more = why ? [] : [...faultsOf(fileOf(file)), ...besides(fileOf(file)), ...oldAmounts(fileOf(file))].filter((x) => /unknown$|not measured$|be checked$|up to date$|^Backup/.test(x));
    const lines = why ? [esc(atLength(why))] : [bad.length && `Resolve these tool mismatches (${bad.length} of ${uses.length}) before the print starts.${many ? '' : ` <span class="both">${list[0]}.</span>`}`, few.length && `Insufficient filament: ${[...new Set(few.map((u) => (u.vacant ? `the sensor of T${u.t.n} sees none` : lacking(u))))].join(', ')}.`, more.length && `Check before it starts: ${esc(more.join(', '))}.`].filter(Boolean), note = many ? `<div class="w odds"><p>${lines[0]}</p><ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul>${lines.length > 1 ? `<p>${lines.slice(1).join(' ')}</p>` : ''}</div>` : lines.length ? `<p class="w">${lines.join(' ')}</p>` : '', off = !!why || s.running > 0;
    const f = fileOf(file), tools$ = !why && chosen(f) ? planBrief(f) : '';
    if (at) { const d = new Date(at), old = passed(at);
      return box('Start at a set time', `<p class="when"><b>${clock(d)}</b><span>${old ? '<i class="w">That time has passed</i>' : `${dayText(at)}, in ${hm((at - Date.now()) / 1000)}`}</span></p><p>${titled(file)} starts by itself if the printer is free then.</p>${note}${tools$}<div class="group g6">${[-60, 60, -5, 5, -1, 1].map((m) => btn(`${m < 0 ? '−' : '+'}${waits(Math.abs(m))}`, 'laterstep', { arg: m })).join('')}</div>`,
        btn('Back', 'latertime') + btn(old ? 'Schedule' : `Start at ${clock(d)}`, 'laterrun', { arg: 'at', tag: tagOf(file), cls: 'primary', ico: 'clock', off: off || old }), tools$ || bad.length ? 'wide times' : ''); }
    // (a plate that can't be cleared now: that it has to be clear by then)
    return box('Start later', `<p>${occupied() || startsSoon() || atWork() ? `The plate has to be clear when ${titled(file)} starts.` : `Clear the plate before scheduling ${titled(file)}.`} It starts by itself if the printer is free then. If another print is still running at that time, this one is dropped. If another print ran before it, you’ll need to confirm that the plate is clear.</p>${note}${tools$}<div class="group g5">${[5, 15, 30, 60, 120, 240, 360, 480, 720].map((m) => btn(waits(m), 'laterrun', { arg: m, tag: tagOf(file), off, name: `Start in ${waits(m)}` })).join('')}${btn('Set time', 'latertime', { off })}</div>`, btn('Back', 'sheet'), tools$ || bad.length ? 'wide times' : '');
  },
  // The small fan of the printhead stands still.  What the printer's own question says, for as long as it is so
  fan: (o) => {
    const host = hostJob() && s.p.indx_toolchanger?.host_print, paused = !!s.p.pause_resume?.is_paused || s.p.print_stats?.state === 'paused', runs = (host || printing()) && !paused, due = startsSoon();
    if (!fanStopped()) return box('The heat break fan is turning again', `<p>${host && paused ? 'The print can be resumed at the computer.' : printing() && paused ? 'You can resume the print.' : 'Nothing more to do.'}</p>`, btn('Close', 'sheet', { cls: 'primary' }));
    return box('The heat break fan isn’t turning', `${due ? dueSays(due, 'check the fan') : ''}<p>This small fan on the printhead keeps the filament above the nozzle cold. Without it, the filament softens there and clogs the nozzle.</p>${due ? '' : `<p${runs ? '' : alarm(o)}>${runs ? 'Keep your hands out of the printer while it prints.' : handAt('fan', CHECK)}</p>`}<p${runs ? ' class="w"' : ''}>${runs ? `The print is still running. The printer pauses a print only once for this. Pause it ${host ? 'at the computer ' : ''}before you check the fan.` : paused ? `Don’t resume the print${host ? ' at the computer' : ''} until the fan is fixed. Resuming heats the nozzle again, and the printer may not pause this print for the fan again.` : 'The printer keeps the nozzle heater off while nothing is printing.'} This warning stays until the nozzle is hot again and the fan turns.</p>`, (due ? dueBtn(due, { cls: '', ico: 'close' }) : '') + btn('Close', 'sheet', { cls: 'primary' }));
  },
  // The other fans of a print: it goes on without them, and they are said for as long as they stand still
  fans: (o) => {
    const l = fansOut(), host = hostJob() && s.p.indx_toolchanger?.host_print, runs = fansRun(), shut = btn('Close', 'sheet', { cls: 'primary' });
    if (fansTurn()) return box('The fans are turning again', '<p>Nothing more to do.</p>', shut);
    if (!fansTold()) return box('Fan status unavailable', '<p>The printer isn’t reporting whether its fans are turning.</p>', shut);
    // (no warning is not a fan that turns: see watchFans)
    if (!l.length) return box('No fan warning right now', '<p>The printer checks these fans only while it prints, and the print fan only at full speed. It also clears a warning when the print resumes. So no warning doesn’t mean that the fans turn.</p>', shut);
    return box(fansText(), `${l.map((k) => `<p>${FANS[k][1]}</p>`).join('')}<p${runs ? ' class="w"' : alarm(o)}>${runs ? `The print is still running. Pause it ${host ? 'at the computer ' : ''}before you check the fan${l.length > 1 ? 's' : ''}, and keep your hands out until then. Check for debris first, then the wiring.` : handAt('fans', 'Check for debris first, then the wiring.')}</p>`, shut);
  },
  pending: () => {
    const p = pending(); if (!p) return box('Scheduled print', '<p>No print is scheduled anymore.</p>', btn('Close', 'sheet', { cls: 'primary' }));
    const f = fileOf(p.file), in_ = allOf(p.file);
    return box(titled(p.file), `<p>${esc(p.text)}</p>${p.warn ? `<p class="w">${esc(p.warn)}</p>` : ''}${in_ ? `<p class="path"><span>Folder</span> ${esc(in_).replace(/\//g, '/<wbr>')}</p>` : ''}${p.d && !planLost(p.d) ? planList(f, p.d) : p.plate ? `<p class="w">${p.d.plan.to ? 'The printer has another number of tools now' : 'Its tool assignments can’t be read'}.</p>` : keepsPlan() ? '<p>It uses the tool assignments that were set when it was scheduled.</p>' : ''}`,
      btn('Back', 'sheet') + btn('Cancel print', 'pendno', { arg: p.plate ? 'wait' : p.id ?? '', cls: 'bad', ico: 'close', tag: plateTag() }), 'wide');
  },
  // What nozzle a tool has: size, high flow, and whether it is hardened (for
  // abrasive filament).  All of it is chosen first and then set at once;
  // only what was changed is told, the printer keeps the rest
  nzone: (o) => { const n = o.n, z = tool(n).noz, d = o.d ?? z.diameter, h = o.h ?? !!z.high_flow, hard = o.hard ?? !!z.hardened, same = d === z.diameter && h === !!z.high_flow && hard === !!z.hardened;
    return box(`Nozzle for tool ${n}`, `<p>Current nozzle is ${esc(tool(n).nozzle)}${z.hardened ? ', hardened' : ', not hardened'}. Measure the offsets again after replacing the nozzle.</p><div class="group g6" ${radios('Nozzle size')}>${[[.25, 0], [.4, 0], [.4, 1], [.6, 0], [.6, 1], [.8, 0]].map(([x, y]) => btn(`${x}${y ? ' HF' : ''}`, 'nzpick', { arg: `${x},${y}`, on: d === x && h === !!y })).join('')}</div>
     <div class="group tight" ${radios('Nozzle hardness')}>${btn('Not hardened', 'nzhard', { arg: 0, on: !hard, sub: 'Brass' })}${btn('Hardened', 'nzhard', { arg: 1, on: !!hard, sub: 'For abrasive filament' })}</div>`,
      btn('Back', 'tool', { arg: n }) + btn(same ? 'No changes' : `Set ${d}${h ? ' HF' : ''}${hard ? ', hardened' : ''}`, 'nzset', { cls: 'primary', off: same })); },
  pullopen: () => { const o = pullOpen(); return !o ? box('Cold pull', '<p>The cold pull has ended.</p>', btn('Close', 'sheet', { cls: 'primary' })) : box(`The cold pull of T${o.tool} isn’t finished`, `<p>The printer is waiting for an answer, but its question is no longer available, so the cold pull can’t continue. Until it ends, the printer refuses to print or to load filament.</p><p>Ending it turns off the nozzle heater. The tool stays where it is, along with any filament in it.</p>`, btn('Back', 'sheet') + btn('End cold pull', 'pullend', { cls: 'primary' })); },
  cold: () => box('Select a tool for the cold pull', `<p>Unload the tool first and have light-colored PLA ready. Stay at the printer for the entire process, about 15 minutes.</p><div class="group g4">${tools().map((t) => heatBtn(`T${t.n}`, 'coldrun', { arg: t.n, off: occupied() || waitsNow(), sub: t.empty ? 'Empty' : t.type })).join('')}</div>${!occupied() && worksOn() ? `<p class="w">${WAIT}</p>` : ''}${coldSays()}`, btn('Back', 'sheet'), 'wide'),
  clean: ({ tool: n }) => box('Clean the nozzle', n < 0 ? '<p>Pick up a tool first. Tap a tool on the Home page.</p>' : tool(n).empty ? `<p class="w">Load filament into T${n} before purging.</p>` : `<p>T${n} heats up over the waste bin and purges 25 mm of ${esc(tool(n).type)}. The nozzle cools until the filament is soft, is wiped along the brush, and is wiped once more when it is cooler. Then the heater turns off and the tool is parked. This takes a few minutes.</p>${coldSays()}`, btn('Back', 'sheet') + heatBtn('Clean', 'cleanrun', { arg: n, cls: 'primary', hold: true, tag: seen(n >= 0 && tool(n).type), off: n < 0 || tool(n).empty || occupied() || waitsNow(), sub: !occupied() && worksOn() ? STILL : 'Hold' })),
  notset: ({ file, why }) => box(`${titled(file)} won’t start automatically`, `<p class="w">${esc(why)}.</p><p>Dockside couldn’t reschedule this print. Review the file, then start the print or schedule it again.</p>`, btn('Close', 'sheet', { cls: 'primary' })),
  bin: () => box('Waste bin', `<p>The bin is about ${Math.round(binFill() * 100)}% full. The printer estimates this from purges and tool changes.</p>${binAsks() ? '<p>The print is paused because the bin is full. The nozzle and the bed may still be hot.</p>' : ''}${binPauses() === undefined ? '' : `<button class="trow tog" data-act="binpause" data-arg="${binPauses() ? 0 : 1}" role="switch" aria-checked="${binPauses()}"><span>Pause a print when the bin is full</span><i class="sw2 ${binPauses() ? 'on' : ''}"></i></button>`}`, btn('Back', 'sheet') + btn('Bin emptied', 'emptied', { cls: 'primary' })),
  changer: () => { const h = s.p.indx_head || {}, st = s.p.indx_toolchanger?.stats || {}; return box('Tool changer', `<dl class="facts wrap"><div><dt>Tool changes</dt><dd>${st.changes ?? '--'}</dd></div><div><dt>Failed changes</dt><dd>${st.failed_changes ?? '--'}</dd></div><div><dt>Retries</dt><dd>${st.park_retries == null && st.pickup_retries == null ? '--' : (st.park_retries ?? 0) + (st.pickup_retries ?? 0)}</dd></div><div><dt>Nozzle drops</dt><dd>${st.lost_nozzles ?? '--'}</dd></div><div><dt>Supply voltage</dt><dd>${h.voltage?.toFixed(1) ?? '--'} V</dd></div><div><dt>Printhead board temperature</dt><dd>${deg(h.board_temp)}</dd></div><div><dt>Heat break fan</dt><dd class="${h.heatbreak_fan_ok === false ? 'w' : ''}">${h.heatbreak_fan_ok === false ? 'Fan fault' : h.heatbreak_fan_ok === true ? 'OK' : 'No reading'}</dd></div><div class="names"><dt>Faults</dt><dd class="${headFaults().length ? 'w' : ''}">${!Array.isArray(h.latched_faults) ? '--' : h.latched_faults.length ? esc(h.latched_faults.join(', ')) : 'None'}</dd></div></dl>${headFaults().length ? `<p class="w">The printer won’t heat the nozzle until ${headFaults().length > 1 ? 'these faults are' : 'this fault is'} cleared. Find the cause first. Then run INDX_HEAD_CLEAR_FAULTS in Mainsail.</p>` : ''}<p class="dimt">Counts reset when Klipper starts. Retries include additional attempts to park or pick up a tool.</p>`, btn('Close', 'sheet'), 'wide'); },
  about: () => box('About', `<dl class="facts ver"><div><dt>Dockside</dt><dd>${esc(VERSION)}</dd></div><div><dt>Klipper</dt><dd>${esc(s.sys?.klipper || '--')}</dd></div><div><dt>Moonraker</dt><dd>${esc(s.sys?.moonraker || '--')}</dd></div><div><dt>Safety check</dt><dd>${!s.cmds ? '--' : !s.cmds.has('_SCREEN_CHECK') ? 'None' : !s.guard ? 'Unknown' : covers('host') && covers('hands') ? 'Complete' : 'Older'}</dd></div></dl>${guarded()}<pre class="scroll">${esc([...s.log].reverse().slice(0, 40).map(spoken).join('\n') || 'No messages yet')}</pre>`, btn('Close', 'sheet'), 'wide'),
};
const swapped = () => box('This file has changed', '<p>The file was replaced or deleted while this dialog was open. No command was sent.</p>', btn('Close', 'sheet', { cls: 'primary' }));
// (asked again right before what it is about is sent)
export const outdated = (o) => !!o && (moved(o) || changed(o));
export const sheet = () => (replaced(ui.sheet) ? swapped() : changed(ui.sheet) ? other(ui.sheet) : moved(ui.sheet) ? gone(ui.sheet) : SHEETS[ui.sheet.k]?.(ui.sheet) || '');
const RELEASE = 'INDX_RELEASE_NOZZLE';
acts.stuckgo = () => { set({ sheet: null }); if (occupied()) return toast('Print in progress'); if (heldUp() || stillMoves()) return; gcode(RELEASE, onlyAlone()); };
acts.preheat = () => { const t = held() >= 0 && !tool(held()).empty ? tool(held()) : null, first = tools().find((x) => !x.empty); set({ sheet: { k: 'preheat', type: t ? t.type : first?.type || materials()[0] || 'PLA', on: t ? t.n : -1 } }); readProfiles(); };
acts.phread = () => readProfiles();
acts.phtype = (type) => set({ sheet: { ...ui.sheet, type } });
acts.phon = (n) => { const t = +n >= 0 ? tool(+n) : null; set({ sheet: { ...ui.sheet, on: +n, type: t && !t.empty ? t.type : ui.sheet.type } }); };
// The tool first: if the printer refuses that, nothing heats
// The printer's configuration can allow less than a material's preset wants: why it is not heated, or ''
const tooHot = (p, on) => [...new Set([notHot('bed', p.bed, 'preset'), on >= 0 ? notHot('nozzle', p.nozzle, 'preset') : ''])].filter(Boolean).join(' ');
// (six letters or more in one piece: the buttons of a phone have smaller words for it, see style.css.  PETG-CF has two lines there)
const long = (name) => (/[^ -]{6}/.test(name) ? 'long' : '');
const preset = (type) => (s.profilesNote === 'reading' ? null : profileOf(type));
acts.phgo = () => {
  const { type, on } = ui.sheet, p = preset(type); if (occupied()) return toast('Print in progress'); if (!p) return set({}); if (tooHot(p, on)) { set({}); return toast(s.limits && !noHeat() ? 'Above the maximum temperature. Nothing was sent.' : tooHot(p, on)); }
  const fetch = on >= 0 && held() !== on; if (fetch && (heldUp() || stillMoves())) return;
  set({ sheet: null });
  gcode(atRest(asTheyAre(on >= 0 ? [on] : []) + [...(fetch ? [`SCREEN_PICK TOOL=${on}`] : []), `M140 S${p.bed}`, ...(on >= 0 ? [`SET_INDX_TOOL_TEMPERATURE TOOL=${on} TARGET=${p.nozzle}`] : [])].join('\n')), fetch ? onlyAlone() : undefined);
};
// The filament that is assigned to a tool, when there is none in it
acts.forget = (n) => {
  const t = tool(+n), seen = sensed(+n), more = sameTool(+n); if (t.empty || occupied()) return;
  set({ sheet: { k: 'confirm', title: `Mark tool ${n} as empty?`, good: seen !== true, yes: 'Mark as empty',
    text: `${seen ? 'The sensor still sees filament in this tool. To take loaded filament out, go back and use Unload. ' : ''}This only clears the assignment (${t.type}${spoolNow(+n)?.name && t.name !== 'No color set' ? `, ${t.name}` : ''}). Nothing moves or heats.`,
    // (a load that began elsewhere meanwhile needs the material that it has noted)
    // (nor another spool of the same name, nor filament that the sensor sees since)
    run: () => {
      const is = (x) => JSON.stringify([x.type, x.name, x.color, x.vendor, x.sid, x.db]), same = () => { const lf = macro('LOAD_FILAMENT'); return !lf.waiting && !lf.check && is(tool(+n)) === is(t) && sensed(+n) === seen; };
      return same() ? forget(+n, () => same() || 'This tool changed meanwhile.', more) : toast('This tool changed meanwhile. Nothing was sent.');
    } } });
};
// Filament that is fed when a load is aborted stays in the tool, and a tool that was empty is empty again by the printer's
// record (hyiger/coreone-indx-klipper#429; it says to unload it).  It has to know the material first, for the heat
const stuckIn = (n) => tool(n).empty && sensed(n) === true && can('SET_FILAMENT') && !occupied();
acts.takeout = (n) => set({ sheet: { k: 'takeout', tool: +n, type: null } });
acts.takeoutof = (type) => { if (ui.sheet?.k === 'takeout') set({ sheet: { ...ui.sheet, type } }); };
acts.takeoutgo = () => {
  const o = ui.sheet, lf = macro('LOAD_FILAMENT'); if (o?.k !== 'takeout' || !o.type || changed(o) || atWork()) return set({});
  const n = o.tool, t = tool(n); if (!stuckIn(n) || lf.waiting || lf.check) { set({ sheet: null }); return toast('This tool changed meanwhile. Nothing was sent.'); }
  set({ sheet: null }); overwrites(n, o.type, `just as its unload with ${o.type} began, and it’s heated for ${o.type} now`, () => startFlow({ kind: 'unload', tool: n, tools: [n], to: null, from: [{ ...t, type: o.type, empty: false }] }, atRest(`${stillHas(n)}SET_FILAMENT TOOL=${n} TYPE=${o.type}\nUNLOAD_FILAMENT TOOL=${n}`)));   // (a print would only refuse the second line)
};
// (a print that waits for the plate is another question: it stays waiting, and is not set again by this)
acts.platego = () => { const o = ui.sheet; if (o?.k !== 'plate' || changed(o) || atWork()) return set({}); set({ sheet: null }); if (!waiting()) acts.plateok(); o.go(); };
acts.yes = () => { const o = ui.sheet; if (replaced(o) || changed(o) || working(o)) return set({}); set({ sheet: null }); o.run(); };
acts.tfil = (a) => { const [k, n] = a.split(','); openPicker(k, [+n]); };
acts.tname = (n) => openPicker('name', [+n]);
acts.tpark = () => { set({ sheet: null }); acts.park(); };
acts.hset = acts['slide-heat'] = (v) => { if (+v <= most(ui.sheet?.what)) set({ sheet: { ...ui.sheet, value: +v } }); else set({}); };
const OFF_REST = 'Set a temperature again before you resume the print.';
// What becomes of a nozzle temperature that is set in a pause, once the print goes on: heatAfter in rules.js.  (The printer
// decides that and says it nowhere.  A nozzle that is turned off is the only one that it doesn't go on with: it says so then)
function resumeHeat(value) {
  const tc = s.p.indx_toolchanger || {}, st = s.p.print_stats || {}, pr = s.p.pause_resume || {}, r = macro('RESUME'), m = macro('M24'), last = r.last_extruder_temp;
  const file = st.state === 'paused', pause = !occupied() || tc.pause_without_print ? '' : pr.is_paused ? 'PAUSE' : file || tc.host_paused ? 'M25' : '';
  const noted = pause !== 'M25' ? last && (last.restore ? last.temp : 0) : !file ? tc.host_pause_temp || 0 : m.job === st.job_count && m.pause === pr.pause_count ? m.temp : 0;
  // (a filament change that stopped: RESUME is refused before its end.  Of its last moves alone either can go on)
  const m6 = changeOpen(), change = m6 && (m6.step !== 'resuming' || s.p.indx_nozzle_cleaner?.in_cleaner !== false), off = r.idle_state;
  const way = heatAfter({ pause, noted, off, change }), [goes, ...then] = m6 ? changeHeat({ temp: m6.temp, own: m6.own, noted, off }).map((v) => `${Math.round(v)} °C`) : [];
  const t = `${Math.round(noted)} °C`, min = s.idle ? `, as it does after ${Math.round(s.idle / 60)} min without use` : '';
  return { way, text: {
    back: `Resume heats the nozzle back to ${t}, the temperature from before the pause. To print at another temperature, set it after you resume.`,
    least: `Resume heats the nozzle to at least ${t}, the temperature from before the printer turned it off.`,
    unknown: 'Resume can go back to the temperature from before the pause. Check it after you resume.',
    change: `${goes && then.join() !== goes ? `The filament change goes on at ${goes}, and the print at ${then.join(' or ')}.` : `The filament change and the print go on at ${goes ? `${goes}, whatever you set here` : 'the temperature that the change began with'}.`} To print at another temperature, set it after you resume.`,
    ...(value > 0 ? { till: `Resume keeps this temperature. But if the printer turns the nozzle off during this pause${min}, Resume goes back to ${t}.`, keeps: 'Resume keeps this temperature.' } : { till: OFF_REST, keeps: OFF_REST }),
  }[way] || '' };
}
// One degree more or less, and a number that is typed: the bar goes in steps of 5
acts.hstep = (d) => { const o = ui.sheet; if (o?.k === 'heat') set({ sheet: { ...o, value: Math.min(most(o.what), Math.max(0, o.value + +d)) } }); };
acts.hkeys = () => {
  const o = ui.sheet; if (o?.k !== 'heat') return;
  const bed = o.what === 'bed', max = most(o.what), now = (bed ? s.p.heater_bed : s.p.extruder)?.temperature, known = (bed ? s.limits?.bed : s.limits?.nozzle) != null;
  set({ sheet: null });   // (the keys take the page: the sheet comes back with what was typed, or as it was)
  openKeys({ title: `Heat ${bed ? 'the bed' : `nozzle T${o.tool}`} to`, value: o.value || '', pad: true, max: 3, unit: '°', note: `Now ${deg(now)}. Max ${max} °C${known ? '' : ' (estimated)'}. 0 turns it off.`,
    says: (v) => (+v > max ? `Maximum is ${max} °C` : ''), back: () => set({ sheet: o }),
    done: (v) => { const n = Math.round(+v) || 0; if (n > max) toast(`The maximum setting for this heater is ${max} °C`); set({ sheet: { ...o, value: Math.min(max, Math.max(0, n)) } }); } });
};
// With the number of the tool, so that a tool change on its way to the
// printer does not turn it into a command for the next one
acts.hback = () => set({ sheet: ui.sheet?.back || null });
acts.hgo = () => {
  const o = ui.sheet, bed = o.what === 'bed'; if (moved(o) || changed(o)) return set({});
  if (o.value > 0 && (!s.limits || noHeat())) { set({}); return toast(notHot(o.what, o.value)); }
  if (o.value > most(o.what)) { set({ sheet: { ...o, value: most(o.what) } }); return toast(`The maximum setting for this heater is ${most(o.what)} °C`); }
  set({ sheet: o.back || null }); const script = bed ? `M140 S${o.value}` : `SET_INDX_TOOL_TEMPERATURE TOOL=${o.tool} TARGET=${o.value}`;
  if (!o.job) return o.value ? gcode(atRest(script)) : coolDown(script);
  // (o.job: for the print that runs.  It names its tool, so another one in the head is no reason not to)
  if (bed) return forPrint(script, () => true, { other: justAs('set the bed temperature', 'Check the bed temperature of this print.') });
  const says = { other: justAs(`set the nozzle temperature of T${o.tool}`, 'Check the nozzle temperature of this print.') }; if (!o.value) return forPrint(script, () => true, says);
  // (without its heat break fan the nozzle clogs when it is hot: as for Resume, somebody says first that it was seen to.  In a
  // pause the printer leaves that to whoever heats)
  const heat = async (fine) => {
    if (job() !== o.job) return toast('The print status changed. Nothing was sent.');
    if (!(await forPrint(script, () => fine() || fine.no, { ...says, turns: !fine.said() })) && live() && job() === o.job && !fine()) fine.ask();
  };
  return fanFirst(heat, HEAT_FAN);
};
// (from the sheet of a print that is over: not for the next one)
export const stale = () => { if (ui.sheet?.k !== 'adjust' || !changed(ui.sheet)) return false; set({}); return true; };
// (a pause by PAUSE has 100 % of its own, and what is set in it is lost with Resume.  One of the file alone, by M25, keeps it)
//   from: a tap or an arrow key is one step from what the bar showed (all of it since the first tap), and goes out as a whole
// value.  When something else has set it since, that would undo it without a word: so it has to be one of these.  A bar that
// is dragged, its end keys and 100% say themselves where it goes.  (Not for the cooling fan: the file sets that all the time)
const paced = (code, v, what, from) => (stale() ? false : forPrint(`${code} S${v}`, (st) => unread(st, 'pause_resume') || (s.p.pause_resume?.is_paused ? 'The print has paused meanwhile. You can change its speed and flow after you resume it.' : !from?.has || unread(st, 'gcode_move') || from.has(Math.round(s.p.gcode_move[code === 'M220' ? 'speed_factor' : 'extrude_factor'] * 100)) || `The ${what} has changed meanwhile. Check it, then adjust it again.`), { state: 'PRINTING,M25', other: justAs(`changed the ${what}`, `Check the ${what} of this print under Adjust.`) }));
acts['slide-speed'] = (v, from) => paced('M220', v, 'speed', from);
acts['slide-flow'] = (v, from) => paced('M221', v, 'flow', from);
acts.zstep = (d) => (stale() || s.p.pause_resume?.is_paused ? set({}) : stepHeight(d));
// (asked in a change, where no other page can be gone to: read what another screen has added since)
acts.spoolask = () => { if (!ui.flow) return; set({ sheet: { k: 'spoolin', scan: scanMade(), ...asksFor(ui.flow) }, guess: null }); readOwn(); };
// The material that goes in: that of the tool in a print, and that of the load else (the tool can still have the old one)
const goesIn = (f) => (f.kind === 'm600' ? '' : macro('LOAD_FILAMENT').material) || tool(f.tool).type;
const says = (f, to) => { if (f.kind === 'm600') { f.to = to; nameSpool(f.tool, to); } else f.said = { ...f.said, [f.tool]: to }; };
// (a spool that is held to the printer's reader while this is asked: the same as a tap on it.  Called while the page is drawn)
export function scanIn(covered) {
  const o = ui.sheet, f = ui.flow; if (o?.k !== 'spoolin' || !scanFresh(o, !covered && stillAsks(o))) return;
  const { note, spool } = scanned([f.tool]), type = goesIn(f); if (note) return void (o.note = note);
  if (!sameAs(spool.type, type)) return void (o.note = `That spool is ${spool.type ? `${spool.type}` : 'of an unknown material'}. ${f.kind === 'm600' ? `Keep the same material (${type}) during a print.` : `The printer is loading ${type}.`}`);
  says(f, spool); ui.sheet = null;
}
acts.spoolin = (a) => {
  const f = ui.flow; if (!f || !stillAsks(ui.sheet)) return set({ sheet: null });
  const at = rollIn(choice(a)?.db?.spool, [f.tool]); if (at >= 0) { set({}); return toast(`This spool is in T${at}`); }
  const t = tool(f.tool), old = f.from?.find((x) => x.n === f.tool) || wasIn(f.tool) || t, type = goesIn(f), plain = { type, name: 'No color set', vendor: '', color: '#8fa6ad' };
  // (the same kind is another spool all the same: what was left on the old one does not go with it)
  // (one of your own filaments stays that one, so that a change to it reaches this tool too)
  // (of Filament DB: the filament stays, the roll is not said, since it is not the one that came out)
  says(f, a === 'same' ? { type, name: old.name, vendor: old.vendor, color: old.color, ...(old.db?.filament ? { db: { filament: old.db.filament } } : old.sid ? { id: old.sid } : {}), same: true } : a === 'none' ? { ...plain, plain: true } : (({ key, own, ...x } = {}) => (x.name ? x : plain))(choice(a) || undefined));
  set({ sheet: null });
};
acts.m600go = (n) => { if (moved(ui.sheet) || changed(ui.sheet)) return set({}); const t = tool(+n); set({ sheet: null }); startFlow({ kind: 'm600', tool: +n, tools: [+n], from: [t], to: null }, `${fanLine(fanStopped(), recordOf(+n))}M600 TOOL=${n}${thisJob()}`, { ask: !thisJob() }); };   // (ask: a printer that takes no number would change it in the print that is on then)
acts.nzone = (n) => set({ sheet: { k: 'nzone', n: +n } });
acts.nzpick = (a) => { const [d, h] = a.split(','); set({ sheet: { ...ui.sheet, d: +d, h: h === '1' } }); };
acts.nzhard = (v) => set({ sheet: { ...ui.sheet, hard: v === '1' } });
acts.nzset = async () => {
  const o = ui.sheet, n = o.n, z = tool(n).noz; if (changed(o)) return set({});
  const say = [...(o.d != null && o.d !== z.diameter ? [`DIAMETER=${o.d}`] : []), ...(o.h != null && o.h !== !!z.high_flow ? [`HIGH_FLOW=${o.h ? 1 : 0}`] : []), ...(o.hard != null && o.hard !== !!z.hardened ? [`HARDENED=${o.hard ? 1 : 0}`] : [])];
  if (!say.length) return set({});
  const gone = since(), { runs, why } = await jobNow(); if (ui.sheet !== o) return;
  if (gone()) return addError(`${gone()}Set the nozzle again if you still want to.`, 'Nozzle settings weren’t updated');
  if (runs === null) return addError(`Couldn’t check whether a print is active (${why}). Try again.`, 'Nozzle settings weren’t updated');
  if (runs || changed(o)) { o.other ||= 'A new print has started'; return set({}); }
  set({ sheet: { k: 'tool', tool: +n } });
  // (ask: the printer has been asked just now, above)
  forPrint(`SET_NOZZLE TOOL=${n} ${say.join(' ')}`, () => true, { ask: false, other: justAs(`changed the nozzle of T${n}`, `Check whether this print uses T${n}, and its nozzle.`) });
};
