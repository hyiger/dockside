// Filament by hand, forth or back, with the tool that is in the head: the page Extruder of Control, and the
// dialog of a tool (Home, the tool, Manual feed).  What is too cold, how far at a time and what it means for the
// tool are the rules of the printer's SCREEN_FEED.  Nothing here moves the head
import { s, gcode, looksFor, unread, can, live, notHot, noHeat, readProfiles, onChange, steady } from '../store.js';
import { ui, set, acts, icon, btn, heatBtn, esc, deg, held, tool, tools, occupied, heldBack, stepSays, waitsNow, stillMoves, stepped, WAIT, fault, faultText, recover, failedChange, toast, radio, radios, seen, materials, profileOf, atRest, atWork, coolDown } from '../ui.js';
import { outdated } from './sheets.js';
import { startsSoon } from './plate.js';

// How far at most, in mm.  The printer says so, each way.  One that doesn't takes 10 mm both ways
export const far = () => { const { max_push: push, max_pull: pull } = s.p['gcode_macro SCREEN_FEED'] || {}; return push > 0 && pull > 0 ? { push: +push, pull: +pull } : { push: 10, pull: 10 }; };
const lengths = () => { const max = Math.max(...Object.values(far())); return [...[2, 5, 10, 30].filter((x) => x < max), max]; };
const length = (n) => { const all = lengths(), { mm } = hand(n); return all.includes(mm) ? mm : all.filter((x) => x <= 5).at(-1) ?? all[0]; };
// Filament that is 55 mm back is unloaded for a printer that pulls that far.  A length over 10 mm is held, and so is
// a short one that brings it near that.  How far it is back is the printer's to say: it goes on counting when this
// page doesn't, and counts what it pulled back by itself.  Not known: held, too
const SHORT = 10, NEAR = 50;
const back = (n) => s.p.indx_auto_retract?.back_at_least?.[n] ?? NaN;
const deep = (n, mm) => mm > SHORT || (far().pull > SHORT && !tool(n).empty && !(back(n) + mm <= NEAR));

