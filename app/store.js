// What the screens read: the printer's status objects as Moonraker has
// them, the prompt that a macro shows, errors, and files.
export const s = {
  link: 'connecting',   // connecting | up | down
  klippy: 'startup',    // startup | ready | shutdown | error | disconnected
  klippyMessage: '',
  p: {},                // status objects, as printer.objects.query gives them
  prompt: null,         // { title, texts, groups: [[button]], footer: [button] }
  errors: [],           // what the printer refused, newest last
  log: [],              // last lines of the console
  files: null,          // [{ path, size, modified, meta, failed }]: no meta, not read yet
  sys: null,            // the Raspberry Pi: hostname, network, versions
  prefs: { bright: 100, sleep: 10, print: 'show', h24: true, autoload: null },   // of this screen
  have: null,           // the names of all objects of this printer
  shaper: null,         // [input_shaper] of the configuration
  meshCfg: null,        // [bed_mesh]: mesh_min, mesh_max, probe_count
  spools: [],           // by tool: { vendor, name, color } or null (placeholder data)
  cmds: null,           // the names of all commands and macros of this printer
  history: null,        // { jobs, none, failed }: what Moonraker has of past prints
  plate: null,          // see screens/plate.js
  idle: null,           // after so many seconds without use the heaters go off
  at: 0,                // when the printer last said something
  ended: null,          // the prompt that was closed last
  running: 0,           // g-code scripts of this screen that have not ended
};

// The objects the screens need, and no others: less to send, less to draw
const OBJECTS = ['webhooks', 'indx_toolchanger', 'indx_head', 'filaments', 'indx_filament_sensors', 'indx_nozzles',
  'chamber_protection', 'temperature_sensor chamber', 'print_stats', 'virtual_sdcard', 'display_status', 'pause_resume',
  'extruder', 'heater_bed', 'toolhead', 'gcode_move', 'motion_report', 'exclude_object', 'fan', 'fan_generic chamber_fans', 'fan_generic filtration_fan', 'fan_generic dock_fan', 'gcode_button door',
  'led chamber_light', 'output_pin aux_light', 'save_variables', 'idle_timeout', 'indx_tool_offset',
  'gcode_macro LOAD_FILAMENT', 'gcode_macro CHANGE_FILAMENT', 'gcode_macro _FILAMENT_QUEUE', 'gcode_macro M600',
  'gcode_macro COLD_PULL', 'gcode_macro PRINT_AFTER', 'gcode_macro WASTEBIN', 'corexy_home_refine', 'indx_heater_selftest', 'indx_nozzle_cleaner', 'indx_pressure_advance',
  'bed_mesh', 'indx_accelerometer', 'indx_tool_mapping', 'gcode_macro AUTOLOAD'];

const listeners = [];
export const onChange = (fn) => listeners.push(fn);
const changed = (why) => { for (const fn of listeners) fn(why); };
const lineListeners = [];
export const onLine = (fn) => lineListeners.push(fn);

let api;
export function connect(client) {
  api = client;
  api.on('open', hello);
  api.on('close', () => { s.link = 'down'; s.prompt = null; building = null; changed('link'); });
  api.on('notify', notify);
  api.start();
}

async function hello() {
  try {
    await api.call('server.connection.identify', { client_name: 'Dockside', version: '0.1', type: 'display', url: 'local' });
    s.link = 'up';
    await printerState();
  } catch (e) { console.warn('hello:', e.message); }
}

async function printerState() {
  const info = await api.call('server.info');
  s.klippy = info.klippy_state;
  if (s.klippy !== 'ready') {
    const p = await api.call('printer.info').catch(() => null);
    s.klippyMessage = p?.state_message || '';
    changed('klippy');
    if (s.klippy === 'startup' || s.klippy === 'disconnected') setTimeout(() => s.link === 'up' && s.klippy !== 'ready' && printerState().catch(() => {}), 2000);
    if (s.klippy !== 'shutdown') return;
  }
  const have = s.have = new Set((await api.call('printer.objects.list')).objects);
  const want = Object.fromEntries(OBJECTS.filter((o) => have.has(o)).map((o) => [o, null]));
  // (all of configfile is a lot: only whether something waits to be saved)
  if (have.has('configfile')) want.configfile = ['save_config_pending', 'save_config_pending_items'];
  s.p = (await api.call('printer.objects.subscribe', { objects: want })).status; s.at = Date.now();
  s.cmds = await api.call('printer.gcode.help').then((r) => new Set(Object.keys(r)), () => null);
  // A prompt that was asked before this screen was there
  const store = await api.call('server.gcode_store', { count: 100 }).catch(() => ({ gcode_store: [] }));
  s.prompt = null; building = null;
  for (const l of store.gcode_store) if (l.type === 'response') for (const t of blocks(l.message)) promptLine(t);
  const cfg = await api.call('printer.objects.query', { objects: { configfile: ['settings'] } }).then((r) => r.status.configfile?.settings || {}, () => ({}));
  s.shaper = cfg.input_shaper || null; s.meshCfg = cfg.bed_mesh || null; s.idle = +cfg.idle_timeout?.timeout || null;
  await loadSpools();
  await loadPrefs();
  s.plate = await api.call('server.database.get_item', { namespace: 'dockside', key: 'plate' }).then((r) => r?.value, () => null) || { clear: true };
  changed('klippy');
  loadFiles(); loadHistory();
}

