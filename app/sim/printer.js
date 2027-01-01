// A simulated printer behind Moonraker's interface (see api/moonraker.js).
//
// It keeps the status objects in the shape the real printer has them
// (looked at on 2026-12-15), runs g-code one script after another as
// Klipper does, and its macros ask the same prompts, word for word, as
// macros/*.cfg.  Temperatures and times are shortened.
import { SPOOLS, FILES, HISTORY, TEMPS, ALIASES, INVENTORY, variant } from './data.js';

// What a module of Klipper says, and what a macro says with RESPOND (the
// printer has no [respond] default_type of its own)
const say = (t) => `// ${t}`, echo = (t) => `echo: ${t}`;
// [indx_filament_sensors] runout_gcode: as coreone/config/machine.cfg has
// it, and as it has to be for a joined tool to go on (NEEDS.md)
const RUNOUT = { m600: '\nM600', join: '\n{% if printer.indx_tool_mapping.joins|selectattr(0, "equalto", tool)|list %}\nINDX_SPOOL_JOIN\n{% else %}\nM600\n{% endif %}' };
// The parameters of a command as Klipper reads them: like a shell does, with
// quotes.  null: it refuses them
function parameters(rest) {
  const words = []; let w = null, q = '';
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && '"\\'.includes(rest[i + 1])) w += rest[++i]; else w += c; }
    else if (c === '"' || c === "'") { q = c; w ??= ''; }
    else if (/\s/.test(c)) { if (w !== null) words.push(w); w = null; }
    else w = (w ?? '') + (c === '\\' ? rest[++i] ?? '' : c);
  }
  if (q) return null; if (w !== null) words.push(w);
  if (words.some((x) => !x.includes('='))) return null;
  return Object.fromEntries(words.map((x) => [x.slice(0, x.indexOf('=')).toUpperCase(), x.slice(x.indexOf('=') + 1)]));
}
class Stopped extends Error {}
// The clock of a print goes that much faster than the real one, and with ?speed faster still
const FAST = 4;

const NOT_THAT = 'That answer was for a delayed print that is no longer waiting. Check the prompt again.';
// The commands that are macros on the printer and refuse things themselves (action_raise_error).  Klipper puts their name in
// front of what they say: see refuse
const RAISES = new Set(('AUTOLOAD CALIBRATE_PRINTER CHANGE_ALL CHANGE_FILAMENT COLD_PULL INDX_RELEASE_NOZZLE LOAD_ALL LOAD_FILAMENT M600 PRINT_AFTER PURGE_FILAMENT SCREEN_FEED SCREEN_HOME SCREEN_LIVE_Z SCREEN_MOVE SCREEN_PARK SCREEN_PICK SELFTEST_PRINTER SETUP_PRINTER UNLOAD_ALL UNLOAD_FILAMENT WASTEBIN _AUTOLOAD_LOAD _AUTOLOAD_SPOOL _CAL_AGAIN _CAL_ASKED _CAL_BED_DOWN _CAL_BED_RUN _CAL_BIN_RUN _CAL_CHECK _CAL_CLOSE _CAL_DOCKS_DONE _CAL_DOCKS_START _CAL_DOCK_ASIDE _CAL_DOCK_ASK _CAL_DOCK_GO _CAL_DOCK_MEASURE _CAL_DOCK_ON _CAL_DOCK_SKIP _CAL_FREE _CAL_GO _CAL_HEIGHT_RUN _CAL_HOME_FIND _CAL_HOME_MEASURE _CAL_NEXT _CAL_OFFSETS_RUN _CAL_SAVE _CAL_SENSORS_RUN _CAL_SHAPER_RUN _CAL_SKIP _CAL_STOP _CAL_TOOLS_FIRST _CAL_TOOLS_REST _CHANGE_ALL_ABORT _CHANGE_ALL_LOAD _CHANGE_FILAMENT_ABORT _CHANGE_FILAMENT_LOAD _COLD_PULL_ABORT _COLD_PULL_CHECK _COLD_PULL_DOCK _COLD_PULL_FILAMENT _COLD_PULL_FINISH _COLD_PULL_FLUSH _COLD_PULL_PACK _COLD_PULL_PICK _COLD_PULL_PULL _COLD_PULL_PURGE _LOAD_FILAMENT_ABORT _LOAD_FILAMENT_AGAIN _LOAD_FILAMENT_DONE _LOAD_FILAMENT_RUN _PRINT_AFTER_CLEAR _PRINT_CHANGE_CHECK _PRINT_CHANGE_LOAD _PRINT_CHANGE_PURGE _PRINT_CHANGE_RESUME _PRINT_CHECK _RELEASE_NOZZLE_RUN _SCREEN_CHECK _SCREEN_FEED_RUN _SETUP_START _ST_FREE _ST_HEAT_RUN _ST_RUN _TOOL_CHANGE_CANCEL _WASTEBIN_EMPTIED _WASTEBIN_EXTENDED _WASTEBIN_GO_ON').split(' '));
// What moves the head (the HEAD commands of klippy/extras/indx_gate.py that are here), and what of it goes down to the bed
const HEADS = new Set(['P0', 'INDX_PICK_TOOL', 'INDX_PARK_NOZZLE', 'INDX_FINISH_LOCK', 'INDX_CLEAN_NOZZLE', 'INDX_TOOL_OFFSET_CALIBRATE', 'INDX_PA_CALIBRATE', 'G28', 'BED_MESH_CALIBRATE', 'SHAPER_CALIBRATE']), TO_BED = new Set(['INDX_TOOL_OFFSET_CALIBRATE', 'G28', 'BED_MESH_CALIBRATE', 'SHAPER_CALIBRATE']);
// (and of its IDLE commands the two that test the heaters.  The others look for themselves here)
const HEATS = new Set(['INDX_HEATER_SELFTEST', '_ST_HEAT_RUN']);
export class SimPrinter {
  // keep: PRINT_AFTER notes the tool mapping and puts it back at the start
  // (the port since 2026-12-18).  Without it: a printer from before.
  // fdb: the bridge to Filament DB, switched 'off' (with a connection kept)
  // or 'on'; 'none': the printer has none.  slots=0: a printer from before
  // [filaments] kept which filament each tool has (no SET_FILAMENT_SPOOL).
  // reader: with an NFC reader, on the newest port (next.js)
  constructor({ tools = 8, speed = 1, runout = 'join', keep = true, fdb = 'off', slots = true, beeper = false, reader = false } = {}) {
    this.reader = reader;
    this.beeper = beeper; if (!beeper) this.BEEPER = null;
    if (!keep) this.INDX_TOOL_MAPPING = null;
    if (!slots) this.SET_FILAMENT_SPOOL = null;
    this.hasSlots = slots;
    this.fdb = fdb === 'none' ? null : { on: fdb === 'on', connection: true, items: structuredClone(INVENTORY), fetched_at: '2026-12-19T09:30:00+00:00', record: false, last: null };
    this.runoutGcode = RUNOUT[runout];
    this.profiles = {};   // [filaments <NAME>] of the printer: { NAME: [nozzle, bed] }
    this.handlers = { open: [], close: [], notify: [] };
    this.speed = speed;
    this.tools = tools;
    this.db = { spools: SPOOLS.slice(0, tools) };
    this.saved = this.calibrated(tools);
    this.jobs = structuredClone(HISTORY);
    // (what Moonraker keeps of the file with a job: its time and its size too)
    for (const j of this.jobs) { const f = FILES.find((x) => x.path === j.filename); if (f) j.metadata = { size: f.size, modified: f.modified, ...j.metadata }; }
    this.up = false; this.passed = 5000 - performance.now() / 1000;
    this.boot();
    // (somebody has said here that the plate is clear.  A printer that Dockside is new to has no such record: a test takes it away)
    this.db.plate = { clear: true, job: null, mark: { id: this.o.indx_toolchanger.extruded_id, jobs: 0, hosts: 0 } };
    setInterval(() => this.tick(.1), 100); setInterval(() => this.notify('notify_proc_stat_update', { moonraker_stats: { time: this.time() } }), 1000);
    setInterval(() => this.publish(), 250);
  }
  on(e, fn) { this.handlers[e].push(fn); return this; }
  emit(e, ...a) { for (const fn of this.handlers[e]) fn(...a); }
  notify(method, ...params) { if (this.up) this.emit('notify', method, params); }
  // (seconds since its computer was started: the clock that Klipper counts by.  passed: a test lets time go by with it)
  uptime() { return performance.now() / 1000 + this.passed; }
  // (and its time of day.  clockOff: by how much a test has put that right)
  time() { return Date.now() / 1000 + (this.clockOff || 0); }
  start() { setTimeout(() => { this.up = true; this.emit('open'); }, 150); }
  fileUrl(p) { return p; }
  // (what a slicer writes below the last move.  nozzles: the size for each tool; false: it can't be read)
  async tail(p) { const f = FILES.find((x) => x.path === p); if (!f || f.nozzles === false) throw new Error('Not found'); return `; filament_type = PLA\n; nozzle_diameter = ${(f.nozzles || Array(8).fill(f.meta.nozzle_diameter)).join(',')}\n; printer_variant = 0.4\n`; }

  boot() {
    const n = this.tools, each = (f) => Array.from({ length: n }, (_, i) => f(i));
    this.epoch = (this.epoch || 0) + 1;   // what ran before a stop does not go on
    this.kept = null;
    this.mutex = Promise.resolve();
    this.store ||= [];   // (Moonraker keeps the console over a restart of Klipper)
    this.sent = {};
    this.air = { state: 'ok', heat: 'ok', at: 26.3, age: 0, wanted: {}, gone: this.air?.gone };
    this.job = this.lastJob = this.handed = this.numbered = null; this.ofHost = this.rests = false;
    const loaded = this.o?.filaments.loaded || each((i) => SPOOLS[i]?.type || '---');
    const nozzles = this.o?.indx_nozzles || { nozzles: each((i) => ({ diameter: i === 3 ? .25 : .4, high_flow: i !== 3 && i !== 4, hardened: false })),
      told: each((i) => i === 3 || i === 4), stale_offsets: each((i) => i === (n > 4 ? 4 : 2)), kept: true };
    const held = this.o ? this.o.indx_toolchanger.tool : n > 4 ? 3 : 1;
    this.o = {
      webhooks: { state: 'ready', state_message: 'Printer is ready' },
      indx_toolchanger: { state: 'ready', tool: held, head_open: false, busy: false, notice: null, print_active: false, host_print: false, host_prints: 0, extruded_id: Math.random().toString(16).slice(2, 10), tool_count: n, targets: each(() => 0), calibrating: null,
        stats: { changes: 0, failed_changes: 0, park_retries: 0, pickup_retries: 0, lost_nozzles: 0 } },
      indx_head: { state: 'ready', faults: [], latched_faults: [], nozzle_present: held >= 0 ? 'present' : 'absent', heatbreak_fan_ok: true, heatbreak_fan_rpm: 0, print_fan_rpm: 0, voltage: 22.98, board_temp: 34 },
      // (which spool a tool has is saved by the printer: a restart keeps it)
      filaments: { ...(this.o?.filaments.slots ? { slots: this.o.filaments.slots.map((x, i) => (this.notSaved?.delete(i) ? { material: x.material, vendor: null, name: null, color: null, filament_id: null, spool_id: null, ...this.o.save_variables.variables[`fil_spool${i}`] } : x)) } : {}), active_tool: held, loaded, available: ['ABS', 'ASA', 'FLEX', 'HIPS', 'NYLON', 'PA', 'PC', 'PETG', 'PLA', 'POLYCARBONATE', 'PP', 'PVB', 'TPE', 'TPU'], nozzle: 215, bed: 60 },
      indx_filament_sensors: { state: 'ok', filament_detected: each((i) => loaded[i] !== '---'), runout_tool: null },
      indx_nozzles: nozzles,
      chamber_protection: { state: 'ok', temperature: 26.3, reading_age: 0, overheating_temp: 60, critical_temp: 65, recovery_temp: 55, held_fans: [] },
      'temperature_sensor chamber': { temperature: 26.3 },
      print_stats: { filename: '', total_duration: 0, print_duration: 0, filament_used: 0, state: 'standby', job_count: 0, message: '', info: { total_layer: null, current_layer: null } },
      virtual_sdcard: { progress: 0, is_active: false, file_position: 0, file_size: 0 },
      display_status: { progress: 0, message: null },
      pause_resume: { is_paused: false, pause_count: 0 },
      extruder: { temperature: this.o?.extruder.temperature ?? 26.9, target: 0, power: 0, can_extrude: false },
      heater_bed: { temperature: this.o?.heater_bed.temperature ?? 41.2, target: 0, power: 0 },
      stepper_enable: { steppers: { stepper_x: false, stepper_y: false, stepper_z: false } },
      toolhead: { homed_axes: '', axis_minimum: [-1, -34.5, -5, 0], axis_maximum: [262, 206.5, 270, 0] },
      gcode_move: { speed_factor: 1, extrude_factor: 1, gcode_position: [125, 105, 50, 0], position: [125, 105, 50, 0], homing_origin: [0, 0, 0, 0] },
      motion_report: { live_position: [125, 105, 50, 0], live_velocity: 0 },
      fan: { speed: 0, rpm: null }, 'fan_generic chamber_fans': { speed: 0, rpm: null }, 'fan_generic filtration_fan': { speed: 0, rpm: null }, 'fan_generic dock_fan': { speed: 0, rpm: 0 },
      'led chamber_light': { color_data: [[0, 0, 0, 0]] }, 'output_pin aux_light': { value: 0 },
      save_variables: { variables: { wastebin_fill: this.o?.save_variables.variables.wastebin_fill ?? 1878.4 } },
      exclude_object: { objects: [], excluded_objects: [], current_object: null }, idle_timeout: { state: 'Ready' },
      'gcode_macro SCREEN_FEED': {}, 'gcode_macro LOAD_FILAMENT': { tool: -1, waiting: false, check: false, load: 0 }, 'gcode_macro CHANGE_FILAMENT': { tool: -1, type: '', waiting: false },
      'gcode_macro _FILAMENT_QUEUE': { loads: [], waiting: false }, 'gcode_macro M600': { step: '', tool: -1, temp: 0, own: 0, pause: -1, job: -1 },
      'gcode_macro RESUME': { last_extruder_temp: { restore: false, temp: 0 }, restore_idle_timeout: 0, idle_state: false }, 'gcode_macro M24': { temp: 0, job: -1, pause: -1 },
      'gcode_macro COLD_PULL': { tool: -1, step: 'none', pull: 0 }, 'gcode_macro PRINT_AFTER': { file: '', delay: 0, asking: false, id: 0 }, 'gcode_macro WASTEBIN': { warned: false }, 'gcode_macro _AFTER_CANCEL': { failed: false }, 'gcode_macro AUTOLOAD': { enabled: true }, indx_tool_mapping: { enabled: false, gcode_to_tool: each((i) => i), joins: [], join_count: 0, ...(this.INDX_TOOL_MAPPING ? { kept: false } : {}) },
    };
    if (this.beeper) this.o.indx_beeper = { enabled: this.beepOn ?? true, kept: true, needs_user: 0, done: 0 };
    this.applyCalibration();
  }

