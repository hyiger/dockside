// The bed from above: where the head is, and in a print what lies on it.
// X and Y as the printer has them, the docks in front (below), the waste
// bin at the right.
import { s, gcode, job, jobSince, quote, asSeen, live, addError, thisJob } from '../store.js';
import { ui, set, acts, icon, btn, esc, printFile, printName, tools, tool, held, printing, back, titled, ink, pressed, scale, objectsLeft, allSkipped, hostJob, clock, daysTo } from '../ui.js';
import { cams, camStage, camBar, camShown } from './cam.js';
import { zoomStyle } from '../gestures.js';
import { thumb, printThere, standing, freshNote, warnLine, pauseBtn } from './home.js';

const W = 250, D = 206;
// Where the buttons may send the head: over the bed, away from the docks
// and from the bin.
export const AREA = { X: [5, 240], Y: [10, 200], Z: [2, 265] };
const pos = () => s.p.motion_report?.live_position || s.p.gcode_move?.position || [0, 0, 0];
const homed = (k) => (s.p.toolhead?.homed_axes || '').includes(k);
// (the printer takes an object by its name alone: where it lies is known only if the file said so, and in numbers.  Klipper
// keeps whatever stands there, also text, and what is drawn from it would be markup)
const none = (v) => v == null || v.length === 0, spot = (c) => Array.isArray(c) && c.length > 1 && c.every(Number.isFinite);
const placed = (o) => !(none(o.polygon) && none(o.center)) && (none(o.polygon) || (Array.isArray(o.polygon) && o.polygon.every(spot))) && (none(o.center) || spot(o.center));

export function bedSvg({ objects = false, target = null, area = false } = {}) {
  const [x, y] = pos(), known = homed('x') && homed('y'), n = held(), t = n >= 0 ? tool(n) : null, ex = s.p.exclude_object || {}, gone = new Set(ex.excluded_objects || []);
  const list = tools(), docks = s.p.indx_toolchanger?.docks;
  let grid = ''; for (let i = 50; i < W; i += 50) grid += `<path d="M${i} 0V${D}"/>`; for (let i = 50; i < D; i += 50) grid += `<path d="M0 ${D - i}H${W}"/>`;
  const obj = !objects ? '' : (ex.objects || []).map((o) => {
    const p = !placed(o) ? null : o.polygon?.length ? o.polygon : o.center ? [[-6, -6], [6, -6], [6, 6], [-6, 6]].map(([a, b]) => [o.center[0] + a, o.center[1] + b]) : null; if (!p) return '';
    const c = none(o.center) ? p[0] : o.center, no = gone.has(o.name), cls = `${no ? 'gone' : ''} ${o.name === ex.current_object ? 'cur' : ''} ${ui.object === o.name ? 'on' : ''}`;
    return `<g class="obj ${cls}" data-act="object" data-arg="${esc(o.name)}" data-key="${esc(o.name)}" tabindex="0" role="button" aria-pressed="${ui.object === o.name}" aria-label="Object ${ex.objects.indexOf(o) + 1}${no ? ', skipped' : o.name === ex.current_object ? ', printing now' : ''}"><polygon points="${p.map(([a, b]) => `${a},${D - b}`).join(' ')}"/><text x="${c[0]}" y="${D - c[1] + 3}">${no ? 'skipped' : (ex.objects.indexOf(o) + 1)}</text></g>`;
  }).join('');
  return `<svg class="bed" viewBox="-6 -6 278 250" preserveAspectRatio="xMidYMid meet"><rect class="plate" width="${W}" height="${D}" rx="5"/><g class="lines">${grid}</g>${area ? `<rect class="area" x="${AREA.X[0]}" y="${D - AREA.Y[1]}" width="${AREA.X[1] - AREA.X[0]}" height="${AREA.Y[1] - AREA.Y[0]}" rx="4"/>` : ''}
   <rect class="binbox" x="254" y="${D - 90}" width="15" height="54" rx="3"/>${list.map((q) => { const dx = docks?.[q.n]?.[0] ?? 3 + q.n * 35; return `<g><rect x="${Math.max(0, dx - 9)}" y="${D + 12}" width="18" height="20" rx="4" fill="${q.active ? 'none' : esc(q.color || '#26424d')}" stroke="${q.active ? '#6fd0e0' : '#ffffff26'}" stroke-width="1.5"/><text class="dk" x="${Math.max(9, dx)}" y="${D + 26}" fill="${q.active ? '#6fd0e0' : ink(q.color)}">${q.n}</text></g>`; }).join('')}
   ${obj}${target ? `<circle class="aim" cx="${target.x}" cy="${D - target.y}" r="9"/>` : ''}
   ${known ? `<g class="headm" transform="translate(${x.toFixed(1)} ${(D - y).toFixed(1)})"><circle r="8" fill="${esc(t?.color || '#93abb3')}"/><path d="M-13 0h8M5 0h8M0-13v8M0 5v8"/></g>` : ''}</svg>`;
}
// A place on the screen as X and Y of the bed
export function placeOf(el, p) {
  const svg = el.querySelector('svg'), m = svg.getScreenCTM().inverse(), kk = scale();
  const q = new DOMPoint(p.x * kk, p.y * kk).matrixTransform(m); return { x: Math.round(q.x), y: Math.round(D - q.y) };
}

