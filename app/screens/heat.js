// How warm the nozzle, the bed and the chamber were over the last minutes: whether something that heats
// still gets warmer.  Only what the printer reports anyway is written down, here and for as long as this
// page is open: nothing is asked for it, and nothing can be changed from it.
//
// One sample every three seconds, two hundred at most.  While the printer is not there nothing is known,
// and the lines have a gap: what came before is not joined to what comes after.
import { s, live, onChange, steady, chamber } from '../store.js';
import { deg, esc, held, icon, fault, faultText } from '../ui.js';
import { sameHeat } from '../rules.js';

const EVERY = 3000, SPAN = 600000;
export const trail = [];   // { t, n (tool), nozzle, bed, chamber } with [now, target], or { t, gap }
const pair = (o) => (o?.temperature == null ? null : [o.temperature, o.target ?? null]);
const CHAMBER = 'temperature_sensor chamber', air = () => ({ temperature: chamber() });   // (without a reading the line has a gap)
const has = (o) => !!s.p[o] && (!s.have || s.have.has(o));
function sample() {
  const t = steady(), last = trail.at(-1);
  while (trail.length && trail[0].t < t - SPAN) trail.shift();
  if (!live()) { if (last && !last.gap) trail.push({ t, gap: true }); return; }
  // (a page in the background is called less often: what it did not see is a gap too)
  if (last && !last.gap && t - last.t > 4 * EVERY) trail.push({ t: last.t + EVERY, gap: true });
  const n = held(); trail.push({ t, n, nozzle: n >= 0 ? pair(s.p.extruder) : null, bed: pair(s.p.heater_bed), chamber: pair(air()) });
}
setInterval(sample, EVERY);
// (the end of a connection right away: the next sample may see the new one already)
onChange((why) => { if ((why === 'link' || why === 'klippy') && !live() && trail.length && !trail.at(-1).gap) trail.push({ t: steady(), gap: true }); });

