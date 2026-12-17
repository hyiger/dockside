// What the printer sees: nothing here can be changed.  Opened from Care,
// and from a fault, where it lies over the question until one goes back.
//
// Three ways not to know are told apart: the printer has no such reading
// (its object is not there), it has one but says nothing now, and all of
// it is old because the printer is not there any more.
import { s } from '../store.js';
import { ui, set, acts, icon, esc, deg, tools, held, back, cols, fault, ink, clock } from '../ui.js';

export const haveReadings = () => Object.keys(s.p).length > 0;
// The fault that it was opened from: another one ends it
export const trouble$ = () => [fault() || '', s.errors.at(-1)?.at || ''].join('|');
acts.readings = () => set({ readings: { from: trouble$() }, sheet: null });
acts.unread = () => set({ readings: null });

const has = (o) => !!s.p[o] && (!s.have || s.have.has(o));
const NONE = ['Not reported by this printer', 'no'], NOW = ['No reading now', 'no'];
// one reading: the object it comes from, its value, and how to say it
const read = (object, v, say) => (!has(object) ? NONE : v == null ? NOW : say(v));
const row = (label, [text, cls = '']) => `<div class="rd"><span>${label}</span><b class="${cls}">${cls === 'w' ? icon('warn', 24) : cls === 'good' ? icon('check', 24) : ''}${esc(text)}</b></div>`;

const DOCK = { has_filament: ['Filament', 'good'], no_filament: ['Empty', ''], not_calibrated: ['Not set', 'w'], disconnected: ['No sensor', 'w'] };
function dock(t) {
  const f = has('indx_filament_sensors') && s.p.indx_filament_sensors, st = f?.sensors?.[t.n];
  const [text, cls] = !f ? ['Not reported', 'no'] : DOCK[st] || (st == null ? ['No reading', 'no'] : [st, 'w']);
  // what is written down for the tool, where the sensor says otherwise
  const odd = st === 'has_filament' && t.empty ? 'set as empty' : st === 'no_filament' && !t.empty ? `set as ${t.type}` : t.active ? 'in head' : '';
  return `<div class="dk"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span><strong class="${cls}">${esc(text)}</strong><small class="${/^set/.test(odd) ? 'w' : ''}">${esc(odd)}</small></span></div>`;
}
const fan = (label, object, rpm, f = s.p[object]) => row(label, !has(object) ? NONE : rpm == null ? (f?.speed != null ? [`${Math.round(f.speed * 100)}% set, speed not measured`, ''] : NOW) : [`${Math.round(rpm)} rpm`, rpm === 0 && f?.speed > 0 ? 'w' : '']);

export function readings(dead) {
  const h = s.p.indx_head || {}, tc = s.p.indx_toolchanger || {}, n = held(), list = tools(), at = s.p.toolhead?.homed_axes, pos = s.p.motion_report?.live_position;
  const axis = (k, i) => row(k.toUpperCase(), read('toolhead', at, (a) => (a.includes(k) ? [pos?.[i] != null ? `Homed, at ${pos[i].toFixed(1)}` : 'Homed', 'good'] : ['Not homed', 'w'])));
  const h2 = (t) => `<h2>${t}${dead ? '<em>not live</em>' : ''}</h2>`;
  return `<header>${back('unread')}<h1>What the printer sees</h1><span class="sub">${dead ? '' : 'Live'}</span><div class="r">${!dead && fault() ? `<button class="chip alarm" data-act="recover">${icon('warn', 30)}Recover nozzle</button>` : ''}</div></header>
   ${dead ? `<p class="stale">${icon('warn', 30)}<span>${s.link !== 'up' ? 'No connection' : s.klippy === 'ready' ? 'The printer has not said yet what it does' : 'The printer has stopped'}. These are the last readings, from ${s.at ? `${clock(new Date(s.at))}:${String(new Date(s.at).getSeconds()).padStart(2, '0')}` : 'before'}. None of them is live.</span></p>` : ''}
   <div class="see ${dead ? 'old' : ''}"><div class="card">${h2('Filament sensors')}<div class="dks c${cols(list.length)}">${list.map(dock).join('')}</div>
     ${h2('Head and door')}
     ${row('Nozzle in the head', read('indx_head', h.nozzle_present, (v) => (v === 'present' ? ['Yes', ''] : v === 'absent' ? ['No', n >= 0 ? 'w' : ''] : ['Not sure', 'w'])))}
     ${row('Active tool', read('indx_toolchanger', tc.tool, (v) => (tc.state === 'unknown_nozzle' ? ['Not known', 'w'] : [v >= 0 ? `T${v}` : 'None', ''])))}
     ${row('Door', read('gcode_button door', s.p['gcode_button door']?.state, (v) => (v === 'PRESSED' ? ['Closed', 'good'] : ['Open', 'w'])))}</div>
    <div class="card">${h2('Axes')}${axis('x', 0)}${axis('y', 1)}${axis('z', 2)}
     ${h2('Fans')}${row('Nozzle cooler', read('indx_head', h.heatbreak_fan_rpm, (v) => (h.heatbreak_fan_ok === false ? ['Stuck', 'w'] : [`${Math.round(v)} rpm`, ''])))}
     ${fan('Part cooling', has('fan') ? 'fan' : 'indx_head', h.print_fan_rpm ?? s.p.fan?.rpm, s.p.fan)}${fan('Docks', 'fan_generic dock_fan', s.p['fan_generic dock_fan']?.rpm)}${fan('Chamber', 'fan_generic chamber_fans', s.p['fan_generic chamber_fans']?.rpm)}${fan('Air filter', 'fan_generic filtration_fan', s.p['fan_generic filtration_fan']?.rpm)}</div></div>`;
}