// --- the large view: the picture of the print, or the bed -------------
// Opened from the print, or as the camera from Home, it goes with the print that runs: its name, its picture, its objects,
// how far it is and Pause are all of one print, also when that one is over and another has begun, at whatever screen.
// Opened for a file, from Files, it is about that file, whatever is printed
//   (turned: has a print begun or ended since?  fresh: what is said of one that has begun since, for as long as it runs and this
// is open.  The same file once more looks the same but for that, so it has its time)
const along = (tab) => ({ file: printThere() ? s.p.print_stats.filename : '', print: true, tab, turned: jobSince(), fresh: '' });
// (on another day with its date.  A phone held sideways has no room for "started" and a day beside its buttons)
const begun = (at) => `New print, ${daysTo(at) ? new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'started'} ${clock(new Date(at))}`;
// (looked at before every drawing, also while the screen is dark)
export function watchViewer() {
  const v = ui.viewer, st = s.p.print_stats || {}, host = hostJob() && !!s.p.indx_toolchanger?.host_print; if (!v) return;
  if (v.turned()) { v.turned = jobSince(); v.fresh = printing() || host ? begun(Date.now() - (host ? 0 : st.total_duration || 0) * 1000) : ''; if (v.print) ui.zoom = flat(); }
  if (!v.print) return;
  // (closed since, or one of a computer, which has no file here: then the camera is alone.  A picture that is looked at stays)
  if (printThere()) v.file = st.filename; else if (v.tab === 'cam') v.file = '';
}
export function viewer() {
  if (ui.object && ui.objectOf !== job()) ui.object = null;   // (it was chosen in another print: the same file has the same names)
  const v = ui.viewer, shown = printing() && s.p.print_stats.filename === v.file, f = shown ? printFile() : s.files?.find((x) => x.path === v.file), ex = s.p.exclude_object || {}, objs = shown ? ex.objects || [] : [];
  const o = ui.object && objs.find((x) => x.name === ui.object), no = o && ex.excluded_objects?.includes(o.name), left = objectsLeft().length;
  // (opened from Home, the camera has no file beside it: its page is the camera alone)
  const cam = cams().length > 0, tab = v.tab === 'cam' ? (cam ? 'cam' : 'pic') : shown ? v.tab : 'pic', tabs = [...(shown ? ['pic', 'bed'] : cam && v.file ? ['pic'] : []), ...(cam && (v.file || shown) ? ['cam'] : [])];
  // (opened for a file that isn't printed: the camera is not about that one, and says itself what is printed)
  const stand = standing(), name = tab === 'cam' && v.file !== stand?.file ? '' : v.file;
  if (!v.file && !cam) { setTimeout(() => ui.viewer === v && set({ viewer: null }), 0); return '<p class="empty">No camera available.</p>'; }
  return `<header>${back('unview')}<h1>${!name ? 'Camera' : name === stand?.file ? printName(name) : titled(name)}${freshNote() ? `<small>${freshNote()}</small>` : ''}</h1><div class="r">${tabs.map((x) => `<button class="chip ${tab === x ? 'on' : ''}" ${pressed(tab === x)} data-act="vtab" data-arg="${x}">${{ pic: 'Preview', bed: 'Bed', cam: 'Camera' }[x]}</button>`).join('')}${tab === 'cam' ? '' : '<button class="chip sq" data-act="zoomb" data-arg="0.6" aria-label="Zoom out">−</button><button class="chip sq" data-act="zoomb" data-arg="1.7" aria-label="Zoom in">+</button>'}</div></header>
   ${tab === 'cam' ? camStage() : `<div class="stage" data-zoom="1"><div class="zoomer" style="${zoomStyle()}">${tab === 'bed' ? bedSvg({ objects: true }) : thumb(f)}</div></div>`}
   <div class="warns">${v.print || tab !== 'pic' ? warnLine(tab === 'bed' ? 'All objects are skipped' : '') : ''}</div>
   ${tab === 'cam' ? camBar(stand, s.p.print_stats?.state === 'printing' ? pauseBtn() : '') : ''}
   ${tab === 'bed' ? nowhere(objs, ex) : ''}
   ${tab === 'bed' ? `<div class="obar">${shown && allSkipped() ? `<span><b>All objects are skipped</b>The printer runs through the rest of the file without printing.</span>${btn('Cancel print', 'cancel', { cls: 'bad' })}` : o ? `<span><b>Object ${objs.indexOf(o) + 1}</b>${no ? 'skipped' : esc(o.name.toLowerCase().replaceAll('_', ' '))}</span>${btn(no ? 'Close' : 'Keep printing this object', 'object')}${btn('Skip this object', 'skip', { arg: o.name, tag: ui.objectOf, cls: 'bad', hold: true, off: no || left < 2 || s.running > 0, sub: left < 2 && !no ? 'Only one object left. Cancel the print to stop it.' : 'Hold to skip. The other objects will keep printing.' })}` : `<span class="dimt">${objs.length > 1 ? `${objs.every((x) => !placed(x)) ? 'Tap a name' : objs.some((x) => !placed(x)) ? 'Tap a loose object or a name' : 'Tap a loose object'} to select it, then hold Skip this object.` : objs.length ? 'One object on the plate' : 'No object positions available for this file'}</span>`}</div>` : ''}`;
}
// The objects that the file has given no place: by name, since they can not be drawn
function nowhere(objs, ex) {
  const list = objs.filter((o) => !placed(o)); if (!list.length) return '';
  return `<div class="olist"><span>${list.length === objs.length ? 'Position unknown for all objects' : 'Position unknown'}</span><div class="scroll" role="group" aria-label="Objects without a known position">${list.map((o) => { const no = ex.excluded_objects?.includes(o.name), on = ui.object === o.name, cur = o.name === ex.current_object;
    return `<button class="chip ${on ? 'on' : ''} ${no ? 'gone' : ''}" data-act="object" data-arg="${esc(o.name)}" data-key="object ${esc(o.name)}" ${pressed(on)}><b>${objs.indexOf(o) + 1}</b><span>${esc(o.name.toLowerCase().replaceAll('_', ' '))}${no || cur ? `<small>${no ? 'Skipped' : 'Printing now'}</small>` : ''}</span></button>`; }).join('')}</div></div>`;
}
const flat = () => ({ k: 1, x: 0, y: 0 });
// (with a file: from Files)
acts.view = (file) => set({ viewer: file ? { file, tab: 'pic', turned: jobSince(), fresh: '' } : along('pic'), zoom: flat(), object: null });
acts.viewbed = () => set({ viewer: along('bed'), zoom: flat(), object: null });
acts.viewcam = () => { camShown(false); set({ viewer: along('cam'), zoom: flat(), object: null }); camShown(true); };
// (what a warning has no page of its own for: the page of the print, or Home, whichever page is behind this one)
acts.toprint = () => { acts.go('home'); camShown(false); };
acts.unview = () => { set({ viewer: null, object: null }); camShown(false); };
acts.vtab = (tab) => { set({ viewer: { ...ui.viewer, tab }, zoom: flat(), object: null }); camShown(tab === 'cam'); };
acts.zoomb = (f) => { const z = ui.zoom, n = Math.min(6, Math.max(1, z.k * +f)), b = document.querySelector('.stage'), w = b.clientWidth, h = b.clientHeight, r = n / z.k; set({ zoom: { k: n, x: Math.min(0, Math.max(w - w * n, w / 2 - (w / 2 - z.x) * r)), y: Math.min(0, Math.max(h - h * n, h / 2 - (h / 2 - z.y) * r)) } }); };
acts.object = (n) => set({ object: ui.object === n ? null : n || null, objectOf: job() });
// (the printer is asked again as it is sent: this print, this object, not skipped yet, and not the last one.  Two
// screens can each skip another one in the same moment.  A printer that knows the last one refuses it then: see NEEDS.md, 39)
let skipping = false;
acts.skip = async (n) => {
  const is = () => printing() && ui.object === n && ui.objectOf === job() && objectsLeft().includes(n), still = () => is() && objectsLeft().length > 1;
  if (skipping || !still()) return set({});
  const of = thisJob(); skipping = true; const no = await asSeen(still)(); skipping = false; set({});
  if (!no) return gcode(`EXCLUDE_OBJECT NAME=${quote(n)}${of}`, still);
  if (live()) addError(is() && objectsLeft().length < 2 ? 'The other objects were skipped on another screen, so this is the last one. No command was sent. To stop it, cancel the print.' : no, 'Object not skipped');
};
