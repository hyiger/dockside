// Sheets: what opens over a page, and closes again
import { s, gcode, rpc } from '../store.js';
import { ui, set, acts, icon, btn, slider, esc, deg, tools, tool, held, printing, fname } from '../ui.js';
import { openPicker } from './filament.js';
import { startFlow } from './flow.js';
import { binFill } from './care.js';

acts.sheet = (k) => set({ sheet: k ? { k } : null });
const box = (title, body, foot, cls = '') => `<div class="veil" data-act="sheet"><section class="dlg ${cls}" data-act="none" data-drag="1"><i class="grab"></i><h2>${title}<button class="x" data-act="sheet" aria-label="Close">${icon('close', 36)}</button></h2>${body}${foot ? `<div class="acts">${foot}</div>` : ''}</section></div>`;
acts.none = () => {};

const SHEETS = {
  confirm: (o) => box(esc(o.title), `<p>${esc(o.text)}</p>`, btn(o.no || 'Back', 'sheet') + btn(o.yes, 'yes', { cls: 'bad' })),
  // Everything about one tool
  tool: ({ tool: n }) => {
    const t = tool(n), off = printing() || s.running > 0, fil = (label, k, o = {}) => btn(label, 'tfil', { arg: `${k},${n}`, off, ...o });
    const move = btn(t.active ? 'Put away' : 'Pick up', t.active ? 'tpark' : 'pickup', { arg: n, hold: true, off, sub: 'Hold' });
    return box(`Tool ${n}<em>${t.active ? 'In the head' : 'In its dock'}</em>`, `<div class="tinfo"><div class="big ${t.empty ? 'none' : ''}" style="${t.empty ? '' : `background:${esc(t.color)}`}"></div>
      <div class="rows"><div class="trow"><span>Filament</span><b>${t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}`}</b></div>
      <button class="trow" data-act="nzone" data-arg="${n}" ${off ? 'disabled' : ''}><span>Nozzle</span><b>${esc(t.nozzle)}</b>${icon('right', 30)}</button>
      <button class="trow" data-act="sheet" data-arg="measure" ${off ? 'disabled' : ''}><span>Offsets</span><b class="${t.stale ? 'w' : ''}">${t.stale ? 'Not measured' : 'Measured'}</b>${icon('right', 30)}</button></div></div>${printing() ? '<p>A print is running. Change the filament of the tool that prints on the print page.</p>' : ''}`,
      printing() ? '' : t.empty ? fil('Load', 'load', { cls: 'primary' }) + move : fil('Change', 'change', { cls: 'primary' }) + fil('Unload', 'unload') + fil('Purge', 'purge') + move);
  },
  heat: ({ nozzle, bed }) => {
    const n = held(), sets = [['Off', 0, 0], ['PLA', 215, 60], ['PETG', 240, 85], ['TPU', 230, 50], ['ASA', 260, 105]], on = (n >= 0 && nozzle > 0) || bed > 0;
    return box('Temperatures', `<div class="group">${sets.map(([l, a, b]) => btn(l, 'hset', { arg: `${a},${b}`, cls: (n < 0 || a === nozzle) && b === bed ? 'on' : '' })).join('')}</div>${slider('nozzle', n >= 0 ? `Nozzle T${n}, now ${deg(s.p.extruder?.temperature)}` : 'Nozzle: no tool in the head', n >= 0 ? nozzle : 0, { max: 290, unit: '°', zero: 'Off', off: n < 0 })}${slider('bed', `Bed, now ${deg(s.p.heater_bed?.temperature)}`, bed, { max: 120, unit: '°', zero: 'Off' })}`,
      btn('Back', 'sheet') + btn(on ? 'Set' : 'Turn off', 'hgo', { cls: 'primary', hold: on, sub: on ? 'Hold' : '' }));
  },
  adjust: () => {
    const g = s.p.gcode_move || {}, sp = Math.round(g.speed_factor * 100), fl = Math.round(g.extrude_factor * 100), row = (bar, act, on) => `<div class="arow">${bar}${btn('100%', act, { arg: 100, off: on })}</div>`;
    return box('Adjust this print', row(slider('speed', 'Speed', sp, { min: 50, max: 150 }), 'slide-speed', sp === 100) + row(slider('flow', 'Flow', fl, { min: 80, max: 120, step: 1 }), 'slide-flow', fl === 100) + slider('fan', 'Cooling', Math.round((s.p.fan?.speed || 0) * 100), { zero: 'Off' }), btn('Done', 'sheet', { cls: 'primary' }), 'wide');
  },
  fmenu: ({ file }) => box(fname(file), '', btn('Open', 'fopen', { arg: file, cls: 'primary', ico: 'play' }) + btn('Start later', 'later', { arg: file, ico: 'clock', off: printing() }) + btn('Delete', 'del', { arg: file, cls: 'bad', ico: 'trash', off: printing() && s.p.print_stats.filename === file })),
  m600: ({ tool: n }) => { const t = tool(n); return box(`Change the filament of tool ${n}?`, `<p>The print pauses. The old filament is unloaded over the waste bin, you swap it by hand, and the print goes on where it stopped.</p><p>The tool keeps its material, ${esc(t.type || 'PLA')}.</p>`, btn('Keep printing', 'sheet') + btn('Change filament', 'm600go', { arg: n, cls: 'primary', hold: true, sub: 'Hold to start' })); },
  later: ({ file }) => box('Start later', `<p>${fname(file)} starts by itself if the printer is free then. Have the bed clear before you leave.</p><div class="group">${[1, 2, 4, 6, 8, 12].map((h) => btn(`${h} h`, 'laterrun', { arg: h })).join('')}</div>`, btn('Back', 'sheet')),
  nzone: ({ n }) => { const z = tool(n).noz; return box(`Nozzle of tool ${n}`, `<p>It has ${esc(tool(n).nozzle)}. With another nozzle its offsets have to be measured again.</p><div class="group g6">${[[.25, 0], [.4, 0], [.4, 1], [.6, 0], [.6, 1], [.8, 0]].map(([d, h]) => btn(`${d}${h ? ' HF' : ''}`, 'nzset', { arg: `${n},${d},${h}`, cls: z.diameter === d && !!z.high_flow === !!h ? 'on' : '' })).join('')}</div>`, btn('Back', 'tool', { arg: n })); },
  measure: () => { const st = tools().filter((t) => t.stale), off = printing() || s.running > 0; return box('Measure the tool offsets', `<p>Each tool is cleaned, then touched on the sensor and on the bed, about 3 minutes a tool. The bed has to be empty.</p><p>${st.length ? `Not measured since the nozzle changed: T${st.map((t) => t.n).join(', T')}.` : 'All tools are measured with the nozzle they have.'}</p>`, btn('Measure all', 'measurerun', { arg: 'all', hold: true, off, sub: 'Hold' }) + btn(st.length ? `Measure T${st.map((t) => t.n).join(', T')}` : 'Nothing to do', 'measurerun', { cls: 'primary', hold: true, off: off || !st.length, sub: 'Hold' })); },
  measuring: () => box('Measuring', `<p class="lead">${esc(s.p.display_status?.message || 'Getting ready')}</p><p>Keep your hands out of the printer. STOP at the left stops everything.</p>`),
  measured: () => box('The offsets are measured', '<p>Saving them starts Klipper again, which takes a few seconds. Until then they count, and are lost when the printer is switched off.</p>', btn('Not now', 'sheet') + btn('Save', 'saveconfig', { cls: 'primary' })),
  cold: () => box('Cold pull: which tool?', `<p>Takes about 15 minutes, and you have to stay. The tool should be unloaded. Have some light PLA ready.</p><div class="group g4">${tools().map((t) => btn(`T${t.n}`, 'coldrun', { arg: t.n, off: printing() || s.running > 0, sub: t.empty ? 'Empty' : t.type })).join('')}</div>`, btn('Back', 'sheet'), 'wide'),
  clean: () => box('Clean the nozzle', held() >= 0 ? `<p>T${held()} pushes 25 mm of filament into the waste bin and passes over the brush. It heats for that.</p>` : '<p>There is no tool in the head. Pick one up first, on the Control page.</p>', btn('Back', 'sheet') + btn('Clean', 'cleanrun', { cls: 'primary', hold: true, off: held() < 0 || printing() || s.running > 0, sub: 'Hold' })),
  bin: () => box('Waste bin', `<p>About ${Math.round(binFill() * 100)}% full. That is a count of purges and tool changes, nothing weighs the bin.</p>`, btn('Back', 'sheet') + btn('I emptied it', 'emptied', { cls: 'primary' })),
  about: () => { const h = s.p.indx_head || {}, st = s.p.indx_toolchanger?.stats || {}; return box('This printer', `<dl class="facts wrap"><div><dt>Supply</dt><dd>${h.voltage?.toFixed(1) ?? '--'} V</dd></div><div><dt>Head board</dt><dd>${deg(h.board_temp)}</dd></div><div><dt>Tool changes</dt><dd>${st.changes ?? '--'}</dd></div><div><dt>Lost nozzles</dt><dd>${st.lost_nozzles ?? '--'}</dd></div></dl><pre class="scroll">${esc(s.log.slice(-12).map((l) => l.replace(/^\/\/ /, '')).join('\n') || 'No messages yet')}</pre>`, btn('Close', 'sheet'), 'wide'); },
};
export const sheet = () => SHEETS[ui.sheet.k]?.(ui.sheet) || '';
acts.yes = () => { const run = ui.sheet.run; set({ sheet: null }); run(); };
acts.tfil = (a) => { const [k, n] = a.split(','); openPicker(k, [+n]); };
acts.tpark = () => { set({ sheet: null }); acts.park(); };
acts.hset = (a) => { const [n, b] = a.split(',').map(Number); set({ sheet: { ...ui.sheet, nozzle: n, bed: b } }); };
acts['slide-nozzle'] = (v) => set({ sheet: { ...ui.sheet, nozzle: v } });
acts['slide-bed'] = (v) => set({ sheet: { ...ui.sheet, bed: v } });
acts.hgo = () => { const { nozzle, bed } = ui.sheet; set({ sheet: null }); gcode((held() >= 0 ? `M104 S${nozzle}\n` : '') + `M140 S${bed}`); };
acts['slide-speed'] = (v) => gcode(`M220 S${v}`);
acts['slide-flow'] = (v) => gcode(`M221 S${v}`);
acts.m600go = (n) => { const t = tool(+n); set({ sheet: null }); startFlow({ kind: 'm600', tool: +n, tools: [+n], from: [t], to: null }, 'M600'); };
acts.nzone = (n) => set({ sheet: { k: 'nzone', n: +n } });
acts.nzset = (a) => { const [n, d, h] = a.split(','); set({ sheet: { k: 'tool', tool: +n } }); gcode(`SET_NOZZLE TOOL=${n} DIAMETER=${d} HIGH_FLOW=${h}`); };
