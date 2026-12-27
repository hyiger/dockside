// Filament: what goes in, look it over, start.  Begins on Home, with one
// tool from its sheet or with several that are selected.
import { s, readOwn } from '../store.js';
import { choices, choice, ownTypes, editFilament } from './fils.js';
import { fdbOn, rollIn, rollText } from './fdb.js';
import { scanned, scanFresh, scanMade, scans } from './scan.js';
import { ui, set, acts, icon, btn, esc, tools, tool, back, printing, occupied, materials, sameAs, radio, radios, seen, toast, loadable, atWork } from '../ui.js';
import { startFlow, offerOf, offerIs, answerTo, notTaken, assign } from './flow.js';

export const filling = () => (ui.picker.to || ui.picker.keep ? (ui.picker.kind === 'name' ? named() : review()) : picker());

// Stands at the left of Home while tools are selected
export function selection() {
  const sel = [...ui.sel].sort(), ts = sel.map(tool), off = s.running > 0, full = ts.filter((t) => !t.empty), none = ts.filter((t) => t.empty);
  return `<div class="side seln"><h2>${sel.length === 1 ? `Tool ${sel[0]}` : sel.length ? `${sel.length} tools` : 'Tap tools to select them'}<button class="x" data-act="selend" aria-label="Done selecting">${icon('close', 36)}</button></h2>
   <div class="pair"><button class="chip" data-act="selfull">All loaded tools</button><button class="chip" data-act="selempty">All empty tools</button></div>
   <p>${sel.length > 1 ? `T${sel.join(', T')} in sequence` : ''}</p>
   ${btn(none.length ? `Load ${none.length > 1 ? none.length + ' empty' : 'T' + none[0].n}` : 'Load', 'pick', { arg: 'load', cls: full.length ? '' : 'primary', off: off || !none.length })}${btn(full.length > 1 ? `Change filament (${full.length})` : 'Change', 'pick', { arg: 'change', cls: full.length ? 'primary' : '', off: off || !full.length })}
   <div class="pair">${btn('Unload', 'pick', { arg: 'unload', off: off || !full.length })}${btn('Purge', 'pick', { arg: 'purge', off: off || !full.length })}</div></div>`;
}
acts.selfrom = (n) => { if (!occupied()) set({ selecting: true, sel: new Set([...(ui.selecting ? ui.sel : []), +n]), sheet: null }); };
acts.select = () => set({ selecting: true, sel: new Set() });
acts.selend = () => set({ selecting: false, sel: new Set() });
acts.sel = (n) => { ui.sel.has(+n) ? ui.sel.delete(+n) : ui.sel.add(+n); set({}); };
acts.selfull = () => set({ sel: new Set(tools().filter((t) => !t.empty).map((t) => t.n)) });
acts.selempty = () => set({ sel: new Set(tools().filter((t) => t.empty).map((t) => t.n)) });

