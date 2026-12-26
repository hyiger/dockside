// Filament DB: your filaments and spools, kept with its own app on your
// computer and read through the printer's bridge to it
// (coreone/host/filament_db_bridge.py of the Klipper port).  This page
// switches it on and off, takes the connection string of its database, and
// switches on the record of what each print used (the bridge writes it).
// The spools are chosen when a tool is loaded (screens/filament.js).  This
// screen only reads them: nothing is added to Filament DB here.  Off, or on
// a printer without the bridge, the screen has its own list (screens/fils.js).
import { s, askFdb, readFdb, lookOnly, addError } from '../store.js';
import { ui, set, acts, esc, btn, back, toast, clock, tools, fdbNow, material } from '../ui.js';
import { openKeys } from './keys.js';

export const fdbOn = () => !!s.fdb?.enabled;
// One roll can only be in one tool.  The other tool that has it, as far as is known (except: those that
// are being loaded), or -1.  What a tool that is empty had in it does not count.  Where the printer and
// this screen's own record name different rolls for a tool, both count until they agree: either can be
// the one that is in it
export const rollIn = (id, except = []) => (id ? tools().find((t) => !t.empty && !except.includes(t.n) && [t.db?.spool, s.p.filaments?.slots?.[t.n]?.spool_id].includes(id))?.n ?? -1 : -1);
// Its spools as the list to choose from has them: one entry for each spool.
// "db" is which filament and spool of Filament DB it is.
export const fromDb = () => (s.fdb?.items || []).flatMap((f) => (f.spools || []).map((sp) => ({
  key: `d${sp.id}`, id: `d${sp.id}`, type: material(f.type), name: f.name || '', vendor: f.vendor || '', color: /^#[0-9a-f]{6}$/i.test(f.color || '') ? f.color : '#8d9399',
  left: sp.left_g ?? null, label: sp.label || '', where: sp.location || '', db: { filament: f.id, spool: sp.id } })));
