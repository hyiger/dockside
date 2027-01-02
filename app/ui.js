// What this screen itself remembers, and the parts that all pages use
import { s, changed, noHeat, lookOnly, senses, reads, turnOff, LOST, addError, session, putIn, clearErrors, lastMessage, headed, toldIn, keepsDock, notePut, dockRead, noteRead, noteLoose, tightNoted, docksDue, syncPlate, renew, gcode, quietly, spoolNow, job, live, statusNow, looksFor, thisJob, standsOn, readHand, keepHand, steady, inDoubt, alike } from './store.js';
import { byHandFirst, headEmpty, motors, handStep, whoseHand, waitsBehind, TAIL, finite, tint } from './rules.js';
export { atRest } from './store.js';

export const ui = { view: 'home', sheet: null, keys: null, fils: null, fil: null, hue: null, sel: new Set(), file: null, control: 'move', step: 10, hand: null, flow: null, picker: null, selecting: false, care: 'up', cal: null, map: null, sleep: false, off: null, viewer: null, object: null, objectOf: '', zoom: { k: 1, x: 0, y: 0 }, cols: 4, lib: 'new', dir: '', find: '', only: null, libAt: null, back: null, readings: null, fed: 0, slide: null, aim: null, armed: 0, unarmed: 0, halt: null, toast: null, hushed: null };
//   (a question keeps what it was asked about: see standsOn.  And it has a number: the same words once more are another question)
let asked = 0;
export const set = (o) => { if (o.sheet) { o.sheet.stands ??= standsOn(); o.sheet.nth ??= ++asked; } Object.assign(ui, o); changed('ui'); };
export const acts = {};
// A screen that only looks sends nothing (no control=1 in its address).  What
// would send is shown as not there before somebody presses it, and a press
// says why: every button that is held, every bar that sets something at the
// printer, and the plain buttons below.  (A button that is missing here still
// sends nothing: the client refuses it, and the screen says so afterwards.)
export const LOOK = 'View-only mode. This screen can’t send printer commands.';
const SENDS = new Set(['pullend', 'forget', 'record', 'zstep', 'takeoutgo', 'nozoff', 'changefree', 'setup', 'light', 'pause', 'cancel', 'nochange', 'closejob', 'unlater', 'pendno', 'laterrun', 'unwait', 'plateok', 'jog', 'motors', 'park', 'sendto', 'bedoff', 'calsave', 'calskip', 'coldrun', 'emptied', 'binpause', 'del', 'feedgo', 'nzset', 'pauto', 'pbeep', 'power', 'hgo', 'feedheat', 'calrun', 'prompt', 'autopick', 'cooldown', 'dockabort', 'pickup', 'filsave', 'fildel', 'filshide', 'fdbswitch', 'fdbrecord', 'endpause', 'dockfree', 'dockaside', 'headclear', 'loosened',
  'slide-fan', 'slide-chamber', 'slide-filter', 'slide-light', 'slide-speed', 'slide-flow']);
export const sends = (name) => lookOnly() && SENDS.has(name);
export const commands = (el) => SENDS.has(el.dataset.act);
export const looks = (el) => lookOnly() && !!(el.dataset.hold || SENDS.has(el.dataset.act) || SENDS.has(el.dataset.long) || (el.dataset.slide && SENDS.has(`slide-${el.dataset.slide}`)));
export const toast = (text) => { const t = { text }; set({ toast: t }); setTimeout(() => ui.toast === t && set({ toast: null }), 3200); };

const E = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => E[c]);
// (a dot between two things is a pause for who hears them)
export const toHear = (text) => text.replace(/ · /g, ', ');

const P = {
  home: '<path d="M4 11 12 4l8 7v9h-5.500v-6h-5v6H4z"/>',
  settings: '<circle cx="12" cy="12" r="3.200"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/><circle cx="12" cy="12" r="6.600"/>',
  files: '<path d="M3.500 6.500h6l2 2.500h9v10h-17z"/>',
  filament: '<circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="2.600"/><path d="M19 12v8.500"/>',
  control: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  care: '<rect x="3" y="7.500" width="18" height="12.500" rx="2.500"/><path d="M8.500 7.500v-3h7v3M12 10.500v6.500M8.750 13.750h6.500"/>',
  plate: '<path d="M3 18.500h18M6.500 14.500 12 17l5.500-2.500v-6L12 6 6.500 8.500zM6.500 8.500 12 11l5.500-2.500M12 11v6"/>', eye: '<path d="M2.500 12S6 5.800 12 5.800 21.500 12 21.500 12 18 18.200 12 18.200 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', folder: '<path d="M3.500 6.500h6l2 2.500h9v10h-17z"/>',
  stop: '<path d="M8 3.500h8L20.500 8v8L16 20.500H8L3.500 16V8z"/><path d="M8.500 12h7"/>',
  light: '<path d="M9 17.500h6M10 20.500h4M12 3.500a6 6 0 0 0-3.400 11v3h6.800v-3a6 6 0 0 0-3.400-11z"/>',
  cam: '<path d="M3 8.500h4l1.800-2.500h6.400l1.800 2.500h4V19H3z"/><circle cx="12" cy="13.200" r="3.400"/>',
  play: '<path d="M7 4.500v15l12-7.500z"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="3.400"/>',
  nozzle: '<path d="M7 4h10v4H7zM8 8v4h8V8M8 12l3 6h2l3-6"/>',
  bed: '<path d="M3 17h18M6 13c-1-2 1-3 0-5M12 13c-1-2 1-3 0-5M18 13c-1-2 1-3 0-5"/>',
  chamber: '<path d="M4 4h16v16H4zM8 8h8v8H8z"/>', fan: '<circle cx="12" cy="12" r="2"/><path d="M12 10c-3-2-2-6 1-6s3 4-1 6M14 12c2-3 6-2 6 1s-4 3-6-1M12 14c3 2 2 6-1 6s-3-4 1-6M10 12c-2 3-6 2-6-1s4-3 6 1"/>',
  warn: '<path d="M12 4 2.800 20h18.400zM12 10v4.500M12 17.200v.3"/>', back: '<path d="M15 5l-7 7 7 7"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  adjust: '<path d="M5 8h9M18 8h1M5 16h1M10 16h9"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>',
  bin: '<path d="M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13"/>', search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/>', filter: '<path d="M4 6h16M7 12h10M10 18h4"/>', target: '<circle cx="12" cy="12" r="7"/><path d="M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5"/>', clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2.500"/>', grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>', many: '<path d="M8 8h12v12H8zM4 16V4h12"/><path d="M11 14l2.200 2.200 4-4.200"/>', trash: '<path d="M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13"/>', brush: '<path d="M5 4h14v7H5zM7 11v9M10.500 11v9M13.500 11v9M17 11v9"/>',
};
export const icon = (k, n = 32) => `<svg class="ico" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${P[k]}</svg>`;

// What a screen reader is told of a choice.  The style class says it to the
// eye only.
//   radio:   one of a set of which one holds, in a box with radios(its name)
//   tabIs:   a page of this page, in a box with tablist(its name)
//   pressed: one of several that can be chosen together
export const radio = (on) => `role="radio" aria-checked="${!!on}"`;
export const radios = (label) => `role="radiogroup" aria-label="${esc(label)}"`;
export const tabIs = (on) => `role="tab" aria-selected="${!!on}"`;
export const tablist = (label) => `role="tablist" aria-label="${esc(label)}"`;
export const pressed = (on) => `aria-pressed="${!!on}"`;