// The samples of one of them that belong together: up to a gap, or for the nozzle to another tool
function runs(k) {
  const all = []; let of = null, n;
  for (const x of trail) {
    if (x.gap || !x[k] || (k === 'nozzle' && of && x.n !== n)) of = null;
    if (x.gap || !x[k]) continue;
    if (!of) all.push(of = []); of.push(x); n = x.n;
  }
  return all;
}
// What it does now, in words: over the last half minute
const AGO = 30000, LIVE = { nozzle: () => s.p.extruder, bed: () => s.p.heater_bed, chamber: air };
function trend(k, dead) {
  // (only what was read with the tool and the target of now: a tool that was changed, or another target, is
  // known at once, and the first sample of it comes up to three seconds later)
  const last = trail.at(-1), all = last && !last.gap && last[k] ? runs(k).at(-1) : null; if (dead) return ['Not updating', 'w']; if (k === 'chamber' && chamber() === null) return ['No current reading', ''];
  const now = { n: k === 'nozzle' ? held() : 0, target: LIVE[k]?.()?.target ?? null }, fits = (x) => sameHeat({ n: k === 'nozzle' ? x.n : 0, target: x[k][1] }, now);
  let i = all?.length || 0; while (i && fits(all[i - 1])) i--; const run = all?.slice(i);
  if (!run?.length || run.at(-1).t - run[0].t < 9000) return ['Collecting readings', ''];
  const end = run.at(-1), from = run.find((x) => end.t - x.t <= AGO), secs = Math.round((end.t - from.t) / 1000), d = end[k][0] - from[k][0], to = end[k][1], off = to > 0 ? to - end[k][0] : 0, by = `${Math.abs(Math.round(d))}° in ${secs} s`;
  const goes = d > 1 ? `Rising: ${by}` : d < -1 ? `Falling: ${by}` : 'Steady';
  if (to > 0 && off > 5 && d <= 1) return [`${goes}, ${Math.round(off)}° below target`, 'w'];
  return [goes + (to > 0 && Math.abs(off) <= 5 && Math.abs(d) <= 1 ? ' at target' : ''), ''];
}
// How warm it was, for somebody who does not see the picture.  The nozzles of several tools are told apart
const range = (l, k) => { const v = l.map((x) => x[k][0]); return `between ${Math.round(Math.min(...v))} and ${Math.round(Math.max(...v))} degrees`; };
function ranges(k, all) {
  const l = all.flat(), ns = k === 'nozzle' ? [...new Set(l.map((x) => x.n))] : []; if (!ns.length || (ns.length === 1 && ns[0] === held())) return range(l, k);
  return ns.map((n) => `T${n} ${range(l.filter((x) => x.n === n), k)}`).join(', ');
}
const STEPS = [5, 10, 20, 50, 100];
function chart(k, label, says) {
  const all = runs(k), v = all.flatMap((r) => r.flatMap((x) => [x[k][0], x[k][1] > 0 ? x[k][1] : x[k][0]])), t1 = Math.floor(steady() / EVERY) * EVERY, t0 = t1 - SPAN;   // (the picture moves on with each sample, not with every redraw)
  if (!v.length) return '<div class="hchart"></div>';
  // (never less than ten degrees from top to bottom: the noise of a sensor is not to look like heating)
  const mid = (Math.min(...v) + Math.max(...v)) / 2, a = Math.min(...v, mid - 5), b = Math.max(...v, mid + 5), step = STEPS.find((x) => Math.ceil(b / x) - Math.floor(a / x) <= 3) || 100, lo = Math.floor(a / step) * step, hi = Math.ceil(b / step) * step;
  const X = (t) => (Math.min(1, Math.max(0, (t - t0) / SPAN)) * 1000).toFixed(1), Y = (d) => (100 - (d - lo) / (hi - lo) * 100).toFixed(1), ticks = []; for (let d = lo; d <= hi; d += step) ticks.push(d);
  const line = (r, i) => (r.length > 1 ? `M${r.map((x) => `${X(x.t)} ${Y(x[k][i])}`).join('L')}` : `M${X(r[0].t)} ${Y(r[0][k][i])}h2`);
  // (the target is a line of its own wherever there is one: it jumps, and does not slide)
  const goal = all.map((r) => r.map((x, i) => (x[k][1] > 0 ? `${i && r[i - 1][k][1] > 0 ? 'H' + X(x.t) + 'V' : 'M' + X(x.t) + ' '}${Y(x[k][1])}` : i && r[i - 1][k][1] > 0 ? 'H' + X(x.t) : '')).join('')).join('');
  let was; const marks = k !== 'nozzle' ? [] : trail.filter((x) => { if (x.gap) return false; const c = was !== undefined && x.n !== was && x.n >= 0; was = x.n; return c; });
  return `<div class="hchart" role="img" aria-label="${esc(`${label}, last 10 minutes: ${ranges(k, all)}. ${says}.${marks.length ? ` Tool changes: ${marks.map((x) => `T${x.n}`).join(', ')}.` : ''}`)}"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="${ticks.map((d) => `M0 ${Y(d)}H1000`).join('')}"/>${marks.length ? `<path class="chg" d="${marks.map((x) => `M${X(x.t)} 0V100`).join('')}"/>` : ''}${goal ? `<path class="goal" d="${goal}"/>` : ''}<path class="ln" d="${all.map((r) => line(r, 0)).join('')}"/></svg>${ticks.map((d) => `<i style="top:${Y(d)}%">${d}°</i>`).join('')}${marks.filter((x, i) => !marks[i + 1] || marks[i + 1].t - x.t > SPAN / 16).map((x) => `<u style="left:${X(x.t) / 10}%">T${x.n}</u>`).join('')}</div>`;
}
export function heatPage(dead) {
  const row = (k, label, object, o) => {
    const there = has(object), [says, cls] = there && k === 'nozzle' && held() < 0 && !dead ? [fault() === 'unknown' ? faultText() : 'No tool in the printhead', ''] : there ? trend(k, dead) : ['Not reported by this printer', ''];
    return `<section class="card hrow ${dead ? 'old' : ''}"><div><h2>${label}</h2><b>${there ? deg(o?.temperature) : '--'}</b>${o?.target > 0 ? `<em>Target ${deg(o.target)}</em>` : there && o?.target === 0 ? '<em>Heater off</em>' : ''}<span class="${cls}">${cls ? icon('warn', 22) : ''}${says}</span></div>${there ? chart(k, label, says) : ''}</section>`;
  };
  const n = held();
  return `<div class="trails">${row('nozzle', n >= 0 ? `Nozzle T${n}` : 'Nozzle', 'extruder', n >= 0 ? s.p.extruder : null)}${row('bed', 'Bed', 'heater_bed', s.p.heater_bed)}${row('chamber', 'Chamber', CHAMBER, air())}
   <div class="hkey"><span><i></i>Actual</span><span><i class="goal"></i>Target</span><div><span>10 min ago</span><span>5 min</span><span>Now</span></div></div></div>`;
}