// ... and one entry for each filament, for several tools at once: a roll can only be in one of them
// Which roll that is, in a few words, for somebody who has two of the same filament in hand: what is written on it,
// what is left and where it lies.  The end of its number too, where that is not enough to tell it from the others
const words = (label, left, where) => [label, left != null ? `${left} g` : '', where].filter(Boolean).join(', ');
export function rollText(x) {
  const id = x?.db?.spool; if (!id) return x ? words(x.label, x.left, x.where) : '';
  const all = (s.fdb?.items || []).flatMap((f) => f.spools || []), r = all.find((y) => y.id === id), of = (y) => words(y.label, y.left_g, y.location), is = r ? of(r) : words(x.label, x.left, x.where);
  return !(r ? r.label : x.label) || all.some((y) => y.id !== id && of(y) === is) ? [`Spool ID ${id.length > 10 ? `…${id.slice(-6)}` : id}`, is].filter(Boolean).join(', ') : is;
}
export const kindsDb = () => (s.fdb?.items || []).filter((f) => f.spools?.length).map((f) => ({ key: `f${f.id}`, id: `f${f.id}`, type: material(f.type), name: f.name || '', vendor: f.vendor || '', color: /^#[0-9a-f]{6}$/i.test(f.color || '') ? f.color : '#8d9399', left: null, label: `${f.spools.length} ${f.spools.length > 1 ? 'spools' : 'spool'}`, where: '', db: { filament: f.id } }));
const when = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock(d)}` : ''; };
const spools = () => fromDb().length;

// What it is doing, in one sentence
export function fdbState() {
  const f = s.fdb;
  if (!f) return 'Checking Filament DB status…';
  if (f.none) return 'This printer doesn’t have the Filament DB bridge.';
  if (f.failed && f.state === undefined) return `Couldn’t retrieve Filament DB status. ${f.failed}`;
  if (!f.installed) return 'Filament DB is not installed on this printer.';
  // (it is on, and what is shown is not what it says now)
  if (f.enabled && !['unreachable', 'connecting'].includes(f.state) && !fdbNow()) return f.failed ? `Couldn’t read the spools from Filament DB (${f.failed}).${lastOnes(f)}` : f.unread ? `Reading Filament DB…${lastOnes(f)}` : `Filament DB isn’t up to date.${lastOnes(f)}`;
  const read = f.fetched_at ? `, last updated ${when(f.fetched_at)}` : '';
  return { off: 'Filament DB is off. Dockside uses its own filament list.',
    connecting: 'Connecting to Filament DB…',
    answering: `${f.filaments} filaments and ${f.spools} active spools${read}.`,
    unreachable: `Couldn’t reach Filament DB (${f.error || 'no response'}).${lastOnes(f)}` }[f.state] || '';
}
const lastOnes = (f) => (spools() ? ` Showing the ${spools()} spools last retrieved${when(f.fetched_at) ? ` on ${when(f.fetched_at)}` : ''}.` : '');

acts.fdbpage = () => { set({ fils: { type: null, ...ui.fils, db: true }, sheet: null }); readFdb(); };
acts.fdbback = () => set({ fils: { ...ui.fils, db: false } });
acts.fdbswitch = async (v) => { const r = await askFdb('switch', { on: v === '1' }); if (r) toast(r.enabled ? 'Filament DB is on' : 'Filament DB is off'); };
acts.fdbread = () => readFdb(true);
acts.fdbrecord = async (v) => { const on = v === '1', r = await askFdb('record', { on }); if (r) toast(on ? 'Filament usage tracking enabled' : 'Filament usage tracking disabled'); };
// (Moonraker with -v writes every request into its log, a connection string too, before the
// bridge sees it: then the string is not sent from here, but given over SSH)
const LOGGED = 'Moonraker’s verbose logging (-v) would record the connection string. Connect over SSH and run ~/klipper/coreone/host/filament-db.sh connect';
acts.fdbconn = () => (s.fdb?.moonraker_logs_requests ? addError(LOGGED, 'Use SSH to connect') : openKeys({ title: 'Connection string', value: '', max: 2048, plain: true, secret: true,
  note: 'Enter the mongodb+srv://… connection string from Atlas. The printer saves it. Dockside won’t display it again.',
  done: async (v) => { if (v && (await askFdb('connect', { connection_string: v }))) toast('Connection string saved'); } }));
acts.fdbforget = () => set({ sheet: { k: 'confirm', title: 'Forget the connection string?', text: 'This turns off Filament DB and restores Dockside’s filament list. You’ll need to reenter the connection string to reconnect.', yes: 'Forget', no: 'Keep connection',
  run: async () => { if (await askFdb('forget')) toast('Connection string removed'); } } });

// What became of the last print that the printer recorded (or did not)
export function lastRecord() {
  const r = s.fdb?.record;
  if (!r) return '';
  if (r.pending) return `${r.pending === 1 ? 'One print record is queued' : `${r.pending} print records are queued`} for upload when Filament DB reconnects.`;
  const l = r.last;
  if (!l) return r.on ? 'No prints recorded yet.' : '';
  const file = l.file ? l.file.replace(/\.gcode$/i, '') : 'Last print', when2 = when(l.at);
  if (l.result === 'recorded') return `${file}${when2 ? `, ${when2}` : ''}: ${l.tools.map((t) => `${t.grams} g used by T${t.tool} (${t.label})`).join(', ')}.${l.skipped?.length ? ` Skipped ${l.skipped.join(', ')}.` : ''}`;
  if (l.result === 'waiting') return `${file} is waiting to sync with Filament DB.`;
  // (its answer was lost, and Filament DB's print history does not tell whether it took it)
  if (l.result === 'unsure') return `${file}${when2 ? `, ${when2}` : ''} — recording unconfirmed. ${l.message || ''}`.trim();
  return `${file}${when2 ? `, ${when2}` : ''} — usage wasn’t recorded. ${l.message || ''}`.trim();
}

export function fdbPage() {
  const f = s.fdb || {}, look = lookOnly(), on = fdbOn(), can = !look && !f.none && f.installed;
  const tog = `<button class="trow tog" data-act="fdbswitch" data-arg="${on ? 0 : 1}" role="switch" aria-checked="${on}" ${can && (on || f.connection) ? '' : 'disabled'}><span>Filament DB spools</span><i class="sw2 ${on ? 'on' : ''}"></i></button>`;
  const conn = `<button class="trow" data-act="fdbconn" ${can ? '' : 'disabled'}><span>Connection string</span><b class="${f.connection ? '' : 'dimt'}">${f.connection ? 'Saved' : f.moonraker_logs_requests ? 'Via SSH' : 'Not set'}</b></button>`;
  // (a bridge that records: one of the Klipper port since 2026-12-19)
  const rec = f.record ? `<div class="card"><button class="trow tog" data-act="fdbrecord" data-arg="${f.record.on ? 0 : 1}" role="switch" aria-checked="${!!f.record.on}" ${can ? '' : 'disabled'}><span>Deduct filament used by each print</span><i class="sw2 ${f.record.on ? 'on' : ''}"></i></button>
     <p>After a print finishes or is canceled, Filament DB deducts usage from each identified spool. Tools with unknown or changed spools are skipped. Delete the print record in Filament DB to restore the grams. Weigh spools periodically to check the estimates.</p>
     ${lastRecord() ? `<p class="${f.record.last && !['recorded', 'waiting'].includes(f.record.last.result) && !f.record.pending ? 'w' : ''}">${esc(lastRecord())}</p>` : ''}</div>` : '';
  return `<header>${back('fdbback')}<h1>Filament DB</h1><span class="sub">${look ? 'View-only mode' : ''}</span><div class="r">${btn('Refresh now', 'fdbread', { cls: 'slim', off: !on })}</div></header>
   <div class="set"><div class="card">${tog}${conn}<p class="${f.state === 'unreachable' || f.failed || f.stale ? 'w' : ''}">${esc(fdbState())}</p>
     ${!f.none && f.installed === false ? '<p>Connect to the Raspberry Pi over SSH and run sudo ~/klipper/coreone/host/filament-db.sh install</p>' : ''}
     ${f.connection && can ? btn('Forget the connection string', 'fdbforget', { cls: 'slim' }) : ''}</div>
    ${rec}
    <div class="card"><p>Add, edit, and weigh spools in Filament DB on your computer. Dockside reads your inventory. Enable usage tracking to deduct filament after each print.</p>
     <p>When Filament DB is on, choose a spool from its inventory when loading a tool. When it’s off, choose from Dockside’s filament list on the printer.</p></div></div>`;
}
