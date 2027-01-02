// What the screens read: the printer's status objects as Moonraker has
// them, the prompt that a macro shows, errors, and files.
import { LOOK_ONLY, unwrap } from './api/moonraker.js';
import { spoolKey, spoolNote, spoolBy, harmless, statusIn, finite, tint } from './rules.js';

// Two clocks, in milliseconds, and neither is a time of the day (that, and what is kept or compared with another screen, is
// Date.now()).  Which one it is goes by the question, so that a clock of the device that is put right errs to the safe side:
//   steady(): is this too old, does it still hold, and which of two answers is the newer one?  It only goes forward.  The clock
// of the device can be set back.  What was heard before that is then still to come, so it would stay new for as long as that
// step was.  And performance.now() can stand still while the screen sleeps: what was heard before the sleep would be new after
// it.  So this one goes on with that one, and takes along what the clock of the device is ahead of it by more than a moment.
// (It begins with the time of the device)
//   performance.now(): has this lasted long enough?  A second without a movement before a hand goes in, some seconds in which a
// scheduled print doesn't fit its tools.  For that steady() is wrong: where the clock of the device is put forward in that
// moment, as at a Raspberry Pi that gets the time after its start, it would all be over at once.  A sleep of the screen only
// makes such a wait longer.  Never compare a time of one of them with the other one
const MOMENT = 250; let ahead = Date.now() - performance.now(), back = 0;   // ahead: how far the clock of the device is ahead of the other one now.  back: how far it was set back so far
export const steady = () => {
  const run = performance.now(), by = Date.now() - run - ahead; if (Math.abs(by) > MOMENT) { ahead += by; if (by < 0) back -= by; }
  return run + ahead + back;
};

// The number, and behind it which files of the page these are: the stamp that this one was asked for with (stamp.mjs), so that there is no
// second place for it.  About shows both, and Moonraker is told them.  (A test that reads this file without the page has no stamp)
const BUILD = new URL(import.meta.url).searchParams.get('v');
export const VERSION = `0.2${BUILD ? ` (${BUILD})` : ''}`;
export const s = {
  link: 'connecting',   // connecting | up | down
  barred: null,         // { why, host }: no connection can come of this address (see moonraker.js)
  synced: false,        // "p" is what this connection and this start of Klipper has said
  era: 0,               // one more at each STOP, lost connection and stop of Klipper: what was begun before it does not go on
  syncError: '',        // ... and why not yet, if it was tried
  klippy: 'startup',    // startup | ready | shutdown | error | disconnected
  klippyMessage: '',
  p: {},                // status objects, as printer.objects.query gives them
  prompt: null,         // { title, texts, groups: [[button]], footer: [button] }
  errors: [],           // what the printer refused, newest last
  log: [],              // last lines of the console
  files: null,          // [{ path, size, modified, meta, failed }]: no meta, not read yet
  listed: null,         // "files" is what this connection has said (null: not yet, false: it did not)
  sys: null,            // the Raspberry Pi: hostname, network, versions
  prefs: { bright: 100, sleep: 10, print: 'show', h24: true, autoload: null },   // of this screen
  have: null,           // the names of all objects of this printer
  shaper: null,         // [input_shaper] of the configuration
  meshCfg: null,        // [bed_mesh]: mesh_min, mesh_max, probe_count
  profiles: null,       // { list: { NAME: { nozzle, bed, custom } } }: the printer's temperatures for its materials
  profilesNote: '',     // 'reading', or why they could not be read
  own: { list: [], hide: false, unread: false },   // your own filaments: [{ id, type, name, vendor, color, at }], whether the examples are put away, and whether the list could be read
  spools: [],           // by tool: { vendor, name, color } or null (placeholder data)
  fdb: null,            // Filament DB, through the printer's bridge to it: null not read yet, { none: true } this printer has none, else its status and "items" (see readFdb)
  cmds: null,           // the names of all commands and macros of this printer
  history: null,        // { jobs, none, failed }: what Moonraker has of past prints
  plate: null,          // see screens/plate.js
  runout: undefined,    // what [indx_filament_sensors] runs when a filament ends (null: this printer has no such section, undefined: not read yet)
  stalePolicy: 'reading',   // what [indx_nozzles] does with offsets that are not measured for a nozzle: 'error', 'warn' or 'off', 'none' (this printer knows no such thing), or 'reading' and 'failed' as long as nobody knows
  limits: null,         // the most that each heater may get: { nozzle, bed }, null in it when the configuration does not say.  null: not read yet
  guard: null,          // what the printer's own look covers (_SCREEN_CHECK): { host, hands }.  null: not read, or it has none
  limitsLate: false,    // ... and that the printer has not answered for it so far
  idle: null,           // after so many seconds without use the heaters go off
  at: 0,                // when the printer last said something (steady)
  ended: null,          // the prompt that was closed last
  ends: 0,              // how many the printer has closed
  running: 0,           // g-code scripts of this screen that have not ended
};

// The objects the screens need, and no others: less to send, less to draw
const OBJECTS = ['webhooks', 'indx_toolchanger', 'indx_head', 'filaments', 'indx_filament_sensors', 'indx_nozzles',
  'chamber_protection', 'chamber_cooling', 'temperature_sensor chamber', 'print_stats', 'virtual_sdcard', 'display_status', 'pause_resume',
  'extruder', 'heater_bed', 'toolhead', 'stepper_enable', 'gcode_move', 'motion_report', 'exclude_object', 'fan', 'fan_generic chamber_fans', 'fan_generic filtration_fan', 'fan_generic dock_fan', 'gcode_button door',
  'led chamber_light', 'output_pin aux_light', 'save_variables', 'idle_timeout', 'indx_tool_offset',
  'gcode_macro LOAD_FILAMENT', 'gcode_macro CHANGE_FILAMENT', 'gcode_macro _FILAMENT_QUEUE', 'gcode_macro M600', 'gcode_macro RESUME', 'gcode_macro M24',
  'gcode_macro COLD_PULL', 'gcode_macro PRINT_AFTER', 'gcode_macro WASTEBIN', 'corexy_home_refine', 'indx_heater_selftest', 'indx_heatbreak_fan', 'indx_fan_watch', 'indx_stuck_filament', 'indx_waste_bin', 'indx_nozzle_cleaner', 'indx_pressure_advance',
  'bed_mesh', 'indx_accelerometer', 'indx_tool_mapping', 'gcode_macro AUTOLOAD', 'indx_beeper', 'gcode_macro CALIBRATE_PRINTER', 'gcode_macro SCREEN_FEED', 'gcode_macro SCREEN_LIVE_Z', 'gcode_macro _SCREEN_CHECK', 'gcode_macro _AFTER_CANCEL'];
// ... and of these only a part.  (all of configfile is a lot: only whether something waits to be saved.  The whole
// inventory is in [filament_stock]: only what is held to its reader.  And the rest of indx_auto_retract changes with every
// retraction of a print, as the pulls that indx_stuck_filament has measured do.)  What is read anew later is the same part: a field that nobody keeps telling would grow old here
const PARTS = { configfile: ['save_config_pending', 'save_config_pending_items'], filament_stock: ['reader', 'scan'], indx_auto_retract: ['back_at_least'], indx_stuck_filament: ['stuck_tool', 'stuck_job', 'cause'] };

const listeners = [];
export const onChange = (fn) => listeners.push(fn);
const changed = (why) => { for (const fn of listeners) fn(why); };
const lineListeners = [];
export const onLine = (fn) => lineListeners.push(fn);

let api;
export function connect(client) {
  api = client;
  api.on('open', begin);
  api.on('close', () => { turn++; conn++; clock = null; named = false; before = 0; eraOver(false); s.link = 'down'; s.barred = api.barred ? { why: api.barred, host: api.host } : null; s.synced = false; s.listed = null; s.syncError = ''; s.prompt = null; building = null; s.klippy = 'ready'; s.klippyMessage = ''; changed('link'); });   // (that Klipper had stopped was true then: with the next connection it is asked again, and nothing is said of it before)
  api.on('notify', notify);
  api.start();
}
// The printer answers, and what the screen knows of it is from now
export const live = () => s.link === 'up' && s.klippy === 'ready' && s.synced;
// An answer that does not come must not be waited for without end, nor kept a place for (drop)
const soon = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => (p.drop?.(), no)(Object.assign(new Error('The printer didn’t respond in time'), { late: true })), ms); })]).finally(() => clearTimeout(t)); };

// With every connection and every start of Klipper all is read anew.  Until
// the printer has said what it does, the old readings are only that, and
// nothing but STOP and a restart goes out.  What fails is tried again.
let conn = 0;   // which connection this is
let named = false;   // whether it has said who it is: Moonraker hears that once, also when its answer came too late
let turn = 0;   // an answer to an earlier try does not count any more
export const connected = () => conn;
export const session = () => `${turn} ${s.era}`;   // what was seen of the printer holds for this connection and this start of it
async function begin() {
  const t = ++turn, old = () => t !== turn;
  s.synced = false; heard = null; s.profiles = null; s.profilesNote = ''; s.limits = null; s.guard = null; s.limitsLate = false; s.stalePolicy = 'reading';   // (its configuration can be another one now)
  // (and another screen can have said something else of the plate: what was read before is not known to
  // hold any more, until it is read again or somebody says so here)
  if (s.plate) s.plate = { ...s.plate, unread: true };
  if (s.fdb && !s.fdb.none) s.fdb = { ...s.fdb, unread: true };   // (so are the grams of its spools)
  try {
    if (s.link !== 'up') {
      const c = conn;
      if (!named) await soon(api.call('server.connection.identify', { client_name: 'Dockside', version: VERSION, type: 'display', url: 'local' }), 10000).catch((e) => { if (!/already identified/i.test(e.message)) throw e; });
      if (c === conn) named = true;
      if (old()) return;
      s.link = 'up'; changed('link');
    }
    await printerState(old);
  } catch (e) {
    if (old()) return;
    console.warn('state of the printer:', e.message);
    s.syncError = e.message; changed('klippy');
    setTimeout(() => !old() && begin(), 2000);
  }
}

async function printerState(old) {
  const info = await soon(api.call('server.info'), 10000); if (old()) return;
  s.klippy = info.klippy_state;
  if (s.klippy !== 'ready') {
    const p = await soon(api.call('printer.info'), 10000).catch(() => null); if (old()) return;
    s.klippyMessage = p?.state_message || ''; cut = [];
    for (const l of [unsaid, s.errors]) for (let i = l.length; i--;) if (itsStop(l[i].text)) l.splice(i, 1);   // (what came before this)
    changed('klippy');
    if (s.klippy === 'startup' || s.klippy === 'disconnected') setTimeout(() => !old() && begin(), 2000);
    if (s.klippy !== 'shutdown') return;
  }
  const have = new Set((await soon(api.call('printer.objects.list'), 10000)).objects); if (old()) return;
  const want = Object.fromEntries(OBJECTS.filter((o) => have.has(o)).map((o) => [o, null]));
  for (const [o, fields] of Object.entries(PARTS)) if (have.has(o)) want[o] = fields;
  const { status, eventtime } = await soon(api.call('printer.objects.subscribe', { objects: want }), 10000); if (old()) return; const now = statusIn(status); ticks(eventtime);
  // (Klipper answers for every object that is asked for and that it has.  One that is missing is not "this
  // printer has none": no sensors, no docks and no nozzles would all be fine)
  const lacks = Object.keys(want).filter((o) => !now?.[o]);
  if (lacks.length) throw new Error(now && lacks.length < Object.keys(want).length ? `The printer didn’t report all of its status (${lacks[0]})` : 'The printer didn’t report its status');
  s.have = have; s.p = now; kept = ''; s.at = steady(); s.synced = true; s.syncError = ''; noteJob(); changed('status');
  // The rest is asked for all at once, and each part waits for its own answer only: one that does not
  // come holds up nothing else, and is asked for again.  (null: the printer refused to say.  has: what
  // the answer must have in it.  Then a refusal is none either: it can be over in a moment)
  const part = async (method, params, put, late, has) => {
    for (;;) {
      const r = await soon(api.call(method, params), 10000).then((v) => ({ v }), (e) => ({ v: null, late: e.late })); if (old()) return;
      if (!r.late && (!has || has(r.v))) { put(r.v); return changed('klippy'); }
      late?.(); changed('klippy'); await new Promise((f) => setTimeout(f, 3000)); if (old()) return;
    }
  };
  // (which commands there are decides what is sent, and whether the printer looks itself: so a refusal is asked again)
  part('printer.gcode.help', {}, (r) => { s.cmds = new Set(Object.keys(r)); }, null, (r) => !!r && typeof r === 'object');
  // A prompt that was asked before this screen was there
  s.prompt = null; building = null; heard = [];
  part('server.gcode_store', { count: 100 }, (r) => { const now = heard; heard = null; if (r) replay(r.gcode_store || [], now); });
  // (what a heater may get is in it: without an answer nothing is heated, and one that names no limit is an answer)
  if (!have.has('configfile')) readConfig({});
  else part('printer.objects.query', { objects: { configfile: ['settings'] } }, (r) => readConfig(r.status.configfile.settings), () => { s.limitsLate = true; if (s.stalePolicy === 'reading') s.stalePolicy = 'failed'; }, (r) => !!r?.status?.configfile?.settings);
  const shown = () => !old() && changed('klippy');
  loadSpools().then(shown); readOwn(); readFdb(); loadPrefs(); loadSys(); loadPlate(old).then(shown);
  loadFiles(); loadHistory(); loadCams();
}
function readConfig(cfg) {
  s.shaper = harmless(cfg.input_shaper) || null; s.meshCfg = cfg.bed_mesh || null; s.idle = +cfg.idle_timeout?.timeout || null;
  // (the most that a heater may get: [extruder] and [heater_bed] max_temp.  null: the printer did not say)
  const most = (x) => (Number.isFinite(+x?.max_temp) && +x.max_temp > 0 ? Math.floor(+x.max_temp) : null); s.limits = { nozzle: most(cfg.extruder), bed: most(cfg.heater_bed) }; s.limitsLate = false;
  s.runout = cfg.indx_filament_sensors ? String(cfg.indx_filament_sensors.runout_gcode ?? '') : null;
  // (the macro had this name before it looked for more than the print of a file.  So its text says what it looks for)
  const look = cfg['gcode_macro _screen_check']?.gcode; s.guard = typeof look === 'string' ? { host: /\bprint_active\b/.test(look), hands: /\bcalibrating\b/.test(look) } : null;
  s.stalePolicy = cfg.indx_nozzles?.stale_offsets == null ? 'none' : String(cfg.indx_nozzles.stale_offsets).toLowerCase();
  marks = ['//', 'echo:', cfg.respond?.default_prefix].filter(Boolean);
  const auto = cfg['gcode_macro autoload']?.variable_enabled; autoFirst = auto == null ? null : /^(?:true|1)$/i.test(String(auto).trim()); autoBack();
}
// The most that a heater may get, as the printer is configured.  If it did not say: what these heaters
// take on a Core One.
export const most = (what) => (what === 'bed' ? s.limits?.bed ?? 120 : s.limits?.nozzle ?? 290);
// Why a heater can not be set to this now, or ''.  Off always can.  Everything here that names a
// temperature asks this, before anything moves or heats.
export const notHot = (what, v, noun = 'temperature') => (!(v > 0) ? '' : noHeat() ? noHeat().text : !s.limits ? (s.limitsLate ? 'The printer hasn’t reported its temperature limits yet. Dockside keeps asking.' : 'Reading the printer’s temperature limits…') : v > most(what) ? `The ${what} ${noun} is ${v} °C, and this printer allows ${most(what)} °C at most.` : '');

// How warm the chamber is, or null without a reading.  A printer with [chamber_protection] goes by the temperature of that one: what the
// thermistor reads, and some degrees more under a hot bed, as it hangs low in the chamber (chamber_cooling.py of the port).  So every page
// shows that one, and no second number beside it.  A sensor that says 0 has no reading, on every printer: its thermistor isn't plugged in, or
// is broken (stock_extension.py)
const CHAMBER = 'temperature_sensor chamber', unplugged = () => s.p[CHAMBER]?.temperature === 0;
export const chamber = () => { const c = s.p[CHAMBER], { temperature: t = c?.temperature } = s.p.chamber_protection || {}; return !c || unplugged() ? null : t ?? null; };
// Has the protection lost it?  '' no, 'plug': the sensor says 0, so somebody can look at its plug.  'board': it still says what it said last, so
// the board that reads it doesn't answer, and the plug is not to blame
export const chamberLost = () => (unplugged() ? 'plug' : s.p.chamber_protection?.temperature == null ? 'board' : '');
// (with the printer switched off, as it is inside: so this can be said at any time, also where it stays until somebody has read it)
export const PLUG = 'Switch the printer off, then check that the chamber sensor is plugged in.';
// May a page that is drawn anew all the time name that plug now?  Decided here for all of them.  Only while no print is there or can start by itself
// and nothing moves for longer than a moment: plate.js knows that and this file can't ask it, as that one reads this one.  So it says here how to find out, and until then it's no
let free = () => false; export const plugWhile = (f) => { free = f; };
export const plugNow = () => chamberLost() === 'plug' && free();
// Until when the printer holds its chamber fans at full speed, and keeps the heaters off
export const chamberTill = () => { const t = s.p.chamber_protection?.recovery_temp; return chamberLost() ? 'the chamber temperature can be read again' : t > 0 ? `the chamber is below ${Math.round(t)} °C` : 'the chamber has cooled'; };
// Why nothing may heat now, and no print start or go on: null, or { label, text } as handFirst in ui.js has them.  While the chamber is critical
// the printer turns off every heater that somebody turns on, and cancels every print that is started (chamber_protection.py).  So all that
// heats asks this before, and once more right before it goes out (refusal, asSeen).  What turns off, cools, pauses, stops or cancels doesn't.
// (script: for that one alone, and null where it heats nothing)
export const noHeat = (script) => (s.p.chamber_protection?.state !== 'critical' || (script !== undefined && !heats(script)) ? null
  : chamberLost() ? cold('No chamber reading', `The printer can’t read the chamber temperature, so it keeps the heaters off.${plugNow() ? ` ${PLUG}` : ''}`)
    : cold('Chamber too hot', `The chamber is too hot. The printer keeps the heaters off until ${chamberTill()}.`));
