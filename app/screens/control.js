// Control: move, heat, tools, fans and light
import { s, gcode } from '../store.js';
import { ui, set, acts, icon, btn, esc, deg, tools, tool, held, printing, cols, toolCard, head, toast } from '../ui.js';
import { temps } from './home.js';

// Nothing here knows a way past the docks and the waste bin.  Where the
// head is when a button is pressed is not known to this screen (a load
// that was stopped leaves it inside the bin), so these are macros of the
// printer's configuration.  They do not exist yet (see NEEDS.md): until
// then the printer refuses them, and nothing moves.
//   SCREEN_HOME             out of the bin if it is in it, then home
//   SCREEN_PICK TOOL=<n>    the same, then the tool change
//   SCREEN_PARK             the same, then the tool into its dock
//   SCREEN_MOVE X= Y= Z=    a move of so many mm, refused near the edge
const TABS = [['move', 'Move'], ['heat', 'Heat'], ['tools', 'Tools'], ['air', 'Fans and light']];
// Where the buttons may send the head: over the bed, away from the docks
// in front of it and from the waste bin beside it.
export const AREA = { X: [5, 245], Y: [10, 200], Z: [2, 265] };
const pos = (i) => s.p.gcode_move?.gcode_position?.[i] ?? 0;
const homed = (k) => (s.p.toolhead?.homed_axes || '').includes(k);

export function control() {
  const off = printing() || s.running > 0, page = { move, heat, tools: pick, air }[ui.control];
  return head('Control', printing() ? 'Locked while a print runs' : s.running ? esc(s.p.display_status?.message || 'Working') : '', '') + `<div class="tabs">${TABS.map(([k, l]) => `<button class="${ui.control === k ? 'on' : ''}" data-act="ctab" data-arg="${k}">${l}</button>`).join('')}</div>${page(off)}`;
}
acts.ctab = (k) => set({ control: k });
function move(off) {
  const j = (ax, d, ico) => { const i = 'XYZ'.indexOf(ax), to = pos(i) + d * ui.step; return `<button class="jog ${ax}${d > 0 ? 'p' : 'm'}" data-act="jog" data-arg="${ax}${d}" ${off || !homed(ax.toLowerCase()) || to < AREA[ax][0] || to > AREA[ax][1] ? 'disabled' : ''} aria-label="${ax} ${d > 0 ? 'plus' : 'minus'}">${icon(ico, 48)}</button>`; };
  const all = ['x', 'y', 'z'].every(homed), live = s.p.motion_report?.live_position;
  // Where the head is now, also in a print.  Without a home the numbers
  // mean nothing, so none is shown.
  const axis = (k, i, what) => `<div class="${homed(k) ? '' : 'lost'}"><b>${k.toUpperCase()}</b><strong>${homed(k) ? (live?.[i] ?? pos(i)).toFixed(1) : '--'}</strong><span>${homed(k) ? icon('check', 26) + 'Homed' : icon('warn', 26) + 'Not homed'}</span></div>`;
  return `<div class="where">${axis('x', 0)}${axis('y', 1)}${axis('z', 2)}</div><div class="move"><div class="pad">${j('Y', 1, 'up')}${j('X', -1, 'left')}${btn('Home', 'home', { cls: 'homeb' + (all ? '' : ' primary'), hold: true, off, sub: 'Hold' })}${j('X', 1, 'right')}${j('Y', -1, 'down')}</div>
   <div class="zpad">${j('Z', -1, 'up')}<b>Bed</b>${j('Z', 1, 'down')}</div>
   <div class="side"><h2>Step, mm</h2><div class="seg">${[1, 10, 50].map((x) => `<button class="${ui.step === x ? 'on' : ''}" data-act="step" data-arg="${x}">${x}</button>`).join('')}</div><p>${printing() ? 'Moving by hand is locked while a print runs.' : all ? 'The buttons stay over the bed, away from the docks and the bin.' : 'The printer does not know where the head is. Home it first.'}</p>${btn('Motors off', 'motors', { off })}</div></div>`;
}
acts.step = (x) => set({ step: +x });
acts.jog = (a) => { const ax = a[0], d = +a.slice(1) * ui.step; gcode(`SCREEN_MOVE ${ax}=${d}`); };
acts.home = () => gcode('SCREEN_HOME');
acts.motors = () => gcode('M84');
function heat(off) {
  const b = (l, n, bed) => btn(l, 'preheat', { arg: `${n},${bed}`, hold: true, off, sub: `${n}° and ${bed}°` });
  return `<div class="heat">${temps('wide')}<h2>Warm up nozzle and bed, hold to start</h2><div class="grid4">${b('PLA', 215, 60)}${b('PETG', 240, 85)}${b('ASA', 260, 105)}${b('TPU', 230, 50)}</div><div class="acts two"><i></i>${btn('All heaters off', 'cool', { off })}</div></div>`;
}
acts.preheat = (a) => { const [n, b] = a.split(','); gcode((held() >= 0 ? `M104 S${n}\n` : '') + `M140 S${b}`); };
acts.cool = () => gcode('TURN_OFF_HEATERS');
function pick(off) {
  const list = tools(), n = held();
  return `<div class="pick"><div class="tools c${cols(list.length)}">${list.map((t) => toolCard(t, 'tool')).join('')}</div><div class="side"><h2>${n >= 0 ? `T${n} is in the head` : 'The head is empty'}</h2><p>Tap a tool to pick it up.</p>${btn('Put it away', 'park', { hold: true, off: off || n < 0, sub: 'Hold' })}${btn('Nozzle types', 'sheet', { arg: 'nozzles' })}</div></div>`;
}
acts.park = () => gcode('SCREEN_PARK');
acts.pickup = (n) => { set({ sheet: null }); gcode(`SCREEN_PICK TOOL=${n}`); };
function air(off) {
  const fan = (l, key, cmd) => { const v = Math.round((s.p[key]?.speed || 0) * 100); return `<div class="fan"><span>${icon('fan', 36)}${l}<b>${v ? v + '%' : 'off'}</b></span><div class="seg">${[0, 30, 60, 100].map((x) => `<button class="${Math.abs(v - x) < 8 ? 'on' : ''}" data-act="fan" data-arg="${esc(cmd(x))}">${x || 'Off'}</button>`).join('')}</div></div>`; };
  const l = (s.p['led chamber_light']?.color_data?.[0]?.[3] || 0) > 0;
  return `<div class="air">${fan('Part cooling', 'fan', (x) => `M106 S${Math.round(x * 2.55)}`)}${fan('Chamber fans', 'fan_generic chamber_fans', (x) => `SET_FAN_SPEED FAN=chamber_fans SPEED=${x / 100}`)}${fan('Air filter', 'fan_generic filtration_fan', (x) => `SET_FAN_SPEED FAN=filtration_fan SPEED=${x / 100}`)}
   <div class="fan"><span>${icon('light', 36)}Chamber light<b>${l ? 'on' : 'off'}</b></span><div class="seg"><button class="${l ? '' : 'on'}" data-act="light">Off</button><button class="${l ? 'on' : ''}" data-act="light">On</button></div></div></div>`;
}
acts.fan = (g) => gcode(g);
