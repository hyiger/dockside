// Control: move, the extruder (feed.js), fans and light
import { s, gcode, chamberTill, forPrint, unread, motorsOff, readProfiles } from '../store.js';
import { ui, set, acts, icon, btn, slider, esc, printing, occupied, held, head, toast, fault, recover, radio, radios, seen, tabIs, tablist, heldBack, stepSays, waitsNow, stillMoves, onlyAlone, stepped, WAIT, heldUp, byHand, justAs } from '../ui.js';
import { AREA, bedSvg, placeOf } from './bed.js';
import { stale } from './sheets.js';
import { plateFirst } from './plate.js';
import { feedPage } from './feed.js';

// Nothing here knows a way past the docks and the waste bin.  Where the
// head is when a button is pressed is not known to this screen (a load
// that was stopped leaves it inside the bin), so these are macros of the
// printer's configuration (screen.cfg, see NEEDS.md).  A printer that does
// not have them refuses them, and nothing moves.
//   SCREEN_HOME             out of the bin if it is in it, then home
//   SCREEN_PICK TOOL=<n>    the same, then the tool change
//   SCREEN_PARK             the same, then the tool into its dock
//   SCREEN_MOVE X= Y= Z=    a move of so many mm, refused outside of AREA (bed.js)
const TABS = [['move', 'Move'], ['feed', 'Extruder'], ['air', 'Fans and light']];
// Where the nozzle is on the machine: what SCREEN_MOVE measures from and
// what the map shows.  A G92 or SET_GCODE_OFFSET moves gcode_position, not
// this.  Not known: nothing moves by the map or the arrows.
const pos = (i) => s.p.gcode_move?.position?.[i] ?? null;
const placed = (...i) => i.every((n) => typeof pos(n) === 'number');
const homed = (k) => (s.p.toolhead?.homed_axes || '').includes(k);

export function control() {
  return head('Control', fault() ? '' : occupied() ? 'Manual movement is disabled during a print' : heldBack() ? esc(s.p.display_status?.message || 'Working') : '', recover() + `<div class="tabs three" ${tablist('Control')}>${TABS.map(([k, l]) => `<button class="${ui.control === k ? 'on' : ''}" ${tabIs(ui.control === k)} data-act="ctab" data-arg="${k}">${l}</button>`).join('')}</div>`) + (ui.control === 'air' ? air() : ui.control === 'feed' ? feedPage() : move());
}
acts.ctab = (k) => { const feed = k === 'feed' && ui.control !== k; set({ control: k, ...(feed ? { hand: null } : {}) }); if (feed) readProfiles(); };
// (a flick sideways: the tab beside it)
export const tabBeside = (d) => TABS[Math.min(TABS.length - 1, Math.max(0, TABS.findIndex(([k]) => k === ui.control) + d))][0];
function move() {
  // (the arrows are tapped several times in a row: see waitsNow.  What another screen has begun holds back all of it)
  const step = occupied() || waitsNow(true), off = occupied() || waitsNow();
  const j = (ax, d, ico) => { const i = 'XYZ'.indexOf(ax), to = pos(i) + d * ui.step; return `<button class="jog ${ax}${d > 0 ? 'p' : 'm'}" data-act="jog" data-arg="${ax}${d}" ${step || !homed(ax.toLowerCase()) || !placed(i) || to < AREA[ax][0] || to > AREA[ax][1] ? 'disabled' : ''} aria-label="${ax === 'Z' ? `Bed ${d > 0 ? 'down' : 'up'}` : `${ax} ${d > 0 ? 'plus' : 'minus'}`}">${icon(ico, 48)}</button>`; };
  const all = ['x', 'y', 'z'].every(homed), live = s.p.motion_report?.live_position, xy = homed('x') && homed('y') && placed(0, 1);
  // Where the head is now, also in a print.  Without a home the numbers
  // mean nothing, so none is shown.
  const axis = (k, i) => `<div class="${homed(k) ? '' : 'lost'}"><b>${k.toUpperCase()}</b><strong>${homed(k) ? (live?.[i] ?? pos(i))?.toFixed(1) ?? '--' : '--'}</strong><span>${homed(k) ? icon('check', 26) + 'Homed' : icon('warn', 26) + 'Not homed'}</span></div>`;
  return `<div class="where">${axis('x', 0)}${axis('y', 1)}${axis('z', 2)}</div><div class="move">
   <div class="map ${xy && !step ? '' : 'still'}" ${xy && !step ? 'data-long="sendto"' : ''}>${bedSvg({ area: xy && !step, target: ui.aim })}<p>${occupied() ? 'Live printhead position' : heldBack() ? `<span class="w">${WAIT}</span>` : stepSays() || (xy ? 'Touch and hold to move the printhead here' : homed('x') && homed('y') ? 'Printhead position unknown' : 'Home the printer first')}</p></div>
   <div class="zpad">${j('Z', -1, 'up')}<b>Bed</b>${j('Z', 1, 'down')}</div>
   <div class="side"><div class="pad">${j('Y', 1, 'up')}${j('X', -1, 'left')}${btn('Home', 'home', { cls: 'homeb' + (all ? '' : ' primary'), hold: true, tag: seen(held(), fault()), off, sub: 'Hold' })}${j('X', 1, 'right')}${j('Y', -1, 'down')}</div>
   <div class="stepr"><div class="seg" ${radios('Step size (mm)')}>${[1, 10, 50].map((x) => `<button class="${ui.step === x ? 'on' : ''}" ${radio(ui.step === x)} data-act="step" data-arg="${x}">${x}</button>`).join('')}</div><button class="chip" data-act="motors" ${off ? 'disabled' : ''}>Motors off</button></div></div></div>`;
}
acts.step = (x) => set({ step: +x });
acts.jog = (a) => { if (occupied()) return toast('Print in progress'); if (heldUp(false) || stillMoves(true)) return; if (!placed('XYZ'.indexOf(a[0]))) return toast('Printhead position unknown'); const ax = a[0], d = +a.slice(1) * ui.step; stepped(gcode(`SCREEN_MOVE ${ax}=${d}`, onlyAlone(() => byHand(false), true))); };
// Long press on the map.  Only over the bed: a place outside is refused
// here, and has to be by the macro too.
acts.sendto = async (_, { x, y, el }) => {
  if (occupied()) return toast('Print in progress'); if (heldUp(false)) return;
  // (what is sent is how far it is from here to there: while the head is on its way "here" is another place)
  if (stillMoves()) return;
  if (!placed(0, 1)) return toast('Printhead position unknown');
  const t = placeOf(el, { x, y });
  if (t.x < AREA.X[0] || t.x > AREA.X[1] || t.y < AREA.Y[0] || t.y > AREA.Y[1]) return toast('Too close to the edge, docks, or waste bin');
  set({ aim: t });
  // (another screen can have moved it since: the same distance from there is another place)
  const from = [pos(0), pos(1)], still = (st) => unread(st, 'gcode_move') || (waitsNow(false, true) ? WAIT : from.every((v, i) => placed(i) && Math.abs(pos(i) - v) < .05) || 'The printhead has moved meanwhile.');
  await gcode(`SCREEN_MOVE X=${(t.x - from[0]).toFixed(1)} Y=${(t.y - from[1]).toFixed(1)}`, still, { ask: true });
  set({ aim: null });
};
const home = () => (occupied() ? toast('Print in progress') : heldUp(held() < 0) ? null : gcode('SCREEN_HOME', onlyAlone(() => byHand(held() < 0))));   // (Z is homed with a nozzle: an empty head fetches one)
acts.home = () => (occupied() || heldUp(held() < 0) ? home() : stillMoves() || plateFirst(home) ? null : home());
acts.motors = () => (occupied() ? toast('Print in progress') : stillMoves() ? null : gcode(motorsOff('M84'), onlyAlone(() => '')));
acts.park = () => (occupied() ? toast('Print in progress') : heldUp() || stillMoves() ? null : gcode('SCREEN_PARK', onlyAlone()));
acts.pickup = (n) => { set({ sheet: null }); if (occupied()) return toast('Print in progress'); if (heldUp() || stillMoves()) return; gcode(`SCREEN_PICK TOOL=${n}`, onlyAlone()); };