// (want: the material that is asked for, where somebody came for one: a file that needs it)
export function openPicker(kind, list, want) {
  if (occupied()) return toast('Print in progress');
  const ts = list.map(tool).filter((t) => (kind === 'load' ? t.empty : !t.empty)).map((t) => t.n);
  if (!ts.length) return;
  const had = tool(ts[0]).type;
  readOwn();   // (your own filaments, also what another screen has added since)
  set({ view: 'home', sheet: null, picker: { kind, tools: ts, had: ts.map(has), was: kind === 'name' ? whole(ts[0]) : '', type: want && kind !== 'unload' && materials().includes(want) ? want : ['change', 'name'].includes(kind) && had ? had : firstType(), to: null, keep: kind === 'unload' || kind === 'purge', nozzle: null, scan: scanMade() } });
}
// What was chosen is for the tools as they were then: an empty one to load, or the material that is
// changed, taken out or purged.  Another screen can have filled or changed one meanwhile.  Which one
// it is, or -1.  (The sensor alone does not count: filament that was pushed in has no material yet.)
const has = (n) => tool(n).type;
const whole = (n) => { const t = tool(n); return JSON.stringify([t.type, t.name, t.vendor, t.color, t.sid, t.db]); };   // (all that says which spool it has, and not what is left on it)
export const strayed = () => { const p = ui.picker, i = p?.had ? p.tools.findIndex((n, j) => has(n) !== p.had[j]) : -1; return i < 0 ? -1 : p.tools[i]; };
// The choice is put away, and what that tool has now is shown
export function stray() {
  const n = strayed(); if (n < 0) return false;
  const t = tool(n); Object.assign(ui, { picker: null, selecting: false, sel: new Set(), ...(ui.back || ui.picker.offer >= 0 ? {} : { sheet: { k: 'tool', tool: n } }) });
  setTimeout(() => toast(`Tool ${n} ${t.empty ? 'is empty' : `has ${t.type}`} now. Nothing was sent.`), 0);   // (also from within a drawing)
  return true;
}
const firstType = () => (materials().includes('PLA') ? 'PLA' : materials()[0] || 'PLA');
acts.pick = (kind) => openPicker(kind, [...ui.sel].sort());
// The printer's own offer, for filament that was pushed into an empty tool, names only the
// material.  Its buttons would load at once, so a tap on one leads here first (acts.prompt in
// flow.js): the vendor and color are chosen too, and then the offer is answered with that material.
// (offer: the tool of the offer, asked: which offer it is.  The picker goes away when that offer does,
// also when another one for the same tool has come: that is about other filament)
// (the page of a load or other step that is over gives way to it: nothing of it goes on.  The
// filaments, their editor with what was typed, and a preview wait behind it, and are back when it
// is over and what was opened from it is closed.)
const BEHIND = ['view', 'keys', 'fil', 'fils', 'hue', 'cat', 'viewer'];
let behind = null;
export function putBack(dead) {
  if (dead) behind = null;
  else if (behind && !ui.picker && BEHIND.every((k) => k === 'view' || !ui[k])) {
    Object.assign(ui, behind); behind = null;
    if (ui.fil?.saving?.kept) Object.assign(ui, { fil: null, hue: null, cat: null });   // (saved or deleted while it waited)
    else if (ui.fil?.saving?.refused) ui.fil = { ...ui.fil, saving: false, refused: ui.fil.saving.refused };
  }
}
// (arg: which offer, and the material that was tapped in it.  scanAsked: the printer notes itself which scans are for its
// offer, and this is the same question: a spool that was held to the reader for it, and comes only now, is for this page)
const scanAsked = () => Math.min(s.p['gcode_macro AUTOLOAD']?.scan ?? scanMade(), scanMade());
acts.autopick = (arg) => { const [asked, want] = String(arg).split(','), n = offerOf(s.prompt); if (n < 0 || offerIs(s.prompt) !== asked || s.prompt.sent || (ui.flow && !['done', 'failed'].includes(ui.flow.state))) return; readOwn(); behind = Object.fromEntries(BEHIND.map((k) => [k, ui[k] ?? null])); set({ ...Object.fromEntries(BEHIND.map((k) => [k, null])), view: 'home', sheet: null, selecting: false, flow: null, picker: { kind: 'load', offer: n, asked, tools: [n], had: [has(n)], type: want || firstType(), to: null, keep: false, nozzle: null, scan: scanAsked() } }); };
// A spool that is held to the printer's reader while a filament is being chosen, also when the choice is on
// its last page: it is the chosen one now.  Any scan ends a hold of the button that loads, also one that can't
// be used: somebody is just saying something else, and what the page says to it was not read yet.  One whose material the printer can not load waits in the list
// (tag) until somebody says as what it goes in.  (Called while the page is drawn.  An editor that is open on
// top of it, or an unload, takes none.  covered: the printer asks something else over it, or a load has the page:
// the spool was held there for that)
export function scanFor(covered) {
  const p = ui.picker; if (!p || !scanFresh(p, !(covered || p.keep || ui.fil || ui.keys))) return;
  const { note, spool, known } = scanned(p.tools);
  if (note) ui.picker = { ...p, note };
  else if (known) ui.picker = { ...p, type: spool.type, to: spool, tag: spool, strange: false, note: '' };
  else ui.picker = { ...p, to: null, tag: spool, strange: true, note: `${spool.type ? `This printer doesn’t know ${spool.type}.` : 'The tag doesn’t say which material this is.'} Choose the material to load it as, then tap the spool.` };
}