// What was done by hand, with one tool and one filament: the length that is chosen, how much was fed in all, and the
// material that somebody said is in a tool without one.  Over with another tool or filament, and with the page
const hand = (n) => (ui.hand?.n === n ? ui.hand : ui.hand = { n, mm: 5, fed: 0, as: null, out: false, pulls: false, at: 0 });
// What was in each tool last: a piece that is stuck in there is most likely of that
const last = {};
onChange(() => {
  if (!s.synced) return;
  const now = s.p.filaments?.loaded || [], h = ui.hand;
  if (h && held() !== h.n && !h.pulls) ui.hand = null;
  now.forEach((type, n) => {
    const t = !type || type === '---' ? null : type, o = last[n] ??= { type: t, now: t }; if (t === o.now) return;
    o.now = t; if (t) o.type = t; if (ui.hand?.n !== n) return;
    // (the printer has it as empty by what was pulled back here: that goes on)
    if (!t && (h.pulls || steady() - h.at < 3000)) Object.assign(h, { out: true, as: null }); else ui.hand = null;
  });
  // (a new connection forgets the temperatures)
  if (shown() && live() && !s.profiles && !s.profilesNote && can('LIST_FILAMENTS')) readProfiles();
});
const shown = () => (ui.sheet ? ui.sheet.k === 'feed' : ui.view === 'control' && ui.control === 'feed');
function facts(n) {
  const t = tool(n), e = s.p.extruder || {}, fil = s.p.filaments || {}, own = fil.active_tool === n && fil.has_parameters && fil.nozzle > 0;
  // The temperature that the printer has for this filament now.  Without one: of the material that somebody says
  const as = own ? null : hand(n).as ?? (t.empty ? last[n]?.type ?? null : null), want = Math.round(own ? fil.nozzle : profileOf(as)?.nozzle || 0) || null;
  // (without one the printer takes 170 and up.  Here it waits for the heat that was asked for, less the same 30)
  const need = Math.max(170, (own ? fil.nozzle : e.target > 0 ? e.target : want || 0) - 30), cold = !e.can_extrude || e.temperature < need, ok = can('SCREEN_FEED'), busy = occupied() || s.running > 0 || !!s.p.indx_toolchanger?.busy;
  return { n, t, e, own, as, want, need, cold, ok, busy, waits: heldBack(), much: want ? notHot('nozzle', want, 'preset') : noHeat()?.text || '', heats: e.target > 0 && (!cold || e.target >= need) };
}
const dial = ({ e }) => `<div class="ft ${e.target > 0 ? 'hot' : ''}"><b>${deg(e.temperature)}</b><span>${e.target > 0 ? `target ${deg(e.target)}` : 'heater off'}</span></div>`;
function lever({ n, t, cold, ok, busy }) {
  const mm = length(n), { push, pull } = far(), off = !ok || cold || busy || waitsNow(true), way = (label, d, max, ico) => { const hold = mm <= max && (d < 0 ? deep(n, mm) : mm > SHORT); return btn(label, 'feedgo', { arg: `${d},${n}`, ico, off: off || mm > max, hold, tag: seen(n, t.type, mm), sub: mm > max ? `Up to ${max} mm` : hold ? 'Hold' : '' }); };
  return `<div class="fs"><div class="seg" ${radios('Length')}>${lengths().map((x) => `<button class="${x === mm ? 'on' : ''}" ${radio(x === mm)} data-act="feedmm" data-arg="${x}">${x} mm</button>`).join('')}</div><div class="pair">${way('Retract', -1, pull, 'up')}${way('Extrude', 1, push, 'down')}</div></div>`;
}
// A tool that is empty by the printer's record, or whose filament has no temperature there: what is in it
const known = (as) => [...new Set(['PLA', 'PETG', 'ASA', 'TPU', ...(as ? [as] : [])])].filter((m) => materials().includes(m) && profileOf(m)?.nozzle);
const kinds = ({ own, as, heats, busy }) => {
  if (own || heats) return '';
  const list = known(as); return list.length ? `<div class="types kinds ${list.length > 4 ? 'five' : ''}" ${radios('Material in this tool')}>${list.map((m) => `<button class="chip ${m === as ? 'on' : ''}" ${radio(m === as)} data-act="feedas" data-arg="${esc(m)}" ${busy ? 'disabled' : ''}>${esc(m)} <small>${Math.round(profileOf(m).nozzle)}°</small></button>`).join('')}</div>` : '';
};
// Why it can't be done now, or what there is to know about it
function word({ n, t, e, own, as, want, cold, ok, much, heats, waits }) {
  const what = esc(t.type || as || 'this filament'), w = (x) => `<p class="w">${x}</p>`;
  if (!ok) return w('Manual feed is unavailable. The printer configuration doesn’t include SCREEN_FEED.');
  if (occupied()) return w('Manual feed is unavailable during a print, also while it’s paused.');
  if (waits) return w(WAIT);
  if (cold) return w(`The nozzle is too cold to feed filament. ${heats ? `It’s heating to ${deg(e.target)}.` : much ? much : own ? `Heat the nozzle to the ${what} preset of ${want} °C.` : `${t.empty ? `T${n} is recorded as empty.` : `No preset for ${esc(t.type)}.`} ${want ? `Heat it for ${esc(as)}, or select another material.` : known(as).length ? 'Select the material that’s in it, or set the temperature.' : 'Set the temperature for what’s in it.'}`}`);
  const h = hand(n), fed = h.fed ? `${Math.abs(h.fed)} mm ${h.fed > 0 ? 'extruded' : 'retracted'} so far.` : '', doing = stepSays() && `${stepSays()}.`;
  if (t.empty && h.out) return `<p>${fed} The filament is as far back as after an unload, so the printer has T${n} recorded as empty. You can go on retracting.${startsSoon() ? '' : `<span${atWork() ? ' style="visibility:hidden"' : ''}> Or pull it out by hand.</span>`}</p>`;   // (not while the head moves.  It keeps its place, or the buttons below would move with each pull)
  // (what it does is said in the place of the rest, which keeps its height: the buttons stay where they are)
  const both = (first, rest) => (doing ? `<p class="inplace"><span>${first} ${rest}</span><span>${first} ${doing}</span></p>` : `<p>${first} ${rest}</p>`);
  if (deep(n, length(n)) && !t.empty) return both(fed, 'Retracting this far can unload the filament. The printer then records the tool as empty.');
  return both(fed || 'Watch the nozzle while feeding filament.', 'The printhead stays in place.');
}
const heater = (f, main) => (f.heats ? btn('Turn off heater', 'feedheat', { arg: `0,${f.n}`, off: f.busy })
  : f.want && (noHeat() || !(f.much && s.limits)) ? heatBtn(`Heat to ${f.want} °C`, 'feedheat', { arg: `${f.want},${f.n}`, hold: true, tag: seen(f.n, f.t.type, f.as, f.want), cls: main, off: !!f.much || f.busy, sub: 'Hold' })
    : btn('Set temperature', 'heat', { arg: 'nozzle', cls: main, off: f.busy }));