const lit = () => (s.p['led chamber_light']?.color_data?.[0]?.[3] || 0) * 100;
const CHAMBER_FANS = 'fan_generic chamber_fans', FILTER = 'fan_generic filtration_fan';
function air() {
  const v = (key) => Math.round((s.p[key]?.speed || 0) * 100), want = s.p.chamber_cooling?.target, auto = want != null;   // (with a target the printer sets them itself, once a second)
  // (and with a chamber that is too hot or can't be read it holds them at full speed, also those of a target.  What they are set to meanwhile they get only afterwards)
  const has = (key) => !s.have || s.have.has(key), list = s.p.chamber_protection?.held_fans, holds = (key) => Array.isArray(list) && list.includes(key), full = [[CHAMBER_FANS, 'the chamber fans'], [FILTER, 'the air filter']].filter(([k]) => has(k) && holds(k)).map(([, x]) => x).join(' and ');
  return `<div class="air">${slider('fan', 'Part cooling', v('fan'), { zero: 'Off' })}${slider('chamber', auto ? 'Chamber fans (automatic)' : 'Chamber fans', v(CHAMBER_FANS), { zero: 'Off', off: auto || holds(CHAMBER_FANS) })}${!has(FILTER) ? '' : slider('filter', 'Air filter', v(FILTER), { zero: 'Off', off: holds(FILTER) })}${slider('light', 'Chamber light', Math.round(lit()), { zero: 'Off' })}</div><p class="tip">Drag anywhere on a slider or tap to adjust it by one step.${full ? ` The printer holds ${full} at full speed until ${chamberTill()}.` : auto ? ` The print asks for a chamber of ${Math.round(want)} °C, so the printer controls the chamber fans.` : ''}</p>`;
}
// (from here and from Adjust, for the print that runs or for the time without one.  A print that a computer sends has no
// Adjust: this page is there in all of them)
acts['slide-fan'] = (v) => (stale() ? false : forPrint(`M106 S${Math.round(v * 2.55)}`, () => true, { other: justAs('changed the part cooling', 'Check it on the Control page, under Fans and light.') }));
acts['slide-chamber'] = (v) => gcode(`SET_FAN_SPEED FAN=chamber_fans SPEED=${v / 100}`);
acts['slide-filter'] = (v) => gcode(`SET_FAN_SPEED FAN=filtration_fan SPEED=${v / 100}`);
acts['slide-light'] = (v) => gcode(`SET_LED LED=chamber_light WHITE=${v / 100}`);
