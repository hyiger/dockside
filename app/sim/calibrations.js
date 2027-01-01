// The calibrations of the simulated printer: the commands of the port
// with the messages that they send.  The numbers are those that the first
// printer measured in December 2026, with a little noise.
import { SimPrinter } from './printer.js';

const say = (t) => `// ${t}`, SAVE = '\nThe SAVE_CONFIG command will update the printer config file and restart the printer.';
const DOCKS = [[3.102, -29.003], [37.632, -28.887], [73.104, -28.38], [107.788, -28.74], [154.63, -28.754], [189.314, -28.169], [224.471, -28.371], [258.841, -27.942]];
const OFFSETS = [[.019, -.056, 0], [-.066, .033, .022], [.077, .034, .059], [-.085, .025, .105], [.001, .071, .119], [-.061, .08, .057], [-.011, -.192, .069], [-.009, .096, .098]];
const PA = [.0255, .0283, .0295, .0303, .0418, .0298, .0322, .0306];
const near = (v, d = .004) => +(v + (Math.random() - .5) * 2 * d).toFixed(3);

// What the printer has when it starts; "set" is false for one that is new
SimPrinter.prototype.calibrated = function (n, set = true) {
  const each = (f) => Array.from({ length: n }, (_, i) => f(i));
  return {
    corexy_home_refine: { calibrated: set, origin: set ? [32.9206, -1.7831] : null, refined: false, unstable: false, homes: 0, failures: 0 },
    docks: each((i) => (set ? DOCKS[i] : null)), offsets: each((i) => (set ? OFFSETS[i] : [0, 0, 0])), sensors: each(() => set), stale: each((i) => !set || i === (n > 4 ? 4 : 2)),
    cleaner: set ? [.505, .561] : [0, 0], shaper: set ? { x: ['mzv', 62.2], y: ['mzv', 44.4] } : null, mesh: null,
  };
};
// ... put into the status objects, at every start of Klipper
SimPrinter.prototype.applyCalibration = function () {
  const c = this.cal = structuredClone(this.saved), o = this.o;
  o.corexy_home_refine = { ...c.corexy_home_refine };
  o.indx_toolchanger.docks = c.docks; o.indx_toolchanger.offsets = c.offsets;
  o.indx_nozzles.stale_offsets = c.stale;
  o.indx_nozzle_cleaner = { origin: [260.35 + c.cleaner[0], 63.5 + c.cleaner[1]], origin_offset: c.cleaner, running: null, last_calibration: null, in_cleaner: false };
  o.indx_heater_selftest = { running: false, nozzle_target: 280, nozzle: 'untested', nozzle_message: '', bed: 'untested', bed_message: '' };
  o.indx_pressure_advance = { enabled: true, running: false, results: c.docks.map(() => null), failures: c.docks.map(() => null), last: null };
  o.bed_mesh = c.mesh ? { ...c.mesh } : { profile_name: '', mesh_min: [0, 0], mesh_max: [0, 0], probed_matrix: [[]], mesh_matrix: [[]], profiles: {} };
  o.indx_accelerometer = { errors: 0, overflows: 0, clipped: 0 };
  o.indx_tool_offset = { running: false, sensor_position: [256.744, 9.756], last_result: {} };
  o.configfile = { save_config_pending: false, save_config_pending_items: {}, settings: { 'gcode_macro _screen_check': { gcode: this.checks }, 'gcode_macro autoload': { variable_enabled: 'True' }, extruder: { max_temp: 290, min_temp: 0 }, heater_bed: { max_temp: 120, min_temp: 0 }, idle_timeout: { timeout: 600 }, respond: { default_type: 'echo', default_prefix: 'echo:' }, indx_filament_sensors: { pause_on_runout: true, runout_gcode: this.runoutGcode }, bed_mesh: { mesh_min: [10, 10], mesh_max: [240, 195], probe_count: [7, 7] }, input_shaper: c.shaper ? { shaper_type_x: c.shaper.x[0], shaper_freq_x: c.shaper.x[1], shaper_type_y: c.shaper.y[0], shaper_freq_y: c.shaper.y[1] } : {} } };
  this.sensorStates();
};
SimPrinter.prototype.sensorStates = function () { const f = this.o.indx_filament_sensors; f.sensors = this.cal.sensors.map((ok, i) => (!ok ? 'not_calibrated' : f.filament_detected[i] ? 'has_filament' : 'no_filament')); };
SimPrinter.prototype.pend = function (section, option, value) {
  const c = this.o.configfile, items = structuredClone(c.save_config_pending_items); (items[section] ||= {})[option] = String(value);
  c.save_config_pending = true; c.save_config_pending_items = items;
};

