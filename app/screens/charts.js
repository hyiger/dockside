// The pictures of the calibrations.  One rule for all: the number is
// always written next to the mark, colour never carries it alone.
import { esc, ink } from '../ui.js';

const mm = (v, d = 2) => { const a = Math.abs(v).toFixed(d); return (+a === 0 ? '' : v > 0 ? '+' : '−') + a; };
export { mm };

// Where each nozzle is, in X and Y, from where it is meant to be
export function offsetPlot(list) {
  const R = Math.max(.1, ...list.flatMap((t) => [Math.abs(t.o[0]), Math.abs(t.o[1])])) * 1.18, S = 200 / R, step = R > .5 ? .5 : R > .22 ? .2 : .1;
  let g = ''; for (let r = step; r < R; r += step) g += `<circle r="${r * S}"/>`;
  return `<svg class="plot" viewBox="-215 -215 430 430" role="img" aria-label="Tool offsets along the X and Y axes"><g class="grid">${g}<path d="M-210 0H210M0-210V210"/></g><text class="ax end" x="${step * S - 8}" y="-8">${step} mm</text><text class="ax" x="196" y="22">X</text><text class="ax" x="8" y="-196">Y</text>
   ${list.map((t) => `<g transform="translate(${t.o[0] * S} ${-t.o[1] * S})"><circle r="15" fill="${esc(t.color || '#3a5a66')}" stroke="#15262d" stroke-width="2"/><circle r="16" fill="none" stroke="#e6f0f2" stroke-width="1.5"/><text y="7" fill="${ink(t.color || '#3a5a66')}">${t.n}</text></g>`).join('')}</svg>`;
}

// The bed: higher is warm, lower is cold, flat is grey.  Each field has
// its value, in hundredths of a millimetre.
const LOW = [58, 148, 190], MID = [44, 62, 70], HIGH = [232, 138, 60];
const mix = (a, b, k) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(' ')})`;
export function bedMap(rows) {
  const all = rows.flat().filter((v) => v != null), n = rows[0].length, w = 480 / n, h = 400 / rows.length;
  const mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0, span = Math.max(.05, ...all.map((v) => Math.abs(v - mean)));
  return `<svg class="plot heat" viewBox="0 0 480 400" role="img" aria-label="Bed height in hundredths of a millimeter">${rows.map((r, j) => r.map((v, i) => {
    const x = i * w, y = 400 - (j + 1) * h, k = v == null ? 0 : (v - mean) / span;
    return `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" rx="5" fill="${v == null ? '#182b33' : mix(MID, k > 0 ? HIGH : LOW, Math.min(1, Math.abs(k)))}"/>${v == null ? '' : `<text x="${x + w / 2}" y="${y + h / 2 + 7}" fill="${k > .75 ? '#1b1005' : '#e6f0f2'}">${mm((v - mean) * 100, 0)}</text>`}`;
  }).join('')).join('')}</svg>`;
}

// How much each shaper leaves of the shaking of one axis
export function shaperBars(axis, a) {
  const top = Math.max(5, ...a.fits.map((f) => f.vib));
  return `<div class="shx"><h3>${axis.toUpperCase()}<b>${a.best ? `${a.best.freq} Hz` : a.now ? `${a.now} Hz` : ''}</b></h3>${a.fits.length ? a.fits.map((f) => `<div class="sb ${a.best?.name === f.name ? 'on' : ''}"><span>${esc(f.name)}</span><i><u style="width:${Math.max(1, f.vib / top * 100)}%"></u></i><em>${f.vib.toFixed(1)}%</em></div>`).join('') : `<div class="bar"><i style="width:${a.now ? Math.min(100, (a.now - 5) / 128 * 100) : a.done ? 100 : 0}%"></i></div>`}</div>`;
}

export const paBars = (list) => `<div class="pab">${list.map((t) => `<div class="${t.now ? 'now' : ''}"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><i><u style="width:${t.v ? Math.min(100, t.v / .06 * 100) : 0}%"></u></i><em class="${t.bad ? 'w' : ''}">${t.v != null ? t.v.toFixed(4) : t.bad || t.text ? t.bad || t.text : t.now ? 'Measuring' : t.empty ? 'Empty' : '--'}</em></div>`).join('')}</div>`;

// One temperature over the time of the test.  (why: of one that was skipped, in the place of its curve)
export function heatLine(name, pts, top, now, state, why) {
  const W = 420, H = 130, t1 = Math.max(20, pts.length ? pts.at(-1)[0] : 0), X = (t) => t / t1 * W, Y = (v) => H - Math.min(1, v / top) * (H - 8);
  return `<div class="hl"><h3>${name}<b>${now}</b><span class="${state === 'passed' ? 'good' : state === 'failed' ? 'w' : ''}">${{ passed: 'Passed', failed: 'Failed', skipped: 'Skipped', untested: '' }[state] || ''}</span></h3>${why ? `<p>${esc(why)}</p></div>` : `<svg viewBox="0 0 ${W} ${H + 4}" preserveAspectRatio="none" role="img" aria-label="${name} temperature over time"><path class="grid" d="M0 ${Y(top)}H${W}M0 ${H}H${W}"/>${pts.length > 1 ? `<path class="ln" d="M${pts.map(([t, v]) => `${X(t).toFixed(1)} ${Y(v).toFixed(1)}`).join('L')}"/>` : ''}</svg></div>`}`;
}

// The head in front of a dock, from above, the docks at the front.  (out: it comes out of there)
// (still: nobody may push or pull now, so nothing points anywhere)
export function dockArt(n, pushing, out, still) {
  return `<svg class="plot" viewBox="0 0 420 420" aria-hidden="true"><g fill="#26424d"><path d="M60 270h92v120H60zM268 270h92v120h-92z"/><rect x="60" y="376" width="300" height="34" rx="6"/></g><text x="106" y="340" class="dockn">${n}</text>
   <g transform="translate(0 ${pushing ? 66 : out ? 24 : 0})"><rect x="140" y="60" width="140" height="150" rx="16" fill="#3a5a66"/><rect x="160" y="206" width="100" height="56" rx="8" fill="#5d818e"/><circle cx="210" cy="134" r="30" fill="#0f1d23"/></g>
   ${still ? '' : `<path class="way" d="${out ? 'M322 190V94M294 120l28-28 28 28' : 'M322 92v96M294 162l28 28 28-28'}" fill="none" stroke="#ffb257" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`}</svg>`;
}
