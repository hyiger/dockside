// Sheets: what opens over a page, and closes again
import { s, gcode, rpc } from '../store.js';
import { ui, set, acts, icon, btn, slider, esc, deg, tools, tool, held, printing, fname } from '../ui.js';
import { openPicker } from './filament.js';
import { startFlow } from './flow.js';
import { binFill } from './care.js';
import { mapSheet, check, notLater, fileOf } from './files.js';
import { pickSheet } from './problem.js';

acts.sheet = (k) => set({ sheet: k ? { k } : null, guess: null });
// Which dialog it is: see ask() in problem.js
const name = ({ k, tool: t, n, g, file, what, title, gone }) => [k, t ?? n ?? g ?? '', file ?? what ?? title ?? '', gone ? 'gone' : ''].join(' ');
const box = (title, body, foot, cls = '') => `<div class="veil" data-act="sheet"><section class="dlg ${cls}" role="dialog" aria-labelledby="dlg-title" data-dlg="${esc(name(ui.sheet))}" data-esc="sheet" data-act="none" data-drag="1"><i class="grab"></i><h2 tabindex="-1"><span id="dlg-title">${title}</span><button class="x" data-act="sheet" aria-label="Close">${icon('close', 36)}</button></h2>${body}${foot ? `<div class="acts">${foot}</div>` : ''}</section></div>`;
acts.none = () => {};
// A question about the tool in the head is only good for that tool.  In a
// print another one can come while it is open: then it has to be asked anew.
const moved = (o) => { if (o.tool == null || !['m600', 'heat'].includes(o.k)) return false; if (held() !== o.tool) o.gone = true; return !!o.gone; };
const gone = (o) => box(`T${o.tool} is not in the head any more`, '<p>The printer changed tools while this was open. Nothing was sent.</p>', btn('Close', 'sheet', { cls: 'primary' }));

