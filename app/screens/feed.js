// Filament by hand, forth or back, with the tool that is in the head: the page Extruder of Control, and the
// dialog of a tool (Home, the tool, Manual feed).  What is too cold, how far at a time and what it means for the
// tool are the rules of the printer's SCREEN_FEED.  Nothing here moves the head
import { s, gcode, can, notHot, readProfiles } from '../store.js';
import { ui, set, acts, icon, btn, esc, deg, held, tool, tools, occupied, fault, faultText, recover, toast, radio, radios, seen, materials, profileOf, atRest, coolDown } from '../ui.js';
import { wasIn } from './flow.js';
import { outdated } from './sheets.js';

// How far at most, in mm.  The printer says so, each way.  One that doesn't takes 10 mm both ways
export const far = () => { const { max_push: push, max_pull: pull } = s.p['gcode_macro SCREEN_FEED'] || {}; return push > 0 && pull > 0 ? { push: +push, pull: +pull } : { push: 10, pull: 10 }; };
const lengths = () => { const max = Math.max(...Object.values(far())); return [...[2, 5, 10, 30].filter((x) => x < max), max]; };
const length = () => { const all = lengths(); return all.includes(ui.mm) ? ui.mm : all.filter((x) => x <= 5).at(-1) ?? all[0]; };
// Longer than this it is held: that can unload the filament
const SHORT = 10;

// What was in each tool before it was empty: filament that is stuck in there is most likely of that
const before = {};
function facts(n) {
  const t = tool(n), e = s.p.extruder || {}, fil = s.p.filaments || {}, own = fil.active_tool === n && fil.has_parameters && fil.nozzle > 0;
  if (!t.empty) before[n] = t.type;
  if (ui.fedOf?.n !== n) Object.assign(ui, { fed: 0, fedOf: { n, type: t.type } });   // (what was fed is of that tool)
  // The temperature that the printer has for this filament now.  Without one: of the material that somebody says
  const as = own ? null : ui.feedas?.n === n ? ui.feedas.type : t.empty ? before[n] ?? wasIn(n)?.type ?? null : null, want = Math.round(own ? fil.nozzle : profileOf(as)?.nozzle || 0) || null;
  // (without one the printer takes 170 and up.  Here it waits for the heat that was asked for, less the same 30)
  const need = Math.max(170, own ? fil.nozzle - 30 : e.target > 0 ? e.target - 30 : 0), cold = !e.can_extrude || e.temperature < need, ok = can('SCREEN_FEED'), busy = occupied() || s.running > 0;
  return { n, t, e, own, as, want, need, cold, ok, busy, much: want ? notHot('nozzle', want, 'preset') : '', heats: e.target > 0 && (!cold || e.target >= need) };
}
const dial = ({ e }) => `<div class="ft ${e.target > 0 ? 'hot' : ''}"><b>${deg(e.temperature)}</b><span>${e.target > 0 ? `target ${deg(e.target)}` : 'heater off'}</span></div>`;
function lever({ n, t, cold, ok, busy }) {
  const mm = length(), { push, pull } = far(), off = !ok || cold || busy, way = (label, d, max, ico) => btn(label, 'feedgo', { arg: `${d},${n}`, ico, off: off || mm > max, hold: mm > SHORT && mm <= max, tag: seen(n, t.type, mm), sub: mm > max ? `Up to ${max} mm` : mm > SHORT ? 'Hold' : '' });
  return `<div class="fs"><div class="seg" ${radios('Length')}>${lengths().map((x) => `<button class="${x === mm ? 'on' : ''}" ${radio(x === mm)} data-act="feedmm" data-arg="${x}">${x} mm</button>`).join('')}</div><div class="pair">${way('Retract', -1, pull, 'up')}${way('Extrude', 1, push, 'down')}</div></div>`;
}
// A tool that is empty by the printer's record, or whose filament has no temperature there: what is in it
const known = (as) => [...new Set(['PLA', 'PETG', 'ASA', 'TPU', ...(as ? [as] : [])])].filter((m) => materials().includes(m) && profileOf(m)?.nozzle);
const kinds = ({ own, as, e, busy }) => {
  if (own || e.target > 0) return '';
  const list = known(as); return list.length ? `<div class="types kinds" ${radios('Material in this tool')}>${list.map((m) => `<button class="chip ${m === as ? 'on' : ''}" ${radio(m === as)} data-act="feedas" data-arg="${esc(m)}" ${busy ? 'disabled' : ''}>${esc(m)} <small>${Math.round(profileOf(m).nozzle)}°</small></button>`).join('')}</div>` : '';
};
// Why it can't be done now, or what there is to know about it
function word({ n, t, e, own, as, want, cold, ok, much, heats }) {
  const what = esc(t.type || as || 'this filament'), w = (x) => `<p class="w">${x}</p>`;
  if (!ok) return w('Manual feed is unavailable. The printer configuration doesn’t include SCREEN_FEED.');
  if (occupied()) return w('Manual feed is unavailable during a print, also while it’s paused.');
  if (cold) return w(`The nozzle is too cold to feed filament. ${heats ? `It’s heating to ${deg(e.target)}.` : much ? much : own ? `Heat the nozzle to the ${what} preset of ${want} °C.` : `${t.empty ? `T${n} is recorded as empty.` : `No preset for ${esc(t.type)}.`} ${want ? `Heat it for ${esc(as)}, or select another material.` : known(as).length ? 'Select the material that’s in it, or set the temperature.' : 'Set the temperature for what’s in it.'}`}`);
  const fed = ui.fed ? `${Math.abs(ui.fed)} mm ${ui.fed > 0 ? 'extruded' : 'retracted'} so far.` : '';
  if (t.empty && ui.fedOf?.type && ui.fed < 0) return `<p>${fed} That’s as far as an unload, so the printer now has T${n} recorded as empty. You can go on retracting, or pull the filament out by hand.</p>`;
  if (length() > SHORT && !t.empty) return `<p>${fed} Retracting this far can unload the filament. The printer then records the tool as empty.</p>`;
  return `<p>${fed || 'Watch the nozzle while feeding filament.'} The printhead stays in place.</p>`;
}
const heater = (f, main) => (f.heats ? btn('Turn off heater', 'feedheat', { arg: `0,${f.n}`, off: f.busy })
  : f.want && !(f.much && s.limits) ? btn(`Heat to ${f.want} °C`, 'feedheat', { arg: `${f.want},${f.n}`, hold: true, tag: seen(f.n, f.t.type, f.as, f.want), cls: main, off: !!f.much || f.busy, sub: 'Hold' })
    : btn('Set temperature', 'heat', { arg: 'nozzle', cls: main, off: f.busy }));

