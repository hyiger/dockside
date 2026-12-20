// Sheets: what opens over a page, and closes again
import { s, gcode, jobNow, addError, can, spoken, readProfiles, readOwn, VERSION } from '../store.js';
import { ui, set, acts, icon, btn, slider, esc, deg, tools, tool, held, printing, fname, materials, profileOf, sameAs, toast, radio, radios } from '../ui.js';
import { openPicker } from './filament.js';
import { openKeys } from './keys.js';
import { choices, choice } from './fils.js';
import { fdbOn } from './fdb.js';
import { startFlow, wasIn, nameSpool } from './flow.js';
import { binFill } from './care.js';
import { mapSheet, filterSheet, check, notLater, fileOf } from './files.js';
import { pickSheet } from './problem.js';
import { joinsItself } from './plate.js';

acts.sheet = (k) => set({ sheet: k ? { k } : null, guess: null });
// Which dialog it is: see ask() in problem.js
const name = ({ k, tool: t, n, g, file, what, title, gone }) => [k, t ?? n ?? g ?? '', file ?? what ?? title ?? '', gone ? 'gone' : ''].join(' ');
const box = (title, body, foot, cls = '') => `<div class="veil" data-act="sheet"><section class="dlg ${cls}" role="dialog" aria-labelledby="dlg-title" data-dlg="${esc(name(ui.sheet))}" data-esc="sheet" data-act="none" data-drag="1"><i class="grab"></i><h2 tabindex="-1"><span id="dlg-title">${title}</span><button class="x" data-act="sheet" aria-label="Close">${icon('close', 36)}</button></h2>${body ? `<div class="body">${body}</div>` : ''}${foot ? `<div class="acts">${foot}</div>` : ''}</section></div>`;
acts.none = () => {};
// A question about the tool in the head is only good for that tool.  In a
// print another one can come while it is open: then it has to be asked anew.
const moved = (o) => { if (o.tool == null || !['m600', 'heat', 'feed'].includes(o.k)) return false; if (held() !== o.tool) o.gone = true; return !!o.gone; };
const gone = (o) => box(`T${o.tool} is not in the head any more`, '<p>The printer changed tools while this was open. Nothing was sent.</p>', btn('Close', 'sheet', { cls: 'primary' }));
// A question that was asked without a print is not answered for one that
// began since, nor the one about a print for the next print.
const job = () => (printing() ? `print ${s.p.print_stats.filename}` : '');
const changed = (o) => { if (!['confirm', 'nzone'].includes(o.k)) return false; o.job ??= job(); if (o.job !== job()) o.other = true; return !!o.other; };
const other = (o) => box(o.job ? 'That print is over' : 'A print has started', '<p>Something changed while this question was open. Nothing was done. Ask again if you still want it.</p>', btn('Close', 'sheet', { cls: 'primary' }));
const working = (o) => !o.job && (s.running > 0 || !!s.p.indx_toolchanger?.busy);