const SHEETS = {
  confirm: (o) => box(esc(o.title), `<p>${esc(o.text)}</p>`, btn(o.no || 'Back', 'sheet') + btn(o.yes, 'yes', { cls: o.good ? 'primary' : 'bad' })),
  map: (o) => mapSheet(box, o),
  // Everything about one tool
  tool: ({ tool: n }) => {
    const t = tool(n), off = printing() || s.running > 0, fil = (label, k, o = {}) => btn(label, 'tfil', { arg: `${k},${n}`, off, ...o });
    const move = btn(t.active ? 'Put away' : 'Pick up', t.active ? 'tpark' : 'pickup', { arg: n, hold: true, off, sub: 'Hold' });
    return box(`Tool ${n}<em>${t.active ? 'In the head' : 'In its dock'}</em>`, `<div class="tinfo"><div class="big ${t.empty ? 'none' : ''}" style="${t.empty ? '' : `background:${esc(t.color)}`}"></div>
      <div class="rows"><div class="trow"><span>Filament</span><b>${t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}`}</b></div>
      <button class="trow" data-act="nzone" data-arg="${n}" ${off ? 'disabled' : ''}><span>Nozzle</span><b>${esc(t.nozzle)}</b>${icon('right', 30)}</button>
      <button class="trow" data-act="cal" data-arg="offsets" ${off ? 'disabled' : ''}><span>Offsets</span><b class="${t.stale ? 'w' : ''}">${t.stale ? 'Not measured' : 'Measured'}</b>${icon('right', 30)}</button>${printing() ? `<div class="trow"><span>When it is empty</span><b>${((j) => (j ? `T${j[1]} goes on` : 'The print asks you'))(s.p.indx_tool_mapping?.joins?.find((j) => j[0] === n))}</b></div>` : ''}</div></div>${printing() ? '<p>A print is running. Change the filament of the tool that prints on the print page.</p>' : ''}`,
      printing() ? '' : t.empty ? fil('Load', 'load', { cls: 'primary' }) + move : fil('Change', 'change', { cls: 'primary' }) + fil('Unload', 'unload') + fil('Purge', 'purge') + move);
  },
  // One heater: the tile that was tapped
  pick: () => pickSheet(box),
  heat: ({ what, value, tool: n }) => {
    const bed = what === 'bed', now = (bed ? s.p.heater_bed : s.p.extruder)?.temperature, sets = bed ? [['Off', 0], ['TPU', 50], ['PLA', 60], ['PETG', 85], ['ASA', 105]] : [['Off', 0], ['PLA', 215], ['TPU', 230], ['PETG', 240], ['ASA', 260]];
    return box(`${bed ? 'Bed' : `Nozzle T${n}`}<em>now ${deg(now)}</em>`, `<div class="group">${sets.map(([l, v]) => btn(l, 'hset', { arg: v, cls: v === value ? 'on' : '', sub: v ? v + '°' : '' })).join('')}</div>${slider('heat', 'Heat to', value, { max: bed ? 120 : 290, unit: '°', zero: 'Off' })}`,
      btn('Back', 'sheet') + btn(value ? `Heat to ${value}°` : 'Turn off', 'hgo', { cls: 'primary', hold: value > 0, sub: value ? 'Hold' : '' }));
  },
  adjust: () => {
    const g = s.p.gcode_move || {}, sp = Math.round(g.speed_factor * 100), fl = Math.round(g.extrude_factor * 100), row = (bar, act, on) => `<div class="arow">${bar}${btn('100%', act, { arg: 100, off: on })}</div>`;
    return box('Adjust this print', row(slider('speed', 'Speed', sp, { min: 50, max: 150 }), 'slide-speed', sp === 100) + row(slider('flow', 'Flow', fl, { min: 80, max: 120, step: 1 }), 'slide-flow', fl === 100) + slider('fan', 'Cooling', Math.round((s.p.fan?.speed || 0) * 100), { zero: 'Off' }), btn('Done', 'sheet', { cls: 'primary' }), 'wide');
  },
  fmenu: ({ file }) => box(fname(file), '', btn('Open', 'fopen', { arg: file, cls: 'primary', ico: 'play' }) + btn('Start later', 'later', { arg: file, ico: 'clock', off: !!notLater(fileOf(file)), sub: notLater(fileOf(file)) }) + btn('Delete', 'del', { arg: file, cls: 'bad', ico: 'trash', off: printing() && s.p.print_stats.filename === file })),
  m600: ({ tool: n }) => { const t = tool(n); return box(`Change the filament of tool ${n}?`, `<p>The print pauses. The old filament is unloaded over the waste bin, you swap it by hand, and the print goes on where it stopped.</p><p>The tool keeps its material, ${esc(t.type || 'PLA')}.</p>`, btn('Keep printing', 'sheet') + btn('Change filament', 'm600go', { arg: n, cls: 'primary', hold: true, sub: 'Hold to start' })); },
  later: ({ file }) => {
    const why = notLater(fileOf(file)), uses = why ? [] : check(fileOf(file)), bad = uses.filter((u) => u.bad);
    return box('Start later', `<p>${fname(file)} starts by itself if the printer is free then. Have the bed clear before you leave.</p>${why ? `<p class="w">${esc(why)}</p>` : bad.length ? `<p class="w">${bad.length} of ${uses.length} tools do not match: ${esc(bad.map((u) => `T${u.tool} (${u.bad})`).join(', '))}. Put that right before it starts.</p>` : ''}<div class="group g6">${[1, 2, 4, 6, 8, 12].map((h) => btn(`${h} h`, 'laterrun', { arg: h, off: !!why })).join('')}</div>`, btn('Back', 'sheet'));
  },
  nzone: ({ n }) => { const z = tool(n).noz; return box(`Nozzle of tool ${n}`, `<p>It has ${esc(tool(n).nozzle)}. With another nozzle its offsets have to be measured again.</p><div class="group g6">${[[.25, 0], [.4, 0], [.4, 1], [.6, 0], [.6, 1], [.8, 0]].map(([d, h]) => btn(`${d}${h ? ' HF' : ''}`, 'nzset', { arg: `${n},${d},${h}`, cls: z.diameter === d && !!z.high_flow === !!h ? 'on' : '' })).join('')}</div>`, btn('Back', 'tool', { arg: n })); },
  cold: () => box('Cold pull: which tool?', `<p>Takes about 15 minutes, and you have to stay. The tool should be unloaded. Have some light PLA ready.</p><div class="group g4">${tools().map((t) => btn(`T${t.n}`, 'coldrun', { arg: t.n, off: printing() || s.running > 0, sub: t.empty ? 'Empty' : t.type })).join('')}</div>`, btn('Back', 'sheet'), 'wide'),
  clean: () => box('Clean the nozzle', held() >= 0 ? `<p>T${held()} pushes 25 mm of filament into the waste bin and passes over the brush. It heats for that.</p>` : '<p>There is no tool in the head. Pick one up first, on the Control page.</p>', btn('Back', 'sheet') + btn('Clean', 'cleanrun', { cls: 'primary', hold: true, off: held() < 0 || printing() || s.running > 0, sub: 'Hold' })),
  bin: () => box('Waste bin', `<p>About ${Math.round(binFill() * 100)}% full. That is a count of purges and tool changes, nothing weighs the bin.</p>`, btn('Back', 'sheet') + btn('I emptied it', 'emptied', { cls: 'primary' })),
  changer: () => { const h = s.p.indx_head || {}, st = s.p.indx_toolchanger?.stats || {}; return box('Tool changer', `<dl class="facts wrap"><div><dt>Changes</dt><dd>${st.changes ?? '--'}</dd></div><div><dt>Failed</dt><dd>${st.failed_changes ?? '--'}</dd></div><div><dt>Second tries</dt><dd>${(st.park_retries ?? 0) + (st.pickup_retries ?? 0)}</dd></div><div><dt>Lost nozzles</dt><dd>${st.lost_nozzles ?? '--'}</dd></div><div><dt>Supply</dt><dd>${h.voltage?.toFixed(1) ?? '--'} V</dd></div><div><dt>Head board</dt><dd>${deg(h.board_temp)}</dd></div><div><dt>Its fan</dt><dd class="${h.heatbreak_fan_ok === false ? 'w' : ''}">${h.heatbreak_fan_ok === false ? 'Stuck' : 'Good'}</dd></div><div><dt>Faults</dt><dd>${h.latched_faults?.length ? esc(h.latched_faults.join(', ')) : 'None'}</dd></div></dl><p class="dimt">Counted since Klipper started. A second try is a tool that was parked or picked up only when it was done again.</p>`, btn('Close', 'sheet'), 'wide'); },
  about: () => box('About', `<dl class="facts ver"><div><dt>Dockside</dt><dd>0.2</dd></div><div><dt>Klipper</dt><dd>${esc(s.sys?.klipper || '--')}</dd></div><div><dt>Moonraker</dt><dd>${esc(s.sys?.moonraker || '--')}</dd></div></dl><pre class="scroll">${esc([...s.log].reverse().slice(0, 40).map((l) => l.replace(/^\/\/ /, '')).join('\n') || 'No messages yet')}</pre>`, btn('Close', 'sheet'), 'wide'),
};
export const sheet = () => (moved(ui.sheet) ? gone(ui.sheet) : SHEETS[ui.sheet.k]?.(ui.sheet) || '');
acts.yes = () => { const run = ui.sheet.run; set({ sheet: null }); run(); };
acts.tfil = (a) => { const [k, n] = a.split(','); openPicker(k, [+n]); };
acts.tpark = () => { set({ sheet: null }); acts.park(); };
acts.hset = acts['slide-heat'] = (v) => set({ sheet: { ...ui.sheet, value: +v } });
// With the number of the tool, so that a tool change on its way to the
// printer does not turn it into a command for the next one
acts.hgo = () => { const o = ui.sheet; if (moved(o)) return set({}); set({ sheet: null }); gcode(o.what === 'bed' ? `M140 S${o.value}` : `SET_INDX_TOOL_TEMPERATURE TOOL=${o.tool} TARGET=${o.value}`); };
acts['slide-speed'] = (v) => gcode(`M220 S${v}`);
acts['slide-flow'] = (v) => gcode(`M221 S${v}`);
acts.m600go = (n) => { if (moved(ui.sheet)) return set({}); const t = tool(+n); set({ sheet: null }); startFlow({ kind: 'm600', tool: +n, tools: [+n], from: [t], to: null }, `M600 TOOL=${n}`); };
acts.nzone = (n) => set({ sheet: { k: 'nzone', n: +n } });
acts.nzset = (a) => { const [n, d, h] = a.split(','); set({ sheet: { k: 'tool', tool: +n } }); gcode(`SET_NOZZLE TOOL=${n} DIAMETER=${d} HIGH_FLOW=${h}`); };