// A button.  hold: it has to be pressed for half a second - everything
// that starts to move, heat or print by itself.  Such a button always says in its tag what somebody
// says yes to and does not read on the button itself (which tool is in the head, what is loaded, for
// which print): when that changes the hold is over (gestures.js).
// (tag: these, as one text)
//   Who hears the button is told how to press it (hold-how: app.js has that text).  The second line of some says it to
// the eye, and "Resume" says nothing of it
export const HOLD = 'Press and hold this button, or hold Enter.';
export const seen = (...what) => JSON.stringify(what);
// (sub: the line below it.  When the button is off it says why, and stays readable: style.css.  "how" is one that says how to hold it)
export const btn = (label, act, { arg = '', cls = '', ico = '', hold = false, off = false, sub = '', on, tag, name = '' } = {}) =>
  `<button class="btn ${cls} ${on ? 'on' : ''} ${hold ? 'hold' : ''}" data-act="${act}" data-arg="${esc(arg)}" ${on === undefined ? '' : radio(on)} ${hold ? 'data-hold="1" aria-describedby="hold-how"' : ''} ${tag === undefined ? '' : `data-tag="${esc(tag)}"`} ${name ? `aria-label="${esc(name)}"` : ''} ${off ? 'disabled' : ''}>${ico ? icon(ico, 32) : ''}<span>${esc(label)}${sub ? `<small ${/^Hold\b/.test(sub) ? 'class="how"' : ''}>${esc(sub)}</small>` : ''}</span></button>`;
// One that heats, or starts a print or goes on with one: off while nothing may heat, and its second line says why (noHeat in store.js).
// (as: what it sends, where that heats only in a print)
export const heatBtn = (label, act, o = {}, as) => { const no = noHeat(as); return btn(label, act, no ? { ...o, off: true, sub: no.label } : o); };
// ... and why, where there is room for a sentence
export const coldSays = () => (noHeat() ? `<p class="w">${noHeat().text}</p>` : '');