const SHEETS = {
  confirm: (o) => { const wait = working(o); return box(esc(o.title), `<p>${esc(o.text)}</p>`, btn(o.no || 'Back', 'sheet') + btn(o.yes, 'yes', { cls: o.good ? 'primary' : 'bad', off: wait, sub: wait ? 'The printer is busy' : '' })); },
  map: (o) => mapSheet(box, o),
  lfilter: () => filterSheet(box),
  // Everything about one tool
  tool: ({ tool: n }) => {
    const t = tool(n), off = printing() || s.running > 0, feed = t.active && !off, fil = (label, k, o = {}) => btn(label, 'tfil', { arg: `${k},${n}`, off, ...o });
    const move = btn(t.active ? 'Put away' : 'Pick up', t.active ? 'tpark' : 'pickup', { arg: n, hold: true, off, sub: 'Hold' });
    return box(`Tool ${n}<em>${t.active ? 'In the head' : 'In its dock'}</em>`, `<div class="tinfo"><div class="big ${t.empty ? 'none' : ''}" style="${t.empty ? '' : `background:${esc(t.color)}`}"></div>
      <div class="rows"><div class="trow"><span>Filament</span><b>${t.empty ? 'Empty' : `${esc(t.type)}, ${esc(t.name)}${t.left != null ? `, ${t.left} g left` : ''}`}</b></div>
      <button class="trow" data-act="nzone" data-arg="${n}" ${off ? 'disabled' : ''}><span>Nozzle</span><b>${esc(t.nozzle)}${t.hard ? ', hardened' : ''}</b>${icon('right', 30)}</button>
      <button class="trow" data-act="feed" data-arg="${n}" ${feed ? '' : 'disabled'}><span>Feed by hand</span><b>${t.active ? 'Push or pull a little' : 'Only in the head'}</b>${icon('right', 30)}</button>
      <button class="trow" data-act="cal" data-arg="offsets" ${off ? 'disabled' : ''}><span>Offsets</span><b class="${t.stale ? 'w' : ''}">${t.stale ? 'Not measured' : 'Measured'}</b>${icon('right', 30)}</button>${printing() ? `<div class="trow"><span>When it is empty</span><b>${((j) => (j ? `T${j[1]} goes on` : 'The print asks you'))(joinsItself() && s.p.indx_tool_mapping?.joins?.find((j) => j[0] === n))}</b></div>` : ''}</div></div>${printing() ? '<p>A print is running. Change the filament of the tool that prints on the print page.</p>' : ''}`,
      printing() ? '' : t.empty ? fil('Load', 'load', { cls: 'primary' }) + move : fil('Change', 'change', { cls: 'primary' }) + fil('Unload', 'unload') + fil('Purge', 'purge') + move);
  },
  // One heater: the tile that was tapped
  pick: () => pickSheet(box),
  // In a filament change of a print: the spool that goes in.  The material stays
  spoolin: () => {
    const f = ui.flow, t = f && tool(f.tool), old = f?.from?.find((x) => x.n === f.tool) || (f && wasIn(f.tool)) || t; if (!f || f.kind !== 'm600') return '';
    const one = (arg, color, name, sub, on) => `<button class="${on ? 'on' : ''}" ${radio(on)} data-act="spoolin" data-arg="${arg}"><i ${color ? `style="background:${esc(color)}"` : 'class="none"'}></i><span>${esc(name)}<small>${esc(sub)}</small></span></button>`;
    // With Filament DB every roll is a spool of its own.  The one that came out is left out, and
    // only that one: the other rolls of the same filament are what most often goes in.  They come
    // first, each with its roll and what is left on it.  "Another roll" is for one that the
    // database does not have yet: the filament is known then, the roll is not.
    const db = fdbOn(), roll = old.db?.spool || null, kind = old.db?.filament || null;
    const sub = (x) => (x.db ? [x.name.startsWith(x.vendor) ? '' : x.vendor, x.label, x.left != null ? `${x.left} g` : '', x.where].filter(Boolean).join(', ') : x.vendor);
    const is = (x) => !!f.to && !f.to.same && (x.db ? f.to.db?.spool === x.db.spool : f.to.name === x.name && f.to.vendor === x.vendor && f.to.color === x.color);
    const list = choices().filter((x) => sameAs(x.type, t.type) && (db ? !roll || x.db?.spool !== roll : !(old.name === x.name && old.vendor === x.vendor))).sort((a, b) => (kind ? (b.db?.filament === kind) - (a.db?.filament === kind) : 0));
    return box(`Which spool goes into tool ${f.tool}?`, `<p>The tool keeps its material, ${esc(t.type || 'the same')}. If nobody says which spool it is, the screen does not know its colour afterwards, nor what is left on it.</p>
      <div class="spin" ${radios('Spool')}>${old.name && old.name !== 'No colour set' && (!db || kind) ? one('same', old.color, db ? 'Another roll of the same' : 'Same kind, new spool', db ? `${old.name}, not one of these` : old.name, f.to?.same) : ''}${list.map((x) => one(x.key, x.color, x.name, sub(x), is(x))).join('')}${one('none', '', `Other ${t.type || 'filament'}`, 'No colour', !!f.to?.plain)}</div>`, btn('Back', 'sheet'), 'wide');
  },
  heat: ({ what, value, tool: n }) => {
    const bed = what === 'bed', now = (bed ? s.p.heater_bed : s.p.extruder)?.temperature, sets = [['Off', 0], ...['PLA', 'PETG', 'ASA', 'TPU'].filter((m) => materials().includes(m)).map((m) => [m, profileOf(m)?.[bed ? 'bed' : 'nozzle']]).filter(([, v]) => v).sort((a, b) => a[1] - b[1])];   // (the printer's own: none, if it has not said them)
    return box(`${bed ? 'Bed' : `Nozzle T${n}`}<em>now ${deg(now)}</em>`, `<div class="group" ${radios('Heat to')}>${sets.map(([l, v]) => btn(l, 'hset', { arg: v, on: v === value, sub: v ? v + '°' : '' })).join('')}</div><div class="exact"><button class="chip sq" data-act="hstep" data-arg="-1" aria-label="1 degree less" ${value > 0 ? '' : 'disabled'}>−</button><button class="chip" data-act="hkeys" aria-label="Type the temperature, now set to ${value ? value + ' degrees' : 'off'}">${icon('adjust', 30)}${value ? value + '°' : 'Off'}<small>Type it</small></button><button class="chip sq" data-act="hstep" data-arg="1" aria-label="1 degree more" ${value < most(what) ? '' : 'disabled'}>+</button></div>${slider('heat', 'Heat to', value, { max: most(what), unit: '°', zero: 'Off' })}`,
      btn('Back', 'sheet') + btn(value ? `Heat to ${value}°` : 'Turn off', 'hgo', { cls: 'primary', hold: value > 0, sub: value ? 'Hold' : '' }));
  },
  // Both heaters for a material.  "on" is the tool, -1 for the bed alone.
  // The temperatures are the printer's, of the entry that the title names;
  // without them nothing is heated from here, and nothing else is taken
  preheat: ({ type, on }) => {
    const t = on >= 0 ? tool(on) : null, off = printing() || s.running > 0, min = s.idle ? Math.round(s.idle / 60) : null, p = profileOf(type), why = s.profilesNote;
    const mats = materials([type, ...tools().map((x) => x.type)]), rows = Math.ceil(mats.length / 10);
    const note = `${t && !sameAs(t.type, type) && t.type !== type ? `<p class="w">T${on} has ${esc(t.type || 'no filament')}${t.empty ? '' : ' in it'}, not ${esc(type)}.</p>` : ''}<p>${t && held() !== on ? `T${on} is picked up first. ` : ''}${min && rows < 2 ? `After ${min} minutes without use the printer turns the heat off by itself.` : ''}</p>`;
    const source = p ? (p.from === type ? `${esc(type)}, as the printer has it` : `${esc(type)}: the printer's ${esc(p.from)}`) + (p.custom ? ', set in its configuration' : '') : '';
    const goal = p ? `<div class="goal"><div><span>${icon('bed', 30)}Bed</span><b>${p.bed}°</b></div><div class="${t ? '' : 'same'}"><span>${icon('nozzle', 30)}${t ? `Nozzle T${on}` : 'Nozzle'}</span><b>${t ? p.nozzle + '°' : 'stays as it is'}</b></div></div>`
      : `<div class="goal none"><p class="${why === 'reading' || (!why && !s.profiles) ? '' : 'w'}">${why === 'reading' || (!why && !s.profiles) ? 'Asking the printer for its temperatures' : why ? `The printer's temperatures could not be read: ${esc(why)}.` : `The printer has no temperatures for ${esc(type)}. Set the bed and the nozzle by hand.`}</p></div>`;
    const go = p ? btn(t ? `Heat bed and T${on}` : 'Heat the bed', 'phgo', { cls: 'primary', hold: true, off, sub: 'Hold to start' })
      : why && why !== 'reading' ? btn('Ask again', 'phread', { cls: 'primary', off: s.running > 0 }) : s.profiles ? btn('Bed by hand', 'heat', { arg: 'bed', off }) + (held() >= 0 ? btn(`Nozzle T${held()} by hand`, 'heat', { arg: 'nozzle', off }) : '') : btn('Heat', 'none', { cls: 'primary', off: true, sub: 'Not yet' });
    return box(`Preheat${source ? `<em>${source}</em>` : ''}`, `<div class="group tight mats" style="--n:${Math.max(7, Math.ceil(mats.length / rows))}" ${radios('Material')}>${mats.map((k) => btn(k, 'phtype', { arg: k, on: k === type || (!mats.includes(type) && sameAs(k, type)) })).join('')}</div>
     <div class="group tight" ${radios('What is heated')}>${btn('Bed only', 'phon', { arg: -1, on: on < 0 })}${tools().map((x) => btn(`T${x.n}`, 'phon', { arg: x.n, on: x.n === on, off: x.empty, sub: x.empty ? 'Empty' : x.type })).join('')}</div>
     ${goal}${note}`, btn('Back', 'sheet') + go, 'wide');
  },
  // A little filament forth or back, to see whether it moves at all.  What
  // is too cold is the rule of SCREEN_FEED
  feed: ({ tool: n, mm }) => {
    // The temperatures are those that the printer has for this filament now
    const t = tool(n), e = s.p.extruder || {}, ok = can('SCREEN_FEED'), fil = s.p.filaments || {}, own = fil.active_tool === n && fil.has_parameters && fil.nozzle > 0, want = own ? Math.round(fil.nozzle) : null, need = Math.max(170, own ? fil.nozzle - 30 : 0), cold = !e.can_extrude || e.temperature < need, off = !ok || cold || printing() || s.running > 0, what = esc(t.type || 'this filament');
    return box(`Feed by hand<em>T${n}, ${t.empty ? 'empty' : esc(t.type)}</em>`, `<div class="feed"><div class="ft ${e.target > 0 ? 'hot' : ''}"><b>${deg(e.temperature)}</b><span>${e.target > 0 ? `to ${deg(e.target)}` : 'heater off'}</span></div>
      <div class="fs"><div class="seg" ${radios('Length')}>${[2, 5, 10].map((x) => `<button class="${x === mm ? 'on' : ''}" ${radio(x === mm)} data-act="feedmm" data-arg="${x}">${x} mm</button>`).join('')}</div><div class="pair">${btn('Retract', 'feedgo', { arg: -1, ico: 'up', off })}${btn('Extrude', 'feedgo', { arg: 1, ico: 'down', off })}</div></div></div>
      <p class="${!ok || cold ? 'w' : ''}">${!ok ? 'This printer can not do it yet: its configuration has no SCREEN_FEED.' : cold ? `Too cold to move filament. ${own ? `Heat the nozzle first, ${what} wants ${want}°.` : t.empty ? 'The printer does not know what is in this tool. Set the temperature yourself.' : `The printer has no temperatures for ${what}. Set one yourself.`}` : ui.fed ? `${Math.abs(ui.fed)} mm ${ui.fed > 0 ? 'pushed out' : 'pulled back'} so far. It comes out where the head is now.` : 'It comes out where the head is now. Look at the nozzle while you press.'}</p>`,
      (e.target > 0 && (!cold || e.target >= need) ? btn('Heater off', 'feedheat', { arg: 0, off: s.running > 0 }) : own ? btn(`Heat to ${want}°`, 'feedheat', { arg: want, hold: true, cls: cold ? 'primary' : '', off: printing() || s.running > 0, sub: 'Hold' }) : btn('Set temperature', 'heat', { arg: 'nozzle', cls: cold ? 'primary' : '', off: printing() || s.running > 0 })) + btn('Done', 'sheet', { cls: cold ? '' : 'primary' }));
  },
  // The printer leads through it with its own questions
  stuck: () => {
    const ok = can(RELEASE), off = printing() || s.running > 0;
    return box('Release a stuck nozzle', `<p>For a nozzle that does not come off the head. If it is clogged, use the cold pull instead. If it fell off, the screen asks about it by itself.</p>${ok ? '<p>The printer asks before it moves. Stay with it, the nozzle may be hot.</p>' : `<p class="w">Not available on this printer. Its software has no ${RELEASE}.</p>`}`,
      btn('Back', 'sheet') + (ok ? btn('Start', 'stuckgo', { cls: 'primary', hold: true, off, sub: 'Hold to start' }) : ''));
  },
  adjust: () => {
    const g = s.p.gcode_move || {}, sp = Math.round(g.speed_factor * 100), fl = Math.round(g.extrude_factor * 100), row = (bar, act, on) => `<div class="arow">${bar}${btn('100%', act, { arg: 100, off: on })}</div>`;
    return box('Adjust this print', row(slider('speed', 'Speed', sp, { min: 50, max: 150 }), 'slide-speed', sp === 100) + row(slider('flow', 'Flow', fl, { min: 80, max: 120, step: 1 }), 'slide-flow', fl === 100) + slider('fan', 'Cooling', Math.round((s.p.fan?.speed || 0) * 100), { zero: 'Off' }), btn('Done', 'sheet', { cls: 'primary' }), 'wide');
  },
  fmenu: ({ file }) => box(fname(file), '', btn('Open', 'fopen', { arg: file, cls: 'primary', ico: 'play' }) + btn('Start later', 'later', { arg: file, ico: 'clock', off: !!notLater(fileOf(file)), sub: notLater(fileOf(file)) }) + btn('Delete', 'del', { arg: file, cls: 'bad', ico: 'trash', off: printing() && s.p.print_stats.filename === file })),
  m600: ({ tool: n }) => { const t = tool(n); return box(`Change the filament of tool ${n}?`, `<p>The print pauses. The old filament is unloaded over the waste bin, you swap it by hand, and the print goes on where it stopped.</p><p>The tool keeps its material, ${esc(t.type || 'PLA')}.</p>`, btn('Keep printing', 'sheet') + btn('Change filament', 'm600go', { arg: n, cls: 'primary', hold: true, sub: 'Hold to start' })); },
  later: ({ file }) => {
    const why = notLater(fileOf(file)), uses = why ? [] : check(fileOf(file)), bad = uses.filter((u) => u.bad), few = uses.filter((u) => u.short);
    return box('Start later', `<p>${fname(file)} starts by itself if the printer is free then. Have the bed clear before you leave.</p>${why ? `<p class="w">${esc(why)}</p>` : bad.length ? `<p class="w">${bad.length} of ${uses.length} tools do not match: ${esc(bad.map((u) => `T${u.tool} (${u.bad})`).join(', '))}. Put that right before it starts.</p>` : few.length ? `<p class="w">Too little filament: ${few.map((u) => `T${u.t.n} has ${u.t.left} g, the print takes ${u.weight.toFixed(1)} g`).join(', ')}.</p>` : ''}<div class="group g6">${[1, 2, 4, 6, 8, 12].map((h) => btn(`${h} h`, 'laterrun', { arg: h, off: !!why || s.running > 0 })).join('')}</div>`, btn('Back', 'sheet'));
  },
  // What nozzle a tool has: size, high flow, and whether it is hardened (for
  // abrasive filament).  All of it is chosen first and then set at once;
  // only what was changed is told, the printer keeps the rest
  nzone: (o) => { const n = o.n, z = tool(n).noz, d = o.d ?? z.diameter, h = o.h ?? !!z.high_flow, hard = o.hard ?? !!z.hardened, same = d === z.diameter && h === !!z.high_flow && hard === !!z.hardened;
    return box(`Nozzle of tool ${n}`, `<p>It has ${esc(tool(n).nozzle)}${z.hardened ? ', hardened' : ', not hardened'}. With another nozzle its offsets have to be measured again.</p><div class="group g6" ${radios('Nozzle size')}>${[[.25, 0], [.4, 0], [.4, 1], [.6, 0], [.6, 1], [.8, 0]].map(([x, y]) => btn(`${x}${y ? ' HF' : ''}`, 'nzpick', { arg: `${x},${y}`, on: d === x && h === !!y })).join('')}</div>
     <div class="group tight" ${radios('Nozzle material')}>${btn('Not hardened', 'nzhard', { arg: 0, on: !hard, sub: 'Brass' })}${btn('Hardened', 'nzhard', { arg: 1, on: !!hard, sub: 'For abrasive filament' })}</div>`,
      btn('Back', 'tool', { arg: n }) + btn(same ? 'Nothing changed' : `Set ${d}${h ? ' HF' : ''}${hard ? ', hardened' : ''}`, 'nzset', { cls: 'primary', off: same })); },
  cold: () => box('Cold pull: which tool?', `<p>Takes about 15 minutes, and you have to stay. The tool should be unloaded. Have some light PLA ready.</p><div class="group g4">${tools().map((t) => btn(`T${t.n}`, 'coldrun', { arg: t.n, off: printing() || s.running > 0, sub: t.empty ? 'Empty' : t.type })).join('')}</div>`, btn('Back', 'sheet'), 'wide'),
  clean: () => box('Clean the nozzle', held() < 0 ? '<p>There is no tool in the head. Pick one up first: tap it on Home.</p>' : tool(held()).empty ? `<p class="w">T${held()} has no filament, so there is nothing to purge with. Load it first.</p>` : `<p>T${held()} heats over the waste bin, pushes 25 mm of ${esc(tool(held()).type)} into it and passes over the brush. Then its heater goes off, and it goes back into its dock.</p>`, btn('Back', 'sheet') + btn('Clean', 'cleanrun', { cls: 'primary', hold: true, off: held() < 0 || tool(held()).empty || printing() || s.running > 0, sub: 'Hold' })),
  notset: ({ file, why }) => box(`${fname(file)} does not start by itself`, `<p class="w">${esc(why)}.</p><p>So it was not set to start again. Look at it here, and start it now or later.</p>`, btn('Close', 'sheet', { cls: 'primary' })),
  bin: () => box('Waste bin', `<p>About ${Math.round(binFill() * 100)}% full. That is a count of purges and tool changes, nothing weighs the bin.</p>`, btn('Back', 'sheet') + btn('I emptied it', 'emptied', { cls: 'primary' })),
  changer: () => { const h = s.p.indx_head || {}, st = s.p.indx_toolchanger?.stats || {}; return box('Tool changer', `<dl class="facts wrap"><div><dt>Changes</dt><dd>${st.changes ?? '--'}</dd></div><div><dt>Failed</dt><dd>${st.failed_changes ?? '--'}</dd></div><div><dt>Second tries</dt><dd>${st.park_retries == null && st.pickup_retries == null ? '--' : (st.park_retries ?? 0) + (st.pickup_retries ?? 0)}</dd></div><div><dt>Lost nozzles</dt><dd>${st.lost_nozzles ?? '--'}</dd></div><div><dt>Supply</dt><dd>${h.voltage?.toFixed(1) ?? '--'} V</dd></div><div><dt>Head board</dt><dd>${deg(h.board_temp)}</dd></div><div><dt>Its fan</dt><dd class="${h.heatbreak_fan_ok === false ? 'w' : ''}">${h.heatbreak_fan_ok === false ? 'Stuck' : h.heatbreak_fan_ok === true ? 'Good' : 'No reading'}</dd></div><div><dt>Faults</dt><dd>${!Array.isArray(h.latched_faults) ? '--' : h.latched_faults.length ? esc(h.latched_faults.join(', ')) : 'None'}</dd></div></dl><p class="dimt">Counted since Klipper started. A second try is a tool that was parked or picked up only when it was done again.</p>`, btn('Close', 'sheet'), 'wide'); },
  about: () => box('About', `<dl class="facts ver"><div><dt>Dockside</dt><dd>${VERSION}</dd></div><div><dt>Klipper</dt><dd>${esc(s.sys?.klipper || '--')}</dd></div><div><dt>Moonraker</dt><dd>${esc(s.sys?.moonraker || '--')}</dd></div></dl><pre class="scroll">${esc([...s.log].reverse().slice(0, 40).map(spoken).join('\n') || 'No messages yet')}</pre>`, btn('Close', 'sheet'), 'wide'),
};
export const sheet = () => (changed(ui.sheet) ? other(ui.sheet) : moved(ui.sheet) ? gone(ui.sheet) : SHEETS[ui.sheet.k]?.(ui.sheet) || '');
const RELEASE = 'INDX_RELEASE_NOZZLE';
acts.stuckgo = () => { set({ sheet: null }); gcode(RELEASE); };
acts.preheat = () => { const t = held() >= 0 && !tool(held()).empty ? tool(held()) : null, first = tools().find((x) => !x.empty); set({ sheet: { k: 'preheat', type: t ? t.type : first?.type || materials()[0] || 'PLA', on: t ? t.n : -1 } }); readProfiles(); };
acts.phread = () => readProfiles();
acts.phtype = (type) => set({ sheet: { ...ui.sheet, type } });
acts.phon = (n) => { const t = +n >= 0 ? tool(+n) : null; set({ sheet: { ...ui.sheet, on: +n, type: t && !t.empty ? t.type : ui.sheet.type } }); };
// The tool first: if the printer refuses that, nothing heats
acts.phgo = () => {
  const { type, on } = ui.sheet, p = profileOf(type); if (printing()) return toast('A print is running'); if (!p) return set({});
  set({ sheet: null });
  gcode([...(on >= 0 && held() !== on ? [`SCREEN_PICK TOOL=${on}`] : []), `M140 S${p.bed}`, ...(on >= 0 ? [`SET_INDX_TOOL_TEMPERATURE TOOL=${on} TARGET=${p.nozzle}`] : [])].join('\n'));
};
acts.feed = (n) => { ui.fed = 0; set({ sheet: { k: 'feed', tool: +n, mm: 5 } }); };
acts.feedmm = (mm) => set({ sheet: { ...ui.sheet, mm: +mm } });
acts.feedheat = (v) => { const o = ui.sheet; if (moved(o)) return set({}); gcode(`SET_INDX_TOOL_TEMPERATURE TOOL=${o.tool} TARGET=${v}`); };
acts.feedgo = async (d) => { const o = ui.sheet; if (moved(o)) return set({}); const mm = d * o.mm; if (await gcode(`SCREEN_FEED TOOL=${o.tool} LENGTH=${mm}`)) { ui.fed += mm; set({}); } };
acts.yes = () => { const o = ui.sheet; if (changed(o) || working(o)) return set({}); set({ sheet: null }); o.run(); };
acts.tfil = (a) => { const [k, n] = a.split(','); openPicker(k, [+n]); };
acts.tpark = () => { set({ sheet: null }); acts.park(); };
acts.hset = acts['slide-heat'] = (v) => set({ sheet: { ...ui.sheet, value: +v } });
// The most that the heater may get, as the printer is configured.  If it did
// not say: what these heaters take on a Core One.
const most = (what) => (what === 'bed' ? s.limits?.bed ?? 120 : s.limits?.nozzle ?? 290);
// One degree more or less, and a number that is typed: the bar goes in steps of 5
acts.hstep = (d) => { const o = ui.sheet; if (o?.k === 'heat') set({ sheet: { ...o, value: Math.min(most(o.what), Math.max(0, o.value + +d)) } }); };
acts.hkeys = () => {
  const o = ui.sheet; if (o?.k !== 'heat') return;
  const bed = o.what === 'bed', max = most(o.what), now = (bed ? s.p.heater_bed : s.p.extruder)?.temperature, known = (bed ? s.limits?.bed : s.limits?.nozzle) != null;
  set({ sheet: null });   // (the keys take the page: the sheet comes back with what was typed, or as it was)
  openKeys({ title: `${bed ? 'Bed' : `Nozzle T${o.tool}`}: heat to`, value: o.value || '', pad: true, max: 3, unit: '°', note: `Now ${deg(now)}. Up to ${max}°${known ? '' : ', as far as this screen knows'}. 0 is off`,
    says: (v) => (+v > max ? `${max}° is the most` : ''), back: () => set({ sheet: o }),
    done: (v) => { const n = Math.round(+v) || 0; if (n > max) toast(`${max}° is the most this heater may get`); set({ sheet: { ...o, value: Math.min(max, Math.max(0, n)) } }); } });
};
// With the number of the tool, so that a tool change on its way to the
// printer does not turn it into a command for the next one
acts.hgo = () => { const o = ui.sheet; if (moved(o)) return set({}); set({ sheet: null }); gcode(o.what === 'bed' ? `M140 S${o.value}` : `SET_INDX_TOOL_TEMPERATURE TOOL=${o.tool} TARGET=${o.value}`); };
acts['slide-speed'] = (v) => gcode(`M220 S${v}`);
acts['slide-flow'] = (v) => gcode(`M221 S${v}`);
// (asked in a change, where no other page can be gone to: read what another screen has added since)
acts.spoolask = () => { set({ sheet: { k: 'spoolin' }, guess: null }); readOwn(); };
acts.spoolin = (a) => {
  const f = ui.flow; if (!f || f.kind !== 'm600') return set({ sheet: null });
  const t = tool(f.tool), old = f.from?.find((x) => x.n === f.tool) || wasIn(f.tool) || t, plain = { type: t.type, name: 'No colour set', vendor: '', color: '#8fa6ad' };
  // (the same kind is another spool all the same: what was left on the old one does not go with it)
  // (one of your own filaments stays that one, so that a change to it reaches this tool too)
  // (of Filament DB: the filament stays, the roll is not said, since it is not the one that came out)
  f.to = a === 'same' ? { type: t.type, name: old.name, vendor: old.vendor, color: old.color, ...(old.db?.filament ? { db: { filament: old.db.filament } } : old.sid ? { id: old.sid } : {}), same: true } : a === 'none' ? { ...plain, plain: true } : (({ key, own, ...x } = {}) => (x.name ? x : plain))(choice(a) || undefined);
  nameSpool(f.tool, f.to);
  set({ sheet: null });
};
acts.m600go = (n) => { if (moved(ui.sheet)) return set({}); const t = tool(+n); set({ sheet: null }); startFlow({ kind: 'm600', tool: +n, tools: [+n], from: [t], to: null }, `M600 TOOL=${n}`); };
acts.nzone = (n) => set({ sheet: { k: 'nzone', n: +n } });
acts.nzpick = (a) => { const [d, h] = a.split(','); set({ sheet: { ...ui.sheet, d: +d, h: h === '1' } }); };
acts.nzhard = (v) => set({ sheet: { ...ui.sheet, hard: v === '1' } });
acts.nzset = async () => {
  const o = ui.sheet, n = o.n, z = tool(n).noz; if (changed(o)) return set({});
  const say = [...(o.d != null && o.d !== z.diameter ? [`DIAMETER=${o.d}`] : []), ...(o.h != null && o.h !== !!z.high_flow ? [`HIGH_FLOW=${o.h ? 1 : 0}`] : []), ...(o.hard != null && o.hard !== !!z.hardened ? [`HARDENED=${o.hard ? 1 : 0}`] : [])];
  if (!say.length) return set({});
  const { runs, why } = await jobNow(); if (ui.sheet !== o) return;
  if (runs === null) return addError(`It can not be said whether a print runs: ${why}. Try it again.`, 'The nozzle was not changed');
  if (runs || changed(o)) { o.other = true; return set({}); }
  set({ sheet: { k: 'tool', tool: +n } }); gcode(`SET_NOZZLE TOOL=${n} ${say.join(' ')}`);
};
