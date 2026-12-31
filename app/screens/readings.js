// What the printer sees: nothing here can be changed.  Opened from Care,
// and from a fault, where it lies over the question until one goes back.
//
// Three ways not to know are told apart: the printer has no such reading
// (its object is not there), it has one but says nothing now, and all of
// it is old because the printer is not there any more.
import { s, steady, inDoubt } from '../store.js';
import { ui, set, acts, icon, esc, deg, tools, held, back, cols, fault, recoverText, ink, clock, tabIs, tablist } from '../ui.js';
import { heatPage } from './heat.js';
import { boardSays, BOARD } from '../rules.js';

export const haveReadings = () => Object.keys(s.p).length > 0;
// The fault that it was opened from: another one ends it
export const trouble$ = () => [fault() || '', s.errors.at(-1)?.at || ''].join('|');
acts.readings = (tab) => set({ readings: { from: trouble$(), tab: tab === 'heat' ? 'heat' : '' }, sheet: null });
acts.rtab = (tab) => ui.readings && set({ readings: { ...ui.readings, tab } });
acts.unread = () => set({ readings: null });

const has = (o) => !!s.p[o] && (!s.have || s.have.has(o));
const NONE = ['Not reported by this printer', 'no'], NOW = ['No current reading', 'no'];
// one reading: the object it comes from, its value, and how to say it
const read = (object, v, say) => (!has(object) ? NONE : v == null ? NOW : say(v));
const row = (label, [text, cls = '']) => `<div class="rd"><span>${label}</span><b class="${cls}">${cls === 'w' ? icon('warn', 24) : cls === 'good' ? icon('check', 24) : ''}${esc(text)}</b></div>`;

const DOCK = { has_filament: ['Filament detected', 'good'], no_filament: ['Empty', ''], not_calibrated: ['Uncalibrated', 'w'], disconnected: ['Disconnected', 'w'] };
// (what one board has read of all of them: it can have stopped answering, or have been read only when Klipper
// started.  What is there then is of another time, and is said as that)
const WAS = { has_filament: 'filament', no_filament: 'empty' };
function dock(t) {
  const f = has('indx_filament_sensors') && s.p.indx_filament_sensors, st = f?.sensors?.[t.n], of = f ? boardSays(f.state) : 'now';
  if (of !== 'now' && WAS[st]) return `<div class="dk"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span><strong class="no">${of === 'last' ? 'Last' : 'At start'}: ${WAS[st]}</strong><small>${t.active ? 'in printhead' : ''}</small></span></div>`;
  const [text, cls] = !f ? ['Not reported', 'no'] : DOCK[st] || (st == null ? ['No reading', 'no'] : [st, 'w']);
  // what is written down for the tool, where the sensor says otherwise
  // (a mismatch is a warning; that the tool is in the printhead is not)
  const clash = (st === 'has_filament' && t.empty) || (st === 'no_filament' && !t.empty);
  const odd = st === 'has_filament' && t.empty ? 'marked empty' : st === 'no_filament' && !t.empty ? `recorded as ${t.type}` : t.active ? 'in printhead' : '';
  return `<div class="dk"><b class="num" style="background:${esc(t.color || '#22363e')};color:${ink(t.color || '#22363e')}">${t.n}</b><span><strong class="${cls}">${esc(text)}</strong><small class="${clash ? 'w' : ''}">${esc(odd)}</small></span></div>`;
}
const fan = (label, object, rpm, f = s.p[object]) => row(label, !has(object) ? NONE : rpm == null ? (f?.speed != null ? [`Set to ${Math.round(f.speed * 100)}%. RPM unavailable.`, ''] : NOW) : [`${Math.round(rpm)} rpm`, rpm === 0 && f?.speed > 0 ? 'w' : '']);

