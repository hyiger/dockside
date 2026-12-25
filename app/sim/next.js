// The port after #251 of hyiger/dockside, for the simulated printer.  Written after hyiger/coreone-indx-klipper#414
// (the prints and their tools: ?port=414) and #415 (the docks, too: ?port=415), both merged on 2026-12-24, and
// #417 and #418 (loads, on top of both: ?port=next, the newest), merged on 2026-12-25.  Dockside goes by the fields that are there, and by no
// version, so the printer without this file is the port before all of them.
//   #417 and #418:
//   - what a tool gets is noted when its load feeds, and not when it asks for the filament.  Aborted before that,
//     the load leaves the tool as it was: its material, its spool, and that filament was taken out of it
//   - the offer to load asks for vendor and color too, if its own button was pressed (CHOOSE=1), with the spools
//     that Filament DB gave the printer.  LOAD_FILAMENT SPOOL=<id> loads one of those
//   #415:
//   - the tool changer knows in which dock the head was put by hand (head_in_dock), over a restart too, and
//     homes, fetches and prints nothing until that dock is measured or somebody says that the head is out
//     (INDX_DOCK_ASIDE).  The setup of the printer goes by that as well, and saves no note of its own
//   - INDX_DOCK_ACCEPT, _ABORT and _ASIDE take DOCK=<n>, and do nothing for another one.  A head that the motors
//     hold was not moved by a hand: they go off, and the same question waits
//   #414:
//   - which tool does the work of which is of one print (indx_tool_mapping.job), and ends with it.  A delayed
//     one takes it along: another print that starts before has none of it
//   - PRINT_AFTER AFTER=<id> replaces nothing
const say = (t) => `// ${t}`, err = (t) => `!! ${t}`;
const PRINTS = 'not while a print is running or paused';
const WAITS = (n) => `he head may still be in dock ${n}, where it was pushed by hand. Push it to the middle of the bed, then INDX_DOCK_ASIDE`;

