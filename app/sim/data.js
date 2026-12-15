// Placeholder data of the simulated printer
export const SPOOLS = [
  { vendor: 'Prusament', name: 'Galaxy Black', type: 'PLA', color: '#2f3137' },
  { vendor: 'Prusament', name: 'Lipstick Red', type: 'PLA', color: '#c9252d' },
  { vendor: 'Prusament', name: 'Vanilla White', type: 'PLA', color: '#f1efe8' },
  { vendor: 'Prusament', name: 'Ocean Blue', type: 'PETG', color: '#1f6fb8' },
  { vendor: 'Prusament', name: 'Signal Yellow', type: 'PETG', color: '#f2c21a' },
  { vendor: 'Polymaker', name: 'Leaf Green', type: 'TPU', color: '#4ea84a' },
  null,
  { vendor: 'Prusament', name: 'Prusa Orange', type: 'ASA', color: '#f26a2e' },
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
// The temperatures of [filaments] (nozzle, bed)
export const TEMPS = { PLA: [215, 60], PETG: [240, 85], TPU: [230, 50], FLEX: [240, 50], ASA: [260, 105], ABS: [255, 100], PC: [275, 110], PA: [285, 90], NYLON: [285, 90], PP: [240, 100], PVB: [215, 75], HIPS: [220, 100], TPE: [240, 50], POLYCARBONATE: [275, 110] };