// Live is what has come in these three seconds: the printer says something several times in each.  A link that has gone quiet is
// known to be lost only much later, and until then nothing else draws this page
const QUIET = 3000; let look = null;
const fresh = () => { clearTimeout(look); look = setTimeout(() => ui.readings && set({}), QUIET + 100); const old = steady() - s.at; return old < QUIET ? 'Live' : `Last reading ${Math.round(old / 1000)} s ago`; };
// (the time of the day that was, by the clock as it is now)
const readAt = () => new Date(Date.now() - (steady() - s.at));
export function readings(dead) {
  const h = s.p.indx_head || {}, tc = s.p.indx_toolchanger || {}, n = held(), list = tools(), at = s.p.toolhead?.homed_axes, pos = s.p.motion_report?.live_position;
  const axis = (k, i) => row(k.toUpperCase(), read('toolhead', at, (a) => (a.includes(k) ? [pos?.[i] != null ? `Homed at ${pos[i].toFixed(1)}` : 'Homed', 'good'] : ['Not homed', 'w'])));
  const h2 = (t) => `<h2>${t}${dead ? '<em>last known</em>' : ''}</h2>`;
  return `<header>${back('unread')}<h1>Printer readings</h1><span class="sub">${dead ? '' : fresh()}</span><div class="r">${!dead && fault() ? `<button class="chip alarm" data-act="recover">${icon('warn', 30)}${recoverText()}</button>` : ''}<div class="tabs lib" ${tablist('Printer readings')}>${[['', 'Sensors'], ['heat', 'Temperatures']].map(([k, l]) => `<button class="${(ui.readings.tab || '') === k ? 'on' : ''}" ${tabIs((ui.readings.tab || '') === k)} data-act="rtab" data-arg="${k}">${l}</button>`).join('')}</div></div></header>
   ${dead ? `<p class="stale">${icon('warn', 30)}<span>${s.link !== 'up' ? 'No connection' : s.klippy === 'ready' ? 'Waiting for printer status' : 'Printer stopped'}. Readings are from ${s.at ? `${clock(readAt())}:${String(readAt().getSeconds()).padStart(2, '0')}` : 'before'} and may be out of date.${s.link !== 'up' && inDoubt() ? ` ${inDoubt().title}. It may still do this: ${esc(inDoubt().names.join(', '))}.` : ''}</span></p>` : ''}
   ${ui.readings.tab === 'heat' ? heatPage(dead) : `<div class="see ${dead ? 'old' : ''}"><div class="card">${h2('Filament sensors')}${!dead && has('indx_filament_sensors') && BOARD[boardSays(s.p.indx_filament_sensors.state)] ? `<p class="w err">${icon('warn', 26)}<span>${BOARD[boardSays(s.p.indx_filament_sensors.state)]}</span></p>` : ''}<div class="dks c${cols(list.length)}">${list.map(dock).join('')}</div>
     ${h2('Printhead and door')}
     ${row('Nozzle in printhead', read('indx_head', h.nozzle_present, (v) => (v === 'present' ? ['Yes', ''] : v === 'absent' ? ['No', n >= 0 ? 'w' : ''] : ['Unknown', 'w'])))}
     ${row('Active tool', read('indx_toolchanger', tc.tool, (v) => (tc.state === 'unknown_nozzle' ? ['Unknown', 'w'] : [v >= 0 ? `T${v}` : 'None', ''])))}
     ${row('Door', read('gcode_button door', s.p['gcode_button door']?.state, (v) => (v === 'PRESSED' ? ['Closed', 'good'] : ['Open', 'w'])))}</div>
    <div class="card">${h2('Axes')}${axis('x', 0)}${axis('y', 1)}${axis('z', 2)}
     ${h2('Fans')}${row('Heat break fan', read('indx_head', h.heatbreak_fan_rpm, (v) => (h.heatbreak_fan_ok === false ? ['Fan fault', 'w'] : [`${Math.round(v)} rpm`, ''])))}
     ${fan('Part cooling', has('fan') ? 'fan' : 'indx_head', h.print_fan_rpm ?? s.p.fan?.rpm, s.p.fan)}${fan('Docks', 'fan_generic dock_fan', s.p['fan_generic dock_fan']?.rpm)}${fan('Chamber', 'fan_generic chamber_fans', s.p['fan_generic chamber_fans']?.rpm)}${fan('Air filter', 'fan_generic filtration_fan', s.p['fan_generic filtration_fan']?.rpm)}</div></div>`}`;
}