const rgb = (hex) => { const n = parseInt((hex || '#15262d').slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
const lum = (hex) => { const [r, g, b] = rgb(hex).map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// The colour of a number on a filament: white on the darker ones, as long
// as it can be read there (3:1)
export const ink = (hex) => { const [r, g, b] = rgb(hex), dark = '#14181a', one = .3 * r + .59 * g + .11 * b > 150 ? dark : '#ffffff'; return one === dark || contrast(one, hex || '#15262d') >= 3 ? one : dark; };
// A filament that is not in use: its colour sinks into the page, the
// number on it does not
export const faded = (hex) => { const a = rgb(hex), b = rgb('#15262d'); return '#' + a.map((v, i) => Math.round(v * .34 + b[i] * .66).toString(16).padStart(2, '0')).join(''); };
// What each material wants: nozzle and bed (the table of [filaments])
// The materials are the printer's: what it reports, the usual ones first.
// It knows some under several names (TPU is its FLEX): there is one button
// for those, with the usual name if the printer has it.  The name on the
// button is one that the printer said, and that one goes into the commands.
const COMMON = ['PLA', 'PETG', 'ASA', 'ABS', 'TPU', 'PC', 'PA'];
const SAME = { TPU: 'FLEX', TPE: 'FLEX', NYLON: 'PA', POLYCARBONATE: 'PC' };
// (a name as the printer writes it down: Filament DB can have "TPU 95A", and a command takes no blank in it)
export const material = (x) => String(x || '').replace(/[^A-Za-z0-9+_-]/g, '').toUpperCase();
const kin = (x) => { const n = String(x).toUpperCase(); return SAME[n] || n; };
export const sameAs = (a, b) => !!a && !!b && kin(a) === kin(b);
// Does filament b do for what a file asks (a)?  The same material, also by its other name, unless this
// printer has other temperatures for the two (a section of its own for one of them)
export const suits = (a, b) => { if (!sameAs(a, b)) return false; const x = profileOf(a), y = profileOf(b); return String(a).toUpperCase() === String(b).toUpperCase() || !x || !y || (x.nozzle === y.nozzle && x.bed === y.bed); };
export function materials(more = []) {
  const groups = new Map();
  for (const n of [...(s.p.filaments?.available || []), ...more]) if (n && n !== '---') { const k = SAME[n] || n; if (!groups.get(k)?.includes(n)) groups.set(k, [...(groups.get(k) || []), n]); }
  const names = [...groups.values()].map((g) => COMMON.find((c) => g.includes(c)) || g.find((n) => !SAME[n]) || g[0]);
  return [...COMMON.filter((c) => names.includes(c)), ...names.filter((n) => !COMMON.includes(n)).sort()];
}
// Nozzle and bed for a material, from what the printer listed (store:
// readProfiles), found as the printer finds them: its own entry, else the
// material it is another name for, else the longest of the printer's
// built-in materials that it is a variant of (PETG-CF: PETG.  But PCTG is
// no PC: a letter behind it makes it another material, which has no
// temperatures, hyiger/coreone-indx-klipper#585).  Only the built-in ones: a
// material that a configuration adds is not taken for names that begin with
// it (PETG-CF2 is PETG, though there is a PETG-CF), and one that the
// printer builds in later is not known here, so nothing is heated for it
// by a guess.  "from" is the entry they come from.  null: not known.
// (another name for one of them counts too: TPU-95A is FLEX)
const BUILT_IN = ['PLA', 'PETG', 'ASA', 'PC', 'PVB', 'ABS', 'HIPS', 'PP', 'FLEX', 'PA'];
const variant = (name, of) => name.startsWith(of) && name !== of && !/\p{L}/u.test(name[of.length]);
export function profileOf(name) {
  const l = s.profiles?.list; if (!l || !name) return null;
  const from = l[name] ? name : l[SAME[name]] ? SAME[name] : [...BUILT_IN.map((k) => [k, k]), ...Object.entries(SAME)].filter(([k, of]) => variant(name, k) && l[of]).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  return from ? { ...l[from], from } : null;
}
// Does the printer load a tool with a material of this name?  One of its list, or a variant of one of its
// own: no letter follows then (PETG-CF, PA6; but PCTG is no PC).  It refuses all others, also where a printer
// from before #585 has temperatures for them.  (Without its list: not known, and the printer says it)
export const loadable = (name) => { const n = String(name || '').toUpperCase(), a = s.p.filaments?.available; return !Array.isArray(a) || a.includes(n) || [...BUILT_IN, ...Object.keys(SAME)].some((k) => variant(n, k)); };
export const deg = (v) => (v == null ? '--' : Math.round(v) + '°');
export const hm = (sec) => { const m = Math.max(0, Math.round(sec / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : 'Less than 1 min'; };
// How long the print still takes, and where that comes from (by), with what went into it.  sec: null if nobody can say
//   slicer    the slicer's time less what has run, as long as that leaves something
//   adjusted  the slicer knows nothing of a speed that was set since, nor of objects that are left out: its time for
//             the part of the file that is left, and "about".  So it is when what has run is far from what the slicer
//             gives for that part of the file (far: 1 longer, -1 shorter), as after hours at another speed
//   file      a print that has overrun the slicer's time (slowed down, long tool changes) is not nearly done because
//             of that: then it goes by how far the file is, "about".  So it is for a file without such a time
//   skipped   every object is left out: the printer runs through the file, however long that takes
//   ''        too little is printed to say
let pace = null;   // { job, v }: the speed of a print.  A pause has one of its own, so it is what was seen before it
// (looked at before every drawing, whatever page is shown)
export const watchPace = () => { if (s.p.print_stats?.state === 'printing') pace = { job: job(), v: s.p.gcode_move?.speed_factor || 1 }; if (printing()) got = { of: printOf(), v: s.p.virtual_sdcard?.progress || 0 }; };
// How far the last print got.  A cancel sets the printer's own count back to 0 (virtual_sdcard), also the cancel that it
// runs by itself when a line of the file fails: so it is what was seen before.  null: this screen did not see it, or the
// connection was gone meanwhile and the print can have gone on (session)
let got = null;   // { of, v }
const printOf = () => { const st = s.p.print_stats || {}; return `${session()} ${st.filename || ''} ${st.job_count ?? ''} ${s.p.indx_toolchanger?.extruded_id ?? ''}`; };
export const reached = () => { const { state } = s.p.print_stats || {}, now = s.p.virtual_sdcard?.progress || 0; return state === 'complete' ? 1 : now || !['cancelled', 'error'].includes(state) ? now : got?.of === printOf() ? got.v : null; };
// The file of this print, as it was when it was started.  It can be sent again meanwhile, under the same name, and what the list
// says then is of the new one: its size tells the two apart.  What this page has read of the one that is printed is kept, also
// when the connection was gone for a moment, and for a print that was canceled (the printer has no size of it any more then)
let mine = null;   // { n, f }
export function printFile() {
  const { filename: name, job_count: n } = s.p.print_stats || {}, size = s.p.virtual_sdcard?.file_size, f = s.files?.find((x) => x.path === name);
  const own = mine?.f.path === name && (size > 0 ? mine.f.size === size : mine.n === n) ? mine.f : null;
  if (f && size > 0 && f.size === size && f.meta) mine = { n, f: { ...f } };
  return !f || (size > 0 ? f.size === size : !own || own.size === f.size) ? f : own || { path: name, size, meta: null, failed: true };
}
export function estimate() {
  const st = s.p.print_stats || {}, prog = s.p.virtual_sdcard?.progress || 0, run = st.print_duration || 0;
  const meta = printFile()?.meta, est = meta?.estimated_time || 0, now = job();
  watchPace();
  const seen = pace?.job === now, speed = seen && Math.abs(pace.v - 1) > .001 ? pace.v : 1;
  const all = new Set((s.p.exclude_object?.objects || []).map((o) => o.name)).size, left = all ? objectsLeft().length : 0, part = all ? left / all : 1;
  const off = est && prog > .02 && est - run >= 60 ? run - est * prog : 0, far = Math.abs(off) > Math.max(900, est * .3) ? Math.sign(off) : 0;
  const is = (by, sec, about = false) => ({ by, sec, about, nearly: sec !== null && sec < 30, est, unread: !meta, prog, run, speed, seen, all, gone: all - left, far });
  if (!part) return is('skipped', null);
  if (est && (speed !== 1 || part < 1 || far)) return is('adjusted', est * (1 - prog) * part / speed, true);
  if (est && (est - run >= 60 || prog >= .98)) return is('slicer', Math.max(0, est - run));
  return prog > .02 && run > 0 ? is('file', run / prog - run, true) : is('', null);
}
export const timeLeft = () => { const e = estimate(); return e.sec === null ? null : e; };
export const leftText = (l) => (l ? (l.about && !l.nearly ? 'about ' : '') + hm(l.sec) : '--');
// When it is done, '' if nobody can say: a pause has no end that anybody knows
export const finishText = (l) => (l?.sec > 0 && s.p.print_stats?.state !== 'paused' ? (l.about ? 'about ' : '') + timeCell(Date.now() + l.sec * 1000) : '');
export const clock = (d = new Date()) => (s.prefs.h24 ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
// ... with its day, unless that is today: a moment that is over tells it as well (yesterday), and one that is a week away tells the date,
// as its weekday is the one of today
const DAY = 864e5, midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
// (a day has 23 hours when the clocks go forward: then less than 24 hours can end on the day after tomorrow)
export const daysTo = (at) => Math.round((midnight(new Date(at)) - midnight(new Date())) / DAY), weekday = (at) => new Date(at).toLocaleDateString('en-US', { weekday: 'long' });
const dayOf = (at) => { const n = daysTo(at); return { [-1]: 'yesterday', 0: '', 1: 'tomorrow' }[n] ?? `on ${Math.abs(n) < 7 ? weekday(at) : new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`; };
export const timeText = (at) => `${clock(new Date(at))} ${dayOf(at)}`.trim();
// ... and where it stands beside other times: the day has a line of its own there
export const timeCell = (at) => `${clock(new Date(at))}${dayOf(at) && ` <small class="day">${dayOf(at)}</small>`}`;
const bare = (p) => (p || '').split('/').pop().replace(/\.gcode$/i, '');
export const fname = (p) => esc(bare(p));
// Files of one name in several folders look the same.  Where there is another one, as much of its folder goes
// with the name as tells it from all of them ('' where there is none: the folder says nothing then)
let read = null, names = new Map();
const namesakes = (p) => {
  if (read !== s.files) { read = s.files; names = new Map(); for (const f of s.files || []) { const n = bare(f.path); if (names.has(n)) names.get(n).push(f.path); else names.set(n, [f.path]); } }
  return (names.get(bare(p)) || []).filter((x) => x !== p);
};
const dirs = (p) => (p || '').split('/').slice(0, -1);
// (more: other files that are shown beside it, such as those of the history that are deleted since)
export function folder(p, max = Infinity, more = []) {
  const others = [...new Set([...namesakes(p), ...more.filter((x) => x !== p && bare(x) === bare(p))])].map(dirs), mine = dirs(p); if (!others.length) return '';
  for (let k = 1; k <= mine.length; k++) {
    const t = mine.slice(-k).join('/'), o = others.map((x) => x.slice(-k).join('/'));
    if (k === mine.length || !o.includes(t)) return cutAt(k < mine.length ? `…/${t}` : t === TOP ? `${t}/` : t, o.map((x) => (k < mine.length ? `…/${x}` : x)), max);
  }
  return TOP;
}
// Too long for its place: what is left of it has to be what the others do not have, so it is shown from
// shortly before the first letter that differs, and where the most similar one differs only later, there too
export function cutAt(t, others, max) {
  if (t.length <= max) return t;
  const at = others.map((o) => { let i = 0; while (i < t.length && t[i] === o[i]) i++; return Math.min(i, t.length - 1); }), a = Math.max(0, Math.min(...at) - 5), b = Math.max(...at);
  const part = (from, n) => { const x = Math.max(0, Math.min(from, t.length - n)); return `${x ? '…' : ''}${t.slice(x, x + n)}${x + n < t.length ? '…' : ''}`; };
  return b < a + max - 2 ? part(a, max - 2) : `${part(a, Math.floor(max / 2) - 2)}${part(b - 3, Math.ceil(max / 2) - 2)}`.replace('……', '…');
}
const TOP = 'top folder';
// The name in a line or a sentence, and the whole folder, where somebody asks for it
export const plainName = (p, max) => { const w = folder(p, max); return w === TOP ? `${bare(p)} (${TOP})` : w ? `${w.replace(/\/$/, '')}/${bare(p)}` : bare(p); };
export const titled = (p) => esc(plainName(p));
// All of its name, folder and all, where it has the room to stand whole
export const wholeName = (p) => `<p class="path"><span>File</span> ${esc((p || '').replace(/\.gcode$/i, '')).replace(/[_./-]/g, '$&<wbr>')}</p>`;
// ... and the name of the print of now where there is little room: a tap leads to all of it (times.js)
export const printName = (p) => `<button class="nmb" data-act="sheet" data-arg="times" aria-haspopup="dialog" aria-label="${titled(p)}, print details">${titled(p)}</button>`;
export const allOf = (p) => dirs(p).join('/') || (folder(p) ? TOP : '');

// One tool, from the five objects that know something about it
export function tool(n) {
  const p = s.p, type = p.filaments?.loaded?.[n], noz = p.indx_nozzles?.nozzles?.[n], spool = spoolNow(n);
  const empty = !type || type === '---', db = dbSpool(spool), fdb = !!spool?.db?.spool, away = fdb && !fdbNow();
  // (a spool of Filament DB that its list, as read, does not have any more: what is on it is not known)
  // (away: Filament DB does not answer or is off, or was not read since the connection.  What it said last
  // is shown then as what it is, and nothing if it said nothing)
  const gone = fdb && !db && (away || Array.isArray(s.fdb.items));
  return { n, empty, type: empty ? null : type, color: empty ? null : tint(spool?.color) || '#8fa6ad', name: empty ? '' : spool ? spool.name : 'No color set', vendor: spool?.vendor || '',
    // (a spool of Filament DB: what it has now, which the printer may have taken prints off; weighed: only as it was weighed)
    // (for a spool of Filament DB its own number only, whether it answers now or not: the copy from when it was chosen can be more than there is now)
    left: empty || (fdb && !db) ? null : finite(db ? db.left_g : spool?.left), weighed: !!db && !away && !s.fdb?.record?.on, away: !empty && away, gone: !empty && gone,
    nozzle: noz ? `${noz.diameter} mm${noz.high_flow ? ' HF' : ''}` : '', hard: !!noz?.hardened, noz, stale: !!p.indx_nozzles?.stale_offsets?.[n], undocked: undocked(n), active: p.indx_toolchanger?.tool === n,
    target: p.indx_toolchanger?.targets?.[n] || 0, seen: sensed(n), sid: spool?.id || null, db: spool?.db || null };   // (db: which filament and roll of Filament DB.  sid: which of your own filaments the spool is, if one)
}
// Is what this screen has of Filament DB what Filament DB says now?  (stale: the bridge has it from before,
// as it can not reach it.  unread: from before this connection)
export const fdbNow = () => !!s.fdb?.enabled && !s.fdb.stale && !s.fdb.failed && !s.fdb.unread;
// Has the dock of a tool never been measured?  Then the printer does not pick that tool up.  (A changer
// that says nothing of its docks: not known, and it does its own checks)
export const undocked = (n) => { const d = s.p.indx_toolchanger?.docks; return Array.isArray(d) && n < d.length && d[n] == null; };
// A tool's spool as Filament DB has it now, or had it when it answered last (undefined: it is none of its spools)
function dbSpool(spool) {
  if (!spool?.db?.spool) return undefined;
  for (const f of (fdbNow() ? s.fdb.items : s.fdbLast || s.fdb?.items) || []) for (const sp of f.spools || []) if (sp.id === spool.db.spool) return sp;
  return undefined;
}
// Does the sensor of a tool see filament?  null: it has none that works
// (a list with fewer tools than there are was cut short: which tools it is about is not certain then)
const inlet = (f, n) => (f.filament_detected?.length >= (s.p.indx_toolchanger?.tool_count || 0) ? f.filament_detected[n] ?? null : null);
export const sensed = (n) => { const f = s.p.indx_filament_sensors; return !f || !senses(f, n) || !reads(f, n) ? null : inlet(f, n); };
// ... and does one that works, as the printer says, give no reading?  That is not "it has none"
export const unsensed = (n) => { const f = s.p.indx_filament_sensors; return !!f && (Array.isArray(f.filament_detected) || Array.isArray(f.sensors)) && senses(f, n) && (!reads(f, n) || typeof inlet(f, n) !== 'boolean'); };
export const tools = () => Array.from({ length: s.p.indx_toolchanger?.tool_count || 0 }, (_, n) => tool(n));
export const held = () => s.p.indx_toolchanger?.tool ?? -1;
// A tool change of the print that failed.  A newer printer holds it open, with the print paused, until somebody has looked
// at the dock, and repeats it then: { tool, dock, kind: 'park' or 'pick', number, motors_off }.  number: which question it
// is (0: it is still on its way to asking).  motors_off: nobody knows where the head is, and a hand has to push it.
// Until that is over the printer takes no RESUME, no filament change and no other tool.  (Of a print that is over only
// the pause is left, and "End pause" ends it)
export const failedChange = () => { const tc = s.p.indx_toolchanger || {}; return tc.change_due && occupied() && !tc.pause_without_print ? tc.change_due : null; };
// ... and its question at the printer.  It has a page of its own here, which says more: see problem.js
export const asksChange = (p) => !!p && s.p.indx_toolchanger?.change_due !== undefined && [...p.groups.flat(), ...p.footer].some((b) => /^\s*(INDX_RETRY_CHANGE|_TOOL_CHANGE_(ASK|CANCEL))\b/i.test(b.gcode));
// A nozzle that is lost, or not known, or a tool change that failed.  "Later" puts the question away for
// this fault only, and the way back to it stays on the page.  (In a failed change the printer doesn't know its nozzle
// either, as a rule, and it takes that change only)
export const fault = () => { const tc = s.p.indx_toolchanger || {}, d = failedChange(); return tc.change_due ? (d ? `change ${d.number}` : null) : tc.state === 'unknown_nozzle' ? 'unknown' : tc.notice || null; };
// A print that the printer has paused as the waste bin is full (a newer one does).  Its answers go on with the print, and
// that heats the nozzle and moves the head.  RESUME alone goes on too, without the bin emptied
export const binAsks = () => !!s.p.indx_waste_bin?.asking && occupied();
export const recoverText = () => (failedChange() ? 'Finish tool change' : 'Recover nozzle');
export const recover = () => (fault() ? `<button class="chip alarm" data-act="recover">${icon('warn', 30)}${recoverText()}</button>` : '');
export const faultText = () => { const d = failedChange(); return d ? `Tool ${d.dock} wasn’t ${d.kind === 'park' ? 'parked' : 'picked up'}` : fault() === 'unknown' ? 'Unknown nozzle in the printhead' : fault(); };
acts.recover = () => set({ hushed: null, sheet: null, readings: null });
export const printing = () => ['printing', 'paused'].includes(s.p.print_stats?.state);
// A print that a host streams to the printer leaves print_stats at standby,
// also in its pause.  The changer says it (host_print), and a pause with no
// print that still holds the place to go back to (print_active).
export const hostJob = () => { const tc = s.p.indx_toolchanger || {}; return !printing() && !!(tc.host_print || tc.print_active); };
// What a print forbids, whoever runs it
export const occupied = () => printing() || hostJob();
// The objects that are still printed, each of them once.  (Skipped ones that the file doesn't name are none of it)
export const objectsLeft = () => { const ex = s.p.exclude_object || {}; return [...new Set((ex.objects || []).map((x) => x.name))].filter((n) => !ex.excluded_objects?.includes(n)); };
// ... and is there none any more?  The printer goes on with the file then, and prints nothing
export const allSkipped = () => printing() && !!s.p.exclude_object?.objects?.length && !objectsLeft().length;
export const macro = (name) => s.p[`gcode_macro ${name}`] || {};
// Does the printer still do something?  (idle_timeout says "Printing" while commands run, whoever sent them,
// and until the last move of them is over.  sent: asked for a command of this screen that is under way itself and moves nothing)
export const atWork = (sent = false) => s.running > (sent ? 1 : 0) || !!s.p.indx_toolchanger?.busy || s.p.idle_timeout?.state === 'Printing';
// ... for longer than a moment: a light that is switched is over at once, and no reason to warn anybody.  (Asked at every drawing, see view
// in app.js: two short moments with a rest between them that nobody has asked in would be a long one.  An answer to the printer that is on
// its way, and after which nothing moves, is none of it: rests, see flow.js)
let works = null;
export const worksOn = () => { if (!atWork(!!s.prompt?.sent && s.prompt.rests)) works = null; else if (!works) { works = steady(); setTimeout(() => set({}), 1020); } return !!works && steady() - works > 1000; };
// What the top of a page says of it.  Nobody may have begun it here: the step of a calibration goes on when the page that led
// through it was loaded anew, or had lost the printer
export const KEEP_OUT = 'Keep your hands out of the printer';
export const workLine = () => { const word = atWork() ? esc(s.p.display_status?.message || '') : ''; return worksOn() ? `<span class="late">${word ? `<span class="still">${word}</span>` : ''}<span class="w out">${KEEP_OUT}</span></span>` : word; };
// Nothing that moves the head is sent behind what the printer does now, see waitsBehind in rules.js.  (again: the arrows and a
// feed by hand, which are tapped several times in a row.  stepped: one of those goes out)
let last = null, steps = 0;
export const stepped = async (sent) => { steps++; try { return await sent; } finally { steps--; last = steady(); set({}); setTimeout(() => set({}), TAIL + 20); } };
// (sent: asked for a command that is under way itself, right before it goes out)
export const waitsNow = (again = false, sent = false) => { const { busy, working, moves } = factsOf(s.p); return waitsBehind({ mine: s.running > (sent ? 1 : 0), busy, working, moves, since: again && last ? steady() - last : null }); };
export const STILL = 'The printer is still moving', WAIT = `${STILL}. Try again when it stops.`;
// (why they are off, where it isn't one of those steps itself)
export const heldBack = () => !steps && waitsNow(true) && worksOn();
// (and what such a step does, once it takes longer than a moment: 50 mm of the bed, a long pull.  Said where nothing moves for it, as the next step is tapped in the same place)
export const stepSays = () => (steps && worksOn() ? esc(s.p.display_status?.message || 'Working') : '');
// (true: said, and nothing is sent)
export const stillMoves = (again) => { if (!waitsNow(again)) return false; toast(WAIT); return true; };
// ... and once more right before one goes out that a silent connection has held back ("still" of gcode in store.js): somebody else can
// have begun something meanwhile, and it would wait behind that.  What it was decided by has to be as it was, too.  first: what has
// to be done by hand before it, as byHand says it ('' for what doesn't move the head)
export const onlyAlone = (first = () => byHand(), again = false) => { const same = alike(); return () => (waitsNow(again, true) ? WAIT : first() ? `${first()}.` : same()); };
// Heat goes off, unless a print has it (turnOff in store.js), and what it was not turned off for is said
export async function coolDown(script) {
  const no = await turnOff(script); if (!no) return true;
  if (no.runs) toast('Print in progress'); else addError(no.gone ? `${no.gone}Check the heaters${no.gone === LOST ? ', then try again' : ''}.` : no.no || `Couldn’t check whether a print is active (${no.why}). Try again.`, 'Heaters weren’t turned off');
  return false;
}
// What is said when another print can have got what was sent for the one before, or for the time without one (other of
// forPrint in store.js): what was done, and where to look
export const justAs = (did, look) => `${job() ? 'Another' : 'A'} print started just as Dockside ${did}, and this printer’s software can’t prevent that. ${look}`;
// What somebody has to do by hand before the head is moved from here, or a print is started, now or later.
// Which of it holds is a rule (byHandFirst in rules.js); here are its facts and its words.
//   The printer's own setup notes two of them and asks for them when it goes on: the head can stand in a dock
// with the motors off (a printer that knows the dock itself has no note of the setup for that), or the screws
// of the docks are tight.  A dock that was calibrated from here and given
// up is in the record of all screens (putIn), since the printer forgets that one
const homed = () => ['x', 'y'].every((k) => (s.p.toolhead?.homed_axes || '').includes(k));
const left = () => { const cal = s.p['gcode_macro CALIBRATE_PRINTER'], v = s.p.save_variables?.variables || {}; return Array.isArray(cal?.order) && cal.order.length ? v : {}; };
export const lostHome = () => !homed();
// The dock that the head may be in now.  A home has brought it out, except where the printer says otherwise
export const leftIn = () => toldIn() ?? (lostHome() ? putIn() : null);
// (the note of the setup: one that is left over from before the printer kept the dock itself is no word of now,
// and nothing takes it away any more)
export const asideNoted = () => !keepsDock() && !!left().calibrate_aside;
export const inDock = () => toldIn() !== null || (asideNoted() && lostHome());
// (Klipper says that X and Y are homed as soon as a home begins, and takes it back when that fails.  So it
// counts when it stays: with the printer at rest, or for longer than a home takes)
let homedAt = 0, homedIn = '';
export function homeDone() {
  if (homedIn !== session()) { homedIn = session(); homedAt = 0; }
  if (lostHome()) { homedAt = 0; return false; }
  if (!homedAt) { homedAt = performance.now(); setTimeout(() => set({}), 1600); }
  return performance.now() - homedAt > (atWork() ? 90000 : 1500);
}
// (as long as a print that is over is shown there, that button is behind it)
const resume = () => (['complete', 'cancelled', 'error'].includes(s.p.print_stats?.state) && !hostJob() ? 'Close the last print on the Home page, then tap Resume setup.' : 'Tap Resume setup on the Home page first.');
// (what is to be done by hand isn't said here while anything works, nor with a print scheduled: the questions and the pages that know whether there is time for it say it,
// see startsSoon)
const byHands = (x) => (macro('PRINT_AFTER').file || atWork() ? '' : ` ${x}`);
// (a label and a text can hold what the printer says itself, as of a lost nozzle: a page writes them with esc())
const HAND = {
  measuring: (n) => [`Dock ${n} is being calibrated`, `Dock ${n} is being calibrated. Finish or cancel that first.`],
  nozzle: () => [faultText(), `${faultText()}. Recover it first.`],
  dock: (n) => [`Printhead may be in dock ${n}`, `The printhead may be in dock ${n}.${byHands('Move it away from the dock first.')}`],
  setup: () => ['Printhead may be in a dock', `The printhead may be in a dock. ${resume()}`],
  screws: () => ['Dock screws are tight', `The dock screws are still tight. ${resume()}`],
  record: () => ['Check the printhead', `Couldn’t check whether the printhead was left in a dock.${byHands('Check the printhead first.')}`],
  tight: () => ['Dock screws are tight', `The dock screws are still tight from the calibration.${looseNow() ? ' Loosen them first.' : ''}`],
  unsure: () => ['Check the dock screws', `Couldn’t check whether the dock screws are still tight.${byHands('Check them first.')}`],
};
// Somebody is asked to look at the head, where no other page does that: a record that can not be read (looked:
// it was said at this screen since it was connected), or a dock that a question of the printer hides
let looked = '', loose = '';   // (loose: the same, of the screws)
export const headAsks = () => { const h = handFirst(false); return ['dock', 'record'].includes(h?.k) ? h : null; };
// The motors of X and Y, 'on', 'off' or 'unknown'.  With them on nobody has moved the head out of a dock
export const xy = () => motors(s.p.stepper_enable?.steppers);
export const headHeld = () => !!headAsks() && xy() === 'on';
// What asks somebody to put a hand to the head goes by what the printer says at that moment.  Its status comes by itself
// only when something changes: so a connection that has gone silent looks the same as a printer that stands still, and
// is taken for lost only after some seconds.  So it is asked again and again while such a page is open.  An answer
// counts for a moment, from when it was asked for, and one that was long on its way counts for nothing.
export const FRESH = 1500;
let heard = null, eye = 0, dull = 0;   // heard: { of, at, p }, the last answer
// (nor does any as long as something that was lost with the connection may still move the head, and nobody has read that)
const heardNow = () => (heard && heard.of === session() && steady() - heard.at < FRESH && !inDoubt() ? heard.p : null);
export async function askNow() {
  const of = session(), at = steady(), p = await statusNow({ indx_toolchanger: null, print_stats: ['state'], stepper_enable: ['steppers'], idle_timeout: ['state'], motion_report: ['live_velocity'], extruder: ['target'] }).catch(() => null), left = FRESH - (steady() - at);
  if (!p || of !== session() || left <= 0) return null;
  if (heard?.of === of && heard.at > at) return p;   // (a later question was answered first)
  heard = { of, at, p }; clearTimeout(dull); dull = setTimeout(() => set({}), left + 20); return p;   // (drawn when it is too old, too)
}
// (does it say that a command runs?  null: it doesn't say, and that is no word that none does)
export const runsCommand = (p) => (typeof p.idle_timeout?.state === 'string' ? p.idle_timeout.state === 'Printing' : null);
const factsOf = (p, prints) => { const v = p.motion_report?.live_velocity, tc = p.indx_toolchanger || {}; return { printing: p.print_stats?.state ? prints : null, waiting: tc.calibrating, busy: tc.busy, working: runsCommand(p), moves: Number.isFinite(v) ? Math.abs(v) > .01 : null, motors: motors(p.stepper_enable?.steppers) }; };
// Why nobody may put a hand to the head now, for dock n or for no dock ('': go on): the status and the last answer
// both have to say that it is fine.  sent: a command of this screen that is under way counts, too
// (free: for a hand that doesn't push the head, motors that are on are no matter)
export function handWhy(n, sent = false, free = false) {
  const p = heardNow(), at = { live: live(), fresh: !!p, ...(free ? { motors: 'off' } : {}) }, of = (x) => handStep(n, { ...x, ...at });
  return (sent && s.running > 0 ? 'moving' : '') || of(factsOf(s.p, occupied())) || of(factsOf(p || {}, ['printing', 'paused'].includes(p?.print_stats?.state) || !!p?.indx_toolchanger?.print_active || !!p?.indx_toolchanger?.host_print));
}
// The heater of the nozzle, for a hand that goes to the head: its target, 0 only when the status and the last answer both
// say so, null when one of them says nothing
export function heatNow() { const a = s.p.extruder?.target, b = heardNow()?.extruder?.target; return a > 0 ? a : b > 0 ? b : a === 0 && b === 0 ? 0 : null; }
// ... and the same for a hand that goes in where the motors may hold the head, in a pause of a print too: does it all
// stand still?
export function restWhy() {
  const p = heardNow(), of = (x, runs) => handStep(undefined, { ...factsOf(x, runs), live: live(), fresh: !!p, motors: 'off' });
  return of(s.p, s.p.print_stats?.state === 'printing' || (hostJob() && s.p.pause_resume?.is_paused !== true)) || of(p || {}, p?.print_stats?.state === 'printing');
}
// (by itself, and not by the drawings of the page, which come often or not at all.  still: is that page open?)
export function watchHand(still) {
  if (eye) return; let was = '', asks = 0;
  const ask = async () => { asks++; try { await Promise.all([askNow(), handDock() !== null && askWhose()]); } finally { asks--; } const now = `${handWhy()} ${restWhy()} ${heatNow()} ${heard?.p.indx_toolchanger?.calibrating} ${whose(handDock())}`; if (now !== was) { was = now; set({}); } };
  // (the next question doesn't wait for the answer: with a slow connection there would be a gap after each)
  const round = () => { if (!still()) { eye = 0; return; } eye = setTimeout(round, 500); if (asks < 3) ask(); };
  eye = setTimeout(round, 0);
}
// Whose step at a dock it is (whoseHand in rules.js): the note of all screens, and what was done here.  This page has a name
// for as long as it is open: it is kept nowhere, as a tab that is copied would take it along.
//   The note is as old as steady() says, the larger of what the two clocks of the device say: that can only turn the button off
// too early.  The wait after a take-over must not be too short, so it goes by the clock that nobody can set forward
const ME = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
let holds = null, noted = null, lapse = 0;   // holds: { dock, of, from, took, seen, lost }, begun or taken over (took, by performance.now()) here.  noted: { of, at, note }, the last answer
const young = (at) => steady() - at < FRESH;
export const handDock = () => { const step = s.p['gcode_macro CALIBRATE_PRINTER']?.step; return step && step !== 'none' ? 'setup' : s.p.indx_toolchanger?.calibrating ?? null; };
export function whose(dock) { const mine = holds?.dock === dock, fresh = !!noted && noted.of === session() && young(noted.at); return whoseHand({ dock, note: noted?.note, me: mine ? ME : null, fresh, since: mine && holds.took !== null ? performance.now() - holds.took : null }); }
export const handLost = (dock) => holds?.dock === dock && whose(dock) === 'theirs';
export async function askWhose() {
  const of = session(), at = steady(), r = await readHand(); if (!r.read || of !== session() || !young(at) || (noted?.of === of && noted.at > at)) return;
  if (holds && at < holds.from) return;   // (asked before this screen had it)
  // (it was gone from here, and is back: a take-over that the printer has kept late, after this page had said that it didn't.
  // Another screen may have a hand in there by now, so the wait begins then)
  if (holds && r.value?.by !== ME) holds.lost = true; else if (holds?.lost) Object.assign(holds, { took: performance.now(), lost: false });
  noted = { of, at, note: r.value }; clearTimeout(lapse); lapse = setTimeout(() => set({}), FRESH - (steady() - at) + 20);
}
// (took: over from another screen.  False: the printer didn't keep it, and all is as it was)
export async function takeHand(dock, took = true) { if (!(await keepHand({ dock, by: ME }))) return false; holds = { dock, of: session(), from: steady(), took: took ? performance.now() : null, seen: took, lost: false }; await askWhose(); set({}); return true; }
// (done with, once the printer has waited for that dock and does no longer.  The next one that waits can have been begun
// anywhere.  A connection that was lost on the way there ends nothing: the printer goes on to that dock.  When it is at rest
// after that and waits for none, it never got there)
export const dropHand = () => { holds = null; };
export function followHand() { if (!holds || !live()) return; if (handDock() === holds.dock) holds.seen = true; else if (holds.seen || (holds.of !== session() && !atWork())) holds = null; }
export const TAKE = 'Take over only if nobody else is at the printer, for example after this page was loaded again.';
export const WHOSE = { unread: 'Checking whether another screen is calibrating this dock.', theirs: 'This dock is being calibrated at another screen.', soon: 'Taking over. The other screen has to see that first.' };
acts.docktake = async (a) => {
  const dock = a === 'setup' ? a : +a; if (occupied()) return toast('Print in progress'); if (handDock() !== dock || whose(dock) !== 'theirs') return set({});
  if (!(await takeHand(dock))) toast('The printer didn’t save that. Nothing has changed. Try again.');
};
// What is said about it, and what a command that was not sent for it says
export const HANDS = {
  contact: 'The printer isn’t answering.', quiet: 'Waiting for the printer to say that it’s standing still.', print: 'Print in progress.', job: 'Couldn’t check whether a print is active.',
  other: 'The dock calibration changed.', moving: 'The printer is moving.', on: 'The X and Y motors are on.', motors: 'Couldn’t read whether the X and Y motors are off.',
};
// What the printer refuses can end with what a hand has to do at the head, for that moment ("The head may still be in dock 2.
// Push it straight out of the dock ..., then run INDX_DOCK_ASIDE").  Such a message is kept until somebody reads it, by then
// the head may move, and in a print a hand has nothing to do there but what the page itself says.  So every page shows kept
// words through this: that sentence only while the printer still waits for a hand and says that it stands still with its
// motors and the heater of its nozzle off, and at the screen whose hand it is.  What went wrong is always said, and so is what Dockside has put behind it, as the
// printer's words often end without a period.  (it goes by the direction, and not by the name of the command: "Dock 3 is
// being calibrated by hand. Run INDX_DOCK_ACCEPT or INDX_DOCK_ABORT first." asks for no hand)
const HANDWORK = /\bpush (it|the head)\b/i, STEP = /\s*(?:They're off now\.\s*)?\bpush (?:it|the head)\b[^.\n]*?(?:\bINDX_\w+(?: \([^)\n]*\))?\.?|\.|(?=\n|$))/gi;
export function messageOf(text) {
  if (!HANDWORK.test(text || '')) return text || '';
  const waits = () => live() && !occupied() && (toldIn() !== null || (s.p.indx_toolchanger?.calibrating ?? null) !== null), kept = () => [...s.errors.map((e) => e.text), s.prompt?.why, ui.flow?.note, ui.cal?.note].some((x) => HANDWORK.test(x || ''));
  if (waits()) watchHand(() => waits() && kept());
  return waits() && handWhy() === '' && heatNow() === 0 && (handDock() === null || !whose(handDock())) ? text : text.replace(STEP, '');
}
// (a dock that could not be measured leaves them on, and then nobody can move the head.  With a question of the
// printer open they stay on, and it says which: see turnOff)
// The last message on a page that shows it, with its heading
export const whyLast = (e = lastMessage(), cls = 'why') => (!e ? '' : `<p class="${cls}">${esc(headed(e))}${esc(messageOf(e.text))}</p>`);
export const MOTORS = 'Motors weren’t turned off';
acts.dockfree = async () => {
  if (occupied()) return toast('Print in progress');
  clearErrors();   // (tried again: what the last try said is over)
  const no = await turnOff('M400\nSET_STEPPER_ENABLE STEPPER=stepper_x ENABLE=0\nSET_STEPPER_ENABLE STEPPER=stepper_y ENABLE=0', { motors: true }); if (!no) return;
  if (no.runs) toast('Print in progress'); else addError(no.gone ? `${no.gone}${no.gone === LOST ? 'Try again. ' : ''}Check the motors before you touch the printhead.` : no.no || `Couldn’t check whether a print is active (${no.why}). Try again.`, MOTORS);
};
// Somebody says that the head is out of the dock.  A printer that keeps that itself has to be told, and can
// refuse it: another dock by now, or motors that are on
// (at: the dock that was named to who says so)
export async function headOut(at) {
  const n = toldIn() === null ? null : at ?? toldIn(), no = n !== null ? await quietly(`INDX_DOCK_ASIDE DOCK=${n}`) : null;
  // (it turns motors that were on off by itself, and what it says then ends with the command to type at a console.  What
  // is to be done by hand now the page below says, for as long as it is so: this message can stay for hours)
  if (no) { const on = /motors were on/i.test(no); addError(on ? 'The X and Y motors were on, so the printhead couldn’t be moved by hand. The printer turned them off. Nothing was confirmed.' : no, on ? 'Printhead not moved' : ''); return false; }
  notePut(null); if (n !== null) await renew(['indx_toolchanger']); return true;
}
acts.headclear = async () => { const h = headAsks(), o = ui.sheet; if (headHeld() || occupied()) return set({}); if (h && !atWork()) { looked = session(); if (h.k === 'dock') await headOut(); } if (ui.sheet === o) set({ sheet: null }); };
acts.headask = () => set({ sheet: { k: 'head' } });
// (another screen can have said it since: that is read as the question comes up)
acts.screwask = () => { set({ sheet: { k: 'screws' } }); syncPlate(); };
// Somebody says that the screws are loose: that is the only thing that takes the note away.  (not while a dock waits for
// the head, which is measured with tight ones, and not to a printer that moves: a hand has just been in there)
acts.loosened = async () => {
  const o = ui.sheet; if (occupied()) return toast('Print in progress'); if (atWork() || (s.p.indx_toolchanger?.calibrating ?? null) !== null) return set({});
  loose = session(); if (ui.sheet === o && o?.k === 'screws') set({ sheet: null });
  if (!tightNoted()) return; const of = loose, kept = await noteLoose(); if (session() !== of) return;   // (after a lost connection it is asked again, if need be)
  if (kept && tightNoted()) toast('Another screen is calibrating docks. The dock screws still count as tight.'); else if (!kept) addError('The printer didn’t save that the dock screws are loose. Dockside tries again. Until then, other screens still say that they’re tight.', 'Not saved yet');
};
// (said to the printer's own setup, it goes for this note, too)
let bySetup = '', rereads = 0;
export function followScrews() {
  const v = s.p.save_variables?.variables?.calibrate_screws; if (v) bySetup = session(); else if (v === 0 && bySetup === session()) { bySetup = ''; if (tightNoted()) noteLoose(); }
  // (nobody tells a screen that another one has said so: it reads the record now and then, for as long as it has the note)
  if (tightNoted() && !rereads) rereads = setTimeout(() => { rereads = 0; if (tightNoted() && live()) syncPlate(); }, 4000);
}
// tools: is one to be fetched or put away?  print: does a print start by it, now or later?  (In a print a lost nozzle has
// its own page, and nothing else starts.)  null, or { k, label, text }
export function handFirst(tools = true, print = false) {
  const at = s.p.indx_toolchanger?.calibrating ?? null, dock = putIn(), k = byHandFirst({ waiting: at, nozzle: !occupied() && !!fault(), print, dock, told: toldIn() !== null, homed: homeDone(), aside: asideNoted(), screws: !!left().calibrate_screws, tight: tightNoted(), tools, read: dockRead() || looked === session(), noted: noteRead() || [looked, loose].includes(session()) });
  if (!k) return null; const [label, text] = HAND[k](k === 'measuring' ? at : dock); return { k, label, text };
}
export const byHand = (tools = true, print = false) => handFirst(tools, print)?.label || '';
// The docks that are still to be measured: never so far, or picked for it at the screen that measures them
export const docksLeft = () => { const due = docksDue(); return (s.p.indx_toolchanger?.docks || []).map((d, i) => (d && !due.includes(i) ? -1 : i)).filter((i) => i >= 0); };
// (is it time to loosen the screws?  Not while anything works, and not before the last dock is measured.  But with a tool in the head
// none is measured any more: it has to be parked first, and for that they have to be loose.  With a print scheduled the question
// about the screws says it, as that one knows whether there is time for it: see startsSoon)
export const toolIn = () => ['tool', 'nozzle'].includes(headEmpty(s.p.indx_toolchanger));
export const looseNow = () => !atWork() && (toolIn() || !docksLeft().length) && !macro('PRINT_AFTER').file;
// May a hand go to the screws of the docks now?  '' yes, or why not, in the words of HANDS.  (watchHand has to run for it)
export const screwsWhy = () => handWhy(undefined, false, true) || (atWork() ? 'moving' : '');
// What no page asks for gets a question of its own: the head, or the screws of the docks
export const askHand = (k) => { if (['dock', 'record'].includes(k)) acts.headask(); else if (['tight', 'unsure'].includes(k)) acts.screwask(); else return false; return true; };
// (true: said, and nothing is sent.  Where no page asks for the head, the question comes up)
export const heldUp = (tools = true, print = false) => { const h = handFirst(tools, print); if (!h) return false; if (h.k === 'nozzle') acts.recover(); else if ((h.k === 'dock' && (toldIn() === null || ui.cal?.state === 'aside')) || !askHand(h.k)) toast(h.text); return true; };
// Why no dock can be measured now: a tool is in the head ('' none is, see headEmpty), and the button that puts it away.  (between two
// docks the screws are tight already.  What a hand has to do at them then, the question about them says: see screws in sheets.js)
const PARK = () => (tightNoted() ? 'It has to be parked before a dock is measured.' : 'Park it before you tighten the dock screws.');
const FULL = { tool: () => `T${held()} is in the printhead. ${PARK()}`, nozzle: () => `A nozzle that the printer can’t identify is in the printhead. ${PARK()}`, unread: () => 'Couldn’t read whether the printhead is empty.' };
export const headFull = () => FULL[headEmpty(s.p.indx_toolchanger)]?.() || '';
export const parkFirst = () => (held() >= 0 ? btn(`Park T${held()}`, 'park', { cls: 'primary', hold: true, tag: seen(held(), fault()), off: occupied() || waitsNow(), sub: 'Hold' }) : '');
// The tool that a paused print goes on with, as the printer noted it: -1 is an empty head.  null: it doesn't say (an
// older one never does, nor one that is paused with M25, or whose last tool change failed)
export const pausedWith = () => { const p = s.p.pause_resume; return p?.is_paused && s.p.print_stats?.state === 'paused' ? p.paused_tool ?? null : null; };
// ... when the head holds another one ('' when not).  The printer refuses to go on with that, unless its tools were mapped
// anew in the pause and that one does the work of it now.  Only the printer knows which work it had.  So it can be right
// where the print uses it: 'mapped' it is, as far as can be seen here, and 'likely' the wrong one if the print uses both
export function wrongTool() {
  const n = held(), due = pausedWith(), m = s.p.indx_tool_mapping; if (due === null || due < 0 || n < 0 || n === due) return '';
  const uses = m?.enabled ? m.gcode_to_tool || [] : []; return !uses.includes(n) ? 'sure' : uses.includes(due) ? 'likely' : 'mapped';
}
// A filament change of this pause that isn't done, by the printer's own rule (its M600, which goes on with it then).  What
// is left of one of an earlier pause, or of another print, is none: M600 would begin a new one, and take the filament out.
// waits: RESUME is refused before its end.  lost: its nozzle came off.  The printer fetches it by itself, an older one only when it is told to
// (changeOpen: its macro, also in a print that a computer sends.  That one doesn't go on from this screen)
export const changeOpen = () => { const m = macro('M600'), p = s.p.pause_resume || {}; return m.step && p.is_paused && m.pause >= 0 && m.pause === p.pause_count && m.job === s.p.indx_toolchanger?.job ? m : null; };
export function changeLeft() {
  const m = changeOpen(), p = s.p.pause_resume || {}, tc = s.p.indx_toolchanger || {}, n = held(), fetches = p.paused_tool !== undefined, last = m?.step === 'resuming';
  if (!m || s.p.print_stats?.state !== 'paused') return null;
  if (n >= 0 ? n !== m.tool : last || tc.state === 'unknown_nozzle') return null;
  if (last && !fetches) return null;   // (an older one doesn't ask its last question again)
  // (M600 goes on with it, or begins a new one if it is over by then: the filament would come out again.  So the
  // printer's own check of its buttons goes in front: the same change, step, pause and print, or it does nothing.  That
  // check wants the nozzle in the waste bin.  Where it is not, only the screen looks before it sends: see NEEDS.md)
  // (a newer one refuses to begin another one, wherever the nozzle is: looksFor)
  if (looksFor('change') && m.change > 0) return { tool: m.tool, step: m.step, change: m.change, lost: n < 0, waits: !last || s.p.indx_nozzle_cleaner?.in_cleaner !== false, script: `M600 TOOL=${m.tool} CHANGE=${m.change}${thisJob()}` };
  const same = n >= 0 && s.p.indx_nozzle_cleaner?.in_cleaner === true && s.cmds?.has('_PRINT_CHANGE_CHECK') ? `_PRINT_CHANGE_CHECK STEP=${m.step} PAUSE=${m.pause} JOB=${m.job}${m.change === undefined ? '' : ` CHANGE=${m.change}`}\n` : '';
  return { tool: m.tool, step: m.step, change: m.change, lost: n < 0, waits: !last || s.p.indx_nozzle_cleaner?.in_cleaner !== false, script: `${n < 0 && !fetches ? `SCREEN_PICK TOOL=${m.tool}\n` : ''}${same}M600 TOOL=${m.tool}` };
}
// (not while the printer is at work: that can be the change itself, and the print may go on before this command has its turn)
export const goOnBtn = (left, label = 'Continue change', cls = 'primary') => heatBtn(label, 'changeon', { cls, ico: 'filament', hold: true, tag: seen(job(), left.tool, left.step, left.change), off: atWork(), sub: 'Hold' });
export const cols = (n) => (n <= 4 ? 2 : n <= 6 ? 3 : 4);
export const swatch = (t, idle) => { const c = idle ? faded(t.color) : t.color; return t.empty ? 'class="sw none"' : `class="sw" style="background:${esc(c)};color:${ink(c)}"`; };

// A long press on a card starts a selection, and sweeping on over others
// takes them in
// (a spool's whole name has its vendor and its type in front: the card has room for the rest, which is the color)
const color$ = (t) => [t.vendor, t.type].reduce((n, x) => (x && n.toLowerCase().startsWith(`${x.toLowerCase()} `) ? n.slice(x.length).trim() || n : n), t.name);
export function toolCard(t, act, { on = false } = {}) {
  return `<button class="k ${t.active ? 'head' : ''} ${on ? 'on' : ''}" data-act="${act}" data-arg="${t.n}" ${act === 'sel' ? pressed(on) : ''} data-long="selfrom" data-sweep="1"><div ${swatch(t)}><b>${t.n}</b>${on ? `<i class="tick">${icon('check', 34)}</i>` : t.active ? '<i class="pill">Active</i>' : ''}</div>
    <div class="b"><strong>${t.empty ? 'Empty' : esc(t.type)}</strong><span>${t.empty ? (t.seen ? 'Filament in' : 'Tap to load') : esc(color$(t))}</span><span class="${t.stale ? 'w' : ''}">${t.stale ? 'Check offsets' : esc(t.nozzle)}</span></div></button>`;
}
// A bar to slide on.  Sent when the finger lifts, through acts['slide-<name>'].
// With a keyboard: the arrows, Home and End.
export function slider(name, label, value, { min = 0, max = 100, step = 5, unit = '%', zero = '', off = false } = {}) {
  const v = ui.slide?.name === name ? ui.slide.v : value, c = Math.min(max, Math.max(min, v)), says = v === 0 && zero ? zero : v + unit;
  return `<div class="slider ${off ? 'off' : ''}" role="slider" tabindex="${off ? -1 : 0}" aria-disabled="${!!off}" aria-label="${esc(label)}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${c}" aria-valuetext="${says}" data-slide="${name}" data-value="${value}" data-min="${min}" data-max="${max}" data-step="${step}" data-unit="${unit}" data-zero="${zero}" ${off ? 'data-off="1"' : ''} style="--v: ${(c - min) / (max - min)};"><span>${esc(label)}</span><output>${says}</output></div>`;
}
// By how much the screen is drawn smaller than its own pixels: the wide screen by --k, a narrow
// page by --kn (index.html sets both).  What a finger does is counted in the screen's own pixels.
export const scale = () => { const d = document.documentElement; return parseFloat(getComputedStyle(d).getPropertyValue(d.classList.contains('narrow') ? '--kn' : '--k')) || 1; };
export const head = (title, sub = '', right = '') => `<header><h1>${title}</h1><span class="sub">${sub}</span><div class="r">${right}</div></header>`;
export const back = (act = 'sheet', arg = '') => `<button class="back" data-act="${act}" data-arg="${esc(arg)}" aria-label="Back">${icon('back', 40)}</button>`;