function notify(method, params) {
  if (method === 'notify_status_update') {
    for (const [k, v] of Object.entries(params[0])) s.p[k] = { ...s.p[k], ...v };
    s.at = Date.now(); changed('status');
  } else if (method === 'notify_gcode_response') {
    for (const t of blocks(params[0])) line(t);
  } else if (method === 'notify_klippy_ready') {
    printerState().catch(() => {});
  } else if (method === 'notify_klippy_shutdown' || method === 'notify_klippy_disconnected') {
    s.prompt = null; building = null;
    s.klippy = method === 'notify_klippy_shutdown' ? 'shutdown' : 'startup';
    changed('klippy');
    printerState().catch(() => {});
  } else if (method === 'notify_filelist_changed') {
    loadFiles();
  } else if (method === 'notify_history_changed') {
    loadHistory();
  }
}

// One answer of the printer can have many lines.  Those of a prompt count
// one by one, and so does an error; what else it says stays together.
const single = (l) => /^\/\/\s*action:prompt_/.test(l);
export function blocks(text) {
  const out = []; let open = false;
  for (const l of String(text ?? '').split(/\r?\n/)) {
    if (open && !single(l) && !l.startsWith('!! ') && !(out.at(-1).startsWith('!! ') && l.startsWith('// '))) out[out.length - 1] += '\n' + l;
    else out.push(l);
    open = !single(l);
  }
  return out;
}
function line(text) {
  if (!promptLine(text)) {
    s.log.push(text); if (s.log.length > 60) s.log.shift();
    // (a lost nozzle has a page of its own, from the status)
    if (text.startsWith('!! ') && !/lost its nozzle/.test(text)) addError(text.slice(3));
  }
  for (const fn of lineListeners) fn(text);
  changed('line');
}

// Klipper says an error on the console and again as the answer to the
// command: once is enough
export function addError(text) {
  const last = s.errors.at(-1);
  if (last && last.text === text && Date.now() - last.at < 3000) return;
  s.errors.push({ text, at: Date.now() });
  changed('error');
}

// --- action:prompt_* ---------------------------------------------------
let building = null, group = null;
function button(spec) {
  const [label, gcode, color] = spec.split('|').map((x) => x.trim());
  return { label, gcode: gcode || label, color: color || 'secondary' };
}
export function promptLine(text) {
  const m = /^\/\/\s*action:prompt_(\w+)\s?(.*)$/s.exec(text);
  if (!m) return false;
  const [, what, arg] = m;
  if (what === 'begin') { building = { title: arg, texts: [], groups: [], footer: [], at: 0 }; group = null; }
  else if (what === 'end') { s.ended = s.prompt; s.prompt = null; building = null; }
  else if (!building) return true;
  else if (what === 'text') building.texts.push(arg);
  else if (what === 'button_group_start') { group = []; building.groups.push(group); }
  else if (what === 'button_group_end') group = null;
  else if (what === 'button') (group || (building.groups.push([]), building.groups.at(-1))).push(button(arg));
  else if (what === 'footer_button') building.footer.push(button(arg));
  else if (what === 'show') { s.prompt = { ...building, at: Date.now() }; s.errors = []; }
  return true;
}

// --- what the screens ask for ------------------------------------------
// Resolves when the g-code has ended; false if the printer refused it
export async function gcode(script) {
  s.running++; changed('run');
  try { await api.call('printer.gcode.script', { script }); return true; }
  catch (e) { if (s.klippy === 'ready' && s.link === 'up') addError(e.message); return false; }
  finally { s.running--; changed('run'); }
}
export async function rpc(method, params) {
  s.running++; changed('run');
  try { return await api.call(method, params) ?? true; }
  catch (e) { if (s.klippy === 'ready' && s.link === 'up') addError(e.message); return null; }
  finally { s.running--; changed('run'); }
}
// Does a print run, asked now and not read from the last status?  For what
// ends one.  Without Klipper none does, and then a restart is what is wanted.
export async function printsNow() {
  const runs = (p) => ['printing', 'paused'].includes(p?.print_stats?.state);
  try { return runs((await api.call('printer.objects.query', { objects: { print_stats: ['state'] } })).status); }
  catch { return s.klippy === 'ready' && runs(s.p); }
}
// Does the printer have this command?  When it did not say, let it refuse
export const can = (cmd) => !s.cmds || s.cmds.has(cmd);
export const lookOnly = () => api.control === false;
export const fileUrl = (p) => api.fileUrl(p);