  // --- Moonraker ---------------------------------------------------------
  call(method, p = {}) {
    if (!this.up) return Promise.reject(new Error('Not connected to the printer'));
    return this.answer(method, p).then((r) => (r === undefined ? 'ok' : structuredClone(r)));
  }
  async answer(method, p) {
    const o = this.o;
    switch (method) {
      case 'server.connection.identify': return { connection_id: 1 };
      case 'machine.proc_stats': return { moonraker_stats: [{ time: this.time() - 1.5 }, { time: this.time() - .5 }] };
      case 'server.info': return { klippy_connected: true, klippy_state: o.webhooks.state, moonraker_version: 'v0.11.0-4-gb559b9a' };
      case 'machine.system_info': return { system_info: { network: { wlan0: { ip_addresses: [{ family: 'ipv4', address: '192.0.2.42', is_link_local: false }] } } } };
      case 'machine.reboot': this.off(); setTimeout(() => { this.boot(); this.passed = 20 - performance.now() / 1000; this.start(); }, 7000); return;
      case 'machine.shutdown': this.off(); return;
      case 'printer.info': return { state: o.webhooks.state, state_message: o.webhooks.state_message, hostname: 'klipper', software_version: 'v0.13.0-969-gc327bf134' };
      case 'printer.objects.list': return { objects: Object.keys(o) };
      // (as Klipper does: in the round that answers this, every page that is subscribed hears what has changed.  Else a value
      // that is back before the next notice would stay on the page that has asked)
      case 'printer.objects.query': this.profile(); this.publish(); return { eventtime: this.uptime(), status: Object.fromEntries(Object.entries(p.objects).filter(([k]) => o[k]).map(([k, f]) => [k, f ? Object.fromEntries(f.map((x) => [x, o[k][x] ?? null])) : o[k]])) };
      case 'printer.objects.subscribe': this.sent = structuredClone(o); if (o.filament_stock && p.objects.filament_stock) { const { spools, ...rest } = o.filament_stock; return { eventtime: this.uptime(), status: { ...o, filament_stock: rest } }; } return { eventtime: this.uptime(), status: o };
      case 'server.gcode_store': return { gcode_store: this.store.slice(-(p.count || 100)) };
      case 'server.files.list': return FILES.map(({ path, size, modified }) => ({ path, size, modified, permissions: 'rw' }));
      case 'server.files.metadata': { const f = FILES.find((x) => x.path === p.filename); return { ...f.meta, size: f.size, modified: f.modified, uuid: f.uuid ?? `${f.path} ${f.size} ${f.modified}`, thumbnails: f.thumb ? [{ width: 380, height: 285, relative_path: f.thumb }] : undefined }; }
      case 'server.files.delete_file': { const i = FILES.findIndex((x) => 'gcodes/' + x.path === p.path); if (i < 0) throw new Error('File not found'); FILES.splice(i, 1); this.notify('notify_filelist_changed', { action: 'delete_file' }); return {}; }
      // (a key with dots is a field of a record: "filaments.<id>".  Its parents are made, and a record that is empty is gone)
      case 'server.database.get_item': { const v = String(p.key).split('.').reduce((o, k) => (o == null ? undefined : o[k]), this.db); if (v == null) throw Object.assign(new Error(`Key '${p.key}' in namespace '${p.namespace}' not found`), { code: 404 }); return { value: v }; }
      case 'server.database.post_item': { const ks = String(p.key).split('.'); let o = this.db; for (const k of ks.slice(0, -1)) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; } o[ks.at(-1)] = p.value; return { value: p.value }; }
      case 'server.database.delete_item': { const ks = String(p.key).split('.'), o = ks.slice(0, -1).reduce((x, k) => (x == null ? undefined : x[k]), this.db); if (o == null || o[ks.at(-1)] == null) throw Object.assign(new Error(`Key '${p.key}' in namespace '${p.namespace}' not found`), { code: 404 }); const value = o[ks.at(-1)]; delete o[ks.at(-1)]; if (ks.length > 1 && !Object.keys(this.db[ks[0]]).length) delete this.db[ks[0]]; return { value }; }
      case 'printer.gcode.help': { const names = [...Object.getOwnPropertyNames(SimPrinter.prototype), ...Object.keys(this)].filter((k) => /^_?[A-Z][A-Z0-9_]+$/.test(k) && this[k]); return Object.fromEntries(names.map((k) => [k, 'G-Code macro'])); }
      case 'server.webcams.list': return { webcams: this.cams || [] };
      case 'server.history.list': return { count: this.jobs.length, jobs: this.jobs.slice(p.start || 0, (p.start || 0) + (p.limit || 50)).map((j) => ({ ...j, exists: FILES.some((f) => f.path === j.filename) })) };
      case 'printer.gcode.script': return this.script(p.script);
      case 'server.extensions.list': return { agents: this.fdb ? [{ name: 'filament_db', version: '1', type: 'agent', url: '' }] : [] };
      case 'server.extensions.request': return this.agent(p);
      case 'printer.print.start': return this.script(`SDCARD_PRINT_FILE FILENAME="${p.filename}"`);
      case 'printer.print.pause': return this.script('PAUSE');
      case 'printer.print.resume': return this.script('RESUME');
      case 'printer.print.cancel': return this.script('CANCEL_PRINT');
      case 'printer.emergency_stop': return this.shutdown('Shutdown due to webhooks request');
      case 'printer.restart': case 'printer.firmware_restart': return this.restart();
      default: throw new Error(`Method not found: ${method}`);
    }
  }
  off() { this.epoch++; setTimeout(() => { this.up = false; this.emit('close'); }, 100); }
  publish() {
    if (!this.up) return;
    this.sensorStates(); this.slots(); this.changerJob();
    const diff = {};
    for (const [k, v] of Object.entries(this.o)) for (const [f, x] of Object.entries(v)) {
      if (JSON.stringify(x) !== JSON.stringify(this.sent[k]?.[f])) ((diff[k] ||= {})[f] = structuredClone(x), (this.sent[k] ||= {})[f] = structuredClone(x));
    }
    if (Object.keys(diff).length) this.notify('notify_status_update', diff, this.uptime());
  }
  respond(text) { this.store.push({ message: text, type: 'response', time: Date.now() / 1000 }); this.publish(); this.notify('notify_gcode_response', text); }

  // --- the bridge to Filament DB (coreone/host/filament_db_bridge.py) ------
  fdbStatus() {
    const f = this.fdb, on = f.on;
    return { enabled: on, state: on ? 'answering' : 'off', error: null, stale: false, fetched_at: f.fetched_at, filaments: on ? f.items.length : 0,
      spools: on ? f.items.reduce((n, x) => n + x.spools.length, 0) : 0, filaments_without_spools: 0, installed: true, connection: f.connection,
      record: { on: f.record, pending: 0, printing: f.record && this.printing, last: f.last }, moonraker_logs_requests: !!f.logs };
  }
  // What the bridge records at the end of a print: the grams of the file per tool, as far as
  // it got, taken off the spool that each tool had when it began (the real one counts what each tool fed)
  fdbRecord(j, status) {
    const f = this.fdb; if (!f?.on || !f.record || !this.job) return;
    const w = j.metadata.filament_weights || [], prog = status === 'completed' ? 1 : this.o.virtual_sdcard.progress;
    const gtools = w.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0 && i < this.tools), tools = [], skipped = [];
    this.job.used.forEach((t, k) => {
      const g = Math.round(w[gtools[k]] * prog * 10) / 10, b = this.o.filaments.slots?.[t] || {}, a = this.job.had?.[t] || { id: b.spool_id, n: b.changes }, id = a.id;
      if (!(g > 0) || t == null) return;
      const item = f.items.find((x) => x.spools.some((sp) => sp.id === id)), sp = item?.spools.find((x) => x.id === id);
      if (!sp) { skipped.push(`T${t}: no spool of Filament DB`); return; }
      // (one that was changed in between is nobody's.  Taken out once and empty since, all of it was fed from that spool)
      if (!(b.material === '---' && !b.spool_id && b.changes === (a.n || 0) + 1) && ((b.spool_id || null) !== id || b.changes !== a.n)) { skipped.push(`T${t}: its spool changed during the print`); return; }
      sp.weight_g = Math.round((sp.weight_g - g) * 10) / 10; if (sp.left_g != null) sp.left_g = Math.max(0, Math.round(sp.left_g - g));
      tools.push({ tool: t, grams: g, label: [item.name, sp.label].filter(Boolean).join(' ') });
    });
    f.last = { job: j.job_id, file: j.filename.split('/').pop(), status, at: new Date().toISOString(), result: tools.length ? 'recorded' : 'nothing',
      message: tools.length ? 'recorded in Filament DB' : skipped.join('; ') || 'no tool fed filament of a known spool', tools, skipped };
    setTimeout(() => this.notify('notify_agent_event', { agent: 'filament_db', event: 'recorded', data: f.last }), 200);
  }
  fdbTell() { this.notify('notify_agent_event', { agent: 'filament_db', event: 'state', data: this.fdbStatus() }); }
  async agent({ agent, method, arguments: a = {} }) {
    if (agent !== 'filament_db' || !this.fdb) throw Object.assign(new Error(`Agent ${agent} not connected`), { code: 400 });
    const f = this.fdb, bad = (t) => { throw Object.assign(new Error(t), { code: 400 }); };
    if (method === 'status' || method === 'refresh') return this.fdbStatus();
    if (method === 'inventory') return { ...this.fdbStatus(), items: f.on ? f.items : [] };
    if (method === 'switch') {
      if (typeof a.on !== 'boolean') bad('switch takes {"on": true} or {"on": false}');
      if (a.on && !f.connection) bad('there is no connection string yet');
      f.on = a.on; this.fdbTell(); if (f.on) setTimeout(() => this.notify('notify_agent_event', { agent: 'filament_db', event: 'inventory', data: { filaments: f.items.length } }), 300);
      return this.fdbStatus();
    }
    if (method === 'connect') {
      if (typeof a.connection_string !== 'string' || !/^mongodb(\+srv)?:\/\/\S+$/.test(a.connection_string.trim())) bad('that is no connection string of MongoDB: it starts with mongodb+srv:// or mongodb:// and has no spaces');
      f.connection = true; this.fdbTell(); return this.fdbStatus();
    }
    if (method === 'forget') { f.on = false; f.connection = false; this.fdbTell(); return this.fdbStatus(); }
    if (method === 'record') {
      if (typeof a.on !== 'boolean') bad('record takes {"on": true} or {"on": false}');
      f.record = a.on; this.fdbTell(); return this.fdbStatus();
    }
    throw Object.assign(new Error(`filament_db has no method ${method}`), { code: -32601 });
  }
  // [filaments]: which filament each tool has.  What sets a tool's material
  // forgets it
  slots() {
    if (!this.hasSlots) return;
    const f = this.o.filaments; f.slots ||= [];
    f.loaded.forEach((m, i) => { if (f.slots[i]?.material !== m) { if (!this.diskFull) this.notSaved?.delete(i); f.slots[i] = { material: m, vendor: null, name: null, color: null, filament_id: null, spool_id: null }; } });
    // (saved as [save_variables] has it: fil_spool<n>.  notSaved: the tools whose spool could not be)
    const v = this.o.save_variables.variables, now = {}; f.slots.forEach(({ material, changes, ...x }, i) => { const is = Object.values(x).some(Boolean) ? x : null; if (!this.notSaved?.has(i) && JSON.stringify(v[`fil_spool${i}`] ?? null) !== JSON.stringify(is)) now[`fil_spool${i}`] = is; }); if (Object.keys(now).length) this.o.save_variables.variables = { ...v, ...now };
    // (how often each was set or forgotten since Klipper started: a newer port, see next.js)
    if (this.counts) f.slots.forEach((x, i) => { const c = (this.counts[i] ||= { n: 0, is: null }), is = ['vendor', 'name', 'color', 'filament_id', 'spool_id'].map((k) => x[k] || '').join('|'); if (c.is !== null && c.is !== is) c.n++; c.is = is; x.changes = c.n; });
  }
  SET_FILAMENT_SPOOL(a) {
    const t = +a.TOOL, f = this.o.filaments; this.slots();
    if (!(t >= 0 && t < this.tools)) throw new Error(`TOOL=${a.TOOL} out of range 0..${this.tools - 1}`);
    const keys = { VENDOR: 'vendor', NAME: 'name', COLOR: 'color', FILAMENT_ID: 'filament_id', SPOOL_ID: 'spool_id' }, given = Object.keys(keys).filter((k) => a[k] !== undefined);
    if (given.length && f.loaded[t] === '---') throw new Error(`Tool ${t}: no material recorded. Run SET_FILAMENT TYPE=<material> first`);
    if (a.COLOR && !/^#?[0-9a-f]{6}$/i.test(a.COLOR)) throw new Error('COLOR isn\'t a color (rrggbb) or an ID (letters, digits, - and _)');
    const slot = { material: f.loaded[t], vendor: null, name: null, color: null, filament_id: null, spool_id: null };
    for (const k of given) slot[keys[k]] = k === 'COLOR' ? '#' + a.COLOR.replace('#', '').toLowerCase() : a[k] || null;
    // (one that it has already is no change, and is not saved again.  diskFull: nothing can be saved, and it has the spool all the same.  The real one has a new material as well until it starts again, here it keeps the one of before)
    if (Object.keys(slot).some((k) => (f.slots[t][k] || null) !== (slot[k] || null))) { (this.notSaved ||= new Set())[this.diskFull ? 'add' : 'delete'](t); f.slots[t] = slot; this.slots(); if (this.diskFull) throw new Error('Unable to save variable'); }
    this.respond(say(`Tool ${t}: ${f.loaded[t]}${slot.name || slot.vendor ? ` -- ${[slot.vendor, slot.name].filter(Boolean).join(' ')}` : ', no spool named'}`));
  }

  // --- g-code ------------------------------------------------------------
  script(text) {
    const epoch = this.epoch;
    // (a Klipper that has stopped says so on the console, too, to every screen)
    if (this.o.webhooks.state !== 'ready') { const e = new Error(this.o.webhooks.state_message); if (['shutdown', 'error'].includes(this.o.webhooks.state)) this.refuse(e, ''); return Promise.reject(e); }
    const run = this.mutex.then(async () => {
      const o = this.o; let l, ran = false;
      try {
        if (epoch !== this.epoch) throw new Stopped('Klippy Disconnected');
        // (idle_timeout says "Printing" while commands run, whatever they are)
        o.idle_timeout.state = 'Printing'; ran = true; for (l of text.split('\n')) { this.outer = true; await this.run(l); }
      } catch (e) {
        // (after a stop the next line of each script that ran or waited is refused with that)
        if (!(e instanceof Stopped)) { if (!e.asked) this.refuse(e, l); } else if (this.o.webhooks.state === 'shutdown') {
          // (a home has its own words for it, which no macro raises)
          const home = ran && /^(?:G28|SCREEN_HOME)\b/.test(l); this.refuse(Object.assign(new Error(home ? 'Homing failed due to printer shutdown' : this.o.webhooks.state_message), home ? { nested: '' } : {}), home ? l : '');
        }
        throw e;
      } finally { o.idle_timeout.state = 'Ready'; }
    });
    this.mutex = run.catch(() => {});
    return run;
  }
  // An error, as Klipper says it on the console: with several lines all of it as text, and the first one as the error.  said:
  // what the command gets as its answer, before Dockside takes that apart (test/fake-moonraker.mjs).  nested: what was refused
  // is another command that this macro runs, and then the console has it once for each of the two.  bare: the macro hasn't begun
  refuse(e, line) {
    const own = line.trim().split(/\s/, 1)[0].toUpperCase(), name = e.nested ?? (own === 'SCREEN_FEED' ? '_SCREEN_FEED_RUN' : own);
    e.said = RAISES.has(name) && !e.bare ? `Error evaluating 'gcode_macro ${name}:gcode': gcode.CommandError: ${e.message}\n` : e.message;
    const l = e.said.trim().split('\n'); for (let i = name === own ? 1 : 2; i--;) { if (l.length > 1) this.respond(l.map(say).join('\n')); this.respond(`!! ${l[0].trim()}`); }
  }
  async run(line) {
    const sent = this.outer; this.outer = false;   // (a line that somebody has sent, and no step of a macro)
    line = line.trim(); if (!line) return;
    const [, cmd, rest] = /^(\S+)\s*(.*)$/.exec(line);
    const name = cmd.toUpperCase(), classic = /^[A-Z]\d+$/.test(name) && !rest.includes('='), a = classic ? {} : parameters(rest);
    if (name !== 'RESPOND' && !a) throw new Error(`Malformed command '${line}'`);
    if (classic) for (const m of rest.matchAll(/([A-Z])(-?[\d.]*)/g)) a[m[1]] = m[2];
    if (name === 'RESPOND') return void this.respond((/TYPE=command/i.test(rest) ? say : echo)(/MSG=("?)(.*)\1$/.exec(rest)[2]));
    if (!this[name]) throw new Error(`Unknown command:"${cmd}"`);
    if (sent) this.gate(name, a);
    await this[name](a);
  }
  // The port has other words for many of its refusals since hyiger/coreone-indx-klipper#427 (newWords: ?port=next and later).  no:
  // it is said by a macro that this one runs first (see refuse)
  word(now, before) { return this.newWords ? now : before; }
  no(macro, now, before) { throw Object.assign(new Error(this.word(now, before)), { nested: macro }); }
  // Which command may run now, looked at as its turn comes (klippy/extras/indx_gate.py): nothing from outside moves the head while
  // something waits for a hand, or while a file prints.  Of a print that is paused the part is still on the bed, and nothing goes
  // down there (that one since #435, of the same day as the new words).  Nor does a test of the heaters begin while something waits for a hand, and
  // that stays as it is.  (said without the name of a button's command, and not by its macro: see refuse)
  gate(name, a) {
    if (HEATS.has(name)) { const waits = this.occupied ? '' : this.handWaits(); if (waits) throw Object.assign(new Error(`${name[0] === '_' ? 'Nothing was done' : name}: ${waits}.`), { bare: true }); return; }
    if (!HEADS.has(name)) return; const no = (why) => { throw new Error(`${name}: ${why}.`); }, waits = this.handWaits(name === 'INDX_PICK_TOOL' && !this.occupied ? +a.TOOL : -1), is = this.o.indx_toolchanger.job_state; if (waits) no(waits);
    if (this.job && is === 'printing') no(this.word('a file is printing, and only the print can move the head. Run PAUSE first', 'a file is printing, and only the print itself moves the head. PAUSE it first'));
    if (this.newWords && is === 'paused' && TO_BED.has(name) && !(name === 'G28' && !('Z' in a) && ('X' in a || 'Y' in a))) no('not available while a print is paused, because the print is still on the bed. Resume or cancel it first');
  }
  // What waits for a hand, or ''.  (again: a tool that is to be picked, which the cold pull that waits may have lost)
  handWaits(again = -1) {
    const of = (k) => this.o[`gcode_macro ${k}`] || {}, on = (k) => !['none', '', undefined].includes(of(k).step), lf = of('LOAD_FILAMENT'), dock = this.o.indx_toolchanger.calibrating, change = this.waits600();
    if (change && of('M600').step !== 'resuming') return this.word(change, 'the filament change is not done. Answer its prompt, or M600 goes on with it');
    if (lf.waiting || lf.check) return this.word('a filament load is waiting for an answer. Answer its prompt, or run _LOAD_FILAMENT_ABORT to end it', 'a filament load waits for an answer. Answer its prompt, or _LOAD_FILAMENT_ABORT ends it');
    if (of('CHANGE_FILAMENT').waiting) return this.word('a filament change is waiting for an answer. Answer its prompt, or run _CHANGE_FILAMENT_ABORT to end it', 'a filament change waits for an answer. Answer its prompt, or _CHANGE_FILAMENT_ABORT ends it');
    if (of('_FILAMENT_QUEUE').waiting) return this.word('a load of several tools is waiting for an answer. Answer its prompt, or run _CHANGE_ALL_ABORT to end it', 'the load of several tools waits for an answer. Answer its prompt, or _CHANGE_ALL_ABORT ends it');
    if (on('COLD_PULL') && of('COLD_PULL').tool !== again) return this.word('a cold pull is waiting for an answer. Answer its prompt, or run _COLD_PULL_ABORT to end it', 'a cold pull waits for an answer. Answer its prompt, or _COLD_PULL_ABORT ends it');
    if (on('CALIBRATE_PRINTER')) return this.word('the calibration is waiting for an answer. Run CALIBRATE_PRINTER to see its prompt again, or _CAL_STOP to end it', 'the calibration waits for an answer. CALIBRATE_PRINTER shows its question again, _CAL_STOP ends it');
    return dock == null ? '' : `dock ${dock} is being calibrated by hand. ${this.word('Run INDX_DOCK_ACCEPT or INDX_DOCK_ABORT to end that', 'INDX_DOCK_ACCEPT or INDX_DOCK_ABORT ends that')}`;
  }
  async wait(sec) {
    const epoch = this.epoch;
    await new Promise((r) => setTimeout(r, sec * 1000 / this.speed));
    if (epoch !== this.epoch) throw new Stopped('Klippy Disconnected');
  }
  async until(fn) { while (!fn()) await this.wait(.1); }
  msg(t = null) { this.o.display_status.message = t; }
  prompt(title, texts, footer, group) {
    const c = (x) => this.respond(say('action:prompt_' + x));
    c('begin ' + title); for (const t of texts) c('text ' + t);
    if (group) { c('button_group_start'); for (const b of group) c('button ' + b); c('button_group_end'); }
    for (const b of footer) c('footer_button ' + b);
    c('show');
  }
  end() { this.respond(say('action:prompt_end')); }
  get printing() { return ['printing', 'paused'].includes(this.o.print_stats.state); }
  // What the port's macros look at before they move or heat: a print of a file or of a host, or a pause
  get occupied() { return this.printing || !!this.ofHost || !!this.o.pause_resume.is_paused; }
  // A print that a host streams to the pseudo-terminal: print_stats stays at
  // standby for it, also paused; the changer says it (as the port does)
  // G-code positions are the machine's less an offset (G92, SET_GCODE_OFFSET);
  // gcode_move.position is the machine's, as Klipper says it
  shift = [0, 0, 0, 0];
  machine() { return this.o.gcode_move.gcode_position.map((v, i) => +(v + (this.shift[i] || 0)).toFixed(3)); }
  async G92(a) { const m = this.machine(); ['X', 'Y', 'Z'].forEach((k, i) => { if (a[k] !== undefined) { this.shift[i] = m[i] - +a[k]; this.o.gcode_move.gcode_position[i] = +a[k]; } }); this.o.gcode_move.position = this.machine(); }
  async SET_GCODE_OFFSET(a) { const m = this.machine(); ['X', 'Y', 'Z'].forEach((k, i) => { if (a[k] !== undefined) { this.shift[i] = +a[k]; this.o.gcode_move.gcode_position[i] = m[i] - this.shift[i]; } }); this.o.gcode_move.homing_origin = this.o.gcode_move.homing_origin.map((v, i) => { const k = 'XYZ'[i]; return k && a[k] !== undefined ? +a[k] : v; }); this.o.gcode_move.position = this.machine(); }
  // (marked: the host has said that it begins, HOST_PRINT.  Without that a print is seen by its moves only)
  hostJob(on, marked = true) { if (on && !this.ofHost) { this.o.indx_toolchanger.host_prints++; this.left = !!this.o.pause_resume.is_paused; }   // (left: a pause of before is not one of this print)
    this.ofHost = !!on; this.rests = false; this.changerJob(); }
  // (rests: the host has paused its print itself.  handed: it has given that print to the printer as a file, and when the file
  // is done nothing is left of it, though the host has not said so yet)
  changerJob() {
    this.o.gcode_move.position = this.machine(); const tc = this.o.indx_toolchanger, pr = this.o.pause_resume, host = this.ofHost ? `host ${tc.host_prints}` : null;
    if (this.job && host && this.lastJob === host) this.handed = host;
    const runs = this.job || (host !== this.handed && host) || null; this.lastJob = runs;
    if (!pr.is_paused) this.left = false; const own = pr.is_paused && !this.left;
    tc.job_state = !runs ? 'none' : own || (this.job ? this.o.print_stats.state === 'paused' : this.rests) ? 'paused' : 'printing';
    // (each print and each pause has its number)
    if (runs && runs !== this.numbered) { this.numbered = runs; tc.job = (tc.job ?? 0) + 1; } if (pr.is_paused && !this.pausing) pr.pause_count++; this.pausing = pr.is_paused;
    tc.host_print = !!this.ofHost; tc.print_active = this.occupied; tc.pause_without_print = !!this.o.pause_resume.is_paused && !this.printing && !this.ofHost; }
  // [nozzle, bed] of a material, as [filaments] finds them: its own section,
  // else the material it is another name for, or the longest one it begins with
  // (another name only as a variant: TPU-95A.  A newer port has that for all of them: next.js)
  temps(x) {
    const at = TEMPS[x] || ALIASES[x] ? x : [...Object.keys(TEMPS).filter((k) => this.begins(String(x), k)), ...Object.keys(ALIASES).filter((k) => variant(String(x), k))].sort((a, b) => b.length - a.length)[0], base = ALIASES[at] || at;
    return this.profiles[x] || this.profiles[base] || TEMPS[base] || null;
  }
  begins(x, of) { return x.startsWith(of); }
  fil(t) { return this.temps(this.o.filaments.loaded[t]) || TEMPS.PLA; }
  LIST_FILAMENTS() {
    const f = this.o.filaments, names = [...new Set([...Object.keys(TEMPS), ...Object.keys(this.profiles)])].sort();
    this.respond(['Loaded:', ...f.loaded.map((x, i) => `  tool ${i}: ${x}${i === f.active_tool ? '   <- active' : ''}`), 'Known materials:',
      ...names.map((n) => { const [noz, bed] = this.temps(n); return `  ${n.padEnd(6)} nozzle ${String(noz).padStart(3)}  bed ${String(bed).padStart(3)}  probe ${noz >= 255 ? 170 : 150}${this.profiles[n] ? '  (custom)' : ''}`; })].map((l) => say(l.trim())).join('\n'));
  }
  // What [filaments] says of the tool in the head
  profile() { const f = this.o.filaments, x = f.loaded[f.active_tool], t = this.temps(x); f.name = x ?? '---'; f.has_parameters = !!t; [f.nozzle, f.bed] = t || TEMPS.PLA; }
  refusePrint(name) { if (this.occupied) throw new Error(`${name}: not while a print is running or paused`); }

  async heat(t) { this.o.extruder.target = t; const tc = this.o.indx_toolchanger; if (tc.tool >= 0) tc.targets[tc.tool] = t; await this.until(() => this.tooWarm() || this.o.extruder.temperature >= t - 1.5); }
  async pick(t, quiet) {
    const tc = this.o.indx_toolchanger;
    if (tc.state === 'unknown_nozzle') throw new Error("The printer doesn't know which nozzle is in the INDX head. Say which dock to park it in (INDX_PARK_NOZZLE DOCK=<n>)");
    if (this.o.toolhead.homed_axes === '') { this.msg('Homing'); this.xy(true); await this.wait(1.2); this.o.toolhead.homed_axes = 'xy'; if (!quiet) this.msg(); }
    if (tc.tool === t) return;
    tc.busy = true; await this.wait(.9);
    if (tc.tool >= 0) { tc.targets[tc.tool] = 0; this.hold(-1); await this.wait(.5); }
    if (t >= 0) this.hold(t);
    tc.busy = false; tc.stats.changes++; tc.notice = null;
  }
  hold(t) {
    this.o.indx_toolchanger.tool = t; this.o.filaments.active_tool = t; this.o.indx_head.nozzle_present = t < 0 ? 'absent' : 'present';
    if (!this.o.print_stats.state.startsWith('print')) this.o.extruder.target = 0;
    if (t >= 0 && this.job) this.o.extruder.temperature = Math.max(this.o.extruder.temperature - 45, 30);
    else if (t < 0) this.o.extruder.temperature = Math.min(this.o.extruder.temperature, 40);
  }
  async dock() { this.o.extruder.target = 0; await this.pick(-1, true); this.msg(); }
  // The hand at the printer: pulls out, and pushes in, some seconds after it is asked
  hand(t, present, after = 2.6) { const epoch = this.epoch; setTimeout(() => { if (epoch === this.epoch) this.o.indx_filament_sensors.filament_detected[t] = present; }, after * 1000 / this.speed); }

  // Commands that menus use
  async T(t) { await this.pick(t); }
  async INDX_PICK_TOOL(a) { this.msg(`Picking T${a.TOOL}`); await this.pick(+a.TOOL); this.msg(); }
  // --- screen.cfg ---------------------------------------------------------
  // What a screen sends in front of a script that is for a printer at rest.  Its own commands look by
  // themselves (LOST: a head that lost its nozzle in a print may get one in the pause)
  // (its text is in the printer's configuration, and says what it looks for: here only by the names)
  checks = '{% if printer.print_stats.state == "printing" or printer.indx_toolchanger.print_active %}…{% endif %}{% if printer.indx_toolchanger.calibrating is not none %}…{% endif %}';
  async _SCREEN_CHECK(a) { this.screenCheck(a?.LOST); }
  // ... as a macro runs it before it does anything
  looks(lost) { try { this.screenCheck(lost); } catch (e) { e.nested = '_SCREEN_CHECK'; throw e; } }
  screenCheck(lost = false) {
    const { state } = this.o.print_stats, tc = this.o.indx_toolchanger, gone = lost && !(tc.tool >= 0), step = (k) => !['none', '', undefined].includes(this.o[`gcode_macro ${k}`]?.step); this.changerJob();
    if (state === 'printing') throw new Error('You can\'t do this while a print is running');
    if (state === 'paused' && !gone) throw new Error('You can\'t do this while a print is paused. Resume or cancel it first.');
    if (state !== 'paused' && tc.print_active && !(gone && this.o.pause_resume.is_paused)) throw new Error(tc.pause_without_print ? 'You can\'t do this while the printer is paused (there\'s no print, but the printer is still paused: run CANCEL_PRINT or CLEAR_PAUSE to end that)' : 'You can\'t do this while a print from a host is running or paused');
    if (tc.calibrating != null) throw new Error(`Dock ${tc.calibrating} is being calibrated by hand. Run INDX_DOCK_ACCEPT or INDX_DOCK_ABORT first.`);
    const lf = this.o['gcode_macro LOAD_FILAMENT']; if (lf.waiting || lf.check) throw new Error(`The load of tool ${lf.tool} is waiting for an answer. Finish or abort it first.`);
    if (this.o['gcode_macro CHANGE_FILAMENT'].waiting || this.o['gcode_macro _FILAMENT_QUEUE'].waiting) throw new Error('A filament change is waiting for an answer. Finish or abort it first.');
    if (step('COLD_PULL')) throw new Error('A cold pull is waiting for its next step. Finish or abort it first.');
    if (step('CALIBRATE_PRINTER')) throw new Error('The calibration is waiting for an answer. Finish or stop it first.');
  }
  async SCREEN_HOME(a) { this.looks(); await this.G28(a?.AXES === 'XY' ? { X: '', Y: '' } : {}); }
  async SCREEN_PICK(a) { this.looks(true); await this.INDX_PICK_TOOL(a); }
  async SCREEN_PARK() { this.looks(); await this.P0(); }
  async SCREEN_MOVE(a) { this.looks(); const n = 6; this.rel = true; for (let i = 0; i < n; i++) await this.G1({ ...(a.X && { X: a.X / n }), ...(a.Y && { Y: a.Y / n }), ...(a.Z && { Z: a.Z / n }) }); this.rel = false; }
  async SCREEN_FEED(a) {
    const mm = +a.LENGTH, held = this.o.indx_toolchanger.tool, t = this.o.extruder.temperature, need = Math.max(170, (this.temps(this.o.filaments.loaded[held]) || [0])[0] - 30); this.looks();
    if (!mm || Math.abs(mm) > 10) throw new Error('SCREEN_FEED needs TOOL=<n> and LENGTH=<mm>, at most 10 mm. Use a negative length to pull.');
    if (held < 0) throw new Error('SCREEN_FEED: there is no tool in the head');
    if (+a.TOOL !== held) throw new Error(`SCREEN_FEED: tool ${a.TOOL} is not in the head, tool ${held} is`);
    if (t < need) throw new Error(`SCREEN_FEED: the nozzle is at ${Math.floor(t)} C. Heat it to at least ${need} C before feeding filament.`);
    this.feedCheck?.(a);
    this.msg(mm < 0 ? 'Pulling back' : 'Pushing'); await this.wait(Math.abs(mm) / 5); this.msg();
  }
  async INDX_RELEASE_NOZZLE() {
    const { tool } = this.o.indx_toolchanger; this.refusePrint('INDX_RELEASE_NOZZLE');
    if (this.o.indx_head.nozzle_present !== 'present') throw new Error('There is no nozzle in the head');
    const keep = 'Keep your hands clear.', no = 'Cancel|RESPOND TYPE=command MSG=action:prompt_end|secondary';
    if (tool >= 0) return this.prompt('Release a stuck nozzle', [`The head is holding the nozzle of tool ${tool}. Dock ${tool} must be empty, so check it first.`, `The head will move slowly into the dock, open its lock and back out. ${keep}`], [`Release|_RELEASE_NOZZLE_RUN DOCK=${tool}|primary`, no]);
    const n = Array.from({ length: this.tools }, (_, i) => i);
    this.prompt('Release a stuck nozzle', ["The printer doesn't know which nozzle the head is holding. Which dock did it come from? That dock must be empty.", `The head will move slowly into it, open its lock and back out. ${keep}`], [no], n.map((i) => `Dock ${i}|_RELEASE_NOZZLE_RUN DOCK=${i}|secondary`));
  }
  async _RELEASE_NOZZLE_RUN(a) { this.end(); this.o.extruder.target = 0; await this.INDX_PARK_NOZZLE(a); }
  async P0() { this.msg('Parking'); await this.dock(); }
  xy(on) { const e = this.o.stepper_enable; e.steppers = { ...e.steppers, stepper_x: on, stepper_y: on }; }
  async SET_STEPPER_ENABLE(a) { const e = this.o.stepper_enable; e.steppers = { ...e.steppers, [a.STEPPER]: a.ENABLE !== '0' }; }
  async G28(a) { this.msg('Homing'); this.xy(true); if (!('X' in a) && this.o.indx_toolchanger.tool < 0) await this.pick(0, true);
    // (as the port: X and Y are said to be homed from the first move on, and not any more when it fails)
    const h = this.o.toolhead, z = /z/.test(h.homed_axes) ? 'z' : ''; h.homed_axes = `xy${z}`; this.publish(); await this.wait(2.5);
    if (this.homeFails) { this.homeFails = false; h.homed_axes = z; this.msg(); throw new Error('Homing failed: no stop was found'); }
    h.homed_axes = 'X' in a ? `xy${z}` : 'xyz'; this.msg(); }
  async M400() {} async G4() {}
  async G91() { this.rel = true; } async G90() { this.rel = false; }
  async G1(a) {
    if (!this.o.toolhead.homed_axes) throw new Error('Must home axis first');
    const g = [...this.o.gcode_move.gcode_position]; ['X', 'Y', 'Z'].forEach((k, i) => { if (a[k] !== undefined) g[i] = this.rel ? g[i] + +a[k] : +a[k]; });
    const { axis_minimum: lo, axis_maximum: hi } = this.o.toolhead;
    if (g.slice(0, 3).some((v, i) => v + (this.shift[i] || 0) < lo[i] || v + (this.shift[i] || 0) > hi[i])) throw new Error(`Move out of range: ${g.slice(0, 3).map((v) => v.toFixed(3)).join(' ')} [0.000]`);
    await this.wait(.08); this.o.gcode_move.gcode_position = g;
  }
  async M109(a) { await this.heat(+a.S); }
  async M84() { this.o.toolhead.homed_axes = ''; this.xy(false); }
  async M104(a) { const tc = this.o.indx_toolchanger; this.o.extruder.target = +a.S; if (tc.tool >= 0) tc.targets[tc.tool] = +a.S; }
  async SET_INDX_TOOL_TEMPERATURE(a) { this.o.indx_toolchanger.targets[+a.TOOL] = +a.TARGET; if (this.o.indx_toolchanger.tool === +a.TOOL) this.o.extruder.target = +a.TARGET; }
  async M140(a) { this.o.heater_bed.target = +a.S; }
  async TURN_OFF_HEATERS() { this.o.extruder.target = 0; this.o.heater_bed.target = 0; this.o.indx_toolchanger.targets.fill(0); }
  async M106(a) { this.o.fan.speed = +a.S / 255; } async M107() { this.o.fan.speed = 0; }
  // (one that is held gets it when it is released)
  async SET_FAN_SPEED(a) { const k = `fan_generic ${a.FAN}`, c = this.o.chamber_protection; if (c?.held_fans?.includes(k)) this.air.wanted[k] = +a.SPEED; else this.o[k].speed = +a.SPEED; }
  async SET_LED(a) { this.o[`led ${a.LED}`].color_data = [[0, 0, 0, +a.WHITE]]; }
  async SET_PIN(a) { this.o[`output_pin ${a.PIN}`].value = +a.VALUE; }
  async M220(a) { this.o.gcode_move.speed_factor = +a.S / 100; } async M221(a) { this.o.gcode_move.extrude_factor = +a.S / 100; }
  // (what is not named stays, as with the printer)
  async SET_NOZZLE(a) { const i = +a.TOOL; const old = this.o.indx_nozzles.nozzles[i]; this.o.indx_nozzles.nozzles[i] = { diameter: a.DIAMETER === undefined ? old.diameter : +a.DIAMETER, high_flow: a.HIGH_FLOW === undefined ? old.high_flow : a.HIGH_FLOW === '1', hardened: a.HARDENED === undefined ? old.hardened : a.HARDENED === '1' }; this.cal.stale[i] = true; this.saved.stale[i] = true; this.o.indx_nozzles.stale_offsets = [...this.cal.stale]; }
  async INDX_SET_TOOL(a) { this.o.indx_toolchanger.state = 'ready'; this.hold(+a.TOOL); this.o.indx_toolchanger.notice = null; }
  async INDX_PARK_NOZZLE(a) { this.o.indx_toolchanger.busy = true; await this.wait(2.5); Object.assign(this.o.indx_toolchanger, { busy: false, state: 'ready', notice: null }); this.hold(-1); this.respond(say(`The nozzle is in dock ${a.DOCK}`)); }
  // FOR_PROBING heats, and leaves the nozzle warm.  A sequence alone does
  // not heat, and Klipper pushes nothing through a cold nozzle
  async INDX_CLEAN_NOZZLE(a) {
    const t = this.o.indx_toolchanger.tool; if (t < 0) throw new Error('There is no tool in the INDX head');
    if (a.FOR_PROBING) { this.msg('Cleaning the nozzle'); await this.heat(this.fil(t)[0]); await this.wait(2); this.bin(8.6); this.o.extruder.target = this.o.indx_toolchanger.targets[t] = 170; await this.until(() => this.o.extruder.temperature < 172); this.msg(); return; }
    if (/purge/.test(a.SEQUENCE) && !this.o.extruder.can_extrude) throw new Error("Extrude below minimum temp\nSee the 'min_extrude_temp' config option for details");
    this.msg('Cleaning the nozzle'); await this.wait(4); this.msg();
  }
  async WASTEBIN(a) { if (a.EMPTIED) { this.o.save_variables.variables = { ...this.o.save_variables.variables, wastebin_fill: 0 }; this.o['gcode_macro WASTEBIN'].warned = false; } }
  async _WASTEBIN_EMPTIED() { this.end(); await this.WASTEBIN({ EMPTIED: 1 }); }
  // (the printer numbers every question that it asks, delayed prints and offers alike, and goes on counting
  // after a start of Klipper: two delayed prints do not have numbers that follow each other)
  question() { return this.asked = (this.asked ?? 40) + 1; }
  offerIs(a) { return a.OFFER === undefined || +a.OFFER === this.offer; }   // (an answer to an earlier offer does nothing)
  offers(t) { this.offer = this.question(); this.askLoad(t); }
  askLoad(t) {
    const n = this.offer;
    this.prompt(`Filament in tool ${t}`, [`Filament was inserted into tool ${t}, which was empty. Choose the material:`], [`Not now|_AUTOLOAD_DISMISS TOOL=${t} OFFER=${n}|secondary`], ['PLA', 'PETG', 'ASA', 'PC', 'TPU'].map((x) => `${x}|_AUTOLOAD_LOAD TOOL=${t} FILAMENT=${x} OFFER=${n}${this.choose || ''}|primary`));
  }
  async _AUTOLOAD_DISMISS(a = {}) { if (this.offerIs(a)) this.end(); }
  async _AUTOLOAD_LOAD(a) { if (!this.offerIs(a)) throw new Error(`That prompt to load tool ${a.TOOL} has expired. To load the tool, run LOAD_FILAMENT TOOL=${a.TOOL}`); this.offerFree(+a.TOOL); this.end(); await this.LOAD_FILAMENT(a); }
  // (in a print, or while something else waits for an answer, the offer can't be taken, and stays.  Since 2026-12-22, for
  // hyiger/coreone-indx-klipper#307: so not with ?port=old)
  offerFree(t) {
    if (this.occupied) throw new Error(this.word(`You can't load tool ${t} while a print is running or paused`, `The load of tool ${t}: not while a print is running or paused`));
    if (this.handWaits()) throw new Error(this.word(`You can't load tool ${t} yet. Another load, a filament change, a cold pull, or the calibration is waiting for an answer. Finish or abort it first.`, `The load of tool ${t}: another load, a filament change, a cold pull or the calibration waits for an answer. Finish or abort it first`));
  }
  async PRINT_AFTER(a) {
    const m = this.o['gcode_macro PRINT_AFTER']; if (a.CANCEL) { if (a.ID !== undefined && +a.ID !== m.id) throw new Error(NOT_THAT); m.file = ''; if (m.asking) { m.asking = false; this.end(); } return this.respond(echo('The delayed print is cancelled.')); }
    this.refusePrint('PRINT_AFTER'); if (m.id !== undefined) m.id = this.question(); m.file = a.FILE; m.delay = (+a.HOURS || 0) * 3600 + (+a.MINUTES || 0) * 60 + (+a.SECONDS || 0); if (m.delay < 1 || m.delay > 86400) { m.file = ''; throw new Error('PRINT_AFTER: HOURS, MINUTES and SECONDS together are how long to wait - more than nothing, 24 hours at most'); }
    if (this.INDX_TOOL_MAPPING) await this.INDX_TOOL_MAPPING({ KEEP: '1' });   // the tools that it is to print with: as they are mapped now
    const secs = m.delay; this.respond(echo(`The print of ${a.FILE} will start in ${Math.floor(secs / 3600)} h ${Math.floor((secs % 3600) / 60)} min${secs % 60 ? ` ${secs % 60} s` : ''}, if the printer is free then. To cancel it, run PRINT_AFTER CANCEL=1`));
  }
  // Its time has come, and another print ran since: the printer asks
  async _PRINT_AFTER_START() {
    const m = this.o['gcode_macro PRINT_AFTER']; if (!m.file || m.asking) return; m.asking = true;
    this.prompt('Is the plate clear?', [`${m.file} is due to start, but another print has run since it was scheduled.`, 'Remove the other print from the plate so that this one can start.'], [`Start print|_PRINT_AFTER_CLEAR ID=${m.id}${this.jobsRun ? ` JOBS=${this.jobsRun()}` : ''}|primary`, `Cancel print|PRINT_AFTER CANCEL=1 ID=${m.id}|error`]);
  }
  async _PRINT_AFTER_CLEAR(a = {}) {
    const m = this.o['gcode_macro PRINT_AFTER'], f = m.file; if (!m.asking) throw new Error('No delayed print is waiting for a clear plate'); if (a.ID !== undefined && +a.ID !== m.id) throw new Error(NOT_THAT);
    m.asking = false; m.file = ''; this.end(); await this.late(f);
  }
  // The delayed print starts, with the tools as they were mapped when it was set
  async late(f) { if (this.o.indx_tool_mapping.kept) await this.INDX_TOOL_MAPPING({ RESTORE: '1' }); await this.SDCARD_PRINT_FILE({ FILENAME: f }); }
  async INDX_TOOL_MAPPING(a) {
    const m = this.o.indx_tool_mapping;
    if (a.KEEP === '1') { this.kept = structuredClone({ enabled: m.enabled, gcode_to_tool: m.gcode_to_tool, joins: m.joins }); m.kept = true; }
    else if (a.RESTORE === '1') { if (!this.kept) throw new Error('No tool mapping was set aside. INDX_TOOL_MAPPING KEEP=1 does that'); Object.assign(m, this.kept, { kept: false }); this.kept = null; }
    else throw new Error('INDX_TOOL_MAPPING needs KEEP=1, RESTORE=1 or DROP=1');
  }

  // --- filament.cfg ------------------------------------------------------
  // (a material that is set is a spool that nobody has named yet, also when it is the material that it was.  One without
  // temperatures is kept as well, and the printer says so: cmd_SET_FILAMENT in klippy/extras/filaments.py)
  SET_FILAMENT(a) {
    const t = +a.TOOL, x = String(a.TYPE).toUpperCase(), f = this.o.filaments; if (!(t >= 0 && t < this.tools)) throw new Error(`TOOL=${a.TOOL} is out of range (0..${this.tools - 1})`); if (this.diskFull) throw new Error('Unable to save variable'); f.loaded[t] = x; if (f.slots) f.slots[t] = null; this.slots();
    const has = this.temps(x); this.respond(say(`Tool ${t}: ${x === '---' ? 'material cleared' : has ? `${a.TYPE} -- nozzle ${has[0]}C` : `'${x}' was saved, but it isn't a known material, so the printer has no temperatures for it. Add [filaments ${x}], or set them with M865. Known: ${Object.keys(TEMPS).sort().join(', ')}`}`));
  }
  async UNLOAD_FILAMENT(a) {
    const t = +a.TOOL; this.refusePrint('UNLOAD_FILAMENT');
    this.msg(`Unloading T${t}`); await this.pick(t, true); this.msg(`Unloading T${t}`);
    await this.heat(this.fil(t)[0]); await this.wait(2.5);
    this.o.filaments.loaded[t] = '---'; await this.dock();
    this.respond(echo(`Tool ${t} is unloaded. The filament is 55 mm back from the nozzle. Pull it out of the tool by hand.`));
    this.hand(t, false);
  }
  async LOAD_FILAMENT(a) {
    const t = +a.TOOL, type = (a.FILAMENT || 'PLA').toUpperCase(), lf = this.o['gcode_macro LOAD_FILAMENT'];
    this.refusePrint('LOAD_FILAMENT'); this.nozzle(a);
    if (!a.QUEUED) this.o['gcode_macro _FILAMENT_QUEUE'].loads = [];
    this.msg(`Loading T${t}`); await this.pick(t, true); await this.wait(.8);
    this.notesLoad(t, type); Object.assign(lf, { tool: t, waiting: true, check: false, load: this.question() }); this.msg('Insert the filament');
    this.prompt(`Load ${type} into tool ${t}`, ['Push the filament into the tool until it reaches the drive gears. Do not force it.'], [`Continue|_LOAD_FILAMENT_RUN${this.loadNo}|primary`, `Abort|_LOAD_FILAMENT_ABORT${this.loadNo}|error`]);
    this.hand(t, true);
  }
  // (what the tool gets is noted when its load asks for the filament.  A newer port notes it when it is fed: next.js)
  notesLoad(t, type) { const f = this.o.filaments; f.loaded[t] = type; if (this.hasSlots) f.slots[t] = null; this.slots(); }
  feeds() {}
  nozzle(a) { if (a.NOZZLE) { const hf = /HF$/.test(a.NOZZLE); this.o.indx_nozzles.nozzles[+a.TOOL] = { diameter: parseFloat(a.NOZZLE), high_flow: hf, hardened: a.HARDENED === undefined ? this.o.indx_nozzles.nozzles[+a.TOOL].hardened : a.HARDENED === '1' }; this.cal.stale[+a.TOOL] = this.saved.stale[+a.TOOL] = true; this.o.indx_nozzles.stale_offsets = [...this.cal.stale]; } }
  // (each of its buttons has the number of the load that it is about)
  get loadNo() { return ` LOAD=${this.o['gcode_macro LOAD_FILAMENT'].load}`; }
  ofLoad(a) { if (a?.LOAD !== undefined && +a.LOAD !== this.o['gcode_macro LOAD_FILAMENT'].load) throw new Error('This button belongs to an earlier load, so nothing was done. Answer the current prompt.'); }
  async _LOAD_FILAMENT_RUN(a) {
    const lf = this.o['gcode_macro LOAD_FILAMENT']; this.ofLoad(a);
    if (!lf.waiting) throw new Error('No load is waiting for filament. Start with LOAD_FILAMENT.');
    if (!this.o.indx_filament_sensors.filament_detected[lf.tool]) throw new Error(`The sensor of tool ${lf.tool} sees no filament. Push the filament in, then press Continue again.`);
    this.end(); lf.waiting = false; this.feeds(lf); await this.feed(lf.tool);
  }
  async feed(t) {
    this.msg(`Loading T${t}`); await this.heat(this.fil(t)[0]); await this.wait(3.5);
    this.bin(8.6); this.o['gcode_macro LOAD_FILAMENT'].check = true; this.msg('Did it come out?');
    this.prompt(`Load tool ${t}`, ['Did filament come out of the nozzle in the right color?', 'If not, push the filament further in until it reaches the drive gears, then press Feed again.'], [`Yes|_LOAD_FILAMENT_DONE${this.loadNo}|primary`, `Feed again|_LOAD_FILAMENT_AGAIN${this.loadNo}|secondary`, ...(this.lastAbort ? [`Abort|_LOAD_FILAMENT_ABORT${this.loadNo}|error`] : [])]);
  }
  async _LOAD_FILAMENT_AGAIN(a) { this.ofLoad(a); this.end(); await this.feed(this.o['gcode_macro LOAD_FILAMENT'].tool); }
  async _LOAD_FILAMENT_DONE(a) {
    const lf = this.o['gcode_macro LOAD_FILAMENT']; this.ofLoad(a); this.end(); lf.check = false; await this.dock(); this.respond(echo(`Tool ${lf.tool} is loaded.`)); await this.next();
  }
  CLEAR_FILAMENT(a) { const t = a.TOOL === undefined ? this.o.indx_toolchanger.tool : +a.TOOL; if (!(t >= 0 && t < this.tools)) throw new Error('No tool selected'); if (this.diskFull) throw new Error('Unable to save variable'); this.o.filaments.loaded[t] = '---'; this.respond(say(`Tool ${t}: material cleared`)); }
  // (also when it has fed and asks about it.  In a print it only ends, and touches nothing of that print)
  async _LOAD_FILAMENT_ABORT(a) {
    const lf = this.o['gcode_macro LOAD_FILAMENT']; this.ofLoad(a); this.end(); if (!lf.waiting && !lf.check) return void this.respond(echo('There\'s no load to abort'));
    Object.assign(lf, { waiting: false, check: false }); this.o['gcode_macro _FILAMENT_QUEUE'].loads = [];
    if (this.occupied) return void this.respond(echo(`The load of tool ${lf.tool} has ended. A print is active, so its heaters were left alone. [filaments] has what the load was to be: CLEAR_FILAMENT TOOL=${lf.tool} if the tool has no filament.`));
    this.o.extruder.target = 0; this.msg(); this.respond(echo(`Load aborted. Tool ${this.o['gcode_macro LOAD_FILAMENT'].tool} is in the head, in the waste bin, and [filaments] has what the load was to be.`));
  }
  async next() { const q = this.o['gcode_macro _FILAMENT_QUEUE']; if (q.loads.length) { const l = q.loads[0]; q.loads = q.loads.slice(1); await this.run(`LOAD_FILAMENT ${l} QUEUED=1`); } }
  async CHANGE_FILAMENT(a) {
    const t = +a.TOOL, cf = this.o['gcode_macro CHANGE_FILAMENT'], had = this.o.filaments.loaded[t];
    this.refusePrint('CHANGE_FILAMENT'); Object.assign(cf, { tool: t, type: a.FILAMENT || had, args: a });
    if (had !== '---') await this.UNLOAD_FILAMENT({ TOOL: t });
    cf.waiting = true; this.msg(`Change T${t}`);
    this.prompt(`Change filament in tool ${t}`, [`Pull the old filament out of tool ${t}.${a.NOZZLE ? ` Change the nozzle of tool ${t} now: ${a.NOZZLE}.` : ''} Do not insert the new filament yet. The tool will be picked up and taken to the waste bin first.`], ['Continue|_CHANGE_FILAMENT_LOAD|primary', 'Abort|_CHANGE_FILAMENT_ABORT|error']);
  }
  async _CHANGE_FILAMENT_LOAD() { const cf = this.o['gcode_macro CHANGE_FILAMENT']; if (!cf.waiting) throw new Error(this.word('No filament change is waiting. Start with CHANGE_FILAMENT.', 'No change is waiting: start with CHANGE_FILAMENT')); this.end(); cf.waiting = false; this.o.indx_filament_sensors.filament_detected[cf.tool] = false; await this.LOAD_FILAMENT({ ...cf.args, TOOL: cf.tool, FILAMENT: cf.type }); }
  async _CHANGE_FILAMENT_ABORT() { this.end(); this.o['gcode_macro CHANGE_FILAMENT'].waiting = false; this.msg(); this.respond(echo(`Change aborted. Tool ${this.o['gcode_macro CHANGE_FILAMENT'].tool} is in its dock, unloaded; nothing was told about a new filament or nozzle.`)); }
  async PURGE_FILAMENT(a) { const t = +a.TOOL; this.refusePrint('PURGE_FILAMENT'); if (this.o.filaments.loaded[t] === '---') throw new Error(`Tool ${t} has no filament: LOAD_FILAMENT TOOL=${t}`); this.msg(`Purging T${t}`); await this.pick(t, true); this.msg(`Purging T${t}`); await this.heat(this.fil(t)[0]); await this.wait(3); if (!this.o.extruder.can_extrude) throw new Error('Extrude below minimum temp'); this.bin(8.6); await this.dock(); this.respond(echo(`Tool ${t}: ${(+a.LENGTH || 25).toFixed(1)} mm of filament purged.`)); }
  list(a, want) { return a.TOOLS ? a.TOOLS.split(',').map(Number) : this.o.filaments.loaded.map((x, i) => (want(x) ? i : -1)).filter((i) => i >= 0); }
  async UNLOAD_ALL(a) { const ts = this.list(a, (x) => x !== '---'); for (const t of ts) await this.UNLOAD_FILAMENT({ TOOL: t }); this.respond(echo(`Unloaded: tools ${ts.join(', ')}. Each filament is 55 mm back from its nozzle: pull them out of the tools by hand.`)); }
  async LOAD_ALL(a) { const ts = this.list(a, (x) => x === '---'); this.o['gcode_macro _FILAMENT_QUEUE'].loads = ts.map((t) => `TOOL=${t} FILAMENT=${a.FILAMENT || 'PLA'}`); await this.next(); }
  async CHANGE_ALL(a) {
    const ts = this.list(a, (x) => x !== '---'), q = this.o['gcode_macro _FILAMENT_QUEUE'], was = [...this.o.filaments.loaded];
    for (const t of ts) if (was[t] !== '---') await this.UNLOAD_FILAMENT({ TOOL: t });
    q.loads = ts.map((t) => `TOOL=${t} FILAMENT=${a.FILAMENT || (was[t] === '---' ? 'PLA' : was[t])}`); q.waiting = true; this.msg('Pull the filaments out');
    this.prompt(`Change the filament in tools ${ts.join(', ')}`, ['The tools are unloaded. Pull the old filament out of each one by hand.', 'Press Continue and the printer will pick up each tool in turn and ask for its new filament at the waste bin.'], ['Continue|_CHANGE_ALL_LOAD|primary', 'Abort|_CHANGE_ALL_ABORT|error']);
  }
  async _CHANGE_ALL_LOAD() { const q = this.o['gcode_macro _FILAMENT_QUEUE']; if (!q.waiting) throw new Error(this.word('No filament change of several tools is waiting. Start with CHANGE_ALL.', 'No change of several tools waits: start with CHANGE_ALL')); this.end(); q.waiting = false; this.o.indx_filament_sensors.filament_detected = this.o.filaments.loaded.map((x) => x !== '---'); await this.next(); }
  async _CHANGE_ALL_ABORT() { this.end(); Object.assign(this.o['gcode_macro _FILAMENT_QUEUE'], { loads: [], waiting: false }); this.msg(); this.respond(echo('Change aborted: the tools are unloaded and in their docks.')); }

  // --- M600, the change in a print ----------------------------------------
  async M600(a = {}) {
    this.changerJob(); const m = this.o['gcode_macro M600'], tc = this.o.indx_toolchanger, pr = this.o.pause_resume, bin = this.o.indx_nozzle_cleaner, mine = pr.is_paused && !!m.step && m.pause === pr.pause_count && m.job === tc.job;
    if (!this.printing && !this.ofHost) throw new Error('M600 changes filament during a print. When there\'s no print, use CHANGE_FILAMENT');
    // (since #435 it fetches the nozzle that came off while it waited, and asks its last question again)
    if (tc.tool < 0 && mine && this.goesOn600 && m.step !== 'resuming' && tc.state === 'ready') await this.pick(m.tool);
    const t = tc.tool; if (t < 0) throw new Error('M600: there\'s no tool in the head');
    if (a.TOOL !== undefined && +a.TOOL !== t) throw new Error(`M600: tool ${a.TOOL} is not in the head, tool ${t} is. No filament was changed.`);
    if (mine && m.step === 'resuming' && !this.goesOn600) return this.respond('!! The filament change stopped in its last step, and the nozzle may still be in the waste bin');
    if (mine && m.step !== 'unloading') { m.step = { loading: 'unloaded', resuming: 'loaded' }[m.step] || m.step; bin.in_cleaner = true; return this.ask600(); }
    if (!pr.is_paused) await this.PAUSE();
    // (the temperature of the print: what the nozzle is set to, or was at the pause.  One that is too cold for the filament gets that of
    // the material, for the change alone.  A change that goes on after an error keeps what it noted as it began)
    const e = this.o.extruder.target, has = e >= 170 ? e : this.o['gcode_macro RESUME'].last_extruder_temp.temp, own = has >= 170 ? has : 0, is = this.fil(t)[0], temp = own && own >= is - 15 ? own : is;
    this.changerJob(); if (!mine) Object.assign(m, { temp, own }); Object.assign(m, { tool: t, step: 'unloading', pause: pr.pause_count, job: tc.job }); bin.in_cleaner = true; this.msg(`Filament change T${t}`);
    await this.heat(temp); this.rams600?.(t); await this.wait(2.5); m.step = 'unloaded'; this.hand(t, false, .8); this.hand(t, true, 4); this.ask600();
  }
  // (each of its buttons has the numbers of the pause and of the print that it is for, and of the change where that is counted: next.js)
  get no600() { const m = this.o['gcode_macro M600']; return ` PAUSE=${m.pause} JOB=${m.job}${m.change === undefined ? '' : ` CHANGE=${m.change}`}`; }
  ask600() {
    const m = this.o['gcode_macro M600'], no = this.no600;
    if (m.step === 'unloaded') { this.msg('Insert the filament'); this.prompt(`Filament change, tool ${m.tool}`, ['The old filament has been pulled 55 mm back from the nozzle. Pull it out of the tool by hand.', 'If it ran out and the end is too far in to grip, detach the tube at the tool, pull the filament out there, and reattach the tube.', 'Then push the new filament in until it reaches the drive gears. Do not force it.'], [`Continue|_PRINT_CHANGE_LOAD${no}|primary`]); }
    else { this.msg('Only the new color?'); this.prompt(`Filament change, tool ${m.tool}`, ['The new filament has been loaded and purged into the waste bin.', 'Is only the new color coming out, with no trace of the old one?'], [`Resume print|_PRINT_CHANGE_RESUME${no}|primary`, `Purge more|_PRINT_CHANGE_PURGE${no}|secondary`]); }
  }
  // What the printer says to RESUME, and to the buttons of the change
  waits600() {
    const m = this.o['gcode_macro M600'], tc = this.o.indx_toolchanger; this.changerJob(); if (!m.step || !this.occupied || m.job !== tc.job) return '';
    return m.step !== 'resuming' ? "the filament change isn't finished. Answer its prompt, or run M600 to continue it" : m.pause === this.o.pause_resume.pause_count && this.o.indx_nozzle_cleaner.in_cleaner ? 'the last moves of the filament change were interrupted, and the nozzle is in the waste bin. Run M600 and answer its question again. Or run G12 S91 to move the nozzle out, then RESUME to continue the print' : '';
  }
  check600() {
    const m = this.o['gcode_macro M600']; if (this.o.indx_toolchanger.tool !== m.tool) throw new Error(`Tool ${m.tool} is no longer in the head`);
    if (!this.o.indx_nozzle_cleaner.in_cleaner) throw new Error('The nozzle is no longer in the waste bin. Run M600 to move it back there and see the prompt again.');
  }
  // (the printer's own look before each of those: is it this step of this change?)
  _PRINT_CHANGE_CHECK(a = {}) {
    const m = this.o['gcode_macro M600'], tc = this.o.indx_toolchanger, pr = this.o.pause_resume; this.changerJob();
    if (m.step !== a.STEP) throw new Error('No filament change is waiting for this. During a print, run M600 to start one.');
    if (!pr.is_paused) throw new Error('The print is no longer paused');
    if (!this.occupied) throw new Error('The print that this filament change belongs to is over, so its buttons no longer work');
    if (`${a.PAUSE ?? -1}` !== `${m.pause}` || `${a.JOB ?? m.job}` !== `${m.job}` || `${a.CHANGE ?? m.change}` !== `${m.change}`) throw new Error(`That button belongs to a different filament change. Use the current prompt for tool ${m.tool} (M600 shows it again).`);
    if (m.pause !== pr.pause_count) throw new Error('That filament change belonged to an earlier pause. Run M600 to start a new one.');
    if (m.job !== tc.job) throw new Error('That filament change belonged to an earlier print. Run M600 to start a new one.');
    this.check600();
  }
  // (each of its buttons is for one step.  One that is sent without a number is taken for the change that there is)
  due600(a = {}, step) { try { this._PRINT_CHANGE_CHECK({ ...a, STEP: step, PAUSE: a.PAUSE ?? this.o['gcode_macro M600'].pause }); } catch (e) { e.nested = '_PRINT_CHANGE_CHECK'; throw e; } }
  async _PRINT_CHANGE_LOAD(a) {
    const m = this.o['gcode_macro M600']; if (m.tool < 0) this.due600(a, 'unloaded');
    if (!this.o.indx_filament_sensors.filament_detected[m.tool]) throw new Error(`The sensor of tool ${m.tool} sees no filament. Push the filament in, then press Continue again.`);
    this.due600(a, 'unloaded');   // (that the sensor sees nothing is said before that)
    this.o.indx_filament_sensors.runout_tool = null; this.fed600?.(m.tool); await this.purge600(`Loading T${m.tool}`);
  }
  async _PRINT_CHANGE_PURGE(a) { this.due600(a, 'loaded'); await this.purge600(`Purging T${this.o['gcode_macro M600'].tool}`); }
  async purge600(msg) { const m = this.o['gcode_macro M600']; this.end(); m.step = 'loading'; this.msg(msg); await this.heat(m.temp); await this.wait(3); m.step = 'loaded'; this.ask600(); }
  async _PRINT_CHANGE_RESUME(a) { const m = this.o['gcode_macro M600']; this.due600(a, 'loaded'); this.end(); m.step = 'resuming'; this.msg('Resuming'); await this.heat(m.temp); await this.wait(2); if (m.own > 0 && m.own < m.temp) this.o.extruder.target = m.own; this.o.indx_nozzle_cleaner.in_cleaner = false; m.step = ''; this.msg(); this.respond(echo(`Filament change of tool ${m.tool} done. The print is resuming.`)); await this.RESUME(); }

  // --- cold_pull.cfg -----------------------------------------------------
  async COLD_PULL(a) {
    const t = +a.TOOL; this.refusePrint('COLD_PULL'); this.o['gcode_macro COLD_PULL'].pull++; this.cp(t, 'pick'); this.msg(`Cold pull T${t}`);
    this.prompt(`INDX cold pull - tool ${t}`, ["Unload the tool's filament first, and take any print off the bed, because the bed may move up to the nozzle. Have light-colored PLA ready, and stay at the printer until the plug is pulled out."], [`Continue|_COLD_PULL_PICK${this.pullNo}|primary`, `Stop|_COLD_PULL_ABORT${this.pullNo}|error`]);
  }
  // (each of its buttons has the number of the cold pull that it is about)
  get pullNo() { return ` PULL=${this.o['gcode_macro COLD_PULL'].pull}`; }
  cp(tool, step) { Object.assign(this.o['gcode_macro COLD_PULL'], { tool, step }); }
  ofPull(a) { if (a?.PULL !== undefined && +a.PULL !== this.o['gcode_macro COLD_PULL'].pull) throw new Error(this.word('This button belongs to an earlier cold pull, so nothing was done. Answer the current prompt.', 'This button is from the prompt of an earlier cold pull: nothing was done. Answer the prompt of the current cold pull.')); }
  // (... and is for one step)
  pullDue(a, step) {
    const due = this.o['gcode_macro COLD_PULL'].step; try { this.ofPull(a); } catch (e) { e.nested = '_COLD_PULL_CHECK'; throw e; }
    if (due !== step) this.no('_COLD_PULL_CHECK', `This isn't the current step of the cold pull (the next one is '${due}'). Start with COLD_PULL TOOL=<n>.`, `Cold pull: this step is not due (the next one is '${due}'). Start with COLD_PULL TOOL=<n>.`);
  }
  async pull(a, due, work, step, title, text, next, abort = true) { this.pullDue(a, due); const t = this.o['gcode_macro COLD_PULL'].tool; this.end(); await work(t); this.cp(t, step); this.prompt(title, [text], [`Continue|${next}${this.pullNo}|primary`, ...(abort ? [`Abort|_COLD_PULL_ABORT${this.pullNo}|error`] : [])]); }
  _COLD_PULL_PICK(a) { return this.pull(a, 'pick', async (t) => { this.msg(`Cold pull: picking T${t}`); await this.pick(t, true); await this.wait(1); this.msg('Remove the PTFE tube'); }, 'filament', 'Remove the PTFE tube', 'Press down the blue fitting and remove the PTFE tube from the selected tool. Have light-colored PLA ready.', '_COLD_PULL_FILAMENT'); }
  _COLD_PULL_FILAMENT(a) { return this.pull(a, 'filament', async () => { this.msg('Filament check'); }, 'flush', 'Filament check', 'Insert light-colored PLA through the top port until it reaches the drive gears. Do not force it.', '_COLD_PULL_FLUSH'); }
  _COLD_PULL_FLUSH(a) { return this.pull(a, 'flush', async () => { this.msg('Heating up the nozzle'); await this.heat(285); this.msg('Flush next'); }, 'purge', 'Ready to flush', 'Press Continue to start, and watch the nozzle tip: melted PLA should flow out.', '_COLD_PULL_PURGE'); }
  _COLD_PULL_PURGE(a) { return this.pull(a, 'purge', async () => { this.msg('Flushing'); await this.wait(4); this.msg('Check the nozzle'); }, 'pack', 'Check the nozzle', "Did melted PLA come out of the nozzle? If not, the clog is above the melt zone, where a cold pull can't reach it, so press Abort.", '_COLD_PULL_PACK'); }
  _COLD_PULL_PACK(a) { return this.pull(a, 'pack', async () => { this.msg('Packing while cooling'); this.o.extruder.target = 180; await this.wait(4); this.msg('Cooling the nozzle'); this.o.extruder.target = 0; await this.until(() => this.o.extruder.temperature < 62); this.msg('Deep cooling dwell'); await this.wait(4); this.msg('Heating up the nozzle'); await this.heat(80); this.msg('Ready to pull'); }, 'pull', 'Ready to pull', 'The motor will pull the plug out quickly. Keep your hands clear.', '_COLD_PULL_PULL'); }
  _COLD_PULL_PULL(a) { return this.pull(a, 'pull', async (t) => { this.msg('Pulling'); await this.wait(2.5); this.o.extruder.target = 0; this.CLEAR_FILAMENT({ TOOL: t }); this.hand(t, false); this.msg('Remove the filament'); }, 'dock', 'Remove the filament by hand', 'The extruder motor is released. Pull the strand out through the top port. The printer will then warm, wipe, and dock the nozzle.', '_COLD_PULL_DOCK', false); }
  async _COLD_PULL_DOCK(a) { this.pullDue(a, 'dock'); this.end(); this.msg('Wiping and docking'); await this.heat(170); await this.wait(2); await this.dock(); this.cp(this.o['gcode_macro COLD_PULL'].tool, 'none'); this.msg('Cold pull done'); this.prompt('Cold pull complete', ['Inspect the tip: thin strands with dark debris mean a good pull. Repeat until it comes out clean, then reattach the PTFE tube.'], [`Finish|_COLD_PULL_FINISH${this.pullNo}|primary`]); }
  // (which cold pull it was stays, as at the printer)
  async _COLD_PULL_FINISH(a) { this.ofPull(a); this.end(); this.msg(); }
  // (the heater goes off, and the tool stays where it is)
  async _COLD_PULL_ABORT(a = {}) {
    const m = this.o['gcode_macro COLD_PULL']; this.ofPull(a);
    if (m.step === 'none') return this.respond(echo('There\'s no cold pull to abort'));
    const first = m.step === 'pick'; this.end(); this.cp(m.tool, 'none'); if (this.occupied) return this.respond(echo(`Cold pull of tool ${m.tool} ended. A print is active, so its heaters and fans were left alone.`)); this.msg(); if (first) return this.respond(echo('Cold pull stopped before anything was done'));
    this.o.extruder.target = 0; this.respond(echo(`Cold pull aborted. The heater and the fan are off. Tool ${m.tool} is still in the head and may have filament in it.`));
  }

  bin(x) { const v = this.o.save_variables.variables; this.o.save_variables.variables = { ...v, wastebin_fill: +(v.wastebin_fill + x).toFixed(1) }; }

  // --- a print -----------------------------------------------------------
  async SDCARD_PRINT_FILE(a) {
    if (this.printing) throw new Error('SD busy');
    if (this.o.print_stats.state === 'error') throw new Error("Cannot load a file while the previous print is in state 'error'. Use SDCARD_RESET_FILE (or CANCEL_PRINT) first.");
    const f = FILES.find((x) => x.path === a.FILENAME); if (!f) throw new Error('Unable to open file');
    this.begin(f, 0);
  }
  usedBy(f) { const tm = this.o.indx_tool_mapping; return (f.meta.filament_weights || [1]).map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0 && i < this.tools).map((i) => (tm.enabled ? tm.gcode_to_tool[i] : i)); }
  begin(f, at) {
    const used = this.usedBy(f);
    this.job = { f, used, at: at * f.meta.estimated_time, next: 6, warm: at > 0, layers: f.meta.layer_count || Math.round(f.meta.object_height / f.meta.layer_height) };
    this.o.print_stats.job_count++; this.slots(); this.job.had = this.o.filaments.slots?.map((x) => ({ id: x.spool_id, n: x.changes }));
    Object.assign(this.o.print_stats, { filename: f.path, state: 'printing', message: '', print_duration: this.job.at, total_duration: at ? this.job.at + 95 : 0, info: { total_layer: this.job.layers, current_layer: at ? Math.ceil(at * this.job.layers) : 0 } });
    const sq = (n, x, y, r) => ({ name: n, center: [x, y], polygon: [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]] });
    this.o.exclude_object = { objects: f.path.startsWith('cable') ? [sq('CABLE_CLIP_ID_0_COPY_0', 85, 130, 18), sq('CABLE_CLIP_ID_0_COPY_1', 155, 130, 18), sq('CABLE_CLIP_ID_0_COPY_2', 85, 65, 18), sq('CABLE_CLIP_ID_0_COPY_3', 155, 65, 18)] : [sq('BOX_1', 125, 102, 24)], excluded_objects: [], current_object: null };
    Object.assign(this.o.virtual_sdcard, { is_active: true, progress: at, file_size: f.size }); this.o.heater_bed.target = f.meta.first_layer_bed_temp; this.o.toolhead.homed_axes = 'xyz';
    this.o['led chamber_light'].color_data = [[0, 0, 0, .5]]; this.jobs.unshift({ job_id: String(Date.now()), filename: f.path, status: 'in_progress', exists: true, start_time: Date.now() / 1000 - this.o.print_stats.total_duration, end_time: null, total_duration: 0, print_duration: 0, filament_used: 0, metadata: { size: f.size, modified: f.modified, ...f.meta } }); this.notify('notify_history_changed', { action: 'added' });
    this.hold(used[0]); this.o.extruder.target = this.fil(used[0])[0];
    if (at) { this.o.heater_bed.temperature = f.meta.first_layer_bed_temp - .2; this.o.extruder.temperature = this.o.extruder.target - 1; this.o['temperature_sensor chamber'].temperature = 33; this.o.fan.speed = .6; } else this.msg('Heating');
  }
  async EXCLUDE_OBJECT(a) { const e = this.o.exclude_object; if (!e.excluded_objects.includes(a.NAME)) e.excluded_objects = [...e.excluded_objects, a.NAME]; }
  // The beeper on the printer's board (hyiger/coreone-indx-klipper#422: ?beeper=1).  The printer keeps the switch
  async BEEPER(a) { const b = this.o.indx_beeper; if (a.ENABLE !== undefined) b.enabled = this.beepOn = a.ENABLE === '1'; if (a.TEST === '1') b.needs_user++; if (a.ENABLE !== undefined) this.respond(echo(`The printer ${b.enabled ? 'beeps' : 'doesn\'t beep'} when it needs you.`)); }
  async AUTOLOAD(a) { this.o['gcode_macro AUTOLOAD'].enabled = a.ENABLE === '1'; this.respond(echo(`Autoload is ${a.ENABLE === '1' ? 'on' : 'off'}`)); }
  // (the printer looks at the mapping with each tool change: what comes in one script with the start is in
  // time for the first line of the file)
  async M863(a) { await this.map(a); if (this.job && !this.job.at) { this.job.used = this.usedBy(this.job.f); this.hold(this.job.used[0]); } }
  async map(a) {
    const m = this.o.indx_tool_mapping; if ('R' in a) return void Object.assign(m, { enabled: false, gcode_to_tool: m.gcode_to_tool.map((_, i) => i) });
    if ('E' in a) return void (m.enabled = a.E === '1'); const g = [...m.gcode_to_tool], o = g.indexOf(+a.P); if (+a.L >= this.tools || +a.P >= this.tools) throw new Error('Invalid mapping'); if (o >= 0) g[o] = -1; g[+a.L] = +a.P; m.gcode_to_tool = g;
  }
  // (as SpoolJoin of the port: a new one goes to the end of the order that its first tool is in, no tool goes on for
  // two others, there are no loops, and there is one less of them than there are tools)
  async M864(a) {
    const m = this.o.indx_tool_mapping; if ('R' in a) return void (m.joins = []);
    const from = (n) => m.joins.find((j) => j[0] === n)?.[1], back = (n) => m.joins.find((j) => j[1] === n)?.[0], end = (n, go) => { while (go(n) !== undefined) n = go(n); return n; };
    const b = +a.B, last = end(+a.A, from); if (m.joins.length >= this.tools - 1 || !(+a.A < this.tools && b < this.tools) || a.A === a.B || end(b, back) === end(last, back) || back(b) !== undefined) throw new Error('Invalid join');
    m.joins = [...m.joins, [last, b]];
  }
  async join(t) {
    const m = this.o.indx_tool_mapping, to = m.joins.find((j) => j[0] === t)[1], old = this.job.used, nz = this.o.indx_nozzles.nozzles, need = nz[t].diameter;
    // (a nozzle that is not the one that the file asked for: it is declined, and the runout is for the filament change)
    if (Math.abs(nz[to].diameter - need) > .01) { this.respond(say(`Tool ${to} nozzle mismatch: the file needs ${need} mm, but ${nz[to].diameter} mm is installed. It can't take over for tool ${t}. If you changed the nozzle, set it with SET_NOZZLE.`)); this.respond(say(`Tool ${to} can't take over for tool ${t}`)); return this.script('M600'); }
    const no = this.wrongFilament?.(t, to); if (no) { this.respond(say(`Tool ${to} can't take over for tool ${t}: ${no}`)); return this.script('M600'); }
    this.respond(say(`Joining spools: tool ${to} is taking over for tool ${t}`));
    m.enabled = true; m.gcode_to_tool = m.gcode_to_tool.map((x) => (x === t ? to : x === to ? -1 : x)); m.join_count++; this.msg(`T${to} goes on for T${t}`); this.o.pause_resume.is_paused = true; await this.pick(to, true); this.o.extruder.target = this.fil(to)[0]; await this.wait(4); this.bin(8.6); this.o.pause_resume.is_paused = false; this.msg();
    this.job.used = old.map((x) => (x === t ? to : x)); this.o.indx_filament_sensors.runout_tool = null; this.respond(say(`Spools joined: now printing with tool ${to}`));
    // (it goes to a tool without filament, too, and finds that out then: the next one of the order, or the change)
    if (this.o.indx_filament_sensors.filament_detected[to] === false && this.job) this.scenarios.runout();
  }
  // M25 pauses the file only: no PAUSE_STATE, so RESUME does nothing; M24 goes on
  async M25() { if (this.job && this.o.print_stats.state === 'printing') this.o.print_stats.state = 'paused'; }
  async M24() { if (this.o.pause_resume.is_paused) throw new Error('Print is paused, use RESUME'); const t = this.noted25(); if (t) { await this.heat(Math.max(t, this.o.extruder.target)); this.o['gcode_macro M24'].temp = 0; } if (this.job && this.o.print_stats.state === 'paused') this.o.print_stats.state = 'printing'; }
  // The nozzle in a pause, as Mainsail's macros and those of the port have it.  PAUSE notes the target of that moment.  Whatever turns the
  // nozzle off in the pause (the idle timeout, a heat break fan that stopped, a full waste bin) sets idle_state, and RESUME heats to what was
  // noted then, whatever was set meanwhile.  Else what is set stays.  An M25 notes nothing: the timeout does, for M24, which takes the higher one
  noted25() { const m = this.o['gcode_macro M24'], st = this.o.print_stats; return m.temp > 0 && m.job === st.job_count && m.pause === this.o.pause_resume.pause_count && st.state === 'paused' && !this.o.pause_resume.is_paused ? m.temp : 0; }
  offInPause(late) { const r = this.o['gcode_macro RESUME']; if ((late || this.o.extruder.target > 0) && r.last_extruder_temp.temp > 0) r.idle_state = true; this.o.extruder.target = 0; }
  // (for the tests: the ten minutes are over)
  timeout() {
    const st = this.o.print_stats, target = this.o.extruder.target; if (this.o.pause_resume.is_paused && this.job) return this.offInPause(true);
    if (st.state !== 'paused') return void this.TURN_OFF_HEATERS(); if (target > 0) Object.assign(this.o['gcode_macro M24'], { temp: target, job: st.job_count, pause: this.o.pause_resume.pause_count }); this.o.extruder.target = 0;
  }
  // (as the port: the speed and the flow of the print are kept, the pause itself has 100 %, and RESUME brings them back)
  async PAUSE() { if (this.o.pause_resume.is_paused) return; const t = this.noted25(); Object.assign(this.o['gcode_macro RESUME'], { last_extruder_temp: { restore: true, temp: Math.max(t, this.o.extruder.target) }, idle_state: t > 0 }); this.o.pause_resume.is_paused = true; if (this.job) this.o.print_stats.state = 'paused'; const g = this.o.gcode_move; this.pace = [g.speed_factor, g.extrude_factor]; this.origin = [...g.homing_origin]; g.speed_factor = g.extrude_factor = 1; await this.wait(.8); }
  async RESUME() { if (!this.o.pause_resume.is_paused) return; if (this.waits600()) throw new Error(`Cannot resume the print: ${this.waits600()}.`); if (!this.job) { await this.wait(.8); this.o.pause_resume.is_paused = this.rests = false; return; } const u = this.job.used; if (this.o.indx_toolchanger.tool < 0) await this.pick(u[0], true);
    // (the printer refuses one that is off or too cold.  Here a pick in a pause leaves it off, where the real one has it on again: it gets what the material needs)
    const r = this.o['gcode_macro RESUME'], e = this.o.extruder; if (r.idle_state) { r.idle_state = false; await this.heat(r.last_extruder_temp.temp); } else if (e.target < 170) e.target = this.fil(this.o.indx_toolchanger.tool)[0]; await this.wait(.8); this.o.pause_resume.is_paused = false; [this.o.gcode_move.speed_factor, this.o.gcode_move.extrude_factor] = this.pace || [1, 1]; if (this.origin) this.o.gcode_move.homing_origin = this.origin; this.o.print_stats.state = 'printing'; }
  // (of a pause that no print has.  Away from a print's own pause it is refused)
  async CLEAR_PAUSE() { if (this.job || this.ofHost) throw new Error('CLEAR_PAUSE: a print is paused: RESUME or CANCEL_PRINT ends that'); this.o.pause_resume.is_paused = false; this.changerJob(); }
  async CANCEL_PRINT() { this.o.pause_resume.is_paused = false; const { state } = this.o.print_stats, host = this.ofHost && !this.job; this.finish('cancelled'); if (host) { this.o.print_stats.state = state; this.hostJob(false); } await this.wait(.5); }
  async SDCARD_RESET_FILE() { Object.assign(this.o.print_stats, { filename: '', state: 'standby', print_duration: 0, total_duration: 0, info: { total_layer: null, current_layer: null } }); this.o.virtual_sdcard.progress = this.o.virtual_sdcard.file_size = 0; }
  // Moonraker writes down how a print ended
  ended(status) {
    const j = this.jobs[0], st = this.o.print_stats; if (j?.status !== 'in_progress') return;
    Object.assign(j, { status, end_time: j.start_time + st.total_duration, total_duration: st.total_duration, print_duration: st.print_duration, filament_used: (j.metadata.filament_total || 0) * this.o.virtual_sdcard.progress }); this.notify('notify_history_changed', { action: 'finished' }); this.fdbRecord(j, status);
  }
  // The clock of a print, in seconds of the print: what the printer counts while there is one (print_stats).  Elapsed is
  // all of it, with the heating and the pauses.  Active is what is printed (from the first filament on, and in no
  // pause).  Both go by the same clock; how far the file gets in that time goes by the speed that is set, too
  goesOn(sec, prints) { const st = this.o.print_stats; st.total_duration += sec; if (prints) { st.print_duration += sec; this.job.at += sec * this.o.gcode_move.speed_factor; } }
  // (a line of the file fails: on_error_gcode of the port's cancel.cfg notes that and runs CANCEL_PRINT, so it ends as canceled, with
  // no message.  A second later that is forgotten)
  fileFails(why) { const ac = this.o['gcode_macro _AFTER_CANCEL']; for (let i = 0; i < 4; i++) this.respond(`!! ${why}`); ac.failed = true; this.o.pause_resume.is_paused = false; this.finish('cancelled'); this.publish(); setTimeout(() => { ac.failed = false; this.publish(); }, 1000); }
  finish(state) { this.undone?.(true); if (state === 'cancelled') this.o.virtual_sdcard.file_size = 0; this.ended({ complete: 'completed' }[state] || state); this.job = null; this.o.exclude_object = { objects: [], excluded_objects: [], current_object: null }; this.o.print_stats.state = state; this.o.virtual_sdcard.is_active = false; if (state === 'cancelled') { this.o.virtual_sdcard.progress = 0; this.o['gcode_macro M600'].step = ''; this.o.indx_nozzle_cleaner.in_cleaner = false; } this.o.extruder.target = 0; this.o.heater_bed.target = 0; this.o.fan.speed = 0; this.msg(); }

  tick(dt) {
    const o = this.o, k = dt * this.speed, on = o.webhooks.state === 'ready';
    const go = (h, up, down, amb) => { const want = on && h.target ? h.target : amb; const d = want - h.temperature; h.temperature = +(h.temperature + Math.sign(d) * Math.min(Math.abs(d) * .5, (d > 0 ? up : down) * k) + (Math.random() - .5) * .08).toFixed(2); };
    go(o.extruder, 34, 16, 27); go(o.heater_bed, 1.6, .35, 26);
    // (real: what the sensor had before its plug came off.  at is what the protection took for the temperature, and that was 0 until 2026-12-31)
    const c = o['temperature_sensor chamber'], { gone } = this.air, was = c.temperature || this.air.real || this.air.at; if (!gone) this.air.real = was; if (gone !== 'board') c.temperature = gone ? 0 : +(was + ((26 + (o.heater_bed.temperature - 26) * .22) - was) * .004 * k).toFixed(2);
    if (on) this.guardAir(k);
    this.profile();
    o.extruder.can_extrude = o.extruder.temperature >= 170; o.indx_head.heatbreak_fan_rpm = o.extruder.temperature > 50 ? 6400 : 0; o.indx_head.print_fan_rpm = Math.round(o.fan.speed * 78) * 100;
    const j = this.job, g = this.machine(), w = j && o.print_stats.state === 'printing' && j.warm ? 1 : 0, tm = Date.now() / 700;
    const ex = o.exclude_object, on2 = ex.objects.filter((x) => !ex.excluded_objects.includes(x.name)), cur = w && on2.length ? on2[Math.floor(tm / 6) % on2.length] : null;
    ex.current_object = cur?.name || null; const [cx, cy] = cur?.center?.length > 1 && cur.center.every(Number.isFinite) ? cur.center : g;   // (the center is what the file says, and that can be no number)
    o.motion_report.live_position = [+(cx + w * 14 * Math.sin(tm)).toFixed(2), +(cy + w * 14 * Math.cos(tm * 1.7)).toFixed(2), +g[2].toFixed(2), 0]; o.motion_report.live_velocity = w ? 60 : this.creeps || 0;   // (creeps: it moves, and no command says so)
    if (!j || !this.printing || !on) return;
    const prints = o.print_stats.state === 'printing'; this.goesOn(dt * FAST * this.speed, prints && j.warm); if (!prints) return;
    if (!j.warm) { if (o.heater_bed.temperature > o.heater_bed.target - 3 && o.extruder.temperature > o.extruder.target - 4) { j.warm = true; this.msg(); o.fan.speed = .6; } return; }
    const p = j.at / j.f.meta.estimated_time; o.virtual_sdcard.progress = Math.min(p, 1); o.virtual_sdcard.file_position = Math.floor(Math.min(p, 1) * j.f.size); o.display_status.progress = Math.min(p, 1);
    o.print_stats.info = { total_layer: j.layers, current_layer: Math.min(j.layers, Math.floor(p * j.layers) + 1) }; o.gcode_move.gcode_position[2] = +(o.print_stats.info.current_layer * .2).toFixed(2);
    if (p >= 1) return this.finish('complete');
    if (j.used.length > 1 && (j.next -= dt) < 0) { j.next = 9; const e = this.epoch, u = j.used, to = u[(u.indexOf(o.indx_toolchanger.tool) + 1) % u.length]; this.bin(1);
      o.indx_toolchanger.busy = true; setTimeout(() => { if (e === this.epoch && this.job && o.print_stats.state === 'printing') { this.hold(to); o.extruder.target = this.fil(to)[0]; } o.indx_toolchanger.busy = false; }, 1300); }
  }

  // --- the chamber ([chamber_protection]) --------------------------------
  // From 60 °C on, or after a minute without a reading, its fans are held at full speed.  From 65 °C on, or after five minutes, no heater
  // stays on, either, and no print goes on, nor one that is started then.  A reading below 55 °C ends it: the fans get what they were set to
  // last.  (air.gone: 'plug' the sensor says 0, 'board' nobody answers, so it keeps its last temperature.  What a test writes into the
  // status stays: this writes there only what has changed for the sensor)
  airNow() { return this.air.gone === 'board' ? null : this.o['temperature_sensor chamber'].temperature; }
  airSays(t) { return `is at ${Math.round(t)}C`; }
  airLost(age) { return `The chamber temperature hasn't been read for ${Math.round(age)} seconds`; }
  tooWarm(k = 'extruder') { if (this.air.state === 'critical') throw new Error(`TEMPERATURE_WAIT for '${k}' ended at ${this.o[k].temperature.toFixed(1)}C: the heater was turned off because the chamber got too hot`); return false; }
  guardAir(sec) {
    const { o, air: g } = this, x = o.chamber_protection, t = this.airNow(), was = g.state; if (!x) return;
    if (t === null) g.age += sec; else Object.assign(g, { age: 0, at: t, heat: t >= 65 ? 'critical' : t < 55 ? 'ok' : t >= 60 && g.heat === 'ok' ? 'overheating' : g.heat });
    const lost = g.age > 60, now = g.state = g.age > 300 ? 'critical' : lost && g.heat === 'ok' ? 'overheating' : g.heat; x.temperature = lost ? null : g.at; x.reading_age = Math.round(g.age);
    if (now !== was) {
      x.state = now;
      if (was === 'ok') { g.wanted = {}; for (const k of ['fan_generic chamber_fans', 'fan_generic filtration_fan'].filter((f) => o[f])) { g.wanted[k] = o[k].speed; o[k].speed = 1; } x.held_fans = Object.keys(g.wanted); }
      if (now === 'ok') { for (const [k, v] of Object.entries(g.wanted)) o[k].speed = v; x.held_fans = []; return this.respond(say(`The chamber is back at ${Math.round(t)}C. Its fans return to the speed they were set to`)); }
    }
    const what = lost ? this.airLost(g.age) : `The chamber ${this.airSays(g.at)}`, until = `until ${lost ? "there's a reading again" : 'the chamber is below 55C'}`;
    if (now === 'overheating' && was === 'ok') this.respond(say(`${what}. The chamber fans will run at full power ${until}`));
    const prints = this.printing || this.ofHost, heats = o.extruder.target > 0 || o.heater_bed.target > 0;
    if (now !== 'critical' || (now === was && !prints && !heats)) return;
    this.TURN_OFF_HEATERS(); if (g.ends) return;
    if (now === was && !prints) return this.respond(say(`The chamber is still critical (${lost ? 'no reading' : `${Math.round(g.at)}C`}), so a heater that was turned on is off again`));
    this.respond(say(`${what}. That's critical: the heaters are off${prints ? ', the print is stopped' : ''}, and the chamber fans will run at full power ${until}`));
    if (prints) { g.ends = true; this.CANCEL_PRINT({}).catch(() => {}).finally(() => { g.ends = false; }); }
  }

  // --- faults ------------------------------------------------------------
  shutdown(why) {
    const told = `${why}\nOnce the underlying issue is corrected, use the\n"FIRMWARE_RESTART" command to reset the firmware, reload the\nconfig, and restart the host software.\nPrinter is shutdown\n`;
    this.epoch++; Object.assign(this.o.webhooks, { state: 'shutdown', state_message: told }); this.o.extruder.target = this.o.heater_bed.target = 0;
    if (this.printing) { this.ended('klippy_shutdown'); this.o.print_stats.state = 'error'; } this.job = null; this.klipperState('Shutdown');
    this.publish(); this.notify('notify_klippy_shutdown');
  }
  // (Klipper says it on the console, as Moonraker keeps it; no screen hears it, as none is subscribed then)
  klipperState(is) { this.store.push({ message: say(`Klipper state: ${is}`), type: 'response', time: Date.now() / 1000 }); }
  restart() {
    this.epoch++; this.klipperState('Disconnect'); this.boot(); Object.assign(this.o.webhooks, { state: 'startup', state_message: 'Printer is not ready' });
    this.notify('notify_klippy_disconnected');
    setTimeout(() => { Object.assign(this.o.webhooks, { state: 'ready', state_message: 'Printer is ready' }); this.klipperState('Ready'); this.notify('notify_klippy_ready'); }, 3500);
  }

  // What the buttons below the screen do
  // The slicer sends a file again: the same name, another file
  resend(path) { const f = FILES.find((x) => x.path === path); if (!f) return; f.modified = f.written = Date.now() / 1000; this.sentFile(f); }
  // The spools as the screens keep them: one record for each tool, over the list of before
  get spoolsKept() {
    const a = [...(this.db.spools || [])], at = [], l = Object.entries(this.db.tool_spools || {});
    for (const [k] of l) if (/^\d+$/.test(k)) a[+k] = null;
    for (const [k, x] of l) if (/_/.test(k) && x.spool && !(x.at <= at[parseInt(k, 10)])) { at[parseInt(k, 10)] = x.at; a[parseInt(k, 10)] = x.spool; }
    return a;
  }
  // Another screen names the spool of a tool, or says that nobody knows it
  keepSpool(n, x) { const r = this.db.tool_spools ||= {}; for (const k of Object.keys(r)) if (parseInt(k, 10) === n) delete r[k]; r[n] = { none: true }; if (x) r[`${n}_sim${this.named = (this.named || 0) + 1}`] = { at: Date.now(), spool: x }; }
  sentFile(f, action = 'modify_file') { this.notify('notify_filelist_changed', { action, item: { path: f.path, root: 'gcodes', modified: f.modified, size: f.size } }); }
  // Another content under the same name, time and size
  edit(path, meta, say = true) { const f = FILES.find((x) => x.path === path); f.meta = { ...f.meta, ...meta }; f.written = Date.now() / 1000; if (say) this.sentFile(f); }
  // A library that has grown: n more files, some in folders, each with what one of the first ten has
  library(n = 300) {
    const names = ['bracket', 'hook', 'clip', 'gear', 'knob', 'case', 'lid', 'spacer', 'mount', 'stand'], dirs = ['', '', 'brackets/', 'fixtures/2026/', 'calibration/', 'toys/'], base = FILES.slice(0, 10);
    for (let i = 0; i < n; i++) { const b = base[i % base.length]; FILES.push({ ...b, path: `${dirs[i % dirs.length]}${names[i % names.length]}_${String(i).padStart(3, '0')}_v${1 + i % 4}.gcode`, modified: b.modified - 2e6 - 1000 * i }); }
    this.notify('notify_filelist_changed', { action: 'create_file' });
  }
  scenarios = {
    library: () => this.library(),
    // A camera, as Moonraker lists one: on, and off again
    camera: () => { this.cams = this.cams?.length ? [] : [{ name: 'Chamber', enabled: true, service: 'mjpegstreamer', snapshot_url: 'sim/camera.svg', stream_url: 'sim/camera.svg', flip_horizontal: false, flip_vertical: false, rotation: 0 }]; this.notify('notify_webcams_changed', { webcams: this.cams }); },
    print: () => { if (!this.printing) this.begin(FILES.find((f) => f.path === 'cable_clip_4x.gcode'), .42); },
    skip: () => { const j = this.job, all = j?.f.meta.estimated_time; if (j?.warm) this.goesOn(Math.min(all * .25, all - j.at) / this.o.gcode_move.speed_factor, true); },
    lost: () => { const tc = this.o.indx_toolchanger, t = tc.tool; if (t < 0) return; tc.stats.lost_nozzles++; this.hold(-1); this.o.extruder.target = 0; this.respond(`!! The INDX head lost its nozzle (tool ${t})`); tc.notice = `The head lost the nozzle of T${t}`; if (this.o.print_stats.state === 'printing') this.script('PAUSE').catch(() => {}); },
    unknown: () => { this.hold(-1); Object.assign(this.o.indx_toolchanger, { state: 'unknown_nozzle' }); this.o.indx_head.nozzle_present = 'present'; },
    // (once: too hot.  Once more: critical.  It cools down by itself, in a minute or two)
    hot: () => { this.o['temperature_sensor chamber'].temperature = this.air.state === 'ok' ? 62 : 68; },
    unplug: () => { this.air.gone = this.air.gone ? '' : 'plug'; },
    shutdown: () => this.shutdown("MCU 'mcu' shutdown: Timer too close"),
    offline: () => { this.up = false; this.emit('close'); setTimeout(() => this.start(), 6000); },
    runout: () => { const t = this.o.indx_toolchanger.tool; if (!this.job || t < 0) return; this.o.indx_filament_sensors.filament_detected[t] = false; this.gone?.add(t); this.o.indx_filament_sensors.runout_tool = t; if (/INDX_SPOOL_JOIN/.test(this.runoutGcode) && this.o.indx_tool_mapping.joins.some((j) => j[0] === t)) return void this.join(t); this.script('M600').catch(() => {}); },
    push: () => { const t = this.o.filaments.loaded.indexOf('---'); if (t < 0 || this.printing) return; this.o.indx_filament_sensors.filament_detected[t] = true; if (this.o['gcode_macro AUTOLOAD'].enabled) this.offers(t); },
    binfull: () => { this.bin(3000 - this.o.save_variables.variables.wastebin_fill);
      this.prompt('The waste bin is full', ['By the printer\'s count, the waste bin is full (3000 of 3000 pellets). Waste that cannot drop into a full bin ends up on the nozzle and on the print.', 'Empty it, then press Emptied. A running print will continue.'], ['Emptied|_WASTEBIN_EMPTIED|primary', 'Later|RESPOND TYPE=command MSG=action:prompt_end|secondary']); },
  };
}
