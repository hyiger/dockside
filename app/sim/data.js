// Placeholder data of the simulated printer.  "left": grams on the spool,
// null where nobody has weighed it
export const SPOOLS = [
  { vendor: 'Prusament', name: 'Galaxy Black', type: 'PLA', color: '#2f3137', left: 6 },
  { vendor: 'Prusament', name: 'Lipstick Red', type: 'PLA', color: '#c9252d', left: 812 },
  { vendor: 'Prusament', name: 'Vanilla White', type: 'PLA', color: '#f1efe8', left: 365 },
  { vendor: 'Prusament', name: 'Ocean Blue', type: 'PETG', color: '#1f6fb8', left: 640 },
  { vendor: 'Prusament', name: 'Signal Yellow', type: 'PETG', color: '#f2c21a', left: null },
  { vendor: 'Polymaker', name: 'Leaf Green', type: 'TPU', color: '#4ea84a', left: 210 },
  null,
  { vendor: 'Prusament', name: 'Prusa Orange', type: 'ASA', color: '#f26a2e', left: 31 },
];
// An isometric picture of blocks, for files that carry a thumbnail
export function blocks(cells) {
  const w = 34, h = 17, z = 14;
  const shade = (c, k) => { const n = parseInt(c.slice(1), 16); return `rgb(${[n >> 16, n >> 8 & 255, n & 255].map((v) => Math.round(v * k)).join(',')})`; };
  let out = '', minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [x, y, lo, hi, c] of [...cells].sort((a, b) => a[0] + a[1] - b[0] - b[1] || a[2] - b[2])) {
    const X = (x - y) * w, Y = (x + y) * h, top = Y - hi * z, d = (hi - lo) * z;
    out += `<path d="M${X} ${top}l${w} ${h}l${-w} ${h}l${-w} ${-h}z" fill="${c}"/><path d="M${X - w} ${top + h}l${w} ${h}v${d}l${-w} ${-h}z" fill="${shade(c, .78)}"/><path d="M${X + w} ${top + h}l${-w} ${h}v${d}l${w} ${-h}z" fill="${shade(c, .6)}"/>`;
    minX = Math.min(minX, X - w); maxX = Math.max(maxX, X + w); minY = Math.min(minY, top); maxY = Math.max(maxY, top + 2 * h + d);
  }
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX - 12} ${minY - 12} ${maxX - minX + 24} ${maxY - minY + 24}">${out}</svg>`);
}
const EXT = ['#F58231', '#1F77B4', '#2CA02C', '#D62728', '#9467BD', '#8C564B', '#17BECF', '#BCBD22'];
const meta = (o) => ({ slicer: 'PrusaSlicer', slicer_version: '2.9.7', nozzle_diameter: .4, layer_height: .2, first_layer_height: .2,
  first_layer_bed_temp: 60, first_layer_extr_temp: 220, extruder_colors: EXT, referenced_tools: [], ...o });
const M = (types) => JSON.stringify(types);
const now = Date.now() / 1000;
const colorOf = (i) => SPOOLS[i]?.color || '#8fa6ad';
export const FILES = [
  { path: 'checker8_clean.gcode', size: 471570, modified: now - 86400, thumb: blocks(Array.from({ length: 8 }, (_, i) => [i % 4, i >> 2, 0, 1, EXT[i]])),
    meta: meta({ estimated_time: 1561, object_height: 2.4, filament_total: 2660, filament_weight_total: 7.94, filament_type: M(Array(8).fill('PLA')), filament_colors: Array(8).fill('#FF8000'), filament_weights: [.45, .81, .82, 1.39, 1.57, 1.17, 1.14, .58], filament_change_count: 48 }) },
  { path: 'cable_clip_4x.gcode', size: 1840220, modified: now - 90000, thumb: blocks([[0, 0, 0, 3, colorOf(1)], [2, 0, 0, 3, colorOf(1)], [0, 2, 0, 3, colorOf(1)], [2, 2, 0, 3, colorOf(1)], [1, 0, 0, 1, colorOf(2)], [1, 2, 0, 1, colorOf(2)]]),
    meta: meta({ estimated_time: 3420, object_height: 18, layer_count: 90, filament_total: 8200, filament_weight_total: 24.6, filament_type: M(['PLA', 'PLA', 'PLA']), filament_colors: ['#2f3137', '#c9252d', '#f1efe8'], filament_weights: [0, 19.1, 5.5], filament_change_count: 180 }) },
  { path: 'cable_clip_petg.gcode', size: 1102330, modified: now - 80000, thumb: blocks([[0, 0, 0, 3, '#e0b400'], [1, 0, 0, 1, '#b02030'], [2, 0, 0, 3, '#e0b400']]),
    meta: meta({ estimated_time: 2700, object_height: 18, layer_count: 90, filament_total: 5100, filament_weight_total: 15.4, filament_type: M(['PETG', 'PLA']), filament_colors: ['#e0b400', '#b02030'], filament_weights: [12.2, 3.2], filament_change_count: 60 }) },
  { path: 'benchy4_224.gcode', size: 5129606, modified: now - 200000, thumb: null,
    meta: meta({ estimated_time: 8596, object_height: 48, filament_total: 5760, filament_weight_total: 17.19, filament_type: M(Array(8).fill('PLA')), filament_colors: Array(8).fill('#FF8000'), filament_weights: [4.78, 4.89, 4.18, 3.34, 0, 0, 0, 0], filament_change_count: 912 }) },
  { path: 'fan_duct_asa_tpu.gcode', size: 3310442, modified: now - 300000, thumb: blocks([[0, 0, 0, 5, colorOf(7)], [1, 0, 0, 5, colorOf(7)], [2, 0, 0, 5, colorOf(7)], [0, 1, 0, 2, colorOf(7)], [1, 1, 0, 2, colorOf(5)], [2, 1, 0, 2, colorOf(7)]]),
    meta: meta({ estimated_time: 12250, object_height: 42, layer_count: 210, first_layer_bed_temp: 105, filament_total: 21200, filament_weight_total: 58.3, filament_type: M(['PLA', 'PLA', 'PLA', 'PLA', 'PLA', 'TPU', 'PLA', 'ASA']), filament_colors: ['#2f3137', '#c9252d', '#f1efe8', '#1f6fb8', '#f2c21a', '#4ea84a', '#8fa6ad', '#f26a2e'], filament_weights: [0, 0, 0, 0, 0, 12.1, 0, 46.2], filament_change_count: 96 }) },
  { path: 'm600_test.gcode', size: 44654, modified: now - 4000, thumb: null,
    meta: meta({ estimated_time: 540, object_height: 4, layer_count: 20, filament_total: 800, filament_weight_total: 2.4, filament_type: M(['PLA']), filament_colors: ['#FF8000'], filament_weights: [2.4] }) },
  { path: 'runout_test.gcode', size: 194710, modified: now - 1200, thumb: blocks([[0, 0, 0, 4, EXT[0]], [1, 0, 0, 4, EXT[0]], [0, 1, 0, 4, EXT[0]], [1, 1, 0, 4, EXT[0]]]),
    meta: meta({ estimated_time: 1320, object_height: 12, layer_count: 60, filament_total: 3100, filament_weight_total: 9.2, filament_type: M(['PLA']), filament_colors: ['#FF8000'], filament_weights: [9.2] }) },
];
// Files in folders
FILES.push({ ...FILES[6], path: 'brackets/shelf_bracket_v3.gcode', modified: now - 700000, thumb: null }, { ...FILES[5], path: 'brackets/hook_small.gcode', modified: now - 800000 }, { ...FILES[5], path: 'calibration/first_layer.gcode', modified: now - 900000 });
// Past prints, in the shape of Moonraker's [history], newest first
const job = (job_id, filename, status, ago, sec, part, exists = true) => { const f = FILES.find((x) => x.path === filename)?.meta || { filament_total: 4100, filament_weight_total: 12.3 };
  return { job_id, filename, status, exists, start_time: now - ago, end_time: now - ago + sec, total_duration: sec, print_duration: sec - 120, filament_used: f.filament_total * part, metadata: f }; };