function picker() {
  const { kind, tools: ts, type, tag, strange, note } = ui.picker, types = materials([type, ...ownTypes()]);   // (all that the printer reports, what the tool has, and those of your own filaments)
  return `<header>${back('unpick')}<h1>${ui.picker.offer >= 0 || kind === 'name' ? `Which filament is in tool ${ts[0]}?` : `Which filament should go in ${ts.length > 1 ? `tools ${ts.join(', ')}` : `tool ${ts[0]}`}?`}</h1>${scans() ? '<span class="sub">Or hold the spool to the reader</span>' : ''}</header>${noted(note)}
   <div class="types ${types.length > 10 ? 'many scroll' : ''}" ${radios('Material')}>${types.map((t) => `<button class="chip ${t === type || (!types.includes(type) && sameAs(t, type)) ? 'on' : ''}" ${radio(t === type || (!types.includes(type) && sameAs(t, type)))} data-act="type" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div>
   <div class="spools scroll">${[...(tag && (strange || sameAs(tag.type, type)) ? [{ ...tag, key: 'tag' }] : []), ...choices(ts.length > 1).filter((x) => sameAs(x.type, type) && !(tag?.db?.spool && x.db?.spool === tag.db.spool))].map((x) => [x, rollIn(x.db?.spool, ts)]).map(([x, at]) => `<button class="sp" data-act="spool" data-arg="${esc(x.key)}" data-key="${esc(x.key)}" ${at >= 0 ? 'disabled' : ''}><i style="background:${esc(x.color)}">${x.own ? '<em>Custom</em>' : ''}</i><strong>${esc(x.name)}</strong><span>${at >= 0 ? `In T${at}. ` : ''}${[x.name.startsWith(x.vendor) ? '' : x.vendor, x.label, x.left != null ? `${x.left} g` : ''].filter(Boolean).map(esc).join(', ')}</span></button>`).join('')}
   <button class="sp" data-act="spool" data-arg="-1" data-key="none"><i class="none"></i><strong>${kind === 'name' ? 'Other' : 'Any'} ${esc(type)}</strong><span>No color</span></button>
   ${fdbOn() ? '' : '<button class="sp add" data-act="spoolnew" data-key="new" aria-label="Add filament"><i aria-hidden="true">+</i><strong>Add filament</strong><span>Name and color</span></button>'}</div>`;
}
acts.unpick = () => set({ picker: null });
const noted = (note) => (note ? `<p class="w err">${icon('warn', 30)}<span>${esc(note)}</span></p>` : '');
acts.type = (t) => set({ picker: { ...ui.picker, type: t, note: '' } });
const asSpool = (x) => { if (!x) return null; const { key, own, ...spool } = x; return spool; };
const taken = (at) => toast(`This spool is in T${at}. Unload T${at} or mark it as empty first.`);
acts.spool = (key) => { const x = key === 'tag' ? ui.picker.tag : choice(key), at = rollIn(x?.db?.spool, ui.picker.tools); return at >= 0 ? taken(at) : set({ picker: { ...ui.picker, note: '', to: { ...(asSpool(x) || { name: 'No color set', vendor: '', color: '#8fa6ad' }), type: ui.picker.type } } }); };   // (the material under the name that the printer said)
// A new one of your own, for this material: when it is kept, it is the one that goes in
acts.spoolnew = () => { const p = ui.picker; editFilament({ type: p.type }, (one) => ui.picker === p && set({ picker: { ...p, type: one.type, to: { ...one }, note: '' } })); };
acts.respool = () => set({ picker: ui.picker.keep ? null : { ...ui.picker, to: null, note: '' } });

// What is in a tool already, and nobody has said which spool it is, or somebody was wrong: only the record changes.
// (Nothing moves or heats, so this is a tap.  A material that the printer has no temperatures for is none to note:
// it could not take that filament out again)
function named() {
  const { tools: [n], to, note } = ui.picker, t = tool(n), other = !same(to.type, t.type), odd = other && !loadable(to.type);
  const blob = (x, roll, more = '') => `<div class="blob" ${more}><i style="background:${esc(x.color)}"></i><strong>${esc(x.type)}</strong><span>${esc(x.name)}</span>${roll ? `<span class="roll">${esc(roll)}</span>` : ''}</div>`;
  return `<header>${back('respool')}<h1>Filament in tool ${n}</h1></header>${noted(note)}<div class="rev"><div class="swap">${blob(t, '')}${icon('right', 56)}${blob(to, rollText(to), 'role="status" aria-label="Filament to record"')}</div>
   <div class="says"><p>This only changes what the printer has on record for this tool. Nothing moves or heats.</p>${odd ? `<p class="w">The printer has no temperatures for ${esc(to.type)}, so it can’t be recorded. Choose the material it’s based on, or add a [filaments ${esc(to.type)}] section to the printer configuration.</p>` : other ? `<p class="w">From now on the printer heats this tool for ${esc(to.type)}. If it still has ${esc(t.type)} in it, go back and use Change instead.</p>` : ''}</div></div>
   <div class="acts two">${btn('Back', 'respool')}${btn('Save', 'record', { cls: 'primary', ico: 'check', off: odd || atWork(), sub: atWork() ? 'The printer is busy' : '' })}</div>`;
}
const same = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();   // (by its name: two names of a material can have temperatures of their own)
acts.record = async () => {
  const p = ui.picker; if (p?.kind !== 'name' || !p.to || stray() || atWork()) return set({});
  const [n] = p.tools, at = rollIn(p.to.db?.spool, p.tools), sheet = { k: 'tool', tool: n };
  if (whole(n) !== p.was) { set({ picker: null, sheet }); return toast('This tool changed meanwhile. Nothing was sent.'); }
  if (at >= 0) { set({ picker: { ...p, to: null } }); return taken(at); }
  const other = !same(p.to.type, tool(n).type); if (other && !loadable(p.to.type)) return set({});
  set({ picker: null, sheet }); const done = await assign(n, p.to, other);
  if (done) toast(`Saved for tool ${n}`); else if (done === false) toast(`Tool ${n} was changed somewhere else meanwhile. That newer entry was kept.`);
};

const NOZZLES = ['0.25', '0.4', '0.4HF', '0.6', '0.6HF', '0.8'];
function review() {
  const { kind, tools: ts, to, nozzle, offer, note } = ui.picker, one = ts.length === 1 ? tool(ts[0]) : null, t0 = tool(ts[0]), offered = offer >= 0, inside = offered || (one && offerOf(s.prompt) === one.n);   // (the filament is in already)
  const verb = { load: 'Load', change: 'Change', unload: 'Unload', purge: 'Purge' }[kind], what = one ? `tool ${one.n}` : `${ts.length} tools`;
  const steps = {
    change: ['The printer heats the nozzle and retracts the old filament', 'Pull the old filament out by hand', `Wait for the tool to move to the waste bin, then insert the ${to?.type} filament`, 'The printer feeds and purges the filament. Check the color.'],
    load: ['The printer moves the tool to the waste bin', inside ? 'Make sure the filament reaches the drive gears' : `Insert the ${to?.type} filament`, 'The printer feeds and purges the filament. Check the color.'],
    unload: ['The printer heats the nozzle and retracts the filament to 55 mm from the nozzle', 'The printer parks the tool in its dock', 'Pull the filament out by hand'],
    purge: ['The printer heats the nozzle over the waste bin', 'The printer purges 25 mm of filament', 'The printer parks the tool in its dock'],
  }[kind];
  const blob = (c, label, sub, roll = '', more = '') => `<div class="blob" ${more}><i style="background:${esc(c)}"></i><strong>${esc(label)}</strong><span>${esc(sub)}</span>${roll ? `<span class="roll">${esc(roll)}</span>` : ''}</div>`;
  const rolls = !one && to?.db ? '<p class="dimt">Dockside doesn’t know which spool goes into which tool, so the remaining weight isn’t tracked. To track it, load one tool at a time.</p>' : '';
  return `<header>${back('respool')}<h1>${verb} ${what}</h1></header>${noted(note)}<div class="rev"><div class="swap">${kind !== 'load' ? blob(t0.color, one ? t0.type : `${ts.length} tools`, one ? t0.name : ts.join(', ')) : ''}${to && kind !== 'load' ? icon('right', 56) : ''}${to ? blob(to.color, to.type, to.name, one ? rollText(to) : '', 'role="status" aria-label="Filament to load"') : ''}</div>
   <ol>${steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${to && kind !== 'unload' && kind !== 'purge' && !loadable(to.type) ? `<p class="w">The printer doesn’t know ${esc(to.type)} and may refuse to load it. Choose the material it’s based on, or add a [filaments ${esc(to.type)}] section to the printer configuration.</p>` : ''}${rolls}</div>
   ${one && to && !offered ? `<div class="nozrow" ${radios('Nozzle')}><span>Nozzle</span>${[null, ...NOZZLES].map((z) => `<button class="chip ${z === nozzle ? 'on' : ''}" ${radio(z === nozzle)} data-act="noz" data-arg="${z || ''}">${z ? z.replace('HF', ' HF') : `Keep ${esc(one.nozzle)}`}</button>`).join('')}</div>` : ''}
   <div class="acts two">${btn('Back', 'respool')}${btn(`${verb} ${what}`, 'run', { cls: 'primary', hold: true, tag: seen(kind, ts, ts.map((n) => [has(n), tool(n).name]), to, nozzle, ui.picker.asked, ui.picker.keep ? 0 : ui.picker.scan), sub: 'Hold to start. The printer will move and heat up.' })}</div>`;
}
acts.noz = (z) => set({ picker: { ...ui.picker, nozzle: z || null } });
acts.run = () => {
  if (stray()) return set({});
  // (another load can have taken that roll since it was chosen: another one is chosen then)
  const at = ui.picker.tools.length > 1 ? -1 : rollIn(ui.picker.to?.db?.spool, ui.picker.tools); if (at >= 0) { set({ picker: { ...ui.picker, to: null } }); return taken(at); }
  const { offer } = ui.picker;
  if (offer >= 0) {   // (the answer to the printer's offer: it loads that material)
    if (offerIs(s.prompt) !== ui.picker.asked || s.prompt.sent) return set({ picker: null });
    const shown = s.prompt; shown.sent = Date.now();
    startFlow({ kind: 'load', tool: offer, tools: [offer], to: ui.picker.to, from: [tool(offer)] }, `_AUTOLOAD_LOAD ${answerTo(shown)} FILAMENT=${ui.picker.to.type}`).then(() => notTaken(shown));
    return set({ picker: null, selecting: false, sel: new Set() });
  }
  const { kind, tools: ts, to, nozzle } = ui.picker, one = ts.length === 1, list = ts.join(','), nz = nozzle ? ` NOZZLE=${nozzle}` : '', ty = to ? ` FILAMENT=${to.type}` : '';
  const script = {
    load: one ? `LOAD_FILAMENT TOOL=${list}${ty}${nz}` : `LOAD_ALL TOOLS=${list}${ty}`,
    change: one ? `CHANGE_FILAMENT TOOL=${list}${ty}${nz}` : `CHANGE_ALL TOOLS=${list}${ty}`,
    unload: one ? `UNLOAD_FILAMENT TOOL=${list}` : `UNLOAD_ALL TOOLS=${list}`,
    purge: ts.map((t) => `PURGE_FILAMENT TOOL=${t}`).join('\n'),
  }[kind];
  // (the printer's offer for one of these tools, that waited behind this choice: this load is the answer)
  const ask = offerOf(s.prompt), answer = kind === 'load' && ts.includes(ask) && !s.prompt.sent, shown = s.prompt;
  if (answer) shown.sent = Date.now();
  const run = startFlow({ kind, tool: ts[0], tools: ts, to, from: ts.map(tool) }, answer ? `_AUTOLOAD_DISMISS ${answerTo(shown)}\n${script}` : script);
  if (answer) run.then(() => notTaken(shown));
  set({ picker: null, selecting: false, sel: new Set() });
};