// The dialog
export function feedSheet(box, n) {
  const f = facts(n);
  return box(`Manual feed<em>T${n}, ${f.t.empty ? 'empty' : esc(f.t.type)}</em>`, `<div class="feed">${dial(f)}${lever(f)}</div>${kinds(f)}${word(f)}`, heater(f, f.cold ? 'primary' : '') + btn('Done', 'sheet', { cls: f.cold ? '' : 'primary' }));
}
// The page
export function feedPage() {
  const n = held(), off = occupied() || waitsNow();
  if (n < 0 && fault()) return `<div class="nofeed"><h2>${esc(faultText())}</h2><p>${failedChange() ? 'Manual feed is unavailable during a print, also while it’s paused.' : 'Recover the nozzle before you feed filament by hand.'}</p>${recover()}</div>`;
  if (n < 0) return `<div class="nofeed"><h2>No tool in the printhead</h2><p>${occupied() ? 'Manual feed is unavailable during a print, also while it’s paused.' : heldBack() ? `<span class="w">${WAIT}</span>` : 'The extruder feeds the tool in the printhead. Hold a tool to pick it up. The printer will move.'}</p><div class="group picks">${tools().map((t) => btn(`T${t.n}`, 'pickup', { arg: t.n, hold: true, tag: seen(n, fault()), off, sub: t.empty ? 'Empty' : t.type })).join('')}</div></div>`;
  const f = facts(n), { t } = f;
  return `<div class="feedp"><section><h2><i class="${t.empty ? 'none' : ''}" ${t.empty ? '' : `style="background:${esc(t.color)}"`}></i><span>T${n}<small>${t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}`}</small></span></h2>${dial(f)}${kinds(f)}<div class="acts">${heater(f, f.cold ? 'primary' : '')}${!f.heats && (!f.want || (f.much && s.limits)) ? '' : btn('Set temperature', 'heat', { arg: 'nozzle', off: f.busy })}</div></section><section>${lever(f)}${word(f)}</section></div>`;
}

acts.feed = (n) => { set({ hand: null, sheet: { k: 'feed', tool: +n } }); readProfiles(); };
const now = () => (ui.sheet?.k === 'feed' ? ui.sheet.tool : held());
acts.feedmm = (mm) => { hand(now()).mm = +mm; set({}); };
acts.feedas = (type) => { hand(now()).as = type; set({}); };
// Which tool a press is for: the one that was shown, and only while it is in the head.  (null: for none any more)
const meant = (n) => { const o = ui.sheet?.k === 'feed' ? ui.sheet : null; if (o ? outdated(o) : occupied()) return null; const t = o ? o.tool : +n; return t >= 0 && t === held() && (n === undefined || +n === t) ? t : null; };
acts.feedheat = (a) => {
  const [v, of] = String(a).split(','), n = meant(of), no = notHot('nozzle', +v); if (n === null) return set({});
  if (no) { set({}); return toast(no); }
  const script = `SET_INDX_TOOL_TEMPERATURE TOOL=${n} TARGET=${v}`; if (+v) gcode(atRest(script)); else coolDown(script);
};
acts.feedgo = async (a) => {
  const [d, of] = String(a).split(',').map(Number), n = meant(of), mm = length(n ?? held()), { push, pull } = far(); if (n === null || mm > (d > 0 ? push : pull)) return set({}); if (stillMoves(true)) return;
  // (tapped: a short pull that unloads nothing, as far back as this filament was then.  Another screen can have pulled since,
  // and then the same length unloads the tool, which takes a hold.  So the printer is asked right before, and a newer one looks
  // once more itself, MAX_BACK.  It gets that for a tool that is recorded as empty, too: somebody can have said since what is in
  // there, and as long as nobody has, the printer has nothing to look at)
  const h = hand(n), { type, empty } = tool(n), tapped = d < 0 && !deep(n, mm); h.pulls = d < 0;
  const still = (st) => (tapped && !empty && unread(st, 'indx_auto_retract')) || (waitsNow(true, true) ? WAIT : held() === n && tool(n).type === type && (!tapped || !deep(n, mm) || `${Number.isFinite(back(n)) ? 'The filament is further back than it was, so retracting this far can unload it.' : 'The printer no longer knows how far back the filament is, so retracting it can unload it.'} Hold Retract if you still want that.`));
  try { if (await stepped(gcode(`SCREEN_FEED TOOL=${n} LENGTH=${d * mm}${tapped && looksFor('feed_max_back') ? ` MAX_BACK=${NEAR}` : ''}`, still, { ask: true }))) h.fed += d * mm; } finally { h.pulls = false; h.at = steady(); set({}); }
};