// The dialog
export function feedSheet(box, n) {
  const f = facts(n);
  return box(`Manual feed<em>T${n}, ${f.t.empty ? 'empty' : esc(f.t.type)}</em>`, `<div class="feed">${dial(f)}${lever(f)}</div>${kinds(f)}${word(f)}`, heater(f, f.cold ? 'primary' : '') + btn('Done', 'sheet', { cls: f.cold ? '' : 'primary' }));
}
// The page
export function feedPage() {
  const n = held(), off = occupied() || s.running > 0;
  if (n < 0 && fault()) return `<div class="nofeed"><h2>${esc(faultText())}</h2><p>Recover the nozzle before you feed filament by hand.</p>${recover()}</div>`;
  if (n < 0) return `<div class="nofeed"><h2>No tool in the printhead</h2><p>${occupied() ? 'Manual feed is unavailable during a print, also while it’s paused.' : 'The extruder feeds the tool in the printhead. Hold a tool to pick it up. The printer will move.'}</p><div class="group picks">${tools().map((t) => btn(`T${t.n}`, 'pickup', { arg: t.n, hold: true, tag: seen(n, fault()), off, sub: t.empty ? 'Empty' : t.type })).join('')}</div></div>`;
  const f = facts(n), { t } = f;
  return `<div class="feedp"><section><h2><i class="${t.empty ? 'none' : ''}" ${t.empty ? '' : `style="background:${esc(t.color)}"`}></i><span>T${n}<small>${t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}`}</small></span></h2>${dial(f)}${kinds(f)}<div class="acts">${heater(f, f.cold ? 'primary' : '')}${!f.heats && (!f.want || (f.much && s.limits)) ? '' : btn('Set temperature', 'heat', { arg: 'nozzle', off: f.busy })}</div></section><section>${lever(f)}${word(f)}</section></div>`;
}

acts.feed = (n) => { set({ fed: 0, fedOf: null, sheet: { k: 'feed', tool: +n } }); readProfiles(); };
acts.feedmm = (mm) => set({ mm: +mm });
acts.feedas = (type) => set({ feedas: { n: ui.sheet?.k === 'feed' ? ui.sheet.tool : held(), type } });
// Which tool a press is for: the one that was shown, and only while it is in the head.  (null: for none any more)
const meant = (n) => { const o = ui.sheet?.k === 'feed' ? ui.sheet : null; if (o ? outdated(o) : occupied()) return null; const t = o ? o.tool : +n; return t >= 0 && t === held() && (n === undefined || +n === t) ? t : null; };
acts.feedheat = (a) => {
  const [v, of] = String(a).split(','), n = meant(of), no = notHot('nozzle', +v); if (n === null) return set({});
  if (no) { set({}); return toast(no); }
  const script = `SET_INDX_TOOL_TEMPERATURE TOOL=${n} TARGET=${v}`; if (+v) gcode(atRest(script)); else coolDown(script);
};
acts.feedgo = async (a) => {
  const [d, of] = String(a).split(',').map(Number), n = meant(of), mm = length(), { push, pull } = far(); if (n === null || mm > (d > 0 ? push : pull)) return set({});
  if (await gcode(`SCREEN_FEED TOOL=${n} LENGTH=${d * mm}`) && ui.fedOf?.n === n) { ui.fed += d * mm; set({}); }
};