export function next(sim, docks = true, loads = false) {
  const of = Object.getPrototypeOf(sim), was = (k, ...a) => of[k].apply(sim, a), tc = () => sim.o.indx_toolchanger, map = () => sim.o.indx_tool_mapping;
  let dock = null, prints = 0;
  const put = (n) => { dock = n; tc().head_in_dock = n; };
  const free = () => { if (dock !== null) throw new Error(`T${WAITS(dock)}`); };
  const plain = () => ({ enabled: false, gcode_to_tool: map().gcode_to_tool.map((_, i) => i), joins: [] });
  const drop = () => { sim.kept = null; Object.assign(map(), { kept: false, kept_id: null, kept_tools: null, kept_joins: null }); };
  const lf = () => sim.o['gcode_macro LOAD_FILAMENT'];
  const fields = () => { if (docks) tc().head_in_dock = dock; if (docks) lf().active = false; if (loads) Object.assign(lf(), { material: '', spool: {}, fed: false }); map().job = null; drop(); };
  // (what a print has is its own: from the file, not from a screen.  The simulated files send no commands)
  const notInPrint = (name) => { if (sim.occupied) throw new Error(`${name}: ${PRINTS}`); };
  const about = (a, n) => { if (a.DOCK !== undefined && +a.DOCK !== n) throw new Error(`Nothing was done: that is for dock ${a.DOCK}, and it is dock ${n} that waits`); };
  const held = () => { const e = sim.o.stepper_enable.steppers; if (!e.stepper_x && !e.stepper_y) return false; was('xy', false); return true; };

  sim.boot = () => { was('boot'); fields(); };
  if (docks) {
    sim.screenCheck = (lost) => { was('screenCheck', lost); free(); };
    for (const k of ['G28', 'pick', 'SDCARD_PRINT_FILE', 'SETUP_PRINTER', '_SETUP_START', 'SELFTEST_PRINTER', '_ST_RUN']) sim[k] = async (...a) => { free(); return was(k, ...a); };
    sim.INDX_DOCK_CALIBRATE = async (a) => { free(); await was('INDX_DOCK_CALIBRATE', a); put(+a.DOCK); };
    sim.INDX_DOCK_ACCEPT = async (a = {}) => {
      const n = tc().calibrating; if (n === null) throw new Error('No dock is being calibrated (INDX_DOCK_CALIBRATE)');
      about(a, n); if (held()) throw new Error(`Dock ${n} was not measured: the X and Y motors were on, and the head could not be pushed. They are off now. Push it into the dock until it stops, then INDX_DOCK_ACCEPT`);
      // (for the tests: it did not get out of the dock)
      if (sim.stuck) { sim.stuck = false; tc().calibrating = null; tc().head_open = false; throw new Error('Move out of range'); }
      // (whatever is wrong with what was measured is found after the way out)
      try { await was('INDX_DOCK_ACCEPT', a); } catch (e) { if (e.constructor.name !== 'Stopped') put(null); throw e; } put(null);
    };
    sim.INDX_DOCK_ABORT = async (a = {}) => {
      const n = tc().calibrating; if (n === null) throw new Error('No dock is being calibrated');
      about(a, n); await was('INDX_DOCK_ABORT', a); sim.respond(say('Push the head out of the docks, to the middle of the bed, then use INDX_DOCK_ASIDE. Nothing homes before that.'));
    };
    sim.INDX_DOCK_ASIDE = async (a = {}) => {
      if (tc().calibrating != null) throw new Error(`Dock ${tc().calibrating} is being calibrated by hand: INDX_DOCK_ACCEPT or INDX_DOCK_ABORT first`);
      if (dock === null) return sim.respond(say('The head is not in a dock, as far as is known'));
      about(a, dock); if (held()) throw new Error(`The X and Y motors were on, and the head could not be pushed out of dock ${dock}. They are off now. Push it to the middle of the bed, then INDX_DOCK_ASIDE`);
      put(null); sim.respond(say('The head is out of the docks. X and Y have to be homed again.'));
    };
    // The setup of the printer
    sim.asideDue = () => dock !== null;
    sim.asideNote = (on) => (on || dock === null ? undefined : sim.INDX_DOCK_ASIDE());
    sim.outAlone = () => dock === null;
    sim.asideAnswer = () => [`It is in the middle|_CAL_CLOSE DOCK=${dock}|primary`];
    sim._CAL_CLOSE = async (a = {}) => {
      if (a.DOCK !== undefined) { if (+a.DOCK !== dock) throw new Error(`Nothing was done: the head does not wait in dock ${a.DOCK}`); await sim.INDX_DOCK_ASIDE(a); }
      was('_CAL_CLOSE');
    };
  }

  // (active: from its beginning to its end, also when it stops with an error.  Older than #415, and only here)
  if (docks) {
    sim.LOAD_FILAMENT = async (a) => { sim.refusePrint('LOAD_FILAMENT'); lf().active = true; return was('LOAD_FILAMENT', a); };
    for (const k of ['_LOAD_FILAMENT_DONE', '_LOAD_FILAMENT_ABORT']) sim[k] = async (a) => { sim.ofLoad(a); lf().active = false; return was(k, a); };
  }
  if (loads) {
    const { filaments } = sim.o, tools = () => sim.o.filaments, xy = () => /x/.test(sim.o.toolhead.homed_axes) && /y/.test(sim.o.toolhead.homed_axes);
    // (a tool whose filament was taken out: the next print does not say what is in it, until somebody does)
    sim.removed ||= filaments.loaded.map(() => false);
    const label = (x) => x.name.split(' ').filter((w) => w !== x.vendor && w !== x.type).join(' ') || x.name;
    const stock = (type) => (!sim.fdb?.on ? [] : sim.fdb.items.flatMap((x) => x.spools.map((r) => ({ spool_id: r.id, filament_id: x.id, type: x.type, vendor: x.vendor, name: x.name, color: x.color, left_g: r.left_g, label: label(x) }))))
      .filter((x) => !type || (x.type === type && !tools().slots?.some((y) => y?.spool_id === x.spool_id)));
    sim.notesLoad = () => {};
    sim.LOAD_FILAMENT = async (a) => {
      const spool = a.SPOOL === undefined ? null : stock().find((x) => x.spool_id === a.SPOOL), type = (a.FILAMENT || spool?.type || 'PLA').toUpperCase();
      if (a.SPOOL !== undefined && !spool) throw new Error(`LOAD_FILAMENT SPOOL=${a.SPOOL}: no spool of the inventory. Without SPOOL the tool gets the material alone`);
      if (spool && spool.type !== type) throw new Error(`LOAD_FILAMENT SPOOL=${a.SPOOL}: that spool is ${spool.type}, not ${type}`);
      sim.refusePrint('LOAD_FILAMENT'); Object.assign(lf(), { active: true, material: type, spool: spool || {}, fed: false });
      await was('LOAD_FILAMENT', { ...a, FILAMENT: type });
    };
    // (not when the feed is going to refuse: it feeds nothing then)
    sim.feeds = (l) => {
      if (!xy()) return; const f = tools(), { vendor, name, color, filament_id, spool_id } = l.spool; l.fed = true;
      f.loaded[l.tool] = l.material; sim.removed[l.tool] = false; if (!sim.hasSlots) return;
      f.slots[l.tool] = null; sim.slots(); if (spool_id) Object.assign(f.slots[l.tool], { vendor, name, color, filament_id, spool_id });
    };
    sim.feed = async (t) => { if (!xy()) throw new Error('X and Y are not homed any more (the prompt waited too long): start LOAD_FILAMENT again'); return was('feed', t); };
    sim._LOAD_FILAMENT_ABORT = async (a) => {
      const l = lf(); sim.ofLoad(a); if (!l.active) return was('_LOAD_FILAMENT_ABORT', a);
      sim.end(); Object.assign(l, { waiting: false, check: false, active: false }); sim.o['gcode_macro _FILAMENT_QUEUE'].loads = [];
      const has = l.fed ? `[filaments] has what the load was to be: CLEAR_FILAMENT TOOL=${l.tool} if it has no filament.` : 'Nothing was fed: [filaments] has the tool as it was.';
      if (sim.occupied) return sim.respond(`echo: Load of tool ${l.tool} ended. There is a print: its heaters are left alone. ${has}`);
      sim.o.extruder.target = 0; sim.msg(); sim.respond(`echo: Load aborted. Tool ${l.tool} goes back into its dock. ${has}`); if (xy()) await sim.dock();
    };
    sim.CLEAR_FILAMENT = (a) => { was('CLEAR_FILAMENT', a); sim.removed[a.TOOL === undefined ? tc().tool : +a.TOOL] = false; };
    // The printer's own questions after its offer
    sim.choose = ' CHOOSE=1';
    const offered = (a) => {
      const t = +a.TOOL; if (!sim.offerIs(a)) throw new Error(`That offer to load tool ${t} is over: LOAD_FILAMENT TOOL=${t} loads it`);
      if (sim.occupied) throw new Error(`The load of tool ${t}: ${PRINTS}`);
      if (!sim.o.indx_filament_sensors.filament_detected[t]) throw new Error(`That offer to load tool ${t} is over: its sensor sees no filament any more. LOAD_FILAMENT TOOL=${t} loads it`);
      if (tools().loaded[t] !== '---') throw new Error(`That offer to load tool ${t} is over: the tool has ${tools().loaded[t]} by now`);
    };
    sim._AUTOLOAD_LOAD = async (a) => {
      offered(a); if (a.CHOOSE === '1' && stock(a.FILAMENT).length) return sim._AUTOLOAD_SPOOL({ TOOL: a.TOOL, FILAMENT: a.FILAMENT, OFFER: sim.offer });
      sim.end(); await sim.LOAD_FILAMENT({ TOOL: a.TOOL, FILAMENT: a.FILAMENT });
    };
    sim._AUTOLOAD_SPOOL = async (a) => {
      const t = +a.TOOL, type = a.FILAMENT, some = stock(type), key = (x) => x.vendor.toLowerCase().replace(/\W+/g, '_'), of = `_AUTOLOAD_SPOOL TOOL=${t} OFFER=${sim.offer}`; offered(a);
      if (!type) return sim.offers(t);
      if (a.SPOOL !== undefined) {
        if (a.SPOOL !== 'none' && !some.some((x) => x.spool_id === a.SPOOL)) throw new Error(`The load of tool ${t}: that spool is not in the inventory any more, or another tool has it by now. Go back and choose again`);
        sim.end(); return sim.LOAD_FILAMENT({ TOOL: a.TOOL, FILAMENT: type, ...(a.SPOOL === 'none' ? {} : { SPOOL: a.SPOOL }) });
      }
      const vendors = [...new Set(some.map(key))], one = vendors.length === 1, mine = one || a.VENDOR ? some.filter((x) => key(x) === (a.VENDOR ?? vendors[0])) : [], twice = (x) => mine.filter((y) => y.label === x.label).length > 1;
      const list = mine.length ? mine.map((x) => `${x.label}${twice(x) && x.left_g !== null ? ` ${x.left_g} g` : ''}|${of} FILAMENT=${type} SPOOL=${x.spool_id}|primary`) : vendors.map((v) => `${some.find((x) => key(x) === v).vendor}|${of} FILAMENT=${type} VENDOR=${v}|primary`);
      sim.prompt(`${type} in tool ${t}`, [mine.length ? `Which ${type} from ${mine[0].vendor} is it?` : `Who makes the ${type}?`], [`Not listed|${of} FILAMENT=${type} SPOOL=none|secondary`, `Back|${of}${mine.length && !one ? ` FILAMENT=${type}` : ''}|secondary`, `Not now|_AUTOLOAD_DISMISS TOOL=${t} OFFER=${sim.offer}|secondary`], list);
    };
  }

  // A print takes the tools that were set for it, and they go with it: one of a file or of a computer
  const over = () => { if (map().job === null) return; const used = map().enabled || map().joins.length; Object.assign(map(), plain(), { job: null }); if (used) sim.respond(say('The print is over, and so are its tool mapping and its spool joins (M863, M864)')); };
  Object.assign(sim, { toolsTaken: () => { map().job = ++prints; }, toolsOver: over });   // (for a print that a test begins by itself)
  sim.begin = (f, at) => { was('begin', f, at); map().job = ++prints; };
  sim.finish = (state) => { was('finish', state); over(); };
  sim.hostJob = (on) => { const had = sim.host; was('hostJob', on); if (on && !had) map().job = ++prints; else if (!on && had) over(); };
  sim.map = async (a) => { notInPrint('M863'); return was('map', a); };
  sim.INDX_TOOL_MAPPING = async (a) => {
    notInPrint('INDX_TOOL_MAPPING'); if (a.DROP === '1') return drop();
    await was('INDX_TOOL_MAPPING', a); if (a.RESTORE === '1') return drop();
    const { enabled, gcode_to_tool, joins } = sim.kept;
    Object.assign(map(), plain(), { kept_id: a.ID === undefined ? null : +a.ID, kept_tools: enabled ? [...gcode_to_tool] : gcode_to_tool.map((_, i) => i), kept_joins: structuredClone(joins) });
  };
  for (const k of ['M84', 'SET_STEPPER_ENABLE', 'SDCARD_RESET_FILE']) sim[k] = async (a) => { notInPrint(k); return was(k, a); };

  sim.PRINT_AFTER = async (a) => {
    const m = sim.o['gcode_macro PRINT_AFTER'], { file } = m;
    if (a.CANCEL) { await was('PRINT_AFTER', a); return drop(); }
    sim.refusePrint('PRINT_AFTER');
    if (a.AFTER !== undefined && file) throw new Error(`PRINT_AFTER: the print of ${file} waits already, and nothing was changed. PRINT_AFTER CANCEL=1 drops it`);
    if (a.AFTER !== undefined && a.AFTER !== String(m.id)) throw new Error(`PRINT_AFTER AFTER=${a.AFTER}: another print was set to start later since then, and nothing was changed. Look again`);
    if (file) sim.respond(say(`The delayed print of ${file} is dropped: another one takes its place.`));
    await was('PRINT_AFTER', a); map().kept_id = m.id;
  };
  // (its time has come: nothing begins with the head in a dock, and it is dropped with its tools)
  sim.late = async (f) => { if (dock === null) return was('late', f); drop(); sim.respond(err(`The delayed print of ${f} was not started: t${WAITS(dock)}.`)); };
  fields();
}
