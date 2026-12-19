// Filament DB: your filaments and spools, kept with its own app on your
// computer and read through the printer's bridge to it
// (coreone/host/filament_db_bridge.py of the Klipper port).  This page
// switches it on and off and takes the connection string of its database.
// The spools are chosen when a tool is loaded (screens/filament.js).  This
// screen only reads them: nothing is added to Filament DB here.  Off, or on
// a printer without the bridge, the screen has its own list (screens/fils.js).
import { s, askFdb, readFdb, lookOnly } from '../store.js';
import { ui, set, acts, esc, btn, back, toast, clock } from '../ui.js';
import { openKeys } from './keys.js';

export const fdbOn = () => !!s.fdb?.enabled;
// Its spools as the list to choose from has them: one entry for each spool.
// "db" is which filament and spool of Filament DB it is.
export const fromDb = () => (s.fdb?.items || []).flatMap((f) => (f.spools || []).map((sp) => ({
  key: `d${sp.id}`, id: `d${sp.id}`, type: f.type || '', name: f.name || '', vendor: f.vendor || '', color: /^#[0-9a-f]{6}$/i.test(f.color || '') ? f.color : '#8d9399',
  left: sp.left_g ?? null, label: sp.label || '', where: sp.location || '', db: { filament: f.id, spool: sp.id } })));
const when = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock(d)}` : ''; };
const spools = () => fromDb().length;

// What it is doing, in one sentence
export function fdbState() {
  const f = s.fdb;
  if (!f) return 'Asking the printer';
  if (f.none) return 'This printer has no bridge to Filament DB.';
  if (f.failed && f.state === undefined) return `The printer did not say: ${f.failed}`;
  if (!f.installed) return 'Filament DB is not installed on this printer.';
  const read = f.fetched_at ? `, read ${when(f.fetched_at)}` : '';
  return { off: 'Off. Dockside offers its own list of filaments.',
    connecting: 'Connecting to your database.',
    answering: `${f.filaments} filaments with ${f.spools} spools in use${read}.`,
    unreachable: `Not reached: ${f.error || 'it does not answer'}.${spools() ? ` The ${spools()} spools read ${when(f.fetched_at)} are offered.` : ''}` }[f.state] || '';
}

acts.fdbpage = () => { set({ fils: { type: null, ...ui.fils, db: true }, sheet: null }); readFdb(); };
acts.fdbback = () => set({ fils: { ...ui.fils, db: false } });
acts.fdbswitch = async () => { const r = await askFdb('switch', { on: !fdbOn() }); if (r) toast(r.enabled ? 'Filament DB is on' : 'Filament DB is off'); };
acts.fdbread = () => readFdb(true);
acts.fdbconn = () => openKeys({ title: 'Connection string', value: '', max: 2048, plain: true, secret: true,
  note: 'mongodb+srv://… of your database, as Atlas gives it. Kept at the printer, never shown again',
  done: async (v) => { if (v && (await askFdb('connect', { connection_string: v }))) toast('Connection string kept'); } });
acts.fdbforget = () => set({ sheet: { k: 'confirm', title: 'Forget the connection string?', text: 'Filament DB goes off, and Dockside offers its own list. To switch it on again, the connection string is given again.', yes: 'Forget it', no: 'Keep it',
  run: async () => { if (await askFdb('forget')) toast('Forgotten'); } } });

export function fdbPage() {
  const f = s.fdb || {}, look = lookOnly(), on = fdbOn(), can = !look && !f.none && f.installed;
  const tog = `<button class="trow tog" data-act="fdbswitch" role="switch" aria-checked="${on}" ${can && (on || f.connection) ? '' : 'disabled'}><span>Your spools from Filament DB</span><i class="sw2 ${on ? 'on' : ''}"></i></button>`;
  const conn = `<button class="trow" data-act="fdbconn" ${can ? '' : 'disabled'}><span>Connection string</span><b class="${f.connection ? '' : 'dimt'}">${f.connection ? 'Kept' : 'None yet'}</b></button>`;
  return `<header>${back('fdbback')}<h1>Filament DB</h1><span class="sub">${look ? 'This screen only looks' : ''}</span><div class="r">${btn('Read now', 'fdbread', { cls: 'slim', off: !on })}</div></header>
   <div class="set"><div class="card">${tog}${conn}<p class="${f.state === 'unreachable' || f.failed ? 'w' : ''}">${esc(fdbState())}</p>
     ${!f.none && f.installed === false ? '<p>Over SSH, on the Raspberry Pi: sudo ~/klipper/coreone/host/filament-db.sh install</p>' : ''}
     ${f.connection && can ? btn('Forget the connection string', 'fdbforget', { cls: 'slim' }) : ''}</div>
    <div class="card"><p>Filament DB keeps your spools, with its app on your computer. Dockside only reads them: a spool is added, changed or weighed there.</p>
     <p>When it is on, a tool is loaded with one of its spools. When it is off, Dockside offers its own list of filaments, kept at the printer.</p></div></div>`;
}