const cold = (label, text) => ({ label, text });

// What time it is at the printer: Moonraker says so every second.  (Never later than it is there: what is on its way takes a
// moment, and a clock that stood still while the screen slept says too early.)  null: not told since the connection
let clock = null;
export const printerTime = () => (clock ? clock.t + (performance.now() - clock.at) / 1000 : null);
// The clock there that nobody sets, in seconds since that computer was started: Klipper counts by it, over a restart of
// Klipper too, and it comes with everything that Klipper says of its state.  null: nothing was said yet
let beat = null;
const ticks = (t) => { if (t > 0) beat = { t, at: performance.now() }; };
export const upTime = () => (beat ? beat.t + (performance.now() - beat.at) / 1000 : null);
// ... and asked for where it hasn't been told yet: a start right after a connection needs it, too.  What Moonraker noted last is
// never later than it is there.  null: no answer, or a printer that has no use for it (sameVersion)
export const askTime = async () => (looksFor('file') ? itsTime() : null);
export async function itsTime() {
  const c = conn;
  if (!clock) { const t = (await soon(api.call('machine.proc_stats'), 5000).catch(() => null))?.moonraker_stats?.at?.(-1)?.time; if (c === conn && !clock && t > 0) clock = { t, at: performance.now() }; }
  return printerTime();
}
export const NOTIME = 'Couldn’t get the printer’s time. Without it, the printer can’t check that the file is still the one that you reviewed. Try again.';