export const HISTORY = [
  job('00002C', 'cable_clip_4x.gcode', 'completed', 12000, 3610, 1), job('00002B', 'runout_test.gcode', 'cancelled', 62000, 640, .41), job('00002A', 'brackets/shelf_bracket_v3.gcode', 'completed', 90000, 1490, 1),
  job('000029', 'spool_holder_v2.gcode', 'completed', 180000, 9240, 1, false), job('000028', 'fan_duct_asa_tpu.gcode', 'error', 270000, 5230, .38), job('000027', 'benchy4_224.gcode', 'klippy_shutdown', 420000, 2110, .2), job('000026', 'checker8_clean.gcode', 'completed', 700000, 1790, 1),
];
// The temperatures of [filaments] (nozzle, bed)
// [nozzle, bed] of the printer's own materials, as klippy/extras/filaments.py
// has them, and the other names it takes for one of them
export const TEMPS = { PLA: [215, 60], PETG: [230, 85], ASA: [260, 100], PC: [275, 100], PVB: [215, 75], ABS: [255, 100], HIPS: [220, 100], PP: [240, 100], FLEX: [240, 50], PA: [285, 100] };
export const ALIASES = { TPU: 'FLEX', TPE: 'FLEX', NYLON: 'PA', POLYCARBONATE: 'PC' };
// Is it a kind of that one?  PETG-CF, PLA+ and PA6-CF are of PETG, PLA and PA: no letter follows
export const variant = (x, of) => x.startsWith(of) && x !== of && !/\p{L}/u.test(x[of.length]);

// The inventory of Filament DB, as the printer's bridge to it gives it
// (coreone/host/filament_db_bridge.py: the filaments that have a spool in
// use, with those spools).  Made up, of the shape that it has.
const roll = (id, label, weight, left, location = null) => ({ id, instance_id: null, label, weight_g: weight, left_g: left, location });
export const INVENTORY = [
  { id: 'fdb-pla-1', name: 'Prusament PLA Galaxy Black', vendor: 'Prusament', type: 'PLA', color: '#2f3137', parent_id: 'fdb-pla', spool_weight_g: 193, net_weight_g: 1000,
    spools: [roll('sp-1', 'Roll 1', 1046, 853, 'Drybox A'), roll('sp-2', 'Roll 2', 1193, 1000, 'Shelf')] },
  { id: 'fdb-pla-2', name: 'Prusament PLA Jungle Green', vendor: 'Prusament', type: 'PLA', color: '#2e7d4f', parent_id: 'fdb-pla', spool_weight_g: 193, net_weight_g: 1000,
    spools: [roll('sp-3', '', 431, 238, 'Drybox A')] },
  { id: 'fdb-petg-1', name: 'Examplevendor PETG Signal Orange', vendor: 'Examplevendor', type: 'PETG', color: '#f26a2e', parent_id: null, spool_weight_g: 210, net_weight_g: 1000,
    spools: [roll('sp-4', 'Roll 1', 1102, 892, 'Drybox B')] },
  { id: 'fdb-asa-1', name: 'Examplevendor ASA Off White', vendor: 'Examplevendor', type: 'ASA', color: '#e9e4d8', parent_id: null, spool_weight_g: null, net_weight_g: null,
    spools: [roll('sp-5', '', 760, null)] },
];