Object.assign(SimPrinter.prototype, {
  async SAVE_CONFIG() { if (this.occupied) throw new Error('SAVE_CONFIG: a print is running'); this.saved = structuredClone(this.cal); this.restart(); },

  async INDX_FILAMENT_SENSOR_CALIBRATE(a) {
    await this.wait(.5); const ts = a.TOOLS ? a.TOOLS.split(',').map(Number) : this.cal.sensors.map((_, i) => i), want = a.FILAMENT === '1';
    for (const t of ts) { this.cal.sensors[t] = true; this.o.indx_filament_sensors.filament_detected[t] = want; }
    this.sensorStates(); this.pend('indx_filament_sensors', 'polarity', 'normal');
    this.respond(say(`The sensors of tool ${ts.join(', ')} now take what they saw for ${want ? 'filament' : 'no filament'}.${SAVE}`));
  },

  async COREXY_HOME_CALIBRATE() {
    const h = this.o.corexy_home_refine; this.o.toolhead.homed_axes = ''; await this.wait(3);
    for (const l of ['Looking for the stops with one motor', 'Measuring the steps to each stop', 'Homing with what was measured']) { this.respond(say(l)); await this.wait(2.5); }
    this.o.toolhead.homed_axes = 'xy'; Object.assign(h, { calibrated: true, origin: [32.9206, -1.7831], refined: true, homes: h.homes + 1 }); this.cal.corexy_home_refine = { ...h, refined: false, homes: 0 };
    this.pend('corexy_home_refine', 'calibrated_origin', '32.9206, -1.7831');
    this.respond(say('Precise homing is calibrated (3 passes): the origin point is at 32.921, -1.783 cycles. One motor finds the X stop 5.21mm and the Y stop 4.96mm from it (two motors: 5.00mm). SAVE_CONFIG keeps that.'));
  },

  async INDX_DOCK_CALIBRATE(a) {
    const tc = this.o.indx_toolchanger, d = +a.DOCK; if (this.occupied) throw new Error('Not available while printing');
    this.msg('Homing'); await this.wait(1.5); if (tc.tool >= 0) { this.msg('Parking'); await this.pick(-1, true); } this.msg(`Going to dock ${d}`); await this.wait(1.5);
    this.msg(); tc.calibrating = d; tc.head_open = true; this.o.toolhead.homed_axes = ''; this.xy(false);
    this.respond(say(`The X and Y motors are off. Push the head into dock ${d} by hand until it stops, then run INDX_DOCK_ACCEPT (or INDX_DOCK_ABORT to cancel).`));
  },
  async INDX_DOCK_ACCEPT() {
    const tc = this.o.indx_toolchanger, d = tc.calibrating; if (d === null) throw new Error('No dock is being calibrated (INDX_DOCK_CALIBRATE)');
    this.msg(`Measuring dock ${d}`); await this.wait(3.5); this.msg(); tc.calibrating = null; tc.head_open = false; this.xy(true);
    if (this.missed) { this.missed = false; throw new Error(`The head didn't come to a stop in dock ${d}. Start over with INDX_DOCK_CALIBRATE.`); }
    this.o.toolhead.homed_axes = 'xy';
    if (this.nudge) { this.nudge = false; throw new Error(`Dock ${d} was found at x=${(DOCKS[d][0] + 2.41).toFixed(3)} y=${(DOCKS[d][1] - 1.12).toFixed(3)}, more than 1.0mm away from where it is expected (x=${[2, 37, 72, 107, 154, 189, 224, 259][d]}.000 y=-29.000). Nothing was stored - check the dock, and that the right one was used.`); }
    const p = DOCKS[d].map((v) => near(v, .05)); tc.docks = tc.docks.map((x, i) => (i === d ? p : x)); this.cal.docks = tc.docks;
    this.pend('indx_toolchanger', `dock${d}_position`, p.join(', ')); this.respond(say(`Dock ${d}: x=${p[0].toFixed(3)} y=${p[1].toFixed(3)}${SAVE}`));
  },
  async INDX_DOCK_ABORT() { this.o.indx_toolchanger.calibrating = null; this.o.indx_toolchanger.head_open = false; this.respond(say('Dock calibration given up. X and Y have to be homed again.')); },

  // What the heater test needs of the head before it tests anything.  A head that stopped on a heat fault is locked until that is cleared
  async testNozzle() {
    if (this.o.indx_head.latched_faults?.length) throw new Error(this.word('The INDX head has faults. Clear them with INDX_HEAD_CLEAR_FAULTS', 'The INDX head has faults (INDX_HEAD_CLEAR_FAULTS)'));
    if (this.o.indx_toolchanger.tool < 0) await this.pick(0, true);
  },
  // (NOZZLE=0: the bed alone, as the port's self-test asks for it.  No tool is fetched then and no
  // nozzle heated, and what is known of the nozzle stays as it was.  While the fan of the heat break stands still the nozzle is
  // left out, the bed is tested, and the test ends with an error.  Nor does it begin while something waits for a hand.  A chamber
  // that gets too hot has the heaters turned off: the test takes that for heaters that don't heat, and ends)
  async INDX_HEATER_SELFTEST(a = {}) {
    const t = this.o.indx_heater_selftest, noz = a.NOZZLE !== '0', waits = this.handWaits(); this.refusePrint('INDX_HEATER_SELFTEST'); if (waits) throw new Error(`Not available now: ${waits}`); if (noz) await this.testNozzle(a); const still = noz && this.o.indx_heatbreak_fan?.stalled, heats = noz && !still;
    Object.assign(t, { running: true, ...(noz ? { nozzle: 'failed', nozzle_message: 'the test did not finish' } : {}), bed: 'failed', bed_message: 'the test did not finish' });
    this.o.extruder.target = 0; this.o.heater_bed.target = 0; if (heats) await this.until(() => this.o.extruder.temperature < 80);
    const b0 = this.o.heater_bed.temperature; if (heats) this.o.extruder.target = t.nozzle_target; this.o.heater_bed.target = 110; const line = setInterval(() => t.running && this.respond(say(`Heater self-test: ${heats ? `nozzle heating (${Math.round(this.o.extruder.temperature)}C), ` : ''}bed heating (${Math.round(this.o.heater_bed.temperature)}C)`)), 2500 / this.speed);
    const cold = (d, sec) => `it isn't heating (less than ${d}C in ${sec}s)`; let warms = false;
    try { if (heats) { await this.until(() => !this.o.extruder.target || this.o.extruder.temperature > t.nozzle_target - 2); const hot = this.o.extruder.target > 0; await this.wait(2); Object.assign(t, hot ? { nozzle: 'passed', nozzle_message: `${t.nozzle_target}C after 11s, at most 2.08A` } : { nozzle_message: cold(20, 5) }); this.o.extruder.target = 0; } await this.wait(6); warms = this.o.heater_bed.target > 0; } finally { clearInterval(line); t.running = false; this.o.heater_bed.target = 0; }
    Object.assign(t, warms ? { bed: 'passed', bed_message: `${Math.round(Math.max(this.o.heater_bed.temperature, b0 + 18))}C after 60s at full power` } : { bed_message: cold(2, 45) });
    if (still) Object.assign(t, { nozzle: 'skipped', nozzle_message: "the heat break fan isn't turning (0 rpm), and the nozzle can't be heated without it" });
    const tested = noz ? ['nozzle', 'bed'] : ['bed'], told = (k) => `${k} ${t[k]} - ${t[`${k}_message`]}`, wrong = tested.filter((k) => t[k] !== 'passed');
    for (const k of tested) if (t[k] === 'passed') this.respond(say(`Heater self-test: ${told(k)}`));
    if (wrong.length) throw new Error(`Heater self-test: ${wrong.map(told).join('; ')}`);
  },

  async INDX_FINISH_LOCK() {},
  async INDX_CLEANER_CALIBRATE() {
    const o = this.o, t = o.indx_toolchanger.tool, c = o.indx_nozzle_cleaner;
    if (t < 0) throw new Error('There is no nozzle in the INDX head to find the cleaner with');
    if (o.indx_nozzles.nozzles[t].diameter !== .4) throw new Error(`The cleaner is found with a nozzle of 0.4 mm, and tool ${t} has one of ${o.indx_nozzles.nozzles[t].diameter.toFixed(2)} mm`);
    if (o.extruder.temperature > 50) throw new Error(`The nozzle has ${Math.round(o.extruder.temperature)}C: the cleaner is found with a cold one (below 50C, heater off)`);
    for (const m of ['Touching the wall from the bed', 'Touching the wall from inside', 'Touching the end of the wall']) { this.msg(m); await this.wait(3); } this.msg();
    const off = [near(.505), near(.561)]; c.origin_offset = off; c.origin = [260.35 + off[0], 63.5 + off[1]]; c.last_calibration = { offset: off, width: 3.42 }; this.cal.cleaner = off;
    this.pend('indx_nozzle_cleaner', 'origin_offset', off.join(', '));
    this.respond(say(`The nozzle cleaner is ${off[0].toFixed(2)}mm in X and ${off[1].toFixed(2)}mm in Y from where it is meant to be (the nozzle is 3.42mm wide where it met the wall; the touches were up to 0.01mm apart). SAVE_CONFIG keeps that.`));
  },

  async INDX_TOOL_OFFSET_CALIBRATE(a) {
    const o = this.o, st = this.cal.stale, all = this.cal.docks.map((d, i) => (d ? i : -1)).filter((i) => i >= 0); this.refusePrint('INDX_TOOL_OFFSET_CALIBRATE');
    if (!all.length) throw new Error('No dock is calibrated');
    if (o.toolhead.homed_axes !== 'xyz') throw new Error('Must home Z first');
    let ts = all; if (a.STALE === '1') { const s = all.filter((t) => st[t]); if (!s.length) return this.respond(say('The offsets of these tools were all measured with the nozzles that they have')); const ref = all.find((t) => !st[t]); ts = s.length === all.length ? all : [ref, ...s]; }
    o.indx_tool_offset.running = true; o.indx_tool_offset.last_result = {}; const back = o.indx_toolchanger.tool;
    try {
      for (const t of ts) { this.msg(`Measuring T${t}`); await this.pick(t, true); this.msg(`Cleaning T${t}`); await this.heat(170); await this.wait(1.2); this.msg(`Measuring T${t}`); await this.wait(2.5);
        const v = OFFSETS[t].map((x) => near(x, .012)); if (t === ts[0] && a.STALE === '1') v.splice(0, 3, ...o.indx_toolchanger.offsets[t]);
        o.indx_toolchanger.offsets = o.indx_toolchanger.offsets.map((x, i) => (i === t ? v : x)); this.respond(say(`Tool ${t}: x=${v[0].toFixed(3)} y=${v[1].toFixed(3)} z=${v[2].toFixed(3)}`)); st[t] = false; o.indx_nozzles.stale_offsets = [...st]; this.pend('indx_toolchanger', `tool${t}_offset`, v.join(', ')); }
      this.msg(`Measuring T${ts[0]} again`); await this.pick(ts[0], true); await this.wait(2); const e = [near(0, .015), near(0, .015)], f = o.indx_toolchanger.offsets[ts[0]];
      this.respond(say(`Tool ${ts[0]} once more: x=${(f[0] + e[0]).toFixed(3)} y=${(f[1] + e[1]).toFixed(3)} (${e[0].toFixed(3)}, ${e[1].toFixed(3)}mm from its first measurement)`));
      this.cal.offsets = o.indx_toolchanger.offsets; o.indx_tool_offset.last_result = { closing: e, tools: ts }; if (back >= 0) await this.pick(back, true);
    } finally { o.indx_tool_offset.running = false; o.extruder.target = 0; this.msg(); }
  },

  async M190(a) { this.o.heater_bed.target = +a.S; this.msg('Heating the bed'); await this.until(() => this.tooWarm('heater_bed') || this.o.heater_bed.temperature >= +a.S - 1); this.msg(); },
  async BED_MESH_CALIBRATE() {
    const o = this.o, n = 7, x = (i) => 10 + i * 230 / (n - 1), y = (j) => 10 + j * 185 / (n - 1), m = Array.from({ length: n }, () => Array(n).fill(0));
    if (o.indx_toolchanger.tool < 0) throw new Error('There is no nozzle in the INDX head to probe with');
    if (o.toolhead.homed_axes !== 'xyz') throw new Error('Must home axis first');
    o.bed_mesh = { ...o.bed_mesh, profile_name: '', probed_matrix: [[]], mesh_matrix: [[]] };
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) { const i = j % 2 ? n - 1 - k : k; await this.wait(.28); const u = (i - 3) / 3, v = (j - 3) / 3; m[j][i] = near(.07 * u * u - .06 * v + .045 * u * v - .03, .008); o.gcode_move.gcode_position = [x(i), y(j), 2, 0]; this.respond(say(`probe: at ${x(i).toFixed(3)},${y(j).toFixed(3)} bed will contact at z=${m[j][i].toFixed(6)}`)); }
    this.respond(say('Mesh Bed Leveling Complete'));
    this.cal.mesh = o.bed_mesh = { profile_name: 'default', mesh_min: [10, 10], mesh_max: [240, 195], probed_matrix: m, mesh_matrix: m, profiles: { default: { points: m } } };
    this.pend('bed_mesh default', 'points', '...'); this.respond(say('Bed Mesh state has been saved to profile [default]\nfor the current session.  The SAVE_CONFIG command will\nupdate the printer config file and restart the printer.'));
  },

  async SHAPER_CALIBRATE() {
    const fit = { x: [['zv', 59.4, 5.1, .046], ['mzv', 62.2, 1.4, .058], ['ei', 74.0, .9, .062], ['2hump_ei', 92.2, 0, .067], ['3hump_ei', 110.4, 0, .071]], y: [['zv', 44.8, 12.6, .077], ['mzv', 44.4, 2.2, .112], ['ei', 53.8, 1.1, .118], ['2hump_ei', 66.6, .2, .128], ['3hump_ei', 79.8, 0, .136]] }, acc = { x: [11400, 10300, 9700, 8900, 8400], y: [6700, 5800, 5300, 4700, 4400] };
    if (this.o.toolhead.homed_axes !== 'xyz') throw new Error('Must home axis first');
    this.respond(say('Disabled [input_shaper] for resonance testing'));
    for (const k of ['x', 'y']) { this.respond(say(`Testing axis ${k}`)); for (let f = 5; f <= 133; f += 4) { this.respond(say(`Testing frequency ${f} Hz`)); await this.wait(.17); } }
    this.respond(say('Re-enabled [input_shaper]')); this.cal.shaper = {};
    for (const k of ['x', 'y']) { this.respond(say(`Calculating the best input shaper parameters for ${k} axis`)); this.respond(say('Wait for calculations..')); await this.wait(1.5);
      fit[k].forEach(([n, f, v, s], i) => { this.respond(say(`Fitted shaper '${n}' frequency = ${f.toFixed(1)} Hz (vibrations = ${v.toFixed(1)}%, smoothing ~= ${s.toFixed(3)})`)); this.respond(say(`To avoid too much smoothing with '${n}', suggested max_accel <= ${acc[k][i]} mm/sec^2`)); });
      this.respond(say(`Recommended shaper_type_${k} = mzv, shaper_freq_${k} = ${fit[k][1][1].toFixed(1)} Hz`)); this.cal.shaper[k] = ['mzv', fit[k][1][1]]; this.pend('input_shaper', `shaper_freq_${k}`, fit[k][1][1]); }
  },

  async INDX_PA_CALIBRATE(a) {
    const o = this.o, t = o.indx_toolchanger.tool, p = o.indx_pressure_advance; if (t < 0) throw new Error('There is no tool in the INDX head');
    p.running = true; this.msg(`Into the waste bin, T${t}`);
    try { await this.heat(+a.TEMP); this.msg(`Measuring T${t}`); let k = 0; for (const s of [0, .9, 1.06, 1]) { k = near(PA[t] * s, .0008); await this.wait(1.3); } this.bin(8.6); o.extruder.target = 0;
      if (o.filaments.loaded[t] === 'TPU') { p.results = p.results.map((x, i) => (i === t ? null : x)); p.failures = p.failures.map((x, i) => (i === t ? 'no_force' : x)); return this.respond(say(`Pressure advance of tool ${t} was not calibrated: force does not follow the flow`)); }
      const v = +(PA[t] + (Math.random() - .5) * .0016).toFixed(4); p.failures = p.failures.map((x, i) => (i === t ? null : x)); p.results = p.results.map((x, i) => (i === t ? v : x)); this.respond(say(`Pressure advance T${t}: ${v.toFixed(4)}`)); } finally { p.running = false; this.msg(); }
  },
});
SimPrinter.prototype.more = {
  fresh() { this.saved = this.calibrated(this.tools, false); this.o.toolhead.homed_axes = ''; this.restart(); },
  slip() { this.nudge = true; },
};