async function loadFiles() {
  const list = await api.call('server.files.list', { root: 'gcodes' }).catch(() => []);
  const old = new Map((s.files || []).map((f) => [f.path + f.modified, f.meta]));
  s.files = list.sort((a, b) => b.modified - a.modified).map((f) => ({ ...f, meta: old.get(f.path + f.modified) || null }));
  changed('files');
  for (const f of s.files) if (!f.meta) await readFile(f);
}
// Without an answer there is no meta: nothing is known of the file then,
// and "failed" says that nobody is asking any more
export async function readFile(f) {
  f.failed = false; changed('files');
  try { f.meta = tidy(await api.call('server.files.metadata', { filename: f.path })); }
  catch { f.failed = !f.meta; }
  changed('files');
}
// The prints of before.  "none": this Moonraker keeps no list
export async function loadHistory() {
  try { s.history = { jobs: (await api.call('server.history.list', { limit: 50, start: 0, order: 'desc' })).jobs || [] }; }
  catch (e) { s.history = { jobs: [], failed: true, none: /not found/i.test(e.message) }; }
  changed('files');
}
// PrusaSlicer's lists arrive as JSON in a string
function tidy(meta) {
  const list = (v) => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v); return Array.isArray(a) ? a : [a]; } catch { return v ? String(v).split(';') : []; } };
  const types = list(meta.filament_type), colors = list(meta.filament_colors?.length ? meta.filament_colors : meta.extruder_colors);
  const ext = list(meta.extruder_colors), weights = meta.filament_weights || [];
  // All filaments of one colour in the profile: the slicer's tool colours tell more
  const same = colors.length > 1 && new Set(colors).size === 1;
  let used = meta.referenced_tools?.length ? meta.referenced_tools : weights.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
  if (!used.length) used = [0];
  return { ...meta, uses: used.map((t) => ({ tool: t, type: types[t] || types[0] || '', color: (same ? ext[t] : colors[t]) || ext[t] || null, weight: weights[t] })) };
}

// Colour and vendor per tool: the printer has no place for them yet, so
// they are kept in Moonraker's own database, under this screen's name.
async function loadSpools() {
  const r = await api.call('server.database.get_item', { namespace: 'dockside', key: 'spools' }).catch(() => null);
  s.spools = r?.value || [];
}
export function setSpool(tool, spool) {
  const list = Array.from({ length: s.p.indx_toolchanger?.tool_count || 8 }, (_, i) => s.spools[i] || null);
  list[tool] = spool;
  s.spools = list;
  changed('spools');
  api.call('server.database.post_item', { namespace: 'dockside', key: 'spools', value: list }).catch(() => {});
}
// Whether the plate was said to be clear, and which print waits for that
export function setPlate(o) {
  s.plate = { ...s.plate, ...o }; changed('ui');
  api.call('server.database.post_item', { namespace: 'dockside', key: 'plate', value: s.plate }).catch(() => {});
}
// What is set on the Settings page, in the same place
async function loadPrefs() {
  const r = await api.call('server.database.get_item', { namespace: 'dockside', key: 'prefs' }).catch(() => null);
  Object.assign(s.prefs, r?.value || {});
  const [host, sys, srv] = await Promise.all(['printer.info', 'machine.system_info', 'server.info'].map((m) => api.call(m).catch(() => null)));
  s.sys = { hostname: host?.hostname, klipper: host?.software_version, moonraker: srv?.moonraker_version, network: sys?.system_info?.network };
  // The printer forgets this one at every start
  const auto = s.p['gcode_macro AUTOLOAD'];
  if (!lookOnly() && auto && s.prefs.autoload != null && auto.enabled !== s.prefs.autoload) gcode(`AUTOLOAD ENABLE=${s.prefs.autoload ? 1 : 0}`);
}
export function setPref(o) {
  Object.assign(s.prefs, o); changed('ui');
  api.call('server.database.post_item', { namespace: 'dockside', key: 'prefs', value: s.prefs }).catch(() => {});
}
export { changed };
