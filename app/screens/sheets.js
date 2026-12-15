// Sheets: what opens over a page, and closes again
import { s, gcode, rpc } from '../store.js';
import { ui, set, acts, icon, btn, esc, deg, hm, tools, tool, held, printing, ink, toolCard, fname, cols } from '../ui.js';
import { openPicker } from './filament.js';
import { startFlow } from './flow.js';
import { binFill } from './care.js';

acts.sheet = (k) => set({ sheet: k ? { k } : null });
const box = (title, body, foot, cls = '') => `<div class="veil" data-act="sheet"><section class="dlg ${cls}" data-act="none"><h2>${title}<button class="x" data-act="sheet" aria-label="Close">${icon('close', 36)}</button></h2>${body}${foot ? `<div class="acts">${foot}</div>` : ''}</section></div>`;
acts.none = () => {};

const SHEETS = {
  confirm: (o) => box(esc(o.title), `<p>${esc(o.text)}</p>`, btn(o.no || 'Back', 'sheet') + btn(o.yes, 'yes', { cls: 'bad' })),
  tool: ({ tool: n }) => {
    const t = tool(n), off = printing() || s.running > 0;
    return box(`Tool ${n}`, `<div class="tinfo"><div class="big" style="${t.empty ? '' : `background:${esc(t.color)}`}"></div><dl><div><dt>Filament</dt><dd>${t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}`}</dd></div><div><dt>Nozzle</dt><dd>${esc(t.nozzle)}</dd></div><div><dt>Offsets</dt><dd class="${t.stale ? 'w' : ''}">${t.stale ? 'Not measured with this nozzle' : 'Measured'}</dd></div><div><dt>Place</dt><dd>${t.active ? 'In the head' : 'In its dock'}</dd></div></dl></div>`,
      printing() ? btn('Close', 'sheet') : t.empty ? btn('Load', 'tfil', { arg: `load,${n}`, cls: 'primary', off }) + btn(t.active ? 'Put away' : 'Pick up', t.active ? 'tpark' : 'pickup', { arg: n, hold: true, off, sub: 'Hold' })
        : btn('Change', 'tfil', { arg: `change,${n}`, cls: 'primary', off }) + btn('Unload', 'tfil', { arg: `unload,${n}`, off }) + btn('Purge', 'tfil', { arg: `purge,${n}`, off }) + btn(t.active ? 'Put away' : 'Pick up', t.active ? 'tpark' : 'pickup', { arg: n, hold: true, off, sub: 'Hold' }));
  },
  temp: ({ what, value }) => {
    const bed = what === 'bed', max = bed ? 120 : 290, set1 = bed ? [0, 60, 85, 105] : [0, 170, 215, 240, 260];
    return box(bed ? 'Bed temperature' : `Nozzle temperature, T${held()}`, `<div class="dial">${btn('−', 'tv', { arg: -5 })}<b>${value ? value + '°' : 'Off'}</b>${btn('+', 'tv', { arg: 5 })}</div><div class="group">${set1.map((v) => btn(v ? v + '°' : 'Off', 'tset', { arg: v, cls: v === value ? 'on' : '' })).join('')}</div>`,
      btn('Back', 'sheet') + btn(value ? `Heat to ${value}°` : 'Heater off', 'tgo', { cls: 'primary', hold: value > 0, sub: value > 0 ? 'Hold' : '' }));
  },
  adjust: () => {
    const g = s.p.gcode_move || {}, row = (l, v, c) => `<div class="arow"><span>${l}</span>${btn('−5', 'adj', { arg: `${c},${v - 5}`, off: v <= 50 })}<b>${v}%</b>${btn('+5', 'adj', { arg: `${c},${v + 5}`, off: v >= 150 })}${btn('100%', 'adj', { arg: `${c},100`, off: v === 100 })}</div>`;
    return box('Adjust this print', row('Speed', Math.round(g.speed_factor * 100), 'M220') + row('Flow', Math.round(g.extrude_factor * 100), 'M221') + row('Cooling', Math.round((s.p.fan?.speed || 0) * 100), 'M106'), btn('Done', 'sheet', { cls: 'primary' }), 'wide');
  },
  m600: ({ tool: n }) => { const t = tool(n); return box(`Change the filament of tool ${n}?`, `<p>The print pauses. The old filament is unloaded over the waste bin, you swap it by hand, and the print goes on where it stopped.</p><p>The tool keeps its material, ${esc(t.type || 'PLA')}.</p>`, btn('Keep printing', 'sheet') + btn('Change filament', 'm600go', { arg: n, cls: 'primary', hold: true, sub: 'Hold to start' })); },
  later: ({ file }) => box('Start later', `<p>${fname(file)} starts by itself if the printer is free then. Have the bed clear before you leave.</p><div class="group">${[1, 2, 4, 6, 8, 12].map((h) => btn(`${h} h`, 'laterrun', { arg: h })).join('')}</div>`, btn('Back', 'sheet')),
  nozzles: () => box('Which nozzle each tool has', `<div class="nz">${tools().map((t) => `<button data-act="nzone" data-arg="${t.n}"><b>T${t.n}</b><span>${esc(t.nozzle)}</span><i class="${t.stale ? 'w' : ''}">${t.stale ? 'Not measured' : t.noz?.hardened ? 'Hardened' : ''}</i></button>`).join('')}</div><p>Tap a tool after you put another nozzle into it.</p>`, btn('Close', 'sheet'), 'wide'),
  nzone: ({ n }) => { const z = tool(n).noz; return box(`Nozzle of tool ${n}`, `<p>It has ${esc(tool(n).nozzle)}. With another nozzle its offsets have to be measured again.</p><div class="group">${[[.25, 0], [.4, 0], [.4, 1], [.6, 0], [.6, 1], [.8, 0]].map(([d, h]) => btn(`${d}${h ? ' HF' : ''}`, 'nzset', { arg: `${n},${d},${h}`, cls: z.diameter === d && !!z.high_flow === !!h ? 'on' : '' })).join('')}</div>`, btn('Back', 'sheet', { arg: 'nozzles' })); },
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
acts.tv = (d) => set({ sheet: { ...ui.sheet, value: Math.min(ui.sheet.what === 'bed' ? 120 : 290, Math.max(0, ui.sheet.value + +d)) } });
acts.tset = (v) => set({ sheet: { ...ui.sheet, value: +v } });
acts.tgo = () => { const { what, value } = ui.sheet; set({ sheet: null }); gcode(what === 'bed' ? `M140 S${value}` : `M104 S${value}`); };
acts.adj = (a) => { const [c, v] = a.split(','); gcode(`${c} S${c === 'M106' ? Math.round(Math.min(100, Math.max(0, v)) * 2.55) : v}`); };
acts.m600go = (n) => { const t = tool(+n); set({ sheet: null }); startFlow({ kind: 'm600', tool: +n, tools: [+n], from: [t], to: null }, 'M600'); };
acts.nzone = (n) => set({ sheet: { k: 'nzone', n: +n } });
acts.nzset = (a) => { const [n, d, h] = a.split(','); set({ sheet: { k: 'nozzles' } }); gcode(`SET_NOZZLE TOOL=${n} DIAMETER=${d} HIGH_FLOW=${h}`); };