function notify(method, params) {
  if (method === 'notify_status_update') {
    ticks(params[1]); if (!s.synced) return;   // a part of something that is not known yet
    const ran = s.p.print_stats?.state, failed = () => s.p['gcode_macro _AFTER_CANCEL']?.failed === true, had = failed();
    for (const [k, v] of Object.entries(statusIn(params[0]))) { s.p[k] = { ...s.p[k], ...v }; for (const f of Object.keys(v || {})) news.set(`${k} ${f}`, tick + 1); }
    tick++; noteJob(); s.at = steady(); changed('status');
    // (a print that ends with an error by a text of TO_ONE: that is for whoever sent it, and here it was the file.  With the
    // port's cancel.cfg such a print is canceled, and print_stats has no error: failed says it, and the console has said why)
    const { state, message } = s.p.print_stats || {}, no = failed() && !had ? kept : state === 'error' && ran && ran !== 'error' ? unwrap(message || '') : ''; if (no && no === kept || state !== 'printing') kept = ''; if (TO_ONE.test(no)) addError(no, undefined, true);
  } else if (method === 'notify_gcode_response') {
    for (const t of blocks(params[0])) line(t);
  } else if (method === 'notify_klippy_ready') {
    begin();
  } else if (method === 'notify_klippy_shutdown' || method === 'notify_klippy_disconnected') {
    s.prompt = null; building = null; eraOver(); cut = []; s.klippyMessage = '';
    s.klippy = method === 'notify_klippy_shutdown' ? 'shutdown' : 'startup';
    // (what the console has until now is of that Klipper.  A service that was restarted leaves no line of it there)
    if (method === 'notify_klippy_disconnected') { const c = conn; soon(api.call('server.gcode_store', { count: 1 }), 5000).then((r) => { const t = r?.gcode_store?.at(-1)?.time; if (c === conn && t) before = t; }, () => {}); }
    begin(); changed('klippy');
  } else if (method === 'notify_filelist_changed') {
    fileSent(params?.[0]); loadFiles();
  } else if (method === 'notify_webcams_changed') {
    loadCams();
  } else if (method === 'notify_history_changed') {
    loadHistory();
  } else if (method === 'notify_proc_stat_update') {
    const t = params?.[0]?.moonraker_stats?.time; if (t > 0) clock = { t, at: performance.now() };
  } else if (method === 'notify_agent_event') {
    agentEvent(params[0]);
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
// What a macro says (RESPOND) begins with "echo:" or what [respond] has
// instead, what a module says with "//".  Here it is without.
let marks = ['//', 'echo:'];
export const spoken = (text) => text.split('\n').map((l) => { const m = marks.find((x) => l.startsWith(x)); return m ? l.slice(m.length).trimStart() : l; }).join('\n');
// What was refused because something has changed since, because a button was an old one, or because it would have done more
// than was looked at, is the answer to one screen, which says it itself: at the others, one of which has changed it, it
// would be false.  They are named one by one: a home that ends in "Nothing was moved" can be nobody's answer, as in the start
// of a print or when somebody pushes filament in, and then every screen has to say it
const TO_ONE = new RegExp([', so nothing was done\\b', '^Nothing was done\\. (?:(?:That|This) button|That was for dock|The head isn\'t waiting in dock)\\b', '^That (?:button belongs to|answer was for) a (?:different|delayed)\\b', '^No (?:load|filament change|filament change of several tools|tool change|calibration|dock|delayed print) is waiting\\b', '^This isn\'t the current (?:calibration step|step of the cold pull)\\b', '^The print is no longer paused$', '^The print is already paused$',
  '^(?:A|Another) print has started since\\b', '^That print is (?:already )?over\\b', '^The nozzle height has changed since\\b', '^SCREEN_FEED: this would pull the filament\\b', '^PRINT_AFTER\\b[^]*, so nothing was changed\\b',
  '^The print went on and was paused again since\\b', '^The file [^]+ has changed since it was checked, so it wasn\'t printed\\b',
  '^M600: the (?:print|filament change) that this was for is over\\b', '^That filament change belonged to an earlier\\b', '^The print that this filament change belongs to is over\\b', '^That prompt to load tool \\d+ has expired\\b', '^Tool \\d+ wasn\'t loaded because (?:another tag has been scanned since|that spool is)\\b'].join('|'));
// (where the connection was lost with a command on its way, its answer can only come on the console.  So one such line is
// said here for each of those, for some minutes: a command can wait behind a long one)
// (one that comes several times is one.  A Klipper that was started anew owes nothing)
// (kept: this has just been answered.  Of TO_ONE it is what a line of the file gets as well.  Nothing else takes its place:
// what waited behind that line runs before failed is set, and can be refused too.  It is over with the next status that has
// no print running: the status that says a print goes on can come late, or never.  A line that has paused the print before
// it failed, with a pause of a screen waiting behind it, has both said: one too many is better than no reason)
const PAUSED = 'The print is already paused';
let cut = [], paid = null, kept = '';
const cutOff = (e, what) => { if (e.sent) { cut.push(steady()); nowInDoubt(what, e.there); } };
const owed = (no) => {
  if (paid?.text === no && steady() - paid.at < 1000) return true;
  cut = cut.filter((at) => steady() - at < 300000); if (!cut.length) return false;
  cut.shift(); paid = { text: no, at: steady() }; return true;
};
// What moves or heats can still do that after the connection was lost, when nobody expects it any more: also when it was sent
// into a silence that nobody knew of yet, and arrives when that is over.  So it is said, by the name of what was pressed, on the
// page of the lost connection (inDoubt), and until somebody has read it: before that no page asks for a hand (trouble, heardNow).
// A pause, a cancel, the start of a print and a scheduled one have words of their own.  And what is in GO_ON has a page that
// comes back with the connection: that is said only if the printer may not have it yet.  (nor is SCREEN_FEED in here: the head
// stands still in it, and nothing heats)
const MOVES = [[/^SCREEN_HOME\b/, 'Home'], [/^SCREEN_MOVE\b/, 'Move'], [/^(?:SCREEN_PICK|INDX_PICK_TOOL) TOOL=(\d+)/, 'Pick up T$1'], [/^(?:SCREEN_PARK|INDX_PARK_NOZZLE)\b/, 'Park nozzle'],
  [/^SET_INDX_TOOL_TEMPERATURE TOOL=(\d+) TARGET=([1-9]\d*)/, 'Heat T$1 to $2 °C'], [/^M1[49]0 S([1-9]\d*)/, 'Heat bed to $1 °C'], [/^INDX_DOCK_ACCEPT DOCK=(\d+)/, 'Measure dock $1'], [/^(?!INDX_FILAMENT_SENSOR_)\w*(?:CALIBRATE|SELFTEST)(?!_PRINTER)/, 'Calibration']];
const GO_ON = [[/^(?:RESUME|M24)\b|^printer\.print\.resume$/, 'Resume'], [/^INDX_RETRY_CHANGE (?!.*ASK=1)/, 'Finish tool change'], [/^(?:_AUTOLOAD_)?LOAD_/, 'Load'], [/^UNLOAD_/, 'Unload'], [/^(?:CHANGE_|M600\b)/, 'Change filament'], [/^PURGE_/, 'Purge'], [/^COLD_PULL\b/, 'Cold pull'],
  [/^(?:SETUP|CALIBRATE|SELFTEST)_PRINTER\b/, 'Printer setup'], [/^_(?!(?:PRINT|SCREEN)_CHECK|\w*_(?:CLOSE|DISMISS|ABORT|CANCEL|LATER|NEVER|SPOOL)\b)/, 'Answer to a question']];
// What heats, or starts a print or goes on with one, line by line: for noHeat.  The answers to the questions of the port's macros are in here as well.  Not
// what only fetches a tool, moves or measures cold, nor what turns off, and no way out.  (A cold pull with all its steps: each leads to heat)
const HEATS = new RegExp(['^SET_INDX_TOOL_TEMPERATURE\\b.*\\bTARGET=0*[1-9]', '^M1(?:04|09|40|90)\\b.*\\bS0*[1-9]', '^(?:SDCARD_PRINT_FILE|RESUME|M24)\\b', '^printer\\.print\\.(?:start|resume)$', '^PRINT_AFTER\\b.*\\bFILE=', '^_PRINT_AFTER_CLEAR\\b',
  '^(?:(?:UN)?LOAD|CHANGE|PURGE)_(?:FILAMENT|ALL)\\b', '^M600\\b', '^COLD_PULL\\b', '^_COLD_PULL_(?!ABORT|FINISH)', '^_AUTOLOAD_(?:LOAD|SPOOL)\\b', '^_LOAD_FILAMENT_(?:RUN|AGAIN)\\b', '^_CHANGE_(?:FILAMENT|ALL)_LOAD\\b', '^_PRINT_CHANGE_(?:LOAD|PURGE|RESUME)\\b',
  '^INDX_RETRY_CHANGE (?!.*ASK=1)', '^INDX_(?:CLEAN_NOZZLE|TOOL_OFFSET_CALIBRATE|PA_CALIBRATE|HEATER_SELFTEST)\\b', '^_ST_HEAT_RUN\\b', '^_CAL_(?:BED|OFFSETS)_RUN\\b'].join('|'), 'i');
// (only in a print: a tool that is picked up gets its temperature back, and an answer about the full bin lets the print go on)
const IN_PRINT = /^(?:INDX_PICK_TOOL|SCREEN_PICK|_WASTEBIN_(?:EMPTIED|GO_ON|EXTENDED))\b/i;
export const heats = (script) => script.split('\n').map((l) => l.trim()).some((l) => HEATS.test(l) || (IN_PRINT.test(l) && runs(s.p)));
export const doubtful = (what, there) => [...new Set(what.split('\n').map((l) => { for (const [is, name] of there ? MOVES : [...MOVES, ...GO_ON]) { const m = is.exec(l); if (m) return name.replace(/\$(\d)/g, (_, i) => m[i]); } }).filter(Boolean))];
export const inDoubt = () => s.errors.find((e) => e.names);
function nowInDoubt(what, there) {
  const names = doubtful(what, there); if (!names.length) return;
  let e = inDoubt(); if (!e) s.errors.push(e = { title: 'Keep your hands out of the printer', names, heard: false, at: steady() });
  sayDoubt(e, [...new Set([...e.names, ...names])]);   // (all that was lost with it is one message)
  changed('error');
}
const sayDoubt = (e, names) => Object.assign(e, { names, text: `The connection was lost before the printer confirmed this: ${names.join(', ')}. The printer may still do it, even after the connection is back. Check it before you reach in.` });
// ... and what is seen to have arrived is in doubt no more: the printer is at it, and asks its next question on its own page
export function noDoubt(...arrived) {
  const e = inDoubt(), left = e?.names.filter((x) => !arrived.includes(x)); if (!e || left.length === e.names.length) return;
  if (left.length) sayDoubt(e, left); else s.errors = s.errors.filter((x) => x !== e);
}
// A Klipper that has stopped says so for every command that was running or waiting, too.  It has a page of its own for that
const itsStop = (no) => ['shutdown', 'error'].includes(s.klippy) && (/^(?:Printer is|(?:Homing|Probing) failed due to printer) shutdown$/.test(no) || (!!s.klippyMessage && oneError(s.klippyMessage.trim(), no)));
function line(text) {
  const no = text.startsWith('!! ') ? unwrap(text.slice(3)) : null;   // (the list of messages keeps it as it came)
  if (single(text)) heard?.push(text);
  if (!promptLine(text)) {
    s.log.push(text); if (s.log.length > 60) s.log.shift();
    // (a scheduled print that didn't start is nobody's answer, whatever its reason: it waits until somebody has read it.  A
    // lost nozzle has a page of its own, from the status.  The printer says it once: plate.js notes it for the screens that are away)
    if (no !== null) { if (NOT_STARTED.test(no)) addError(no, 'Scheduled print didn’t start'); else if (!/lost its nozzle/.test(no) && !itsStop(no) && (!TO_ONE.test(no) || owed(no))) heardError(no); if (no === PAUSED) kept = no; }
  }
  for (const fn of lineListeners) fn(spoken(no === null ? text : `!! ${no}`));
  changed('line');
}

// (the printer takes no name with a quotation mark for it, so the name ends there)
export const NOT_STARTED = /^The delayed print of (.+?) wasn't started\b/;
// The same from the console that Moonraker keeps, for a screen that was away then.  Only what was said after the last print
// was scheduled is about that one.  '': it isn't there, or not any more.  null: no answer
export async function whyNotStarted() {
  const r = await soon(api.call('server.gcode_store', { count: 1000 }), 5000).catch(() => null); if (!r) return null;
  const said = (r.gcode_store || []).filter((l) => l.type === 'response').map((l) => (l.message.startsWith('!! ') ? unwrap(l.message.slice(3)) : spoken(l.message)));
  return said.slice(said.findLastIndex((x) => /^The print of .+ will start in \d+ h\b/.test(x)) + 1).findLast((x) => NOT_STARTED.test(x)) || '';
}

// What the printer refuses it says on the console, and only then as the answer to who has asked.  Some of what
// is sent from here asks whether it may, and a no is nobody's trouble: see quietly.  So as long as one of
// those is out an error waits for a moment, to see whether it is that no
let mayFail = 0; const unsaid = [], knownNo = [];
// (is it the same one?  The console has only the first line of an error as an error, and the answer has all of them)
export const oneError = (a, b) => a === b || (!(a.includes('\n') && b.includes('\n')) && a.split('\n', 1)[0] === b.split('\n', 1)[0]);
function heardError(text) {
  while (knownNo.length && steady() - knownNo[0].at >= 1000) knownNo.shift();
  if (knownNo.some((x) => oneError(x.text, text))) return;
  if (!mayFail) return addError(text, undefined, true);
  const x = { text }; unsaid.push(x); setTimeout(() => { const i = unsaid.indexOf(x); if (i >= 0) { unsaid.splice(i, 1); addError(text, undefined, true); } }, 500);
}
// Klipper says an error on the console and again as the answer to the
// command: once is enough.  (heard: nobody here has had it as an answer yet)
export function addError(text, title, heard = false) {
  // (that this screen only looks is its own word, not the printer's)
  if (text === LOOK_ONLY) [text, title] = ['No command was sent.', 'View-only mode'];
  // (nor is it one of the printer's when a command never went out)
  else if (!title && text.includes(UNSENT)) title = NOT_SENT;
  const last = s.errors.at(-1);
  if (last && oneError(last.text, text) && steady() - last.at < 3000) { if (!heard) last.heard = false; if (text.length > last.text.length) { last.text = text; changed('error'); } return; }
  if (last && !shown(last)) delete last.seen;   // (this one takes its place on the page)
  s.errors.push({ text, title, heard, at: steady() });
  changed('error');
}
// A message with a heading of its own (the chamber got too hot, that fan stopped, a print may still start by itself) comes up by
// itself, and waits while a question or a page lies over it: nobody has read it by then.  So what is begun or answered there
// takes only what that page has said itself, as its last word, for a second, and what came of a button that was pressed
// there (tried): what the printer has refused, and these headings.  That is over with the next try, and with the page
const NOT_SENT = 'Command not sent', TRIED = [NOT_SENT, 'Motors weren’t turned off', 'Printhead not moved', 'Filament change not continued', 'Print not canceled', 'Print not paused'];
const tried = (e) => !e.title || TRIED.includes(e.title), shown = (e) => performance.now() - e.seen > 1000, waits = (e) => !tried(e) && !shown(e), show = (e) => { if (e) e.seen ??= performance.now(); return e; };
export const lastMessage = () => show(s.errors.at(-1)), refused = () => show(s.errors.filter(tried).at(-1));
// (its heading where it has one: it can be about something else than the page.  That a command was not sent, its words say)
export const headed = (e) => (e?.title && e.title !== NOT_SENT ? `${e.title}. ` : '');
export const clearErrors = () => { s.errors = s.errors.filter(waits); };
// ... and when that page goes, answered at another screen, so does what it has said (gone: what has been read there).  All
// else has been under a page that nobody may have looked at: it counts as new for the next one
export const pageGone = () => { s.errors = s.errors.filter((e) => !tried(e) || !shown(e)); for (const e of s.errors) delete e.seen; };
// ... what the printer has refused as the reason for something that ended, and never what is about something else
export const takeRefusal = () => { const e = refused(); clearErrors(); return e?.text || ''; };
// ... and a page that says itself what went wrong takes that one, the last, with it: its words, '' there is none.  (not what
// may still move or heat: such a page can be gone with the connection)
export const takeError = () => { const e = s.errors.filter((x) => !x.names).at(-1); s.errors = s.errors.filter((x) => x !== e && waits(x)); return e?.text || ''; };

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
  // (what was tried on its page, and stood there, goes with it: another screen can have answered it)
  else if (what === 'end') { if (s.prompt) pageGone(); s.ended = s.prompt; s.prompt = null; s.ends++; building = null; }
  else if (!building) return true;
  else if (what === 'text') building.texts.push(arg);
  else if (what === 'button_group_start') { group = []; building.groups.push(group); }
  else if (what === 'button_group_end') group = null;
  else if (what === 'button') (group || (building.groups.push([]), building.groups.at(-1))).push(button(arg));
  else if (what === 'footer_button') building.footer.push(button(arg));
  // (what the printer refused just before it asks is the reason for the question: "That did not
  // work. The console shows what went wrong".  This screen has no console beside the question,
  // so the question takes the reason with it.  What was said before that has nothing to do with it, and
  // nobody may have read it yet: it comes after the question)
  else if (what === 'show') { const now = steady(), near = s.errors.filter((e) => !e.title && now - e.at < 10000), why = near.map((e) => e.text).join('\n'); s.prompt = { ...building, at: steady(), of: thisJob(), turned: jobSince(), moved: toldSince('indx_toolchanger tool', 'indx_head nozzle_present'), ...(why ? { why } : {}) }; s.errors = s.errors.filter((e) => !near.includes(e)); for (const e of s.errors) delete e.seen; }   // (what is left stood on the page before this one: as in pageGone)
    // (turned: has a print begun or ended since it was asked?  moved: has the head got another nozzle?)
  return true;
}

// What the console had before this screen was there, and what it has said since it was asked for that
// (heard: null when nobody waits for it).  The answer can be older than the question that is shown by
// now, or than its end.  A question that began or ended since is as this screen has heard it.  Only a
// part of one, and the rest is in the answer: that first, and then what the answer does not have yet.
let heard = null, before = 0;   // before: the time at the printer of the last line that a Klipper of before has said
export const consoleRead = () => heard === null;   // (until then nobody knows whether something was asked before this connection)
let began = 0;   // the time at the printer of the last line that says how Klipper stands: a newer one is that of another start
function replay(store, now) {
  const start = store.findLast((l) => l.type === 'response' && /^\/\/ Klipper state: /m.test(l.message))?.time || 0;
  if (start > began) { began = start; cut = []; }
  if (now.some((x) => /action:prompt_(begin|end)\b/.test(x))) return;
  // (Moonraker keeps the console over a restart of Klipper, with a line for each start and stop: a question
  // from before that has nobody left who asks it)
  const said = store.filter((l) => l.type === 'response' && !(l.time <= before)).flatMap((l) => blocks(l.message)), then = said.slice(said.findLastIndex((x) => /^\/\/ Klipper state: /m.test(x)) + 1).filter(single);
  let n = Math.min(then.length, now.length); while (n && now.slice(0, n).some((x, i) => x !== then[then.length - n + i])) n--;
  // (what the printer refuses at this moment has nothing to do with a question of before)
  const { errors } = s; s.errors = []; s.prompt = null; building = null;
  for (const x of [...then, ...now.slice(n)]) promptLine(x);
  s.errors = errors;
}

// --- what the screens ask for ------------------------------------------
// A name in a command.  In quotes, as Klipper reads them: with a space in
// it, it would be two
export const quote = (v) => `"${String(v).replace(/[\\"]/g, '\\$&')}"`;
export const UNSENT = 'No command was sent.'; const UNKNOWN = `Waiting for printer status. ${UNSENT}`;
// (is that why it failed?  Then nothing of it has moved or heated anything, and what is on is somebody else's)
export const notSent = (why) => !!why && why.includes(UNSENT);
// The commands of this screen that the printer has not answered yet.  out: it has gone out.  Until then it is with this screen: the
// printer is asked something first, or the connection has gone silent and holds it back (went: see later() in moonraker.js).
// s.running counts all of them, and questions too
const under = [];   // { what, out }
export const commandsOpen = (is = /^/) => under.some((x) => x.out && is.test(x.what)), commandsHeld = () => under.some((x) => !x.out);
const begun = (what) => { const x = { what, out: false }; under.push(x); s.running++; changed('run'); return x; };
const over = (x) => { under.splice(under.indexOf(x), 1); s.running--; changed('run'); };
const goesOut = (x, ...call) => { const p = api.call(...call), out = () => { x.out = true; changed('run'); }; if (p?.went) p.went.then(out); else out(); return p; };
// Resolves when the g-code has ended: null, or why the printer refused it
// (still: see asSeen.  ask: the printer is asked right before, also when nothing holds the command back)
export async function refusal(script, still, { ask = false } = {}) {
  if (!s.synced) return UNKNOWN;
  const cold = noHeat(script); if (cold) return `${cold.text} ${UNSENT}`;
  const seen = asSeen(still, script), own = ownLook(script), x = begun(script);
  try { const no = (ask ? await seen() : null) || await own?.(); if (no) return no; await goesOut(x, 'printer.gcode.script', { script }, seen); return null; }
  catch (e) { cutOff(e, script); return e.message; }
  finally { over(x); }
}
// ... the same, for what may well be refused: the caller says what is to be said of it, and nothing else does.  (A macro
// that another one runs is refused once for each of them, so the console can have the same line several times)
export async function quietly(script, still, how) {
  mayFail++; const from = steady(), no = await refusal(script, still, how); mayFail--; if (no === null) return null;
  for (let i = unsaid.length; i--;) if (oneError(unsaid[i].text, no)) unsaid.splice(i, 1);
  for (let i = s.errors.length; i--;) if (s.errors[i].heard && oneError(s.errors[i].text, no) && s.errors[i].at >= from) { s.errors.splice(i, 1); changed('error'); }
  knownNo.push({ text: no, at: steady() });
  return no;
}
// Has the printer got to all that it was sent before?  An empty line does nothing and has its turn behind that, so its answer
// says so.  It can take as long as that takes, and is nothing that a button has to wait for: it isn't counted.  False: no answer
export const caughtUp = () => api.call('printer.gcode.script', { script: '' }).then(() => true, () => false);
// Somebody has canceled or paused the print, and that has ended what waited for a temperature.  The printer says it as an
// answer to that command, and it is no fault.  Nor is a pause that somebody else was a moment faster with (a pause of its own:
// a macro that is stopped by it has not done what was asked)
const ended = (no, pause = true) => /^Print (canceled|paused) during /.test(no) || (pause && no === 'The print is already paused');
// ... the same, and what was refused is shown: true or false, or null where a cancel or a pause has ended it
export async function gcode(script, still, how) {
  const no = await refusal(script, still, how); if (no === null) return true;
  if (ended(no, /^PAUSE\b[^\n]*$/.test(script))) return null;
  if (live()) addError(no);
  return false;
}
// A command whose answer was lost with the connection: nobody knows whether the printer got it.  When it has told
// again for some seconds what it does, still() says whether all goes on as before, and then that is said
export function afterCut(still, text, title) {
  let from = 0;
  const t = setInterval(() => { if (!live()) return void (from = 0); from ||= performance.now(); if (performance.now() - from < 5000) return; clearInterval(t); if (still()) addError(text, title); }, 500);
}
export async function rpc(method, params, still) {
  if (!s.synced && method.startsWith('printer.print.')) return null;
  const cold = noHeat(method); if (cold) { addError(`${cold.text} ${UNSENT}`); return null; }
  const x = begun(method);
  try { return await goesOut(x, method, params, asSeen(still, method)) ?? true; }
  catch (e) { cutOff(e, method); if (live() && !ended(e.message)) addError(e.message); return null; }
  finally { over(x); }
}
// Klipper's emergency stop, always: null, or why it did not get through
export const estop = () => api.call('printer.emergency_stop').then(() => null, (e) => e.message);

// For what waits for an answer and then sends more: has STOP been pressed since, or has the
// connection or Klipper stopped?  Then it does not go on, and somebody has to begin it again.
// Which of them it was is said with it: false, or that sentence.  Somebody who reads of a stop looks for one, and after a lost
// connection there is none: only what was pressed has to be pressed again
export const STOPPED = 'STOP was pressed or the printer stopped meanwhile. ', LOST = 'The connection was lost meanwhile. ';
const stops = new Set();   // the eras that ended with STOP or a stop of Klipper.  Every other one a lost connection has ended
export const eraOver = (stop = true) => { if (stop) stops.add(s.era); s.era++; };
export const endedBy = (e) => (s.era === e ? false : stops.has(e) ? STOPPED : LOST);
export const since = () => { const e = s.era; return () => endedBy(e); };
// What somebody decides is about the printer as it is shown then.  A connection that is silent for some seconds
// holds a command back until the printer answers, and by then it can be another print, with another tool in the
// head, or a question that somebody has answered at another screen.  So all that a decision goes by is
// noted when it is made, and the printer is asked again right before the command goes out.  Is anything of it
// another one, nothing is sent, and somebody looks at it anew.
//   The same for a command that is about one print or one step of it, and does harm to the next one, also when it
// did not have to wait: its sender asks this first (see forPrint, and ask above).
//   still: is what it is about still so?  true, false, or a sentence that says why not.  It can ask the printer something of
// its own first, and it gets the answer that there is (see unread).  With one, only that and the print are compared, and
// not all of facts(): so what only turns heat off goes out whatever else has changed.
//   script: what goes out.  One that heats is not for a chamber that has become critical meanwhile (noHeat).
// Resolves to null, or why nothing may be sent.  Between this and the printer's own turn for the command there
// is still a moment, and only the printer can look then: see NEEDS.md
const SEEN = ['print_stats', 'virtual_sdcard', 'indx_toolchanger', 'pause_resume', 'gcode_macro M600', 'filaments', 'exclude_object', 'toolhead', 'gcode_move', 'extruder', 'indx_auto_retract', 'indx_heatbreak_fan', 'chamber_protection', CHAMBER];
const facts = () => { const p = s.p, tc = p.indx_toolchanger || {}, m = p['gcode_macro M600'] || {}, pr = p.pause_resume || {};
  return JSON.stringify([p.print_stats?.state, pr.is_paused, pr.pause_count, m.step, m.change, tc.tool, tc.calibrating, tc.head_in_dock, p.filaments?.loaded, p.exclude_object?.excluded_objects, p.toolhead?.homed_axes, p.indx_heatbreak_fan?.stalled, s.prompt?.at]); };
// Is all of that as it is now?  (for a sender that has something of its own to look at as well)
export const alike = () => { const was = facts(); return () => facts() === was; };
export function asSeen(still, script = '') {
  const of = job(), was = facts(), gone = since(), ready = s.klippy === 'ready', halted = () => `${gone()}${UNSENT}${gone() === LOST ? ' Try again.' : ''}`;
  return async () => {
    if (gone()) return halted();
    if (!ready) return null;   // (a Klipper that has stopped has no print, and is only started again)
    const st = await renew(SEEN, true); if (gone()) return halted();
    if (!whole(st, ['print_stats']) || !jobKnown(st)) return `Couldn’t check whether ${of ? 'the print has changed' : 'a print has started'}. ${UNSENT} Try again.`;
    if (job() !== of) return `${job() ? of ? 'A different print is running now' : 'A print has started meanwhile' : 'The print has ended meanwhile'}. ${UNSENT}`;
    const cold = noHeat(script); if (cold) return `${cold.text} ${UNSENT}`;
    const so = await (still ? still(st) : facts() === was); if (gone()) return halted();
    return so && typeof so !== 'string' ? null : so ? `${so} ${UNSENT}` : `The printer’s status changed meanwhile. ${UNSENT} Check it, then try again.`;
  };
}

// Asked now, and not read from the last status, which can be a moment old
export const statusNow = async (objects) => { const { status, eventtime } = await soon(api.call('printer.objects.query', { objects }), 5000); ticks(eventtime); return statusIn(status); };
// ... for what somebody has pressed, and what only goes out with the answer: until then it counts as a command that runs, so
// its button is off, and a second press sends nothing.  (it is none that was sent: see commandsOpen)
export async function askFirst(question) { s.running++; changed('run'); try { return await question; } finally { s.running--; changed('run'); } }
// A print of a file, or one that a host streams (print_stats stays at
// standby for it) or a pause with no print: those the changer says.
const HOST = ['print_active', 'host_print'];
const runs = (p) => ['printing', 'paused'].includes(p?.print_stats?.state) || HOST.some((k) => p?.indx_toolchanger?.[k]);
// What to ask, and whether the answer says enough: a changer that tells of
// host prints and now does not answer leaves it unknown.
const jobAsk = () => ({ print_stats: ['state'], ...(s.p.indx_toolchanger ? { indx_toolchanger: ['tool', ...HOST] } : {}) });
const hostTold = (p) => !(s.p.indx_toolchanger && 'print_active' in s.p.indx_toolchanger) || typeof p?.indx_toolchanger?.print_active === 'boolean';
// Which print it is, '' for none.  The same file printed again is another
// print (job_count), so is one of a host (host_prints) and anything after
// another start of Klipper (extruded_id).  A pause and its resume are the
// same print.
export const job = (p = s.p) => { if (!runs(p)) return ''; const tc = p.indx_toolchanger || {}; return `print ${p.print_stats?.filename || ''} ${p.print_stats?.job_count ?? ''} ${tc.host_prints ?? ''} ${tc.extruded_id ?? ''}`; };
// An answer of the printer can be older than what it has told since: it was
// on its way when a print began.  So what it tells unasked is counted, field
// by field, and so is every print that begins or ends.
const news = new Map();   // "<object> <field>": the number of the notice that told it last
let tick = 0, jobIs = '', jobs = 0;
function noteJob() { const j = job(); if (j !== jobIs) { jobIs = j; jobs++; } }
// For what was begun without a print, or for one: has any begun or ended since?  (One that did
// both while nobody asked counts too.)
export const jobSince = () => { const n = jobs; return () => jobs !== n; };
// ... and has the printer told of one of these fields since?
export const toldSince = (...fields) => { const n = tick; return () => fields.some((f) => news.get(f) > n); };
// Does a print run?  For what ends one.  true, false, or null when the
// printer does not say ("why").  Without Klipper none does, and then a
// restart is what is wanted.  An answer from before a print began or ended
// is none: it is asked again.
export async function jobNow() {
  if (s.klippy !== 'ready') return { runs: false };
  try {
    for (let i = 0; i < 3; i++) {
      const turned = jobSince(), p = await statusNow(jobAsk());
      if (turned()) { if (runs(s.p)) return { runs: true }; continue; }
      if (!p?.print_stats?.state) throw new Error('print status unavailable'); if (!runs(p) && !hostTold(p)) throw new Error('tool changer status unavailable'); return { runs: runs(p) };
    }
    throw new Error('the print status keeps changing');
  } catch (e) { return { runs: null, why: e.message }; }
}
// A print can begin in the moment in which something is sent that is for a printer at rest, and this screen
// hears of it only afterwards.  The printer looks itself: the first line of these is refused then, and the
// rest of a script does not run.  (screen.cfg of the port; one without it takes the script as it is)
// That it has the macro says not yet what it looks for.  One of before 2026-12-20 knows only the prints of a file: not
// those of a computer, and no dock that is measured by hand.  covers: does it look for that, as its text says?  What this
// screen would send by itself goes only to one that does (canTidy).  For what somebody presses, this screen looks once
// more itself, right before (ownLook).  That leaves a moment, and only a newer macro closes it
export const covers = (what) => !!s.cmds?.has('_SCREEN_CHECK') && !!s.guard?.[what];
// A newer one says it itself, for commands that are about one print: 'job' (JOB=<n>: refused in any other one),
// 'change' (M600 CHANGE=<n>: goes on with that change, and never begins one), 'last_object'.  It looks in the moment in
// which it runs the command, so nothing can come in between.  One that doesn't say so gets what it always got
export const looksFor = (what) => [].concat(s.p['gcode_macro _SCREEN_CHECK']?.covers ?? []).includes(what);
// (the number of this print, to be noted when somebody decides, and not when the command goes out.  A pause that no print
// has is of none)
export const thisJob = () => { const tc = s.p.indx_toolchanger || {}; return runs(s.p) && looksFor('job') && Number.isInteger(tc.job) && !tc.pause_without_print ? ` JOB=${tc.job}` : ''; };
// (... and the number of this pause of it, for what goes on with it or picks up a tool in it.  Two people can use one printer:
// a print that somebody else has let go on and paused again since is to stay paused.  JOB is the same for both)
export const thisPause = () => { const { pause, job_state: is } = s.p.indx_toolchanger || {}; return looksFor('pause') && Number.isInteger(pause) && is === 'paused' ? ` PAUSE=${pause}` : ''; };
// ... and is it still that one, as far as this screen can tell?  PAUSE is counted by every printer.  M25 is not, but a file
// that has gone on since is further on by now
// (p: an answer that was asked for since)
const pauseIs = (p) => { const at = (k, f) => p?.[k]?.[f] ?? s.p[k]?.[f] ?? null; return JSON.stringify([job(), at('indx_toolchanger', 'pause'), at('pause_resume', 'pause_count'), at('virtual_sdcard', 'file_position')]); };
export const samePause = () => { const was = pauseIs(); return (p) => pauseIs(p) === was; };
// What everything that can be pressed stands on: which print it is and how many there have been, in a pause also which one, the
// filament change, and the dock that the head was left in.  All of that can be another one while the page looks just the same.
// gestures.js compares it from the moment a finger comes down, and sheets.js for as long as a question is open
export const standsOn = () => {
  const p = s.p, tc = p.indx_toolchanger || {}, paused = p.print_stats?.state === 'paused' || p.pause_resume?.is_paused;
  return { print: JSON.stringify([job(), p.print_stats?.job_count ?? null, tc.host_prints ?? null]), pause: paused ? pauseIs() : '', change: p['gcode_macro M600']?.change ?? null, dock: toldIn() };
};
// How many prints there have been since Klipper was started, of files and of hosts: each one more can have left something on
// the plate.  null: the printer doesn't count both
export const printCount = () => { const files = s.p.print_stats?.job_count, hosts = s.p.indx_toolchanger?.host_prints; return Number.isInteger(files) && Number.isInteger(hosts) ? files + hosts : null; };
// Pause, resume and cancel.  of: thisJob(), as it was then.  Each is a script of its own: the printer notes it for that
// print when it comes, before it waits for its turn, and in a longer script it would be an ordinary line
const PRINT = { pause: 'PAUSE', resume: 'RESUME', cancel: 'CANCEL_PRINT' };
export const printDo = async (what, of, still) => (of ? await gcode(`${PRINT[what]}${of}`, still) || null : rpc(`printer.print.${what}`, {}, still));
// The number of that print for _PRINT_CHECK, 'none' without one.  null: the printer doesn't look for it, or can't tell which it is
const printNow = () => { const { job: n, pause_without_print: loose, job_state: stands } = s.p.indx_toolchanger || {}; return !looksFor('print_check') ? null : !job() || stands === 'none' ? 'none' : Number.isInteger(n) && !loose ? n : null; };
// What is for the print that runs and names none (its speed, its flow, a fan, heat, M24), or is for the time without one:
// Klipper takes it for whatever there is by then.  So the printer is asked right before each of these goes out, also when
// nothing has held it back.  A newer one looks once more itself, in the first line of the same script ('print_check'):
// _PRINT_CHECK JOB=<n>, or JOB=none, refuses what follows in any other print, and nothing else can run between two lines
// of one script.  To one that doesn't know that line it would say nothing, so it is not sent there, and what may have reached
// another print is said afterwards.
//   state: how that print has to stand then, PRINTING, M25 or PAUSE, more than one with a comma.  turns: only while the heat
// break fan isn't known to stand still.  more: what else it has to find as it was, thisPause() or sameTool().  other, title: what
// is said when it may have been another print
//   (never for PAUSE, RESUME and CANCEL_PRINT: the printer notes those when they come, and only as a script of their own.
// And not together with atRest)
export async function forPrint(script, still, { ask = true, state = '', turns = false, more = '', other = '', title = 'Check the print' } = {}) {
  // (a computer can have handed its print to the printer as a file, and not have said yet that it is done, when that file is:
  // for the printer that print is over.  job_state)
  const mine = job(), of = printNow();
  const line = of === null ? '' : `_PRINT_CHECK JOB=${of}${of !== 'none' && state ? ` STATE=${state}` : ''}${more}${turns ? ' FAN=0' : ''}\n`;
  const ok = await gcode(line + script, still, { ask });
  if (ok && !line && other && await renew(['print_stats', 'indx_toolchanger'], true) && job() && job() !== mine) addError(other, title);
  return ok;
}
// In front of what goes on with a print, or heats in it, and is no RESUME (that looks itself: FAN=0): the printer refuses it while it
// knows that the heat break fan stands still.  said: somebody has just said that it is fixed, and it turns only when the nozzle is hot
//   (more: what else it has to look at)
export const fanLine = (said, more = '') => { const of = printNow(), looks = `${said ? '' : ' FAN=0'}${more}`; return of === null || !looks ? '' : `_PRINT_CHECK JOB=${of}${looks}\n`; };
// What a tool is recorded with, what its sensor sees and the size of its nozzle, for a command that writes over just that (CLEAR_FILAMENT,
// SET_FILAMENT): somebody else can have put another filament in by the time that it runs.  (A sensor that is off or doesn't answer keeps a reading that means nothing: see sensed in ui.js)
// sensor: false for a load or an unload, as a hand can be at the filament already
export const sameTool = (n, sensor = true) => {
  const { loaded, slots } = s.p.filaments || {}, type = loaded?.[n], { changes } = slots?.[n] || {}, fs = s.p.indx_filament_sensors, sees = sensor && fs && senses(fs, n) && reads(fs, n) ? fs.filament_detected?.[n] : null, bore = looksFor('tool_nozzle') && s.p.indx_nozzles?.nozzles?.[n]?.diameter; if (!looksFor('tool_record') || !type) return '';
  return ` TOOL=${n} TYPE=${quote(type)}${Number.isInteger(changes) ? ` CHANGES=${changes}` : ''}${typeof sees === 'boolean' ? ` SENSOR=${+sees}` : ''}${bore > 0 ? ` NOZZLE=${bore}` : ''}`;
};
// ... as the line in front of it, without a print.  (Also in front of a start, one for each tool that it uses)
export const stillHas = (n, sensor) => { const more = looksFor('print_check') ? sameTool(n, sensor) : ''; return more && `_PRINT_CHECK JOB=none${more}\n`; };
// A start is for the plate that somebody has looked at: any print since, also one that is over by now, can have left something
// on it.  jobs: printCount() of then.  '' where the printer doesn't look for that (_PRINT_CHECK JOBS=<n>)
export const samePlate = (jobs) => (jobs !== null && looksFor('jobs') && looksFor('print_check') ? `_PRINT_CHECK JOB=none JOBS=${jobs}\n` : '');
// ... and for that version of its file.  at: askTime() of before it was read, and nothing is started without it.  What was written later is another file, also
// with the same size and time
export const sameVersion = (f, at) => (f && looksFor('file') ? ` SIZE=${f.size} MODIFIED=${f.modified}${at ? ` SEEN=${at.toFixed(3)}` : ''}` : '');
const LOOKS = /^(_PRINT_CHECK .*\n)*(_SCREEN_CHECK|SCREEN_\w+)\b/;
const bare = new Set();   // (what goes to a printer at rest that has no such macro)
const ownLook = (script) => { if (!(LOOKS.test(script) || bare.delete(script)) || (covers('host') && covers('hands')) || s.klippy !== 'ready') return null; const dock = s.p.indx_toolchanger?.calibrating ?? null; return asSeen(() => (s.p.indx_toolchanger?.calibrating ?? null) === dock, script); };
export const atRest = (script) => { if (can('_SCREEN_CHECK')) return `_SCREEN_CHECK\n${script}`; bare.add(script); return script; };
// The motors go off so that somebody can move the head.  A printer that keeps the dock that the head is in
// (toldIn) lets nothing through that check until the head is out, and so not them either.  But it looks for a
// print at the commands themselves (M84, SET_STEPPER_ENABLE), so they go there as they are
export const motorsOff = (script) => (toldIn() !== null ? script : atRest(script));
// Turns something off, heat or motors, and never those of a print.  null: done, or { runs } a print has it, { why } nobody knows if
// one does, { gone } STOP, a lost connection or a stop of Klipper meanwhile, and which (since), { no } the printer refused it.
// The printer looks as it does it: a print can have begun since anybody asked.  But it refuses for more than
// a print there, whatever waits for a hand, and heat has to go off then too.  So a refusal is looked into, and
// without a print it goes out as it is.  A print that begins in just that moment loses its heat, and ends
// (motors: never without the printer's own look, see motorsOff.  Under a print they would lose the place of the head.  What
// waits for a hand there has its own way out, and they go off after that)
// (one whose look does not cover the print of a computer is asked once more afterwards: what went wrong is said)
// (a printer that has not said yet if it can look is asked to.  One that can not says so, and goes on with the
// rest: that is for when a print was just looked for, and not for when nobody knows)
export async function turnOff(script, { motors = false } = {}) {
  // (heat goes off whatever else has changed meanwhile: only a print is a reason not to)
  const gone = since(), any = motors ? undefined : () => true, asks = can('_SCREEN_CHECK'), look = async () => { const { runs, why } = await jobNow(); return gone() ? { gone: gone() } : runs === null ? { why } : runs ? { runs } : null; };
  const first = await look(); if (first && !(first.why && s.cmds?.has('_SCREEN_CHECK'))) return first;
  if (asks) {
    const said = await quietly(motors ? motorsOff(script) : atRest(script), any);
    if (said === null) { if (!covers('host') && (await look())?.runs) addError(`A print started just as Dockside turned off the ${motors ? 'motors' : 'heat'}, and this printer’s software is too old to prevent that. Check the print, or cancel it.`, 'Check the print'); return null; }
    const then = await look(); if (then || motors) return then && !then.why ? then : { ...then, no: said };   // (what the printer says of it is more than that nobody knows)
  }
  const no = await quietly(script, any); return no === null ? null : gone() ? { gone: gone() } : { no };
}
// Parts of the status, read anew: false if they can not be
// What the printer said, or false.  Asked with the changer, it says enough
// only with whether a print runs (jobKnown): an answer without it leaves
// what was there before, which is no answer.
export const jobKnown = (st) => !!st && (runs(st) || hostTold(st));
// (what it told since it was asked is newer than the answer, and stays: here and in what is given back)
// (aside: asked now and then beside everything else.  It is nothing that a button has to wait for)
export async function renew(names, aside = false) {
  const from = tick, e = s.era; if (!aside) { s.running++; changed('run'); }
  try {
    const st = await statusNow(Object.fromEntries(names.filter((n) => s.p[n]).map((n) => [n, PARTS[n] || null]))); if (!st || s.era !== e) return false;
    const now = {};
    for (const [k, v] of Object.entries(st)) { now[k] = { ...told(k, v), ...Object.fromEntries(Object.entries(s.p[k] || {}).filter(([f]) => news.get(`${k} ${f}`) > from)) }; s.p[k] = { ...s.p[k], ...now[k] }; }
    noteJob(); return now;
  } catch { return false; }
  finally { if (aside) changed('status'); else { s.running--; changed('run'); } }
}
// Does the sensor of a tool work?  (as its module says it: "sensors" and "enabled", by tool, and "state" of
// the board that reads them all.  startup_only: it was read when Klipper started, and never again)
export const senses = (fs, n) => fs.enabled?.[n] !== false && fs.state !== 'startup_only' && !['not_calibrated', 'disconnected'].includes(fs.sensors?.[n]);
// ... and is what it says of now?  The board can have stopped answering, and a sensor can be not read yet:
// what is in the list is from before then, or nothing
export const reads = (fs, n) => fs.state !== 'no_answer' && !['unknown', 'uninitialized'].includes(fs.sensors?.[n]);
// The lists that have one entry for each tool: how long they have to be is what the changer says, and not
// how long they were before, as the first answer can have been cut short too
const EACH = { filaments: ['loaded', 'slots'], indx_nozzles: ['nozzles', 'told', 'stale_offsets'], indx_filament_sensors: ['filament_detected', 'sensors', 'enabled'], indx_toolchanger: ['docks', 'targets'], indx_tool_mapping: ['gcode_to_tool'] };
const short = (k, f, x, n) => !!n && ((EACH[k]?.includes(f) && Array.isArray(x)) || (Array.isArray(s.p[k]?.[f]) && s.p[k][f].length === n)) && !(x?.length >= n);
// An answer can be cut short: a list with fewer tools than there are, or a sensor that works and says
// nothing.  That is no answer about the tools that are missing, so the whole field is left out of it
function told(k, v) {
  const was = s.p[k] || {}, n = (k === 'indx_toolchanger' ? v?.tool_count : null) ?? s.p.indx_toolchanger?.tool_count, st = Object.fromEntries(Object.entries(v || {}).filter(([f, x]) => !short(k, f, x, n)));
  const saw = was.filament_detected, sees = st.filament_detected;
  if (k === 'indx_filament_sensors' && Array.isArray(saw) && sees && saw.some((x, i) => typeof x === 'boolean' && typeof sees[i] !== 'boolean' && senses({ ...was, ...st }, i))) delete st.filament_detected;
  return st;
}
// Did it say all of it?  What is missing would still be what was known before
const TELLS = { filaments: ['loaded'], indx_nozzles: ['nozzles', 'stale_offsets'], indx_filament_sensors: ['filament_detected', 'sensors', 'enabled'], indx_toolchanger: ['docks'], print_stats: ['state'], heater_bed: ['temperature'], pause_resume: ['is_paused'], gcode_move: ['homing_origin', 'position'], indx_auto_retract: ['back_at_least'] };
export const whole = (st, names) => !!st && names.every((n) => !s.p[n] || (!!st[n] && TELLS[n].every((f) => s.p[n][f] === undefined || st[n][f] !== undefined)));
// ... for what goes by one of them alone (still of asSeen): '', or that it is not in the answer.  Nothing is decided by what was
// known before
export const unread = (st, name) => (whole(st, [name]) ? '' : 'The printer didn’t report all of its status.');
// A command that fails ends its script, and what the next line was to turn
// off stays on.  So the heat that it asked for goes off here: the bed if it
// has that target, the nozzle if its target is another one than before.
// Not when a print has begun since or runs, also one of a host, and not
// when the printer stopped.  Heat that stays on is said, whatever the reason: also when nobody knows
// what is on (then it goes by what the printer told last)
export async function coolAfter({ bed = 0, nozzle = 0 } = {}) {
  if (!live()) return;
  const p = await statusNow({ heater_bed: ['target'], extruder: ['target'], ...jobAsk(), indx_toolchanger: ['tool', ...HOST] }).catch(() => null);
  const knows = !!p?.print_stats && hostTold(p), at = knows ? p : s.p; if (!live() || runs(at) || runs(s.p)) return;   // (or told of since)
  const t = at.extruder?.target, n = at.indx_toolchanger?.tool;
  const off = [...(bed && at.heater_bed?.target === bed ? ['M140 S0'] : []), ...(t > 0 && t !== nozzle && n >= 0 ? [`SET_INDX_TOOL_TEMPERATURE TOOL=${n} TARGET=0`] : [])];
  if (off.length) { const no = await turnOff(off.join('\n')); if (no && !no.runs && !no.gone && live()) addError(no.no || `Couldn’t check whether a print is active (${no.why}). Tap Cool down on the Home page.`, 'Heaters weren’t turned off'); }
}
// Does the printer have this command?  When it did not say, let it refuse
export const can = (cmd) => !s.cmds || s.cmds.has(cmd);
export const lookOnly = () => api.control === false;
export const host = () => api.host || '';   // (none in the simulator)
export const fileUrl = (p) => api.fileUrl(p);

// One list at a time.  Who asks while one is on its way gets another one
// after it, and ten who ask get the same one: an upload says so many times
let listing = null, more = false;
export function loadFiles() {
  if (listing) { more = true; return listing; }
  return listing = (async () => { let ok; do { more = false; ok = await readList(); } while (more); return ok; })().finally(() => { listing = null; });
}
// The printer says when a file was sent again, or another one moved to its place.  Its time and its
// size can be the same all the same, so that is counted, and what was read of it does not count.
const sent = new Map();
export const sentAgain = (path) => sent.get(path) || 0;
function fileSent(o) {
  const path = o?.item?.path; if (!path || (o.item.root && o.item.root !== 'gcodes') || !/^(create|modify|move)_file$/.test(o.action || '')) return;
  renewed(path);
}
function renewed(path) {
  sent.set(path, sentAgain(path) + 1); for (const f of s.files || []) if (f.path === path) { f.meta = null; f.failed = false; }
  // (a delayed print of it was looked at with what it was.  Not one that another screen has set since,
  // which this screen has not read yet: the printer counts them)
  const id = s.p['gcode_macro PRINT_AFTER']?.id, mine = (k, x) => k !== 'due' || x.id == null || id == null || x.id === id;
  const set = Object.fromEntries(['due', 'wait'].filter((k) => s.plate?.[k]?.file === path && s.plate[k].rev !== 'replaced' && mine(k, s.plate[k])).map((k) => [k, { ...s.plate[k], rev: 'replaced' }]));
  if (Object.keys(set).length && !lookOnly()) setPlate(set);
}
const key = (f) => `${f.path}|${f.modified}|${f.size}|${sentAgain(f.path)}`;
// What a file asks of the printer, as text: its tools, each with its material, color and grams, and the
// nozzles.  Kept with a delayed print: the time and the size of a file can be the same with other tools
export const needOf = (meta) => (meta?.uses ? JSON.stringify([meta.uses.map((u) => [u.tool, u.type, u.color ?? null, u.weight ?? null]), meta.nozzle_diameter ?? null]) : null);
// All that Moonraker says of a file, as text: is it another one, under the same name, time and size?  (Without what it notes of the
// prints of it)
const saysOf = (meta) => JSON.stringify(Object.keys(meta).filter((k) => !['print_start_time', 'job_id'].includes(k)).sort().map((k) => [k, meta[k]]));
// The size of the nozzle for each tool that a file was sliced for.  Moonraker tells the first one only; the
// whole list is in what the slicer writes at the end of the file.  Asked for once for each version of a file,
// and only if it uses another tool than the first.  [] when it can't be read
const sizes = new Map(), sizing = new Map(), oneSize = (v) => !Array.isArray(v) && !/[;,]/.test(String(v ?? ''));
export const sizesOf = (f) => sizes.get(key(f));
// (it is on its way, and nothing was read of this file yet)
export const sizesAsked = (f) => sizing.has(key(f)) && !sizes.has(key(f));
// ... and what is noted of them with a delayed print, for a page that was loaded since and can't read the file
export const sizesNoted = (f, l) => { if (l?.length && !sizesOf(f)?.length) sizes.set(key(f), l); };
export function readSizes(f) {
  if (!f?.meta || !oneSize(f.meta.nozzle_diameter) || !f.meta.uses?.some((u) => u.tool > 0)) return null;
  const k = key(f), size = f.size || 0, end = f.meta.gcode_end_byte; if (sizes.get(k)?.length || !api.tail) return null;
  if (!sizing.has(k)) {
    const from = Math.max(end > 0 && end < size ? end : size - 100000, size - 400000, 0);
    sizing.set(k, api.tail(f.path, from).then((text) => (/^; nozzle_diameter = (.+)$/m.exec(text)?.[1] || '').split(',').map(Number).filter((x) => x > 0), () => []).then((l) => { sizes.set(k, l); changed('files'); setTimeout(() => sizing.delete(k), l.length ? 0 : 30000); }));
  }
  return sizing.get(k);
}
async function readList() {
  const c = conn; if (!s.listed) { s.listed = null; changed('files'); }
  const list = await soon(api.call('server.files.list', { root: 'gcodes' }), 20000).catch(() => null);
  if (c !== conn) return false;   // what another connection has said
  s.listed = !!list;
  if (!list) { s.files ||= []; changed('files'); return false; }
  const old = new Map((s.files || []).map((f) => [key(f), f.meta]));
  s.files = list.sort((a, b) => b.modified - a.modified).map((f) => ({ ...f, meta: old.get(key(f)) || null }));
  changed('files'); readAll();
  return true;
}
// What is in them, one after the other, and always of the list that is now
let reading = false;
async function readAll() {
  if (reading) return; reading = true;
  //   (one that is being asked about anew has its answer on the way: another question now would take its place)
  for (let f; (f = s.files.find((x) => !x.meta && !x.failed && !x.late && !anewOf.has(key(x))));) await readFile(f);
  reading = false;
}
// Without an answer there is no meta: nothing is known of the file then,
// and "failed" says that nobody is asking any more.  The list can be a new
// one when the answer comes, so it goes to the file as it is there.
// (anew: asked whatever is known already, for a print that is about to start.  Of several answers
// for one file the one to the last question counts, however late the others come.  'look': the same,
// but without an answer what was read before stays.)  Resolves to whether there was an answer
const asked = new Map(), last = new Map(), anewOf = new Map(), odd = new Set();
// What was read last of each file, also when it couldn't be read since: the next answer is compared with that
const lastSeen = new Map(), keep = (f, meta) => lastSeen.set(f.path, { k: key(f), meta });
export const knownOf = (f) => (f && lastSeen.get(f.path)?.k === key(f) ? lastSeen.get(f.path).meta : null);
export function readFile(f, anew = false) {
  const k = key(f); if (!anew && asked.has(k)) return asked.get(k);
  const turnOf = (last.get(f.path) || 0) + 1; last.set(f.path, turnOf);
  // (by its path first: with thousands of files this is asked thousands of times)
  const same = () => (s.files || []).filter((x) => x.path === f.path && key(x) === k);
  const put = (o) => { if (last.get(f.path) !== turnOf) return; for (const x of new Set([f, ...same()])) if (key(x) === k) Object.assign(x, o); changed('files'); };
  if (!anew) put({ failed: false });
  // (of a file that was just sent Moonraker tells what it knew of the one before, until it has read the new one: some seconds for a big
  // one.  Its size and time say so.  Asked again then, and until it is told nothing is known of this one.  Half a minute later there is
  // nothing newer: with the same size it is this one, and only its time was set by who sent it)
  const older = (meta) => meta.size !== undefined && meta.modified !== undefined && (meta.size !== f.size || (Math.abs(meta.modified - f.modified) > .001 && !odd.has(k)));
  const again = () => { const late = (f.late || 0) + 1; put({ meta: null, late, failed: late > 10 }); if (late <= 10) setTimeout(() => { const x = same()[0]; if (x?.late === late && !x.meta) readFile(x); }, 3000); };
  // (a question that gets no answer ends too: the next file has its turn, and this one can be asked again)
  const p = soon(api.call('server.files.metadata', { filename: f.path }), 15000).then(tidy).then((meta) => {
    if (older(meta) && (f.late || 0) >= 10 && meta.size === f.size) odd.add(k);
    if (older(meta)) { again(); return false; }
    // (another content under the same time and size, and nobody said so.  Only of the version that was
    // asked about: the list can have a newer one by now, which this answer says nothing of)
    const now = same(), was = now.length && (f.meta || knownOf(now[0]));
    if (last.get(f.path) !== turnOf) return true;
    if (was && saysOf(was) !== saysOf(meta)) { renewed(f.path); for (const x of now) Object.assign(x, { meta, failed: false, late: 0 }); keep(now[0], meta); changed('files'); return true; }
    if (now.length) keep(now[0], meta); put({ meta, failed: false, late: 0 }); return true;
  }, () => { if (anew !== 'look') put(anew ? { meta: null, failed: true } : { failed: !f.meta }); return false; }).finally(() => { if (asked.get(k) === p) asked.delete(k); });
  if (!anew) asked.set(k, p);
  else { anewOf.set(k, p); p.finally(() => { if (anewOf.get(k) === p) { anewOf.delete(k); readAll(); } }); }
  return p;
}
// A file as it is on the printer now: undefined if it is gone, null if the
// printer does not say.  (failed: it is there, and nobody knows what is in it)
export async function fileNow(path) {
  const at = () => s.files.find((x) => x.path === path), read = async () => { if (!(await loadFiles())) return null; const f = at(); if (f) await readFile(f, true); return s.listed ? at() : null; };
  s.running++; changed('run');
  try { return await soon(read(), 25000); } catch { return null; } finally { s.running--; changed('run'); }
}
// The prints of before.  "none": this Moonraker keeps no list
// The cameras that Moonraker knows, those that are switched on.  Their
// addresses are whole, or begin at the web server of the printer
// (/webcam/...), which is not Moonraker's own port.
//
// A whole one can name the printer as only its own network knows it (klipper.local),
// or as only the printer itself does (localhost).  This page has reached it by a name
// that does work from here: that one is asked, at the same port and path.  Another
// computer's address stays as it is, and so does https: its certificate is for the name.
const reached = () => api.host?.replace(/:\d+$/, '') || '';
function ownName(host) {
  const h = host.toLowerCase().replace(/\.$/, ''), name = (s.sys?.hostname || '').toLowerCase(), short = name.split('.')[0];
  return /^(localhost|127(\.\d+){3}|\[::1\])$/.test(h) || (!!name && [name, short, `${short}.local`].includes(h))
    || Object.values(s.sys?.network || {}).some((n) => (n.ip_addresses || []).some((a) => a.address?.toLowerCase() === h.replace(/^\[|\]$/g, '')));
}
export function camUrl(u) {
  if (!u || /^data:/.test(u) || !reached()) return u || '';
  if (!/^https?:/.test(u)) return `http://${reached()}${u.startsWith('/') ? '' : '/'}${u}`;
  let at; try { at = new URL(u); } catch { return u; }
  if (at.protocol !== 'http:' || !ownName(at.hostname)) return u;
  at.hostname = reached(); return at.href;
}
// A camera behind go2rtc (Mainsail's service "webrtc-go2rtc", its address
// .../stream.html?src=<name>): its moving picture comes over go2rtc's websocket,
// /api/ws?src=<name>, which is all of go2rtc that this screen needs.
export const relayOf = (u) => { const m = /^(https?):\/\/([^/?#]+)((?:\/[^?#]*?)?\/)(?:stream\.html|webrtc\.html|api\/ws|api\/stream\.mp4)\?(?:[^#]*&)?src=([^&#]+)/.exec(u || ''); return m ? `${m[1] === 'https' ? 'wss' : 'ws'}://${m[2]}${m[3]}api/ws?src=${m[4]}` : ''; };
// Of two answers that are on their way the one to the later question counts, in whichever order they
// come.  And none at all counts when there is nothing newer to wait for.
const inTurn = () => { let asks = 0, taken = 0; return () => { const c = conn, n = ++asks; return (ok) => { if (c !== conn || n < taken || (!ok && n < asks)) return false; taken = n; return true; }; }; };
const camTurn = inTurn(), pastTurn = inTurn();
let camsSaid = [];   // the cameras as Moonraker has them: what the printer calls itself can be known later than they are (loadSys)
const camList = () => camsSaid.map((w) => {
  const stream = camUrl(w.stream_url), relay = /go2rtc/i.test(w.service || '') || /stream\.html\?/.test(stream) ? relayOf(stream) : '';
  return { name: w.name || 'Camera', service: w.service || '', snap: camUrl(w.snapshot_url), stream, relay, flipH: !!w.flip_horizontal, flipV: !!w.flip_vertical, rot: +w.rotation || 0 };
});
export async function loadCams() {
  let list = [], ok = true, none = false; const mine = camTurn(), c = conn;
  try {
    list = ((await soon(api.call('server.webcams.list'), 10000)).webcams || []).filter((w) => w.enabled !== false && (w.snapshot_url || w.stream_url));
  }
  catch (e) { ok = false; none = /not found/i.test(e.message); /* (a Moonraker without cameras.  A screen that only looks may ask: it is in the list of api/moonraker.js) */ }
  if (!mine(ok)) return;
  // (no answer is not "none": those that there were stay, and it is asked again)
  if (ok || none) { camsSaid = list; s.cams = camList(); changed('cams'); } else setTimeout(() => c === conn && loadCams(), 3000);
}
export async function loadHistory() {
  const mine = pastTurn(); let got;
  try { got = { jobs: (await soon(api.call('server.history.list', { limit: 50, start: 0, order: 'desc' }), 15000)).jobs || [] }; }
  catch (e) { got = { jobs: [], failed: true, none: /not found/i.test(e.message) }; }
  if (mine(!got.failed)) { s.history = got; changed('files'); }
}
// PrusaSlicer's lists arrive as JSON in a string
// (and a number as text, from whatever wrote the file: what is no number is not known)
const num = (v) => { const n = finite(v); return n >= 0 ? n : null; };
const NUMBERS = ['filament_weight_total', 'filament_total', 'estimated_time', 'first_layer_bed_temp', 'first_layer_extr_temp', 'layer_height', 'first_layer_height', 'object_height', 'layer_count'];
function tidy(raw) {
  const meta = { ...raw, ...Object.fromEntries(NUMBERS.filter((k) => raw[k] !== undefined).map((k) => [k, num(raw[k])])) };
  const list = (v) => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v); return Array.isArray(a) ? a : [a]; } catch { return v ? String(v).split(';') : []; } };
  const types = list(meta.filament_type), colors = list(meta.filament_colors?.length ? meta.filament_colors : meta.extruder_colors);
  const ext = list(meta.extruder_colors), weights = list(meta.filament_weights).map(num), named = list(meta.referenced_tools).map(num).filter(Number.isInteger);
  // All filaments of one colour in the profile: the slicer's tool colours tell more
  const same = colors.length > 1 && new Set(colors).size === 1;
  let used = named.length ? named : weights.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
  // One tool and no list of them: T0, but only for a file that says it uses
  // filament at all.  An answer without any of it ({}, or only the size and
  // the time) says nothing, and no tool is made up for it.
  if (!used.length) { if (!(meta.filament_weight_total > 0 || meta.filament_total > 0 || types.some(Boolean))) throw new Error('The file details don’t say which tools it uses'); used = [0]; }
  // (one tool, as the file says itself, and no weight for it: all that the file needs is for that one.
  // For several of them nobody knows how it is shared out)
  used = [...new Set(used)]; const all = used.length === 1 && (named.length || types.filter(Boolean).length < 2) && weights[used[0]] == null && !weights.some((w) => w > 0) && meta.filament_weight_total > 0 ? meta.filament_weight_total : undefined;
  return { ...meta, uses: used.map((t) => ({ tool: t, type: types[t] || types[0] || '', color: tint((same ? ext[t] : colors[t]) || ext[t]), weight: weights[t] ?? all })) };
}

// The temperatures of every material as the printer has them: its own ones,
// and what its configuration changes or adds.  The status has them for the
// tool in the head only; LIST_FILAMENTS says all of them on the console
// ("PETG   nozzle 230  bed  85  probe 150  (custom)").  Nothing else is
// taken for them: what the printer did not say is not known here.
let listed = 0;
lineListeners.push((text) => {
  if (!/^Known materials:/m.test(text)) return;
  const list = {};
  for (const l of text.split('\n')) { const m = /^(\S+)\s+nozzle\s+(\d+)\s+bed\s+(\d+)/.exec(l.trim()); if (m) list[m[1]] = { nozzle: +m[2], bed: +m[3], custom: /\(custom\)/.test(l) }; }
  if (Object.keys(list).length) { s.profiles = { list }; listed++; changed('profiles'); }
});
let profilesAsked = null;   // (whoever asks while they are being read waits for that one)
export const readProfiles = () => (s.profilesNote === 'reading' && profilesAsked ? profilesAsked : profilesAsked = askProfiles());
async function askProfiles() {
  s.profilesNote = 'reading'; changed('profiles');
  const t = turn, before = listed, no = !live() ? UNKNOWN : s.cmds && !s.cmds.has('LIST_FILAMENTS') ? 'the printer doesn’t support LIST_FILAMENTS' : await api.call('printer.gcode.script', { script: 'LIST_FILAMENTS' }).then(() => null, (e) => e.message);   // (not counted as work: nothing waits for it but this)
  if (t !== turn) return;
  for (const end = steady() + 1500; no === null && listed === before && steady() < end;) await new Promise((r) => setTimeout(r, 50));
  if (t !== turn) return;
  s.profilesNote = no !== null ? (no === LOOK_ONLY ? 'view-only mode prevents Dockside from requesting material settings' : no) : listed === before ? 'the printer didn’t return a list of materials' : '';
  if (s.profilesNote) s.profiles = null;
  changed('profiles');
}

// What comes out of the database was not always written here: a script, a hand or a backup of another version can have been
// there.  So each value is looked at once, where it is read, and what is of another kind than it has to be counts as not set.
// It stays there as it is, until somebody chooses something else
const isText = (v) => typeof v === 'string', isNum = (v) => Number.isFinite(v), plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const KIND = { type: isText, name: isText, vendor: isText, id: isText, label: isText, where: isText, left: isNum, at: isNum, color: (v) => isText(v) && /^#[0-9a-f]{6}$/i.test(v),
  db: (v) => !!plain(v) && [v.filament, v.spool, v.maybe].every((x) => x == null || isText(x)), opt: (v) => !!plain(v) && [v.nozzle, v.bed].every((x) => x == null || Array.isArray(x)) };
const sound = (v) => { const x = plain(v); return x && Object.fromEntries(Object.entries(x).filter(([k, y]) => y == null || !KIND[k] || KIND[k](y))); };
const hasName = (x) => !!x?.name?.trim();
// (a spool without a name or a color is one that nobody knows: the printer may)
export const spoolIn = (v) => { const x = sound(v); return hasName(x) && x.color ? x : null; };
// (one of your own stays in the list: there it can be put right, or deleted)
export const ownIn = (v) => { const x = sound(v); return x && { ...x, type: x.type || '', name: hasName(x) ? x.name : 'No color set', vendor: x.vendor || '', color: x.color || '#8d9399' }; };
const PREF = { bright: (v) => isNum(v) && v > 0 && v <= 100, sleep: (v) => isNum(v) && v >= 0, print: (v) => ['show', 'dark', 'on'].includes(v), h24: (v) => typeof v === 'boolean', autoload: (v) => typeof v === 'boolean' };
export const prefsIn = (v) => Object.fromEntries(Object.entries(plain(v) || {}).filter(([k, x]) => Object.hasOwn(PREF, k) && PREF[k](x)));
// What is noted of a print that starts later (due), that waits for the plate (wait), or that was canceled (dropped).  The first
// one starts by itself, so nothing that it is held against is left out as if nobody had noted it: that print would start
// unchecked.  What can't be read of that stays as something that nothing is equal to, and the last look before the start cancels
// the print for it, and says so: a filament or all of them (null), the tools that were chosen (to: null), the version of the
// file ('' is none, and a number is a time that the file has or not: outdated in plate.js), and what the file needs, which
// stays as it is.  The rest counts as not set.  Without it more is looked at and not less: at once instead of right before the
// start (at), for every print of that file (id, delay).  Is it only the clock that at goes by (by: null), the time is said all the
// same, by the clock of this screen, and only the look doesn't wait for it: lookIn in plate.js
const isNo = (v) => Number.isInteger(v) && v >= 0, listOf = (v, is) => Array.isArray(v) && v.every(is), unset = (x) => x == null;
const NOTE = { id: isNum, at: isNum, delay: isNum, looked: isNum, by: (v) => isNum(plain(v)?.up) && (unset(v.time) || isNum(v.time)) && (unset(v.on) || isNum(v.on)) && (unset(v.id) || isNum(v.id) || isText(v.id)), seen: (v) => listOf(v, isText), sizes: (v) => listOf(v, (x) => isNum(x) && x > 0), mark: (v) => !!plain(v), what: isText, then: isText, said: isText };
const toolIn = (v) => (isText(plain(v)?.type) && ['id', 'roll', 'look'].every((k) => unset(v[k]) || isText(v[k])) ? v : null), hadIn = (v) => plain(v) && Object.fromEntries(Object.entries(v).map(([n, x]) => [n, toolIn(x)]));
const planIn = (v) => { const x = plain(v), ok = listOf(x?.to, isNo) && (unset(x.join) || (!!plain(x.join) && Object.entries(x.join).every(([a, b]) => /^\d+$/.test(a) && isNo(b)))); return { ...x, ...(ok ? {} : { to: null, join: {} }), ...(unset(x?.has) ? {} : { has: hadIn(x.has) }) }; };
// (starts: by itself.  For one that waits somebody can have noted no version, and it isn't set again then)
const noteIn = (v, starts) => {
  if (!isText(plain(v)?.file)) return null;
  const x = Object.fromEntries(Object.entries(v).filter(([k, y]) => unset(y) || !Object.hasOwn(NOTE, k) || NOTE[k](y)));
  if (!isNum(x.at)) { x.at = null; delete x.by; } else if (!unset(v.by) && !x.by) x.by = null;
  if (unset(x.rev) ? starts : !isText(x.rev) && !isNum(x.rev)) x.rev = '';   // (a number: one of before the size was noted, too)
  return { ...x, ...('has' in x ? { has: hadIn(x.has) } : {}), ...(unset(x.plan) ? {} : { plan: planIn(x.plan) }) };
};
// (whether the plate is clear is not known then, and that is not clear.  A dock with the head in it stays one, whatever its number is)
export const plateIn = (v) => { const x = { ...plain(v) }; for (const k of ['wait', 'due', 'dropped']) if (k in x) x[k] = noteIn(x[k], k === 'due'); if ('clear' in x && typeof x.clear !== 'boolean') x.clear = false; return x; };
// ... and a note of a scheduled print of which not even the file can be read: is there one, that is no print of somewhere else
let noteOdd = false; export const oddNote = () => noteOdd && !s.plate?.due;

// Colour and vendor per tool: the printer has no place for them yet, so
// they are kept in Moonraker's own database, under this screen's name.
// Which spool is in which tool.  Every naming has a key of its own ("tool_spools.<tool>_<when>":
// { at, spool, there, took }: there is what the printer had for the tool then, and took that it has taken this one and saved it, see spoolNow), and what is forgotten is deleted by the keys that were known when that was decided.
// Moonraker sets or deletes one field of a record in one step, so whatever comes late to it, and from
// whichever screen: a forgetting can not take away what was named since, and nothing that is said of
// one tool touches another.  Of two that are there the later one counts.
// Under all of it lies the one list for all tools ("spools") that this screen kept until 2026-12-23: it
// is read as it was and not written any more.  "tool_spools.<tool>": { none: true } says that it does
// not count for that tool.
async function storedSpools() {
  const [each, all] = await Promise.all([stored('tool_spools'), stored('spools')]); if (!each.read || !all.read) return { read: false };
  const old = Array.isArray(all.value) ? all.value : [], value = old.map(spoolIn), keys = old.map((x, n) => (x ? [String(n)] : [])), at = [], before = [], rest = [];
  const list = Object.entries(each.value && typeof each.value === 'object' ? each.value : {});
  for (const [k] of list) if (/^\d+$/.test(k)) { value[+k] = null; keys[+k] = []; }
  for (const [k, x] of list) {
    const n = +(/^(\d+)_/.exec(k)?.[1] ?? NaN); if (!(n >= 0)) continue;
    if (!x?.spool) { (rest[n] ||= []).push(k); continue; }   // (what is left of one that was deleted just as the printer took it)
    const when = isNum(x.at) ? x.at : 0; (keys[n] ||= []).push(k); if (!(when <= at[n])) { at[n] = when; value[n] = spoolIn(x.spool); before[n] = x.took ? { ...x.there, took: true } : x.there || null; }
  }
  return { read: true, value, keys, at, before, rest };
}
// The keys that a tool has as far as this screen knows, and the time of the last one
const toolKeys = [], know = (n) => (toolKeys[n] ||= { keys: new Set(), at: 0 });
// (a choice that is not saved yet can be there already, and what it comes after too)
const learn = (r) => { for (let n = 0; n < Math.max(toolKeys.length, r.keys.length); n++) { const k = know(n); k.keys = new Set([...(r.keys[n] || []), ...(unkept.has(n) ? k.keys : [])]); k.at = Math.max(k.at, +r.at[n] || 0); } };
let spoolsOf = -1;   // the connection in which the kept spools were read
export const spoolsRead = () => spoolsOf === s.era;
// Several can ask at the same time, and an answer can be old when it comes.  So it is not taken when a
// later question was answered before it, and asked for again when this screen has written since.
let asks = 0, answered = 0, wrote = 0;
async function takeSpools() {
  const t = turn, n = ++asks, w = wrote, r = await storedSpools(); if (t !== turn || !r.read) return false;
  if (n < answered) return true;
  if (w !== wrote) return takeSpools();
  answered = n; spoolsOf = s.era; learn(r); hadThen = r.before; s.spools = spoolList(r.value); return true;
}
async function loadSpools() {
  const t = turn, ok = await takeSpools(); if (t !== turn) return;
  // (a choice of this screen that is not saved yet stays on top, and goes out now)
  if (!ok) { s.spools = spoolList(s.spools); setTimeout(() => t === turn && readSpools(), 3000); }
  if (unkept.size) setTimeout(saveSpools, 0);
}
// What was said here and is not kept yet stays on top of what is read; one
// write after the other, so that two from here keep their order.
// { spool, still, untold, key, at, before, there }.  still: for how long it holds: a choice of a moment (an
// unload in M600) is asked again before every try, and dropped once it is over.  untold: kept over a
// lost connection before the printer was told of it.  key and at: its own.  before: the keys it ends:
// those that this screen knew then, and those that it finds at the write, as another screen can have
// named one that was not read here yet.  (early: a forgetting takes only what it finds while that must
// be older than itself, see unnamed)
const unkept = new Map();
const holds = (x) => !x.still || x.still(), drop = (n, x) => { if (unkept.get(n) === x) unkept.delete(n); };
const choice = (n, spool, still) => { const k = know(n), since = spool ? null : still?.early ? still : unnamed(n), at = Math.max(Date.now(), k.at + 1); return { spool, still, key: spool ? `${n}_${at.toString(36)}${Math.random().toString(36).slice(2, 6)}` : '', at, made: Date.now(), since: steady(), before: new Set(since ? since.keys : k.keys), early: since?.early, there: spoolNote(s.p.filaments?.slots?.[n]) }; };
let spoolLine = Promise.resolve();
// (every list that is shown or written: a pending choice that no longer holds goes first)
const spoolList = (from) => { for (const [n, x] of [...unkept]) if (!holds(x)) drop(n, x); const list = Array.from({ length: s.p.indx_toolchanger?.tool_count || 8 }, (_, i) => from?.[i] || null); for (const [n, x] of unkept) list[n] = x.spool; return list; };
// What a tool had is forgotten when a load, an unload or a change says so, and that holds until somebody
// names what is in it now: however long that takes, whichever screen it is, and also when the database
// takes nothing until the load is over.  The printer tells: it forgets the name of a tool at every load
// and has one again when it is given one.  So its new names are counted, for each tool.  A printer that
// keeps no names tells nothing: there it holds until it is saved, and as it deletes only what is older,
// what was named since comes out from under it then.
// (goneHere: what the printer had for a tool when its spool was forgotten here.  It is over although the printer still
// has it: a page that only looks does not tell it, and it can refuse)
const given = [], lastName = [], goneHere = [];
export const nameThere = (n) => { const x = s.p.filaments?.slots?.[n]; return x ? spoolKey(x) : null; };
export function seeNames() {
  (s.p.filaments?.slots || []).forEach((_, n) => { const x = nameThere(n), was = lastName[n]; lastName[n] = x; if (goneHere[n] && x !== null && x !== goneHere[n].spool) goneHere[n] = null; if (x && was !== undefined && was !== x) given[n] = (given[n] || 0) + 1; });
}
// (early: what the database has for the tool is from before this.  A new spool is only named when its
// load or change is over, and the line that says so comes to every screen before the name can be read.
// Without a connection the line is missed: a printer that keeps no names says nothing of it later.
// keys: what this screen knew when it began)
const ends = [];
onLine((text) => { const m = /^(?:Tool (\d+) is loaded\.|Filament change of tool (\d+) done)/.exec(text), n = +(m?.[1] ?? m?.[2]); if (m) ends[n] = (ends[n] || 0) + 1; });
export const unnamed = (n) => {
  seeNames(); const at = given[n] || 0, end = ends[n] || 0, { era } = s;
  const still = () => { seeNames(); return (given[n] || 0) === at; };
  return Object.assign(still, { keys: [...know(n).keys], early: () => (ends[n] || 0) === end && (nameThere(n) !== null || s.era === era) && still() });
};
export const unsavedSpool = (n) => unkept.has(n);
export function setSpool(tool, spool, still) {
  const x = choice(tool, spool, still); goneHere[tool] = spool || still?.there ? null : x.there;
  unkept.set(tool, x); s.spools = spoolList(s.spools); changed('spools');
  if (lookOnly()) { drop(tool, x); return Promise.resolve(); }   // (on this screen only: it sends nothing)
  const t = turn;
  return (spoolLine = spoolLine.then(async () => {
    if (unkept.get(tool) !== x) return void (holds(x) || readSpools());   // (something newer was said of this tool, and has its own turn)
    // (still: what was to be written is of a moment that can be over when its turn comes.  Then it is
    // not written, and what is kept counts)
    if (!holds(x)) { drop(tool, x); return readSpools(); }
    // (a connection that went meanwhile: the choice stays, and loadSpools sends it when it is back)
    if (t !== turn) return void (x.untold = true);
    const ok = await write(tool, x);
    // (the printer after the record: another screen that sees the printer's change finds the record)
    if (t !== turn) return void (x.untold = true);
    // (the answer can come after its moment: another screen may have named what was loaded since, and
    // the printer must not forget that)
    if (unkept.get(tool) !== x) return;
    if (!holds(x) || ok === OVER) { drop(tool, x); return readSpools(); }
    if (spool || !still?.there) toPrinter(tool, spool, x);
    if (!ok) return unsaved();
    drop(tool, x); if (!unkept.size) saved();
    if (!spool && know(tool).keys.size) return readSpools();   // (named since, and not shown until now)
  }));
}
// Choices that are not saved yet: said once, kept, and tried again until
// they are (also after a lost connection: loadSpools and readSpools)
let failing = false, retry = 0;
const put = (key, value) => api.call('server.database.post_item', { namespace: 'dockside', key: `tool_spools.${key}`, value }).then(() => true, () => false).finally(() => { wrote++; });
const away = (key) => api.call('server.database.delete_item', { namespace: 'dockside', key: `tool_spools.${key}` }).then(() => true, noKey).finally(() => { wrote++; });
// Its own key first, and then away with what it comes after: whoever reads in between sees the new one.
// What it comes after is settled when it is first written.  When it is tried again, or could be written
// only a while after it was made, another screen can have named something newer: then this one is over
// (OVER), and nothing of it is written.
const OVER = 'over';
async function write(n, x) {
  const early = () => !x.early || x.early();
  if (early()) {
    const r = await storedSpools(), since = r.read && x.spool ? (r.keys[n] || []).filter((key) => key !== x.key && !x.before.has(key)) : [];
    if (since.length && (x.settled || (steady() - x.since > 2000 && r.at[n] > x.made && r.at[n] !== x.at))) return OVER;
    if (x.spool && x.settled) { if (r.read) learn(r); }
    else if (r.read && early()) { learn(r); for (const key of [...(r.keys[n] || []), ...(r.rest[n] || [])]) if (key !== x.key) x.before.add(key); x.at = Math.max(x.at, know(n).at + 1); x.settled = true; if (x.early) x.early = () => false; }   // (a forgetting knows now what is older than itself)
    else if (x.early && early()) return false;   // (what is to be forgotten is not known yet)
  }
  const k = know(n);
  if (x.key) { k.keys.add(x.key); k.at = Math.max(k.at, x.at); if (!(await put(x.key, { at: x.at, spool: x.spool, ...(x.there ? { there: x.there } : {}) }))) return false; }
  for (const key of x.before) { if (!(await (key === String(n) ? put(key, { none: true }) : away(key)))) return false; know(n).keys.delete(key); }
  hadThen[n] = x.there; return true;
}
const saved = () => { if (failing) { failing = false; s.errors = s.errors.filter((e) => e.title !== 'Filament not saved'); changed('error'); } };
function unsaved() {
  if (!failing) addError('Couldn’t save the filament choice in the printer’s database. Dockside keeps it and tries again.', 'Filament not saved');
  failing = true; clearTimeout(retry); retry = setTimeout(saveSpools, 5000);
}
function saveSpools() {
  clearTimeout(retry); const t = turn;
  return (spoolLine = spoolLine.then(async () => {
    for (const [n, x] of [...unkept]) if (!holds(x)) drop(n, x);
    if (!unkept.size) return saved();
    if (t !== turn || lookOnly()) return;   // (loadSpools tries when the connection is back)
    if (!live()) { retry = setTimeout(saveSpools, 1000); return; }   // (nothing goes out before the state is known)
    for (const [n, x] of [...unkept]) {
      if (!holds(x)) { drop(n, x); continue; }
      const ok = await write(n, x); if (t !== turn) return;
      if (unkept.get(n) !== x) continue;
      if (!holds(x) || ok === OVER) { drop(n, x); continue; }
      if (x.untold) { x.untold = false; if (x.spool || !x.still?.there) toPrinter(n, x.spool, x); }
      if (!ok) return unsaved();
      drop(n, x);
    }
    if (!unkept.size) saved();
    await readSpools();
  }));
}
// The printer itself keeps which filament a tool has (SET_FILAMENT_SPOOL of
// [filaments]), for what else reads it: a slicer.  Only one that has the
// command is told; what it refuses is noted and not shown, as the screen
// keeps the spool all the same.
// A spool that nobody knows any more is forgotten there too (the command with
// nothing but the tool), if the printer has one for a tool that has a material:
// a material that changes forgets it by itself.  (still.there: it was the printer
// that noted what is in the tool now, and what it has for it is the new one)
// x: the choice that this is of.  Its record says from then on that the printer has it as well
function toPrinter(tool, spool, x) {
  if (!s.cmds?.has('SET_FILAMENT_SPOOL')) return;
  if (!spool) {
    const has = s.p.filaments?.loaded?.[tool];
    if (!has || has === '---' || !nameThere(tool)) return;
    return tell(tool, `SET_FILAMENT_SPOOL TOOL=${tool}`, 'forget');
  }
  const { filament_id: filament, spool_id: roll } = asKept(spool), c = hex6(spool.color);
  const script = `SET_FILAMENT_SPOOL TOOL=${tool}${spool.vendor ? ` VENDOR=${quote(spool.vendor)}` : ''}${spool.name ? ` NAME=${quote(spool.name)}` : ''}${c ? ` COLOR=${c}` : ''}`
    + `${filament ? ` FILAMENT_ID=${filament}` : ''}${roll ? ` SPOOL_ID=${roll}` : ''}`;
  tell(tool, script, 'take', spoolKey(asKept(spool)), () => noteTook(tool, spoolKey(asKept(spool)), x));
}
// It has taken the spool: is it in what it has saved, too?  (it says so as well of one that it has already and could not save
// before: that one is gone when Klipper starts again, and nobody has said so)
async function noteTook(tool, is, x) {
  const saved = await statusNow({ save_variables: ['variables'] }).then((p) => p.save_variables?.variables?.[`fil_spool${tool}`], () => null); if (spoolKey(saved) !== is) return;
  x.there = { ...x.there, took: true }; if (!know(tool).keys.has(x.key)) return;
  hadThen[tool] = x.there; if (!(await put(`${x.key}.took`, true))) return;
  // (another screen can have deleted that record in the meantime, and this would leave a part of it: away with it again.  No
  // key is used twice)
  const r = await storedSpools(); if (r.read && r.rest[tool]?.includes(x.key)) await away(x.key);
}
// (until its status says something else than before, or than what it was told before, what it has is nothing new: was)
const telling = new Map(), isTold = (n) => telling.has(n) && (!nameThere(n) || telling.get(n).was.includes(nameThere(n)));
//   (it is meant for what the tool has now: a load of somebody else can be before this in the printer's queue.  Not while the tool is
// being loaded or changed: the printer's check refuses all of that, and there the spool goes with what is fed)
export const recordOf = (tool) => { const { tool: t, waiting, check } = s.p['gcode_macro LOAD_FILAMENT'] || {}; return (t === tool && (waiting || check)) || s.p.filaments?.out?.[tool] || !looksFor('print_check') ? '' : sameTool(tool, false); };
const nowIn = (tool) => { const more = recordOf(tool); return more && `_PRINT_CHECK${more}\n`; };
// (one after the other: each of them counts as a change of the tool, and the status with that comes later than the answer)
const tells = [];
function tell(tool, script, what, is = '', took = null) {
  const last = telling.get(tool), x = { is, was: [nameThere(tool), ...(last ? [...last.was, last.is] : [])] }; telling.set(tool, x);
  tells[tool] = Promise.resolve(tells[tool]).then(() => refusal(nowIn(tool) + script)).then(async (no) => {
    if (no) console.warn(`the printer did not ${what} the spool of tool ${tool}:`, no); else { took?.(); await renew(['filaments'], true); }
    setTimeout(() => { if (telling.get(tool) === x) { telling.delete(tool); changed('spools'); } }, no ? 0 : 1500);
  });
}
// A spool as the printer writes it down: names without what G-code can not carry, and no longer than it keeps
const hex6 = (c) => /^#?([0-9a-f]{6})$/i.exec(c || '')?.[1] || '';
export const idOf = (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(v || '') ? v : '');
const wordsOf = (v) => [...String(v ?? '').replace(/[\x00-\x1f\x7f"'\\;%]/g, '').trim().split(/\s+/).join(' ')].slice(0, 80).join('');
const asKept = (x) => ({ vendor: wordsOf(x.vendor), name: wordsOf(x.name), color: hex6(x.color) && `#${hex6(x.color).toLowerCase()}`, filament_id: idOf(x.db?.filament), spool_id: idOf(x.db?.spool) });
// The spool that a tool has, for everything that shows or counts it (null: nobody has said).  s.spools is the
// record of the screens alone.  The printer has another one if a load was led from its own screen, or somebody
// named it there: see spoolBy in rules.js
let hadThen = [];
export const keyOf = (spool) => spoolKey(asKept(spool));
// Is it the printer's, and not in the record?
export const ofPrinter = (n) => !!nameThere(n) && spoolNow(n) !== (s.spools[n] || null);
const counts = (n, record, before, ours) => spoolBy({ record: record && asKept(record), there: s.p.filaments?.slots?.[n], before, ours }) === 'record';
export function spoolNow(n) {
  const record = s.spools[n] || null, x = unkept.get(n);
  // (what is forgotten because the printer noted a new one: that is the new one)
  if (counts(n, record, x ? x.there : record ? hadThen[n] : goneHere[n], isTold(n) || (!!x && !!(x.spool || !x.still?.there)))) return record;
  if (!nameThere(n)) return null;
  const { material: type, vendor, name, color, filament_id, spool_id } = s.p.filaments.slots[n];
  return { type, vendor: vendor || '', name: name || [vendor, type].filter(Boolean).join(' '), color: color || '#8fa6ad', left: null,
    ...(filament_id || spool_id ? { db: { ...(filament_id ? { filament: filament_id } : {}), ...(spool_id ? { spool: spool_id } : {}) } } : {}) };
}
// One of your own filaments was changed: the tools that have it show what it
// is now.  Which tools those are is asked of the database at that moment and
// not of what this screen read last: another screen can have put another
// spool into one of them since.  A list that can not be read is left alone.
export function renameSpools(one) {
  if (lookOnly()) return Promise.resolve();
  const t = turn, edit = (sp) => sp?.id === one.id && (sp.name !== one.name || sp.vendor !== one.vendor || sp.color !== one.color), as = (sp) => ({ ...sp, name: one.name, vendor: one.vendor, color: one.color });
  // A choice that is not saved yet takes the edit too: it is what goes on top of every list, and what a retry writes
  // (and the printer has to hear of it: untold, until it is said here or by the save)
  const pending = []; for (const [n, x] of [...unkept]) if (edit(x.spool)) { unkept.set(n, { ...x, spool: as(x.spool), untold: true }); pending.push(n); }
  // (a save of its own: the one that is under way, if any, was of the choice before the edit)
  if (pending.length) { s.spools = spoolList(s.spools); changed('spools'); clearTimeout(retry); retry = setTimeout(saveSpools, 1000); }
  // (due: what had another name when this began.  A name that came since is newer than this one)
  let old = null; const names = (sp) => JSON.stringify([sp.name, sp.vendor, sp.color]), due = (sp) => edit(sp) && old.has(names(sp));
  const round = async (more) => {
    const r = await storedSpools(); if (t !== turn || !r.read) return; learn(r); old ||= new Set(r.value.filter(edit).map(names)); let over = false;
    // (the printer keeps the name and the colour of what a tool has as well: those tools, and no others)
    // (nor one that has another spool by now, as the printer says.  That is asked anew: the record can say that the printer has
    // taken its spool before the status here does)
    if (s.p.filaments && r.value.some((sp, n) => due(sp) && !unkept.has(n))) { await renew(['filaments'], true); if (t !== turn) return; }
    // (settled, and by the keys of that list: what another screen has named since is newer, and this one is over then.  It can
    // be the same filament with its old name: so once more, by a new list)
    for (const [n, sp] of r.value.entries()) if (due(sp) && !unkept.has(n) && counts(n, sp, r.before[n], isTold(n))) { const x = Object.assign(choice(n, as(sp)), { before: new Set(r.keys[n]), settled: true }); const ok = await write(n, x); if (ok === OVER) over = true; else r.value[n] = x.spool; if (ok === true) toPrinter(n, x.spool, x); if (t !== turn) return; }
    if (over && more) { s.spools = spoolList(r.value); changed('spools'); return round(more - 1); }
    // (another screen can have said something else since that list was read)
    if (!(await readSpools()) && t === turn) { s.spools = spoolList(r.value); changed('spools'); }
  };
  return (spoolLine = spoolLine.then(() => round(2)));
}
// What another screen has said in the meantime.  An answer that did not come
// changes nothing here.
export async function readSpools() {
  const ok = await takeSpools(); if (ok) changed('spools'); return ok;
}
// Filament DB: the owner's filaments and spools, kept with its own app on a
// computer.  The printer's bridge to it (coreone/host/filament_db_bridge.py,
// a Moonraker agent) gives out what it read last: the filaments that have a
// spool in use, each with its spools ({ id, label, weight_g, left_g,
// location }), and its state ("enabled", "state": off, connecting,
// answering or unreachable, "stale", "error", "connection", "installed").
// This screen only reads it; nothing is added to it here.
const FDB = 'filament_db';
// An answer about the inventory that was asked for before the bridge was
// switched, or said another state, is older than what the screen knows: it
// is not taken, and asked for again.  Of two reads the later one counts.
let fdbAt = 0, fdbAsk = 0, fdbDone = 0, fdbSlow = 0;   // (fdbAsk: the read that was asked for last, fdbDone: the last one that is over, fdbSlow: the last one for which the bridge asks the computer first)
// (the spools as they were read last: a bridge that is away does not make them weigh more.  None at all
// is an inventory too, when Filament DB answers: off or not there yet, the empty list says nothing)
const known = (f) => { if (f?.enabled && Array.isArray(f.items) && (f.items.length || f.state === 'answering')) s.fdbLast = f.items; return f; };
export async function readFdb(refresh = false) {
  const t = turn, was = fdbAt, mine = ++fdbAsk; if (refresh) fdbSlow = mine;
  const r = await soon(api.call('server.extensions.request', { agent: FDB, method: 'inventory', arguments: { refresh } }), refresh ? 60000 : 15000).then((v) => v, (e) => ({ failed: e.message }));
  if (t !== turn || mine !== fdbAsk) return;
  if (was !== fdbAt) return readFdb();
  fdbDone = mine;
  // (no such agent: a printer without the bridge, or a Moonraker without agents)
  if (r.failed) {
    s.fdb = /not connected|not found|method/i.test(r.failed) ? { none: true } : { ...(s.fdb?.none ? {} : s.fdb), failed: r.failed };
    if (s.fdb.failed) setTimeout(() => t === turn && mine === fdbAsk && readFdb(), 10000);
  }
  else s.fdb = known(r);
  changed('fdb');
}
// Is what this screen has of its spools older than something that it was told of?  (the answer is on its way)
const fdbReads = () => !!s.fdb && !s.fdb.none && fdbDone !== fdbAsk;
// ... and nobody has given up on that answer yet: until then what is shown is no "when last read" either
export const fdbDue = () => fdbReads() && !s.fdb.unread;
// For a start: what is on the spools now.  Not for long (till), and an answer that does not come leaves what
// was known before as what it is: read before, and not now (see fdbNow in ui.js).  It is work, as every other
// question before a start: the buttons wait for it.  A read that asks the computer first takes longer than
// what the bridge has: that is asked for beside it
export async function renewFdb(till) {
  if (!s.fdb || s.fdb.none || s.fdb.enabled === false) return;
  const t = turn, end = Math.min(till, steady() + (s.fdb.unread ? 1500 : 5000)); if (!fdbReads() || fdbAsk === fdbSlow) readFdb();
  s.running++; changed('run');
  try { while (fdbReads() && t === turn && steady() < end) await new Promise((r) => setTimeout(r, 40)); } finally { s.running--; changed('run'); }
  if (fdbReads() && t === turn && !s.fdb.none) { s.fdb = { ...s.fdb, unread: true }; changed('fdb'); }
}
// What the bridge tells: its state comes with it, the inventory is read
function agentEvent(e) {
  if (e?.agent !== FDB) return;
  if (e.event === 'state') fdbAt++;
  const there = !!s.fdb && !s.fdb.none;
  if (e.event === 'state' && e.data && there) { s.fdb = { ...s.fdb, ...e.data, ...(e.data.enabled ? {} : { items: [] }) }; changed('fdb'); }
  // (a bridge that was not there when this screen asked, and says something now, is there: it is
  // read, also when it is switched off, or its page could not be reached to switch it on)
  if (e.event !== 'state' || e.data?.enabled || !there) readFdb();
}
// Its switch and its connection (screens/fdb.js): the answer, or null when
// it was refused (and that is shown)
export async function askFdb(method, args) {
  const r = await rpc('server.extensions.request', { agent: FDB, method, arguments: args });
  if (r && typeof r === 'object') { fdbAt++; s.fdb = { ...s.fdb, ...r }; changed('fdb'); }
  return r;
}

// Your own filaments, in the same place: each one is an entry of its own
// ("filaments.<id>": Moonraker sets and deletes one field of a record in one
// step), and whether the examples are put away is another.  So a screen
// can not write over another one that somebody added or changed at the same
// moment, and a new one needs no reading before, which could fail.  The same
// one can be changed or deleted at another screen, though: an edit reads it
// first (ownNow; what is done with that: screens/fils.js).
// "at" is when one was made: the newest is first.
const ownOf = (v) => Object.entries(plain(v) || {}).map(([id, x]) => plain(x) && { ...ownIn(x), color: tint(x.color) || '#8d9399', id }).filter(Boolean).sort((p, q) => (q.at || 0) - (p.at || 0));
export const notKept = (e) => addError(`Couldn’t save your filaments on the printer. ${e.message}`, 'Changes not saved');
// What the printer has, also what another screen has added since.  A list
// that could not be read is not an empty one: it stays as it is here, the
// page says so, and it is read again.
// An answer that was asked for before something was changed here is older
// than what the screen shows: it is not taken, and asked for again.  That
// answer has the change, because the printer takes one thing after the other.
let ownEdits = 0;
export async function readOwn() {
  const t = turn, was = ownEdits, [list, hide] = await Promise.all([stored('filaments'), stored('examples_hidden')]);
  if (t !== turn) return;
  if (was !== ownEdits) return readOwn();
  s.own = { list: list.read ? ownOf(list.value) : s.own.list, hide: hide.read ? !!hide.value : s.own.hide, unread: !list.read };
  changed('own');
  if (!list.read) setTimeout(() => t === turn && s.own.unread && readOwn(), 3000);
}
// Written first and shown when the printer has it: true, or false when it refused (and that is said).
// Nothing changes here then, and whoever asked keeps what was typed.
const own = async (write, list) => {
  if (!lookOnly() && !(await write().then(() => true, (e) => { notKept(e); return false; }))) return false;
  ownEdits++; s.own = { ...s.own, ...list() }; changed('own'); return true;
};
export function keepOwn(one) {
  const x = { ...one, at: one.at || Date.now() }, { id, ...value } = x;
  return own(() => api.call('server.database.post_item', { namespace: 'dockside', key: `filaments.${id}`, value }), () => ({ list: [x, ...s.own.list.filter((y) => y.id !== id)].sort((p, q) => (q.at || 0) - (p.at || 0)) }));
}
// (one that is gone already, deleted at another screen, is what was wanted)
export const dropOwn = (id) => own(() => api.call('server.database.delete_item', { namespace: 'dockside', key: `filaments.${id}` }).catch((e) => { if (!noKey(e)) throw e; }), () => ({ list: s.own.list.filter((y) => y.id !== id) }));
export const hideExamples = (hide) => own(() => api.call('server.database.post_item', { namespace: 'dockside', key: 'examples_hidden', value: hide }), () => ({ hide }));
// One of them as the printer has it at this moment.  value null: it is gone.  read false: nobody knows
export const ownNow = async (id) => { const { read, value } = await stored(`filaments.${id}`), x = ownIn(value); return { read, value: x && { ...x, id } }; };
// What this screen keeps in Moonraker's database.  A key that is not there
// (Moonraker says so with an error, 404) is not the same as an answer that
// did not come: only the first says that nothing was ever kept.
// (over its websocket Moonraker gives a missing key the number of a missing method: the words tell)
const noKey = (e) => /^(Key|Namespace) '.*not found/.test(e.message) || (e.code === 404 && !/method/i.test(e.message));
async function stored(key) {
  try { const r = await soon(api.call('server.database.get_item', { namespace: 'dockside', key }), 10000); return { read: true, value: r?.value ?? null }; }
  catch (e) { return { read: noKey(e), value: null }; }
}

// What the OpenPrintTag catalogue keeps here (catalogue.js): read as above,
// and kept when this screen may change something.  A copy that could not be
// kept is fetched again next time: nothing is lost by it.
export const readKept = (key) => (s.link === 'up' ? stored(key) : Promise.resolve({ read: false, value: null }));
export const keepKept = (key, value) => (s.link !== 'up' || lookOnly() ? Promise.resolve() : api.call('server.database.post_item', { namespace: 'dockside', key, value }).catch(() => {}));

// Whether the plate was said to be clear, and which print waits for that.
// If the printer does not say what it has kept, nothing is known, and not
// known is not clear ("unread"): somebody says so here, or the next try
// reads it.  What can not be kept is tried again; and that the plate is
// full is noted in this browser too, for a page that is loaded anew before
// the printer has taken it.  (Not for the simulated printer: what that one
// keeps is gone with the page.)
const full = () => `dockside.plate.full ${api.host}`;
const mark = (on) => { try { if (api.host) on ? localStorage.setItem(full(), '1') : localStorage.removeItem(full()); } catch { /* no place for it */ } };
const marked = () => { try { return !!api.host && !!localStorage.getItem(full()); } catch { return false; } };
// The scheduled print that this screen has shown, for a page that is loaded anew: only who has seen it wants to hear what
// became of it.  (Also on a screen that only looks: it says nothing of the plate)
const seenHere = () => `dockside.plate.shown ${api.host}`;
export const keepShown = (text) => { try { if (api.host) text ? localStorage.setItem(seenHere(), text) : localStorage.removeItem(seenHere()); } catch { /* no place for it */ } };
export const keptShown = () => { try { return api.host ? JSON.parse(localStorage.getItem(seenHere())) : null; } catch { return null; } };
// Every field of it is written by itself ("plate.wait"): Moonraker sets one field of a record in one
// step, so what this screen says of the plate can not put back a delayed print that another screen has
// canceled since, and the other way round.  Nothing tells a screen that the record has changed: who is
// about to act on it reads it anew first (syncPlate).
const toKeep = new Map();   // what was set here and the printer has not kept yet, by field
// Some of it is said of one thing that the record holds ("that delayed print is gone").  When another
// screen has put another one there since, it is not written: so the field is read before every try, as
// the answer of the printer, or the writing, can have taken long.  By field: whether it is that one
const onlyFor = new Map();
const letGo = (k) => { toKeep.delete(k); onlyFor.delete(k); };
let clearSaid = null, looseSaid = null;   // the connection in which somebody said at this screen that the plate is clear, and that the dock screws are loose
let plateEdits = 0, plateKept = 0, keeping = null;   // keeping: { t, done }, the writing that is under way.  plateKept: how much was written
async function loadPlate(old, first = true) {
  const was = plateKept, got = await stored('plate'); if (old()) return;
  if (got.read && was !== plateKept) return loadPlate(old, first);
  if (got.read) return takePlate(got.value, first);
  s.plate = { ...(s.plate || { clear: false, job: null }), unread: true };
  const again = () => setTimeout(async () => {
    if (old()) return; const kept = plateKept, g = await stored('plate'); if (old()) return;
    if (g.read && kept === plateKept) { takePlate(g.value, first); changed('ui'); } else again();
  }, 3000);
  again();
}
// It was asked for now, right before a start, and there was no answer: what is known of it does not hold
// until there is one, or until somebody says that the plate is clear
export function doubtPlate() { if (s.plate?.unread) return; const t = turn; s.plate = { ...s.plate, unread: true }; changed('ui'); loadPlate(() => t !== turn, false).then(() => changed('ui')); }
// Was it said to be clear after the last print that there was?  The record has what the printer had counted then.  (A printer
// that doesn't count, or a record from before there was a mark: that isn't known)
const saidNow = ({ clear, mark: m }) => { const tc = s.p.indx_toolchanger, n = s.p.print_stats?.job_count; return clear === true && !!m?.id && m.id === tc?.extruded_id && Number.isInteger(n) && m.jobs === n && Number.isInteger(tc.host_prints) && m.hosts === tc.host_prints; };
// (first: on a new connection.  What was said here before it and is not kept yet stays, but a full
// plate wins: another screen may know more.  What was said since, while nobody could read it, is the later word)
let dockOf = 0;   // the connection in which the record was read last
function takePlate(value, first = false) {
  dockOf = turn;
  // (nothing was ever kept, or not of the plate: nobody has said that it is clear, and a print of before can be on it)
  const kept = plateIn(value), due = plain(value) ? value.due : value; noteOdd = !unset(due) && !kept.due;
  if (first && kept.clear === false && toKeep.get('clear') === true && clearSaid !== turn) for (const k of ['clear', 'job', 'mark']) letGo(k);
  // (tight dock screws win, too: another dock can have been measured since)
  if (first && kept.screws && toKeep.get('screws') === null && looseSaid !== turn) letGo('screws');
  for (const [k, only] of [...onlyFor]) if (!only(kept[k] ?? null)) letGo(k);
  s.plate = { ...kept, ...Object.fromEntries(toKeep) };
  // (noted here as full and not kept yet: unless somebody has said since that it is clear, here or at another screen)
  if (marked() && saidNow(kept)) mark(false);
  if (marked() && s.plate.clear !== false && toKeep.get('clear') !== true) return void setPlate({ clear: false, job: null });
  if (toKeep.size) savePlate();
}
// The record as it is now, also with what another screen has said since.  False: it can not be read
export async function syncPlate() {
  const t = turn, was = plateEdits, kept = plateKept, got = await stored('plate');
  if (t !== turn || !got.read) return false;
  if (was !== plateEdits || kept !== plateKept) return syncPlate();   // (something was said here meanwhile, or the printer has just kept it: the answer can be older)
  takePlate(got.value); changed('ui'); return true;
}
// In the order in which half of it says less and not more: a full plate first, then why a delayed print was
// canceled, before that one is gone from here; a clear plate last, after the print that it was said for.  True
// when all of it is kept
const turnOf = ([k, v]) => (k === 'dropped' ? 1 : k !== 'clear' ? 2 : v === false ? 0 : 3);
export function savePlate() {
  if (keeping?.t === turn) return keeping.done;
  const mine = keeping = { t: turn }, end = (ok) => { if (keeping === mine) keeping = null; return ok; };
  return mine.done = (async () => {
    while (toKeep.size) {
      const [k, v] = [...toKeep].sort((a, b) => turnOf(a) - turnOf(b))[0];
      // (read as above, or what is held against it would never be the same, and the damaged one would be back on the page.
      // none: there is nothing, also nothing that can't be read)
      const only = onlyFor.get(k), got = only ? await stored(`plate.${k}`) : null, none = unset(got?.value), now = got && { read: got.read, value: none ? null : plateIn({ [k]: got.value })[k] };
      if (mine.t !== turn) return end(false);
      if (now && (onlyFor.get(k) !== only || !toKeep.has(k))) continue;   // (something else was said here meanwhile)
      if (now?.read && v === null && none) { letGo(k); continue; }
      if (now?.read && !only(now.value)) { letGo(k); s.plate = { ...s.plate, [k]: now.value }; plateEdits++; changed('ui'); continue; }
      const ok = (!now || now.read) && await soon(api.call('server.database.post_item', { namespace: 'dockside', key: `plate.${k}`, value: v }), 10000).then(() => true, () => false);
      if (mine.t !== turn) return end(false);   // (a new connection reads first, and then keeps what is here)
      if (!ok) {
        if (toKeep.get('clear') === false) mark(true);
        setTimeout(() => mine.t === turn && savePlate(), 3000);
        return end(false);
      }
      plateKept++; if (k === 'due') noteOdd = false; if (toKeep.get(k) === v && onlyFor.get(k) === only) { letGo(k); if (k === 'clear') mark(false); }
    }
    return end(true);
  })();
}
// (only: see onlyFor)
export function setPlate(o, only = null) {
  const { unread, ...was } = s.plate || { unread: true };
  if ('clear' in o) clearSaid = o.clear ? turn : null;
  if ('screws' in o) looseSaid = o.screws ? null : turn;
  // (not read yet, and nothing said about the plate itself: what the printer has kept of that is still to come)
  s.plate = { ...was, ...o, ...(unread && !o.clear ? { unread } : {}) };
  plateEdits++; changed('ui');
  // (a screen that only looks keeps nothing, and notes nothing in the browser either: the page with control has the same
  // address, and would take that note for its own.  What the others say counts when it is read again)
  if (lookOnly()) return Promise.resolve(false);
  for (const [k, v] of Object.entries(o)) { toKeep.set(k, v ?? null); if (only) onlyFor.set(k, only); else onlyFor.delete(k); }
  return savePlate();
}
// The dock that the head was put into by hand, until a home or somebody has brought it out.  The printer
// forgets it when it restarts, and a page when it is loaded anew: so it is in this record too, for every
// screen of the printer, and gone for all of them once one has seen the home or the hand
//   A printer that keeps it itself (head_in_dock) refuses to move until that dock is measured or somebody has
// told it that the head is out.  Then its word counts, and nothing new is noted here.  What was noted before the
// printer could do that is asked for as ever
export const keepsDock = () => s.p.indx_toolchanger?.head_in_dock !== undefined;
export const toldIn = () => s.p.indx_toolchanger?.head_in_dock ?? null;
// (pages write it as it is, and that record can be from anybody who reaches the printer.  Text in it is still a head in a dock)
export const putIn = () => toldIn() ?? harmless(s.plate?.dock) ?? null;
// The screws of the docks were tightened for a calibration from Care, or from a console.  The printer notes that only for
// its own setup, so it is in this record: from before the first dock is measured until somebody says that they are loose
// (kept: true when the record has it.  Nothing is begun before)
//   The docks that are picked and not measured yet go with it, instead of true: [1, 4].  Any other screen would take the
// note away between two of them, as it knows only which docks were never measured
const dueOf = (screws) => (Array.isArray(screws) ? screws : []);
export const tightNoted = () => !!s.plate?.screws;
export const docksDue = () => dueOf(s.plate?.screws);
// (from: only where the record has it with those docks still, null: only where it has none)
export const noteTight = (due = [], from) => setPlate({ screws: due.length ? due : true }, from === undefined ? null : (v) => (from ? !!v && String(dueOf(v)) === String(from) : !v));
// (not over a dock that was picked since, which nobody here has read when it was said)
export const noteLoose = () => { const due = docksDue(); return setPlate({ screws: null }, (v) => dueOf(v).every((n) => due.includes(n))); };
// Which screen has its hand at a dock (whoseHand in rules.js).  It is written once and not tried again: late, it would take
// that dock from a screen that has got it since.  True: the printer has it
export const readHand = () => readKept('hand');
export const keepHand = (value) => (s.link !== 'up' || lookOnly() ? Promise.resolve(false) : soon(api.call('server.database.post_item', { namespace: 'dockside', key: 'hand', value }), 3000).then(() => true, () => false));
// ... and is that known?  (what is said of the plate here does not say it: the record has to have been read
// since this connection.  From then on this screen sees for itself which dock the printer waits for)
export const noteRead = () => dockOf === turn;
export const dockRead = () => keepsDock() || noteRead();
// (kept late, or after a lost connection, it is about the dock that was known here then, and not about another
// one that somebody has noted since)
// (sure: also for a printer that keeps it itself, where that one has let go of it and nobody has said that the head is out)
export const notePut = (n, sure = false) => { const was = s.plate?.dock ?? null; if (was !== n && (n === null || sure || !keepsDock())) setPlate({ dock: n }, (v) => v === null || v === was || v === n); };
// What is set on the Settings page, in the same place.  Each setting is written by itself ("prefs.sleep"),
// so what this screen has not read yet is not written over.  What was chosen here counts more than an
// answer that can be older: until the printer has kept it, and no question from before is on its way.
const chosen = new Map();   // name: { v, kept }
let prefAsks = 0;
// One that the printer did not take is tried again, less and less often, for as long as it is not kept, and
// the Settings page says so meanwhile.  One try at a time for each name, and always with the last
// choice: two that are on their way together could arrive the other way round
const unkeptPrefs = new Set(), saving = new Map(), nudge = new Map();   // saving: by name, the connection in which it is written
export const prefsUnsaved = () => unkeptPrefs.size > 0;
export const retryPrefs = () => { for (const go of nudge.values()) go(); };
async function keepPref(k) {
  const t = turn; if (saving.get(k) === t) return; saving.set(k, t);
  for (let x, wait = 2000; (x = chosen.get(k)) && !x.kept;) {
    const ok = await soon(api.call('server.database.post_item', { namespace: 'dockside', key: `prefs.${k}`, value: x.v }), 10000).then(() => true, () => false);
    if (ok) x.kept = true;
    if (t !== turn) return;   // (the next connection reads first, and then keeps what is not kept)
    if (ok) { if (chosen.get(k) !== x) { wait = 2000; continue; } if (unkeptPrefs.delete(k)) changed('ui'); if (!prefAsks) chosen.delete(k); break; }
    unkeptPrefs.add(k); changed('ui');
    await new Promise((go) => { nudge.set(k, go); setTimeout(go, wait); }); nudge.delete(k); wait = Math.min(2 * wait, 60000);
    if (t !== turn) return;
  }
  saving.delete(k);
}
async function loadPrefs() {
  const t = turn; prefAsks++; const r = await stored('prefs').finally(() => { prefAsks--; }); if (t !== turn) return;
  if (!r.read) setTimeout(() => t === turn && loadPrefs(), 3000);
  Object.assign(s.prefs, prefsIn(harmless(r.value))); for (const [k, x] of chosen) s.prefs[k] = x.v;
  if (r.read) for (const [k, x] of [...chosen]) { if (!x.kept) keepPref(k); else { if (unkeptPrefs.delete(k)) changed('ui'); if (!prefAsks) chosen.delete(k); } }
  // (a screen that only looks can not keep them at the printer: its own
  // ones, light and sleep and clock, are kept in this browser)
  if (lookOnly()) try { const { autoload, ...own } = prefsIn(JSON.parse(localStorage.getItem(ownPrefs()) || '{}')); Object.assign(s.prefs, own); } catch { /* none kept */ }
  // (what was chosen before, maybe, is no reason to change it: another screen can have said something else since)
  if (r.read || chosen.has('autoload')) { prefsOf = t; if (r.read && unsure?.on !== s.prefs.autoload) unsure = null; autoBack(); }
  changed('ui');
}
// The printer forgets one of them, AUTOLOAD, at every start of Klipper.  So it is said again after a start, and only then: who has
// switched it at the printer since, in Mainsail or at the console, means that.  The start in which it was settled last is noted beside the
// settings, for every screen, and for a start that none of them has seen
let prefsOf = 0, autoFirst = null, settled = null, unsure = null;   // prefsOf: the turn in which they were read.  autoFirst: what a start begins with, null: not known.  settled: that start, as this page knows it.  unsure: what was chosen here, until the printer has confirmed it
const startId = () => s.p.indx_toolchanger?.extruded_id ?? null;
function settle(id) { settled = id; if (id !== null) soon(api.call('server.database.post_item', { namespace: 'dockside', key: 'autoload_start', value: id }), 10000).catch(() => {}); }
async function tellAuto(on) { const id = startId(), mine = unsure; if (await gcode(`AUTOLOAD ENABLE=${on ? 1 : 0}`) === true && unsure === mine) { unsure = null; settle(id); } }
export function chooseAuto(on) { setPref({ autoload: on }); unsure = { on }; tellAuto(on); }
// (when both are there, the settings and the configuration)
async function autoBack() {
  const t = turn, id = startId(); if (prefsOf !== t || !s.limits || lookOnly() || !s.p['gcode_macro AUTOLOAD'] || s.prefs.autoload == null) return;
  const r = await stored('autoload_start'); if (t !== turn) return;
  if (!r.read && !chosen.has('autoload')) return void setTimeout(() => t === turn && autoBack(), 3000);
  // (another value than the one it starts with: somebody has said it since, whether that is noted or not)
  const want = s.prefs.autoload, now = !!s.p['gcode_macro AUTOLOAD'].enabled, said = (id !== null && [settled, r.value].includes(id)) || (autoFirst !== null && now !== autoFirst);
  if (now !== want && (unsure || !said)) return tellAuto(want);
  unsure = null; if (r.read && r.value !== id) settle(id);
}
// Who the printer is, and where.  What it did not say is asked again: an address that was not read is not "none"
async function loadSys() {
  const t = turn, [host, sys, srv] = await Promise.all(['printer.info', 'machine.system_info', 'server.info'].map((m) => soon(api.call(m), 10000).catch(() => null))); if (t !== turn) return;
  const net = sys?.system_info?.network;
  s.sys = { ...s.sys, ...(host ? { hostname: host.hostname, klipper: host.software_version } : {}), ...(srv ? { moonraker: srv.moonraker_version } : {}), ...(net ? { network: net } : {}), late: !net };
  if (s.cams) { const now = camList(); if (JSON.stringify(now) !== JSON.stringify(s.cams)) { s.cams = now; changed('cams'); } }
  if (!host || !net || !srv) setTimeout(() => t === turn && loadSys(), 5000);
  changed('ui');
}
const ownPrefs = () => `dockside.prefs ${api.host}`;
export function setPref(o) {
  Object.assign(s.prefs, o); changed('ui');
  if (lookOnly()) { try { if (api.host) localStorage.setItem(ownPrefs(), JSON.stringify({ ...JSON.parse(localStorage.getItem(ownPrefs()) || '{}'), ...o })); } catch { /* no place for it */ } return; }
  for (const [k, v] of Object.entries(o)) { const x = { v }; chosen.set(k, x); keepPref(k); }
}
export { changed };
