// The client for the real Moonraker, against a websocket on this machine
import { open, sleep, PORT as port, chosen } from './drive.mjs';
import { serve } from './fake-moonraker.mjs';
import { next } from '../app/sim/next.js';
import { relay } from './fake-go2rtc.mjs';
const PORT = +(process.env.FAKE_PORT || port(7199)), only = chosen(process.argv.slice(2)); let bad = 0;
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };
const test = async (name, query, fn, { before = () => {}, at = 'localhost', ...more } = {}) => { if (!only.mine(name)) return; const s = serve(PORT, { speed: 4, ...more }); before(s.sim); const box = { s }; const p = await open(`printer=${at}:${PORT}&${query}`); try { await fn(p, box); if (p.problems.length) throw new Error(p.problems.join()); console.log('ok    ', name); } catch (e) { bad++; console.log('FAILED', name, '\n', e.message); } await p.close(); box.s.stop(); await sleep(200); };
await test('status over the websocket', '', async (p) => { await p.see('Galaxy Black'); await p.see('T3 in printhead'); });
// --- 75: a screen that only looks says so before a button is pressed ---------
const LOOKS = 'View-only mode. This screen can’t send printer commands';
const sendsOf = (s) => { const box = { n: 0 }, call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/script|print\.|stop|restart|post|delete/.test(m)) box.n++; return call(m, a); }; return box; };
const open75 = () => `[...document.querySelectorAll('#screen [data-hold], #screen [data-slide]:not([data-off])')].filter(b=>!b.disabled&&!b.dataset.look).map(b=>b.dataset.slide||b.innerText)`;
await test('look only: nothing is sent', '', async (p, { s }) => { const sent = sendsOf(s);
  // what would send is marked, and a press says why at once: that is not the printer saying no
  eq(await p.js(`(()=>{const b=document.querySelector('#screen [data-act="light"]');return [b.dataset.look,b.getAttribute('aria-disabled'),b.disabled]})()`), ['1', 'true', false], 'marked before a press');
  await p.tap('Chamber light'); await p.see(LOOKS); eq([await p.js('dockside.s.errors.length'), (await p.text()).includes('rejected')], [0, false], 'no error of the printer'); await p.see('View only'); await p.shot('look-only');
  await p.js(`dockside.acts.estop();dockside.acts.estop()`); await p.see('can’t stop the printer'); await sleep(400);
  // every button that is held and every bar, on the pages where they are
  for (const page of ['Control', 'Care', 'Settings', 'Home']) { await p.tap(page); await sleep(300); eq(await p.js(open75()), page === 'Settings' ? ['bright'] : [], `not marked on ${page}`); }
  await p.tap('Control'); await p.gone(LOOKS, 6000);
  for (const tab of await p.js(`[...document.querySelectorAll('#screen .tabs [data-act="ctab"]')].map(b=>b.dataset.arg)`)) { await p.js(`dockside.acts.ctab(${JSON.stringify(tab)})`); await sleep(250); eq(await p.js(open75()), [], `not marked in Control, ${tab}`); }
  await p.js(`dockside.acts.ctab('air')`); await sleep(250); eq(await p.js(`document.querySelector('[data-slide="fan"]').getAttribute('aria-disabled')`), 'true', 'a bar says so too'); await p.slide('fan', .3); await p.see(LOOKS); await sleep(500);
  // looking goes on: a file with what it needs, and its start is marked
  await p.tap('Files'); await p.tap('cable_clip_4x'); await p.see('Start print'); eq(await p.js(`(()=>{const b=[...document.querySelectorAll('#screen [data-act="start"]')];return b.length>0&&b.every(x=>x.dataset.look==='1'&&x.dataset.hold)})()`), true, 'the start of a print'); await p.shot('look-only-file');
  // ... and holding it fills nothing and starts nothing: it says why
  await p.gone(LOOKS, 6000); const h = await p.find('Start print'); await p.touch(h.x, h.y, 400); eq(await p.js(`!!document.querySelector('[data-held]')`), false, 'nothing fills'); await p.touch(h.x, h.y, 760); await p.see(LOOKS); eq(s.sim.o.print_stats.state, 'standby', 'no print');
  // something that is not on the list still sends nothing, and the screen says whose word that is
  await p.js(`dockside.s.errors=[];dockside.acts.closejob()`); await p.see('View-only mode'); await p.see('No command was sent.'); eq((await p.text()).includes('rejected'), false, 'not the printer'); await p.tap('OK');
  if (sent.n) throw new Error(sent.n + ' calls got through'); if (s.sim.o.webhooks.state !== 'ready') throw new Error('stopped'); });
await test('75: buttons that are only tapped say so too: the beeper, a heater off, the sensors', '', async (p, { s }) => { const sent = sendsOf(s);
  const says = async (label) => { await p.gone(LOOKS, 6000); eq(await p.js(`(()=>{const b=[...document.querySelectorAll('#screen button')].filter(x=>x.innerText.trim()===${JSON.stringify(label)});return b.map(x=>[x.dataset.look,x.disabled])})()`), [['1', false]], `${label}: marked`); await p.tap(label); await p.see(LOOKS); eq(await p.js('dockside.s.errors.length'), 0, `${label}: no error`); };
  await p.tap('Settings'); await p.see('Beep when the printer needs you'); await says('Beep when the printer needs you'); eq(s.sim.o.indx_beeper.enabled, true, 'as it was');
  await p.js(`dockside.acts.go('care');dockside.acts.cal('sensors')`); await says('All tools empty'); await says('All tools loaded');
  if (sent.n) throw new Error(sent.n + ' calls got through'); }, { beeper: true });
await test('75: the screen\'s own settings are kept in the browser when it only looks', '', async (p, { s }) => { const sent = sendsOf(s);
  await p.js(`dockside.acts.ph24('false');dockside.acts.psleep(30)`); await sleep(300); eq([sent.n, s.sim.db.prefs?.sleep === 30], [0, false], 'nothing to the printer');
  await p.reload(); await p.see('View only'); await sleep(600); eq(await p.js('[dockside.s.prefs.h24,dockside.s.prefs.sleep]'), [false, 30], 'kept here'); eq(sent.n, 0, 'still nothing');
});
await test('75: with control nothing is marked', 'control=1', async (p) => { for (const page of ['Home', 'Control', 'Care']) { await p.tap(page); await sleep(250); eq(await p.js(`document.querySelectorAll('[data-look]').length`), 0, page); } await p.tap('Home'); await p.tap('Chamber light'); await sleep(300); eq((await p.text()).includes('only looks'), false, 'no note'); });
// --- 66: a real printer in a browser window that is not 1280 x 720 -----------
const box66 = (p) => p.js(`(()=>{const r=document.getElementById('screen').getBoundingClientRect(),d=document.documentElement,c=document.body.classList;return{k:+getComputedStyle(d).getPropertyValue('--k'),l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),live:c.contains('live'),kiosk:c.contains('kiosk'),bench:getComputedStyle(document.getElementById('bench')).display}})()`);
await test('66: a real printer in a browser is fitted to the window', 'control=1&page', async (p) => {
  let b = await box66(p); eq([b.k, b.l, b.t, b.r, b.b, b.live, b.kiosk, b.bench], [1, 0, 0, 1280, 720, true, false, 'none'], 'a window of the size of the display');
  await p.size(1024, 600); await sleep(400); b = await box66(p); eq([b.k, b.l >= 0, b.t >= 0, b.r <= 1024, b.b <= 600], [.8, true, true, true, true], '1024 x 600: all of it is in the window');
  // a press lands on what is shown, in every corner: the pages at the left, STOP, the last tool
  await p.tap('Files'); await p.see('cable_clip'); await p.tap('Home'); await p.find('Chamber light'); const stop = await p.find('STOP'); eq([stop.x < 1024, stop.y < 600], [true, true], 'STOP is in the window'); await p.tap('STOP'); await p.see('Tap again within 4 seconds'); await p.shot('fit-1024'); await sleep(3500);
  // (on a phone every page is one column as wide as the window: Control as well)
  await p.js(`dockside.acts.go('control')`); await sleep(300);
  await p.size(844, 390); await sleep(400); b = await box66(p); eq([b.r <= 844, await p.js('document.documentElement.className')], [true, 'narrow low'], 'a phone held sideways');
  await p.size(390, 844); await sleep(400); b = await box66(p); eq([b.r <= 390, await p.js('document.documentElement.className')], [true, 'narrow'], 'a phone held upright'); await p.shot('fit-upright'); await p.js(`dockside.acts.go('home')`); await sleep(300);
  await p.size(1920, 1080, false); await sleep(400); b = await box66(p); eq([b.k, b.l, b.t, b.r, b.b], [1, 320, 180, 1600, 900], 'a large window: not larger than the display, in the middle');
});
await test('66: the kiosk keeps the size of its display', 'control=1', async (p) => { await p.size(1024, 600); await sleep(400); const b = await box66(p); eq([b.k, b.l, b.t, b.r, b.b, b.kiosk, b.live], [1, 0, 0, 1280, 720, true, false], 'as it is'); });
// --- Filament DB through the printer's bridge ------------------------------
await test('Filament DB: a screen that only looks reads it, and switches nothing', '', async (p, { s }) => { const sent = sendsOf(s);
  await p.tap('Settings'); await p.see('5 spools in Filament DB'); await p.tap('Filaments'); await p.see('5 spools from Filament DB'); await p.tap('Filament DB'); await p.see('4 filaments and 5 active spools');
  eq(await p.js(`[...document.querySelectorAll('[data-act="fdbswitch"],[data-act="fdbconn"]')].map(b=>b.disabled)`), [true, true], 'switch and connection, not for this screen');
  await p.js('dockside.acts.fdbswitch()'); await p.see('View-only mode'); eq([s.sim.fdb.on, sent.n], [true, 0], 'nothing switched, nothing sent');
}, { fdb: 'on' });
await test('Filament DB: a printer without the bridge, and one without the spool of a tool', 'control=1', async (p, { s }) => {
  await p.tap('Settings'); await p.see('Add filament'); await p.tap('Filaments'); await p.see(' saved'); eq(await p.js(`!!document.querySelector('[data-act="fdbpage"]')`), false, 'no way to Filament DB');
  await p.tap('Home'); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await sleep(400);
  eq([s.sim.spoolsKept[6].name, s.sim.o.filaments.slots], ['Teal', undefined], 'kept by the screen; the printer has no place for it, and was not asked');
  eq(await p.js('dockside.s.errors.length'), 0, 'no error');
}, { fdb: 'none', slots: false });
await test('a load and a refusal, allowed to act', 'control=1', async (p) => { await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); });
// --- 65: the grams of the example list are not the stock of a real printer --
await test('65: a spool from the list has no made-up weight on a real printer', 'control=1', async (p, { s }) => {
  await p.tap('6 Empty'); await p.tap('Load'); await p.see('Teal'); const row = await p.js(`[...document.querySelectorAll('.sp')].find(b=>b.innerText.includes('Teal')).innerText`); if (/\d\s*g\b/.test(row)) throw new Error('grams in the list: ' + row);
  await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament detected'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); await sleep(300);
  const kept = s.sim.spoolsKept[6]; eq([kept.name, kept.type, 'left' in kept], ['Teal', 'PLA', false], 'what is kept'); eq(await p.js(`'left' in dockside.s.spools[6]`), false, 'on the screen');
  await p.tap('Done'); await p.tap('6 PLA'); await p.see('PLA, Teal'); if (/g left/.test(await p.js(`document.querySelector('.trow').innerText`))) throw new Error('grams on the card of the tool');
});
await test('connects again by itself', 'control=1', async (p, box) => { await p.see('Ready'); box.s.stop(); await p.see('Printer connection lost'); await sleep(2500); box.s = serve(PORT, { speed: 4 }); await p.see('Galaxy Black'); await p.gone('Printer connection lost'); });
// What the printer says of a file comes late, or not at all
const sent = [], replies = {};
const before = (sim) => { const call = sim.call.bind(sim); sent.length = 0; sim.call = async (m, a) => { if (m === 'server.files.metadata' && replies[a.filename]) await replies[a.filename](); if (/SDCARD_PRINT_FILE|PRINT_AFTER/.test(a?.script)) sent.push(/SDCARD_PRINT_FILE|PRINT_AFTER/.exec(a.script)[0]); return call(m, a); }; };
const off = (p) => p.js(`['later','start'].map(a=>document.querySelector('.acts [data-act='+a+']').disabled)`);
const anyway = async (p, f) => { await p.js(`(async()=>{dockside.set({sheet:{k:'later',file:'${f}'}});await dockside.acts.laterrun(60);dockside.acts.sheet('');await dockside.acts.start('${f}')})()`); await sleep(300); eq(sent, [], 'sent'); };
let free; replies['checker8_clean.gcode'] = () => new Promise((r) => { free = r; });
await test('a file that is still being read', 'control=1', async (p) => {
  await p.tap('Files'); await p.see('checker8_clean'); await p.tap('checker8_clean'); await p.see('Reading file…'); eq(await off(p), [true, true], 'buttons'); await p.shot('file-reading'); await anyway(p, 'checker8_clean.gcode');
  free(); await p.see('Required tool unavailable'); eq(await off(p), [true, true], 'buttons after it'); await anyway(p, 'checker8_clean.gcode');
}, { tools: 4, before });
let broken = true; for (const f of ['checker8_clean', 'cable_clip_4x']) replies[f + '.gcode'] = async () => { if (broken) throw new Error('Metadata not available'); };
await test('a file that can not be read', 'control=1', async (p) => {
  await p.tap('Files'); await p.see('checker8_clean'); await p.tap('checker8_clean'); await p.see('Couldn’t read this file'); eq(await off(p), [true, true], 'buttons'); const a = await p.audit(); eq(a, [], 'too small or cut'); await p.shot('file-unread'); await anyway(p, 'checker8_clean.gcode');
  await p.tap('Try again'); await sleep(300); await p.see('Couldn’t read this file'); broken = false; await p.tap('Try again'); await p.see('Required tool unavailable'); await p.tap('Back');
  broken = true; await p.tap('cable_clip_4x').catch(() => {}); await p.see('Couldn’t read this file'); broken = false; await p.tap('Try again'); await p.gone('Couldn’t read this file'); eq(await off(p), [false, false], 'good now'); await p.tap(/mismatch/.test(await p.text()) ? 'Print anyway' : 'Start print').catch(() => p.tap('Print anyway')); await sleep(500); eq(sent, ['SDCARD_PRINT_FILE'], 'starts');
}, { tools: 4, before });
await test('pictures of files in folders', '', async (p) => {
  const src = (f) => p.js(`(async()=>{dockside.set({view:'files',file:${JSON.stringify(f)}});await new Promise(r=>setTimeout(r,200));return document.querySelector('.thumb img')?.getAttribute('src')})()`), at = `http://localhost:${PORT}/server/files/gcodes/`;
  await p.js(`dockside.s.files=['root','parts/review','my parts/in here/a b'].map(n=>({path:n+'.gcode',modified:1,meta:{uses:[],thumbnails:[{relative_path:'.thumbs/'+n.split('/').pop()+'.png'}]}}))`);
  eq([await src('root.gcode'), await src('parts/review.gcode'), await src('my parts/in here/a b.gcode')], [`${at}.thumbs/root.png?v=1-0`, `${at}parts/.thumbs/review.png?v=1-0`, `${at}my%20parts/in%20here/.thumbs/a%20b.png?v=1-0`], 'where they are, and of which version of the file');
});
// --- 63: whether the plate is clear, when the printer does not say or keep it
const db = {}, dbx = (sim) => { const call = sim.call.bind(sim); db.get = db.post = false; sim.call = async (m, a) => { if (/^plate(\.|$)/.test(a?.key) && ((m === 'server.database.get_item' && db.get) || (m === 'server.database.post_item' && db.post))) throw new Error('Timeout waiting for the database'); return call(m, a); }; };
// (without its mark: which start of Klipper and how many prints, see plate.js)
// (and in one order: every field is written by itself)
const bare = (o) => { if (!o) return o; const { mark, ...x } = o; return Object.fromEntries(Object.entries(x).sort()); };
const plate = async (p) => bare(await p.js('dockside.s.plate')), file = async (p) => { await p.js(`dockside.acts.go('files')`); await p.tap('m600_test, 9 min'); }, start = (p) => p.js(`document.querySelector('.acts [data-act=start]').disabled`);
// (homed, so that nobody has to look first whether the head was left in a dock: that is noted with the plate)
const homed = (sim) => { sim.o.toolhead.homed_axes = 'xyz'; };
// (whether the screws of the docks are tight can't be read either: somebody has looked at them here)
const looked378 = (p) => p.js('dockside.acts.loosened();0');
await test('63: a plate state that can not be read is not a clear plate', 'control=1', async (p, { s }) => {
  await p.see('Ready'); eq(await plate(p), { clear: false, job: null, unread: true }, 'not read'); await looked378(p); await file(p); await p.see('Is the plate clear?'); await p.see('Plate status unavailable'); eq(await start(p), true, 'Start print');
  await p.js(`dockside.acts.start('m600_test.gcode')`); await sleep(300); eq(s.sim.o.print_stats.state, 'standby', 'nothing starts'); await p.shot('plate-unread');
  // the next try reads it: a print was left there
  db.get = false; await sleep(3800); eq(await plate(p), { clear: false, job: null }, 'what was kept'); await p.see('Previous print removed'); eq(await start(p), true, 'Start print, still');
  await p.tap('Plate is clear'); await p.find('Start print'); await sleep(200); eq(bare(s.sim.db.plate), { clear: true, job: null }, 'kept'); eq(typeof s.sim.db.plate.mark?.id, 'string', 'kept with its mark');
}, { before: (sim) => { dbx(sim); db.get = true; homed(sim); sim.db.plate = { clear: false, job: null }; } });
await test('63: somebody says that the plate is clear while it can not be read', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await looked378(p); await file(p); await p.see('Plate status unavailable'); await sleep(1800); await p.tap('Plate is clear'); await p.find('Start print'); await sleep(200);
  eq(await plate(p), { clear: true, job: null }, 'on the screen'); eq(bare(s.sim.db.plate), { clear: true, job: null }, 'kept, and nothing of "not read" with it');
}, { before: (sim) => { dbx(sim); db.get = true; homed(sim); } });
await test('63: a delayed print stays with the printer while the plate state can not be read', 'control=1', async (p, { s }) => {
  const set = () => s.sim.o['gcode_macro PRINT_AFTER'].file;
  await p.see('Ready'); await s.sim.script('PRINT_AFTER FILE="m600_test.gcode" HOURS=1'); await sleep(900); eq([(await plate(p)).unread, set()], [true, 'm600_test.gcode'], 'not taken back');
  db.get = false; await sleep(3800); eq([await plate(p), set()], [{ clear: true, job: null }, 'm600_test.gcode'], 'read: the plate is clear, and it stays');
}, { before: (sim) => { dbx(sim); db.get = true; } });
await test('63: nothing kept yet is no clear plate', 'control=1', async (p) => { await p.see('Ready'); eq(await plate(p), {}, 'a new printer'); await file(p); await p.see('Is the plate clear?'); eq(await start(p), true, 'Start print'); }, { before: (sim) => { dbx(sim); delete sim.db.plate; } });
await test('63: a full plate that the printer did not keep is full after a reload', 'control=1', async (p, { s }) => {
  const note = () => p.js(`localStorage.getItem('dockside.plate.full localhost:${PORT}')`);
  await p.see('Ready'); s.sim.scenarios.print(); await p.see('Printing'); await sleep(400); eq([s.sim.db.plate, await note()], [undefined, '1'], 'not kept by the printer, noted in the browser');
  // over and closed: nothing at the printer says any more that a print ran
  await s.sim.script('CANCEL_PRINT'); await p.see('Canceled'); await sleep(900); await p.tap('Close'); await p.see('Print a file'); eq(s.sim.o.print_stats.state, 'standby', 'closed');
  await p.reload(); await p.see('Print a file'); await sleep(500); eq((await plate(p)).clear, false, 'after the reload'); await file(p); await p.see('Is the plate clear?'); eq(await start(p), true, 'Start print');
  // the printer keeps things again: it is told without anybody asking
  db.post = false; await sleep(3800); eq([s.sim.db.plate?.clear, await note()], [false, null], 'kept at the next try');
  await p.tap('Plate is clear'); await p.find('Start print'); await sleep(200); eq(s.sim.db.plate.clear, true, 'said to be clear');
}, { before: (sim) => { dbx(sim); db.post = true; delete sim.db.plate; } });
// --- 45, 47 and 52: what goes out when the printer is not heard -----------
const note = (sim, box) => { const call = sim.call.bind(sim); box.calls = []; box.fail = []; box.hold = []; sim.call = async (m, a) => { const t = a?.script || m; box.calls.push(t); const x = box.fail.find(([r]) => r.test(t)); if (box.hold.some((r) => r.test(t))) await new Promise(() => {}); if (x) throw new Error(x[1]); return call(m, a); }; };
const was = {}, lost = (s) => { const tc = s.sim.o.indx_toolchanger; s.sim.hold(-1); tc.notice = 'The head lost the nozzle of T3'; };
await test('45: STOP in look only, with a fault', '', async (p, { s }) => {
  await p.see('View only'); await p.see('STOP disabled'); eq(await p.js(`[document.querySelector('.stop').disabled,document.querySelector('.stop').getAttribute('aria-label')]`), [true, 'View-only mode. Emergency stop is unavailable on this screen.'], 'STOP'); lost(s); await p.see('fell off the head'); await p.see('View only'); await p.ready('Pick up T'); await p.shot('look-only-fault'); const b = await p.js(`(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('.stop').getBoundingClientRect())`); await p.touch(...b); await p.touch(...b); await sleep(300); eq(/AGAIN|Tap STOP/.test(await p.text()), false, 'armed'); eq(was.calls.filter((c) => /stop/.test(c)), [], 'sent'); s.stop(); await p.see('Printer connection lost'); await p.see('STOP disabled');
}, { before: (sim) => note(sim, was) });
await test('45: STOP that does not get through', 'control=1', async (p, { s }) => {
  const stops = () => was.calls.filter((c) => /emergency_stop/.test(c)).length; lost(s); await p.see('fell off the head'); was.fail.push([/emergency_stop/, 'Klippy Host not connected']); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Couldn’t send STOP'); await p.see('Klippy Host not connected'); await p.shot('stop-failed'); eq(stops(), 1, 'sent');
  was.fail.length = 0; was.hold.push(/emergency_stop/); await p.tap('Retry STOP'); await p.see('STOP sent'); await p.see('Emergency stop unconfirmed'); await p.shot('stop-late'); eq(stops(), 2, 'sent'); await p.tap('Close'); await p.see('fell off the head'); was.hold.length = 0; await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); eq([stops(), s.sim.o.webhooks.state], [3, 'shutdown'], 'stopped');
}, { before: (sim) => note(sim, was) });
await test('47: after a lost connection nothing goes out before the state is known', 'control=1', async (p, box) => {
  const sent = () => was.calls.filter((c) => /M84|SCREEN|print\.|M10/.test(c)), again = (fn) => { box.s = serve(PORT, { speed: 4 }); note(box.s.sim, was); box.s.sim.scenarios.print(); fn(); };
  await p.see('Ready'); await p.tap('Control'); await p.find('Motors off'); box.s.stop(); await p.see('Printer connection lost'); await sleep(300); again(() => was.fail.push([/subscribe/, 'Timeout waiting for Klippy']));
  await p.see('Checking printer status'); await p.see('Timeout waiting for Klippy'); await p.shot('asking'); box.s.sim.respond('// something'); await sleep(300); await p.see('Checking printer status'); await p.js(`dockside.acts.motors();dockside.acts.home();dockside.acts.pause();dockside.acts['slide-fan'](50)`); await sleep(300); eq([sent(), box.s.sim.o.toolhead.homed_axes], [[], 'xyz'], 'sent'); await p.find('STOP');
  await p.tap('Last readings'); await p.see('Waiting for printer status'); await p.see('may be out of date'); await p.tap('Back'); const tries = was.calls.filter((c) => /subscribe/.test(c)).length; await sleep(2300); if (was.calls.filter((c) => /subscribe/.test(c)).length <= tries) throw new Error('It does not ask again');
  was.fail.length = 0; await p.see('disabled during a print', 8000); await p.js(`dockside.acts.go('home')`); await p.see('Printing');
  // one that takes its time, and STOP meanwhile
  box.s.stop(); await p.see('Printer connection lost'); await sleep(300); again(() => was.hold.push(/subscribe/)); await p.see('Checking printer status', 12000); await sleep(500); await p.js('dockside.acts.motors()'); await sleep(200); eq(sent(), [], 'while it waits'); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('Emergency stop activated'); eq(box.s.sim.o.webhooks.state, 'shutdown', 'stopped');
}, { before: (sim) => note(sim, was) });
await test('52: one version, to the printer and on the screen', '', async (p) => {
  await p.tap('Settings'); await p.tap('About and messages'); await p.see('Moonraker'); eq(await p.js(`[...document.querySelectorAll('.ver div')].find(d=>d.innerText.startsWith('Dockside')).querySelector('dd').innerText`), was.version, 'version'); if (!/^\d+\.\d+/.test(was.version)) throw new Error(was.version);
}, { before: (sim) => { const call = sim.call.bind(sim); sim.call = (m, a) => { if (m === 'server.connection.identify') was.version = a.version; return call(m, a); }; } });
// --- 69: two screens at one printer, and the spool of a filament change ------
// (what each of them writes into the printer's database, in its order)
const writes = (s) => { const list = [], call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { const n = /^tool_spools\.(\d+)/.exec(a?.key)?.[1]; if (n && /post_item/.test(m) && a.value.spool) list.push({ [n]: a.value.spool }); else if (n && /(post|delete)_item/.test(m) && !list.at(-1)?.[n]) list.push({ [n]: null }); return call(m, a); }; return list; };
const answers = async (p) => { await p.see('Filament detected'); await p.tap('Continue'); await p.see('Is only the new color'); await sleep(550); await p.tap('Resume print'); await p.see('Printing'); };
await test('69: a spool named at one screen is not taken away by another', 'control=1', async (p, { s }) => {
  const q = await open(`printer=localhost:${PORT}&control=1`);
  try {
    s.sim.scenarios.print(); await p.see('Printing'); await q.see('Printing'); const n = s.sim.o.indx_toolchanger.tool, was = s.sim.spoolsKept[n], type = s.sim.o.filaments.loaded[n], sent = writes(s);
    eq([!!was.name, await q.js(`dockside.s.spools[${n}].name`)], [true, was.name], 'the spool before');
    // led from elsewhere.  The old filament comes out: both say that its spool is gone, and nothing else
    s.sim.script('M600').catch(() => {}); await p.see('55 mm back'); await q.see('55 mm back'); await sleep(400);
    eq([s.sim.spoolsKept[n], sent.length > 0, sent.every((l) => l[n] === null)], [null, true, true], 'gone when it came out'); eq(await q.js(`dockside.s.spools[${n}]`), null, 'at the other screen'); eq(s.sim.spoolsKept.filter(Boolean).length, s.sim.o.filaments.loaded.filter((x) => x && x !== '---').length - 1, 'the other tools keep theirs');
    // one screen names the new spool, the other answers the printer's questions and names nothing
    const other = await p.js(`(async()=>{const {LIBRARY}=await import('./library.js');return LIBRARY.find(x=>x.type==='${type}'&&x.name!==${JSON.stringify(was.name)}).name})()`);
    await p.tap('Which spool are you loading?'); await p.tap(other); await p.see('New spool'); const before = sent.length;
    await answers(q); await p.see('Printing'); await sleep(1800);
    eq(s.sim.spoolsKept[n]?.name, other, 'kept'); eq(sent.slice(before).map((l) => l[n]?.name ?? null), [other], 'one write at the end, of the screen with the answer');
    eq([await p.js(`dockside.s.spools[${n}].name`), await q.js(`dockside.s.spools[${n}]?.name`)], [other, other], 'on both screens');
    // nobody names one: it stays unknown, and no screen writes at the end
    s.sim.script('M600').catch(() => {}); await p.see('55 mm back'); await sleep(400); const then = sent.length; await answers(p); await q.see('Printing'); await sleep(1500);
    eq([s.sim.spoolsKept[n], sent.length - then], [null, 0], 'not said'); eq(await q.js(`dockside.s.spools[${n}]`), null, 'not said, at the other screen');
    if (q.problems.length) throw new Error(q.problems.join());
  } finally { await q.close(); }
});
await test('69: the same kind again, in a change that was led from elsewhere', 'control=1', async (p, { s }) => {
  s.sim.scenarios.print(); await p.see('Printing'); const n = s.sim.o.indx_toolchanger.tool, was = { ...s.sim.spoolsKept[n] };
  s.sim.script('M600').catch(() => {}); await p.see('55 mm back'); await sleep(300); eq(s.sim.spoolsKept[n], null, 'gone when it came out');
  await p.tap('Which spool are you loading?'); await p.see(was.name); await p.tap('Same filament, new spool'); await p.see('New spool'); await p.see(was.name); await answers(p); await sleep(400);
  eq([s.sim.spoolsKept[n].name, s.sim.spoolsKept[n].color, 'left' in s.sim.spoolsKept[n]], [was.name, was.color, false], 'its colour again');
});
await test('69: a screen that only looks writes nothing, and reads what the other one said', '', async (p, { s }) => {
  const q = await open(`printer=localhost:${PORT}&control=1`);
  try {
    s.sim.scenarios.print(); await p.see('Printing'); await q.see('Printing'); const n = s.sim.o.indx_toolchanger.tool, type = s.sim.o.filaments.loaded[n], was = s.sim.spoolsKept[n];
    s.sim.script('M600').catch(() => {}); await p.see('55 mm back'); await q.see('55 mm back'); await sleep(400); eq(await p.js(`dockside.s.spools[${n}]`), null, 'gone here too');
    const other = await q.js(`(async()=>{const {LIBRARY}=await import('./library.js');return LIBRARY.find(x=>x.type==='${type}'&&x.name!==${JSON.stringify(was.name)}).name})()`);
    await q.tap('Which spool are you loading?'); await q.tap(other); await answers(q); await p.see('Printing'); await sleep(1800); eq([s.sim.spoolsKept[n].name, await p.js(`dockside.s.spools[${n}]?.name`)], [other, other], 'read');
    if (q.problems.length) throw new Error(q.problems.join());
  } finally { await q.close(); }
});
// --- 130, 131: two screens that may both write, and the spools of the tools -----
const two = async (p, s, fn) => { const q = await open(`printer=localhost:${PORT}&control=1`); try { await q.see('Ready', 20000); await fn(q); if (q.problems.length) throw new Error(q.problems.join()); } finally { await q.close(); } };
// --- 157, 158: two screens and one delayed print --------------------------------
const cmds = (s) => { const out = [], call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/PRINT_AFTER/.test(a?.script)) out.push(a.script.split('\n')[0]); return call(m, a); }; return out; };
const timer = (s) => s.sim.o['gcode_macro PRINT_AFTER'], CLIP = 'cable_clip_4x.gcode', inHour = async (w) => { await w.js(`dockside.acts.go('files')`); await w.tap('cable_clip_4x'); await w.tap('Start later'); await w.tap('1 h'); await w.see('is scheduled'); };
// (set at one screen, and then another print ran: it waits for the plate at both)
// (the file that was canceled is one for both of them: it is closed once, at either)
const waits158 = async (p, q, s, closer = q, then = null) => { await inHour(q); await p.see('is scheduled'); await then?.(); s.sim.scenarios.print(); await q.see('Printing'); await s.sim.script('CANCEL_PRINT'); for (const w of [p, q]) { await w.see('Canceled'); } await sleep(900); await closer.tap('Close'); for (const w of [p, q]) await w.see('needs a clear plate'); await sleep(500); eq([timer(s).file, s.sim.db.plate.wait?.file], ['', CLIP], 'it waits'); };
await test('158: a delayed print that was canceled at one screen does not come back from the other', 'control=1', async (p, { s }) => {
  const sent = cmds(s), q = await open(`printer=localhost:${PORT}&control=1`);
  try { await q.see('Ready', 20000); await waits158(p, q, s); await q.tap('Cancel'); await q.gone('needs a clear plate'); await sleep(300); eq([s.sim.db.plate.wait, timer(s).file], [null, ''], 'canceled'); } finally { await q.close(); }
  sent.length = 0; await p.see('needs a clear plate'); await p.tap('Plate is clear'); await p.see('Another screen already canceled'); await p.shot('two-canceled'); await sleep(800); eq([timer(s).file, s.sim.db.plate.wait, s.sim.db.plate.clear, sent.filter((x) => /FILE/.test(x))], ['', null, true, []], 'it stays canceled, and the plate is clear'); await p.gone('needs a clear plate');
});
await test('158: a plate that was confirmed at one screen is clear at the other, and the print stays set', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const sent = cmds(s); await waits158(p, q, s); sent.length = 0; await q.tap('Plate is clear'); await q.see('is scheduled'); await p.see('is scheduled'); await sleep(2500);
  eq([timer(s).file, s.sim.db.plate.wait, s.sim.db.plate.due?.file, s.sim.db.plate.clear, sent.filter((x) => /CANCEL/.test(x))], [CLIP, null, CLIP, true, []], 'set, and not taken back'); await p.see(/for \d+:\d\d/); await p.shot('two-confirmed');
  // the other screen can cancel it, by its number
  await p.tap('Cancel'); await q.gone('is scheduled'); eq([timer(s).file, sent.at(-1)], ['', `PRINT_AFTER CANCEL=1 ID=${timer(s).id}`], 'canceled');
}));
// 212: one of them draws later, and hears that the timer is gone before it has seen why
for (const [name, slow, at] of [['the one that set it', 1, 0], ['the other one', 0, 1], ['the one that is closed at', 0, 0]]) await test(`212: a delayed print that one screen takes back waits at both: ${name} is late`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const late = () => [p, q][slow].js(`(()=>{const own=window.setTimeout.bind(window);window.setTimeout=(f,ms=0,...a)=>own(f,ms<=250?ms+1000:ms,...a)})()`); await waits158(p, q, s, [p, q][at], late); const sent = cmds(s), id = s.sim.db.plate.wait.id;
  eq(await Promise.all([p, q].map((w) => w.js('[dockside.s.plate.wait?.id,dockside.s.plate.due??null]'))), [[id, null], [id, null]], 'both know that it waits'); await sleep(1500); eq([timer(s).file, sent], ['', []], 'and nothing is set by that');
  // canceled at one of them: the other one does not go on offering it
  await p.tap('Cancel'); await q.gone('needs a clear plate', 40000); eq([timer(s).file, s.sim.db.plate.wait], ['', null], 'canceled for both');
}));
await test('212: a timer that somebody has canceled is not one that waits', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await inHour(q); await p.see('is scheduled'); await s.sim.script('PRINT_AFTER CANCEL=1'); for (const w of [p, q]) await w.gone('is scheduled'); await sleep(4000); for (const w of [p, q]) eq((await w.text()).includes('needs a clear plate'), false, 'it is over'); eq([timer(s).file, s.sim.db.plate.wait ?? null], ['', null], 'nothing is set again');
}));
await test('158: both screens say at once that the plate is clear', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await waits158(p, q, s); await Promise.all([p, q].map((w) => w.js('void dockside.acts.plateok()'))); await p.see('is scheduled'); await q.see('is scheduled'); await sleep(2500);
  eq([timer(s).file, s.sim.db.plate.wait, s.sim.db.plate.due?.file, s.sim.db.plate.due?.id === timer(s).id], [CLIP, null, CLIP, true], 'one of them is left, and it is noted');
}));
await test('158: a job that another screen has set again for another time is shown before it is confirmed', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await waits158(p, q, s); const sent = cmds(s); s.sim.db.plate.wait = { ...s.sim.db.plate.wait, at: s.sim.db.plate.wait.at + 36e5 }; await p.tap('Plate is clear'); await p.see('was changed on another screen'); await sleep(300); eq([timer(s).file, sent.filter((x) => /FILE/.test(x)), await p.js('dockside.s.plate.wait.at') === s.sim.db.plate.wait.at], ['', [], true], 'not set, and shown as it is now');
}));
await test('158: a cancellation that is answered late leaves what another screen has set since', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  // (the printer has canceled it, and the first screen hears of that only when the other one has set the next)
  const call = s.sim.call; let free = null; s.sim.call = async (m, a) => { const r = await call.call(s.sim, m, a); if (free === 0 && /CANCEL=1/.test(a?.script)) await new Promise((f) => { free = f; }); return r; };
  for (const how of ['by hand', 'as the file was replaced']) {
    await inHour(p); await q.see('is scheduled'); await sleep(2500); const was = timer(s).id; free = 0;
    if (how === 'by hand') await p.tap('Cancel'); else s.sim.edit(CLIP, { referenced_tools: [7] });
    for (let i = 0; i < 60 && typeof free !== 'function'; i++) await sleep(100); eq(timer(s).file, '', `${how}: canceled`); const go = free; free = null; await sleep(1200);
    // (a file that was replaced is noticed at both at once: the one that waits for its answer, and the other one)
    const [a, b] = (await p.js('dockside.s.running')) ? [p, q] : [q, p];
    await b.js(`dockside.s.errors=[];dockside.set({sheet:null})`); await inHour(b); await sleep(500); const next = s.sim.db.plate.due; eq([next.id === timer(s).id, next.id > was], [true, true], `${how}: the next one is noted`);
    go(); await sleep(1500); eq([timer(s).file, s.sim.db.plate.due], [CLIP, next], `${how}: and stays noted`); eq(await a.js('dockside.s.plate.due'), next, `${how}: here too`); await a.js(`dockside.s.errors=[];dockside.set({sheet:null});dockside.acts.go('home')`); await a.see(/for \d+:\d\d/);
    // so a file that is replaced now is noticed
    s.sim.edit(CLIP, { referenced_tools: [how === 'by hand' ? 6 : 5] }); for (let i = 0; i < 60 && timer(s).file; i++) await sleep(100); await sleep(600); eq(timer(s).file, '', `${how}: noticed`); for (const w of [p, q]) await w.see('was canceled'); for (const w of [p, q]) await w.js(`dockside.s.errors=[];dockside.set({sheet:null});dockside.acts.go('home')`); await sleep(500);
  }
}));
await test('158: a print that is set, and answered late, is not taken for the one that another screen has set since', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const call = s.sim.call; let free = null; s.sim.call = async (m, a) => { const r = await call.call(s.sim, m, a); if (free === 0 && /PRINT_AFTER FILE/.test(a?.script)) await new Promise((f) => { free = f; }); return r; };
  const late = async () => { free = 0; await p.js(`dockside.acts.go('files')`); await p.tap('cable_clip_4x'); await p.tap('Start later'); await p.tap('1 h'); for (let i = 0; i < 60 && typeof free !== 'function'; i++) await sleep(100); await q.see('is scheduled'); await sleep(300); await q.tap('Cancel'); await q.gone('is scheduled'); await sleep(300); const go = free; free = null; return go; };
  // the other screen cancels it, looks at the new version of the file and sets that one
  let go = await late(); s.sim.edit(CLIP, { referenced_tools: [7] }); await sleep(1200); await inHour(q); await sleep(500); const next = s.sim.db.plate.due, id = timer(s).id; eq(next.id, id, 'noted'); go(); await p.see('was changed on another screen'); await sleep(3000);
  eq([timer(s).file, timer(s).id, s.sim.db.plate.due], [CLIP, id, next], 'it stays, with its own note'); eq([await p.js('dockside.s.plate.due'), await q.js('dockside.s.plate.due')], [next, next], 'at both'); eq(await p.js('dockside.s.errors.length'), 0, 'nothing is reported as replaced'); await q.tap('Cancel'); await p.gone('is scheduled'); await sleep(300);
  // ... or only cancels it
  go = await late(); go(); await p.see('The scheduled print was canceled'); await sleep(1000); eq([timer(s).file, s.sim.db.plate.due ?? null, await p.js('dockside.s.plate.due??null')], ['', null, null], 'nothing is noted of it');
  // (and the usual way has the number of its own)
  await inHour(p); await sleep(400); eq(s.sim.db.plate.due.id, timer(s).id, 'its own');
}));
// --- 196: a question that nobody waits for any more is forgotten (without a page: only the client and what the screens read, with a clock that runs 50 times as fast)
if (only.mine('196: a question without an answer keeps no place')) {
  const { Moonraker } = await import('../app/api/moonraker.js'), { connect, s: state } = await import('../app/store.js'), { SimPrinter } = await import('../app/sim/printer.js');
  const own = { WebSocket, setTimeout }, sim = new SimPrinter({}), asked = []; sim.up = true;
  globalThis.setTimeout = (f, ms, ...a) => own.setTimeout(f, ms / 50, ...a);
  globalThis.WebSocket = class { constructor() { this.readyState = 1; own.setTimeout(() => this.onopen(), 1); } send(text) { const { id, method, params } = JSON.parse(text); if (method === 'printer.gcode.help' && asked.push(id) < 6) return; sim.call(method, params).then((result) => ({ result }), (e) => ({ error: { code: e.code, message: e.message } })).then((x) => this.onmessage({ data: JSON.stringify({ jsonrpc: '2.0', id, ...x }) })); } };
  try {
    const client = new Moonraker('nowhere', { control: true }), names = () => [...client.pending.keys()]; let most = 0; connect(client); globalThis.WebSocket = own.WebSocket;
    const till = async (f, ms = 6000) => { for (const end = Date.now() + ms; !f() && Date.now() < end;) { most = Math.max(most, state.synced && asked.length > 1 ? client.pending.size : 0); await new Promise((r) => own.setTimeout(r, 5)); } if (!f()) throw new Error('not in time: ' + f); };
    await till(() => asked.length === 5); eq([most, names().filter((id) => id < asked.at(-1))], [1, []], 'only the question that is waited for'); const [first] = asked; client.receive({ id: first, result: { OLD: '' } }); await new Promise((r) => own.setTimeout(r, 20)); eq(state.cmds, null, 'an answer that comes after all is nobody\'s');
    // (a command can take minutes, and is waited for)
    let done = false; const run = sim.call.bind(sim); sim.call = (m, q) => (m === 'printer.gcode.script' ? new Promise((r) => own.setTimeout(() => r('ok'), 900)) : run(m, q)); client.call('printer.gcode.script', { script: 'G28' }).then(() => { done = true; }); await till(() => state.cmds); eq([!!state.cmds.has('G28') || state.cmds.size > 0, done], [true, false], 'the sixth is answered'); await till(() => done); eq(names(), [], 'nothing is left');
    console.log('ok     196: a question without an answer keeps no place');
  } catch (e) { bad++; console.log('FAILED 196: a question without an answer keeps no place \n', e.message); }
  Object.assign(globalThis, own);
}
await test('192: a screen that has just been opened sees that the tools of the file are other ones', 'control=1', async (p, { s }) => {
  const meta = await s.sim.call('server.files.metadata', { filename: CLIP });   // (the files are the same ones for all tests here)
  try {
    await inHour(p); await sleep(700); s.sim.edit(CLIP, { referenced_tools: [7], filament_type: 'ASA' }, false); await sleep(400); eq(timer(s).file, CLIP, 'nobody has said it');
    await two(p, s, async (q) => { await q.see('was canceled', 9000); for (const end = Date.now() + 3000; s.sim.db.plate.due && Date.now() < end; ) await sleep(50); eq([timer(s).file, s.sim.db.plate.due ?? null], ['', null], 'canceled');   // (the note of it goes right after that)
    await p.gone('is scheduled'); });
  } finally { s.sim.edit(CLIP, meta, false); }
});
await test('157: a note that comes late, or can not be read at first, is still learned at the other screen', 'control=1', async (p, { s }) => {
  const call = s.sim.call; let how = ''; s.sim.call = async (m, a) => {
    if (how === 'late' && /post_item/.test(m) && a.key === 'plate.due' && a.value) await sleep(3500);
    if (how === 'unread' && /get_item/.test(m) && a.key === 'plate') { how = ''; throw new Error('Not now'); } return call.call(s.sim, m, a); };
  for (const x of ['late', 'unread']) {
    // set at one screen that is gone by then
    const r = await open(`printer=localhost:${PORT}&control=1`); try { await r.see('Ready', 20000); if (x === 'late') how = x; await inHour(r); how = x; await p.see('is scheduled'); await sleep(4200); } finally { await r.close(); }
    const due = s.sim.db.plate.due; eq(due?.id, timer(s).id, `${x}: noted`); await p.see(/for \d+:\d\d/, 8000); how = ''; eq(await p.js('dockside.s.plate.due'), due, `${x}: known here`);
    s.sim.edit(CLIP, { referenced_tools: [x === 'late' ? 7 : 6] }); await p.see('was canceled'); eq(timer(s).file, '', `${x}: and canceled when the file is replaced`); await p.tap('OK'); await sleep(500);
  }
  // one that nobody notes is asked for less and less often, and not any more when it is gone
  let reads = 0; const was = s.sim.call; s.sim.call = (m, a) => { if (/get_item/.test(m) && a.key === 'plate') reads++; return was(m, a); }; await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); await p.see('is scheduled'); await sleep(11500); eq(reads, 3, 'after 1.5, 4.5 and 10.5 s'); await p.tap('Cancel'); await p.gone('is scheduled'); await sleep(400); reads = 0; await sleep(13000); eq(reads, 0, 'none any more');
});
await test('157: whoever sees that the file was replaced cancels that print, and no other one', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  // set at one screen that is gone by then
  const r = await open(`printer=localhost:${PORT}&control=1`); try { await r.see('Ready', 20000); await inHour(r); await sleep(300); } finally { await r.close(); }
  await p.see('is scheduled'); await sleep(2500); const sent = cmds(s), was = timer(s).id; s.sim.edit(CLIP, { referenced_tools: [7] });
  // (either of them can be the first, and both say it)
  for (const x of [p, q]) await x.see('was canceled'); eq([timer(s).file, new Set(sent).size, sent[0]], ['', 1, `PRINT_AFTER CANCEL=1 ID=${was}`], 'canceled'); for (const x of [p, q]) { await x.tap('OK'); await x.see('Print a file'); }
  // canceled at the other screen and another file set: the first file changes, and this one stays
  await inHour(p); await sleep(300); await q.tap('Cancel'); await q.gone('is scheduled'); await q.js(`dockside.acts.go('files')`); await q.tap('m600_test, 9 min'); await q.tap('Start later'); await q.tap('1 h'); await p.see(/m600_test\s+is scheduled/); sent.length = 0; s.sim.edit(CLIP, { referenced_tools: [6] }); await sleep(1500); eq([timer(s).file, sent], ['m600_test.gcode', []], 'another file');
  // ... and the same file, set at the other screen as it is now
  await q.tap('Home'); await q.tap('Cancel'); await q.gone('is scheduled'); await inHour(q); await sleep(1500); eq([timer(s).file, s.sim.db.plate.due?.id === timer(s).id], [CLIP, true], 'the same file, looked at');
}));
await test('130: a load is named by the screen where it was chosen, whoever is faster', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const say = async (who, n = 6) => { await who.see(`into tool ${n}`, 20000); await sleep(900); await who.ready('Continue'); await who.tap('Continue'); await who.see('Did filament', 20000); await sleep(700); await who.tap('Yes'); };
  for (const [what, slow] of [['the other screen writes last', q], ['the other screen writes first', p]]) {
    // (what one of the two writes comes late to the database)
    const call = s.sim.call; let ends = false; s.sim.call = async (m, a) => { if (ends && /post_item/.test(m) && /^tool_spools/.test(a.key) && (slow === p) === !!a.value.spool) await sleep(900); return call.call(s.sim, m, a); }; const end = s.sim._LOAD_FILAMENT_DONE; s.sim._LOAD_FILAMENT_DONE = function (...x) { ends = true; return end.apply(this, x); };
    s.sim.o.filaments.loaded[6] = '---'; s.sim.o.indx_filament_sensors.filament_detected[6] = false; await sleep(500);
    await p.js(`dockside.set({flow:null});dockside.ui.sel=new Set([6]);dockside.acts.pick('load')`); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6'); await say(p); await p.see('Tool 6 is loaded', 20000); await sleep(2200);
    eq([s.sim.spoolsKept[6]?.name, await p.js('dockside.s.spools[6]?.name'), await q.js('dockside.s.spools[6]?.name'), s.sim.o.filaments.slots[6].name], ['Teal', 'Teal', 'Teal', 'Teal'], what); s.sim.call = call; delete s.sim._LOAD_FILAMENT_DONE; await p.js('dockside.set({flow:null})'); await q.js('dockside.set({flow:null})');
  }
  // one that nobody names, led from elsewhere, into a tool that had one: it is not known then, at no screen
  s.sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PLA').catch(() => {}); await say(q, 1); await sleep(2500); eq([s.sim.spoolsKept[1], await p.js('dockside.s.spools[1]'), await q.js('dockside.s.spools[1]')], [null, null, null], 'nobody named it');
}));
// (p only looks and writes nothing: nobody else says that the old spool is gone.  STOP is there before the page knows anything of the
// printer.  On a slow computer the load was over by then, and a page that comes after it has seen no load)
await test('130: a screen that comes in the middle of a load forgets the old spool too', '', async (p, { s }) => {
  const sim = s.sim, run = (x) => { sim.script(x).catch(() => {}); }, till = async (fn, what) => { for (const end = Date.now() + 25000; !fn(); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); }, lf = () => sim.o['gcode_macro LOAD_FILAMENT'];
  const old = { type: 'PLA', name: 'Old Red', vendor: 'Example', color: '#aa0000', left: 500 }, begin = async () => { sim.keepSpool(1, { ...old }); sim.o.filaments.slots[1] = { material: 'PLA', vendor: 'Example', name: 'Old Red', color: '#aa0000', filament_id: null, spool_id: null }; await sleep(400); run('LOAD_FILAMENT TOOL=1 FILAMENT=PLA'); await till(() => lf().waiting && sim.o.indx_filament_sensors.filament_detected[1], 'the question'); };
  const feed = () => run('_LOAD_FILAMENT_RUN'), checks = () => till(() => lf().check, 'fed'), done = async () => { await checks(); run('_LOAD_FILAMENT_DONE'); await till(() => !lf().check, 'done'); await sleep(3500); };
  const knows = async (q) => { await q.see('STOP', 20000); for (const end = Date.now() + 20000; !await q.js('!!window.dockside?.s.synced').catch(() => false); await sleep(50)) if (Date.now() > end) throw new Error('Never: the page has read the printer'); };
  const come = async (what, fn) => { const q = await open(`printer=localhost:${PORT}&control=1&busy=1`); try { await knows(q); await fn(q); eq([sim.spoolsKept[1], await q.js('dockside.s.spools[1]')], [null, null], what); if (q.problems.length) throw new Error(q.problems.join()); } finally { await q.close(); } };
  await begin(); await come('at the first question', async () => { await sleep(600); feed(); await done(); });
  await begin(); feed(); await sleep(300); await come('while it is fed', done);
  await begin(); feed(); await sleep(300); lf().active = true; await come('while it is fed, and the printer says that a load runs', async () => { await checks(); lf().active = false; await done(); });
  await begin(); feed(); await checks(); await come('at the second question', done);
  // the kept spools can not be read at first, and the load goes on
  const call = sim.call; let no = 0; sim.call = async (m, a) => { if (m === 'server.database.get_item' && a.key === 'tool_spools' && no-- > 0) throw { code: 500, message: 'busy' }; return call.call(sim, m, a); };
  await begin(); no = 1; await come('and the kept spools are read later', async (q) => { await till(() => no < 1, 'the first reading is refused'); feed(); await sleep(3500); await done(); }); sim.call = call;
  // one that was named already is not forgotten
  await begin(); feed(); await checks(); run('_LOAD_FILAMENT_DONE'); await till(() => !lf().check, 'done'); await sleep(1200); const q = await open(`printer=localhost:${PORT}&control=1&busy=1`);
  try { await knows(q); await sleep(1500); await q.js(`dockside.setSpool(1,{type:'PLA',name:'Named',color:'#00aa00'})`); await sleep(1200); await q.js('location.reload()'); await sleep(500); await knows(q); await sleep(1500); eq([sim.spoolsKept[1]?.name, await q.js('dockside.s.spools[1]?.name')], ['Named', 'Named'], 'after a load that is over'); } finally { await q.close(); }
});
// (the hand at the tool is the test's: the simulated one pulls out and pushes in by the clock, and which of the two is over when
// the second screen has come would be for the computer to say)
// (nothing in the printer tells that a tool was named: what is to be forgotten holds until it is saved, and is older than what it finds later)
await test('130: a printer that keeps no names, and a database that takes nothing until the load is over', 'control=1', async (p, { s }) => {
  const sim = s.sim, run = (x) => { sim.script(x).catch(() => {}); }, till = async (fn, what) => { for (const end = Date.now() + 25000; !(await fn()); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); }, lf = () => sim.o['gcode_macro LOAD_FILAMENT'];
  const X = (name) => ({ type: 'PLA', name, vendor: '', color: '#aa0000', left: 500 }), kept = async () => [sim.spoolsKept[1]?.name ?? null, await p.js('dockside.s.spools[1]?.name??null')], records = () => Object.values(sim.db.tool_spools || {}).map((x) => x.spool?.name).filter((x) => /^Is|^Old/.test(x));
  const call = sim.call; let no = ''; sim.call = async (m, a) => { if (no && (no === 'all' ? /_item/ : /(post|delete)_item/).test(m) && /^tool_spools/.test(a.key)) throw { code: 500, message: 'Disk full' }; return call.call(sim, m, a); };
  // (another screen's naming, as far as it gets when the old one can not be deleted)
  let at = 0; const named = (name) => { sim.db.tool_spools[`1_z${++at}`] = { at: Date.now() + at, spool: X(name) }; };
  const load = async (over = () => {}, fed = () => {}) => { sim.o.indx_filament_sensors.filament_detected[1] = false; run('LOAD_FILAMENT TOOL=1 FILAMENT=PLA'); await till(() => lf().waiting && sim.o.indx_filament_sensors.filament_detected[1], 'the question'); await sleep(300); run('_LOAD_FILAMENT_RUN'); await till(() => lf().check, 'fed'); await sleep(200); await fed(); run('_LOAD_FILAMENT_DONE'); await till(() => !lf().check && !lf().waiting, 'done'); await sleep(200); over(); await sleep(1800); };
  const start = async (how = 'write') => { no = ''; await p.js(`dockside.setSpool(1,${JSON.stringify(X('Old Red'))})`); await sleep(500); eq(await kept(), ['Old Red', 'Old Red'], 'before'); no = how; }, again = async () => { no = ''; await sleep(6500); };
  eq(sim.o.filaments.slots, undefined, 'no names in the printer');
  await start(); await load(); eq(sim.spoolsKept[1]?.name, 'Old Red', 'refused until the load is over'); await again(); eq(await kept(), [null, null], 'forgotten all the same');
  await start(); await load(() => named('Is New')); await again(); eq(await kept(), ['Is New', 'Is New'], 'named meanwhile'); eq(records(), ['Is New'], 'and the old one is gone');
  // ... and another load after that, that nobody names
  await start(); await load(() => named('Is Second')); await load(); await again(); eq(await kept(), [null, null], 'the second load');
  // this screen knows of no spool in it, and another one has named one
  no = ''; await p.js('dockside.setSpool(1,null)'); await sleep(1500); named('Is Unseen'); eq(await kept(), ['Is Unseen', null], 'not read here'); await load(); eq(await kept(), [null, null], 'one that was not read here');
  // the same while nothing can be read or saved.  The connection comes back in the middle of that load, and reading works before saving does
  await start('all'); named('Is Unseen'); await load(() => {}, async () => { s.cut(); await p.see('Printer connection lost'); no = 'write'; await till(() => p.js('dockside.s.synced'), 'the connection'); await sleep(1500); }); await again(); eq(await kept(), [null, null], 'one that was not read before the connection was lost');
  // nothing can be read either, and the connection is lost: the load ends and the new one is named while this screen is away
  await start('all'); await load(() => named('Is Later'), async () => { s.cut(); await p.see('Printer connection lost'); }); await till(() => p.js('dockside.s.synced'), 'the connection'); await sleep(800); await again(); eq(await kept(), ['Is Later', 'Is Later'], 'named while it was away');
  sim.call = call;
}, { fdb: 'none', slots: false });
await test('131: two screens name two tools at the same moment', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const X = (name) => `{type:'PLA',name:'${name}',vendor:'',color:'#118899'}`, names = () => [s.sim.spoolsKept[1]?.name, s.sim.spoolsKept[2]?.name], screens = async () => [await p.js('[dockside.s.spools[1]?.name,dockside.s.spools[2]?.name]'), await q.js('[dockside.s.spools[1]?.name,dockside.s.spools[2]?.name]')];
  // what is asked of the database by the first is answered late
  const call = s.sim.call, late = () => { let go; const gate = new Promise((r) => { go = r; }); let first = true; s.sim.call = async (m, a) => { const r = await call.call(s.sim, m, a); if (m === 'server.database.get_item' && /spools/.test(a.key) && first) { first = false; await gate; } return r; }; return () => { s.sim.call = call; go(); }; };
  let go = late(); p.js(`void dockside.setSpool(1,${X('First One')})`); await sleep(200); await q.js(`void dockside.setSpool(2,${X('Second Two')})`); await sleep(500); go(); await sleep(900); eq(names(), ['First One', 'Second Two'], 'two saves');
  // a filament that is renamed at one screen, while the other names another tool
  await p.js(`void dockside.setSpool(1,{id:'own-1',type:'PLA',name:'Own Old',vendor:'',color:'#118899'})`); await sleep(400); go = late(); await p.js(`void dockside.renameSpools({id:'own-1',name:'Own New',vendor:'',color:'#118899'})`); await sleep(200); await q.js(`void dockside.setSpool(2,${X('Third Two')})`); await sleep(500); go(); await sleep(900); eq(names(), ['Own New', 'Third Two'], 'a save and a rename');
  // a save that is tried again
  let bad = true; s.sim.call = async (m, a) => { if (bad && m === 'server.database.post_item' && a.key.startsWith('tool_spools.1_')) throw new Error('Disk full'); return call.call(s.sim, m, a); }; await p.js(`void dockside.setSpool(1,${X('Later One')})`); await sleep(400); await q.js(`void dockside.setSpool(2,${X('Fourth Two')})`); await sleep(400); bad = false; await sleep(6000); s.sim.call = call; eq(names(), ['Later One', 'Fourth Two'], 'a save and a retry');
  await p.js('0'); eq((await screens()).flat().filter((x) => !['Later One', 'Fourth Two', 'Own New', 'Third Two'].includes(x)), [], 'the screens'); eq(Array.isArray(s.sim.db.spools), true, 'the list of before is left alone');
}));
// --- your own filaments, at a real Moonraker -----------------------------------
const add = async (p, name, color) => { await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.see('New filament'); await p.js(`Object.assign(dockside.ui.fil,{name:${JSON.stringify(name)},vendor:'Own',color:${JSON.stringify(color)}});dockside.set({})`); await p.tap('Add'); await p.see(name); await sleep(400); };
await test('editor: kept at the printer, and a screen that only looks reads it', '', async (p, { s }) => {
  const q = await open(`printer=localhost:${PORT}&control=1`);
  try {
    await add(q, 'Slate', '#445566'); eq(Object.values(s.sim.db.filaments || {}).map((x) => [x.type, x.name, x.vendor, x.color, 'left' in x]), [['PLA', 'Slate', 'Own', '#445566', false]], 'kept at the printer');
    // the other screen has it when it is loaded anew.  It can look at it, and not change it
    await p.reload(); await p.see('View only'); await p.see('Ready');   // (the pages can be gone to once the printer has answered: until then the page says that it is starting)
    await p.tap('Settings'); await p.tap('Filaments'); await p.see('1 saved'); await p.tap('Custom Slate'); await p.see('Edit filament'); await p.see('View-only mode');
    eq(await p.js(`['filsave','fildel'].map(a=>document.querySelector('[data-act="'+a+'"]').dataset.look)`), ['1', '1'], 'marked'); await p.tap('Save'); await p.see(LOOKS); await sleep(300); eq(Object.values(s.sim.db.filaments || {}).map((x) => x.name), ['Slate'], 'as it was');
    if (q.problems.length) throw new Error(q.problems.join());
  } finally { await q.close(); }
});
await test('editor: two screens add one each, and both are kept', 'control=1', async (p, { s }) => {
  const q = await open(`printer=localhost:${PORT}&control=1`);
  try {
    await add(p, 'First', '#112233'); await add(q, 'Second', '#332211'); eq(Object.values(s.sim.db.filaments || {}).map((x) => x.name).sort(), ['First', 'Second'], 'both'); eq(await q.js('dockside.s.own.list.map(x=>x.name).sort()'), ['First', 'Second'], 'and the second screen has the first one now');
    if (q.problems.length) throw new Error(q.problems.join());
  } finally { await q.close(); }
});
// (what Codex found: both at the same moment, and a list that can not be read)
const ready = async (p, name, color) => { await p.tap('Settings'); await p.tap('Filaments'); await p.tap('Add filament'); await p.see('New filament'); await p.js(`Object.assign(dockside.ui.fil,{name:${JSON.stringify(name)},vendor:'Own',color:${JSON.stringify(color)}});dockside.set({})`); await p.find('Add'); };
await test('editor: two screens save at the same moment, and both are kept', 'control=1', async (p, { s }) => {
  const q = await open(`printer=localhost:${PORT}&control=1`);
  try {
    // every answer of the database is held back a little: each screen has sent its own before it hears of the other
    const call = s.sim.call.bind(s.sim), posts = []; s.sim.call = async (m, a) => { if (/server\.database\.(post|delete)_item/.test(m)) posts.push([m, a.key]); if (/server\.database/.test(m)) await sleep(150); return call(m, a); };
    await ready(p, 'Left', '#101010'); await ready(q, 'Right', '#202020'); await Promise.all([p.tap('Add'), q.tap('Add')]); await sleep(1200);
    eq(Object.values(s.sim.db.filaments).map((x) => x.name).sort(), ['Left', 'Right'], 'both'); eq(posts.map(([m, k]) => [m.split('.').pop(), /^filaments\.[a-z0-9]+$/.test(k)]), [['post_item', true], ['post_item', true]], 'each wrote its own entry, and nothing else');
    // one changes its own while the other deletes its own
    await p.tap('Filaments').catch(() => {}); await p.tap('Custom Left'); await p.js(`dockside.ui.fil.name='Left 2';dockside.set({})`); await q.tap('Custom Right'); await q.tap('Delete'); await q.see('Delete Right?'); await Promise.all([p.tap('Save'), q.tap('Delete')]); await sleep(1200);
    eq(Object.values(s.sim.db.filaments).map((x) => x.name), ['Left 2'], 'the change stays, the other one is gone');
    if (q.problems.length) throw new Error(q.problems.join());
  } finally { await q.close(); }
});
await test('editor: a list that can not be read is not written over', 'control=1', async (p, { s }) => {
  // the printer has two.  This screen could not read them: it says so, shows none of them as gone, and adds its own next to them
  await p.see('Ready'); await p.tap('Settings'); await p.tap('Filaments'); await p.see('Saved filaments unavailable'); await p.look?.('fils-unread');
  await p.tap('Add filament'); await p.js(`Object.assign(dockside.ui.fil,{name:'Third',color:'#303030'});dockside.set({})`); await p.tap('Add'); await sleep(500);
  eq(Object.values(s.sim.db.filaments).map((x) => x.name).sort(), ['One', 'Third', 'Two'], 'nothing was lost');
  // ... and reads them as soon as the printer answers
  db.own = false; await p.see('3 saved', 8000); await p.see('One'); await p.see('Two');
}, { before: (sim) => { sim.db.filaments = { a1: { type: 'PLA', name: 'One', vendor: '', color: '#111111', at: 1 }, b2: { type: 'PETG', name: 'Two', vendor: '', color: '#222222', at: 2 } }; db.own = true; const call = sim.call.bind(sim); sim.call = async (m, a) => { if (m === 'server.database.get_item' && a?.key === 'filaments' && db.own) throw new Error('Timeout waiting for the database'); return call(m, a); }; } });
await test('42: over the websocket, a load that another client ends', 'control=1', async (p, { s }) => {
  s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await p.see('into tool 6'); await p.see('Filament detected'); s.sim.script('_LOAD_FILAMENT_RUN'); await p.see('Did filament'); s.sim.script('_LOAD_FILAMENT_DONE'); await p.see('Ready'); s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await p.see('into tool 6'); s.sim.script('_LOAD_FILAMENT_ABORT'); await p.see('Ready');
});
// --- 74: the setup that the printer leads, over a real connection ------------------
await test('74: a new printer over the websocket, its question after a restart, and a screen that only looks', 'control=1', async (p, { s }) => {
  // (as the scenario "new printer": nothing is calibrated, and Klipper starts)
  (s.sim.scenarios.fresh || s.sim.more.fresh).call(s.sim); await p.see('Setup starts with a self-test', 30000); await p.tap('Calibration only'); await p.see('Calibrate the printer'); await p.tap('Start'); await p.see('1 of 9: Homing');
  // a second screen comes later: the question is in what the printer said, and it has it too
  const q = await open(`printer=localhost:${PORT}`);
  try {
    await q.see('1 of 9: Homing'); await p.tap('Stop'); await q.gone('1 of 9: Homing'); await q.see('Not set up'); await q.see('View only');
    eq(await q.js(`(()=>{const b=[...document.querySelectorAll('.home .btn')].find((x)=>x.innerText.includes('Set up this printer'));return [!!b,b?.dataset.look,b?.getAttribute('aria-disabled')]})()`), [true, '1', 'true'], 'there to be seen, not to be pressed');
    const sent = sendsOf(s); await q.tap('Set up this printer'); await sleep(500); eq(sent.n, 0, 'nothing was sent');
  } finally { await q.close(); }
  // the other one has control: it is asked again from Home
  await p.see('Not set up'); await p.tap('Set up this printer'); await p.see('Setup starts with a self-test');
}, { speed: 8 });
// --- 78: a screen that only looks may see the camera ----------------------------
const PICTURE = (process.env.DOCKSIDE || 'http://localhost:8127/app/') + 'sim/camera.svg';
await test('again: a dock that the head was put into is not forgotten when the page is loaded anew, until it is homed', 'control=1', async (p, { s }) => {
  const away = () => p.see('to the middle of the bed', 20000); await p.see('Print a file'); s.sim.script('INDX_DOCK_CALIBRATE DOCK=3'); await p.see('Dock 3 is being calibrated at another screen', 20000); await p.js('dockside.acts.dockabort()'); await away(); await p.reload(); await away(); s.sim.restart(); await sleep(400); await away();
  await s.sim.script('SCREEN_HOME AXES=XY'); await p.gone('to the middle of the bed'); for (const end = Date.now() + 9000; s.sim.db.plate.dock !== null && Date.now() < end;) await sleep(50); await p.reload(); await p.see('STOP'); await sleep(1500); eq([(await p.text()).includes('to the middle of the bed'), s.sim.db.plate.dock], [false, null], 'over, and no note is left');
});
await test('again: a screen that only looks is not held on the page of a dock', '', async (p, { s }) => {
  await p.see('View only'); s.sim.db.plate = { ...s.sim.db.plate, dock: 3 }; s.sim.restart(); await sleep(2500); await p.see('Print a file'); eq((await p.text()).includes('Move the printhead away'), false, 'no takeover');
  s.sim.script('INDX_DOCK_CALIBRATE DOCK=3'); await p.see('Dock 3 is being calibrated at another screen', 20000); s.sim.script('INDX_DOCK_ABORT'); await sleep(1200); await p.tap('Home'); await p.see('Print a file'); await sleep(600); await p.see('Print a file');
});
await test('78: a camera over the websocket, for a screen that only looks too', '', async (p, { s }) => { const sent = sendsOf(s);
  await p.see('View only'); await p.see('Printing'); await p.ready('Camera', 8000); eq(await p.js('dockside.s.cams.length'), 1, 'the camera is known without control'); await p.tap('Camera'); await p.see('Snapshot every 2 s', 10000);
  eq(await p.js(`(()=>{const b=[...document.querySelectorAll('.obar .btn')].find((x)=>x.innerText.includes('Pause'));return [!!b,b?.dataset.look]})()`), [true, '1'], 'Pause is there to be seen, not to be pressed'); eq(sent.n, 0, 'nothing was sent');
  // (an address that is whole is asked as it is; one that begins at the printer would go to its web server on port 80)
  eq(await p.js(`document.querySelector('img[data-cam]').getAttribute('src').split('?')[0]`), PICTURE, 'the address as Moonraker gave it');
}, { before: (sim) => { sim.scenarios.camera(); sim.cams[0].snapshot_url = sim.cams[0].stream_url = PICTURE; sim.scenarios.print(); } });
// --- 66: a real printer in the browser of a phone ----------------------------------
// ("page": an ordinary window of a browser, not the display's own, which the driver asks for otherwise)
await test('66: a real printer on a phone: every page one column, STOP in the window', 'page&control=1', async (p) => {
  const is = () => p.js(`[document.documentElement.className,(()=>{const r=document.querySelector('nav .stop').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&r.width>=44&&r.height>=44})(),document.documentElement.scrollWidth<=innerWidth+1]`);
  await p.see('Ready'); await p.size(390, 844, true); await sleep(700); eq(await is(), ['narrow', true, true], 'Home is narrow, STOP can be reached');
  for (const page of ['control', 'care', 'settings']) { await p.js(`dockside.acts.go('${page}')`); await sleep(500); eq(await is(), ['narrow', true, true], page + ' as well'); }
  await p.js(`dockside.acts.go('home')`); await sleep(500); eq((await is())[0], 'narrow', 'and Home');
  await p.size(844, 390, true); await sleep(700); eq((await is()).slice(0, 2), ['narrow low', true], 'held sideways');
});
// --- 417: a load that a page was not there for ----------------------------------------
// (the printer notes what a tool gets when it feeds, and keeps that and the number of the load until the next one)
const until = async (is, what) => { for (const end = Date.now() + 20000; !is(); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); };
await test('417: a page that is loaded anew after a load, and a second page', 'control=1', async (p, { s }) => {
  const { sim } = s, lf = () => sim.o['gcode_macro LOAD_FILAMENT'], shown = (x) => x.js(`dockside.s.spools[1]?.name??null`), is = async (x, want, what) => { await sleep(1500); eq([await shown(x), sim.o.filaments.slots[1]?.name ?? null, sim.spoolsKept[1]?.name ?? null], [want, want, want], what); };
  const name = async (x, n) => { await x.js(`dockside.setSpool(1,{type:'PETG',name:'${n}',vendor:'Example',color:'#aa0000'})`); await until(() => sim.o.filaments.slots[1]?.name === n && sim.spoolsKept[1]?.name === n, n); };
  const loads = async () => { sim.script('LOAD_FILAMENT TOOL=1 FILAMENT=PETG').catch(() => {}); await until(() => lf().waiting && sim.o.indx_filament_sensors.filament_detected[1], 'waits'); sim.script('_LOAD_FILAMENT_RUN').catch(() => {}); await until(() => lf().check, 'asks'); await sim.script('_LOAD_FILAMENT_DONE'); };
  await p.see('Galaxy Black'); await name(p, 'Old Red'); await p.js(`location.href='about:blank'`); await sleep(500); await loads(); await sleep(500);
  const q = await open(`printer=localhost:${PORT}&control=1`); try {
    await q.see('Ready'); await is(q, null, 'loaded while no page was there');
    await name(q, 'New Blue'); await q.reload(); await q.see('Ready'); await is(q, 'New Blue', 'named since, and the page is loaded anew'); sim.restart(); await sleep(2500); await q.see('Ready'); await is(q, 'New Blue', 'and after a restart of Klipper');
    const r = await open(`printer=localhost:${PORT}&control=1`); try { await r.see('Ready'); await is(r, 'New Blue', 'a second page'); await loads(); await is(r, null, 'both saw this one'); await is(q, null, 'both saw this one'); await name(r, 'Third'); await is(q, 'Third', 'named at one of them'); } finally { await r.close(); }
  } finally { await q.close(); }
}, { before: (sim) => next(sim, true, true) });
// --- the camera of a printer that is reached by another name ------------------------
// Moonraker lists a camera with one name of the printer, such as klipper.local.  A page that came by another one,
// from another network, must ask by its own.  (The browser takes every name that ends in .localhost for this
// computer; "klipper" is what the simulated printer calls itself, 192.0.2.42 its address, and nothing here answers to them)
const AWAY = 'printer.away.localhost', CAM = { name: 'Chamber cam', enabled: true, service: 'webrtc-go2rtc', snapshot_url: '', flip_horizontal: false, flip_vertical: false, rotation: 0 };
const lists = (s, ...w) => { s.sim.cams = w.map((x) => ({ ...CAM, ...x })); s.sim.notify('notify_webcams_changed', { webcams: s.sim.cams }); };
const asksAt = (p) => p.js(`dockside.s.cams.map((w)=>[w.stream,w.relay,w.snap])`), asksFor = async (p, want, what) => { let got; for (let i = 0; i < 100; i++) { got = await asksAt(p); if (JSON.stringify(got) === JSON.stringify(want)) return; await sleep(100); } eq(got, want, what); };
const byName = (s, u, snap = '') => lists(s, { stream_url: u, snapshot_url: snap });
await test('camera: listed by the home name, played by the name that the page came by', '', async (p, { s }) => {
  const r = relay(port(7311)); try {
    await p.see('Galaxy Black'); byName(s, `http://klipper.local:${port(7311)}/stream.html?src=testcam`); await p.ready('Camera', 8000); await p.tap('Camera'); await p.see('Live', 15000); eq([r.open(), r.asked.length], [1, 1], 'one connection, to the printer as this page knows it'); await p.shot('camera-away');
  } finally { r.stop(); }
}, { at: AWAY });
// (and the page of the camera is open already when the printer says what it is called)
await test('camera: open before the name of the printer is known, and it plays by itself when it is', '', async (p, { s }) => {
  const r = relay(port(7331)); try {
    await p.ready('Camera', 15000); await p.tap('Camera'); await p.see('The camera isn’t responding', 15000); eq(r.asked.length, 0, 'asked by a name that nothing answers to'); s.sim.said = true;
    await p.see('Live', 20000); eq([r.open(), await p.js('dockside.s.cams.length'), (await p.text()).includes('isn’t responding')], [1, 1, false], 'one camera, one connection, nothing to choose');
  } finally { r.stop(); }
}, { at: AWAY, before: (sim) => { sim.cams = [{ ...CAM, stream_url: `http://klipper.local:${port(7331)}/stream.html?src=testcam` }]; const call = sim.call.bind(sim); sim.call = async (m, a) => { if (m === 'printer.info' && !sim.said) throw new Error('Not now'); return call(m, a); }; } });
await test('camera: every name of the printer itself, and no other computer', '', async (p, { s }) => {
  await p.see('Galaxy Black'); await p.js(`(async()=>{for(let i=0;i<50&&!dockside.s.sys?.network;i++)await new Promise(r=>setTimeout(r,100))})()`);
  for (const own of ['klipper.local', 'klipper', 'KLIPPER.local', 'klipper.local.', 'localhost', '127.0.0.1', '[::1]', '192.0.2.42']) { byName(s, `http://${own}:1984/stream.html?src=a`, `http://${own}/webcam/?action=snapshot`); await asksFor(p, [[`http://${AWAY}:1984/stream.html?src=a`, `ws://${AWAY}:1984/api/ws?src=a`, `http://${AWAY}/webcam/?action=snapshot`]], own); }
  // another computer, one whose name only begins like it, and an address with a certificate, which is for a name
  for (const other of ['http://cam.local:1984', 'http://klipper2.local:1984', 'http://192.0.2.43:1984', 'http://klipper.example.com:1984', 'https://klipper.local:1984']) { byName(s, `${other}/stream.html?src=a`, `${other}/snap`); await asksFor(p, [[`${other}/stream.html?src=a`, `${other.replace('http', 'ws')}/api/ws?src=a`, `${other}/snap`]], other); }
  // one that begins at the printer, as before
  byName(s, '/webcam/?action=stream', 'webcam/?action=snapshot'); await asksFor(p, [[`http://${AWAY}/webcam/?action=stream`, '', `http://${AWAY}/webcam/?action=snapshot`]], 'without a name');
}, { at: AWAY });
await test('camera: the printer’s own display, and a printer with another name that says it late', '', async (p, { s }) => {
  await p.see('Galaxy Black'); await asksFor(p, [['http://workshop.local:1984/stream.html?src=a', 'ws://workshop.local:1984/api/ws?src=a', '']], 'not known yet whose name that is'); s.sim.said = true;
  await asksFor(p, [['http://localhost:1984/stream.html?src=a', 'ws://localhost:1984/api/ws?src=a', '']], 'its own name'); byName(s, 'http://klipper.local:1984/stream.html?src=a'); await asksFor(p, [['http://klipper.local:1984/stream.html?src=a', 'ws://klipper.local:1984/api/ws?src=a', '']], 'that is another one');
}, { before: (sim) => { sim.cams = [{ ...CAM, stream_url: 'http://workshop.local:1984/stream.html?src=a' }]; const call = sim.call.bind(sim); sim.call = async (m, a) => { if (m !== 'printer.info') return call(m, a); if (!sim.said) throw new Error('Not now'); return { ...await call(m, a), hostname: 'workshop' }; }; } });
// --- a connection that says nothing any more, and answers that are lost with one ---------------------
const sentTo = (s) => { const l = [], call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { l.push(a?.script || m); return call(m, a); }; return (re) => l.filter((x) => re.test(x)); };
await test('silence: the connection is over when nothing comes, and nothing arrives late', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const got = sentTo(s); s.quiet(); await sleep(4000); await p.js(`dockside.acts.home();0`); await p.see('The printer isn’t answering. No command was sent.', 6000); await p.tap('OK');
  await p.see('Printer connection lost', 20000); s.back(); await p.see('Ready', 20000); await sleep(1500); eq(got(/SCREEN_HOME/), [], 'a press of before');
});
await test('silence: STOP goes out all the same, and a printer that is only slow stays connected', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const got = sentTo(s); s.quiet(); await sleep(4000); await p.js(`dockside.acts.home();0`); await sleep(1500); s.back(); await sleep(1000); eq([got(/SCREEN_HOME/), (await p.text()).includes('isn’t answering')], [['SCREEN_HOME'], false], 'it answered in time');
  s.quiet(); await sleep(9500); s.back(); await sleep(8500); eq((await p.text()).includes('connection lost'), false, 'asked, and answered');
  s.quiet(); await sleep(3500); await p.tap('STOP'); await p.tap('AGAIN'); s.back(); await p.see('Emergency stop'); eq(got(/emergency_stop/).length, 1, 'STOP');
});
await test('connect: Klipper is ready while the page says who it is', 'control=1', async (p) => { await p.see('Ready', 9000); eq(await p.js('dockside.s.link'), 'up', 'connected'); }, { before: (sim) => {
  const call = sim.call.bind(sim); let first = true; sim.call = async (m, a) => { if (m === 'server.connection.identify' && first) { first = false; sim.notify('notify_klippy_ready', []); await sleep(300); } return call(m, a); }; } });
await test('connect: the answer to that comes too late', 'control=1', async (p) => { await p.see('Ready', 25000); }, { before: (sim) => { const call = sim.call.bind(sim); let first = true; sim.call = async (m, a) => { if (m === 'server.connection.identify' && first) { first = false; await sleep(11000); } return call(m, a); }; } });
await test('lost: Cancel, Pause and the end of a scheduled print that never reached the printer', 'control=1', async (p, { s }) => {
  await p.see('Ready'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"'); await p.see('Cancel print'); const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/print\.(cancel|pause)/.test(m) || /PRINT_AFTER CANCEL/.test(a?.script)) { s.cut(); return new Promise(() => {}); } return call(m, a); };
  await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js('dockside.acts.yes()'); await p.see('Printer connection lost'); await p.see('Print not canceled', 20000); await p.see('It hasn’t ended'); await p.tap('OK');
  await p.js('dockside.acts.pause();0'); await p.see('Printer connection lost'); await p.see('Print not paused', 20000); await p.tap('OK');
  // one that did reach it says nothing
  s.sim.call = (m, a) => { if (/print\.cancel/.test(m)) { call(m, a); s.cut(); return new Promise(() => {}); } return call(m, a); };
  await p.js('dockside.acts.cancel();dockside.acts.yes();0'); await p.see('Printer connection lost'); await p.see('Canceled', 20000); await sleep(6500); eq(await p.js('dockside.s.errors.length'), 0, 'that one was canceled');
});
await test('start: a Klipper that does not come says so, with a way to start it', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const got = sentTo(s), info = s.sim.call; s.sim.call = async (m, a) => (m === 'server.info' ? { klippy_connected: false, klippy_state: 'disconnected' } : m === 'machine.services.restart' ? (info(m, a).catch(() => {}), 'ok') : info(m, a)); s.sim.notify('notify_klippy_disconnected', []);
  await p.see('The printer is starting'); await sleep(2500); await p.see('The printer is starting'); await p.js(`(()=>{for(const o of [Date,performance]){const n=o.now.bind(o);o.now=()=>n()+61000}})()`); await p.see('Klipper hasn’t started', 6000); await p.shot('klipper-missing'); const all = await p.js(`[...document.querySelectorAll('#screen .prob button')].map(b=>[b.innerText.split('\\n')[0],!!b.dataset.hold])`); eq(all, [['Restart Pi', true], ['Restart Klipper', true]], 'the ways out');
  await p.tap('Restart Klipper'); await sleep(300); eq(got(/services/), ['machine.services.restart'], 'the service'); await p.see('The printer is starting'); s.sim.call = info; await p.see('Ready', 8000);
});
await test('question: one of a Klipper that was killed is not asked again', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.sim.push?.(); void s.sim.script('_AUTOLOAD_ASK TOOL=6').catch(() => {}); s.sim.respond?.('// action:prompt_begin Filament in tool 6'); s.sim.respond?.('// action:prompt_text Choose the material'); s.sim.respond?.('// action:prompt_button PLA|NOTHING|primary'); s.sim.respond?.('// action:prompt_show'); await p.see('Filament in tool 6');
  s.sim.notify('notify_klippy_disconnected', []); await sleep(800); s.sim.notify('notify_klippy_ready', []); await p.see('Ready'); await sleep(1500); eq(await p.js('dockside.s.prompt'), null, 'nobody asks it');
  // one that is asked since, and a page that comes later, as ever
  await sleep(1100); for (const x of ['begin Filament in tool 2', 'text Choose the material', 'button PLA|NOTHING|primary', 'show']) s.sim.respond(`// action:prompt_${x}`); await p.see('Filament in tool 2'); await p.js(`dockside.s.prompt=null;0`); s.sim.notify('notify_klippy_ready', []); await p.see('Filament in tool 2', 6000);
});
await test('a printer without PRINT_AFTER: the page is drawn all the same', 'control=1', async (p, { s }) => {
  await p.see('Ready'); eq(await p.js(`dockside.s.have.has('gcode_macro PRINT_AFTER')`), false, 'it has none'); await p.tap('Files'); await p.see('cable_clip'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"'); await p.tap('Home'); await p.see('Cancel print'); await p.tap('STOP'); await p.see('AGAIN');
}, { before: (sim) => { delete sim.o['gcode_macro PRINT_AFTER']; } });
// (as Klipper: what it says comes at once, and its status every quarter of a second)
const asKlipper = (sim) => { const pub = sim.publish.bind(sim); let due = false; sim.publish = () => { due = true; }; const t = setInterval(() => { if (due) { due = false; pub(); } }, 250); t.unref?.(); sim.respond = (x) => { sim.store.push({ message: x, type: 'response', time: Date.now() / 1000 }); sim.notify('notify_gcode_response', x); }; };
for (const [at, port] of [['pick'], ['feed'], ['dock'], ['dock', 'next'], ['late']]) await test(`load: the spool that was chosen survives a connection that is lost (${at}${port ? `, ${port}` : ''})`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`dockside.ui.sel=new Set([6]);dockside.acts.pick('load');0`); await p.see('Which filament'); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6');
  const lost = async (ms) => { await sleep(ms); s.cut(); await p.see('Printer connection lost'); }, st = () => p.js(`dockside.ui.flow?.state??null`);
  if (at === 'pick') { await lost(300); } await p.ready('Continue', 20000); await p.see('Filament detected', 9000); await sleep(600); await p.tap('Continue');
  if (at === 'feed') await lost(500); await p.ready('Yes', 20000); await sleep(600);
  await p.tap('Yes'); if (at === 'dock') await lost(250); if (at === 'late') await lost(120);   // (it is over before the page is back: nobody here has read the last line)
  for (const end = Date.now() + 15000; s.sim.spoolsKept?.[6]?.name !== 'Teal'; await sleep(200)) if (Date.now() > end) throw new Error(`the tool has ${JSON.stringify(s.sim.spoolsKept?.[6] ?? null)}; the page is at ${await st()}`);
}, { before: (sim) => { if (port) next(sim, true, true); asKlipper(sim); }, ...(at === 'dock' ? { speed: 2 } : {}) });
await test('schedule: the first one since Klipper started is not taken for one that a restart has dropped', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js('dockside.acts.plateok();0'); await sleep(500); await inHour(p); await sleep(4500); const t = timer(s); eq([t.file, await p.js('dockside.s.plate.due?.id'), await p.js('dockside.s.errors.length')], [CLIP, t.id, 0], 'set, noted, and nothing said');
  // canceled in Mainsail: the note goes, and a start of Klipper after it has nothing to say
  await s.sim.script('PRINT_AFTER CANCEL=1'); for (const end = Date.now() + 9000; await p.js('!!dockside.s.plate.due'); await sleep(200)) if (Date.now() > end) throw new Error('the note is still there');
  void s.sim.script('SAVE_CONFIG').catch(() => {}); await sleep(1500); await p.see('Ready', 15000); await sleep(4000); eq(await p.js('dockside.s.errors.map((e)=>e.title)'), [], 'nothing to say');
}, { before: asKlipper });
// --- 270, 271, 272, 282: what was decided is about the printer as it was shown then ---------------
const errs = (p) => p.js('dockside.s.errors.map((e)=>[e.title,e.text])'), DEVICE = /SCREEN_|SET_PIN|SET_LED|M1\d\d|M84|G28|FAN|print\.(cancel|pause|resume|start)/;
// 270: STOP ends all that was still waiting, on either side of the look whether the printer is there
for (const [when, wait, how] of [['before the check is over', 3600, 'done'], ['much later', 5200, 'done'], ['while STOP is refused', 3600, 'refused'], ['while STOP has no answer', 3600, 'silent']]) await test(`270: nothing that waited goes out after STOP: ${when}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`dockside.acts.go('control');0`); const got = sentTo(s); s.quiet(); await sleep(wait);
  await p.js(`dockside.acts.home();dockside.acts.light();dockside.acts['slide-fan']?.(50);dockside.acts.motors();0`); await sleep(400);
  const call = s.sim.call; if (how !== 'done') s.sim.call = (m, a) => (/emergency_stop/.test(m) ? (call(m, a).catch?.(() => {}), how === 'refused' ? Promise.reject(new Error('Example refusal')) : new Promise(() => {})) : call(m, a));
  await p.tap('STOP'); await sleep(200); await p.tap('AGAIN'); await sleep(300); s.back(); await sleep(2500);
  eq([got(/emergency_stop/).length, got(DEVICE)], [1, []], 'STOP, and nothing after it');
  const e = await errs(p); if (e.some(([t]) => /rejected/i.test(t || ''))) throw new Error(`the printer didn't refuse them: ${JSON.stringify(e)}`);
});
await test('270: without STOP the same ones go out when the printer answers', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`dockside.acts.go('control');0`); const got = sentTo(s); s.quiet(); await sleep(3600); await p.js('dockside.acts.light();0'); await sleep(600); s.back(); await sleep(1500);
  eq([got(DEVICE).length, await errs(p)], [1, []], 'sent once, and nothing to say');
});
// 271: a Cancel or a Pause that had to wait is for the print that was shown
const run271 = async (p, s, file = 'cable_clip_4x.gcode') => { void s.sim.script(`SDCARD_PRINT_FILE FILENAME="${file}"`).catch(() => {}); await p.see('Cancel print'); await p.see('Printing'); };
for (const [name, then] of [['another file', async (s) => { await s.sim.script('CANCEL_PRINT'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="benchy4_224.gcode"').catch(() => {}); await sleep(300); }],
  ['the same file once more', async (s) => { await s.sim.script('CANCEL_PRINT'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"').catch(() => {}); await sleep(300); }]]) for (const what of ['cancel', 'pause']) await test(`271: a ${what} that had to wait does not reach the next print: ${name}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await run271(p, s); const got = sentTo(s); s.quiet(); await sleep(3600); await p.js(what === 'cancel' ? 'dockside.acts.cancel();dockside.acts.yes();0' : 'dockside.acts.pause();0'); await sleep(300);
  await then(s); s.back(); await sleep(2500); eq([got(/print\.(cancel|pause)/), s.sim.o.print_stats.state], [[], 'printing'], 'the next print goes on');
  const e = await errs(p); eq([e.length, /different print|ended/.test(e[0]?.[1] || ''), /rejected/i.test(e[0]?.[0] || '')], [1, true, false], `said why: ${JSON.stringify(e)}`); await p.shot(`late-${what}`);
});
await test('271: a cancel is checked also when the connection is quick: another print has begun a moment ago', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await run271(p, s); const got = sentTo(s); await p.js('dockside.acts.cancel();0'); await p.see('Cancel this print?');
  // (this page hears nothing of it: only the answer to its question tells)
  const notify = s.sim.notify; s.sim.notify = () => {}; await s.sim.script('CANCEL_PRINT'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="benchy4_224.gcode"').catch(() => {}); await sleep(200);
  await p.js('dockside.acts.yes();0'); await sleep(1200); s.sim.notify = notify; eq([got(/print\.cancel/), s.sim.o.print_stats.state], [[], 'printing'], 'not that one'); await p.see('Print not canceled');
});
await test('271: the same print is canceled and paused after a wait', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await run271(p, s); const got = sentTo(s); s.quiet(); await sleep(3600); await p.js('dockside.acts.pause();0'); await sleep(500); s.back(); await p.see('Resume', 9000); eq(got(/print\.pause/).length, 1, 'paused');
  s.quiet(); await sleep(3600); await p.js('dockside.acts.cancel();dockside.acts.yes();0'); await sleep(500); s.back(); await p.see('Canceled', 9000); eq([got(/print\.cancel/).length, await errs(p)], [1, []], 'canceled, and nothing to say');
});
// 272: Continue change is for that change, in that pause
const change272 = async (p, s) => { s.sim.scenarios.print(); await p.see('Printing'); void s.sim.script('M600').catch(() => {}); await p.see('55 mm back', 12000); await sleep(600); s.sim.end(); await sleep(300); await p.js('dockside.ui.flow=null;dockside.acts.go("home");0'); await p.see('The filament change isn’t finished'); };
for (const [name, then] of [['it was finished at another screen', async (s) => { const m = s.sim.o['gcode_macro M600']; s.sim.o.indx_filament_sensors.filament_detected[m.tool] = true; await s.sim.script('_PRINT_CHANGE_LOAD'); await s.sim.script('_PRINT_CHANGE_RESUME'); }],
  ['... and the print was paused again', async (s) => { const m = s.sim.o['gcode_macro M600']; s.sim.o.indx_filament_sensors.filament_detected[m.tool] = true; await s.sim.script('_PRINT_CHANGE_LOAD'); await s.sim.script('_PRINT_CHANGE_RESUME'); await s.sim.script('PAUSE'); }]]) for (const slow of [false, true]) await test(`272: Continue change begins no other one: ${name}${slow ? ', after a wait' : ''}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await change272(p, s); const got = sentTo(s), notify = s.sim.notify; if (slow) { s.quiet(); await sleep(3600); await p.js('dockside.acts.changeon();0'); await sleep(300); await then(s); s.back(); }
  else { s.sim.notify = () => {}; await then(s); await p.js('dockside.acts.changeon();0'); }
  await sleep(2500); s.sim.notify = notify; eq([got(/M600/), s.sim.o['gcode_macro M600'].step], [[], ''], 'no filament comes out'); await p.see('Filament change not continued');
});
await test('272: what goes out asks the printer itself first, and the same change goes on', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await change272(p, s); const got = sentTo(s), m = { ...s.sim.o['gcode_macro M600'] }; await p.js('dockside.acts.changeon();0'); await p.see('55 mm back', 9000);
  const l = got(/M600/); eq([l.length, /^_PRINT_CHANGE_CHECK STEP=unloaded PAUSE=\d+ JOB=\d+/.test(l[0]), s.sim.o['gcode_macro M600'].pause], [1, true, m.pause], JSON.stringify(l));
  // (one that comes too late for the screen is refused by the printer)
  const no = await s.sim.script(l[0].replace(/PAUSE=\d+/, 'PAUSE=99')).then(() => '', (e) => e.message); eq(/different filament change/.test(no), true, no);
});
// 282: the last object, from two screens
const objs282 = async (p, s, skipped) => { s.sim.scenarios.print(); await p.see('Printing'); const x = s.sim.o.exclude_object; if (x.objects.length < 3) throw new Error(`only ${x.objects.length} objects`); x.excluded_objects = x.objects.slice(0, x.objects.length - skipped).map((o) => o.name); s.sim.publish(); await sleep(500); return x.objects.slice(x.objects.length - skipped).map((o) => o.name); };
const choose282 = (p, n) => p.js(`dockside.acts.view(dockside.s.p.print_stats.filename);dockside.acts.vtab("bed");0`).then(() => p.js(`dockside.acts.object(${JSON.stringify(n)});0`)).then(() => sleep(300));
for (const slow of [false, true]) await test(`282: two screens do not skip the last two objects between them${slow ? ', after a wait' : ''}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); const [a, b] = await objs282(p, s, 2), got = sentTo(s), notify = s.sim.notify; await choose282(p, a); if (slow) { s.quiet(); await sleep(3600); } else s.sim.notify = () => {};
  if (slow) { await p.js(`dockside.acts.skip(${JSON.stringify(a)});0`); await sleep(300); } await s.sim.script(`EXCLUDE_OBJECT NAME=${b}`); if (slow) s.back(); else await p.js(`dockside.acts.skip(${JSON.stringify(a)});0`);
  await sleep(2000); s.sim.notify = notify; s.sim.publish(); eq([got(/EXCLUDE_OBJECT/), s.sim.o.exclude_object.excluded_objects.includes(a)], [[], false], 'one is left'); await p.see('Object not skipped'); await p.see('cancel the print'); await p.shot('last-object');
});
await test('282: an object is skipped once, and a print with none left says so', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const [a, b] = await objs282(p, s, 2), got = sentTo(s); await choose282(p, a); await p.js(`dockside.acts.skip(${JSON.stringify(a)});dockside.acts.skip(${JSON.stringify(a)});0`); await sleep(1200); eq([got(/EXCLUDE_OBJECT/).length, await errs(p)], [1, []], 'once');
  await s.sim.script(`EXCLUDE_OBJECT NAME=${b}`); await p.see('All objects are skipped'); await p.see('runs through the rest of the file'); await p.shot('all-skipped'); eq(/others (still|go|continue)/i.test(await p.text()), false, 'promises nothing'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.js('dockside.acts.sheet();dockside.acts.go("home");0'); await p.see('Nothing more is printed');
});
// 280: a hand goes to the head only while the printer says that it stands still
const PUSH280 = 'Push the printhead into dock 2', OUT280 = 'Keep your hands out of the printer', hand280 = async (p) => { await p.see('Ready'); const holds = () => p.js(`dockside.s.p.indx_toolchanger.tool>=0||dockside.s.p.indx_toolchanger.busy||dockside.s.running>0||dockside.s.p.idle_timeout.state==='Printing'`); if (await holds()) await p.js(`dockside.acts.park();0`); for (let i = 0; i < 100 && await holds(); i++) await sleep(100); await p.js(`dockside.acts.go('care');dockside.acts.cal('docks');dockside.acts.calpick(2);dockside.acts.calrun();0`); await p.see(PUSH280, 20000); };
const asks280 = (p) => p.js(`(()=>{const t=document.querySelector('#screen').innerText,b=[...document.querySelectorAll('#screen button')].find(x=>x.innerText.startsWith('Measure dock'));return [t.includes('Push the printhead'),!!document.querySelector('.way'),!!b&&!b.disabled]})()`);
await test('280: a silent connection takes the instruction, the arrow and the button away', 'control=1', async (p, { s }) => {
  await hand280(p); eq(await asks280(p), [true, true, true], 'asked for'); const got = sentTo(s);
  // a short gap in the answers changes nothing
  s.quiet(); await sleep(500); s.back(); await sleep(200); eq(await asks280(p), [true, true, true], 'a short gap');
  // a long one does, well before the connection is given up, and for as long as it lasts
  s.quiet(); await sleep(2100); eq(await asks280(p), [false, false, false], 'after 2 seconds'); await p.see(OUT280); await p.shot('hand-silent'); await sleep(2200); eq(await asks280(p), [false, false, false], 'after 4 seconds');
  await p.js('dockside.acts.dockin(2);0'); await sleep(400); s.back(); await p.see(PUSH280, 4000); await sleep(1500); eq([await asks280(p), got(/DOCK_ACCEPT/)], [[true, true, true], []], 'back, and nothing was sent late');
  // something else is so when it answers again
  s.quiet(); await sleep(2100); s.sim.o.stepper_enable.steppers = { ...s.sim.o.stepper_enable.steppers, stepper_x: true }; s.back(); await p.see('Don’t push the printhead', 4000); await sleep(700); eq(await asks280(p), [false, false, false], 'a motor is on');
});
await test('280: a head that moves, whatever the state of its commands says', 'control=1', async (p, { s }) => {
  await hand280(p); const got = sentTo(s); s.sim.creeps = 25; s.sim.o.idle_timeout.state = 'Ready'; await p.see('The printer is moving', 3000); eq(await asks280(p), [false, false, false], 'it moves'); await p.see(OUT280);
  await p.js('dockside.acts.dockin(2);0'); await sleep(600); eq(got(/DOCK_ACCEPT/), [], 'not sent'); s.sim.creeps = 0; await p.see(PUSH280, 3000);
  // it begins to move in the moment before the command, and only the last question can tell
  const call = s.sim.call; s.sim.call = async (m, a) => { const r = await call(m, a); if (m === 'printer.objects.query' && a.objects.motion_report && got.on) r.status = { ...r.status, motion_report: { live_velocity: 25 } }; return r; }; got.on = true; await p.js('dockside.acts.dockin(2);0'); await sleep(500); eq(got(/DOCK_ACCEPT/), [], 'asked last of all'); got.on = false;
  await p.see(PUSH280, 4000); await p.js('dockside.acts.dockin(2);0'); await p.see('1 dock measured', 20000); eq(got(/DOCK_ACCEPT/).length, 1, 'measured');
});
await test('280: the same where the head is pulled out of a dock', 'control=1', async (p, { s }) => {
  await hand280(p); await p.js('dockside.acts.dockabort();0'); await p.see('pull it straight out by hand', 9000); s.quiet(); await sleep(2100); eq((await p.text()).includes('pull it straight out'), false, 'silent'); await p.see(OUT280); s.back(); await p.see('pull it straight out by hand', 4000);
  s.sim.creeps = 25; await p.see('Keep your hands out', 3000); eq((await p.text()).includes('pull it straight out'), false, 'moves'); s.sim.creeps = 0; await p.see('pull it straight out by hand', 4000);
});
await test('280: and by the printer’s own setup', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.sim.hold(-1); s.sim.publish(); void s.sim.script('CALIBRATE_PRINTER STEP=docks').catch(() => {}); await p.see('2 of 9: Docks'); await sleep(700); await p.tap('Start'); await p.see('Push the head straight into dock 0', 30000); s.quiet(); await sleep(2100); eq((await p.text()).includes('Push the head straight'), false, 'silent'); await p.see(OUT280); await p.shot('setup-silent'); s.back(); await p.see('Push the head straight into dock 0', 4000);
});
await test('280: and with a nozzle that came off', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.sim.o.extruder.target = 0; lost(s); await p.see('Return it by hand', 9000); await sleep(1500); s.quiet(); await sleep(2400); eq((await p.text()).includes('Return it by hand'), false, 'silent'); await p.see(OUT280); s.back(); await p.see('Return it by hand', 9000);
});
// --- the rest of the review of 2026-12-26 (hyiger/dockside#287) ---
const cancel279 = (w) => w.js(`(()=>{const b=[...document.querySelectorAll('.dlg [data-act="pendno"]')];return b.map(x=>[x.dataset.look??null,x.getAttribute('aria-disabled'),x.disabled])})()`);
await test('279: the details of a scheduled print, at a screen that only looks', '', async (p, { s }) => {
  await p.see('Ready'); await s.sim.script('PRINT_AFTER FILE="m600_test.gcode" MINUTES=60'); await p.see('is scheduled'); const sent = sendsOf(s); await p.js(`dockside.acts.sheet('pending')`); await p.see('Scheduled outside Dockside'); eq(await cancel279(p), [['1', 'true', false]], 'marked as on Home'); await p.shot('pending-look-only');
  await p.tap('Cancel print'); await p.see(LOOKS); await p.see('Scheduled outside Dockside'); eq([sent.n, timer(s).file], [0, 'm600_test.gcode'], 'it stays open, and nothing was sent'); await p.tap('Back'); await p.gone('Scheduled outside Dockside');
  // one that waits for the plate
  await s.sim.script('PRINT_AFTER CANCEL=1'); const plate = { ...s.sim.db.plate, clear: false, due: null, wait: { file: 'm600_test.gcode', at: Date.now() + 3600000, rev: null } }; await s.sim.call('server.database.post_item', { namespace: 'dockside', key: 'plate', value: plate }); await p.reload(); await p.see('needs a clear plate', 20000); sent.n = 0;
  await p.js(`dockside.acts.sheet('pending')`); await sleep(300); eq(await cancel279(p), [['1', 'true', false]], 'the same'); await p.tap('Cancel print'); await p.see(LOOKS); eq([sent.n, s.sim.db.plate.wait?.file], [0, 'm600_test.gcode'], 'still there');
});
await test('279: ... and with control it cancels', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await s.sim.script('PRINT_AFTER FILE="m600_test.gcode" MINUTES=60'); await p.see('is scheduled'); await p.js(`dockside.acts.sheet('pending')`); await p.see('Scheduled outside Dockside'); eq(await cancel279(p), [[null, null, false]], 'not marked'); await p.tap('Cancel print'); await p.gone('is scheduled'); eq(timer(s).file, '', 'canceled');
});
await test('275: what was in the tools of a scheduled print is known to the other screen, and after a reload', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await p.see('Ready'); await inHour(p); await sleep(600); const has = await p.js('dockside.s.plate.due.has'), n = Object.keys(has || {})[0]; if (!n) throw new Error(`noted without its filament: ${JSON.stringify(await p.js('[dockside.s.plate.due,dockside.s.p.filaments,dockside.s.spools]'))}`); await q.see('is scheduled'); for (const end = Date.now() + 9000; !(await q.js('!!dockside.s.plate.due')) && Date.now() < end;) await sleep(100); eq(await q.js('dockside.s.plate.due?.has'), has, 'at the other one');
  await p.reload(); await p.see('is scheduled', 20000); await sleep(800); await p.js(`dockside.setSpool(${n},{type:${JSON.stringify(has[n].type)},name:'Azure Blue',vendor:'Prusament',color:'#2060d0'});0`); for (const w of [p, q]) await w.see(`T${n} no longer has `, 9000);
}));
await test('273: a screen that is opened after the fan has stopped, and after the question for it was closed', 'control=1', async (p, { s }) => {
  s.sim.o.indx_heatbreak_fan = { ...s.sim.o.indx_heatbreak_fan, stalled: true, message: 'x' }; s.sim.hostJob(true); await p.reload(); await p.see('The heat break fan stopped turning', 20000); await p.see('A computer is sending this print'); eq(await p.js('!!dockside.s.prompt'), false, 'no question for it'); s.sim.o.indx_heatbreak_fan.stalled = false; await p.gone('The heat break fan stopped turning', 9000);
}, { before: (sim) => next(sim, true, true) });
// (what an independent look at these changes has found)
await test('282: a printer that doesn’t answer is no reason to cancel the print', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const [a] = await objs282(p, s, 3), got = sentTo(s); await choose282(p, a); const call = s.sim.call.bind(s.sim); s.sim.call = (m, q) => (m === 'printer.objects.query' ? new Promise(() => {}) : call(m, q));
  await p.js(`dockside.acts.skip(${JSON.stringify(a)});0`); await p.see('Object not skipped', 20000); const t = await p.text(); eq([/cancel the print/.test(t), /Couldn’t check|isn’t answering|didn’t answer/i.test(t), got(/EXCLUDE_OBJECT/)], [false, true, []], 'says why'); s.sim.call = call;
});
await test('280: a slow connection still says when the printer stands still', 'control=1', async (p, { s }) => {
  await hand280(p); s.lag(800); await sleep(2500); const seen = new Set(); for (let i = 0; i < 30; i++) { seen.add(JSON.stringify(await asks280(p))); await sleep(100); } eq([...seen], ['[true,true,true]'], 'without a gap');
  const got = sentTo(s); await p.js('dockside.acts.dockin(2);0'); await p.see('1 dock measured', 25000); eq(got(/DOCK_ACCEPT/).length, 1, 'measured');
});
await test('279: a dock that another screen gives up, at a screen that only looks', '', async (p, { s }) => {
  await p.see('Ready'); const sent = sendsOf(s); void s.sim.script('INDX_DOCK_CALIBRATE DOCK=2').catch(() => {}); await p.see('Dock 2 is being calibrated at another screen', 20000); await sleep(600); await s.sim.script('INDX_DOCK_ABORT'); await p.see('Move the printhead away', 9000); sent.n = 0;
  eq(await p.js(`[...document.querySelectorAll('[data-act="dockaside"]')].map(x=>x.dataset.look??null)`), ['1'], 'marked'); await p.shot('aside-look-only'); await p.tap('It’s in the middle'); await p.see(LOOKS); eq(sent.n, 0, 'nothing was sent'); await p.see('Move the printhead away');
}, { before: (sim) => next(sim, true, true) });
// (two screens at one plate, at the same moment.  The one is still looking at the files when the other one has set the print
// again, and that one hears late from the printer that it is set: by then the first one must not have given it up)
for (const [ask, answer] of [[900, 2200], [2600, 100], [400, 100]]) await test(`158: both say at once that the plate is clear, and one of them looks ${ask} ms longer, with an answer after ${answer}`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await waits158(p, q, s); const sent = cmds(s), call = s.sim.call; s.sim.call = async (m, a) => { const r = await call(m, a); if (/PRINT_AFTER FILE/.test(a?.script)) await sleep(answer); return r; };
  await p.js(`(()=>{const f=WebSocket.prototype.send;WebSocket.prototype.send=function(x){if(/files\\.list/.test(x))setTimeout(()=>f.call(this,x),${ask});else f.call(this,x)}})();0`);
  await Promise.all([p, q].map((w) => w.js('void dockside.acts.plateok()'))); await sleep(ask + answer + 2500);
  eq([timer(s).file, s.sim.db.plate.wait, s.sim.db.plate.due?.id === timer(s).id, sent.filter((x) => /CANCEL/.test(x))], [CLIP, null, true, []], 'it is set, and nobody has taken it back');
  for (const w of [p, q]) { await w.see('is scheduled'); eq([await w.js('dockside.ui.view'), await w.js('dockside.ui.sheet?.k??null'), await w.js('dockside.s.errors.length')], ['home', null, 0], 'and nothing is wrong with it'); }
}));
await test('158: an answer from before the plate was said to be clear does not count', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await waits158(p, q, s); const call = s.sim.call.bind(s.sim); let said = false, late = 0, over = false, kept; const done = new Promise((r) => { kept = r; });
  s.sim.call = async (m, a) => {
    if (/post_item/.test(m) && a.key === 'plate.job') said = true; if (/get_item/.test(m) && a.key === 'plate' && said && !over) { late++; const old = structuredClone(await call(m, a)); await done; await sleep(150); return old; }
    const last = /post_item/.test(m) && a.key === 'plate.clear'; if (last) await sleep(80); const r = await call(m, a); if (last) { over = true; kept(); } return r; };
  await p.js('void dockside.acts.plateok()'); await p.see('is scheduled', 9000); await sleep(600); eq([late > 0, timer(s).file, await p.js('dockside.ui.sheet?.k??null'), await p.js('dockside.s.plate.clear')], [true, CLIP, null, true], 'set again');
}));
// --- 303, 311: a hand at the head on every screen, and what goes on in a pause goes on for the print of that pause only -----
// (on its way: nothing of this page can call it back.  then() is what happens to the printer before it gets there)
const onWay311 = (s, re, then) => { const call = s.sim.call.bind(s.sim); let on = true; s.sim.call = async (m, a) => { if (on && re.test(a?.script || '')) { on = false; await then(); s.sim.publish(); await sleep(300); } return call(m, a); }; };
const NEWEST311 = { speed: 3, before: (sim) => next(sim, true, true) }, ASKS311 = { speed: 3, before: (sim) => next(sim, true, true, true) }, LOOKS311 = (asks) => (asks ? 'a printer that looks itself' : 'one that doesn’t, and it is said');
const until311 = async (what, f, ms = 20000) => { for (const over = Date.now() + ms; !f(); await sleep(50)) if (Date.now() > over) throw new Error('Never: ' + what); };
const print311 = async (p, s) => { await p.see('Ready'); await run271(p, s); await until311('homed', () => s.sim.o.toolhead.homed_axes === 'xyz' && s.sim.o.print_stats.state === 'printing' && s.sim.o.indx_toolchanger.tool >= 0); await sleep(600); };
const next311 = async (s, file = 'm600_test.gcode') => { await s.sim.script('CANCEL_PRINT'); await s.sim.script('SDCARD_RESET_FILE'); void s.sim.script(`SDCARD_PRINT_FILE FILENAME="${file}"`).catch(() => {}); await until311('the next print', () => s.sim.o.print_stats.state === 'printing'); await sleep(300); s.sim.publish(); };
const M25_311 = async (p, s) => { await s.sim.script('M25'); await p.see('Paused'); await p.ready('Resume'); await sleep(600); };
await test('303: what turns the motors off at one screen is no error with a hand in it at another one', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const { sim } = s, HAND = /pull it straight out|middle of the bed|Push the head|INDX_DOCK/, no = async (what) => eq([HAND.test(await q.text()), await errs(q)], [false, []], what); await print311(p, s); void sim.more.stuck(); await p.ready('Turn off nozzle heater', 15000); await p.tap('Turn off nozzle heater'); for (const w of [p, q]) await w.ready('Printhead is out', 9000);
  const got = sentTo(s), dock = sim.o.indx_toolchanger.head_in_dock; sim.xy(true); sim.publish(); for (const w of [p, q]) { await w.see('Don’t push the printhead', 5000); eq(HAND.test(await w.text()), false, 'gone on both'); }
  await p.ready('Turn motors off'); await p.tap('Turn motors off'); for (const w of [p, q]) { await w.see('The X and Y motors were on, so the printhead couldn’t be moved by hand. They’re off now.', 5000); await w.ready('Printhead is out', 5000); eq(await errs(w), [], 'the same words on both, and no error'); } eq([got(/INDX|M84|STEPPER/), sim.o.toolhead.homed_axes, sim.o.extruder.target], [[`INDX_DOCK_ASIDE DOCK=${dock}`], 'z', 0], 'sent');
  await q.tap('Later'); await sleep(700); await no('put away there'); await p.tap('Printhead is out'); await until311('printing', () => sim.o.print_stats.state === 'printing'); await sleep(1200); await no('the print goes on'); await sim.script('CANCEL_PRINT'); await sleep(1200); sim.xy(false); sim.publish(); await sleep(900); await no('and is over');
}), NEWEST311);
for (const asks of [false, true]) for (const file of asks ? ['m600_test.gcode', 'cable_clip_4x.gcode'] : ['m600_test.gcode']) await test(`311: Resume after M25 on its way into the next print, ${file}: ${LOOKS311(asks)}`, 'control=1', async (p, { s }) => {
  await print311(p, s); await M25_311(p, s); const got = sentTo(s), o = s.sim.o; let heat = 0; onWay311(s, /M24/, async () => { await next311(s, file); await s.sim.script('M25'); heat = o.extruder.target; }); await p.tap('Resume'); await p.see(asks ? 'Another print has started since' : 'If it was paused, it has gone on. Pause or cancel it', 15000); await sleep(600);
  eq([got(/M24/), o.print_stats.state, ...(asks ? [o.extruder.target] : [])], [[asks ? '_PRINT_CHECK JOB=1 STATE=M25 FAN=0\nM24' : 'M24'], asks ? 'paused' : 'printing', ...(asks ? [heat] : [])], 'sent'); eq((await errs(p)).map((e) => e[0] || ''), [asks ? '' : 'Another print may have resumed'], 'said');
}, asks ? ASKS311 : NEWEST311);
for (const asks of [false, true]) await test(`311: an M25 pause that nothing has changed goes on by M24: ${asks ? 'a printer that looks itself' : 'one that doesn’t'}`, 'control=1', async (p, { s }) => {
  await print311(p, s); await M25_311(p, s); const got = sentTo(s); await p.tap('Resume'); await until311('printing', () => s.sim.o.print_stats.state === 'printing'); await sleep(900); eq([got(/M24|RESUME/), await errs(p), s.sim.o.extruder.target > 0], [[asks ? '_PRINT_CHECK JOB=1 STATE=M25 FAN=0\nM24' : 'M24'], [], true], 'goes on');
}, asks ? ASKS311 : NEWEST311);
await test('311: a full pause since then is none that M24 ends, and it goes on by RESUME', 'control=1', async (p, { s }) => {
  await print311(p, s); await M25_311(p, s); const o = s.sim.o, got = sentTo(s); onWay311(s, /M24/, () => s.sim.script('PAUSE')); await p.tap('Resume'); await p.see('The print is paused with PAUSE now', 9000); eq([o.print_stats.state, o.pause_resume.is_paused], ['paused', true], 'stays paused'); await sleep(550); await p.tap('OK'); await p.ready('Resume'); await p.tap('Resume'); await until311('printing', () => o.print_stats.state === 'printing'); eq(got(/RESUME/), ['RESUME JOB=1'], 'alone in its script, as the printer notes it');
}, ASKS311);
await test('311: the fan stops while M24 is on its way: the printer says no, and the word of somebody goes along after that', 'control=1', async (p, { s }) => {
  await print311(p, s); await M25_311(p, s); const o = s.sim.o, got = sentTo(s); onWay311(s, /M24/, () => { o.indx_heatbreak_fan = { ...o.indx_heatbreak_fan, stalled: true }; o.extruder.target = 0; }); await p.tap('Resume'); await p.see('The heat break fan isn', 9000); await sleep(550); eq([o.print_stats.state, o.extruder.target], ['paused', 0], 'nothing went on'); await p.tap('OK'); await p.see('Is the heat break fan fixed?'); await sleep(550); await p.tap('It’s fixed, resume'); await until311('printing', () => o.print_stats.state === 'printing');
  eq(got(/M24/), ['_PRINT_CHECK JOB=1 STATE=M25 FAN=0\nM24', '_PRINT_CHECK JOB=1 STATE=M25\nM24'], 'the printer still sees it stand until the nozzle is hot');
}, ASKS311);
await test('311: the heater of a nozzle that came off is not turned off in a print that goes on', 'control=1', async (p, { s }) => {
  await print311(p, s); await s.sim.script('PAUSE'); await p.see('Paused'); await sleep(600); const got = sentTo(s); s.quiet(); await p.js('dockside.acts.nozoff();0'); await s.sim.script('RESUME'); s.sim.publish(); s.back(); await sleep(1500); eq([got(/M104/), s.sim.o.extruder.target > 0], [[], true], 'stays hot');
}, NEWEST311);
const lost311 = async (s) => { s.sim.scenarios.lost(); s.sim.publish(); await until311('paused', () => s.sim.o.pause_resume.is_paused); await sleep(500); };
const REACHED = 'Another print started just as the printer was told to';
for (const asks of [false, true]) await test(`311: a nozzle that is picked up again stays in its print: ${LOOKS311(asks)}`, 'control=1', async (p, { s }) => {
  await print311(p, s); const o = s.sim.o, n = o.indx_toolchanger.tool; await lost311(s); await p.ready(`Pick up T${n} from its dock`, 9000); const got = sentTo(s); onWay311(s, /SCREEN_PICK/, async () => { await next311(s); await lost311(s); }); await p.tap(`Pick up T${n} from its dock`); await p.see(asks ? 'Another print has started since' : `${REACHED} pick up T${n}`, 25000); await sleep(900);
  eq([got(/PICK/), o.indx_toolchanger.tool], [[`${asks ? '_PRINT_CHECK JOB=1 STATE=PAUSE,M25 FAN=0\n' : ''}SCREEN_PICK TOOL=${n}`], asks ? -1 : n], 'sent');
}, asks ? ASKS311 : NEWEST311);
await test('311: ... and nothing is sent where the loss is another one by then, or over', 'control=1', async (p, { s }) => {
  await print311(p, s); const o = s.sim.o, n = o.indx_toolchanger.tool; await lost311(s); await p.ready(`Pick up T${n} from its dock`, 9000); const got = sentTo(s), call = s.sim.call; let on = true; s.sim.call = async (m, a) => { if (on && a?.objects?.exclude_object !== undefined) { on = false; o.indx_toolchanger.notice = ''; s.sim.hold(n); s.sim.publish(); } return call(m, a); }; await p.tap(`Pick up T${n} from its dock`); await p.see('The printer’s status changed meanwhile', 9000); eq([on, got(/PICK/), o.indx_toolchanger.tool], [false, [], n], 'somebody else was first');
}, NEWEST311);
for (const asks of [false, true]) await test(`311: a nozzle that nobody knows is parked in the pause that it was asked in: ${LOOKS311(asks)}`, 'control=1', async (p, { s }) => {
  const odd = async () => { await s.sim.script('PAUSE'); s.sim.o.indx_toolchanger.state = 'unknown_nozzle'; s.sim.o.indx_toolchanger.tool = -1; s.sim.publish(); await sleep(400); }, park = [];
  await print311(p, s); await odd(); await p.see('Which nozzle is in the printhead?'); await sleep(550); await p.js('dockside.acts.guess(1);0'); await p.ready('Park in dock 1', 9000); const got = sentTo(s), was = s.sim.INDX_PARK_NOZZLE; s.sim.INDX_PARK_NOZZLE = (a) => { park.push(+a.DOCK); return was?.call(s.sim, a); };
  onWay311(s, /PARK_NOZZLE/, async () => { s.sim.o.indx_toolchanger.state = 'ready'; s.sim.hold(1); await next311(s); await odd(); }); await p.tap('Park in dock 1'); await p.see(asks ? 'Another print has started since' : `${REACHED} park the nozzle in dock 1`, 25000); eq([got(/PARK_NOZZLE/), park], [[`${asks ? '_PRINT_CHECK JOB=1 STATE=PAUSE,M25\n' : ''}INDX_PARK_NOZZLE DOCK=1`], asks ? [] : [1]], 'sent');
}, asks ? ASKS311 : NEWEST311);
for (const asks of [false, true]) await test(`311: the tool of a pause is fetched in that pause: ${LOOKS311(asks)}`, 'control=1', async (p, { s }) => {
  await print311(p, s); const o = s.sim.o, n = o.indx_toolchanger.tool; await s.sim.script('PAUSE'); await p.ready('Resume'); s.sim.hold(6); s.sim.publish(); await p.ready(`Pick up T${n}`, 9000); await sleep(400); const got = sentTo(s); let at = null; onWay311(s, /INDX_PICK_TOOL/, async () => { await next311(s); await s.sim.script('PAUSE'); at = o.indx_toolchanger.tool; }); await p.tap(`Pick up T${n}`); await p.see(asks ? 'Another print has started since' : `${REACHED} pick up T${n}`, 25000);
  await sleep(600); eq([got(/PICK/), o.indx_toolchanger.tool], [[`${asks ? '_PRINT_CHECK JOB=1 STATE=PAUSE FAN=0\n' : ''}INDX_PICK_TOOL TOOL=${n}`], asks ? at : n], 'sent');
}, asks ? ASKS311 : NEWEST311);
await test('311: without a print a tool is picked up and parked as ever', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const o = s.sim.o; s.sim.hold(-1); o.indx_toolchanger.notice = 'The head lost the nozzle of T1'; o.extruder.target = 0; s.sim.publish(); await p.ready('Pick up T1 from its dock', 9000); const got = sentTo(s); await p.tap('Pick up T1 from its dock'); await until311('picked up', () => o.indx_toolchanger.tool === 1); eq([got(/PICK|CHECK/), await errs(p)], [['SCREEN_PICK TOOL=1'], []], 'as it was');
}, ASKS311);
// --- 304, 305, 310: what goes out is what somebody has decided, for the print and from the state that it was decided for -----
// (then: what happens to the printer while the command is on its way.  Nothing of this page can call it back by then.  after: when it was
// carried out, or refused)
const onWay310 = (s, re, then, after) => { const call = s.sim.call.bind(s.sim); let on = true; s.sim.call = async (m, a) => { if (!on || !re.test(a?.script || '')) return call(m, a); on = false; await then(); s.sim.publish(); await sleep(300); try { return await call(m, a); } finally { after?.(); } }; };
// (the newest printer, and one that also looks itself: NEEDS.md, 45 to 47)
const NEW310 = { speed: 3, before: (sim) => next(sim, true, true) }, LOOKS310 = { speed: 3, before: (sim) => next(sim, true, true, true) }, both310 = [['', NEW310, false], [', a printer that looks itself', LOOKS310, true]];
const print310 = async (p, s) => { await p.see('Ready'); s.sim.scenarios.print(); await p.see('Printing'); await sleep(400); }, clean310 = async (p) => { await p.js(`dockside.s.errors=[];dockside.set({sheet:null,toast:null});dockside.acts.go('home');0`); await sleep(300); };
// (another print: nothing of the one before is left, no heat and no nozzle that came off)
const other310 = async (s, file = 'm600_test.gcode') => { const tc = s.sim.o.indx_toolchanger; if (s.sim.job) await s.sim.script('CANCEL_PRINT'); await s.sim.script('SDCARD_RESET_FILE'); tc.targets.fill(0); tc.notice = null; void s.sim.script(`SDCARD_PRINT_FILE FILENAME="${file}"`).catch(() => {}); await sleep(300); s.sim.publish(); };
const LOST304 = 'The nozzle height was changed somewhere else meanwhile. Check it, then adjust it again.', at304 = (s) => s.sim.o.gcode_move.homing_origin[2], row304 = (p) => p.js(`document.querySelector('.zrow b').innerText`), other304 = async (s, z) => { await s.sim.SET_GCODE_OFFSET({ Z: `${z}` }); s.sim.publish(); };
const height304 = async (p, s) => { await print310(p, s); await p.tap('Adjust'); await p.see('Nozzle height'); await sleep(500); eq([await row304(p), at304(s)], ['0.00 mm', 0], 'at first'); };
for (const [gap, ms] of [['a long silence', 3950], ['a short one', 1200]]) await test(`304: a step of the height undoes nobody else’s, after ${gap}`, 'control=1', async (p, { s }) => {
  await height304(p, s); const got = sentTo(s); s.quiet(); await sleep(ms); await p.tap('+0.01'); eq(await row304(p), '+0.01 mm', 'at once'); await other304(s, .4); s.back(); await p.see(LOST304); await sleep(900);
  eq([got(/LIVE_Z/), at304(s), await row304(p), await errs(p)], [[], .4, '+0.40 mm', []], 'the other one stays');
  await p.tap('+0.01'); await sleep(900); eq([got(/LIVE_Z/), at304(s), await row304(p)], [['SCREEN_LIVE_Z Z=0.41 JOB=1'], .41, '+0.41 mm'], 'a new step is from there');
  // (nobody else: it goes out, also after that wait)
  s.quiet(); await sleep(ms); await p.tap('−0.05'); await sleep(280); s.back(); await sleep(1500); eq([at304(s), await row304(p), await errs(p)], [.36, '+0.36 mm', []], 'the own one');
}, NEW310);
for (const [what, printer, looks] of both310) {
  await test(`304: quick steps, forth and back, over a slow connection${what}`, 'control=1', async (p, { s }) => {
    await height304(p, s); const got = sentTo(s); s.lag(150); for (const b of ['−0.05', '−0.01', '+0.05', '+0.01', '+0.01']) { await p.tap(b); await sleep(60); } eq(await row304(p), '+0.01 mm', 'at once'); await sleep(2500);
    eq([at304(s), await row304(p), await errs(p), (await p.text()).includes('somewhere else')], [.01, '+0.01 mm', [], false], 'all of them'); await p.tap('0 mm'); await sleep(1500); eq([at304(s), await row304(p)], [0, '0.00 mm'], 'and back');
    // (each from the one that the printer had by then, where it looks for that)
    const l = got(/LIVE_Z/).map((x) => [/Z=(\S+)/.exec(x)[1], / FROM=(\S+)$/.exec(x)?.[1]]); eq(l.map((x) => x[1]), l.map((_, i) => (looks ? (i ? l[i - 1][0] : '0') : undefined)), 'from');
  }, printer);
  // the answer to the own one comes late, and another screen sets one in between: that one is shown, and gone on from
  await test(`304: a height that is set before the answer to the own one${what}`, 'control=1', async (p, { s }) => {
    await height304(p, s); const got = sentTo(s), call = s.sim.call; let on = true; s.sim.call = async (m, a) => { const r = await call(m, a); if (on && /LIVE_Z/.test(a?.script || '')) { on = false; s.sim.publish(); await sleep(400); await other304(s, .4); await sleep(1500); } return r; };
    await p.tap('+0.01'); await p.see(LOST304); eq([await row304(p), at304(s)], ['+0.40 mm', .4], 'at once'); await p.tap('+0.05'); eq([await row304(p), got(/LIVE_Z/).length], ['+0.45 mm', 1], 'while the answer is out'); await sleep(2600);
    eq([got(/LIVE_Z/), at304(s), await row304(p), await errs(p)], [[`SCREEN_LIVE_Z Z=0.01 JOB=1${looks ? ' FROM=0' : ''}`, `SCREEN_LIVE_Z Z=0.45 JOB=1${looks ? ' FROM=0.4' : ''}`], .45, '+0.45 mm', []], 'from the other one');
  }, printer);
  // the first of two quick steps is refused: the printer never had it, and nobody else has set anything.  (kept: it can refuse
  // to move there and have the height all the same)
  for (const kept of [false, true]) await test(`304: the first of two quick steps is refused${kept ? ', and set all the same' : ''}${what}`, 'control=1', async (p, { s }) => {
    await height304(p, s); const got = sentTo(s), sets = s.sim.SCREEN_LIVE_Z; let on = true; s.sim.SCREEN_LIVE_Z = async (a) => { if (!on) return sets(a); on = false; await sleep(700); if (kept) await sets(a); throw new Error('Move out of range'); };
    await p.tap('+0.01'); await p.tap('+0.05'); eq(await row304(p), '+0.06 mm', 'at once'); await p.see('Move out of range'); await sleep(1200);
    eq([got(/LIVE_Z/), at304(s), (await errs(p)).length, (await p.text()).includes('somewhere else')], [[`SCREEN_LIVE_Z Z=0.01 JOB=1${looks ? ' FROM=0' : ''}`, `SCREEN_LIVE_Z Z=0.06 JOB=1${looks ? ` FROM=${kept ? '0.01' : '0'}` : ''}`], .06, 1, false], 'the second one'); await p.tap('OK'); eq(await row304(p), '+0.06 mm', 'shown');
  }, printer);
  // it is on its way when another one is set.  Only the printer can look then
  await test(`304: another height, while the own one is on its way${what}`, 'control=1', async (p, { s }) => {
    await height304(p, s); const got = sentTo(s); onWay310(s, /LIVE_Z/, () => other304(s, .4)); await p.tap('+0.01'); await p.see(LOST304); await sleep(1200);
    eq([got(/LIVE_Z/), at304(s), await row304(p), await errs(p)], looks ? [['SCREEN_LIVE_Z Z=0.01 JOB=1 FROM=0'], .4, '+0.40 mm', []] : [['SCREEN_LIVE_Z Z=0.01 JOB=1'], .01, '+0.01 mm', []], looks ? 'refused, and said once' : 'taken, and it was said');
  }, printer);
}
await test('304: a height that is set later on is no fault of the last step', 'control=1', async (p, { s }) => {
  await height304(p, s); await p.tap('+0.01'); await p.tap('Done'); await sleep(2600); eq(at304(s), .01, 'set'); await other304(s, .3); await p.see('Z +0.30 mm'); eq((await p.text()).includes('somewhere else'), false, 'nothing is said');
}, NEW310);
// 305: a short pull is a tap, and one that unloads the tool a hold.  That goes by how far the filament was back when it was pressed
const feed305 = async (p, s, back, dialog, type = 'PETG') => {
  await p.see('Ready'); const o = s.sim.o; o.filaments.loaded[3] = type; o.extruder.temperature = o.extruder.target = 230; o.indx_auto_retract.back_at_least[3] = back; s.sim.publish(); await sleep(500);
  await p.js(dialog ? 'dockside.acts.feed(3);0' : `dockside.acts.go('control');dockside.acts.ctab('feed');0`); await p.see('Retract'); await p.tap('10 mm'); await p.ready('Retract'); await sleep(500); eq(await hold305(p), false, 'a tap');
}, hold305 = (p) => p.js(`!!document.querySelector('[data-act="feedgo"][data-arg="-1,3"]').dataset.hold`), is305 = (s) => [s.sim.o.filaments.loaded[3], s.sim.o.indx_auto_retract.back_at_least[3]];
const MORE305 = 'The filament is further back than it was, so retracting this far can unload it. Hold Retract if you still want that. No command was sent.', NONE305 = 'The printer no longer knows how far back the filament is, so retracting it can unload it. Hold Retract if you still want that. No command was sent.';
for (const dialog of [false, true]) for (const [what, from, then, says] of [['over the limit', 40, 50, MORE305], ['up to it', 30, 40, ''], ['not known any more', 40, null, NONE305]]) await test(`305: a short pull that had to wait, ${what}, ${dialog ? 'the dialog' : 'Control'}`, 'control=1', async (p, { s }) => {
  await feed305(p, s, from, dialog); const got = sentTo(s), o = s.sim.o; s.quiet(); await sleep(says ? 1200 : 3950); await p.tap('Retract'); await sleep(280); o.indx_auto_retract.back_at_least[3] = then; s.sim.publish(); s.back();
  if (!says) { await p.see('10 mm retracted so far'); await sleep(2500); return eq([got(/FEED/), is305(s), await errs(p)], [['SCREEN_FEED TOOL=3 LENGTH=-10'], ['PETG', 50], []], 'pulled'); }
  await p.see('Command not sent'); await sleep(900); eq([got(/FEED/), is305(s), await errs(p)], [[], ['PETG', then], [['Command not sent', says]]], 'not sent'); await p.tap('OK'); await p.see('Retracting this far can unload the filament'); eq(await hold305(p), true, 'it takes a hold now');
}, NEW310);
await test('305: a pull that is on its way when another screen pulls: a printer that looks itself unloads nothing for a tap', 'control=1', async (p, { s }) => {
  await feed305(p, s, 40); const got = sentTo(s), o = s.sim.o; onWay310(s, /FEED/, () => { o.indx_auto_retract.back_at_least[3] = 50; }); await p.tap('Retract'); await p.see('would pull the filament 60.0 mm back'); eq([got(/FEED/), is305(s)], [['SCREEN_FEED TOOL=3 LENGTH=-10 MAX_BACK=50'], ['PETG', 50]], 'as it was'); await p.tap('OK'); await p.ready('Retract'); await sleep(500);
  // (a hold says that it may, and what goes forth unloads nothing)
  eq(await hold305(p), true, 'a hold'); await p.tap('Retract'); await p.see('recorded as empty', 9000); await sleep(1500); eq([got(/FEED/).at(-1), is305(s)], ['SCREEN_FEED TOOL=3 LENGTH=-10', ['---', 0]], 'a hold does'); await p.ready('Extrude'); await p.tap('Extrude'); await sleep(3000); eq([got(/FEED/).at(-1), await errs(p)], ['SCREEN_FEED TOOL=3 LENGTH=10', []], 'and forth');
}, LOOKS310);
// (a printer that can look at how far back the filament is gets the limit here too: somebody can have said meanwhile what is in there)
for (const [what, printer, looks] of both310) await test(`305: filament comes out of a tool that is recorded as empty, by a tap${what}`, 'control=1', async (p, { s }) => {
  await feed305(p, s, 50, false, '---'); const got = sentTo(s); await p.tap('Retract'); await p.see('10 mm retracted so far', 9000); await sleep(2000); eq([got(/FEED/), is305(s), await errs(p)], [[`SCREEN_FEED TOOL=3 LENGTH=-10${looks ? ' MAX_BACK=50' : ''}`], ['---', 0], []], 'pulled');
}, printer);
// 310: each button whose command names no print, once in its own and once for another one that has begun meanwhile
//   on: the way to it.  gap: how long the connection is silent before the press (that page is over when it hears nothing for a moment).  sees: what it says before the press.  sends, and is: what the printer has then.  print: it is for a print,
// and else for the time without one
const heats310 = (tile, chip) => async (p) => { await p.ready(tile); await p.tap(tile); await p.see('currently'); await p.ready(chip); await p.tap(chip); await p.ready('Heat to'); }, adjust310 = async (p) => { await p.ready('Adjust'); await p.tap('Adjust'); await p.see('Cooling'); await sleep(500); };
const lost310 = async (p, s) => { s.sim.scenarios.lost(); await p.see('Paused'); await p.see('fell off the head'); await sleep(300); s.sim.o.extruder.target = 215; s.sim.publish(); await p.see('The nozzle heater is on', 20000); await p.ready('Turn off nozzle heater'); };
const BUTTONS310 = [
  { name: 'speed', print: true, on: adjust310, sees: 'Speed', press: (p) => p.slide('speed', .2), sends: 'M220 S120', state: 'PRINTING,M25', is: (o) => o.gcode_move.speed_factor, to: 1.2, other: 'Dockside changed the speed, and this printer’s software can’t prevent that. Check the speed of this print under Adjust.' },
  { name: 'speed, back to 100 %', print: true, on: async (p, s) => { await s.sim.script('M220 S130'); s.sim.publish(); await adjust310(p); await p.ready('100%'); }, sees: '130%', press: (p) => p.tap('100%'), sends: 'M220 S100', state: 'PRINTING,M25', is: (o) => o.gcode_move.speed_factor, to: 1, same: true, other: 'Check the speed of this print under Adjust.' },
  { name: 'flow', print: true, on: adjust310, sees: 'Flow', press: (p) => p.slide('flow', -.2), sends: 'M221 S92', state: 'PRINTING,M25', is: (o) => o.gcode_move.extrude_factor, to: .92, other: 'Dockside changed the flow, and this printer’s software can’t prevent that. Check the flow of this print under Adjust.' },
  { name: 'cooling', print: true, on: adjust310, sees: 'Cooling', press: (p) => p.slide('fan', -.3), sends: 'M106 S77', is: (o) => Math.round(o.fan.speed * 100) / 100, to: .3, other: 'Another print started just as Dockside changed the part cooling, and this printer’s software can’t prevent that. Check it on the Control page, under Fans and light.' },
  { name: 'the bed', print: true, on: heats310('Bed', 'PETG'), sees: 'Heat to 85 °C', press: (p) => p.tap('Heat to'), sends: 'M140 S85', is: (o) => o.heater_bed.target, to: 85, other: 'Dockside set the bed temperature, and this printer’s software can’t prevent that. Check the bed temperature of this print.' },
  { name: 'the nozzle', print: true, on: heats310('Nozzle T', 'ASA'), sees: 'Heat to 260 °C', press: (p) => p.tap('Heat to'), fan: true, sends: /^SET_INDX_TOOL_TEMPERATURE TOOL=\d TARGET=260$/, is: (o, x) => o.indx_toolchanger.targets[/TOOL=(\d)/.exec(x)[1]], to: 260, other: 'and this printer’s software can’t prevent that. Check the nozzle temperature of this print.' },
  { name: 'nozzle heater off, with the nozzle off the head', print: true, on: lost310, sees: 'The nozzle heater is on', gap: 100, press: (p) => p.tap('Turn off nozzle heater'), sends: 'M104 S0', state: 'PAUSE,M25', is: (o) => o.extruder.target, to: 0, other: 'Another print started just as the nozzle heater was turned off. Check its nozzle temperature.' },
  { name: 'part cooling on Control', on: async (p, s) => { s.sim.o.fan.speed = 0; s.sim.publish(); await p.js(`dockside.acts.go('control');dockside.acts.ctab('air');0`); await p.see('Part cooling'); await sleep(400); }, sees: 'Part cooling', press: (p) => p.slide('fan', .3), sends: 'M106 S77', is: (o) => Math.round(o.fan.speed * 100) / 100, to: .3, other: 'A print started just as Dockside changed the part cooling, and this printer’s software can’t prevent that.' },
  { name: 'Mark as empty', on: async (p, s) => { s.sim.o.filaments.loaded[1] = 'PLA'; s.sim.publish(); await sleep(400); await p.js('dockside.acts.tool(1);0'); await p.ready('Nothing in this tool?'); await p.tap('Nothing in this tool?'); await p.see('Mark tool 1 as empty?'); await p.ready('Mark as empty'); }, sees: 'This only clears the assignment', press: (p) => p.tap('Mark as empty'), sends: 'CLEAR_FILAMENT TOOL=1', is: (o) => o.filaments.loaded[1], to: '---', other: 'A print started just as Dockside marked T1 as empty, and this printer’s software can’t prevent that. Check whether this print uses T1.' },
  // (this one has asked by itself before, and its dialog says it)
  { name: 'the nozzle of a tool', on: async (p, s) => { Object.assign(s.sim.o.indx_nozzles.nozzles[1], { diameter: .4, high_flow: false }); s.sim.publish(); await sleep(400); await p.js(`dockside.acts.nzone(1);0`); await p.see('Nozzle for tool 1'); await p.tap('0.8'); }, sees: 'Set 0.8', press: (p) => p.tap('Set 0.8'), sends: 'SET_NOZZLE TOOL=1 DIAMETER=0.8', is: (o) => o.indx_nozzles.nozzles[1].diameter, to: .8, no: 'A new print has started', other: 'A print started just as Dockside changed the nozzle of T1, and this printer’s software can’t prevent that. Check whether this print uses T1, and its nozzle.' },
];
for (const [what, printer, looks] of both310) for (const b of BUTTONS310) await test(`310: ${b.name}, in time and for another print${what}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o, all = sentTo(s), bare = b.sends.source || b.sends, re = new RegExp(`(^|\\n)${bare.replace(/[$^]/g, '')}`), got = () => all(re), begin = async () => { if (b.print) await print310(p, s); else await p.see('Ready'); }, look = async () => { await b.on(p, s); await p.see(b.sees); };
  const line = () => (looks ? `_PRINT_CHECK JOB=${b.print ? o.indx_toolchanger.job : 'none'}${b.state ? ` STATE=${b.state}` : ''}${b.fan ? ' FAN=0' : ''}\n` : ''), fits = (x, head) => x.startsWith(head) && (b.sends.source ? b.sends.test(x.slice(head.length)) : x.slice(head.length) === b.sends);
  // in its own print, or without one
  await begin(); await look(); const head = line(); await b.press(p, s); await sleep(1500); eq([got().length, fits(got()[0] || '', head), b.is(o, got()[0]), await errs(p)], [1, true, b.to, []], `in time: ${got()}`); await clean310(p);
  // the connection stands still for a moment, and another print is there when it is back
  if (/heater off/.test(b.name)) { s.sim.hold(o.pause_resume.paused_tool); await s.sim.script('RESUME'); await p.see('Printing'); } await look(); s.quiet(); await sleep(b.gap || 1200); await b.press(p, s); await sleep(300); await other310(s); s.back(); await p.see(b.no || (b.print ? 'A different print is running now. No command was sent.' : 'A print has started meanwhile. No command was sent.')); await sleep(600);
  eq([got().length, b.same || b.is(o, got()[0]) !== b.to], [1, true], 'not for that one'); await clean310(p);
  // it is on its way by then
  if (b.print) await p.see('Printing'); else { await s.sim.script('CANCEL_PRINT'); await s.sim.script('SDCARD_RESET_FILE'); s.sim.publish(); await p.see('Ready'); }
  await look(); const late = line(); let has; onWay310(s, re, () => other310(s, 'cable_clip_4x.gcode'), () => { has = b.is(o, got()[1]); }); await b.press(p, s); await p.see(looks ? (b.print ? 'Another print has started since, so nothing was done' : 'A print has started since, so nothing was done') : b.other); await sleep(400);
  eq([got().length, fits(got()[1] || '', late), b.same || (has === b.to) === !looks, (await errs(p)).map((e) => e[0])], [2, true, true, [looks ? null : 'Check the print']], `on its way: ${got()}`);
}, printer);
// (all of them in one go, after a silence that is short and one that is long, and the same file once more)
for (const [gap, ms, file] of [['a short', 300, 'cable_clip_4x.gcode'], ['a long', 3600, 'm600_test.gcode']]) await test(`310: the adjustments stay with their print, after ${gap} silence: ${file}`, 'control=1', async (p, { s }) => {
  const g = s.sim.o.gcode_move, of = () => [g.speed_factor, g.extrude_factor, g.homing_origin[2]], set = async () => { await p.slide('speed', .2); await p.slide('flow', -.2); await p.slide('fan', -.3); await p.tap('+0.01'); }, re = /M22|M106|LIVE_Z/;
  await print310(p, s); await adjust310(p); const got = sentTo(s); s.quiet(); await sleep(ms); await set(); await sleep(300); await other310(s, file); s.back(); await p.see('A different print is running now. No command was sent.'); await sleep(900); eq([got(re), of()], [[], [1, 1, 0]], 'nothing of it'); await clean310(p);
  await adjust310(p); s.quiet(); await sleep(ms); await set(); s.back(); await sleep(1800); eq([of(), got(/M106/), await errs(p)], [[1.2, .92, .01], ['M106 S77'], []], 'its own print gets all of them');
}, NEW310);
for (const [what, printer, looks] of both310) await test(`310: speed and flow in a pause${what}`, 'control=1', async (p, { s }) => {
  const PAUSED = 'The print has paused meanwhile. You can change its speed and flow after you resume it. No command was sent.', line = looks ? '_PRINT_CHECK JOB=1 STATE=PRINTING,M25\n' : '';
  // (one that the page has not heard of yet)
  await print310(p, s); await adjust310(p); const got = sentTo(s), { notify } = s.sim; s.sim.notify = () => {}; await s.sim.script('PAUSE'); await p.slide('speed', .2); await sleep(700); eq([got(/M22/), await errs(p)], [[], [['Command not sent', PAUSED]]], 'not into the pause');
  s.sim.notify = notify; s.sim.publish(); await p.see(PAUSED); await clean310(p); await s.sim.script('RESUME'); await p.see('Printing');
  // (one that comes while it is on its way: a printer that looks says so)
  await adjust310(p); onWay310(s, /M220/, () => s.sim.script('PAUSE')); await p.slide('speed', .2); await p.see('Paused'); await sleep(900); eq([got(/M220/), await errs(p)], [[`${line}M220 S120`], looks ? [[null, 'The print is paused with PAUSE now, so nothing was done']] : []], 'behind it'); await clean310(p);
  await s.sim.script('RESUME'); await p.see('Printing'); eq(s.sim.o.gcode_move.speed_factor, 1, 'as it was before');
  // (in a pause of the file alone it is kept)
  await s.sim.script('M25'); await p.see('Paused'); await adjust310(p); await p.slide('flow', .2); await sleep(900); eq([got(/M221/), s.sim.o.gcode_move.extrude_factor, await errs(p)], [[`${line}M221 S108`], 1.08, []], 'after M25');
}, printer);
await test('310: pause, resume and cancel are scripts of their own, also for a printer that looks itself', 'control=1', async (p, { s }) => {
  await print310(p, s); const got = sentTo(s), re = /PAUSE|RESUME|CANCEL/; await p.tap('Pause'); await p.see('Paused'); await p.ready('Resume'); await p.tap('Resume'); await p.see('Printing'); await p.ready('Cancel print'); await p.tap('Cancel print'); await p.see('Cancel this print?'); await p.tap('Cancel print'); await p.see('Canceled'); eq(got(re), ['PAUSE JOB=1', 'RESUME JOB=1', 'CANCEL_PRINT JOB=1'], 'alone');
}, LOOKS310);
// (another tool in the head is no reason to heat neither: the command names its tool, and it is the same print)
for (const [name, tile, chip, sends] of [['the bed', 'Bed', 'PETG', 'M140 S85'], ['the nozzle', 'Nozzle T', 'ASA', 'SET_INDX_TOOL_TEMPERATURE TOOL=1 TARGET=260']]) await test(`310: heat for ${name}, while the print changes its tool`, 'control=1', async (p, { s }) => {
  await print310(p, s); s.sim.hold(1); s.sim.publish(); await sleep(500); await heats310(tile, chip)(p); const got = sentTo(s); s.quiet(); await sleep(1200); await p.tap('Heat to'); s.sim.hold(2); s.back(); await sleep(1200); const o = s.sim.o; eq([got(/M140|TOOL_TEMP/), await errs(p), o.heater_bed.target, o.extruder.target], [[sends], [], name === 'the bed' ? 85 : 60, 215], 'it goes out, and the nozzle that prints keeps its heat');
}, NEW310);
await test('310: the map: from another place the same distance is not where somebody has pointed', 'control=1', async (p, { s }) => {
  const g = s.sim.o.gcode_move, at = () => g.position.slice(0, 2).map(Math.round), point = (dx, dy) => p.js(`(()=>{const r=document.querySelector('.map').getBoundingClientRect();return [r.x+r.width*${dx},r.y+r.height*${dy}]})()`), hold = async (dx, dy) => { const [x, y] = await point(dx, dy); await p.touch(x, y, 760); };
  await p.see('Ready'); await s.sim.script('SCREEN_HOME'); s.sim.publish(); await p.js(`dockside.acts.go('control');dockside.acts.ctab('move');0`); await p.see('Touch and hold to move the printhead here'); await sleep(900); const got = sentTo(s); await hold(.6, .5); await sleep(1500); const there = at(); eq([got(/SCREEN_MOVE/).length, await errs(p)], [1, []], 'it goes there');
  await s.sim.script('SCREEN_MOVE X=-30'); s.sim.publish(); await sleep(900); eq(at()[0], there[0] - 30, 'and away'); const n = got(/SCREEN_MOVE/).length; s.quiet(); await sleep(1200); await hold(.6, .5); await sleep(200); await s.sim.script('SCREEN_MOVE X=-20'); s.sim.publish(); const now = at(); s.back(); await p.see('The printhead has moved meanwhile. No command was sent.'); await sleep(500); eq([got(/SCREEN_MOVE/).length, at()], [n, now], 'it stays'); await p.tap('OK');
  await sleep(600); s.quiet(); await sleep(1200); await hold(.6, .5); await sleep(200); s.back(); await sleep(1500); eq([got(/SCREEN_MOVE/).length, at(), await errs(p)], [n + 1, there, []], 'nobody else: it goes there, after the wait too');
}, NEW310);
// (a printer whose M600 takes no number is asked before.  One that takes it looks itself)
for (const [what, printer, job] of [['a printer that takes no number', { speed: 3, before: (sim) => next(sim, true) }, ''], ['the newest one', NEW310, ' JOB=1']]) await test(`310: a filament change is for its print: ${what}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o, ask = async () => { await p.ready('Change filament on T'); await p.tap('Change filament on T'); await p.see('The printer pauses and unloads the filament over the waste bin'); await p.ready('Change filament'); await sleep(500); }, n = () => o.indx_toolchanger.tool;
  await print310(p, s); const got = sentTo(s); await ask(); s.quiet(); await sleep(1200); await p.tap('Change filament'); await sleep(300); await other310(s); s.back(); await p.see(job ? 'the print that this was for is over' : 'A different print is running now. No command was sent.'); await sleep(500); eq([got(/M600/).length, o.print_stats.state, o['gcode_macro M600'].step || ''], [job ? 1 : 0, 'printing', ''], 'the next print goes on'); await p.js('dockside.set({flow:null});0'); await clean310(p);
  await p.see('Printing'); await ask(); const t = n(), k = got(/M600/).length; await p.tap('Change filament'); await p.see('Filament change'); await p.see('55 mm back', 20000).catch(() => p.see(/[Pp]ull|Replace/)); eq([got(/M600/).slice(k), o.pause_resume.is_paused], [[`M600 TOOL=${t}${job && ' JOB=2'}`], true], 'and in its own print it begins');
}, printer);
await test('310: Unload of a tool that is recorded as empty writes no material into a print', 'control=1', async (p, { s }) => {
  const o = s.sim.o, open = async () => { o.filaments.loaded[6] = '---'; o.indx_filament_sensors.filament_detected[6] = true; s.sim.publish(); await sleep(500); await p.js('s=dockside.s;s.prompt=null;dockside.acts.tool(6);0'); await p.ready('Unload'); await p.tap('Unload'); await p.see('Which filament is in tool 6?'); await p.tap('PETG'); await p.ready('Unload tool 6'); await sleep(500); };
  await p.see('Ready'); await open(); const got = sentTo(s); onWay310(s, /UNLOAD/, () => other310(s)); await p.tap('Unload tool 6'); await p.see('You can\'t do this while a print is running. A print has started since. Keep your hands out of the printer.'); eq([got(/UNLOAD/), o.filaments.loaded[6], o.print_stats.state], [['_SCREEN_CHECK\nSET_FILAMENT TOOL=6 TYPE=PETG\nUNLOAD_FILAMENT TOOL=6'], '---', 'printing'], 'as it was');
  await p.js('dockside.set({flow:null});0'); await clean310(p); await s.sim.script('CANCEL_PRINT'); await s.sim.script('SDCARD_RESET_FILE'); s.sim.publish(); await p.see('Ready'); await open(); await p.tap('Unload tool 6'); await p.see('Tool 6 is unloaded', 20000).catch(() => p.see(/Pull|unloaded/)); eq(got(/UNLOAD/).length, 2, 'without a print it does');
}, NEW310);
await test('310: Mark as empty is for the filament that was shown', 'control=1', async (p, { s }) => {
  const o = s.sim.o; await BUTTONS310.find((b) => b.name === 'Mark as empty').on(p, s); const got = sentTo(s); s.quiet(); await sleep(1200); await p.tap('Mark as empty'); o.filaments.loaded[1] = 'PETG'; s.sim.publish(); s.back(); await p.see('This tool changed meanwhile. No command was sent.'); eq([got(/CLEAR_FILAMENT/), o.filaments.loaded[1]], [[], 'PETG'], 'it stays');
}, NEW310);
// What another screen has set counts for the next step, too: for the most that is allowed, and for what takes a hold
await test('304: the height of another screen counts for the limits and for the hold', 'control=1', async (p, { s }) => {
  const row = () => p.js(`[...document.querySelectorAll('.zrow button')].map((b)=>b.disabled?'off':b.dataset.hold?'hold':'tap').join(' ')`);
  await height304(p, s); const got = sentTo(s), call = s.sim.call; let on = true; s.sim.call = async (m, a) => { const r = await call(m, a); if (on && /LIVE_Z/.test(a?.script || '')) { on = false; await other304(s, .97); await sleep(1200); } return r; };
  await p.tap('+0.01'); await p.see(LOST304); eq([await row304(p), await row()], ['+0.97 mm', 'tap tap tap off tap'], '1.02 mm is more than the printer takes'); await sleep(1600); await p.tap('+0.01'); await sleep(900); eq([got(/LIVE_Z/), at304(s)], [['SCREEN_LIVE_Z Z=0.01 JOB=1', 'SCREEN_LIVE_Z Z=0.98 JOB=1'], .98], 'on from there');
  // (a step from 0 is a tap.  The same one from where it is now is none)
  await p.tap('0 mm'); await sleep(900); eq([at304(s), await row()], [0, 'tap tap tap tap off'], 'back at 0'); const n = got(/LIVE_Z/).length; s.quiet(); await sleep(1200); await p.tap('−0.05'); await other304(s, -.14); s.back(); await p.see(LOST304); await sleep(500); eq([got(/LIVE_Z/).length, at304(s), await row304(p), await row()], [n, -.14, '−0.14 mm', 'hold tap tap tap tap'], 'not that tap');
  await p.brush('−0.05'); await sleep(600); eq([got(/LIVE_Z/).length, at304(s)], [n, -.14], 'a touch is too short'); await p.tap('−0.05'); await sleep(900); eq([got(/LIVE_Z/).slice(n), at304(s), await errs(p)], [['SCREEN_LIVE_Z Z=-0.19 JOB=1'], -.19, []], 'held');
}, NEW310);
for (const [what, printer] of both310) await test(`304: another screen sets the very same height${what}`, 'control=1', async (p, { s }) => {
  await height304(p, s); const got = sentTo(s); s.quiet(); await sleep(1200); await p.tap('+0.01'); await other304(s, .01); s.back(); await p.see(LOST304); await sleep(600); eq([got(/LIVE_Z/), at304(s), await row304(p), await errs(p)], [[], .01, '+0.01 mm', []], 'said as any other');
}, printer);
// (an answer without the part that a command goes by: what the page has of it is from before)
await test('304, 305, 310: an answer that leaves out what the command goes by', 'control=1', async (p, { s }) => {
  const PART = 'The printer didn’t report all of its status. No command was sent.', call = s.sim.call.bind(s.sim); let less = ''; s.sim.call = async (m, a) => { const r = await call(m, a); if (m !== 'printer.objects.query' || !r?.status?.[less]) return r; const c = structuredClone(r); delete c.status[less]; return c; };
  const got = sentTo(s), once = async (part, press, re, sends) => { less = part; const n = got(re).length; await press(); await p.see(PART); await sleep(400); eq([got(re).length, await errs(p)], [n, [['Command not sent', PART]]], `without ${part}`); less = ''; await p.tap('OK'); await sleep(300); await press(); await sleep(900); eq([got(re).slice(n).map((l) => (sends.test ? sends.test(l) : l === sends)), await errs(p)], [[true], []], `with ${part}: ${got(re).slice(n)}`); };
  await feed305(p, s, 20); await once('indx_auto_retract', () => p.tap('Retract'), /FEED/, 'SCREEN_FEED TOOL=3 LENGTH=-10'); await sleep(2000);
  await s.sim.script('SCREEN_HOME'); s.sim.publish(); await p.js(`dockside.acts.ctab('move');0`); await p.see('Touch and hold to move the printhead here'); await sleep(900);
  await once('gcode_move', async () => { const [x, y] = await p.js(`(()=>{const r=document.querySelector('.map').getBoundingClientRect();return [r.x+r.width*.6,r.y+r.height*.5]})()`); await p.touch(x, y, 760); }, /SCREEN_MOVE/, /^SCREEN_MOVE X=\S+ Y=\S+$/); await sleep(1500);
  await p.js(`dockside.acts.go('home');0`); await height304(p, s); await once('gcode_move', () => p.tap('+0.01'), /LIVE_Z/, 'SCREEN_LIVE_Z Z=0.01 JOB=1'); await once('pause_resume', () => p.slide('speed', .2), /M220/, 'M220 S120');
}, NEW310);
// (a printer without that count: its own limit is 10 mm, and no pull of it unloads a tool.  And one that pulls further and says
// no count: each pull is held)
for (const [what, before] of [['the port before it', (sim) => next(sim, true)], ['an old one', () => {}]]) await test(`305: a printer that doesn’t count how far the filament is back: ${what}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o; await p.see('Ready'); o.filaments.loaded[3] = 'PETG'; o.extruder.temperature = o.extruder.target = 230; s.sim.publish(); await sleep(400); await p.js(`dockside.acts.go('control');dockside.acts.ctab('feed');0`); await p.see('Watch the nozzle while feeding');
  // (the page asks for the temperatures of the materials as it opens.  The printer works for that moment, and nothing is fed behind it: 368)
  for (let i = 0; i < 100 && !await p.js('!!dockside.s.profiles'); i++) await sleep(50); await sleep(500); await p.ready('Retract'); const got = sentTo(s);
  eq(await hold305(p), false, 'a tap'); s.quiet(); await sleep(1200); await p.tap('Retract'); await s.sim.script('SCREEN_FEED TOOL=3 LENGTH=-10'); s.back(); await p.see('5 mm retracted so far'); await sleep(1500); eq([got(/FEED/), o.filaments.loaded[3], await errs(p)], [['SCREEN_FEED TOOL=3 LENGTH=-5'], 'PETG', []], 'pulled, as before');
}, { speed: 3, before });
await test('305: a printer that pulls further and doesn’t say how far it is back: each pull is held', 'control=1', async (p, { s }) => {
  const o = s.sim.o; await p.see('Ready'); o.filaments.loaded[3] = 'PETG'; o.extruder.temperature = o.extruder.target = 230; s.sim.publish(); await sleep(400); await p.js(`dockside.acts.go('control');dockside.acts.ctab('feed');0`); await p.see('Retracting this far can unload the filament'); await p.ready('Retract'); const got = sentTo(s);
  eq(await hold305(p), true, 'a hold'); await p.brush('Retract'); await sleep(500); eq(got(/FEED/), [], 'a tap does nothing'); await p.tap('Retract'); await p.see('5 mm retracted so far'); eq([got(/FEED/), await errs(p)], [['SCREEN_FEED TOOL=3 LENGTH=-5'], []], 'held');
}, { speed: 3, before: (sim) => { next(sim, true, true, true); delete sim.o.indx_auto_retract; } });
await test('305: just up to the limit, a printer that looks itself: a tap', 'control=1', async (p, { s }) => {
  await feed305(p, s, 40); const got = sentTo(s); await p.tap('Retract'); await p.see('10 mm retracted so far'); await sleep(1500); eq([got(/FEED/), is305(s), await hold305(p), await errs(p)], [['SCREEN_FEED TOOL=3 LENGTH=-10 MAX_BACK=50'], ['PETG', 50], true, []], 'pulled, and the next one is a hold');
}, LOOKS310);
// (a print that a computer sends has a number and no Adjust: what is said has to be a place that is there)
for (const [what, printer, looks] of both310) await test(`310: part cooling, and a print that a computer sends${what}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o, fan = () => Math.round(o.fan.speed * 100), begin = async (on) => { await s.sim.hostJob(on); s.sim.publish(); }; await p.see('Ready'); o.fan.speed = 0; s.sim.publish(); await p.js(`dockside.acts.go('control');dockside.acts.ctab('air');0`); await p.see('Part cooling'); await sleep(400); const got = sentTo(s);
  onWay310(s, /M106/, () => begin(true)); await p.slide('fan', .3); await p.see(looks ? 'A print has started since, so nothing was done' : 'A print started just as Dockside changed the part cooling, and this printer’s software can’t prevent that. Check it on the Control page, under Fans and light.'); await sleep(400); eq([got(/M106/), fan()], [[`${looks ? '_PRINT_CHECK JOB=none\n' : ''}M106 S77`], looks ? 0 : 30], 'on its way'); await clean310(p);
  await p.see('A computer is sending this print'); eq((await p.text()).includes('Adjust'), false, 'no Adjust there'); await p.tap('Control'); await p.see('Fans and light'); await p.see('Part cooling'); o.fan.speed = 0; s.sim.publish(); await sleep(400); await p.slide('fan', .5); await sleep(900); eq([got(/M106/).at(-1), fan(), await errs(p)], [`${looks ? '_PRINT_CHECK JOB=1\n' : ''}M106 S127`, 50, []], 'its own print');
  s.quiet(); await sleep(1200); await p.slide('fan', .2); await begin(false); await begin(true); s.back(); await p.see('A different print is running now. No command was sent.'); eq([got(/M106/).length, fan()], [2, 50], 'not the next one');
}, printer);
await test('310: what still waits for the answer of the printer doesn’t go out behind STOP', 'control=1', async (p, { s }) => {
  await height304(p, s); const got = sentTo(s); s.quiet(); await sleep(1000); await p.tap('+0.01'); await p.slide('speed', .2); await p.slide('fan', -.3); await p.js('dockside.acts.estop();0'); await sleep(200); await p.js('dockside.acts.estop();0'); await sleep(200); s.back(); await sleep(2000); eq([got(/LIVE_Z|M220|M106|stop/), at304(s), s.sim.o.gcode_move.speed_factor], [['printer.emergency_stop'], 0, 1], 'only STOP');
}, NEW310);
// (no answer at all: nothing goes out, and what could not be checked is said as it is, without a print and in one)
await test('310: the printer doesn’t answer: nothing goes out, without a print and in one', 'control=1', async (p, { s }) => {
  const none = async (says, re, press) => { s.quiet(); await press(); await p.see(says, 9000); s.back(); await sleep(900); eq([got(re), (await errs(p)).map((e) => e[0])], [[], ['Command not sent']], says); await p.tap('OK'); await sleep(300); await press(); await sleep(900); eq([got(re).length, await errs(p)], [1, []], 'with an answer it does'); };
  await feed305(p, s, 0); const got = sentTo(s); await none('Couldn’t check whether a print has started. No command was sent. Try again.', /FEED/, () => p.tap('Retract')); await p.js(`dockside.acts.go('home');0`); await height304(p, s); await none('Couldn’t check whether the print has changed. No command was sent. Try again.', /M220/, () => p.slide('speed', .2));
}, NEW310);
// --- 307, 308, 313: what is known of the filament that goes in, and what is not ---------------------------------
// (the sensor is moved by hand: what a screen has seen of it is not left to chance, and nobody waits for a question that comes after an answer)
const M600_313 = (s) => { const sim = s.sim; sim.hand = () => {}; const n = sim.o.indx_toolchanger.tool; return { n, sees: (v) => { sim.o.indx_filament_sensors.filament_detected[n] = v; }, was: sim.spoolsKept[n] }; };
const SURE313 = 'Filament detected at the inlet', LOOK313 = 'There’s filament at the inlet. Make sure it’s the new one.';
// (in place of an older test of this name, which left it to chance whether the second screen saw the empty inlet)
for (const [when, late] of [['before the new filament is in', false], ['after it was pushed in', true]]) await test(`130: ... and one that comes in the middle of a filament change, ${when}`, '', async (p, { s }) => {
  const sim = s.sim; sim.scenarios.print(); await p.see('Printing'); const { n, sees, was } = M600_313(s); if (!was?.name) throw new Error('no spool before'); sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); await p.see(LOOK313); eq(sim.spoolsKept[n]?.name, was.name, 'nobody has said it yet');
  const come = () => open(`printer=localhost:${PORT}&control=1&busy=1`); let q; sees(false); await p.see('No filament detected at the inlet');
  if (!late) { q = await come(); await q.see('No filament detected at the inlet', 20000); } sees(true); await p.see(SURE313); if (late) q = await come();
  try {
    await q.see(late ? LOOK313 : SURE313, 20000); await q.shot(`change-${late ? 'late' : 'early'}`); eq([(await q.text()).includes('old filament is still'), await q.js(`!![...document.querySelectorAll('.sense.good')].length`)], [false, !late], 'what it says of the inlet');
    await q.ready('Continue'); await q.tap('Continue'); await q.see('Is only the new color', 20000); await p.see('Is only the new color'); await sleep(800); eq([sim.spoolsKept[n], await q.js(`dockside.s.spools[${n}]`)], [null, null], 'gone when it was fed');
    await q.ready('Resume print'); await q.tap('Resume print'); await q.see('Printing', 20000); await sleep(1800); eq([sim.spoolsKept[n], await q.js(`dockside.s.spools[${n}]`)], [null, null], 'and nobody named the new one');
  } finally { await q.close(); }
});
await test('313: a screen that is loaded anew in a filament change asks for a look at the filament', 'control=1', async (p, { s }) => {
  s.sim.scenarios.print(); await p.see('Printing'); const { sees } = M600_313(s); s.sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); sees(false); await p.see('No filament detected at the inlet'); sees(true); await p.see(SURE313);
  await p.reload(); await p.see(LOOK313, 20000); sees(false); await p.see('No filament detected at the inlet'); sees(true); await p.see(SURE313); await p.ready('Continue'); await p.tap('Continue'); await p.see('Is only the new color', 20000);
});
// 308: which filament a load is for is known to every screen, or asked for
const T308 = [0, 6], NONE308 = 'This screen doesn’t know which spool it is.', WHICH308 = 'Which spool are you loading?', LOST308 = 'Couldn’t confirm which spool is in T';
const NEXT308 = { fdb: 'on', before: (sim) => next(sim, true, true) }, OLD308 = { fdb: 'on', before: (sim) => next(sim, true) };
const sent308 = (s) => { const box = [], call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/gcode.script/.test(m)) box.push(a.script); return call(m, a); }; return (re) => box.filter((x) => re.test(x)); };
const empty308 = (s, ts = T308) => { for (const n of ts) { s.sim.o.filaments.loaded[n] = '---'; s.sim.slots?.(); s.sim.keepSpool(n, null); s.sim.o.indx_filament_sensors.filament_detected[n] = false; } }, slots308 = (s, ts = T308) => ts.map((n) => s.sim.o.filaments.slots[n].spool_id ?? null);
const review308 = async (p, each, kind = 'load', ts = T308) => { await p.see('Ready'); await sleep(800); await p.js(`dockside.set({selecting:true,sel:new Set(${JSON.stringify(ts)})});dockside.acts.pick('${kind}')`); await sleep(400); if (each) await p.tap(`T${ts[0]}`); await sleep(400); await p.js(`dockside.acts.spool('dsp-3')`); if (each) { for (const end = Date.now() + 5000; await p.js('performance.now()-(dockside.ui.picker?.moved??Infinity)') < 550 || await p.js('dockside.ui.picker?.at') !== ts[1]; await sleep(30)) if (Date.now() > end) throw new Error('The next tool never had its turn'); await p.js(`dockside.acts.spool('dsp-1')`); } await sleep(600); };   // (half a second after the next tool had its turn: what comes sooner was meant for the last one)
const choose308 = async (p, each, kind = 'load', ts = T308) => { await review308(p, each, kind, ts); await p.tap(`${kind === 'load' ? 'Load' : 'Change'} ${ts.length > 1 ? `${ts.length} tools` : `tool ${ts[0]}`}`); };
const feeds308 = async (p, n, over = () => {}) => { await p.see(`into tool ${n}`, 20000); await sleep(900); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await over(); await sleep(600); await p.tap('Yes'); };
const again308 = async (p) => { await p.reload(); await p.see('STOP', 20000); }, says308 = async (p, words) => (await p.text()).includes(words), known308 = (p, ts = T308) => p.js(`${JSON.stringify(ts)}.map(n=>dockside.spoolNow(n)?.db?.spool??null)`);
const lf308 = (s) => s.sim.o['gcode_macro LOAD_FILAMENT'], till308 = async (fn, what, ms = 25000) => { for (const end = Date.now() + ms; !(await fn()); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); };
// (away: the connection of this screen goes, and it gets no other one before this is done.  Not even for a moment, in which it could hear something)
const away308 = async (p, s, fn) => {
  await p.js(`(()=>{const W=WebSocket;window.back308=()=>{window.WebSocket=W};window.WebSocket=class{constructor(){setTimeout(()=>this.onclose?.({}),50)}close(){}send(){}}})();0`); s.cut(); await sleep(300);
  try { await fn(); eq(await p.js('dockside.s.link'), 'down', 'it was away'); } finally { await p.js('back308()'); }
};
// (what this screen writes of a tool goes out so many ms late: to the database and to the printer)
const slow308 = (p, ms) => p.js(`window.lag308=${ms};window.sent308||=(()=>{const f=WebSocket.prototype.send;WebSocket.prototype.send=function(x){if(lag308&&/tool_spools|SET_FILAMENT_SPOOL/.test(x)&&!/get_item/.test(x))setTimeout(()=>f.call(this,x),lag308);else f.call(this,x)};return 1})();0`);
// (somebody answers at another screen)
const other308 = async (s) => { await till308(() => s.sim.o.indx_filament_sensors.filament_detected[lf308(s).tool], 'pushed in'); await s.sim.script(`_LOAD_FILAMENT_RUN LOAD=${lf308(s).load}`); await till308(() => lf308(s).check, 'fed'); s.sim.script(`_LOAD_FILAMENT_DONE LOAD=${lf308(s).load}`).catch(() => {}); };
await test('308: a page that is loaded anew at each question of a load of several tools', 'control=1', async (p, { s }) => {
  empty308(s); const sent = sent308(s); await choose308(p, true); await p.see('into tool 0', 20000); eq(sent(/^LOAD_ALL/), ['LOAD_ALL TOOLS=0,6 FILAMENT=PLA SPOOLS=sp-3,sp-1'], 'the printer is told');
  await again308(p); await p.see('Spool ID sp-3', 20000); eq(await says308(p, NONE308), false, 'it says which one'); await feeds308(p, 0, async () => { await again308(p); await p.see('Did filament', 20000); await p.see('Spool ID sp-3'); }); await p.see('into tool 6', 20000); await again308(p); await p.see('Roll 1, 853 g', 20000); await feeds308(p, 6); await sleep(2500);
  eq([slots308(s), await known308(p)], [['sp-3', 'sp-1'], ['sp-3', 'sp-1']], 'each tool has its own');
  // what comes later has nothing of it
  s.sim.o.filaments.loaded[6] = '---'; s.sim.slots(); s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA').catch(() => {}); await p.see(NONE308, 20000); eq(await says308(p, 'sp-1'), false, 'another load');
}, NEXT308);
await test('308: ... of a load of one tool, and of a change of several at the question for the old ones', 'control=1', async (p, { s }) => {
  empty308(s, [6]); const sent = sent308(s); await choose308(p, false, 'load', [6]); await p.see('into tool 6', 20000); eq(sent(/^LOAD_FIL/), ['LOAD_FILAMENT TOOL=6 FILAMENT=PLA SPOOL=sp-3'], 'one tool'); await again308(p); await p.see('Spool ID sp-3', 20000); await feeds308(p, 6); await sleep(2500); eq([slots308(s, [6]), await known308(p, [6])], [['sp-3'], ['sp-3']], 'it has that one'); await p.tap('Done');
  s.sim.keepSpool(6, null); await s.sim.script('SET_FILAMENT_SPOOL TOOL=6'); await sleep(900); await choose308(p, true, 'change', [1, 6]); await p.see('Pull the old filament', 25000); eq(sent(/^CHANGE_ALL/), ['CHANGE_ALL TOOLS=1,6 FILAMENT=PLA SPOOLS=sp-3,sp-1'], 'and a change'); await again308(p); await p.see('Pull the old filament', 20000); await p.ready('Continue'); await sleep(600); await p.tap('Continue');
  await p.see('into tool 1', 20000); await p.see('Spool ID sp-3'); await feeds308(p, 1); await p.see('into tool 6', 20000); await p.see('Roll 1, 853 g'); await feeds308(p, 6); await sleep(2500); eq([slots308(s, [1, 6]), await known308(p, [1, 6])], [['sp-3', 'sp-1'], ['sp-3', 'sp-1']], 'each has its own');
}, NEXT308);
await test('308: ... that is aborted, and another load of the same tools', 'control=1', async (p, { s }) => {
  empty308(s); await choose308(p, true); await p.see('into tool 0', 20000); await sleep(900); await p.tap('Abort'); await sleep(2500); await again308(p); s.sim.script('LOAD_ALL TOOLS=0,6 FILAMENT=PLA').catch(() => {}); await p.see(NONE308, 20000); await feeds308(p, 0); await feeds308(p, 6); await sleep(2500); eq(slots308(s), [null, null], 'none of the ones before');
}, NEXT308);
await test('308: a spool that the printer doesn’t have in its list goes without, and so does an id that is no word', 'control=1', async (p, { s }) => {
  empty308(s); const S = s.sim.o.filament_stock; let gone = 'sp-3'; Object.defineProperty(s.sim.o, 'filament_stock', { get: () => ({ reader: S.reader, scan: S.scan, spools: S.spools.filter((x) => x.spool_id !== gone) }), enumerable: true, configurable: true });
  const sent = sent308(s); await choose308(p, true); await p.see('into tool 0', 20000); eq(sent(/^LOAD_ALL/), ['LOAD_ALL TOOLS=0,6 FILAMENT=PLA SPOOLS=,sp-1'], 'the other one is told'); await p.see('Spool ID sp-3'); await feeds308(p, 0); await feeds308(p, 6); await sleep(2500); eq(slots308(s), ['sp-3', 'sp-1'], 'this screen names it, as before'); await p.tap('Done');
  // (in G-code a ; or a blank ends the word)
  gone = ''; s.sim.fdb.items.flatMap((x) => x.spools).find((r) => r.id === 'sp-3').id = 'sp 3;M112'; await p.js(`dockside.acts.fdbread()`); empty308(s); await sleep(800); await p.see('Ready'); await p.js(`dockside.acts.tool(6)`); await p.tap('Load'); await sleep(500); await p.js(`dockside.acts.spool('dsp 3;M112')`); await sleep(500); await p.tap('Load tool 6'); await p.see('into tool 6', 20000); eq(sent(/^LOAD_FIL/), ['LOAD_FILAMENT TOOL=6 FILAMENT=PLA'], 'without');
}, NEXT308);
await test('308: a printer that keeps no spool: the page asks which one it is, for this tool only', 'control=1', async (p, { s }) => {
  empty308(s); const sent = sent308(s); await choose308(p, false); await p.see('into tool 0', 20000); eq(sent(/^LOAD_ALL/), ['LOAD_ALL TOOLS=0,6 FILAMENT=PLA'], 'as before'); eq(await says308(p, NONE308), false, 'this page knows it');
  await again308(p); await p.see(NONE308, 20000); await p.shot('load-unknown'); await p.tap(WHICH308); await p.see('The printer is loading PLA.'); await p.shot('load-which'); await p.js(`dockside.acts.spoolin('dsp-3')`); await p.see('New spool'); await feeds308(p, 0);
  await p.see(NONE308, 20000); await p.tap(WHICH308); await p.see('The printer is loading PLA.'); s.sim.script('_LOAD_FILAMENT_RUN').catch(() => {}); await p.see('Did filament', 20000); eq(await p.js('dockside.ui.sheet?.k'), 'spoolin', 'the same tool still'); await p.js(`dockside.set({sheet:null})`); await sleep(600); await p.tap('Yes'); await sleep(4000); eq(slots308(s), ['sp-3', null], 'only that one');
}, OLD308);
await test('308: the list for the spool of one tool doesn’t stay for the next one', 'control=1', async (p, { s }) => {
  empty308(s); await p.see('Ready'); await sleep(500); s.sim.script('LOAD_ALL TOOLS=0,6 FILAMENT=PLA').catch(() => {}); await p.see(NONE308, 20000); await p.tap(WHICH308); await p.see('loading into tool 0?'); await other308(s); await p.see('Load PLA into tool 6', 20000); eq([await p.js('dockside.ui.sheet?.k??null'), await says308(p, 'loading into tool')], [null, false], 'closed'); await sleep(1500); eq(slots308(s), [null, null], 'and nothing was named');
}, OLD308);
// The connection is lost
await test('308: a row that goes on while the connection is away keeps what was chosen for each tool', 'control=1', async (p, { s }) => {
  empty308(s); await choose308(p, true); await p.see('into tool 0', 20000); await sleep(900); await away308(p, s, async () => { await other308(s); await till308(() => lf308(s).tool === 6 && lf308(s).waiting, 'the next tool'); });
  await p.see('into tool 6', 30000); await p.see('Roll 1, 853 g'); eq(await says308(p, NONE308), false, 'its own is known'); await feeds308(p, 6); await sleep(7500); eq([slots308(s), await known308(p), await says308(p, LOST308)], [['sp-3', 'sp-1'], ['sp-3', 'sp-1'], false], 'both, as the printer has noted the one before');
}, NEXT308);
await test('308: ... and says which tool nobody could name, on a printer that keeps no spool', 'control=1', async (p, { s }) => {
  empty308(s); await choose308(p, false); await p.see('into tool 0', 20000); await sleep(900); await away308(p, s, async () => { await other308(s); await till308(() => lf308(s).tool === 6 && lf308(s).waiting, 'the next tool'); });
  await p.see('into tool 6', 30000); await feeds308(p, 6); await p.see(`${LOST308}0. Set it on the tool’s page.`, 12000); await p.shot('load-unsure'); await p.tap('OK'); eq([s.sim.o.filaments.slots.filter((x, n) => T308.includes(n)).map((x) => x.name), await says308(p, LOST308)], [[null, 'Prusament PLA Jungle Green'], false], 'the last one has its filament, and nothing is written for the other');
}, OLD308);
// (the tool is parked a moment before the printer says that it is loaded: a page that is back in between hears it, and rightly names the spool)
const loaded308 = (s, n) => { const from = s.sim.store.length; return () => s.sim.store.slice(from).some((x) => x.message.includes(`Tool ${n} is loaded.`)); };
await test('308: ... and when all of it was over by then, and nobody or somebody has named it', 'control=1', async (p, { s }) => {
  for (const by of [null, 'Somebody’s Red']) {
    empty308(s, [6]); await sleep(600); await choose308(p, false, 'load', [6]); await p.see('into tool 6', 20000); await sleep(900);
    await away308(p, s, async () => { const said = loaded308(s, 6); await other308(s); await till308(() => said() && !lf308(s).check && !s.sim.busy && s.sim.o.indx_toolchanger.tool !== 6, 'parked'); if (by) { s.sim.keepSpool(6, { type: 'PLA', name: by, vendor: '', color: '#aa0000' }); await s.sim.script(`SET_FILAMENT_SPOOL TOOL=6 NAME="${by}" COLOR=aa0000`); } });
    await p.see('Ready', 30000); if (by) { await sleep(9500); eq([await says308(p, LOST308), s.sim.o.filaments.slots[6].name], [false, by], 'somebody has named it'); } else { await p.see(`${LOST308}6. Set it on the tool’s page.`, 12000); await p.tap('OK'); eq(s.sim.o.filaments.slots[6].name, null, 'nothing is written'); }
  }
  // (a row of two, and all of it)
  empty308(s); await sleep(600); await choose308(p, false); await p.see('into tool 0', 20000); await sleep(900); await away308(p, s, async () => { const said = loaded308(s, 6); for (const n of T308) { await till308(() => lf308(s).tool === n && lf308(s).waiting, 'its question'); await other308(s); } await till308(() => said() && !lf308(s).check && !s.sim.busy && s.sim.o.indx_toolchanger.tool !== 6, 'parked'); });
  await p.see('Couldn’t confirm which spools are in T0, T6. Set each one on its tool’s page.', 40000); await p.see('Check the spool in T0, T6');
}, OLD308);
// (each: a spool for each tool, which the printer notes with the load.  done: the first tool was loaded before the row was given up)
for (const [what, each, done] of [['each tool with its spool', true, false], ['one filament for all', false, false], ['given up at the second tool', true, true]]) await test(`308: ... and another load that somebody has begun meanwhile has nothing of it: ${what}`, 'control=1', async (p, { s }) => {
  empty308(s); await choose308(p, each); await p.see('into tool 0', 20000); await sleep(900);
  await away308(p, s, async () => { const asks = (n) => till308(() => lf308(s).tool === n && lf308(s).waiting, `the question for tool ${n}`); if (done) { await other308(s); await asks(6); } await s.sim.script(`_LOAD_FILAMENT_ABORT LOAD=${lf308(s).load}`); await sleep(400); s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA').catch(() => {}); await asks(6); });
  await p.see('into tool 6', 30000); await p.see(NONE308); eq([await says308(p, 'Roll 1, 853 g'), await says308(p, 'Jungle Green')], [false, false], 'nothing of the row'); await feeds308(p, 6); await sleep(3500); eq([slots308(s), await known308(p), s.sim.o.filaments.slots[6].name], [[done ? 'sp-3' : null, null], [done ? 'sp-3' : null, null], null], 'nothing is named');
}, NEXT308);
// Two screens
for (const [on, o] of [['next', NEXT308], ['the printer now', { fdb: 'on' }]]) await test(`308: what somebody names at another screen while a load asks is the newer word, ${on}`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const own = `dockside.s.own.list.push({id:'c308',type:'PLA',name:'Test Blue',vendor:'Examplevendor',color:'#2060d0',at:1})`; await p.js(`${own};0`); empty308(s, [6]); await p.see('Ready'); await sleep(800);
  // (begun with a filament that the printer isn't told of: the other screen can't know it, and says so of itself only)
  await p.js(`dockside.acts.tool(6)`); await p.tap('Load'); await sleep(500); await p.js(`dockside.acts.spool('-1')`); await sleep(500); await p.tap('Load tool 6'); await p.see('into tool 6', 20000); await q.see(NONE308, 20000); eq(await says308(p, NONE308), false, 'the one that began it knows');
  await sleep(600); await q.tap(WHICH308); await q.see('The printer is loading PLA.'); await q.js(`dockside.acts.spoolin('dsp-3')`); await q.see('New spool'); await slow308(p, 500); await feeds308(p, 6); await p.see('Tool 6 is loaded', 20000); await sleep(6500);
  eq([slots308(s, [6]), await known308(p, [6]), await known308(q, [6]), s.sim.spoolsKept[6]?.db?.spool], [['sp-3'], ['sp-3'], ['sp-3'], 'sp-3'], 'the one that was named last'); eq(Object.entries(s.sim.db.tool_spools).filter(([k, x]) => /^6_/.test(k) && !x.spool).map(([k]) => k), [], 'and nothing is left of the other one'); await p.see('Prusament PLA Jungle Green');
}), o);
await test('308: ... also when the screen that began it writes late, or comes back later', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const begins = async () => { empty308(s, [6]); await p.see('Ready'); await sleep(900); await choose308(p, false, 'load', [6]); await p.see('into tool 6', 20000); await q.see(NONE308, 20000); await sleep(600); await q.tap(WHICH308); await q.see('The printer is loading PLA.'); await q.js(`dockside.acts.spoolin('dsp-1')`); await q.see('New spool'); };
  await begins(); await slow308(p, 2200);
  await feeds308(q, 6); await till308(() => slots308(s, [6])[0], 'named'); await sleep(8500); eq([slots308(s, [6]), await known308(p, [6]), await known308(q, [6])], [['sp-1'], ['sp-1'], ['sp-1']], 'slow'); await slow308(p, 0); await p.js('dockside.set({flow:null})');
  // (its connection goes when it has just said that the filament came out: it missed the end, and names it when it is back)
  await begins(); await p.see('into tool 6'); await sleep(900); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament', 20000); await sleep(600); await p.tap('Yes');
  await away308(p, s, async () => { await till308(() => slots308(s, [6])[0] === 'sp-1', 'named at the other one'); await sleep(3500); }); await p.see('Ready', 20000); await sleep(6000); eq([slots308(s, [6]), await known308(p, [6]), await known308(q, [6])], [['sp-1'], ['sp-1'], ['sp-1']], 'away at the end');
}), { fdb: 'on' });
// (the screen that began it can't know what was said here, and has written its own at the end)
await test('308: ... and when the screen where it was named is away at the end, it says so later', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const begins = async (roll) => { empty308(s, [6]); await p.see('Ready'); await sleep(900); await choose308(p, false, 'load', [6]); await p.see('into tool 6', 20000); await q.see(NONE308, 20000); await sleep(600); await q.tap(WHICH308); await q.see('The printer is loading PLA.'); await q.js(`dockside.acts.spoolin('${roll}')`); await q.see('New spool'); await away308(q, s, async () => { await feeds308(p, 6); await p.see('Tool 6 is loaded', 20000); await sleep(1500); }); await p.tap('Done'); };
  await begins('dsp-1'); await q.see(`${LOST308}6. Set it on the tool’s page.`, 25000); eq([slots308(s, [6]), await known308(q, [6]), await says308(p, LOST308)], [['sp-3'], ['sp-3'], false], 'nothing is written over it'); await q.tap('OK');
  await begins('dsp-3'); await q.see('Ready', 20000); await sleep(9000); eq([slots308(s, [6]), await says308(q, LOST308)], [['sp-3'], false], 'both have said the same');
}), { fdb: 'on' });
// (a phone in a pocket: its page does nothing, and its connection is still there)
await test('308: ... and when the page that began it stood still until later', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  empty308(s, [6]); await choose308(p, false, 'load', [6]); await p.see('into tool 6', 20000); await q.see(NONE308, 20000); await sleep(600); await q.tap(WHICH308); await q.see('The printer is loading PLA.'); await q.js(`dockside.acts.spoolin('dsp-1')`); await q.see('New spool'); await q.ready('Continue'); await q.tap('Continue'); await q.see('Did filament', 20000); await sleep(600);
  let still = true; const over = p.js('for(const end=performance.now()+14000;performance.now()<end;);0').then(() => { still = false; }); await q.tap('Yes'); await till308(() => slots308(s, [6])[0] === 'sp-1', 'named'); await sleep(5500); eq(still, true, 'it still stands'); await over; await p.see('No tool in printhead', 20000); await sleep(4000); eq([slots308(s, [6]), await known308(p, [6]), await known308(q, [6])], [['sp-1'], ['sp-1'], ['sp-1']], 'the newer word stays');
}), { fdb: 'on' });
// What is chosen counts until the end of the load or the change, whoever has answered its last question
await test('308: the list for the spool stays until the load is over, and that of a filament change too', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const sim = s.sim; empty308(s, [6]); await p.see('Ready'); await sleep(500); sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA').catch(() => {}); await q.see('into tool 6', 20000); await sleep(900); await p.ready('Continue', 9000); await p.tap('Continue'); await q.see('Did filament', 20000); await q.tap(WHICH308); await q.see('loading into tool 6?'); const dock = sim.dock; sim.dock = async function (...a) { await sleep(2500); return dock.apply(this, a); };
  await p.tap('Yes'); await till308(() => q.js(`dockside.ui.flow?.step==='dock'`), 'parking'); await sleep(500); await q.tap('Prusament PLA Jungle Green'); await till308(() => slots308(s, [6])[0] === 'sp-3', 'named'); sim.dock = dock; await sleep(800); await p.js('dockside.set({flow:null})');
  sim.scenarios.print(); await p.see('Printing'); const { n, sees } = M600_313(s), end = sim.wait; sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); sees(false); await p.see('No filament detected at the inlet'); sees(true); await p.ready('Continue'); await p.tap('Continue'); await q.see('Is only the new color', 20000); await q.tap(WHICH308); await q.see('Keep the same material'); sim.wait = async function (...a) { await sleep(2500); return end.apply(this, a); };
  await p.ready('Resume print'); await p.tap('Resume print'); await till308(() => q.js(`dockside.ui.flow?.step==='resume'`), 'resuming'); await sleep(500); await q.tap('Prusament PLA Galaxy Black'); await till308(() => ['sp-1', 'sp-2'].includes(slots308(s, [n])[0]), 'named, too'); sim.wait = end; await q.see('Printing', 20000); eq(await q.js('dockside.ui.sheet?.k??null'), null, 'and closed');
}), { fdb: 'on' });
for (const by of [null, 'Somebody’s Red', 'another']) await test(`69: the spool that was named for a filament change, and this screen was away when it was over: ${by === null ? 'it is in the tool' : by === 'another' ? 'another change came after it' : 'another one was named since'}`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const sim = s.sim; await p.see('Ready'); await sim.SDCARD_PRINT_FILE({ FILENAME: 'brackets/shelf_bracket_v3.gcode' }); await p.see('Printing', 20000); await till308(() => sim.o.indx_toolchanger.tool >= 0, 'a tool in the head'); const { n, sees } = M600_313(s); sees(true);
  sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); await q.see('55 mm back', 20000); await sleep(600); await q.tap(WHICH308); await q.see('Keep the same material'); await q.js(`dockside.acts.spoolin('dsp-3')`); await q.see('New spool'); sees(false); await p.see('No filament detected at the inlet'); sees(true);
  const goes = async () => { await p.ready('Continue', 9000); await p.tap('Continue'); await p.see('Is only the new color', 20000); await sleep(600); await p.tap('Resume print'); await p.see('Printing', 20000); };
  await away308(q, s, async () => { await goes(); await sleep(1000); if (by === 'another') { sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); await goes(); await sleep(1000); } else if (by) { sim.keepSpool(n, { type: 'PLA', name: by, vendor: '', color: '#aa0000' }); await sim.script(`SET_FILAMENT_SPOOL TOOL=${n} NAME="${by}" COLOR=aa0000`); } });
  await q.see('Printing', 20000); await sleep(5000); eq([sim.o.filaments.slots[n].spool_id ?? null, sim.o.filaments.slots[n].name ?? null], by === null ? ['sp-3', 'Prusament PLA Jungle Green'] : [null, by === 'another' ? null : by], 'what the tool has');
}), { fdb: 'on' });
// A hold that sends nothing says so
await test('308: while the printer’s list is read the button says so, and a hold that sends nothing too', 'control=1', async (p, { s }) => {
  empty308(s, [6]); const sent = sent308(s), call = s.sim.call; let slow = 0; s.sim.call = async (m, a) => { if (slow && /query/.test(m) && a.objects?.filament_stock) await sleep(slow); return call.call(s.sim, m, a); };
  await review308(p, false, 'load', [6]); slow = 1200; await p.tap('Load tool 6'); await p.see('Checking the spool'); await p.shot('load-checks'); eq(await p.js(`document.querySelector('[data-act="run"]').disabled`), true, 'nobody presses twice'); await p.tap('Back'); await p.see('The filament choice changed. Nothing was sent.', 4000); await p.see('Which filament should go in'); eq(sent(/LOAD/), [], 'nothing');
  await p.gone('Nothing was sent.'); await p.js(`dockside.acts.spool('dsp-3')`); await sleep(600); await p.tap('Load tool 6'); await p.see('Checking the spool'); s.sim.o.filaments.loaded[6] = 'PETG'; s.sim.slots(); await p.see('Tool 6 has PETG now. Nothing was sent.', 4000); empty308(s, [6]); await p.gone('Nothing was sent.'); await p.js('dockside.set({sheet:null})');
  await review308(p, false, 'load', [6]); await p.tap('Load tool 6'); await p.see('Checking the spool'); s.cut(); await p.see('The connection was lost. Nothing was sent.', 6000); await p.see('Ready', 20000); await sleep(1500); eq(sent(/LOAD/), [], 'nothing at all');
  // (no answer at all: it goes without)
  await p.gone('Nothing was sent.'); await review308(p, false, 'load', [6]); slow = 60000; await p.tap('Load tool 6'); await p.see('into tool 6', 20000); eq(sent(/LOAD/), ['LOAD_FILAMENT TOOL=6 FILAMENT=PLA'], 'it is loaded all the same');
}, NEXT308);
// 307: the roll of a scheduled print that nobody knows any more, at every screen
await test('307: a roll that nobody knows any more is said on the other screen too, and after a reload', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await p.see('Ready'); await sleep(800); const roll = `{type:'PLA',name:'Prusament PLA Galaxy Black',vendor:'Prusament',color:'#2f3137',left:853,label:'Roll 1',db:{filament:'fdb-pla-1',spool:'sp-1'}}`;
  await p.js(`void dockside.setSpool(1,${roll})`); await till308(() => slots308(s, [1])[0] === 'sp-1', 'named'); await inHour(p); await sleep(600); const has = (await p.js('dockside.s.plate.due.has'))[1]; eq(has?.roll, 'sp-1', 'which roll it was'); await till308(() => q.js('!!dockside.s.plate.due'), 'the note at the other one'); for (const w of [p, q]) { await w.tap('Home').catch(() => {}); eq(await says308(w, 'scheduled, but'), false, 'before'); }
  await s.sim.script('SET_FILAMENT_SPOOL TOOL=1'); for (const w of [p, q]) await w.see('scheduled, but T1’s spool is now unknown', 9000); await p.reload(); await p.see('scheduled, but T1’s spool is now unknown', 20000);
  await q.js(`void dockside.setSpool(1,${roll})`); for (const w of [p, q]) await w.gone('is now unknown', 9000); eq(timer(s).file, CLIP, 'and it is still set');
}), NEXT308);
await test('279: a start time that couldn’t be read is not said to be from elsewhere', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await inHour(p); await sleep(500); const call = s.sim.call; let no = true; s.sim.call = async (m, a) => { if (no && m === 'server.database.get_item' && a.key === 'plate') throw { code: 500, message: 'busy' }; return call.call(s.sim, m, a); };
  await p.reload(); await p.see('is scheduled', 20000); await p.js(`dockside.acts.sheet('pending')`); await p.see('Dockside couldn’t read its start time yet.'); await p.shot('pending-unread'); eq(await says308(p, 'outside Dockside'), false, 'nothing that is not known'); no = false; await p.see('Starts at', 20000);
  // (nor while the answer is still on its way)
  let slow = 5000; const soon = s.sim.call; s.sim.call = async (m, a) => { if (slow && m === 'server.database.get_item' && a.key === 'plate') await sleep(slow); return soon.call(s.sim, m, a); };
  await p.reload(); await p.see('is scheduled', 20000); eq(await p.js('dockside.s.plate'), null, 'not here yet'); await p.js(`dockside.acts.sheet('pending')`); await p.see('Dockside couldn’t read its start time yet.', 3000); eq(await says308(p, 'outside Dockside'), false, 'nothing that is not known, again'); slow = 0; await p.see('Starts at', 20000);
  // (and one that really is)
  await p.js('dockside.set({sheet:null})'); await s.sim.script('PRINT_AFTER CANCEL=1').catch(() => {}); await sleep(600); await s.sim.script(`PRINT_AFTER FILE="${CLIP}" HOURS=1`).catch((e) => { throw new Error(e.message); }); await p.see('is scheduled', 9000); await p.js(`dockside.acts.sheet('pending')`); await p.see('Scheduled outside Dockside, so its start time isn’t known here.');
}, NEXT308);
// --- 314: what is read out by itself, and what is not as the page is only opened ---
const said314 = (p) => p.js(`[...document.querySelectorAll('.ear p')].map(x=>x.textContent)`), listen314 = (p) => p.js(`window.news314=[];for(const e of document.querySelectorAll('.ear'))new MutationObserver((l)=>l.forEach((m)=>m.addedNodes.forEach((n)=>news314.push(n.textContent)))).observe(e,{childList:true});0`), news314 = (p) => p.js('news314.splice(0)'), till314 = async (p, what, ms = 8000) => { for (const end = Date.now() + ms; !(await p.js(what)); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); };
await test('314: how a print goes on is read out, and not to who opens the page then', 'control=1', async (p, { s }) => {
  const at = async (word, fn) => { const q = await open(`printer=localhost:${PORT}&control=1&busy=1`); try { await q.see(word, 20000); await q.see('Nozzle'); await sleep(700); await fn(q); if (q.problems.length) throw new Error(q.problems.join()); } finally { await q.close(); } };
  await p.see('Ready'); s.sim.scenarios.print(); await p.see('Printing'); await listen314(p); await s.sim.script('PAUSE'); await p.see('Paused'); await sleep(300); eq(await news314(p), ['Paused'], 'here it is news');
  await at('Paused', async (q) => {
    eq(await said314(q), [], 'and there it is not'); await listen314(q); s.sim.hold(3); s.sim.publish(); await q.see('Paused with T1, but T3 is in the printhead'); eq(await news314(q), ['Paused with T1, but T3 is in the printhead'], 'what is wrong');
    s.sim.hold(1); s.sim.publish(); await q.gone('but T3 is'); await s.sim.script('RESUME'); await q.see('Printing', 20000); await news314(q); await s.sim.script('PAUSE'); await q.see('Paused'); await sleep(300); eq(await news314(q), ['Paused'], 'the next one is news there, too');
    s.sim.hold(3); s.sim.publish(); });
  // (what is wrong is read to who opens the page, whenever it has begun)
  await at('Paused', async (q) => eq(await said314(q), ['Paused with T1, but T3 is in the printhead'], 'what is wrong is there from the start'));
  s.sim.hold(1); s.sim.publish(); await s.sim.script('CANCEL_PRINT'); await p.see('Canceled'); await sleep(300); eq((await news314(p)).at(-1), 'Canceled', 'over'); await at('Canceled', async (q) => eq(await said314(q), [], 'an old one'));
}, { before: (sim) => next(sim, true, true) });
await test('314: a connection that comes back', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.sim.scenarios.print(); await p.see('Printing'); await listen314(p); s.cut(); await p.see('Printer connection lost'); eq((await news314(p))[0], 'Printer connection lost', 'no contact'); await p.see('Time left', 20000); await sleep(600); eq([(await news314(p)).filter((x) => x !== 'Checking printer status'), await said314(p)], [[], []], 'nothing has changed');
  // a print that has ended meanwhile
  s.quiet(); s.cut(); await p.see('Printer connection lost', 20000); s.sim.finish('complete'); s.sim.publish(); await news314(p); s.back(); await p.see('Finished', 20000); await sleep(600); eq((await said314(p)).filter((x) => /Finished|complete/i.test(x)), ['Finished'], 'is said');
}, { before: (sim) => next(sim, true, true) });
await test('314: a page that is opened in a print says nothing of a tool before it knows what the file uses', 'control=1', async (p, { s }) => {
  // (T3 and its backup don't fit together, and the file uses T0 only)
  Object.assign(s.sim.o.filaments.loaded, { 0: 'PLA', 1: 'PETG', 3: 'PLA', 4: 'PETG' }); for (const l of ['M864 R', 'M864 J A3 B4', 'SDCARD_PRINT_FILE FILENAME="runout_test.gcode"']) await s.sim.script(l); await p.see('Backup T3', 20000);
  const call = s.sim.call.bind(s.sim); let slow = true; s.sim.call = async (m, a) => { while (slow && m === 'server.files.metadata') await sleep(50); return call(m, a); };
  const q = await open(`printer=localhost:${PORT}&control=1&busy=1`); try {
    await q.see('Backup T3', 20000); await q.js(`window.all314=new Set();setInterval(()=>document.querySelectorAll('.ear p').forEach((x)=>all314.add(x.textContent)),20);0`); await sleep(1500); eq([await said314(q), (await q.text()).includes('If T3 runs out')], [[], false], 'not known yet');
    slow = false; await till314(q, `dockside.s.files.every((f)=>f.meta)`); await sleep(600); eq([await q.js('[...all314]'), (await q.text()).includes('If T3 runs out')], [[], false], 'it has no part in it'); s.sim.script('M864 J A0 B1'); await q.see('Check backup T1: PETG loaded, not PLA'); if (q.problems.length) throw new Error(q.problems.join());
  } finally { slow = false; await q.close(); }
}, { before: (sim) => { next(sim, true, true); sim.o.indx_nozzles = { ...sim.o.indx_nozzles, nozzles: sim.o.indx_nozzles.nozzles.map((x) => ({ ...x, diameter: .4 })) }; } });
await test('314: a pause of a print that a computer sends', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await listen314(p); s.sim.hostJob(true); s.sim.publish(); await p.see('Printing'); await sleep(300); eq(await news314(p), [], 'it prints'); s.sim.o.pause_resume.is_paused = true; s.sim.publish(); await p.see('Paused'); await sleep(400); eq(await news314(p), ['Paused'], 'said once');
  s.sim.o.pause_resume.is_paused = false; s.sim.publish(); await p.see('Printing'); await sleep(300); eq(await said314(p), [], 'over');
}, { before: (sim) => next(sim, true, true) });
// --- how far a canceled print got, over a lost connection ---
// (what this screen saw before counts only if it was there all the while: the print can have gone on without it)
for (const away of [true, false]) await test(`canceled: how far a print got, ${away ? 'and it went on and was canceled while the connection was lost: that isn’t known' : 'and the connection was back before that: as it was seen since'}`, 'control=1', async (p, { s }) => {
  const { sim } = s, far = () => p.js(`document.querySelector('.pct').innerText.replace(/\\s/g,'')`), cancel = () => sim.script('CANCEL_PRINT');
  await p.see('Ready'); sim.scenarios.print(); sim.publish(); await p.see('Printing'); await sleep(600); const was = await far(); eq(/^[1-9]\d?%$/.test(was), true, `before: ${was}`);
  s.cut(); await p.see('Printer connection lost'); if (away) await cancel(); for (const end = Date.now() + 20000; !(await p.js('dockside.s.synced')); await sleep(50)) if (Date.now() > end) throw new Error('no connection'); if (!away) { await p.see('Printing'); await sleep(600); await cancel(); }
  await p.see('Canceled', 9000); await sleep(300); const now = await far(); eq(away ? now : /^[1-9]\d?%$/.test(now), away ? '' : true, `then: ${now}`);
});
// --- a scheduled print that one screen cancels by itself is said at every screen that showed it ---
// (what each screen says of it.  behind: that one reads the record of the plate later, so the other one is first and has canceled it by then)
const goneAt = (w) => w.js(`dockside.s.errors.filter((e)=>e.title==='Scheduled print canceled').map((e)=>e.text)`), behind = (w, ms = 900) => w.js(`(()=>{const f=WebSocket.prototype.send;WebSocket.prototype.send=function(x){if(/get_item/.test(x)&&/"key":"plate"/.test(x))setTimeout(()=>f.call(this,x),${ms});else f.call(this,x)}})();0`);
const wasGone = (what, then = '', f = 'cable_clip_4x') => `${f} ${what}, so the scheduled print was canceled.${then}`, REPLACED = wasGone('was replaced after it was scheduled', ' Review the new file, then schedule it again.');
// (each says it, with the same words, and once: also when all of it is read some times more)
// (so many seconds go by, for the printer and for these screens.  And: the clock of a screen is wrong by so many minutes, from now on)
const passes350 = async (s, secs, ...pages) => { s.sim.passed += secs; s.sim.notify('notify_status_update', {}, s.sim.uptime()); for (const w of pages) await w.js(CLOCK350(`window.went=(window.went||0)+${secs}*1000`)); };
const CLOCK350 = (set) => `(()=>{window.clock0||=Date.now.bind(Date);${set};Date.now=()=>clock0()+(window.off||0)+(window.went||0);dockside.s.prefs.sleep=0;dispatchEvent(new PointerEvent('pointerdown'));dockside.set({})})()`, off350 = (w, min) => w.js(CLOCK350(`window.off=${min}*60000`));
const allSay = async (pages, text, ms = 12000) => { for (const end = Date.now() + ms; (await Promise.all(pages.map(goneAt))).some((l) => !l.length) && Date.now() < end;) await sleep(50); await sleep(4200); const l = await Promise.all(pages.map(goneAt)); eq(l, pages.map(() => [text ?? l[0][0]]), 'said once at each'); return l[0][0]; };
const noneSay = async (pages, what) => { await sleep(4600); eq(await Promise.all(pages.map(goneAt)), pages.map(() => []), what); };
const bothShow = async (p, q) => { await inHour(p); for (const w of [p, q]) { await w.js(`dockside.acts.go('home')`); await w.see(/for \d+:\d\d/); } }, okAt = async (pages) => { for (const w of pages) await w.js(`dockside.s.errors=[];dockside.set({sheet:null,flow:null,cal:null});dockside.acts.go('home');0`); };
const dropsClip = async (p, q, s) => { s.sim.edit(CLIP, { referenced_tools: [timer(s).id % 2 ? 7 : 6] }); for (const w of [p, q]) await w.see('was replaced after it was scheduled'); await okAt([p, q]); };
const elsewhere = (name, fn, more) => test(`canceled elsewhere: ${name}`, 'control=1', async (p, { s }) => two(p, s, (q) => fn(p, q, s)), more);
for (const [name, at] of [['the one where it was set', 0], ['the other one', 1]]) await elsewhere(`a file that was replaced, and first to see it is ${name}`, async (p, q, s) => {
  await bothShow(p, q); const sent = cmds(s), id = timer(s).id; await behind([q, p][at]); s.sim.edit(CLIP, { referenced_tools: [7] }); await allSay([p, q], REPLACED);
  eq([timer(s).file, sent, s.sim.db.plate.dropped?.id, s.sim.db.plate.due], ['', [`PRINT_AFTER CANCEL=1 ID=${id}`], id, null], 'canceled by one of them, and noted'); await [q, p][at].shot('canceled-elsewhere');
  // one more, and it is said again: also of the same file
  await okAt([p, q]); await bothShow(p, q); s.sim.edit(CLIP, { referenced_tools: [6] }); await allSay([p, q], REPLACED);
});
await elsewhere('closed at once, it does not come again', async (p, q, s) => {
  await bothShow(p, q); s.sim.edit(CLIP, { referenced_tools: [7] }); await Promise.all([p, q].map(async (w) => { await w.see('was replaced after it was scheduled'); await okAt([w]); })); await noneSay([p, q], 'said once');
});
await elsewhere('a file that was deleted', async (p, q, s) => { await bothShow(p, q); await behind(q); await s.sim.call('server.files.delete_file', { path: `gcodes/${CLIP}` }); await allSay([p, q], wasGone('was deleted after it was scheduled')); });
await elsewhere('its tools do not match any more', async (p, q, s) => {
  // (a minute before its time, which is the same moment at both)
  await bothShow(p, q); await passes350(s, 3540, p, q);
  s.sim.o.filaments.loaded[1] = 'ASA'; s.sim.publish(); await allSay([p, q], wasGone('no longer matches the tools (T1 needs PLA · ASA loaded)', ' Check the tools, then schedule it again.'));
});
await elsewhere('the printhead was left in a dock', async (p, q, s) => {
  await bothShow(p, q); await hand280(p); await p.js('dockside.acts.dockabort();0'); await allSay([p, q], wasGone('can’t start while the printhead may be in dock 2', ' Move the printhead away from the dock, then schedule it again.'), 20000); eq(timer(s).file, '', 'canceled');
});
await test('canceled elsewhere: one that was scheduled outside Dockside, and why it was canceled is noted late', '', async (p, { s }) => two(p, s, async (q) => {
  await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); for (const w of [p, q]) await w.see('is scheduled'); const call = s.sim.call; s.sim.call = async (m, a) => { if (/post_item/.test(m) && a.key === 'plate.dropped') await sleep(2000); return call.call(s.sim, m, a); };
  await hand280(q); await q.js('dockside.acts.dockabort();0'); await allSay([p, q], wasGone('can’t start while the printhead may be in dock 2', ' Move the printhead away from the dock, then schedule it again.'), 20000);
}));
await test('canceled elsewhere: the dock screws are tight', '', async (p, { s }) => two(p, s, async (q) => {
  // (scheduled outside Dockside: nobody knows when it starts, so it is not kept until shortly before)
  await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); for (const w of [p, q]) await w.see('is scheduled'); s.sim.keep('calibrate_screws', 1); s.sim.publish(); await allSay([p, q], wasGone('can’t start while the dock screws are tight', ' Tap Resume setup on the Home page, then schedule it again.'), 20000); eq(timer(s).file, '', 'canceled');
}));
await elsewhere('its tool assignments are lost', async (p, q, s) => {
  await p.js(`dockside.acts.go('files')`); await p.tap('runout_test'); await p.see('T0 has too little filament'); await p.js(`dockside.acts.maptool('0')`); await sleep(200); await p.js(`dockside.acts.mapto('0,2')`); await sleep(100); await p.tap('Switch to T1'); await p.tap('Done'); await p.see('Ready to print'); await p.tap('Start later'); await p.tap('1 h'); await p.see('is scheduled for'); await q.see(/for \d+:\d\d/);
  eq(await q.js('!!dockside.s.plate.due.plan'), true, 'set with tools of its own'); await behind(q, 1500); await s.sim.INDX_TOOL_MAPPING({ RESTORE: '1' }); s.sim.publish(); await allSay([p, q], wasGone('lost its tool assignments at the printer', ' Schedule it again.', 'runout_test'));
});
await elsewhere('Klipper started again, and this screen reads the record later', async (p, q, s) => {
  await bothShow(p, q); await behind(q, 4000); await s.sim.call('printer.firmware_restart'); const text = await allSay([p, q], undefined, 25000); eq([/^cable_clip_4x was scheduled for \d+:\d\d.* and won’t start\. The printer restarted/.test(text), s.sim.db.plate.dropped?.restart, s.sim.db.plate.due], [true, true, null], text);
});
await test('canceled elsewhere: a screen that only looks says it too, whatever the reason', '', async (p, { s }) => two(p, s, async (q) => {
  await inHour(q); await p.see(/for \d+:\d\d/); s.sim.edit(CLIP, { referenced_tools: [7] }); await allSay([p, q], REPLACED); await okAt([p, q]);
  await inHour(q); await p.see(/for \d+:\d\d/); await s.sim.call('printer.firmware_restart'); await allSay([p, q], undefined, 25000);
}));
// (q was away: its connection was lost, and comes back when it is told to)
const awayFor = async (p, q, s, fn) => {
  await q.js(`window.WS=WebSocket;window.WebSocket=class{constructor(){setTimeout(()=>this.onclose?.({}),50)}send(){}close(){}};0`); s.cut(); await q.see('Printer connection lost'); await p.see('is scheduled', 20000); await p.js('dockside.s.synced') || await p.see('Ready', 20000); for (const end = Date.now() + 15000; !(await p.js('dockside.s.synced&&!dockside.s.plate.unread&&!!dockside.s.listed')) && Date.now() < end;) await sleep(50);
  await fn(); await q.js('window.WebSocket=WS;0'); await q.gone('Printer connection lost', 20000);
};
const dropsAt = async (p, s) => { s.sim.edit(CLIP, { referenced_tools: [timer(s).id % 2 ? 7 : 6] }); await p.see('was replaced after it was scheduled'); await okAt([p]); };
await elsewhere('a screen that was away says it when it is back, and not after a reload', async (p, q, s) => {
  await bothShow(p, q); await awayFor(p, q, s, () => dropsAt(p, s)); await allSay([q], REPLACED, 20000); eq(await goneAt(p), [], 'not again at the first one'); await q.reload(); await q.see('Ready', 20000); await noneSay([p, q], 'it was said');
});
await elsewhere('... and not when somebody has scheduled it again and canceled that one by hand', async (p, q, s) => {
  await bothShow(p, q); await awayFor(p, q, s, async () => { await dropsAt(p, s); await inHour(p); await sleep(300); await p.tap('Cancel'); await p.gone('is scheduled'); }); await noneSay([p, q], 'that is over');
});
await elsewhere('... and not when that one was canceled by a screen: it is not the one that was shown here', async (p, q, s) => {
  await bothShow(p, q); const was = timer(s).id; await awayFor(p, q, s, async () => { await p.tap('Cancel'); await p.gone('is scheduled'); await inHour(p); await sleep(300); await dropsAt(p, s); }); eq([s.sim.db.plate.dropped.id > was, timer(s).id], [true, s.sim.db.plate.dropped.id], 'the next one'); await noneSay([p, q], 'another one');
});
await elsewhere('... and not when it has the same number, after another start of Klipper', async (p, q, s) => {
  await bothShow(p, q); const { id } = timer(s), count = s.sim.question; await awayFor(p, q, s, async () => {
    await s.sim.call('printer.firmware_restart'); await p.see('The printer restarted', 20000); await okAt([p]); await p.js('void dockside.acts.plateok()'); await sleep(500); s.sim.question = () => id; await inHour(p); await sleep(300); s.sim.question = count; await dropsAt(p, s); });
  eq([s.sim.db.plate.dropped.id, s.sim.db.plate.dropped.restart ?? null], [id, null], 'the same number'); await noneSay([p, q], 'another one');
});
await elsewhere('... and not when another print has run since', async (p, q, s) => {
  await bothShow(p, q); await awayFor(p, q, s, async () => { await dropsAt(p, s); s.sim.scenarios.print(); await p.see('Printing'); await s.sim.script('CANCEL_PRINT'); await p.see('Canceled'); }); await noneSay([p, q], 'that is over');
});
await elsewhere('the connection is lost before the answer to the cancel', async (p, q, s) => {
  await bothShow(p, q); await behind(q); const call = s.sim.call; let cut = 0; s.sim.call = async (m, a) => { const r = await call.call(s.sim, m, a); if (/CANCEL=1/.test(a?.script) && !cut++) { s.cut(); await sleep(100); } return r; };
  s.sim.edit(CLIP, { referenced_tools: [7] }); await allSay([p, q], REPLACED, 25000); eq([cut, timer(s).file], [1, ''], 'sent once');
});
// (the printer's database doesn't answer, for longer than the record is read when there is nothing new in it.  The first
// time it takes no note either, and is slow with it afterward)
for (const lost of [false, true]) await test(`canceled elsewhere: the record can not be read for a while${lost ? ', and the connection was lost before the answer to the cancel' : ''}`, '', async (p, { s }) => two(p, s, async (q) => {
  await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); for (const w of [p, q]) await w.see('is scheduled'); await hand280(q); const call = s.sim.call; let no = 0, cut = 0;
  s.sim.call = async (m, a) => { if (/^plate/.test(a?.key) && (/get_item/.test(m) || (!lost && /post_item/.test(m)))) { no++; throw { code: 500, message: 'busy' }; } const r = await call.call(s.sim, m, a); if (lost && /CANCEL=1/.test(a?.script) && !cut++) { s.cut(); await sleep(100); } return r; };
  await q.js('dockside.acts.dockabort();0'); for (const end = Date.now() + 15000; timer(s).file && Date.now() < end;) await sleep(50); await sleep(17000); eq([timer(s).file, cut, no > 5, (await goneAt(p)).length], ['', +lost, true, 0], 'canceled, and the other one does not know why yet');
  s.sim.call = async (m, a) => { if (!lost && /post_item/.test(m) && a.key === 'plate.dropped') await sleep(9000); return call.call(s.sim, m, a); }; await allSay([p, q], wasGone('can’t start while the printhead may be in dock 2', ' Move the printhead away from the dock, then schedule it again.'), 40000); eq(!!s.sim.db.plate.dropped, true, 'noted');
}));
// ... and nothing of the kind.  (Before each of them the same file was canceled by a screen once: that note is still there)
await elsewhere('nothing is said when the print begins', async (p, q, s) => {
  await bothShow(p, q); await dropsClip(p, q, s); await bothShow(p, q); eq(!!s.sim.db.plate.dropped, true, 'the old note'); timer(s).file = ''; void s.sim.late(CLIP).catch(() => {}); for (const w of [p, q]) await w.see('Printing'); await noneSay([p, q], 'it prints');
  await s.sim.script('CANCEL_PRINT'); for (const w of [p, q]) await w.see('Canceled'); await noneSay([p, q], 'and after it');
});
await elsewhere('nothing is said when it waits for the plate, and when that is canceled', async (p, q, s) => {
  await bothShow(p, q); await dropsClip(p, q, s); await waits158(p, q, s); await noneSay([p, q], 'it waits'); await q.tap('Cancel'); await p.gone('needs a clear plate', 40000); await noneSay([p, q], 'canceled by hand');
});
await elsewhere('nothing is said when somebody cancels it, or sets it for another time', async (p, q, s) => {
  await bothShow(p, q); await dropsClip(p, q, s); await bothShow(p, q); await q.tap('Cancel'); for (const w of [p, q]) await w.gone('is scheduled'); await noneSay([p, q], 'canceled by hand');
  await bothShow(p, q); await q.tap('Cancel'); await q.gone('is scheduled'); await q.js(`dockside.acts.go('files')`); await q.tap('cable_clip_4x'); await q.tap('Start later'); await q.tap('2 h'); for (const w of [p, q]) await w.see('is scheduled'); await noneSay([p, q], 'another time'); eq(timer(s).file, CLIP, 'and it stays');
});
await elsewhere('the same number after another start of Klipper is another print', async (p, q, s) => {
  await bothShow(p, q); await dropsClip(p, q, s); const { id } = s.sim.db.plate.dropped; await s.sim.call('printer.firmware_restart'); await sleep(4500); for (const w of [p, q]) await w.see('Ready', 20000); await sleep(500); await p.js('void dockside.acts.plateok()'); await sleep(500);
  const count = s.sim.question; s.sim.question = () => id; await bothShow(p, q); s.sim.question = count; eq([timer(s).id, s.sim.db.plate.dropped.id], [id, id], 'the same number'); await q.tap('Cancel'); for (const w of [p, q]) await w.gone('is scheduled'); await noneSay([p, q], 'canceled by hand');
});
await elsewhere('who cancels it by hand hears nothing of another screen that did it at that moment', async (p, q, s) => {
  await bothShow(p, q); const o = s.sim.o, { file, id } = timer(s); s.sim.db.plate.dropped = { file, id, at: s.sim.db.plate.due.at, mark: { hosts: o.indx_toolchanger.host_prints, jobs: o.print_stats.job_count ?? null, id: o.indx_toolchanger.extruded_id }, what: 'was replaced after it was scheduled', then: ' Review the new file, then schedule it again.', more: 'of a later version' };
  await noneSay([p, q], 'it is still scheduled'); await p.tap('Cancel'); await allSay([q], REPLACED); eq(await goneAt(p), [], 'canceled here');
});
await elsewhere('without a reason in the record nothing is guessed', async (p, q, s) => {
  // (the first screen is a page from before there was that note)
  const call = s.sim.call; s.sim.call = (m, a) => (/post_item/.test(m) && a.key === 'plate.dropped' ? Promise.resolve({}) : call.call(s.sim, m, a));
  await bothShow(p, q); await behind(q); s.sim.edit(CLIP, { referenced_tools: [7] }); await allSay([p], REPLACED); eq([await goneAt(q), timer(s).file, 'dropped' in s.sim.db.plate], [[], '', false], 'silent as before'); await okAt([p, q]);
  await bothShow(p, q); await p.tap('Cancel'); for (const w of [p, q]) await w.gone('is scheduled'); await noneSay([p, q], 'and it goes on as ever');
});
// 318: what one screen is refused is no matter of the others
await test('318: a step of the height that is refused is said at its screen only, and not where the other one was set', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await p.see('Ready'); s.sim.scenarios.print(); for (const w of [p, q]) { await w.see('Printing', 20000); await w.tap('Adjust'); await w.see('Nozzle height'); } await sleep(600);
  const call = s.sim.call.bind(s.sim); let on = true; s.sim.call = async (m, a) => { if (on && /LIVE_Z/.test(a?.script || '')) { on = false; await q.tap('+0.05'); await sleep(700); } return call(m, a); };
  await p.tap('+0.01'); await sleep(2200); eq([at304(s), await errs(q), await errs(p)], [.05, [], []], 'no message at the screen that has set it'); eq(await q.js(`!!document.querySelector('.over .dlg h2')&&/rejected/.test(document.querySelector('.over .dlg h2').textContent)`), false, 'and no dialog');
}), LOOKS310);
await test('318: a tap on the bar for speed or flow undoes nobody else’s, and one’s own quick taps all count', 'control=1', async (p, { s }) => {
  const o = s.sim.o, tap = async (name, side = .95) => { const b = await p.js(`(()=>{const r=document.querySelector('[data-slide="${name}"]').getBoundingClientRect();return [r.x+r.width*${side},r.y+r.height/2]})()`); await p.touch(b[0], b[1], 60); };
  await p.see('Ready'); s.sim.scenarios.print(); await p.see('Printing', 20000); await sleep(500); await p.tap('Adjust'); await p.see('Cooling'); await sleep(500); const got = sentTo(s), now = () => [Math.round(o.gcode_move.speed_factor * 100), Math.round(o.gcode_move.extrude_factor * 100)];
  for (const [name, other, key] of [['flow', 'M221 S112', 'flow'], ['speed', 'M220 S140', 'speed']]) for (const how of ['tap', 'key']) {
    const n = got(/^M22/).length; s.quiet(); await sleep(1200); if (how === 'tap') await tap(name); else { await p.focus(`[data-slide=${name}]`); await p.key('ArrowRight'); } await sleep(how === 'key' ? 500 : 150); await s.sim.script(other); s.sim.publish(); const was = now(); s.back(); await p.see(`The ${key} has changed meanwhile. Check it, then adjust it again.`); eq([got(/^M22/).length, now()], [n, was], `${name}, ${how}: nothing went out`); await p.tap('OK'); await sleep(500); await s.sim.script(name === 'flow' ? 'M221 S100' : 'M220 S100'); s.sim.publish(); await sleep(500);
  }
  // (a finger that slips a little chooses nothing else either)
  for (const [name, other, slip] of [['speed', 'M220 S140', 10], ['flow', 'M221 S112', 9], ['flow', 'M221 S112', 12]]) { const n = got(/^M22/).length, b = await p.js(`(()=>{const e=document.querySelector('[data-slide="${name}"]'),r=e.getBoundingClientRect();return [r.x+r.width*(e.dataset.v-e.dataset.min)/(e.dataset.max-e.dataset.min),r.y+r.height/2]})()`), x = Number.isFinite(b[0]) ? b[0] : await p.js(`(()=>{const r=document.querySelector('[data-slide="${name}"]').getBoundingClientRect();return r.x+r.width/2})()`);
    const f = p.fingers([p.line([x, b[1]], [x + slip, b[1]])], 500); await sleep(180); await s.sim.script(other); s.sim.publish(); const was = now(); await f; await p.see(`The ${name} has changed meanwhile.`); eq([got(/^M22/).length, now()], [n, was], `${name}, a slip: nothing went out`); await p.tap('OK'); await sleep(500); await s.sim.script(name === 'flow' ? 'M221 S100' : 'M220 S100'); s.sim.publish(); await sleep(500); }
  s.lag(150); for (const n of ['flow', 'flow', 'flow', 'speed', 'speed']) { await tap(n, .97); await sleep(70); } await sleep(2500); eq([now(), await errs(p)], [[110, 103], []], 'own quick taps'); s.lag(500); for (let i = 0; i < 3; i++) { await tap('flow', .97); await sleep(700); } await sleep(2500); eq([now(), await errs(p)], [[110, 106], []], 'and slow ones'); s.lag(0);
  // (the file sets the cooling all the time: a tap there is no less meant)
  s.quiet(); await sleep(1200); await tap('fan', .97); await sleep(150); await s.sim.script('M106 S102'); s.sim.publish(); s.back(); await sleep(1500); eq([got(/M106/).length, await errs(p)], [1, []], 'the cooling fan');
}, NEW310);
// --- what a macro of the printer refuses, in the form in which it comes over the connection: "Error evaluating 'gcode_macro
// ...': gcode.CommandError: ...", and a line feed behind it in the answer -------------------------------------------------
const FORM = /Error evaluating|CommandError|gcode_macro/, texts = async (p) => (await errs(p)).map((e) => e[1]);
await test('answer: what a macro refuses is said in its own words, once, and only where it was asked', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await feed305(p, s, 40); onWay310(s, /FEED/, () => { s.sim.o.indx_auto_retract.back_at_least[3] = 50; }); await p.tap('Retract'); await p.see('would pull the filament 60.0 mm back'); await sleep(900);
  eq([await texts(p), await texts(q)], [['SCREEN_FEED: this would pull the filament 60.0 mm back from the nozzle, and more than 50 mm can unload the tool. Nothing was moved.'], []], 'here, and not at the other screen'); const t = await p.text(); eq([FORM.test(t), t.includes('Before that')], [false, false], 'nothing of Klipper, and nothing twice'); await p.shot('answer-feed'); await p.tap('OK');
  // (what is nobody's answer, both have.  The list of messages keeps it as it came)
  await s.sim.script('SCREEN_LIVE_Z Z=.01').catch(() => {}); for (const w of [p, q]) await w.see('The nozzle height can only be changed during a print'); eq([await texts(p), await texts(q)], [['The nozzle height can only be changed during a print'], ['The nozzle height can only be changed during a print']], 'both'); eq(await p.js(`dockside.s.log.at(-1)`), "!! Error evaluating 'gcode_macro SCREEN_LIVE_Z:gcode': gcode.CommandError: The nozzle height can only be changed during a print", 'as it came');
}), LOOKS310);
await test('answer: an error with two lines is one error, with both of them where it was asked', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await p.see('Ready'); for (const k of ['SET_LED', 'SET_PIN']) if (s.sim[k]) s.sim[k] = async () => { throw new Error("Extrude below minimum temp\nSee the 'min_extrude_temp' config option for details"); };
  await p.tap('Chamber light'); await p.see('See the '); await sleep(900); eq([await texts(p), await texts(q)], [["Extrude below minimum temp\nSee the 'min_extrude_temp' config option for details"], ['Extrude below minimum temp']], 'one each'); eq((await p.text()).includes('Before that'), false, 'not twice');
}), NEW310);
await test('answer: what a macro inside another one refuses comes several times, and is said once', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const lines = () => p.js(`dockside.s.log.filter(x=>x.startsWith('!! ')).length`), quiet = (l) => p.js(`(async()=>{const m=performance.getEntriesByType('resource').map(e=>e.name).find(x=>/\\/app\\/store\\.js/.test(x));return (await import(m)).quietly(${JSON.stringify(l)})})()`);
  eq(await quiet('PRINT_AFTER FILE="not_there.gcode" MINUTES=5'), "The printer can't open the file not_there.gcode. Check that it is in the G-code folder.", 'the answer'); await sleep(1000); eq([await lines(), await texts(p)], [2, []], 'twice on the console, and left to who asked');
  // (the same with the answer before the console, and with one that has two lines)
  const say = s.sim.respond.bind(s.sim); s.sim.respond = (l) => void setTimeout(() => say(l), 250); await quiet('PRINT_AFTER FILE="not_there.gcode" MINUTES=5'); await sleep(1200); eq([await lines(), await texts(p)], [4, []], 'the console later'); s.sim.respond = say;
  s.sim.M221 = async () => { throw new Error('Extrude below minimum temp\nSee the option for details'); }; eq(await quiet('M221 S100'), 'Extrude below minimum temp\nSee the option for details', 'all of it'); await sleep(1000); eq(await texts(p), [], 'two lines');
  // and a command that says it by itself: once, too
const from = await lines(); await s.sim.script('SCREEN_FEED TOOL=3 LENGTH=-5').catch(() => {}); await p.see('Heat it to at least'); await sleep(600); const e = await texts(p); eq([e.length, /^SCREEN_FEED: the nozzle is at /.test(e[0]), await lines() - from], [1, true, 2], 'once');
}, LOOKS310);
await test('answer: a refusal whose command lost its connection is still said where it was asked', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await feed305(p, s, 40); const o = s.sim.o; let on = true; const call = s.sim.call.bind(s.sim); s.sim.call = async (m, a) => { if (!on || !/FEED/.test(a?.script || '')) return call(m, a); on = false; await sleep(1500); o.indx_auto_retract.back_at_least[3] = 50; return call(m, a); };
  await p.tap('Retract'); await sleep(300); for (const k of [...s.sockets || []]) k.destroy?.(); s.cut(); await p.see('would pull the filament 60.0 mm back', 15000); await sleep(900); eq([await texts(p), (await texts(q)).filter((x) => /would pull/.test(x)).length <= 1], [['SCREEN_FEED: this would pull the filament 60.0 mm back from the nozzle, and more than 50 mm can unload the tool. Nothing was moved.'], true], 'here'); await p.tap('OK');
  // once: the next one is for somebody else again
  await sleep(500); for (const w of [p, q]) await w.js('dockside.s.errors=[];dockside.set({});0'); await s.sim.script('SCREEN_FEED TOOL=3 LENGTH=-10 MAX_BACK=50').catch(() => {}); await sleep(900); eq([await texts(p), await texts(q)], [[], []], 'not for good');
}), LOOKS310);
await test('answer: two commands of one screen that are refused with the same words', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const NO = 'The load of tool 6 is waiting for an answer. Finish or abort it first.'; s.sim.screenCheck = () => { throw new Error(NO); };
  // (the one is said by the page, the other by who asked it quietly: that takes nothing of the first one away)
  await p.js(`(async()=>{const m=performance.getEntriesByType('resource').map(e=>e.name).find(x=>/\\/app\\/store\\.js/.test(x)),x=await import(m);window.both=Promise.all([x.gcode('SCREEN_HOME'),x.quietly('SCREEN_PARK')])})()`); eq(await p.js('both'), [false, NO], 'both refused'); await sleep(1000); eq(await texts(p), [NO], 'the first one stays');
}, LOOKS310);
await test('answer: only a command that was lost with the connection is still owed an answer', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const old = 'No tool change is waiting to be repeated', other = 'That print is over, so nothing was done', twice = (l) => { for (let i = 0; i < 2; i++) s.sim.respond(`!! ${l}`); }, send = (l) => p.js(`(async()=>{const m=performance.getEntriesByType('resource').map(e=>e.name).find(x=>/\\/app\\/store\\.js/.test(x)),x=await import(m);void x.gcode(${JSON.stringify(l)})})()`);
  s.sim.G4 = (a) => s.sim.wait(a.P * s.sim.speed / 1000);   // (this one takes its time)
  // two of them, and each refusal comes twice
  await send('G4 P2500'); await send('G4 P2600'); await sleep(400); s.cut(); await p.see('Printer connection lost'); for (const end = Date.now() + 20000; !(await p.js('dockside.s.synced')); await sleep(50)) if (Date.now() > end) throw new Error('no connection'); await sleep(300); twice(old); await sleep(200); twice(other); await sleep(900); eq(await texts(p), [old, other], 'both are said'); twice(old); await sleep(700); eq((await texts(p)).length, 2, 'and no more'); await p.js('dockside.s.errors=[];dockside.set({});0');
  // a stop has ended it, and a Klipper that was started anew owes nothing
  await sleep(1200); await send('G4 P2500\nG4 P100'); await sleep(300); s.sim.shutdown('Shutdown due to webhooks request'); await p.see('Restart firmware'); await sleep(3500); s.sim.restart(); await p.see('Ready', 20000); await sleep(1500); eq(await texts(p), [], 'the stop has its own page'); twice(old); await sleep(900); eq(await texts(p), [], 'not for this screen');
  // ... also when all of that was while this screen had no connection
  await send('G4 P60000'); await sleep(400); await p.js(`window.WS=WebSocket;window.WebSocket=class{constructor(){setTimeout(()=>this.onclose?.({}),50)}send(){}close(){}};0`); s.cut(); await p.see('Printer connection lost'); s.sim.restart(); await sleep(4200); await p.js('window.WebSocket=WS;0'); for (const end = Date.now() + 20000; !(await p.js('dockside.s.synced')); await sleep(50)) if (Date.now() > end) throw new Error('no connection'); await sleep(900); twice(other); await sleep(900); eq(await texts(p), [], 'nor for what it sent to the Klipper before');
}, LOOKS310);
await test('answer: a scheduled print that another screen has set again is told from a refusal by the printer', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const no = await p.js(`(async()=>{const m=Object.keys(performance.getEntriesByType('resource').reduce((o,e)=>(/\\/app\\/store\\.js/.test(e.name)&&(o[e.name]=1),o),{}))[0];const x=await import(m);return [await x.quietly('PRINT_AFTER FILE="benchy4_224.gcode" MINUTES=5 AFTER=77'),await x.refusal('SCREEN_LIVE_Z Z=9')]})()`);
  eq([/^PRINT_AFTER\b/.test(no[0]), /^SCREEN_LIVE_Z needs/.test(no[1]), no.some((x) => FORM.test(x) || x !== x.trim())], [true, true, false], 'the start of its words'); await sleep(900); eq((await texts(p)).filter((x) => /PRINT_AFTER/.test(x)), [], 'and nothing else says it');
}, LOOKS310);
// --- 322, 323, 326, 327, 328, 330: what somebody has looked at is another one by the time that the printer runs the command ---
// (three printers: one of before, the port of 2026-12-28, and one that can look for all of that: NEEDS.md, 49 to 52)
const ASKS333 = { speed: 3, before: (sim) => next(sim, true, true, true, true) }, all333 = [[', a printer of before', NEW310, 0], [', the port of 2026-12-28', LOOKS310, 1], [', a printer that looks for it', ASKS333, 2]];
const paused333 = async (p, s, how) => { await print310(p, s); await s.sim.script(how); await p.see('Paused'); await p.ready('Resume'); await sleep(500); }, hot333 = (s) => [s.sim.o.print_stats.state, s.sim.o.indx_toolchanger.job_state];
// (somebody else lets it go on, and pauses it again)
const twice333 = async (s, how) => { await s.sim.script(how === 'PAUSE' ? 'RESUME' : 'M24'); await sleep(700); s.sim.publish(); await s.sim.script(how); s.sim.publish(); await sleep(200); };
for (const how of ['PAUSE', 'M25']) for (const [what, printer, looks] of all333) {
  await test(`323: Resume is for the pause that was there, ${how}${what}`, 'control=1', async (p, { s }) => {
    await paused333(p, s, how); const got = sentTo(s), RE = /^RESUME|M24$/, line = (n) => [how === 'PAUSE' ? `RESUME JOB=1${looks > 1 ? ` PAUSE=${n}` : ''}` : `${looks ? `_PRINT_CHECK JOB=1 STATE=M25${looks > 1 ? ` PAUSE=${n}` : ''} FAN=0\n` : ''}M24`];
    // while this screen waits for the printer: every printer
    s.quiet(); await sleep(1200); await p.tap('Resume'); await twice333(s, how); s.back(); await p.see('Nothing was sent'); await sleep(900); eq([got(RE), hot333(s)], [[], ['paused', 'paused']], 'held back');
    // on its way.  Only the printer can look then
    await p.gone('Nothing was sent', 9000); await p.ready('Resume'); onWay310(s, RE, () => twice333(s, how)); await p.tap('Resume');
    if (looks > 1) { await p.see('The print went on and was paused again since'); await sleep(900); eq([got(RE), hot333(s), (await errs(p)).length], [line(2), ['paused', 'paused'], 1], 'it stays paused, and that is said once'); await clean310(p); await p.ready('Resume'); await p.tap('Resume'); await p.see('Printing'); await sleep(600); eq([got(RE).at(-1), hot333(s), await errs(p)], [line(3)[0], ['printing', 'printing'], []], 'a new press is for this pause'); }
    else { for (const end = Date.now() + 15000; (!got(RE).length || hot333(s)[1] !== 'printing') && Date.now() < end;) await sleep(100); await sleep(900); eq([got(RE), hot333(s)], [line(), ['printing', 'printing']], 'goes on: a printer of before can’t tell'); }
  }, printer);
}
await test('323: ... nor for the next one that comes while the fan is asked about', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'PAUSE'); s.sim.o.indx_heatbreak_fan = { enabled: true, stalled: true }; s.sim.publish(); await sleep(500); const got = sentTo(s); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await twice333(s, 'PAUSE'); await sleep(600); await p.tap('It’s fixed, resume'); await p.see('Nothing was sent'); await sleep(700); eq([got(/^RESUME/), hot333(s)], [[], ['paused', 'paused']], 'another pause');
  await p.ready('Resume'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('It’s fixed, resume'); await p.see('Printing'); eq(got(/^RESUME/), ['RESUME JOB=1 PAUSE=2'], 'and this one');
}, ASKS333);
// 344: Resume, with the small fan standing still by the time that the printer runs it.  RESUME FAN=0 is refused then ('resume_fan')
const FAN344 = { speed: 3, before: (sim) => next(sim, true, true, true, true, true) }, fan344 = (s, on) => { s.sim.o.indx_heatbreak_fan = { enabled: true, stalled: on }; s.sim.publish(); }, once344 = "The heat break fan isn't turning";
await test('344: Resume is refused when the fan stops while it is on its way, and goes on once somebody has seen to it', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'PAUSE'); const got = sentTo(s), RE = /^RESUME/; onWay310(s, RE, () => fan344(s, true)); await p.tap('Resume'); await p.see(`${once344}, so the print wasn't resumed`); await sleep(900); eq([got(RE), hot333(s), s.sim.o.extruder.target > 0], [['RESUME JOB=1 PAUSE=1 FAN=0'], ['paused', 'paused'], true], 'it stays paused'); await p.shot('344-refused');
  await p.js('dockside.s.errors=[];dockside.set({});0'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('Not yet'); await sleep(500); eq(got(RE).length, 1, 'not yet');
  // (somebody has seen to it: the printer finds that out only when the nozzle is hot, so it isn't told to look.  It pauses once if it still stands)
  await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('It’s fixed, resume'); await p.see('Printing'); eq(got(RE).at(-1), 'RESUME JOB=1 PAUSE=1', 'said'); await p.see('Close', 20000); eq([hot333(s), s.sim.o.indx_toolchanger.pause], [['paused', 'paused'], 2], 'and the printer pauses it for the fan'); await sleep(600); await p.tap('Close');
  await p.ready('Resume'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('It’s fixed, resume'); await p.see('Printing'); await sleep(3000); eq([got(RE).at(-1), hot333(s), await errs(p)], ['RESUME JOB=1 PAUSE=2', ['printing', 'printing'], []], 'once for this stall');
}, FAN344);
await test('344: ... with a fan that turns, and one that turns again', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'PAUSE'); const got = sentTo(s), RE = /^RESUME/; await p.tap('Resume'); await p.see('Printing'); await s.sim.script('PAUSE'); s.sim.publish(); await p.see('Paused'); fan344(s, true); await p.see('The heat break fan stopped turning'); await p.ready('Resume'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('Not yet');
  fan344(s, false); await p.gone('The heat break fan stopped turning'); await p.ready('Resume'); await sleep(500); await p.tap('Resume'); await p.see('Printing'); await sleep(2500); eq([got(RE), hot333(s), await errs(p)], [['RESUME JOB=1 PAUSE=1 FAN=0', 'RESUME JOB=1 PAUSE=2 FAN=0'], ['printing', 'printing'], []], 'nobody is asked');
}, FAN344);
await test('344: the same for a pause of M25', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'M25'); const got = sentTo(s), RE = /M24$/; fan344(s, true); await p.see('The heat break fan stopped turning'); await p.ready('Resume'); await p.tap('Resume'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('Not yet');
  fan344(s, false); await p.gone('The heat break fan stopped turning'); await p.ready('Resume'); await sleep(500); await p.tap('Resume'); await p.see('Printing'); await sleep(2500); eq([got(RE), hot333(s), await errs(p)], [['_PRINT_CHECK JOB=1 STATE=M25 PAUSE=1 FAN=0\nM24'], ['printing', 'printing'], []], 'nobody is asked');
}, FAN344);
await test('344: a printer that can’t look for it resumes, and pauses for the fan by itself', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'PAUSE'); const got = sentTo(s), RE = /^RESUME/; onWay310(s, RE, () => fan344(s, true)); await p.tap('Resume'); await p.see('Close', 20000); await sleep(600); eq([got(RE), hot333(s), s.sim.o.indx_toolchanger.pause, s.sim.o.extruder.target], [['RESUME JOB=1 PAUSE=1'], ['paused', 'paused'], 2, 0], 'FAN isn’t sent there');
}, ASKS333);
// 322: the nozzle of a paused print, with the small fan standing still
const heat322 = async (p) => { await p.js(`dockside.acts.go('home');dockside.acts.heat('nozzle');0`); await p.see('currently'); await p.js(`dockside.acts.hset(215);0`); await p.ready('Heat to 215 °C'); await sleep(500); }, target322 = (s) => s.sim.o.extruder.target, stall322 = async (s, on = true) => { s.sim.o.indx_heatbreak_fan = { enabled: true, stalled: on }; s.sim.publish(); await sleep(400); };
for (const how of ['PAUSE', 'M25']) for (const [what, printer, looks] of all333.slice(0, 2)) {
  await test(`322: heat for a print asks about the fan that stands still, ${how}${what}`, 'control=1', async (p, { s }) => {
    await paused333(p, s, how); await s.sim.script('M104 S0'); await stall322(s); const got = sentTo(s), RE = /SET_INDX_TOOL_TEMPERATURE|M140/, n = s.sim.o.indx_toolchanger.tool, line = (fan) => `${looks ? `_PRINT_CHECK JOB=1${fan ? ' FAN=0' : ''}\n` : ''}SET_INDX_TOOL_TEMPERATURE TOOL=${n} TARGET=215`;
    await heat322(p); await p.tap('Heat to 215 °C'); await p.see('Is the heat break fan fixed?'); await sleep(600); if (looks && how === 'PAUSE') await p.shot('heat-fan'); eq([got(RE), target322(s)], [[], 0], 'asked first'); await p.tap('Not yet'); await sleep(500); eq([got(RE), target322(s)], [[], 0], 'not yet');
    // the bed, and what turns heat off, need no word about it
    await p.js(`dockside.acts.heat('bed');0`); await p.see('currently'); await p.js('dockside.acts.hset(60);0'); await p.ready('Heat to 60 °C'); await sleep(400); await p.tap('Heat to 60 °C'); await sleep(700); eq([got(RE), s.sim.o.heater_bed.target], [[`${looks ? '_PRINT_CHECK JOB=1\n' : ''}M140 S60`], 60], 'the bed');
    await heat322(p); await p.tap('Heat to 215 °C'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('It’s fixed, heat'); await sleep(900); eq([got(RE).at(-1), target322(s), await errs(p)], [line(false), 215, []], 'said, and heated');
    await p.js(`dockside.acts.heat('nozzle');0`); await p.see('currently'); await p.js('dockside.acts.hset(0);0'); await p.ready('Turn off'); await sleep(400); await p.tap('Turn off'); await sleep(700); eq(target322(s), 0, 'off, without a question');
    // it turns, and stops while the sheet is open, while the printer is asked, and on its way
    await stall322(s, false); await heat322(p); await stall322(s); await p.tap('Heat to 215 °C'); await p.see('Is the heat break fan fixed?'); await sleep(600); await p.tap('Not yet'); await stall322(s, false);
    await heat322(p); s.quiet(); await sleep(1200); await p.tap('Heat to 215 °C'); s.sim.o.indx_heatbreak_fan = { enabled: true, stalled: true }; s.back(); await p.see('The heat break fan stopped turning. No command was sent.'); await p.tap('OK'); await p.see('Is the heat break fan fixed?'); await sleep(600); eq(target322(s), 0, 'found out before it went out'); await p.js('dockside.s.errors=[];dockside.set({sheet:null});0'); await stall322(s, false);
    await heat322(p); onWay310(s, RE, () => { s.sim.o.indx_heatbreak_fan = { enabled: true, stalled: true }; }); await p.tap('Heat to 215 °C'); await sleep(1500); eq([got(RE).at(-1), target322(s)], [line(true), looks ? 0 : 215], looks ? 'the printer looks' : 'a printer of before can’t');
    // and with a fan that turns nobody is asked
    await clean310(p); await s.sim.script('M104 S0'); await stall322(s, false); await heat322(p); await p.tap('Heat to 215 °C'); await sleep(900); eq([got(RE).at(-1), target322(s), await errs(p)], [line(true), 215, []], 'as ever');
  }, printer);
}
// 326: a tool that is recorded as empty when a short pull is tapped, and has a filament by the time that the printer pulls
for (const dialog of [false, true]) await test(`326: a short pull from an empty tool has its limit, too, ${dialog ? 'Manual feed' : 'Control'}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o, F = 'SCREEN_FEED TOOL=3 LENGTH=-10 MAX_BACK=50'; await feed305(p, s, 40, dialog, '---'); const got = sentTo(s); onWay310(s, /FEED/, async () => { await s.sim.script('SET_FILAMENT TOOL=3 TYPE=PETG'); o.indx_auto_retract.back_at_least[3] = 50; });
  await p.tap('Retract'); await p.see('would pull the filament 60.0 mm back'); await sleep(500); eq([got(/FEED/), is305(s)], [[F], ['PETG', 50]], 'empty, then loaded: it stays loaded'); await clean310(p);
  await feed305(p, s, 40, dialog, '---'); await p.tap('Retract'); await sleep(1500); eq([got(/FEED/).at(-1), is305(s), await errs(p)], [F, ['---', 50], []], 'empty, and still empty: it moves'); await p.tap('Retract'); await sleep(1500); eq([got(/FEED/).length, is305(s)[0], await errs(p)], [3, '---', []], 'and as far as somebody wants');
}, LOOKS310);
// 330: Mark as empty
const forget330 = async (p, s, sees = false) => { const o = s.sim.o; o.filaments.loaded[1] = 'PLA'; o.indx_filament_sensors.filament_detected[1] = sees; s.sim.publish(); await sleep(600); await p.js('dockside.acts.forget(1);0'); await p.see('Mark tool 1 as empty?'); await p.ready('Mark as empty'); await sleep(500); }, one330 = (s) => [s.sim.o.filaments.loaded[1], s.sim.o.indx_filament_sensors.filament_detected[1]];
for (const [name, then, stays, says] of [
  ['another material, and the sensor sees it', async (s) => { await s.sim.script('SET_FILAMENT TOOL=1 TYPE=PETG'); s.sim.o.indx_filament_sensors.filament_detected[1] = true; }, ['PETG', true], 'What is recorded for tool 1 has changed since'],
  ['another spool of the same material', async (s) => { await s.sim.script('SET_FILAMENT_SPOOL TOOL=1 VENDOR="Example" NAME="Other Red" COLOR="#aa0000"'); }, ['PLA', false], 'What is recorded for tool 1 has changed since'],
  ['filament at the sensor', async (s) => { s.sim.o.indx_filament_sensors.filament_detected[1] = true; }, ['PLA', true], 'The sensor of tool 1 sees filament'],
  ['a load of it', async (s) => { Object.assign(s.sim.o['gcode_macro LOAD_FILAMENT'], { tool: 1, waiting: true }); }, ['PLA', false], 'Tool 1 is being loaded'],
  ['a print', async (s) => { await other310(s); }, ['PLA', false], 'A print has started since']]) await test(`330: Mark as empty finds ${name} by then`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await forget330(p, s); const got = sentTo(s); onWay310(s, /CLEAR_FILAMENT/, () => then(s)); await p.tap('Mark as empty'); await p.see(says); await sleep(700); eq([/^_PRINT_CHECK JOB=none TOOL=1 TYPE="PLA" CHANGES=\d+ SENSOR=0\nCLEAR_FILAMENT TOOL=1$/.test(got(/CLEAR_FILAMENT/)[0]), got(/CLEAR_FILAMENT/).length, one330(s), (await errs(p)).length, await p.js('dockside.s.p.filaments.loaded[1]')], [true, 1, stays, 1, stays[0]], 'it stays, and is shown');
}, ASKS333);
await test('330: Mark as empty as it was meant: nothing has changed, and with filament at the sensor all along', 'control=1', async (p, { s }) => {
  await p.see('Ready'); for (const sees of [false, true]) { await forget330(p, s, sees); if (sees) await p.see('The sensor still sees filament'); await p.tap('Mark as empty'); await sleep(1200); eq([one330(s), await errs(p)], [['---', sees], []], `sensor ${sees}`); }
}, ASKS333);
await test('330: a printer of before gets what it always got', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await forget330(p, s); const got = sentTo(s); await p.tap('Mark as empty'); await sleep(1200); eq([got(/CLEAR_FILAMENT/), one330(s), await errs(p)], [['_PRINT_CHECK JOB=none\nCLEAR_FILAMENT TOOL=1'], ['---', false], []], 'no word that it doesn’t know');
}, LOOKS310);
// 323: ... and a nozzle that nobody knows is parked in the pause that it was asked in
for (const [what, printer, looks] of all333) await test(`323: Park in dock is for the pause that was there, and not for the next one of its print${what}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o, odd = async () => { await s.sim.script('PAUSE'); o.indx_toolchanger.state = 'unknown_nozzle'; o.indx_toolchanger.tool = -1; s.sim.publish(); await sleep(400); }, park = [];
  await print310(p, s); await odd(); await p.see('Which nozzle is in the printhead?'); await sleep(550); await p.js('dockside.acts.guess(1);0'); await p.ready('Park in dock 1', 9000); const got = sentTo(s), was = s.sim.INDX_PARK_NOZZLE; s.sim.INDX_PARK_NOZZLE = (a) => { park.push(+a.DOCK); return was?.call(s.sim, a); };
  onWay310(s, /PARK_NOZZLE/, async () => { o.indx_toolchanger.state = 'ready'; s.sim.hold(1); await s.sim.script('RESUME'); await sleep(700); s.sim.publish(); await s.sim.script('PAUSE'); s.sim.publish(); await sleep(200); }); await p.tap('Park in dock 1');
  if (looks > 1) await p.see('The print went on and was paused again since'); else for (const end = Date.now() + 15000; !park.length && Date.now() < end;) await sleep(100);
  await sleep(600); eq([got(/PARK_NOZZLE/), park], [[`${looks ? `_PRINT_CHECK JOB=1 STATE=PAUSE,M25${looks > 1 ? ' PAUSE=1' : ''}\n` : ''}INDX_PARK_NOZZLE DOCK=1`], looks > 1 ? [] : [1]], 'sent');
}, printer);
// 330: what a tool is recorded with is written over only where it is still what was shown: Save, and Unload of one that is recorded as empty
await test('330: a sensor that is off says nothing, whatever it read last', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const o = s.sim.o; o.indx_filament_sensors.enabled = o.indx_filament_sensors.filament_detected.map((_, i) => i !== 1); await forget330(p, s, true); eq((await p.text()).includes('The sensor still sees filament'), false, 'nor is it said'); const got = sentTo(s); o.indx_filament_sensors.filament_detected[1] = false; s.sim.publish(); await sleep(400); await p.tap('Mark as empty'); await sleep(1200);
  eq([/^_PRINT_CHECK JOB=none TOOL=1 TYPE="PLA" CHANGES=\d+\nCLEAR_FILAMENT TOOL=1$/.test(got(/CLEAR_FILAMENT/)[0]), one330(s)[0], await errs(p)], [true, '---', []], 'it is emptied');
}, ASKS333);
const saves330 = async (p) => p.js(`import('./screens/flow.js').then((m)=>m.assign(1,{type:'ASA',name:'Example Black',vendor:'Example',color:'#111111'},true)).then((x)=>{window.saved330=[x]});0`);
for (const [what, printer, looks] of all333) await test(`330: Save finds another material by then${what}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); const o = s.sim.o; o.filaments.loaded[1] = 'PLA'; o.indx_filament_sensors.filament_detected[1] = true; s.sim.publish(); await sleep(600); const got = sentTo(s), hold = async () => { await s.sim.script('SET_FILAMENT TOOL=1 TYPE=PETG'); s.sim.publish(); await sleep(400); };
  onWay310(s, /SET_FILAMENT TOOL=1 TYPE=ASA/, hold); await saves330(p);
  if (looks > 1) { await p.see('What is recorded for tool 1 has changed since'); await sleep(700); eq([/^_SCREEN_CHECK\n_PRINT_CHECK JOB=none TOOL=1 TYPE="PLA" CHANGES=\d+ SENSOR=1\nSET_FILAMENT TOOL=1 TYPE=ASA$/.test(got(/TYPE=ASA/)[0]), got(/TYPE=ASA/).length, o.filaments.loaded[1], await p.js('window.saved330')], [true, 1, 'PETG', [null]], 'the newer one stays'); }
  else { await p.see('Somebody recorded PETG for T1 while ASA was being saved'); await sleep(700); eq([got(/TYPE=ASA/), o.filaments.loaded[1], (await errs(p)).length, await p.js('window.saved330')], [['_SCREEN_CHECK\nSET_FILAMENT TOOL=1 TYPE=ASA'], 'ASA', 1, [null]], 'a printer of before can’t tell: it is said, and nothing else');
    // ... also where it was emptied, and where both come so close together that no status is between them
    const next330 = (first) => { const call = s.sim.call.bind(s.sim); let on = true; s.sim.call = async (m, a) => { if (on && /TYPE=ASA/.test(a?.script || '')) { on = false; await s.sim.script(first); } return call(m, a); }; };
    for (const [first, says] of [['CLEAR_FILAMENT TOOL=1', 'T1 was recorded as empty while ASA was being saved, and that was overwritten'], ['SET_FILAMENT TOOL=1 TYPE=PETG', 'Somebody recorded PETG for T1 while ASA was being saved']]) { await clean310(p); o.filaments.loaded[1] = 'PLA'; s.sim.publish(); await sleep(600); next330(first); await saves330(p); await p.see(says); await sleep(700); eq([(await errs(p)).length, await p.js('window.saved330')], [1, [null]], first); }
  }
  // and as it was meant
  await clean310(p); o.filaments.loaded[1] = 'PLA'; s.sim.publish(); await sleep(500); await saves330(p); await sleep(1500); eq([o.filaments.loaded[1], await errs(p), (await p.js('window.saved330'))[0] !== null], ['ASA', [], true], 'nobody else');
}, printer);
for (const [what, printer, looks] of [[', the port of 2026-12-28', LOOKS310, false], [', a printer that looks for it', ASKS333, true]]) await test(`330: Unload of a tool that is recorded as empty finds another material by then${what}`, 'control=1', async (p, { s }) => {
  const o = s.sim.o; await p.see('Ready'); o.filaments.loaded[6] = '---'; o.indx_filament_sensors.filament_detected[6] = true; s.sim.publish(); await sleep(500); await p.js('s=dockside.s;s.prompt=null;dockside.acts.tool(6);0'); await p.ready('Unload'); await p.tap('Unload'); await p.see('Which filament is in tool 6?'); await p.tap('PLA'); await p.ready('Unload tool 6'); await sleep(500);
  const got = sentTo(s); onWay310(s, /UNLOAD/, async () => { await s.sim.script('SET_FILAMENT TOOL=6 TYPE=PETG'); s.sim.publish(); }); await p.tap('Unload tool 6'); if (!looks) { await p.see('Somebody recorded PETG for T6 just as its unload with PLA began, and it’s heated for PLA now'); return void await p.see('Tool 6 is unloaded', 30000).catch(() => p.see(/Pull|unloaded/)); }
  await p.see('What is recorded for tool 6 has changed since'); await sleep(700);
  eq([/^_SCREEN_CHECK\n_PRINT_CHECK JOB=none TOOL=6 TYPE="---" CHANGES=\d+ SENSOR=1\nSET_FILAMENT TOOL=6 TYPE=PLA\nUNLOAD_FILAMENT TOOL=6$/.test(got(/UNLOAD/)[0]), o.filaments.loaded[6]], [true, 'PETG'], 'it is not heated for another one');
}, printer);
// 327: a start is for the plate that somebody has looked at
const page327 = async (p) => { await p.see('Ready'); await p.tap('Files'); await p.tap('cable_clip_4x'); await p.ready('Start print'); await sleep(700); }, START327 = /SDCARD_PRINT_FILE/, sd327 = (s) => [s.sim.o.print_stats.filename, s.sim.o.print_stats.job_count];
const more327 = async (s, end) => { if (end === 'host') { s.sim.hostJob(true); await sleep(300); s.sim.hostJob(false); return s.sim.publish(); } await other310(s); await sleep(600); if (end === 'paused') await s.sim.script('PAUSE'); if (end === 'canceled') await s.sim.script('CANCEL_PRINT'); if (end === 'completed') s.sim.finish('complete'); s.sim.publish(); };
for (const end of ['running', 'paused', 'canceled', 'completed', 'host']) await test(`327: Start print finds another print by then: ${end}`, 'control=1', async (p, { s }) => {
  await page327(p); const got = sentTo(s), over = !['running', 'paused'].includes(end), maps = JSON.stringify(s.sim.o.indx_tool_mapping.gcode_to_tool); onWay310(s, START327, () => more327(s, end)); await p.tap('Start print');
  await p.see(over ? 'Another print has run since' : end === 'paused' ? 'while a print is paused' : 'while a print is running'); await sleep(900); eq([got(START327).length, /^_SCREEN_CHECK\n_PRINT_CHECK JOB=none JOBS=0\n/.test(got(START327)[0]), sd327(s)[0] === 'cable_clip_4x.gcode', JSON.stringify(s.sim.o.indx_tool_mapping.gcode_to_tool) === maps, s.sim.o.indx_tool_mapping.enabled], [1, true, false, true, false], 'no start, and no tools of it');
  if (!over) return; await p.js('dockside.s.errors=[];dockside.set({});0'); await p.see('Is the plate clear?'); eq(await p.js(`document.querySelector('#screen [data-act="start"]').disabled`), true, 'the plate first'); await p.tap('Plate is clear'); await p.ready('Start print'); await sleep(600); await p.tap('Start print'); await p.see('Printing'); await sleep(500); eq([/JOBS=1\n/.test(got(START327).at(-1)), sd327(s)[0], await errs(p)], [true, 'cable_clip_4x.gcode', []], 'a new look and a new press');
}, ASKS333);
for (const [what, printer] of all333.slice(0, 2)) await test(`327: with a printer that can’t look for it, that is said afterwards${what}`, 'control=1', async (p, { s }) => {
  await page327(p); const got = sentTo(s); onWay310(s, START327, () => more327(s, 'canceled')); await p.tap('Start print'); await p.see('Another print ran just before this one started, so the plate may not be clear.'); await sleep(600); eq([/JOBS=|SIZE=/.test(got(START327)[0]), sd327(s), (await errs(p)).length], [false, ['cable_clip_4x.gcode', 2], 1], 'it runs, and once');
}, printer);
// 328: ... and for the version of the file
// (... and what each of its tools is recorded with stands in front of it: 340)
const T340 = '(?:_PRINT_CHECK JOB=none TOOL=\\d TYPE="[^"]+" CHANGES=\\d+(?: SENSOR=[01])?\n)+';
const swap328 = (s, quiet) => { const f = s.sim, m = { referenced_tools: [7], filament_type: 'ASA', filament_weights: [0, 0, 0, 0, 0, 0, 0, 12] }; f.edit('cable_clip_4x.gcode', m, false); if (!quiet) f.resend('cable_clip_4x.gcode'); };
const free328 = (s) => { const m = s.sim.o.indx_tool_mapping; return [m.enabled, m.gcode_to_tool.every((x, i) => x === i), m.joins.length]; };
const own328 = async (p) => { await page327(p); await sleep(1300); await p.js(`dockside.acts.maptool(1);0`); await sleep(400); await p.js(`dockside.acts.mapto('1,5');dockside.set({sheet:null});0`); await sleep(500); eq(await p.js('dockside.ui.map.to[1]'), 5, 'its own'); await p.ready('Start print').catch(() => p.ready('Print anyway')); await sleep(400); }, go328 = async (p) => p.tap(/Print anyway/.test(await p.text()) ? 'Print anyway' : 'Start print');
// 339: ... also right after a lost connection, before the printer has told its time: then it is asked for it
const mute339 = (s) => { const notify = s.sim.notify.bind(s.sim), call = s.sim.call.bind(s.sim), x = { mute: true, time: null, asked: 0 }; s.sim.notify = (m, a) => (x.mute && m === 'notify_proc_stat_update' ? undefined : notify(m, a)); s.sim.call = (m, a) => { if (m !== 'machine.proc_stats') return call(m, a); x.asked++; return x.time ? x.time() : call(m, a); }; return x; };
const again339 = async (p, s) => { s.cut(); await p.see('Printer connection lost'); await p.ready('Start print'); await sleep(900); }, SEEN339 = /SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode" SIZE=\d+ MODIFIED=[\d.]+ SEEN=[\d.]+$/;
for (const [name, quiet] of [['with a new time', false], ['with the same size and time', true]]) await test(`339: right after a lost connection Start print finds another file of that name, ${name}`, 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1500); const got = sentTo(s), x = mute339(s); await again339(p, s); onWay310(s, START327, () => swap328(s, quiet)); await p.tap('Start print'); await p.see('has changed since it was checked'); await sleep(900);
  eq([SEEN339.test(got(START327)[0]), x.asked, s.sim.o.print_stats.state, free328(s)], [true, 1, 'standby', [false, true, 0]], 'the time is asked for, and nothing starts'); await p.js('dockside.s.errors=[];dockside.set({});0'); await p.see('ASA');
}, ASKS333);
await test('339: ... and starts the one that it was. A time that comes by itself is as good', 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1500); const got = sentTo(s), x = mute339(s); await again339(p, s); x.time = async () => { x.mute = false; await sleep(1800); throw new Error('Method not found'); }; await p.tap('Start print'); await p.see('Printing'); await sleep(600); eq([SEEN339.test(got(START327)[0]), sd327(s), await errs(p)], [true, ['cable_clip_4x.gcode', 1], []], 'told while it was asked');
}, ASKS333);
await test('339: without that time nothing starts, and the next press asks again', 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1500); const got = sentTo(s), x = mute339(s); await again339(p, s); x.time = async () => { throw new Error('Method not found'); }; await p.tap('Start print'); await p.see('Couldn’t get the printer’s time'); await sleep(500); await p.shot('339-no-time');
  eq([got(/SDCARD|PRINT_AFTER|M86/), s.sim.o.print_stats.state, (await errs(p)).length], [[], 'standby', 1], 'nothing is sent'); await p.js('dockside.s.errors=[];dockside.set({});0'); await p.ready('Start later'); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); await p.tap('1 h'); await p.see('Couldn’t get the printer’s time'); await sleep(400); eq([got(/PRINT_AFTER/), await p.js('dockside.s.plate?.due?.file??null')], [[], null], 'nor scheduled');
  // STOP, or another lost connection, while it is asked
  await p.js('dockside.s.errors=[];dockside.set({});0'); let ask; x.time = () => new Promise((ok) => { ask = ok; }); await p.ready('Start print'); await p.tap('Start print'); await sleep(700); s.cut(); await p.see('Printer connection lost'); await p.see('before the print started', 20000); ask?.({ moonraker_stats: [{ time: Date.now() / 1000 }] }); await sleep(900); eq(got(/SDCARD/), [], 'the connection was lost');
  await p.js('dockside.s.errors=[];dockside.set({});0'); x.time = null; await p.ready('Start print'); await sleep(600); await p.tap('Start print'); await p.see('Printing'); await sleep(600); eq([SEEN339.test(got(START327)[0]), await errs(p)], [true, []], 'and with it');
}, ASKS333);
await test('339: a printer that doesn’t look for it isn’t asked for its time', 'control=1', async (p, { s }) => {
  await page327(p); const x = mute339(s); await again339(p, s); await p.tap('Start print'); await p.see('Printing'); await sleep(500); eq([x.asked, await errs(p)], [0, []], 'as ever');
}, LOOKS310);
await test('339: Plate is clear, right after a lost connection', 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1300); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); await p.tap('1 h'); await p.see('Scheduled to start'); await sleep(900); await more327(s, 'canceled'); await p.see('needs a clear plate'); await sleep(1500); await p.js(`dockside.acts.go('home');0`);
  const got = sentTo(s), x = mute339(s), file = () => s.sim.o['gcode_macro PRINT_AFTER'].file; s.cut(); await p.see('Printer connection lost'); await p.ready('Plate is clear'); await sleep(900); x.time = async () => { throw new Error('Method not found'); }; onWay310(s, /PRINT_AFTER FILE/, () => swap328(s, true)); await p.tap('Plate is clear'); await p.see('The file has changed since you scheduled it'); await sleep(900);
  // (when somebody has looked at it is noted with it: the time of now isn't needed for that)
  eq([/ SEEN=[\d.]+ /.test(got(/PRINT_AFTER FILE/)[0]), file(), await p.js('dockside.s.plate.wait?.file??null'), await p.js('dockside.ui.file')], [true, '', null, 'cable_clip_4x.gcode'], 'it finds the other file, and its page is there');
}, ASKS333);
// 340: ... and for the spools that it was looked at with.  Somebody else can set another one until the printer starts, also of the same material
const set340 = (n, type) => async (s) => { await s.sim.script(`SET_FILAMENT TOOL=${n} TYPE=${type}`); s.sim.publish(); }, page340 = async (p, later) => { await page327(p); await sleep(1300); if (later) { await p.tap('Start later'); await p.ready('1 h'); await sleep(500); } }, RE340 = /SDCARD_PRINT_FILE|PRINT_AFTER FILE/;
for (const later of [false, true]) for (const [name, then, says] of [['a new spool of the same material', (s) => set340(1, s.sim.o.filaments.loaded[1])(s), 'What is recorded for tool 1 has changed'], ['another material', set340(2, 'ASA'), 'What is recorded for tool 2 has changed'], ['a tool that the file doesn’t use', set340(6, 'ASA'), '']]) await test(`340: ${later ? 'a scheduled print' : 'Start print'} finds ${name}`, 'control=1', async (p, { s }) => {
  await page340(p, later); const got = sentTo(s), had = [...s.sim.o.filaments.loaded]; onWay310(s, RE340, () => then(s)); await p.tap(later ? '1 h' : 'Start print'); const is = () => [s.sim.o.print_stats.state, s.sim.o['gcode_macro PRINT_AFTER'].file, free328(s)];
  if (!says) { await p.see(later ? 'Scheduled to start' : 'Printing'); await sleep(700); return eq([is().slice(0, 2), await errs(p)], [later ? ['standby', 'cable_clip_4x.gcode'] : ['printing', ''], []], 'it goes on'); }
  await p.see(says); await sleep(1200); eq([is(), got(RE340).length, (await errs(p)).length, await p.js('dockside.ui.file')], [['standby', '', [false, true, 0]], 1, 1, 'cable_clip_4x.gcode'], 'nothing starts, and its page is there again');
  await p.js('dockside.s.errors=[];dockside.set({});0'); await sleep(500); if (name === 'another material') await p.see('ASA'); else { await p.ready('Start print'); await p.tap('Start print'); await p.see('Printing'); await sleep(600); eq([s.sim.o.filaments.loaded, await errs(p)], [had, []], 'a new press is for the new one'); }
}, ASKS333);
await test('340: ... in a tool that stands in for another one, and in its backup', 'control=1', async (p, { s }) => {
  await s.sim.script('SET_FILAMENT TOOL=5 TYPE=PLA'); s.sim.publish(); await own328(p); await p.js(`dockside.acts.maptool(1);0`); await sleep(300); await p.js(`dockside.acts.mapjoin('5,1');dockside.set({sheet:null});0`); await sleep(400); eq(await p.js('[dockside.ui.map.to[1],dockside.ui.map.join[5]]'), [5, 1], 'T5, then T1'); const got = sentTo(s);
  for (const n of [5, 1]) { onWay310(s, START327, () => set340(n, 'PLA')(s)); await go328(p); await p.see(`What is recorded for tool ${n} has changed`); await sleep(1400); eq([s.sim.o.print_stats.state, free328(s), await p.js('[dockside.ui.file,dockside.ui.map.to[1],dockside.ui.map.join[5]]')], ['standby', [false, true, 0], ['cable_clip_4x.gcode', 5, 1]], `T${n}: nothing starts, and what was chosen is there`); await p.js('dockside.s.errors=[];dockside.set({});0'); await sleep(500); }
  onWay310(s, START327, () => set340(0, 'PLA')(s)); await go328(p); await p.see('Printing'); await sleep(600); eq([/TOOL=0 /.test(got(START327).at(-1)), await errs(p)], [false, []], 'a tool that has no part in it');
}, ASKS333);
for (const [what, printer] of all333.slice(0, 2)) await test(`340: a printer that can’t look for that starts as ever${what}`, 'control=1', async (p, { s }) => { await page340(p); const got = sentTo(s); await p.tap('Start print'); await p.see('Printing'); await sleep(500); eq([/TOOL=/.test(got(START327)[0]), await errs(p)], [false, []], 'without the line'); }, printer);
for (const [name, quiet] of [['with a new time', false], ['with the same size and time', true]]) {
  await test(`328: Start print finds another file of that name, ${name}`, 'control=1', async (p, { s }) => {
    await page327(p); await sleep(1500); const got = sentTo(s); onWay310(s, START327, () => swap328(s, quiet)); await p.tap('Start print'); await p.see('has changed since it was checked'); await sleep(1200);
    eq([/SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode" SIZE=\d+ MODIFIED=[\d.]+ SEEN=[\d.]+$/.test(got(START327)[0]), s.sim.o.print_stats.state, s.sim.o.indx_tool_mapping.enabled, (await errs(p)).length], [true, 'standby', false, 1], 'no start'); await p.js('dockside.s.errors=[];dockside.set({});0'); await p.see('ASA'); eq(await p.js('dockside.ui.file'), 'cable_clip_4x.gcode', 'the new one is there to look at');
  }, ASKS333);
  await test(`328: a scheduled print, too, ${name}`, 'control=1', async (p, { s }) => {
    await page327(p); await sleep(1500); const got = sentTo(s); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); onWay310(s, /^(_PRINT_CHECK.*\n)*PRINT_AFTER FILE/, () => swap328(s, quiet)); await p.tap('1 h'); await p.see('has changed since it was checked'); await sleep(1200);
    eq([new RegExp(`^_PRINT_CHECK JOB=none JOBS=0\n${T340}PRINT_AFTER FILE="cable_clip_4x.gcode" SIZE=\\d+ MODIFIED=[\\d.]+ SEEN=[\\d.]+ MINUTES=60`).test(got(/PRINT_AFTER FILE/)[0]), s.sim.o['gcode_macro PRINT_AFTER'].file, (await errs(p)).length], [true, '', 1], 'nothing is scheduled');
  }, ASKS333);
}
await test('328: with a printer that can’t look for it, that is said afterwards', 'control=1', async (p, { s }) => {
  await page327(p); onWay310(s, START327, () => swap328(s)); await p.tap('Start print'); await p.see('The file was replaced just as the print started.'); await sleep(500); eq([s.sim.o.print_stats.state, (await errs(p)).length], ['printing', 1], 'it runs, and once');
}, LOOKS310);
await test('327, 328: a start and a schedule of what was looked at, with tools of its own', 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1500); const got = sentTo(s); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); await p.tap('1 h'); await p.see('Scheduled to start'); await sleep(900); eq([s.sim.o['gcode_macro PRINT_AFTER'].file, await errs(p)], ['cable_clip_4x.gcode', []], 'scheduled');
  await s.sim.script('PRINT_AFTER CANCEL=1'); s.sim.publish(); await sleep(900); await clean310(p); await page327(p); await p.tap('Start print'); await p.see('Printing'); await sleep(700); eq([sd327(s), got(START327).length, await errs(p)], [['cable_clip_4x.gcode', 1], 1, []], 'started');
}, ASKS333);
await test('327: a scheduled print is for the plate that somebody has looked at', 'control=1', async (p, { s }) => {
  await page327(p); const got = sentTo(s); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); onWay310(s, /PRINT_AFTER FILE/, () => more327(s, 'canceled')); await p.tap('1 h'); await p.see('Another print has run since'); await sleep(900); eq([got(/PRINT_AFTER FILE/).length, s.sim.o['gcode_macro PRINT_AFTER'].file, (await errs(p)).length], [1, '', 1], 'nothing is scheduled'); await p.js('dockside.s.errors=[];dockside.set({});0'); await p.see('Is the plate clear?');
}, ASKS333);
// (tools of its own are left for nobody when it is refused, and the page has them again if it is still that file)
await test('328: a start with tools of its own that is refused leaves none of them', 'control=1', async (p, { s }) => {
  await own328(p); const got = sentTo(s); onWay310(s, START327, () => swap328(s)); await go328(p); await p.see('has changed since it was checked'); await sleep(1500); eq([/\nM863 M P5 L1\n/.test(got(START327)[0]), s.sim.o.print_stats.state, free328(s), await p.js('dockside.ui.map')], [true, 'standby', [false, true, 0], null], 'as sliced, here and there');
}, ASKS333);
await test('327: ... nor one that finds another print, and its page has them again', 'control=1', async (p, { s }) => {
  await own328(p); const got = sentTo(s); onWay310(s, START327, () => more327(s, 'canceled')); await go328(p); await p.see('Another print has run since'); await sleep(1500); eq([got(START327).length, s.sim.o.print_stats.state, free328(s), await p.js('[dockside.ui.file,dockside.ui.map.to[1]]')], [1, 'cancelled', [false, true, 0], ['cable_clip_4x.gcode', 5]], 'to be looked at again');
}, ASKS333);
for (const [what, printer] of all333.slice(1)) await test(`328: a file that is deleted by then${what}`, 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1300); onWay310(s, START327, async () => { await s.sim.call('server.files.delete_file', { path: 'gcodes/cable_clip_4x.gcode' }); }); await p.tap('Start print'); await p.see('Unable to open file'); await sleep(1200); eq([s.sim.o.print_stats.state, (await errs(p)).length, s.sim.o.indx_tool_mapping.enabled], ['standby', 1, false], 'no start');
}, { ...printer, files: true });
// a printer without the assignment of tools
for (const [name, then, says] of [['another print', (s) => more327(s, 'canceled'), 'Another print has run since'], ['another file', (s) => swap328(s), 'has changed since it was checked'], ['nothing new', () => {}, '']]) await test(`327, 328: the same without tool assignments: ${name}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`dockside.s.have.delete('indx_tool_mapping');delete dockside.s.p.indx_tool_mapping;dockside.set({});0`); await page327(p); await sleep(1300); const got = sentTo(s); onWay310(s, START327, () => then(s)); await p.tap('Start print');
  if (says) { await p.see(says); await sleep(1000); eq([got(/print\.start|SDCARD_PRINT/).length, sd327(s)[0] === 'cable_clip_4x.gcode', (await errs(p)).length], [1, false, 1], 'no start'); } else { await p.see('Printing'); await sleep(700); eq([new RegExp(`^_SCREEN_CHECK\n_PRINT_CHECK JOB=none JOBS=0\n${T340}SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode" SIZE=\\d+ MODIFIED=[\\d.]+ SEEN=[\\d.]+$`).test(got(/SDCARD_PRINT/)[0]), sd327(s), await errs(p)], [true, ['cable_clip_4x.gcode', 1], []], 'started'); }
}, ASKS333);
// "Plate is clear" sets a scheduled print again: for that plate, and for that version of its file
for (const [name, then, says] of [['another print', (s) => more327(s, 'canceled'), 'Another print'], ['another file', (s) => swap328(s, true), 'The file has changed since you scheduled it'], ['nothing new', () => {}, '']]) await test(`327, 328: a scheduled print that is set again: ${name}`, 'control=1', async (p, { s }) => {
  await page327(p); await sleep(1300); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); await p.tap('1 h'); await p.see('Scheduled to start'); await sleep(900); await more327(s, 'canceled'); await p.see('needs a clear plate'); await sleep(1500);
  const got = sentTo(s), timer$ = () => s.sim.o['gcode_macro PRINT_AFTER'].file; onWay310(s, /PRINT_AFTER FILE/, () => then(s)); await p.js(`dockside.acts.go('home');0`); await p.tap('Plate is clear'); if (says) await p.see(says); else await p.see('Scheduled for'); await sleep(1300);
  eq([new RegExp(`^_PRINT_CHECK JOB=none JOBS=1\n${T340}PRINT_AFTER FILE="cable_clip_4x.gcode" SIZE=\\d+ MODIFIED=[\\d.]+ SEEN=[\\d.]+ `).test(got(/PRINT_AFTER FILE/)[0]), timer$(), await p.js('dockside.s.plate.wait?.file??null')], [true, says ? '' : 'cable_clip_4x.gcode', name === 'another print' ? 'cable_clip_4x.gcode' : null], says ? 'nothing is set, and with another file there is nothing to try again' : 'set');
}, ASKS333);
// --- 331: what a scheduled print still needs, at every screen --------------
const NEEDS331 = 'T0 needs PETG · PLA loaded', still331 = (w) => w.js(`document.querySelector('.still')?.innerText||''`), amber331 = async (w) => (await w.text()).includes('scheduled, but');
await test('331: a second panel says what a scheduled print needs, until the tool has it', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const has = (t) => { s.sim.o.filaments.loaded[0] = t; s.sim.publish(); }, both = async (f) => { for (const w of [p, q]) await f(w); };
  await p.see('Ready'); await p.js(`dockside.setSpool(0,{type:'PLA',name:'Galaxy Black',vendor:'Prusament',color:'#3d3e3d',left:800});0`); await sleep(500); await p.js(`dockside.acts.go('files');dockside.acts.fopen('cable_clip_petg.gcode')`); await p.see('Start later'); await p.tap('Start later'); await p.see(NEEDS331); await p.tap('1 h'); await p.see('is scheduled'); await p.js(`dockside.set({view:'home',sheet:null})`);
  await both(async (w) => { await w.see(NEEDS331, 20000); eq(await amber331(w), false, 'no alarm at either'); }); eq(s.sim.db.plate.due.seen, ['T0: PLA loaded'], 'kept in the words that every version knows');
  await q.tap('cable_clip_petg'); await q.see('Needs PETG · PLA loaded'); eq(await q.audit(), [], 'its details'); await q.shot('331-second-panel');
  // the filament is changed: that is seen in the open details too
  has('PETG'); await q.gone('Needs PETG'); await q.see('Starts at'); await p.gone(NEEDS331); await q.tap('Back'); await both(async (w) => eq([await still331(w), await amber331(w)], ['', false], 'nothing is left to do'));
  has('PLA'); await both((w) => w.see(NEEDS331)); has('ASA'); await both(async (w) => { await w.see('scheduled, but T0 needs PETG · ASA loaded'); eq(await still331(w), '', 'what is new comes first'); }); has('PLA'); await both((w) => w.see(NEEDS331));
  // a screen that is opened only now knows it, and so does one after a reload
  await q.reload(); await q.see(NEEDS331, 20000); eq(await amber331(q), false, 'seen by somebody at the other one');
}));
// --- 324, 329: a screen that only looks, at the camera ----------------------------
for (const [more, where, size] of [['', '', null], ['&page', ' on a phone', [390, 844, true]]]) await test(`324: a screen that only looks goes on with the next print, and says what is wrong with it${where}`, more, async (p, { s }) => { const sent = sendsOf(s), { sim } = s;
  if (size) await p.size(...size); await p.see('View only'); await p.see('Printing'); await p.ready('Camera', 8000); await p.tap('Camera'); await p.see('Snapshot every 2 s', 10000); const is = () => p.js(`[document.querySelector('main h1').firstChild.textContent,!!document.querySelector('main h1 small'),document.querySelector('.obar .of b')?.innerText]`); eq(await is(), ['cable_clip_4x', false, 'cable_clip_4x'], 'as it is opened');
  // from somewhere else: canceled, and another file
  await sim.script('CANCEL_PRINT'); await p.see('Canceled'); await sim.script('SDCARD_RESET_FILE'); await sim.script('SDCARD_PRINT_FILE FILENAME="m600_test.gcode"'); await p.see('New print, started', 10000); eq(await is(), ['m600_test', true, 'm600_test'], 'the next one'); eq(await p.js(`document.querySelector('.obar [data-act=pause]')?.dataset.look`), '1', 'Pause is only to be seen');
  sim.o.indx_fan_watch = { ...sim.o.indx_fan_watch, stopped: ['print'] }; sim.publish(); await p.see('The print fan isn’t turning'); await p.shot(size ? 'narrow-cam-look-only' : 'cam-look-only'); await p.tap('Pause'); await p.see(LOOKS); await p.tap('The print fan isn’t turning'); await p.see('overhangs and small parts can sag'); eq([sent.n, sim.o.print_stats.state], [0, 'printing'], 'nothing was sent');
}, { before: (sim) => { next(sim, true, true); sim.scenarios.camera(); sim.cams[0].snapshot_url = sim.cams[0].stream_url = PICTURE; sim.scenarios.print(); } });
// --- 332: a load or a change that waits, and its question is nowhere any more: put away in another interface, and then the page
// was loaded anew.  Until it is answered the printer refuses every home, load and print ---------------------------------------
const away332 = (s) => s.sim.respond('// action:prompt_end'), waits332 = (s) => { const { waiting: a, check: b } = s.sim.o['gcode_macro LOAD_FILAMENT']; return [!!a, !!b, !!s.sim.o['gcode_macro CHANGE_FILAMENT'].waiting, !!s.sim.o['gcode_macro _FILAMENT_QUEUE'].waiting]; };
const homes332 = async (s) => { try { await s.sim.script('SCREEN_HOME AXES=XY'); return 'homes'; } catch (e) { return e.message.replace(/^[^]*CommandError: /, '').trim(); } }, REST332 = [false, false, false, false];
for (const [what, printer] of [[', the simulated printer as it is', {}], ...all333.slice(0, 2)]) {
  await test(`332: a load whose question is gone is asked again from Home${what}`, 'control=1', async (p, { s }) => {
    await p.see('Ready'); s.sim.speed = 8; void s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await p.see('Push the filament into the tool'); away332(s); await p.reload(); await p.see('The load of T6 isn’t finished', 20000); eq(await homes332(s), 'The load of tool 6 is waiting for an answer. Finish or abort it first.', 'the printer waits'); await p.ready('OK'); await p.tap('OK'); await sleep(1000); await p.see('The load of T6 isn’t finished', 20000);   // (a command has run: some seconds without one, and it's there again)
    // what is asked again is the question itself: its first answer goes on with the load
    const got = sentTo(s); await p.tap('Show prompt'); await p.see('Push the filament into the tool until it reaches the drive gears'); await sleep(600); s.sim.o.indx_filament_sensors.filament_detected[6] = true; s.sim.publish(); await p.ready('Continue'); await p.tap('Continue'); await p.see('Did filament come out of the nozzle', 20000);
    // ... and the same for the second one, with no connection for a moment instead of a new page
    away332(s); await sleep(300); s.cut(); await p.see('The load of T6 isn’t finished', 20000); eq(waits332(s), [false, true, false, false], 'at the look'); await p.tap('Show prompt'); await p.see('Feed again'); await sleep(600); await p.tap('Abort'); await until(() => !waits332(s).includes(true), 'the end'); await p.gone('isn’t finished');
    const no = s.sim.o['gcode_macro LOAD_FILAMENT'].load; eq(got(/_LOAD_FILAMENT_/).map((x) => x.split('\n').at(-1)), [`_LOAD_FILAMENT_RUN LOAD=${no}`, `_LOAD_FILAMENT_ABORT LOAD=${no}`], 'with its number'); await sleep(1500); eq([await homes332(s), await p.js('dockside.s.errors.length')], ['homes', 0], 'free again');
  }, printer);
  await test(`332: a filament change whose question is gone is asked again from Home${what}`, 'control=1', async (p, { s }) => {
    await p.see('Ready'); s.sim.speed = 8; void s.sim.script('CHANGE_FILAMENT TOOL=1 FILAMENT=PLA'); await p.see('Pull the old filament out of tool 1', 20000); away332(s); await p.reload(); await p.see('The filament change of T1 isn’t finished', 20000); const got = sentTo(s); await p.tap('Show prompt'); await p.see('Do not insert the new filament yet'); await sleep(600); await p.tap('Abort'); await until(() => !waits332(s).includes(true), 'the end'); await p.gone('isn’t finished');
    // of several tools: they are named, and it goes on with the first of them
    void s.sim.script('CHANGE_ALL TOOLS=1,2 FILAMENT=PLA'); await p.see('Pull the old filament out of each one', 20000); away332(s); await p.reload(); await p.see('The filament change isn’t finished', 20000); await p.tap('Show prompt'); await p.see('Change the filament in tools 1, 2'); await sleep(600); await p.tap('Continue'); await p.see('Push the filament into the tool', 20000); await sleep(600); await p.tap('Abort'); await until(() => !waits332(s).includes(true), 'the end');
    eq([got(/_CHANGE_/).map((x) => x.split('\n').at(-1).replace(/ CHANGE=\d+$/, '')), await p.js('dockside.s.errors.length')], [['_CHANGE_FILAMENT_ABORT', '_CHANGE_ALL_LOAD'], 0], 'what was sent');
  }, printer);
}
await test('332: nothing is offered while its question can still come, once it is answered elsewhere, or for the load before', 'control=1', async (p, { s }) => {
  const row = () => p.js(`/isn’t finished|Show prompt/.test(document.getElementById('screen').innerText)`), load = (n) => void s.sim.script(`LOAD_FILAMENT TOOL=${n} FILAMENT=PLA`); await p.see('Ready'); s.sim.speed = 8;
  load(6); await p.see('Push the filament into the tool'); await p.reload(); await p.see('Push the filament into the tool', 20000); await sleep(3500); eq(await row(), false, 'it is there'); away332(s); await p.reload(); await p.see('The load of T6 isn’t finished', 20000); await s.sim.script('_LOAD_FILAMENT_ABORT'); await p.gone('isn’t finished'); eq(await row(), false, 'answered');
  // (another load has begun by the time of the tap: that one asks itself, and nothing of the first is on the page)
  await sleep(1500); load(6); await p.see('into tool 6'); away332(s); await p.reload(); await p.see('The load of T6 isn’t finished', 20000); await s.sim.script('_LOAD_FILAMENT_ABORT'); load(7); await p.js(`dockside.acts.askagain()`); await p.see('into tool 7', 20000); eq((await p.text()).includes('into tool 6'), false, 'not of the first one'); await sleep(600); await p.tap('Abort'); await until(() => !waits332(s).includes(true), 'the end');
});
// (Klipper's status comes up to a quarter of a second after its answer: what this page has changed itself is no change of somebody else)
for (const newest of [false, true]) await test(`346: what is saved for a tool is there with its spool, and the last spool named is the one that stays (${newest ? 'the next printer' : 'the printer as it is'})`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); const has = () => { const { material, name } = s.sim.o.filaments.slots[1]; return [material, name || null]; }, until = async (want, what) => { for (const end = Date.now() + 5000; JSON.stringify(has()) !== JSON.stringify(want); await sleep(100)) if (Date.now() > end) return eq(has(), want, what); };
  for (const [m, name] of [['PETG', 'Ocean Blue'], ['PLA', 'Lipstick Red']]) {
    await p.js(`dockside.set({sheet:{k:'tool',tool:1}});0`); await sleep(400); await p.js(`document.querySelector('[data-act=tname]').click();0`); await sleep(400); await p.tap(m); await p.tap(name); await p.tap('Save'); await p.see('Saved for tool 1', 9000); await until([m, name], `after ${m}`); await p.js('dockside.set({sheet:null});0'); await sleep(300);
  }
  const say = (x) => `dockside.setSpool(1,${x ? `{type:'PLA',vendor:'Example',name:'${x}',color:'#123456'}` : 'null'});`; await p.js(`${say('One')}${say('Two')}${say('Three')}0`); await until(['PLA', 'Three'], 'three in a row'); await sleep(600); eq(has(), ['PLA', 'Three'], 'and it stays');
  // somebody else records another filament right before: that is newer, and stays
  const call = s.sim.call.bind(s.sim); s.sim.call = (m, q) => { if (/SET_FILAMENT_SPOOL TOOL=1/.test(q?.script || '')) { s.sim.call = call; s.sim.SET_FILAMENT({ TOOL: '1', TYPE: 'ASA' }); } return call(m, q); }; await p.js(`${say('Four')}0`); await sleep(1500); eq(has(), ['ASA', null], 'somebody else’s');
}, { speed: 3, before: (sim) => { next(sim, true, true, true, true, newest); asKlipper(sim); } });
// (the answers come in the order of the questions here: the list that is read again asks for its files too)
for (const [what, answer] of [['Moonraker has no details of', () => { throw new Error('Metadata not available for <runout_test.gcode>'); }], ['has nothing of a slicer in it', ({ size, modified }) => ({ size, modified, uuid: 'none' })]]) await test(`346: a file that ${what} can be deleted, by who has been told so`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); const a = s.sim.answer.bind(s.sim), F = 'runout_test.gcode', log = []; s.sim.answer = async (m, q) => { if (m === 'server.files.delete_file') log.push(q.path); const r = m === 'server.files.metadata' && q.filename === F ? answer((await a('server.files.list', {})).find((f) => f.path === F)) : await a(m, q); return r; };
  await p.js(`for(const f of dockside.s.files)if(f.path==='${F}')f.modified=1;0`); s.sim.notify('notify_filelist_changed', {}); await sleep(800); await p.tap('Files'); await p.js(`dockside.acts.file('${F}');0`); await p.see('Couldn’t read this file', 9000);
  await p.tap('Delete'); await p.see('can’t read this file’s details'); await p.tap('Delete'); await p.see('File deleted', 9000); eq(log, [`gcodes/${F}`], 'once');
});
await test('332: a screen that only looks shows the question, and has no answer to it', '', async (p, { s }) => {
  await p.see('Ready'); s.sim.speed = 8; void s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await p.see('Push the filament into the tool'); away332(s); await p.reload(); await p.see('The load of T6 isn’t finished', 20000); await p.tap('Show prompt'); await p.see('Push the filament into the tool'); await sleep(600);
  eq([await p.js(`[...document.querySelectorAll('#screen [data-act="prompt"]')].every((b)=>b.getAttribute('aria-disabled')==='true')`), waits332(s)], [true, [true, false, false, false]], 'no answer from here');
});
// ===== 348 to 433: what the review of b99f2b5 found =====

// --- What comes in with a link, a file or the printer stays text ---
// (security)
const MARK = '"><i class="mark"></i>', marks = (p) => p.js(`document.querySelectorAll('#screen i.mark').length`);   // (an element that does nothing, see run.mjs)
await test('364: a page of the address that is none opens Home, and nothing goes to the printer', '', async (p, { s }) => {
  const sent = sendsOf(s), asked = s.sim.call, all = []; s.sim.call = (m, a) => { all.push(m); return asked(m, a); };
  await p.js(`window.old=1;location.search='?kiosk&printer='+${JSON.stringify(encodeURIComponent(`localhost:${PORT}`))}+'&view='+${JSON.stringify(encodeURIComponent(MARK))};0`); for (let i = 0; i < 200 && await p.js(`!!window.old||!document.querySelector('#screen main')`).catch(() => true); i++) await sleep(50);
  await sleep(900); eq([await marks(p), await p.js('dockside.ui.view'), all.includes('printer.objects.subscribe'), sent.n], [0, 'home', true, 0], 'no such element, Home, it is the page of that printer, and nothing is sent');
  await p.see('View only'); await p.see('T3 in printhead'); await p.tap('Files'); await p.see('cable_clip'); eq([await marks(p), sent.n], [0, 0], 'nor on the next page');
});
// (the three ways that the status comes in: with the connection, by itself, and when it is asked for)
await test('366: text in the place of a number is no markup, whichever way the status comes', '', async (p, { s }) => {
  const st = s.sim.o.indx_toolchanger.stats, care = async (says) => { await p.js(`dockside.acts.go('care');0`); await p.see(says); await sleep(150); return marks(p); }, ask = s.sim.call.bind(s.sim); let put = null;
  s.sim.call = async (m, a) => { const r = await ask(m, a); if (put !== null && m === 'printer.objects.query' && a.objects.indx_toolchanger !== undefined && r.status.indx_toolchanger.stats) r.status.indx_toolchanger.stats.changes = put; return r; };
  eq([await care('nozzle drops'), await p.js('dockside.s.p.indx_toolchanger.stats.lost_nozzles')], [0, 3], 'with the connection'); await p.see('3 nozzle drops');
  st.changes = 12; s.sim.publish(); eq(await care('12 tool changes'), 0, 'a number by itself'); st.changes = MARK; s.sim.publish(); await p.gone('12 tool changes'); eq(await care('3 nozzle drops'), 0, 'text by itself');
  put = 14; await p.js('dockside.acts.resense();0'); eq(await care('14 tool changes'), 0, 'a number that was asked for'); put = MARK; await p.js('dockside.acts.resense();0'); await p.gone('14 tool changes'); eq(await care('3 nozzle drops'), 0, 'text that was asked for');
}, { before: (sim) => { Object.assign(sim.o.indx_toolchanger.stats, { changes: MARK, lost_nozzles: 3 }); } });
// (what one screen keeps at the printer all of them show, also one that only looks)
await test('366: the dock that is kept at the printer is no markup on the page of a file', '', async (p, { s }) => {
  const sent = sendsOf(s); await p.see('View only'); await p.tap('Files'); await p.see('cable_clip'); await p.tap('cable_clip'); await p.see('may be in dock ”›‹i class=”mark”›‹/i›'); await sleep(300); eq([await marks(p), sent.n], [0, 0], 'text');
  s.sim.db.plate = { clear: true, dock: 3 }; s.sim.notify('notify_klippy_ready', []); await p.see('may be in dock 3'); eq([await marks(p), sent.n], [0, 0], 'a number');
}, { before: (sim) => { sim.o.toolhead.homed_axes = ''; sim.db.plate = { clear: true, dock: MARK }; } });

// --- The plate, and prints that are scheduled ---
// (plate)
// (what a printer has that Dockside is new to: no record, and what is left of a print that somebody has closed)
const new349 = (what = () => {}) => ({ before: (sim) => { delete sim.db.plate; what(sim.o, sim); } });
for (const [what, left] of [['a print of a file was closed', (o) => { o.print_stats.job_count = 1; }], ['a print of a computer has ended', (o) => { o.indx_toolchanger.host_prints = 1; }], ['nobody knows whether anything was printed, as Klipper was started since', () => {}], ['only a mark was kept', (o, sim) => { sim.db.plate = { mark: { id: o.indx_toolchanger.extruded_id, jobs: 0, hosts: 0 } }; }]])
  await test(`349: without a record the plate isn’t known: ${what}`, 'control=1', async (p, { s }) => {
    await p.see('Ready'); await sleep(600); await file(p); await p.see('Is the plate clear?'); eq([await off(p), (await p.text()).includes('Ready to print')], [[true, true], false], 'nothing can be started'); await p.js(`dockside.acts.start('m600_test.gcode')`); await sleep(400); eq([s.sim.o.print_stats.state, s.sim.db.plate?.clear], ['standby', undefined], 'nothing starts, and nothing is noted as said');
    // asked once
    await p.tap('Plate is clear'); await p.see('Ready to print'); await sleep(300); eq([await off(p), s.sim.db.plate.clear], [[false, false], true], 'said'); await p.reload(); await p.see('Ready'); await sleep(500); await file(p); await p.see('Ready to print'); await p.tap('Start print'); await p.see('Preparing'); eq(s.sim.o.print_stats.state, 'printing', 'it starts');
  }, new349(left));
await test('349: with a record that says so nothing is asked', 'control=1', async (p, { s }) => { await p.see('Ready'); await sleep(600); await file(p); await p.see('Ready to print'); eq(await off(p), [false, false], 'now and later'); await p.js(`dockside.acts.home()`); await p.gone('Is the plate clear?'); for (let i = 0; i < 40 && s.sim.o.toolhead.homed_axes !== 'xyz'; i++) await sleep(100); eq(s.sim.o.toolhead.homed_axes, 'xyz', 'homed'); });
await test('349: Home and a cold pull ask right after a start, without a record', 'control=1', async (p, { s }) => {
  const sent = []; const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/HOME|COLD_PULL/.test(a?.script)) sent.push(a.script.split('\n').at(-1)); return call(m, a); };
  await p.see('Ready'); await p.tap('Control'); await p.tap('Home Hold'); await p.see('Is the plate clear?'); await p.tap('Back'); await p.gone('Is the plate clear?'); await p.js('dockside.acts.coldrun(2)'); await p.see('Is the plate clear?'); await sleep(400); eq([sent, s.sim.o.toolhead.homed_axes], [[], ''], 'nothing moves before the answer');
  await p.tap('Plate is clear'); await p.see('Have light-colored PLA ready', 15000); eq([sent.length, s.sim.db.plate.clear], [1, true], 'said once'); await s.sim.script('_COLD_PULL_ABORT'); s.sim.o.toolhead.homed_axes = ''; s.sim.publish(); await p.gone('Have light-colored PLA ready'); await p.js('dockside.acts.home()'); await sleep(500); eq((await p.text()).includes('Is the plate clear?'), false, 'not again');
}, new349());
await test('349: a print that was scheduled elsewhere is not taken back as nobody has said anything of the plate', 'control=1', async (p, { s }) => {
  const m = s.sim.o['gcode_macro PRINT_AFTER'], sent = []; const call = s.sim.call.bind(s.sim); s.sim.call = (q, a) => { if (/PRINT_AFTER/.test(a?.script)) sent.push(a.script); return call(q, a); };
  await p.see('is scheduled'); await sleep(2500); eq([m.file, sent, await p.js('dockside.s.plate.wait??null')], ['m600_test.gcode', [], null], 'it stays'); await file(p); await p.see('Is the plate clear?');
  // a print that has run since is another matter
  await p.js(`dockside.acts.go('home')`); s.sim.o.print_stats.job_count++; s.sim.db.plate = { clear: true, job: null, mark: { id: s.sim.o.indx_toolchanger.extruded_id, jobs: 0, hosts: 0 } }; s.sim.publish(); await p.reload(); await p.see('needs a clear plate', 9000); await sleep(400); eq([m.file, sent.length], ['', 1], 'taken back');
}, new349((o) => { Object.assign(o['gcode_macro PRINT_AFTER'], { file: 'm600_test.gcode', id: 41, delay: 7200 }); }));
// (one browser, first with the page that only looks, then with the one that has control.  And another browser with control)
const NOTE351 = `localStorage.getItem('dockside.plate.full 127.0.0.1:${PORT}')`, printed351 = async (a, b, s) => { await a.see('View only', 20000); await b.see('Ready', 20000); s.sim.scenarios.print(); for (const w of [a, b]) await w.see('Printing'); await s.sim.script('CANCEL_PRINT'); for (const w of [a, b]) await w.see('Canceled'); await sleep(900); await b.tap('Plate is clear'); await b.see('The plate is clear'); await sleep(300); eq(s.sim.db.plate.clear, true, 'said at the other screen'); };
// (what goes to the printer about it, and what is written of the plate)
const goes351 = (s) => { const out = [], call = s.sim.call.bind(s.sim); s.sim.call = (m, q) => { if (/PRINT_AFTER/.test(q?.script)) out.push(q.script); if (m === 'server.database.post_item' && q.key === 'plate.clear') out.push([q.key, q.value]); return call(m, q); }; return out; };
const later351 = async (b) => { await b.js(`dockside.acts.go('files')`); await b.tap('m600_test, 9 min'); await b.tap('Start later'); await b.tap('1 h'); await b.see('is scheduled'); await sleep(400); }, control351 = async (a) => { await a.js(`setTimeout(()=>{location.search+='&control=1'});0`); await sleep(500); await a.see('is scheduled'); await sleep(2500); };
await test('351: what a page has seen that only looks cancels no scheduled print when its browser has control', '', async (a, { s }) => { const b = await open(`printer=127.0.0.1:${PORT}&control=1`); try {
  await printed351(a, b, s); await later351(b); const sent = goes351(s), id = timer(s).id; await control351(a); eq([sent, timer(s).file, timer(s).id, s.sim.db.plate.clear, await a.js(NOTE351)], [[], 'm600_test.gcode', id, true, null], 'nothing is canceled, and nothing written');
  // (a print that has run since is another matter)
  s.sim.o.print_stats.job_count++; s.sim.publish(); await a.see('needs a clear plate'); eq(sent.some((x) => /CANCEL=1/.test(x)), true, 'taken back then');
} finally { await b.close(); } }, { at: '127.0.0.1' });
await test('351: a note that an older version has left in the browser is over once somebody has said that the plate is clear', '', async (a, { s }) => { const b = await open(`printer=127.0.0.1:${PORT}&control=1`), old = () => a.js(`localStorage.setItem('dockside.plate.full 127.0.0.1:${PORT}','1')`); try {
  await printed351(a, b, s); await later351(b); await old(); await a.reload(); await a.see('View only'); await sleep(900); eq([(await a.text()).includes('Remove the print from the plate'), await a.js('dockside.s.plate.clear')], [false, true], 'loaded anew, it asks for nothing');
  await old(); const sent = goes351(s); await control351(a); eq([sent, timer(s).file, await a.js(NOTE351)], [[], 'm600_test.gcode', null], 'nor with control');
  // (without the counts of the printer nobody can say which of the two is the later word: the plate counts as full)
  delete s.sim.o.print_stats.job_count; s.sim.db.plate = { ...s.sim.db.plate, mark: { ...s.sim.db.plate.mark, jobs: null } }; await old(); await a.reload(); await a.see('needs a clear plate', 9000);
} finally { await b.close(); } }, { at: '127.0.0.1' });
await test('351: a page that only looks hears that the plate was confirmed at another screen', '', async (a, { s }) => { const b = await open(`printer=127.0.0.1:${PORT}&control=1`); try {
  await printed351(a, b, s); await a.see('The plate is clear', 14000);
} finally { await b.close(); } }, { at: '127.0.0.1' });
// What is said of the time of a scheduled print at a screen: in how many minutes that is, by the clock of that screen
const inMin350 = async (w, re = /for (\d+):(\d\d)/) => { const m = re.exec(await w.text()), now = m && await w.js(`(()=>{const d=new Date(Date.now());return d.getHours()*60+d.getMinutes()})()`); return m ? (+m[1] * 60 + +m[2] - now + 2880) % 1440 : null; };
const near350 = (x, want, what) => { if (!(x != null && Math.abs(x - want) <= 1.5)) throw new Error(`${what}: ${x} min, not ${want}`); }, sent350 = (sent) => { const l = sent.filter((x) => /FILE/.test(x)), n = (k) => +(new RegExp(`${k}=(\\d+)`).exec(l[0])?.[1] || 0); return l.length === 1 ? n('MINUTES') + n('SECONDS') / 60 : null; };
const BY350 = [['the same', 0], ['2 h ahead', 120], ['30 min behind', -30], ['2 h behind', -120]], abs350 = async (p, s) => { s.sim.o.filaments.loaded[1] = 'ABS'; s.sim.publish(); await p.see('scheduled, but T1 needs PLA · ABS loaded'); };
for (const [name, min] of BY350) await test(`350: “Plate is clear” sets a print again for the moment that was chosen, with the clock of the screen that chose it ${name}`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await off350(q, min); await waits158(p, q, s); for (const w of [p, q]) near350(await inMin350(w, /due (\d+):(\d\d)/), 60, 'while it waits'); const sent = cmds(s); await p.tap('Plate is clear'); await p.see('is scheduled for'); near350(sent350(sent), 60, 'the wait that is sent'); await q.see('is scheduled for'); for (const w of [p, q]) near350(await inMin350(w), 60, 'set again');
}));
for (const [name, min] of [['3 h back', -180], ['10 h forward', 600]]) await test(`350: a clock that is set ${name} while a print waits for the plate changes nothing of its time`, 'control=1', async (p, { s }) => {
  await inHour(p); s.sim.scenarios.print(); await p.see('Printing'); await s.sim.script('CANCEL_PRINT'); await p.see('Canceled'); await sleep(900); await p.tap('Close'); await p.see('needs a clear plate'); await off350(p, min); await sleep(300); near350(await inMin350(p, /due (\d+):(\d\d)/), 60, 'while it waits');
  const sent = cmds(s); await p.tap('Plate is clear'); await p.see('is scheduled for'); near350(sent350(sent), 60, 'the wait that is sent'); near350(await inMin350(p), 60, 'set again');
});
// (a filament that doesn't fit can be put right until a minute and a half before.  105 s before, and then 80 s)
const soon350 = async (p, s) => { await passes350(s, 3600 - 105 - (Date.now() - set350) / 1000, p); await sleep(6500); eq(timer(s).file, CLIP, 'it can still be put right'); await passes350(s, 25, p); await p.see('Scheduled print canceled', 15000); eq([timer(s).file, (await p.text()).includes('no longer matches the tools (T1 needs PLA · ABS loaded)')], ['', true], 'canceled in time'); }; let set350 = 0;
for (const [name, min] of [['the same', 0], ['10 min ahead', 10], ['10 min behind', -10]]) await test(`350: a page that is opened later cancels a print with a wrong filament shortly before its time, with the clock of the screen that chose it ${name}`, 'control=1', async (p, { s }) => {
  await two(p, s, async (q) => { await off350(q, min); set350 = Date.now(); await inHour(q); await sleep(800); }); await p.reload(); await p.see('is scheduled for'); near350(await inMin350(p), 60, 'the start that it names'); await abs350(p, s); await soon350(p, s);
});
for (const [name, min] of [['3 h back', -180], ['10 h forward', 600]]) await test(`350: a clock that is set ${name} cancels no print too early or too late`, 'control=1', async (p, { s }) => {
  set350 = Date.now(); await inHour(p); await p.js(`dockside.acts.go('home')`); await p.see('is scheduled for'); await off350(p, min); await sleep(300); near350(await inMin350(p), 60, 'the start that it names'); await abs350(p, s); await soon350(p, s);
});
// (what has to last for some seconds goes by no clock that somebody can set: also when it is set in just those seconds)
for (const [name, min] of [['1 h forward', 60], ['1 h back', -60], ['by nothing', 0]]) await test(`350: a sensor that sees nothing for a moment, right before the start, cancels no print: also when the clock is set ${name} in that moment`, 'control=1', async (p, { s }) => {
  const sees = (on) => { s.sim.o.indx_filament_sensors.filament_detected[1] = on; s.sim.publish(); }; await inHour(p); await p.js(`dockside.acts.go('home')`); await p.see('is scheduled for'); await sleep(900); await passes350(s, 3540, p); await sleep(1500);
  sees(false); await sleep(600); await off350(p, min); await sleep(700); sees(true); await sleep(4500); eq([timer(s).file, await goneAt(p)], [CLIP, []], 'it stays'); near350(await inMin350(p), 1, 'the start that it names');
  sees(false); await p.see('T1: no filament at its sensor), so the scheduled print was canceled', 15000); eq(timer(s).file, '', 'gone for good, and that cancels it');
});
await test('350: a restart of Klipper is said to cancel a print that was scheduled by a screen whose clock is behind', 'control=1', async (p, { s }) => {
  await two(p, s, async (q) => { await off350(q, -120); await inHour(q); await sleep(800); }); await p.reload(); await p.see('is scheduled for'); s.sim.restart(); await p.see('Scheduled print canceled', 15000); near350(await inMin350(p, /was scheduled for (\d+):(\d\d)/), 60, 'its time');
});
await test('350: a print that waits for the plate keeps its time when the computer of the printer is started anew', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  // (its clock that nobody sets begins at nothing then.  The time of day goes on)
  await off350(q, 120); await waits158(p, q, s); s.sim.passed = 20 - performance.now() / 1000; s.sim.o.indx_toolchanger.extruded_id = 'anew350'; s.sim.publish(); await p.reload(); await p.see('needs a clear plate'); await sleep(1500); near350(await inMin350(p, /due (\d+):(\d\d)/), 60, 'while it waits');
  const sent = cmds(s); await p.tap('Plate is clear'); await p.see('is scheduled for'); near350(sent350(sent), 60, 'the wait that is sent');
}));
// (the time of day of the printer's computer is put right while a print waits, and then Klipper restarts.  That is no new start of that
// computer, which has been on for 5000 s here.  anew: the page is loaded again in between, and has seen nothing of it)
for (const [name, h, anew] of [['2 h back', -2, false], ['2 h forward', 2, false], ['1 h back', -1, true], ['1 h forward', 1, true]]) {
  const put = async (p, s) => { s.sim.clockOff = h * 3600; await sleep(2500); if (anew) await p.reload(); }, how = `the printer’s clock is put ${name}${anew ? ', and the page is opened anew' : ''}, and Klipper restarts`;
  await test(`350: ${how}: the message names the start that was chosen`, 'control=1', async (p, { s }) => {
    await inHour(p); await sleep(1500); await put(p, s); await p.see('is scheduled for'); await sleep(900); s.sim.restart(); await p.see('Scheduled print canceled', 15000); near350(await inMin350(p, /was scheduled for (\d+):(\d\d)/), 60, 'its time');
  });
  await test(`350: ${how}: “Plate is clear” sends the wait that is left`, 'control=1', async (p, { s }) => {
    await inHour(p); s.sim.scenarios.print(); await p.see('Printing'); await s.sim.script('CANCEL_PRINT'); await p.see('Canceled'); await sleep(900); await p.tap('Close'); await p.see('needs a clear plate'); await sleep(900); await put(p, s); await p.see('needs a clear plate'); s.sim.restart(); await sleep(6000);
    await p.see('needs a clear plate', 15000); near350(await inMin350(p, /due (\d+):(\d\d)/), 60, 'while it waits'); const sent = cmds(s); await p.ready('Plate is clear', 15000); await p.tap('Plate is clear'); await p.see('is scheduled for'); near350(sent350(sent), 60, 'the wait that is sent');
  });
}
for (const [kind, asks] of [['lost', 'Return it by hand to its original dock (3)'], ['unknown', 'Find the empty dock and tap its number.']]) await test(`348: a screen that only looks asks for no hand while a scheduled print can start, with a nozzle that is ${kind}`, '', async (p, { s }) => { const sent = sendsOf(s), set = (x) => { s.sim.o['gcode_macro PRINT_AFTER'].file = x; s.sim.publish(); };
  await p.see('Ready'); set('cable_clip_4x.gcode'); s.sim.scenarios[kind](); s.sim.publish(); await p.see('is still scheduled and can start by itself. Keep your hands out of the printer.', 9000); await sleep(1500); eq((await p.text()).includes(asks), false, 'it can start at any moment');
  eq(await p.js(`document.querySelector('[data-act="unlater"]').dataset.look`), '1', 'and it can’t cancel it'); set(''); await p.see(asks, 9000); eq(sent.n, 0, 'nothing was sent');
});
// (five minutes before its start, on a page that was opened since: what is noted of that time is all that the page has.  The clock of the screen that
// scheduled it was ahead, so without the one of the printer there would be hours)
for (const [what, damage, min = 0] of [['a time in some thousand years', (d) => { d.at = 1e15; }], ['a number as the clock of its time', (d) => { d.by = 5; }, 120], ['all of it, the control', () => {}]]) await test(`348: no hand is asked for right before a scheduled print, with ${what} in its note`, 'control=1', async (p, { s }) => {
  await off350(p, min); await inHour(p); await sleep(900); damage(s.sim.db.plate.due); await passes350(s, 3300); await p.reload(); await p.see('is scheduled', 20000); await sleep(1500); await p.js(`dockside.set({sheet:{k:'plate'}});0`); await p.see('Is the plate clear?');
  await p.see('is still scheduled and can start by itself. Keep your hands out of the printer.'); eq([(await p.text()).includes('Check the plate and remove anything on it'), timer(s).file], [false, CLIP], 'nobody reaches for the plate'); await p.ready('Cancel scheduled print');
});
// (the page that knew the file is gone, and nobody says that the file was replaced.  hot: the new one has the size, the time and the tools of the
// old one, and a hotter bed)
const away369 = async (p, fn) => { const url = await p.js('location.href'); await p.js(`setTimeout(()=>{location.href='about:blank'});0`); await sleep(700); await fn(); await p.js(`setTimeout(()=>{location.href=${JSON.stringify(url)}});0`).catch(() => {}); await sleep(500); };
const waits369 = async (p, s) => { await page327(p); await sleep(1300); const got = sentTo(s); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); await p.tap('1 h'); await p.see('Scheduled to start'); await sleep(900); const seen = +/ SEEN=([\d.]+)/.exec(got(/PRINT_AFTER FILE/)[0])?.[1] || null; await more327(s, 'canceled'); await p.see('needs a clear plate'); await sleep(900); return seen; };
const looked369 = (x) => (x?.looked ? +x.looked.toFixed(3) : null), hot369 = (s) => s.sim.edit(CLIP, { first_layer_bed_temp: 110 }, false), notes369 = (s) => [timer(s).file, s.sim.db.plate.wait?.file ?? null, s.sim.db.plate.due?.file ?? null];
await test('369: “Plate is clear” finds a file that was replaced while the print waited, with the same size, time and tools', 'control=1', async (p, { s }) => {
  const seen = await waits369(p, s); await away369(p, () => hot369(s)); await p.see('needs a clear plate', 20000); await sleep(900); const got = sentTo(s); await p.tap('Plate is clear'); await p.see('The file has changed since you scheduled it.'); await p.see('Review the file, then start the print or schedule it again.'); await sleep(900); await p.shot('369-replaced');
  eq([+/ SEEN=([\d.]+)/.exec(got(/PRINT_AFTER FILE/)[0])[1], got(/PRINT_AFTER FILE/).length, notes369(s), await errs(p)], [seen, 1, ['', null, null], []], 'the time of the first look is sent, and nothing is scheduled');
  // its page is there with the new file, and what is scheduled there is that one
  await p.tap('Close'); eq([await p.js('dockside.ui.file'), await p.js(`document.querySelector('.facts').innerText.includes('110°')`)], [CLIP, true], 'the new file'); await p.ready('Start later'); await p.tap('Start later'); await p.ready('1 h'); await sleep(500); await p.tap('1 h'); await p.see('Scheduled to start'); await sleep(600); const next = +/ SEEN=([\d.]+)/.exec(got(/PRINT_AFTER FILE/)[1])[1]; eq([next > seen, notes369(s), looked369(s.sim.db.plate.due)], [true, [CLIP, null, CLIP], next], 'after another look');
}, ASKS333);
await test('369: ... and one that wasn’t replaced is set again with one tap, by a page that was just opened', 'control=1', async (p, { s }) => {
  const seen = await waits369(p, s); await away369(p, () => {}); await p.see('needs a clear plate', 20000); await sleep(900); const got = sentTo(s); await p.tap('Plate is clear'); await p.see('is scheduled for'); await sleep(900);
  eq([+/ SEEN=([\d.]+)/.exec(got(/PRINT_AFTER FILE/)[0])[1], got(/PRINT_AFTER FILE/).length, notes369(s), looked369(s.sim.db.plate.due), await errs(p)], [seen, 1, [CLIP, null, CLIP], seen, []], 'with the time of the first look');
  // (and once more: another print, and the file is replaced then)
  await more327(s, 'canceled'); await p.see('needs a clear plate'); await sleep(900); await away369(p, () => hot369(s)); await p.see('needs a clear plate', 20000); await sleep(900); await p.tap('Plate is clear'); await p.see('The file has changed since you scheduled it.'); eq(notes369(s), ['', null, null], 'that look counts on');
}, ASKS333);
await test('369: a note from before that time was kept doesn’t count as looked at just now', 'control=1', async (p, { s }) => {
  await waits369(p, s); await away369(p, () => { delete s.sim.db.plate.wait.looked; hot369(s); }); await p.see('needs a clear plate', 20000); await sleep(900); const got = sentTo(s); await p.tap('Plate is clear'); await p.see('Couldn’t verify whether the file has changed.'); await sleep(700); eq([got(/PRINT_AFTER FILE/), notes369(s), await p.js('dockside.ui.file')], [[], ['', null, null], CLIP], 'its page is there, and nothing is scheduled');
}, ASKS333);
await test('369: with a printer that can’t look for that, a print is set again as ever', 'control=1', async (p, { s }) => {
  await waits369(p, s); await away369(p, () => {}); await p.see('needs a clear plate', 20000); await sleep(900); await p.tap('Plate is clear'); await p.see('is scheduled for'); await sleep(700); eq([notes369(s), await errs(p)], [[CLIP, null, CLIP], []], 'with one tap');
}, LOOKS310);
// --- 370: the page that schedules a print is gone before the printer answers ---
// (held: the command is on its way.  first: it waits behind another one of the printer, or else the printer has done it and only the answer is held back.  go: on with it)
const held370 = (s, first) => { const call = s.sim.call.bind(s.sim), h = { sent: false, set: false }; const free = new Promise((r) => { h.go = r; }); s.sim.WAIT_HERE = () => free; h.busy = () => first && void s.sim.script('WAIT_HERE'); s.sim.call = async (m, a) => { if (h.sent || !/PRINT_AFTER FILE/.test(a?.script || '')) return call(m, a); h.sent = true; const r = await call(m, a).finally(() => { h.set = true; s.sim.publish(); }); if (!first) await free; return r; }; return h; };
// (loaded anew: the printer is at work for the command before, and Home is headed with that, 352)
const works370 = (q) => q.see('Working', 20000);
const till370 = async (is, what, ms = 9000) => { for (const end = Date.now() + ms; !(await is());) { if (Date.now() > end) throw new Error(`Not: ${typeof what === "function" ? what() : what}`); await sleep(50); } };
const tap370 = async (q, h) => { await q.js(`dockside.acts.go('files');0`); await q.tap('cable_clip_4x'); await q.ready('Start later'); await sleep(700); await q.tap('Start later'); await q.ready('1 h'); await sleep(400); h.busy(); await q.tap('1 h'); await till370(() => h.sent, 'the command is sent'); };
const leave370 = async (q, how) => { const url = await q.js('location.href'); await q.js(`setTimeout(()=>{location.href='about:blank'});0`); await sleep(700); if (how === 'reloaded') await q.js(`setTimeout(()=>{location.href=${JSON.stringify(url)}});0`).catch(() => {}); };
const due370 = (s) => s.sim.db.plate.due ?? null, says370 = async (w) => { await w.js(`dockside.acts.sheet('pending');0`); await sleep(300); const t = await w.text(); await w.js('dockside.set({sheet:null});0'); return /Starts at .* if the printer is free then/.test(t); };
for (const first of [true, false]) for (const how of ['closed', 'reloaded', 'left open']) await test(`370: a print scheduled from a page that is ${how} before the printer ${first ? 'gets to it' : 'has answered'} is known at every screen`, 'control=1', async (p, { s }) => {
  const h = held370(s, first), since = Date.now(); let q = await open(`printer=localhost:${PORT}&control=1`);
  try {
    await q.see('Ready', 20000); await tap370(q, h); if (how !== 'left open') await leave370(q, how); if (first) { await sleep(900); eq(timer(s).file, '', 'the printer hasn’t got to it'); } h.go(); await till370(() => timer(s).file, 'it is set');
    await p.js(`dockside.acts.go('home');0`); await p.see(/is scheduled for \d+:\d\d/); await till370(() => due370(s)?.id != null, 'its number is noted'); await sleep(900); const d = due370(s), id = timer(s).id;
    eq([d.file, d.id, d.delay ?? null, Math.abs(d.at - since - 3600000) < 20000, typeof d.rev, how === 'left open' || !!d.looked, /PLA/.test(d.need), d.has?.[1]?.type], [CLIP, id, null, true, 'string', true, true, 'PLA'], 'what is noted'); eq(await says370(p), true, 'the dialog names the time');
    if (how !== 'closed') { await q.see(/is scheduled for \d+:\d\d/, 20000); eq(await errs(q), [], 'nothing to say there'); }
    // a filament that doesn't fit is said, and cancels it in time
    if (first && how !== 'reloaded') { await s.sim.script('SET_FILAMENT TOOL=1 TYPE=ABS'); await p.see('T1 needs PLA · ABS loaded'); if (how === 'closed') { set350 = since; await soon350(p, s); } }
  } finally { await q.close(); }
}, ASKS333);
await test('370: ... and starts as long after that as it was told, however long the command has waited', 'control=1', async (p, { s }) => {
  const h = held370(s, true); let q = await open(`printer=localhost:${PORT}&control=1`); try { await q.see('Ready', 20000); await tap370(q, h); } finally { await q.close(); }
  // (an hour from when the printer gets to it, 5 minutes later)
  await passes350(s, 300, p); h.go(); await p.see(/is scheduled for \d+:\d\d/); await till370(() => due370(s)?.id != null, 'its number is noted'); near350(await inMin350(p), 60, 'the start that it names'); await p.reload(); await p.see(/is scheduled for \d+:\d\d/); await p.js(CLOCK350('window.went=300000')); await sleep(300); near350(await inMin350(p), 60, 'a page that is opened later');
}, ASKS333);
await test('370: ... also with tools that were chosen for it', 'control=1', async (p, { s }) => {
  const h = held370(s, true); await s.sim.script('SET_FILAMENT TOOL=5 TYPE=PLA'); s.sim.publish(); await own328(p); await p.tap('Start later'); await p.ready('1 h'); await sleep(400); h.busy(); await p.tap('1 h'); await till370(() => h.sent, 'the command is sent'); await leave370(p, 'reloaded'); await works370(p); await sleep(1500); await p.js(`window.odd=[];new MutationObserver(()=>{const x=/[^\\n]*(lost its tool|may not have its)[^\\n]*/.exec(document.body.innerText);if(x)odd.push(x[0])}).observe(document.body,{childList:true,subtree:true,characterData:true});0`);
  // (the printer says that the print is set, and a moment later with which tools)
  const map = s.sim.M863.bind(s.sim); s.sim.M863 = async (a) => { s.sim.M863 = map; await sleep(400); return map(a); }; h.go();
  await p.see(/is scheduled for \d+:\d\d/, 20000); await till370(() => due370(s)?.id != null && !due370(s).plan?.lost, () => `the printer has these tools, and that is noted: ${JSON.stringify([due370(s), s.sim.o.indx_tool_mapping])}`); await sleep(6500); eq([timer(s).file, due370(s).plan.to[1], await errs(p), await p.js('odd')], [CLIP, 5, [], []], 'it stays, and nothing is said against it');
}, ASKS333);
// (wrong: for how long a page names the start as if all was well, in ms, although the printer has said that it keeps no tools any more)
const WRONG370 = `window.wrong=0;{let from=0;setInterval(()=>{const S=window.dockside?.s,is=!!S?.listed&&!!S.plate?.due&&S.p.indx_tool_mapping?.kept===false&&/is scheduled for/.test(document.body.innerText);from=is?from||performance.now():0;if(is)wrong=Math.max(wrong,performance.now()-from)},20)};0`, LOST370 = 'lost its tool assignments at the printer';
await test('370: ... and when the printer loses them later, that is said at once, also by a page that is opened after that', 'control=1', async (p, { s }) => {
  await s.sim.script('SET_FILAMENT TOOL=5 TYPE=PLA'); s.sim.publish(); await own328(p); await p.tap('Start later'); await p.ready('1 h'); await sleep(400); await p.tap('1 h'); await p.see('is scheduled for'); await sleep(1500); const quick = async (what) => { await p.see(LOST370, 20000); const ms = await p.js('wrong'); if (!(ms < 500)) throw new Error(`${what}: only after ${Math.round(ms)} ms`); };
  // (it can't be canceled, so that it is still there for the page that is opened later)
  const late = s.sim.PRINT_AFTER.bind(s.sim); s.sim.PRINT_AFTER = async (a) => { if (a.CANCEL) throw new Error('Not now'); return late(a); };
  await p.js(WRONG370); await s.sim.script('INDX_TOOL_MAPPING RESTORE=1'); s.sim.publish(); await quick('a page that is open');
  // (nothing is told to the new page before somebody looks)
  const call = s.sim.call.bind(s.sim); let go; const looks = new Promise((r) => { go = r; }); s.sim.call = async (m, a) => { if (m === 'printer.objects.subscribe') await looks; return call(m, a); };
  await p.reload(); await till370(() => p.js('!!window.dockside&&!dockside.s.synced').catch(() => false), 'the page is loaded anew'); await p.js(WRONG370); go(); await quick('a page that is opened later'); eq(timer(s).file, CLIP, 'it is set still');
}, ASKS333);
await test('370: ... and what was chosen for it is not taken for set when the printer doesn’t have it', 'control=1', async (p, { s }) => {
  const h = held370(s, true); await s.sim.script('SET_FILAMENT TOOL=5 TYPE=PLA'); s.sim.publish(); await own328(p); await p.tap('Start later'); await p.ready('1 h'); await sleep(400); h.busy(); await p.tap('1 h'); await till370(() => h.sent, 'the command is sent'); await leave370(p, 'reloaded'); await sleep(1500);
  s.sim.M863 = async () => { throw new Error('Not this one'); }; h.go(); await p.see('Scheduled print canceled', 25000); eq([timer(s).file, due370(s)], ['', null], 'canceled');
}, ASKS333);
for (const how of ['left open', 'reloaded']) await test(`370: a schedule that the printer refuses leaves no note, with its page ${how}`, 'control=1', async (p, { s }) => {
  const h = held370(s, true); await tap370(p, h); eq([due370(s)?.file, due370(s)?.id ?? null, due370(s)?.delay], [CLIP, null, 3600], 'noted before'); if (how === 'reloaded') await leave370(p, how); else await sleep(700);
  // (as long as the printer hasn't got to it, it can still be set)
  if (how === 'reloaded') { await works370(p); await sleep(12000); eq(due370(s)?.file, CLIP, 'it stays while the command waits'); }
  hot369(s); h.go(); if (how === 'left open') await p.see('has changed since it was checked'); await till370(() => due370(s) === null, 'the note is gone', 14000); eq([timer(s).file, s.sim.db.plate.wait ?? null], ['', null], 'nothing is set');
}, ASKS333);
// (a display that is there all the time has never read that note, and a print that waits as long comes from a console after it, for the file as it is by then)
const COMES370 = [['a printer that looks for the file', ASKS333], ['a printer that doesn’t', NEW310]], console370 = async (p, s) => { hot369(s); await p.js(`dockside.acts.go('files');0`); await sleep(500); await p.js(`dockside.acts.go('home');0`); await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); await p.see('is scheduled', 20000); await sleep(8000); eq([timer(s).file, await errs(p)], [CLIP, []], 'the print from the console stays'); eq(await says370(p), false, 'nobody here has set it'); };
const goes370 = async (q, h) => { try { await q.see('Ready', 20000); await tap370(q, h); } finally { await q.close(); } };
for (const [what, printer] of COMES370) await test(`370: a schedule that is refused after its page was closed leaves no note at a display that was there all the time: ${what}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await sleep(700); const real = s.sim.PRINT_AFTER, h = held370(s, true); await goes370(await open(`printer=localhost:${PORT}&control=1`), h); eq([due370(s)?.file, await p.js('dockside.s.plate.due??null')], [CLIP, null], 'noted, and not known at the display');
  s.sim.PRINT_AFTER = async () => { throw new Error('PRINT_AFTER isn’t available while a print is running or paused'); }; h.go(); await till370(() => h.set, 'refused'); s.sim.PRINT_AFTER = real; await till370(() => due370(s) === null, 'the note is gone', 20000);
  await p.js('dockside.s.errors=[];0'); await console370(p, s);
}, printer);
await test('370: a print that has waited behind another command is the one that was noted, and not one that comes much later', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await sleep(700); const page = () => open(`printer=localhost:${PORT}&control=1`), w = held370(s, true); await goes370(await page(), w); await passes350(s, 300, p); w.go(); await p.see(/is scheduled for \d+:\d\d/); await till370(() => due370(s)?.id === timer(s).id, 'its number is noted'); await sleep(600); eq(await says370(p), true, '5 minutes later, that one was set here');
  // (the page was closed before anything went out: the printer never got it, and says nothing)
  await s.sim.script('PRINT_AFTER CANCEL=1'); s.sim.publish(); await till370(() => due370(s) === null, 'nothing is noted any more', 14000); const call = s.sim.call.bind(s.sim); let lost = 0;
  s.sim.call = (m, a) => (/PRINT_AFTER FILE/.test(a?.script || '') && !lost++ ? new Promise(() => {}) : call(m, a)); await goes370(await page(), { get sent() { return lost > 0; }, busy() {} }); eq([due370(s)?.file, await p.js('dockside.s.plate.due??null')], [CLIP, null], 'noted, and not known at the display'); await passes350(s, 1200, p); await console370(p, s); await till370(() => due370(s) === null, 'the note is gone', 14000);
}, NEW310);
await test('370: to find out about a note that is left turns no button off while the printer works for somebody else', 'control=1', async (p, { s }) => {
  const h = held370(s, true); await tap370(p, h); await leave370(p, 'reloaded'); await works370(p); const got = sentTo(s), off = () => p.js(`[...document.querySelectorAll('button')].filter((b)=>b.disabled).map((b)=>b.innerText)`), empty = () => s.sim.asked370; s.sim.asked370 = 0; const call = s.sim.call; s.sim.call = (m, a) => { if (a?.script === '') s.sim.asked370++; return call(m, a); };
  // (what the work of the other one turns off is off before that line and after it)
  await sleep(1500); eq(s.sim.asked370, 0, 'not sent yet'); const was = await off(); await till370(empty, 'the empty line is sent', 20000); await sleep(400); eq([await p.js('dockside.s.running'), await p.js(`[...document.querySelectorAll('[data-act=preheat]')].map((b)=>b.disabled)`), await off(), got(/PRINT_AFTER/)], [0, [false], was, []], 'nothing more is off'); eq(due370(s)?.file, CLIP, 'the note stays as long as the command waits');
  h.go(); await till370(() => timer(s).file, 'it is set'); await till370(() => due370(s)?.id === timer(s).id, 'its number is noted');
}, ASKS333);
await test('370: a print from a console isn’t taken for the one that a page wanted to schedule', 'control=1', async (p, { s }) => {
  const h = held370(s, true); await tap370(p, h); await leave370(p, 'reloaded'); hot369(s); h.go(); await till370(() => h.set, 'refused'); await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); await p.see('is scheduled', 20000); await sleep(1500);
  await p.js(`dockside.acts.sheet('pending');0`); await p.see('Scheduled outside Dockside'); await p.js('dockside.set({sheet:null});0'); await till370(() => due370(s) === null, 'the note is gone', 14000); eq([timer(s).file, await errs(p)], [CLIP, []], 'and the print stays');
}, ASKS333);
for (const how of ['reloaded', 'left open']) await test(`370: “Plate is clear” sets a print again, and its page is ${how} before the answer`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await waits158(p, q, s); const h = held370(s, how === 'reloaded'); await p.js(`dockside.acts.go('home');0`); await p.ready('Plate is clear'); h.busy(); await p.js('dockside.acts.plateok();0'); await till370(() => (how === 'reloaded' ? h.sent : h.set), 'the command is sent'); if (how === 'reloaded') { await leave370(p, how); h.go(); }
  // (the other screen sees first that it is set: it waits for no plate any more)
  await till370(() => !s.sim.db.plate.wait, 'it doesn’t wait any more', 20000); await sleep(1500); h.go(); await sleep(1500); for (const w of [p, q]) { await w.js(`dockside.acts.go('home');0`); await w.see(/is scheduled for \d+:\d\d/, 20000); }
  eq([timer(s).file, due370(s)?.id, s.sim.db.plate.wait ?? null, await errs(q)], [CLIP, timer(s).id, null, []], 'it is set, once');
}), ASKS333);
// --- 371: a screen that was away when the printer didn't start a scheduled print ---
const NOT371 = `The delayed print of ${CLIP} wasn't started because a print is running or paused.`, heard371 = (w) => w.js(`dockside.s.errors.filter((e)=>/^Scheduled print/.test(e.title)).map((e)=>[e.title,e.text])`), SAYS371 = [['Scheduled print didn’t start', NOT371]];
const refuse371 = async (s) => { await s.sim.script('SDCARD_PRINT_FILE FILENAME="m600_test.gcode"'); s.sim.publish(); await sleep(300); await s.sim.script('_PRINT_AFTER_START'); s.sim.publish(); await sleep(500); };
// (away: its page was left and is loaded anew, or it stays open and has lost its connection.  Nobody else is there, or q is)
const leaves371 = async (w, s, how, fn, q = null) => {
  if (how === 'is loaded anew') return away369(w, fn);
  await w.js(`window.WS=WebSocket;window.WebSocket=class{constructor(){setTimeout(()=>this.onclose?.({}),50)}send(){}close(){}};0`); s.cut(); await w.see('Printer connection lost'); if (q) await till370(() => q.js('dockside.s.synced&&!dockside.s.plate.unread&&!!dockside.s.listed'), 'the other one is there again', 20000);
  await fn(); await w.js('window.WebSocket=WS;0'); await w.gone('Printer connection lost', 20000);
};
const HOW371 = ['is loaded anew', 'only lost its connection'], back371 = async (w) => { await till370(() => w.js('!!window.dockside&&!!dockside.s.synced&&!!dockside.s.plate&&!dockside.s.plate.unread'), 'it is back', 20000); };
for (const how of HOW371) {
  await test(`371: a page that ${how} says that a scheduled print didn’t start, as another screen has heard it`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
    await bothShow(p, q); const id = timer(s).id; await leaves371(p, s, how, async () => { await refuse371(s); await q.see('Scheduled print didn’t start'); s.sim.store.length = 0; }, q); await p.see('Scheduled print didn’t start', 20000); await sleep(4500);
    eq([await heard371(p), await heard371(q), s.sim.db.plate.dropped?.id, s.sim.db.plate.dropped?.said], [SAYS371, SAYS371, id, NOT371], 'once at each, in the words of the printer'); await p.shot('371-back');
    // it was said: not again, with the page loaded anew or not
    await okAt([p, q]); await p.reload(); await back371(p); await sleep(4500); eq([await heard371(p), await heard371(q)], [[], []], 'not again');
  }), ASKS333);
  await test(`371: ... from the console, as no screen was there when the page ${how}`, 'control=1', async (p, { s }) => {
    await inHour(p); await p.see(/for \d+:\d\d/); await leaves371(p, s, how, async () => { await refuse371(s); for (let i = 0; i < 300; i++) s.sim.store.push({ message: `// line ${i}`, type: 'response', time: Date.now() / 1000 }); }); await p.see('Scheduled print didn’t start', 20000); await sleep(4500);
    eq([await heard371(p), s.sim.db.plate.dropped?.said], [SAYS371, NOT371], 'once, and noted for the others'); await okAt([p]); await p.reload(); await back371(p); await sleep(4500); eq(await heard371(p), [], 'not again');
  }, ASKS333);
  const over = async (s) => { await s.sim.script('CANCEL_PRINT'); s.sim.publish(); await sleep(300); };
  for (const [name, then] of [['it has begun', async (s) => { const m = timer(s), f = m.file; m.file = ''; await s.sim.late(f); s.sim.publish(); await sleep(500); eq(s.sim.o.print_stats.filename, CLIP, 'it prints'); }],
    ['somebody has canceled it by hand', async (s) => { await s.sim.script('PRINT_AFTER CANCEL=1'); s.sim.publish(); }],
    ['it was scheduled again since', async (s) => { await refuse371(s); await over(s); await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); s.sim.publish(); await sleep(300); }],
    ['... and that one was canceled', async (s) => { await refuse371(s); await over(s); await s.sim.script(`PRINT_AFTER FILE="${CLIP}" MINUTES=60`); await s.sim.script('PRINT_AFTER CANCEL=1'); s.sim.publish(); await sleep(300); }],
    ['the console doesn’t go back to then', async (s) => { await refuse371(s); s.sim.store = s.sim.store.filter((l) => !/delayed print|will start in/.test(l.message)); }]]) await test(`371: a page that ${how} says nothing of a scheduled print when ${name}`, 'control=1', async (p, { s }) => {
    await inHour(p); await p.see(/for \d+:\d\d/); await leaves371(p, s, how, () => then(s)); await back371(p); await sleep(7000); eq([await heard371(p), s.sim.db.plate.dropped ?? null], [[], null], 'nothing');
  }, ASKS333);
  await test(`371: a page that ${how} says nothing of a scheduled print that waits for a clear plate`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
    await bothShow(p, q); await leaves371(p, s, how, async () => { await more327(s, 'canceled'); await q.see('needs a clear plate'); await sleep(600); }, q); await p.see('needs a clear plate', 20000); await sleep(5000); eq([await heard371(p), await heard371(q)], [[], []], 'nothing');
  }), ASKS333);
}
// ... and Klipper is started anew before the page is there again: it has forgotten the number of that print, and Moonraker keeps the console.
// (its time comes: both clocks of the printer go on by that hour)
const anew371 = async (p, s, how, then) => {
  await inHour(p); await p.see(/for \d+:\d\d/); const id = timer(s).id, real = Date.now; let by = 0; Date.now = () => real() + by;
  try { await leaves371(p, s, how, async () => { by = 3600000; await passes350(s, 3600); await then(s); await s.sim.script('CANCEL_PRINT'); s.sim.publish(); await sleep(300); s.sim.restart(); await till370(() => s.sim.o.webhooks.state === 'ready', 'Klipper is there again', 15000); await sleep(500); }); await back371(p); await sleep(7000); return [await heard371(p), timer(s).id, s.sim.db.plate.dropped ? [s.sim.db.plate.dropped.id === id, s.sim.db.plate.dropped.said] : null, due370(s)]; } finally { Date.now = real; }
};
for (const how of HOW371) {
  await test(`371: ... also when Klipper was restarted before the page is there again, that ${how}`, 'control=1', async (p, { s }) => {
    eq(await anew371(p, s, how, refuse371), [SAYS371, 0, [true, NOT371], null], 'once, and noted for the others'); await okAt([p]); await p.reload(); await back371(p); await sleep(4500); eq(await heard371(p), [], 'not again');
  }, ASKS333);
  for (const [what, then] of [['it had begun', async (s) => { const m = timer(s), f = m.file; m.file = ''; await s.sim.late(f); s.sim.publish(); await sleep(500); eq(s.sim.o.print_stats.filename, CLIP, 'it prints'); }],
    ['another one was scheduled since', async (s) => { await refuse371(s); await s.sim.script('CANCEL_PRINT'); await s.sim.script('PRINT_AFTER FILE="m600_test.gcode" MINUTES=60'); await s.sim.script('PRINT_AFTER CANCEL=1'); await s.sim.script('SDCARD_PRINT_FILE FILENAME="m600_test.gcode"'); }]]) await test(`371: ... and nothing when ${what} before that, with a page that ${how}`, 'control=1', async (p, { s }) => { eq((await anew371(p, s, how, then)).slice(0, 3), [[], 0, null], 'nothing'); }, ASKS333);
}
// (its time has come here too, as in anew371: a print that is still to come is canceled by the restart, and the pages rightly say that as well)
await test('371: ... also after that print, another one and a restart of the printer', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const real = Date.now; let by = 0; Date.now = () => real() + by;
  try { await bothShow(p, q); await leaves371(p, s, 'is loaded anew', async () => { by = 3600000; await passes350(s, 3600, q); await refuse371(s); await q.see('Scheduled print didn’t start'); await sleep(500); await s.sim.script('CANCEL_PRINT'); await more327(s, 'canceled'); await s.sim.call('printer.firmware_restart'); await q.see('Ready', 20000); await sleep(1500); }, q);
  await p.see('Scheduled print didn’t start', 20000); await sleep(4500); eq(await heard371(p), SAYS371, 'once'); } finally { Date.now = real; }
}), ASKS333);
await test('371: a page that is loaded anew says that a scheduled print was canceled meanwhile, and why', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await bothShow(p, q); await leaves371(p, s, 'is loaded anew', () => dropsAt(q, s), q); await p.see('Scheduled print canceled', 20000); await sleep(4500); eq([await goneAt(p), await goneAt(q)], [[REPLACED], []], 'once');
  // ... and one that has never shown it says nothing
  const r = await open(`printer=localhost:${PORT}&control=1`); try { await r.see('Ready', 20000); await sleep(5000); eq(await goneAt(r), [], 'not at a screen that never showed it'); } finally { await r.close(); }
}));

// --- The connection, the clock, and what a command says of itself ---
// (connection)
// 353: the clock of the device is set back while the page is open.  No age and no order of answers may go by it
const setBack = (p, secs) => p.js(`(()=>{const n=Date.now.bind(Date);Date.now=()=>n()-(${secs * 1000})})();0`);
const setOn = (p, secs) => p.js(`(()=>{const n=Date.now.bind(Date);Date.now=()=>n()+${secs * 1000}})();0`);
for (const [when, secs] of [['before the silence', 5], ['before the silence', 60], ['while it is silent', 60]]) await test(`353: a hand at a dock is called back in time after the clock was set back by ${secs} s ${when}`, 'control=1', async (p, { s }) => {
  await hand280(p); const got = sentTo(s); if (when !== 'while it is silent') { await setBack(p, secs); for (let i = 0; i < 8; i++) { eq(await asks280(p), [true, true, true], 'the printer answers: asked for all the time'); await sleep(250); } }
  s.quiet(); const from = Date.now(); if (when === 'while it is silent') await setBack(p, secs); s.sim.o.stepper_enable.steppers = { ...s.sim.o.stepper_enable.steppers, stepper_x: true, stepper_y: true };
  while (JSON.stringify(await asks280(p)) !== '[false,false,false]') { if (Date.now() - from > 3000) throw new Error('still asked for after 3 s of silence'); await sleep(60); }
  await p.see('Waiting for the printer to say that it’s standing still', 1500);   // (by the age of its answer, and not only by that of the note whose hand it is: 355)
  await p.see(OUT280); await p.see('Printer connection lost', 19500 - (Date.now() - from)); eq(got(/DOCK_ACCEPT/), [], 'nothing was sent'); s.back(); await p.see('Don’t push the printhead', 20000);
});
await test('353: a nozzle that came off, after the clock was set back', 'control=1', async (p, { s }) => {
  const says = async () => (await p.text()).includes('Return it by hand');
  await p.see('Ready'); s.sim.o.extruder.target = 0; lost(s); await p.see('Return it by hand', 9000); await setBack(p, 60); await sleep(2200); eq(await says(), true, 'the printer answers: asked for, as before');
  s.quiet(); await sleep(2400); eq(await says(), false, 'silent'); await p.see(OUT280); s.back(); await p.see('Return it by hand', 9000);
  // ... and one that comes off after it: a second without a movement is enough
  await p.tap('Later'); s.sim.o.indx_toolchanger.notice = 'The head lost the nozzle of T2'; s.sim.publish(); await p.see('Return it by hand', 5000); s.quiet(); await setBack(p, 60); await sleep(2400); eq(await says(), false, 'set back while it is silent');
});
for (const when of ['before the silence', 'while it is silent']) await test(`353: Home does not go out late after the clock was set back ${when}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); const got = sentTo(s); if (when === 'before the silence') { await setBack(p, 60); await sleep(1500); } s.quiet(); const from = Date.now(); if (when !== 'before the silence') await setBack(p, 60);
  await sleep(4000); await p.js('dockside.acts.home();0'); await p.see('The printer isn’t answering. No command was sent.', 6000); await p.tap('OK'); await p.see('Printer connection lost', 19500 - (Date.now() - from));
  s.back(); await p.see('Ready', 20000); await sleep(1500); eq(got(/SCREEN_HOME/), [], 'a press of before'); await p.js('dockside.acts.home();0'); await sleep(1500); eq(got(/SCREEN_HOME/).length, 1, 'pressed now, it goes out');
});
await test('353: readings that have stopped coming are not called live after the clock was set back', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js('dockside.acts.readings();0'); await p.see('Live'); s.quiet(); await setBack(p, 60); await p.see(/Last reading \d+ s ago/, 6000);
});
// ... nor may the clock end a wait when it is set forward.  What has to last for a while before it counts has not lasted then
await test('353: the page asks for a nozzle that came off only after a second without a movement, also when the clock is set forward in that second', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`window.asked=0;new MutationObserver(()=>{if(document.querySelector('#screen').innerText.includes('Return it by hand'))asked++}).observe(document.querySelector('#screen'),{childList:true,subtree:true,characterData:true});0`);
  s.sim.o.extruder.target = 0; s.sim.creeps = 5; lost(s); s.sim.publish(); await p.see(OUT280); await sleep(1500); s.sim.creeps = 0; await sleep(450); await setOn(p, 3600); await sleep(350); s.sim.creeps = 5; await sleep(1500); eq(await p.js('asked'), 0, 'it has stood still for 0.8 s');
  s.sim.creeps = 0; await p.see('Return it by hand', 5000);
});
await test('353: a Klipper that is starting has its minute, also when the clock is set forward in it', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const info = s.sim.call; s.sim.call = async (m, a) => (m === 'server.info' ? { klippy_connected: false, klippy_state: 'disconnected' } : info(m, a)); s.sim.notify('notify_klippy_disconnected', []);
  await p.see('The printer is starting'); await sleep(500); await setOn(p, 3600); await p.js('dockside.set({})'); for (let i = 0; i < 10; i++) { await sleep(200); eq((await p.text()).includes('Klipper hasn’t started'), false, `after ${i * .2 + .7} s`); } await p.see('The printer is starting');
  await p.js(`(()=>{const n=performance.now.bind(performance);performance.now=()=>n()+61000;dockside.set({})})()`); await p.see('Klipper hasn’t started', 6000);
});
// 375: an attempt to connect that the network accepts and nobody answers
const comesBack = (p, on) => p.js(`(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>${!on}});document.dispatchEvent(new Event('visibilitychange'))})();0`), stopIs = (p) => p.js(`[...document.querySelectorAll('button')].find((b)=>b.innerText.startsWith('STOP')).disabled`);
await test('375: one attempt that is never answered doesn’t keep the page from the printer', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.hang(1); s.cut(); await p.see('Printer connection lost'); eq(await stopIs(p), true, 'no STOP without a connection');
  await p.gone('Printer connection lost', 16000); await p.see('Ready'); eq([s.tries(), s.open(), await stopIs(p)], [3, 1, false], 'the first one, the one that hung, and the next');
  // the answer of the one that was given up comes after all: the newer one stays as it is
  s.late(); await sleep(2500); eq([s.tries(), s.open(), await p.js('dockside.s.link')], [3, 1, 'up'], 'not disturbed'); s.quiet(); await p.see('Printer connection lost', 20000); s.back(); await p.see('Ready', 9000);
});
await test('375: an attempt that is only slow is waited for', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.hang(1); s.cut(); await p.see('Printer connection lost'); await sleep(6000); eq(s.tries(), 2, 'it waits'); s.late(); await p.gone('Printer connection lost', 1500); await p.see('Ready'); await sleep(3000); eq([s.tries(), s.open()], [2, 1], 'this one was taken');
});
await test('375: back at the page, an attempt that hangs is given up at once', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await comesBack(p, false); await comesBack(p, true); await sleep(1500); eq(s.tries(), 1, 'a connection that answers is kept');
  s.hang(1); s.cut(); await p.see('Printer connection lost'); await comesBack(p, false); await sleep(1800); eq(s.tries(), 2, 'it hangs'); await comesBack(p, true); await sleep(1500); eq(s.tries(), 2, 'it has only begun');
  await comesBack(p, false); await sleep(1500); await comesBack(p, true); await p.gone('Printer connection lost', 2500); await p.see('Ready'); await sleep(2500); eq([s.tries(), s.open()], [3, 1], 'one new one, and no more');
});
// 374: what moves or heats was sent just before the connection was lost, and the printer has not confirmed it
const HANDS = 'Keep your hands out of the printer', swallows = (s, is) => { const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (is.test(a?.script || m)) { s.cut(); return new Promise(() => {}); } return call(m, a); }; return () => { s.sim.call = call; }; };
const DOES374 = [['Home', 'dockside.acts.home()', 'Home', /SCREEN_HOME/, (s) => s.sim.o.toolhead.homed_axes], ['Pick up tool 2', 'dockside.acts.pickup(2)', 'Pick up T2', /SCREEN_PICK TOOL=2/, (s) => s.sim.o.indx_toolchanger.tool === 2]];
for (const [what, press, name, is, did] of DOES374) {
  await test(`374: ${what} that went out with the connection is said, on the page and until somebody has read it`, 'control=1', async (p, { s }) => {
    await p.see('Ready'); const as = swallows(s, is); await p.js(`${press};0`); await p.see('Printer connection lost'); await p.see(HANDS); await p.see(`before the printer confirmed this: ${name}.`); await p.see('may still do it'); await p.shot(`unconfirmed-${name.replace(/\W/g, '')}`); eq(await p.audit(), [], 'too small or cut'); as();
    await p.gone('Printer connection lost', 9000); await p.see(`confirmed this: ${name}.`); await sleep(6000); await p.see(HANDS); eq((await p.text()).includes('rejected'), false, 'the printer has refused nothing'); await p.tap('OK'); await p.gone(HANDS); eq(await p.js('dockside.s.errors.length'), 0, 'read');
    // the control: confirmed, and then the connection goes
    await p.js(`${press};0`); for (let i = 0; i < 100 && !(did(s) && await p.js('dockside.s.running===0')); i++) await sleep(150); eq([!!did(s), await p.js('dockside.s.running')], [true, 0], 'done, and confirmed'); s.cut(); await p.see('Printer connection lost'); await sleep(300); eq((await p.text()).includes(HANDS), false, 'nothing is open'); await p.see('Ready', 9000); eq(await errs(p), [], 'nor after it');
  });
  await test(`374: ${what} that arrives when the lost connection comes back was announced`, 'control=1', async (p, { s }) => {
    await p.see('Ready'); const got = sentTo(s); s.quiet(); await sleep(1000); await p.js(`${press};0`); await p.see('Printer connection lost', 20000); await p.see(`confirmed this: ${name}.`); eq(got(is), [], 'not there yet');
    s.back(); await p.see('Ready', 20000); await p.see(HANDS); await sleep(1500); eq(got(is).length, 1, 'it was carried out late');
  });
}
await test('374: a load that has arrived after all is in doubt no more, and one that has not still is', 'control=1', async (p, { s }) => {
  const LOAD = 'confirmed this: Load.', load = async () => { await p.see('Ready', 9000); await p.js(`dockside.ui.sel=new Set([6]);dockside.acts.pick('load');0`); await p.see('Which filament'); await p.tap('PLA'); await p.tap('Teal'); await p.tap('Load tool 6'); };
  const as = swallows(s, /^LOAD_/); await load(); await p.see('Printer connection lost'); await p.see(LOAD); as(); await p.gone('Printer connection lost', 9000); await sleep(4000); await p.see(LOAD); await p.tap('OK'); await p.gone(LOAD);
  await load(); await sleep(300); s.cut(); await p.see('Printer connection lost'); await p.see(LOAD); await p.see('Filament detected', 20000); await p.gone(LOAD); await p.ready('Continue', 9000); eq(await errs(p), [], 'the printer asks its next question');
});
// (what the printer says in the moment after it is no word of that command: only what it has said for some time since.  And the clock can't make that time)
for (const secs of [3600, 0]) await test(`374: a load that went out just before the connection was lost is said${secs ? ', also when the clock was set forward in that moment' : ' as ever, the control'}`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`dockside.ui.sel=new Set([6]);dockside.acts.pick('load');0`); await p.see('Which filament'); await p.tap('PLA'); await p.tap('Teal'); const call = s.sim.call.bind(s.sim); let out = false; s.sim.call = (m, a) => (/^LOAD_/.test(a?.script || '') ? (out = true, new Promise(() => {})) : call(m, a));
  await p.tap('Load tool 6'); for (let i = 0; i < 40 && !out; i++) await sleep(20); eq(out, true, 'it is on its way'); if (secs) await setOn(p, secs); s.sim.o.heater_bed.temperature += 1; s.sim.publish(); await sleep(400); s.cut(); await p.see('Printer connection lost'); await p.see('confirmed this: Load.');
});
await test('374: what goes with one connection is one message, and what has words of its own keeps them', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.quiet(); await p.js(`dockside.acts.home();dockside.acts.jog('X1');dockside.acts.jog('X1');dockside.acts.sheet('heat');dockside.set({sheet:{k:'heat',what:'bed',value:60}});dockside.acts.hgo();dockside.acts.light('1');0`); await sleep(300);
  s.cut(); await p.see('Printer connection lost'); await p.see('confirmed this: '); const said = /confirmed this: ([^.]*)\./.exec(await p.text())[1]; eq([said.includes('Home'), said.includes('Heat bed to 60 °C'), said.split('Move').length <= 2, /light|LED/.test(said)], [true, true, true, false], said); eq((await errs(p)).length, 1, 'one'); s.back(); await p.see('Ready', 9000); await p.tap('OK'); await p.gone(HANDS);
  // STOP and Pause: as they were
  await p.js('dockside.s.errors=[];0'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"'); await p.see('Cancel print'); const as = swallows(s, /print\.pause/); await p.js('dockside.acts.pause();0'); await p.see('Printer connection lost'); eq((await p.text()).includes(HANDS), false, 'a pause moves nothing'); as(); await p.see('Print not paused', 20000);
});
await test('374: on the page of the readings, too', 'control=1', async (p, { s }) => {
  await p.see('Ready'); const as = swallows(s, /SCREEN_HOME/); await p.js('dockside.acts.readings();0'); await p.see('Live'); await p.js('dockside.acts.home();0'); await p.see('No connection'); await p.see(`${HANDS}. It may still do this: Home.`); eq(await p.audit(), [], 'too small or cut'); await p.shot('unconfirmed-readings'); as();
  await p.see('confirmed this: Home.', 9000); await p.tap('OK'); await p.gone(HANDS);
});
// ... and what was lost at a dock, where a hand has just been, is said before anything asks for that hand again
await test('374: Measure dock that went out with the connection is said, and read before the page asks for a hand again', 'control=1', async (p, { s }) => {
  await hand280(p); await sleep(700); eq(await asks280(p), [true, true, true], 'asked for'); const as = swallows(s, /INDX_DOCK_ACCEPT/); await p.tap('Measure dock'); await p.see('Printer connection lost'); await p.see('confirmed this: Measure dock 2.'); await p.see(HANDS); eq(await p.audit(), [], 'too small or cut'); as();
  await p.gone('Printer connection lost', 9000); await p.see('confirmed this: Measure dock 2.'); await sleep(2500); eq(await asks280(p), [false, false, false], 'no hand is asked for, also behind it'); await p.shot('unconfirmed-dock'); await p.tap('OK'); await p.see(PUSH280, 3000); eq([await asks280(p), await errs(p)], [[true, true, true], []], 'read: asked for again');
  // the control: measured, and then the connection goes
  await p.tap('Measure dock'); await p.see('1 dock measured', 20000); await sleep(400); s.cut(); await p.see('Printer connection lost'); await sleep(300); eq((await p.text()).includes(HANDS), false, 'nothing is open'); await p.gone('Printer connection lost', 9000); await p.see('Calibration', 9000); await sleep(400); eq([await errs(p), (await p.text()).includes(HANDS)], [[], false], 'nor after it');
});
await test('374: ... and so with a dock of the printer’s own setup', 'control=1', async (p, { s }) => {
  const push = 'Push the head straight into dock 0', says = async () => (await p.text()).includes(push); await p.see('Ready'); s.sim.hold(-1); s.sim.publish(); void s.sim.script('CALIBRATE_PRINTER STEP=docks').catch(() => {}); await p.see('2 of 9: Docks'); await sleep(700); await p.tap('Start'); await p.see(push, 30000); await sleep(700);   // (with an empty head: 354)
  const as = swallows(s, /_CAL_DOCK_MEASURE/); await p.tap('Measure'); await p.see('Printer connection lost'); await p.see('confirmed this: Answer to a question.'); as(); await p.gone('Printer connection lost', 9000); await p.see(HANDS); await sleep(1500); eq(await says(), false, 'not asked for yet'); await p.tap('OK'); await p.see(push, 3000);
  // the control: a connection that goes with nothing on its way
  s.cut(); await p.see('Printer connection lost'); await p.see(push, 9000); eq(await errs(p), [], 'nothing to say');
});
// 404: "Pause sent" is only said of a pause that has gone out
const HELD404 = 'not sent yet. Checking the connection.', shows404 = async (p, s, ms, got) => { const seen = []; for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) { const t = await p.text(), said = /[^\n]*(?:finishes the current step|not sent yet)[^\n]*/i.exec(t)?.[0] || ''; if (seen.at(-1)?.[0] !== said) seen.push([said, got().length]); } return seen; };
const prints404 = async (p, s) => { await p.see('Ready'); void s.sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"').catch(() => {}); await p.see('Cancel print'); await p.see('Printing'); s.sim.job.next = 1e6; await sleep(500); };   // (next: no tool change meanwhile.  A command that waited for one of those is not sent, and rightly so)
for (const [what, tap, is, sent] of [['Pause', 'Pause', /print\.pause|^PAUSE/, 'Pause sent.'], ['the light', 'light', /SET_LED/, 'Sent.']]) await test(`404: on a silent connection ${what} is said to be sent only when it has gone out`, 'control=1', async (p, { s }) => {
  await prints404(p, s); const got = sentTo(s), press = () => (tap === 'light' ? p.js(`dockside.acts.light('1');0`) : p.tap(tap)); s.quiet(); await sleep(4000); await press();
  let seen = await shows404(p, s, 2600, () => got(is)); eq(seen.map(([x]) => x).filter((x) => /finishes the current step/.test(x)), [], 'nothing has gone out'); eq(seen.some(([x]) => x === (tap === 'light' ? HELD404.replace('not', 'Not') : `Pause ${HELD404}`)), true, `what it does is said: ${JSON.stringify(seen)}`);
  await p.see('The printer isn’t answering. No command was sent.', 4000); eq((await p.text()).includes(HELD404), false, 'over'); await p.tap('OK'); s.back(); await sleep(1500); eq([got(is), s.sim.o.print_stats.state], [[], 'printing'], 'it was never sent');
  // it answers again, and what it is asked before the command takes longer
  const call = s.sim.call, slow = async (m, a) => { const r = await call(m, a); if (m === 'printer.objects.query') await sleep(3000); return r; }, holds = (m, a) => (is.test(a?.script || m) ? new Promise((r) => { s.go = () => r(call(m, a)); }) : slow(m, a));
  const went = []; s.sim.call = (m, a) => { if (is.test(a?.script || m)) went.push(m); return holds(m, a); }; s.quiet(); await sleep(3600); await press(); await sleep(300); s.back(); seen = await shows404(p, s, 5500, () => went);
  eq(seen.filter(([x, n]) => /finishes the current step/.test(x) && !n), [], 'not before it has gone out'); eq(seen.at(-1), [`${sent} The printer finishes the current step first.`, 1], 'the printer has it, and it waits for its turn'); s.sim.call = call; s.go(); if (tap === 'Pause') await p.see('Paused');
});
await test('404: on a connection that answers Pause goes out at once, and one that waits is said beside a command that is held back', 'control=1', async (p, { s }) => {
  await prints404(p, s); const call = s.sim.call.bind(s.sim), went = []; s.sim.call = (m, a) => (/print\.pause|^PAUSE/.test(a?.script || m) ? (went.push(Date.now()), new Promise((r) => { s.go = () => r(call(m, a)); })) : call(m, a));
  const from = Date.now(); await p.tap('Pause'); for (let i = 0; i < 40 && !went.length; i++) await sleep(20); eq(went.length === 1 && went[0] - from < 900, true, `at once: ${went[0] - from} ms with the tap`); await p.see('Pause sent. The printer finishes the current step first.', 4000);
  s.quiet(); await sleep(3500); await p.js(`dockside.acts.light('1');0`); await sleep(1700); await p.see('Pause sent. The printer finishes the current step first.'); s.back(); await sleep(600); s.sim.call = call; s.go(); await p.see('Paused');
});
await test('404: a pause that is held back is not said to be sent because another command waits at the printer', 'control=1', async (p, { s }) => {
  await prints404(p, s); const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => (/SET_LED/.test(a?.script) ? new Promise(() => {}) : call(m, a)); await p.js(`dockside.acts.light('1');0`); await p.see('Sent. The printer finishes the current step first.', 4000);
  s.quiet(); await sleep(3600); await p.tap('Pause'); const seen = await shows404(p, s, 2500, () => []); eq(seen.some(([x]) => x.startsWith('Pause sent')), false, JSON.stringify(seen)); eq(seen.some(([x]) => x === `Pause ${HELD404}`), true, JSON.stringify(seen));
});
await test('404: the answer to a question of the printer, too, is said to be sent only when it has gone out', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(700); const got = sentTo(s), is = /_LOAD_FILAMENT_ABORT/;
  // it answers again, and what it is asked before the command takes longer
  const call = s.sim.call; s.sim.call = async (m, a) => { if (is.test(a?.script)) await new Promise((r) => { s.go = r; }); const r = await call(m, a); if (m === 'printer.objects.query') await sleep(3000); return r; };
  s.quiet(); await sleep(3600); await p.tap('Abort'); await sleep(300); s.back(); let early = ''; for (const end = Date.now() + 6000; !s.go && Date.now() < end; await sleep(60)) early += await p.text();
  eq([early.includes('Response sent'), early.includes(`Response ${HELD404}`)], [false, true], 'held back'); await p.see('Response sent. The printer will process it', 3000); s.go(); s.sim.call = call; await p.gone('Push the filament', 8000); eq(got(is).length, 1, 'once');
});
// 429: what was pressed is off while the printer is asked how things stand, and a second press sends nothing
const off429 = (p, label) => p.js(`[...document.querySelectorAll('#screen button')].find((b)=>b.innerText.startsWith(${JSON.stringify(label)}))?.disabled??null`);
for (const how of ['PAUSE', 'M25']) await test(`429: Resume after ${how} is off while the printer is asked, and a second hold sends nothing`, 'control=1', async (p, { s }) => {
  await paused333(p, s, how); const got = sentTo(s), RE = /RESUME|M24/, b = await p.find('Resume'); s.lag(1500);
  await p.touch(b.x, b.y, 650); await sleep(120); eq([await off429(p, 'Resume'), got(RE)], [true, []], 'off, and nothing is sent yet'); await p.touch(b.x, b.y, 650); eq((await p.text()).includes('finishes the current step'), false, 'nothing is said to be sent');
  await p.see('Printing', 15000); await sleep(3500); eq([got(RE).length, await errs(p), s.sim.o.print_stats.state], [1, [], 'printing'], 'one command');
}, ASKS333);
await test('429: Resume can be held again when the answer doesn’t come, or it is another pause by then, with the reason', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'PAUSE'); const got = sentTo(s), call = s.sim.call, RE = /RESUME|M24/; s.sim.call = async (m, a) => { const r = await call(m, a); if (m === 'printer.objects.query' && a.objects.pause_resume) await sleep(6000); return r; };
  await p.tap('Resume'); await sleep(1500); eq(await off429(p, 'Resume'), true, 'it waits'); await sleep(2000); eq(await off429(p, 'Resume'), true, 'and still'); await p.see('Couldn’t check how the print was paused. Try again.', 4000); await p.tap('OK'); await p.ready('Resume'); eq(got(RE), [], 'nothing was sent');
  s.sim.call = async (m, a) => { const r = await call(m, a); if (m === 'printer.objects.query' && a.objects.pause_resume) await sleep(2500); return r; }; await p.tap('Resume'); await sleep(300); eq(await off429(p, 'Resume'), true, 'asked again'); await twice333(s, 'PAUSE'); await p.see('The print status changed. Nothing was sent.', 6000); await p.ready('Resume'); eq(got(RE), [], 'another pause');
  s.sim.call = call; await p.tap('Resume'); await p.see('Printing'); eq(got(RE).length, 1, 'and then it goes on');
}, ASKS333);
await test('429: Pause fully, too, is off while the printer is asked', 'control=1', async (p, { s }) => {
  await paused333(p, s, 'M25'); s.sim.o.extruder.target = 0; lost(s); await p.ready('Pause fully', 9000); await sleep(600); const got = sentTo(s), call = s.sim.call; s.sim.call = async (m, a) => { const r = await call(m, a); if (m === 'printer.objects.query' && a.objects.pause_resume && !a.objects.virtual_sdcard) await sleep(2500); return r; };
  const b = await p.find('Pause fully'); await p.touch(b.x, b.y, 650); await sleep(120); eq(await off429(p, 'Pause fully'), true, 'off'); await p.touch(b.x, b.y, 650); await sleep(4500); eq([got(/PAUSE|pause$/).length, await errs(p)], [1, []], 'one pause');
}, ASKS333);
// 405: what was waiting for an answer has ended, and the reason is the right one: a lost connection, STOP, or a Klipper that stopped
const asks405 = (s) => { const call = s.sim.call.bind(s.sim), held = []; let on = true; s.sim.call = (m, a) => (on && m === 'printer.objects.query' ? new Promise((r) => { held.push(() => r(call(m, a))); }) : call(m, a)); return { n: () => held.length, go: () => { on = false; for (const f of held.splice(0)) f(); } }; };
const STOPPED405 = 'STOP was pressed or the printer stopped', CUT405 = 'The connection was lost', ENDS405 = {
  'the connection is lost': [CUT405, async (p, s, x) => { s.cut(); await p.see('Printer connection lost'); x.go(); await p.gone('Printer connection lost', 9000); }],
  'STOP is pressed': [STOPPED405, async (p, s, x) => { await p.js(`dockside.acts.estop();new Promise((r)=>setTimeout(()=>{dockside.acts.estop();r(0)},200))`); await p.see('Emergency stop activated'); x.go(); await sleep(400); await p.js('dockside.acts.restart();0'); await p.gone('Emergency stop', 9000); }],
  'Klipper stops by itself': [STOPPED405, async (p, s, x) => { s.sim.shutdown('MCU error'); await p.see('Printer shut down'); x.go(); await sleep(400); await p.js('dockside.acts.restart();0'); await p.gone('Printer shut down', 9000); }] };
// press, what must not go out, heading, and what is said after the reason: after a lost connection, and else
const DOES405 = [['Cool down', (p) => p.tap('Cool down'), /TURN_OFF_HEATERS/, 'Heaters weren’t turned off', ' meanwhile. Check the heaters, then try again.', ' meanwhile. Check the heaters.'],
  ['turning the motors off', (p) => p.js('dockside.acts.dockfree();0'), /SET_STEPPER_ENABLE|M84/, 'Motors weren’t turned off', ' meanwhile. Try again. Check the motors before you touch the printhead.', ' meanwhile. Check the motors before you touch the printhead.'],
  ['the settings of a nozzle', (p) => p.js(`dockside.set({sheet:{k:'nzone',n:2,d:.6}});dockside.acts.nzset();0`), /SET_NOZZLE/, 'Nozzle settings weren’t updated', ' meanwhile. Set the nozzle again if you still want to.', ''],   // (after STOP its page is gone, and nothing is said)
  ['Restart Klipper', (p) => p.js(`dockside.acts.power('klipper');dockside.acts.yes();0`), /RESTART|restart/, 'Restart or shutdown canceled', ' meanwhile. Nothing was restarted or shut down. Try again.', ' meanwhile. Nothing was restarted or shut down.'],
  ['saving the results of a calibration', (p) => p.js(`dockside.acts.calsave();dockside.acts.yes();0`), /SAVE_CONFIG/, 'Changes weren’t saved', ' meanwhile. Save the results again if you still want to.'],
  ['Start print', (p) => p.js(`dockside.acts.start('cable_clip_4x.gcode');0`), /SDCARD_PRINT/, 'Print didn’t start', ' before the print started. Start it again if you still want it.'],
  ['Resume', (p) => p.js(`dockside.acts.resume();0`), /RESUME|M24/, 'Print didn’t resume', ' before the print resumed. Resume it again if you still want it.']];
for (const [what, press, is, title, cut, stop = cut] of DOES405) for (const [when, [who, end]] of Object.entries(ENDS405)) if (stop && (['Cool down', 'Resume'].includes(what) || when === 'STOP is pressed') || when === 'the connection is lost') await test(`405: ${what} that waits when ${when} says so, and sends nothing`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); if (what === 'Resume') await paused333(p, s, 'PAUSE'); s.sim.o.heater_bed.target = 80; s.sim.publish(); await sleep(700);
  const got = sentTo(s), x = asks405(s); await press(p); for (let i = 0; i < 40 && !x.n(); i++) await sleep(50); eq([x.n() > 0, await errs(p)], [true, []], 'it asks first'); const sent = got(is);
  const said = `${who}${when === 'the connection is lost' ? cut : stop}`; await end(p, s, x); if (when === 'the connection is lost') await p.see(said); await sleep(700); eq([(await errs(p)).filter(([t]) => t === title), got(is).filter((l) => !/firmware_restart/.test(l) || what !== 'Restart Klipper' || when === 'the connection is lost')], [[[title, said]], sent], 'the reason, and nothing went out'); eq(sent, [], 'nor before');
  if (when === 'the connection is lost') eq(s.sim.o.heater_bed.target, 80, 'as it was');
}, what === 'Resume' ? ASKS333 : {});
await test('405: Cool down in a long silence says that the connection was lost. If the printer answers in time, it is done', 'control=1', async (p, { s }) => {
  await p.see('Ready'); s.sim.o.heater_bed.target = 80; s.sim.publish(); await p.ready('Cool down'); await sleep(500); s.quiet(); await sleep(11000); await p.tap('Cool down'); await p.see('Printer connection lost', 20000); s.back(); await p.see('Heaters weren’t turned off', 20000); eq(await errs(p), [['Heaters weren’t turned off', 'The connection was lost meanwhile. Check the heaters, then try again.']], 'why'); eq(s.sim.o.heater_bed.target, 80, 'still on'); await p.shot('cooldown-lost');
  await p.tap('OK'); await p.see('Ready'); await sleep(600); s.quiet(); await p.tap('Cool down'); await sleep(800); s.back(); for (let i = 0; i < 40 && s.sim.o.heater_bed.target; i++) await sleep(100); await sleep(500); eq([s.sim.o.heater_bed.target, await errs(p)], [0, []], 'the control');
});
await test('405: a STOP that the printer refuses while the start of a dock is being saved is named as what ended it', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js('dockside.acts.park();0'); for (let i = 0; i < 100 && s.sim.o.indx_toolchanger.tool !== -1; i++) await sleep(100); await sleep(1500); await p.js(`dockside.acts.go('care');dockside.acts.cal('docks');dockside.acts.calpick(2);0`); await p.ready('Measure dock 2', 15000);
  const got = sentTo(s), call = s.sim.call; let saves = 0; s.sim.call = async (m, a) => { if (/emergency_stop/.test(m)) throw new Error('Klippy Host not connected'); if (m === 'server.database.post_item' && a.key === 'hand' && !saves++) await sleep(3000); return call.call(s.sim, m, a); };
  await p.tap('Measure dock 2'); await sleep(500); await p.tap('STOP'); await sleep(200); await p.tap('AGAIN'); await p.see('Couldn’t send STOP'); await sleep(3500); eq(saves > 0, true, 'it was being saved'); await p.tap('Close');
  await p.see('STOP was pressed or the printer stopped meanwhile. No more commands were sent. Start the calibration again if you still want it.'); eq([(await p.text()).includes('undefined'), got(/SCREEN_HOME|INDX_DOCK/)], [false, []], 'and nothing was sent'); await p.shot('405-dock-stop-refused');
});
for (const on of [true, false]) await test(`399: another screen that is opened leaves autoload ${on ? 'off' : 'on'}, as it was said at the printer since`, 'control=1', async (p, { s }) => {
  const now = () => s.sim.o['gcode_macro AUTOLOAD'].enabled, sent = sentTo(s), told = () => sent(/AUTOLOAD/).slice(from), put = async (v) => { await p.js(`dockside.acts.pauto('${v ? 1 : 0}')`); for (let i = 0; i < 40 && (now() !== v || s.sim.db.prefs?.autoload !== v); i++) await sleep(100); };
  await p.see('Ready'); await put(!on); await put(on); await sleep(500); await s.sim.script(`AUTOLOAD ENABLE=${on ? 0 : 1}`); const from = sent(/AUTOLOAD/).length;
  await two(p, s, async (q) => { await q.tap('Settings'); await q.see('Offer to load new filament'); await sleep(1500); eq([told(), now(), await q.js('dockside.s.p["gcode_macro AUTOLOAD"].enabled')], [[], !on, !on], 'nothing sent'); });
  // the control: Klipper starts with nobody there to see it, and a screen that is opened later says it again
  Object.assign(s.sim.o.indx_toolchanger, { extruded_id: 'another1' }); s.sim.o['gcode_macro AUTOLOAD'].enabled = true; await two(p, s, async () => { for (let i = 0; i < 40 && now() !== on; i++) await sleep(100); await sleep(500); eq([now(), told()], [on, on ? [] : ['AUTOLOAD ENABLE=0']], 'said once'); });
});
// 427: a damaged record in the printer's database, which is there after a reload as well
for (const [what, spool, want] of [['no name', { vendor: 'Acme', type: 'PLA', color: '#112233' }, 'No color set'], ['a number as its color', { vendor: 'Acme', type: 'PLA', name: 'Coral', color: 112233 }, 'No color set'], ['all of it, the control', { vendor: 'Acme', type: 'PLA', name: 'Coral', color: '#112233' }, 'Coral']]) await test(`427: a spool record with ${what} at the printer: Home and Pause are there, also after a reload`, 'control=1&busy=1', async (p, { s: { sim } }) => {
  const kept = JSON.stringify(sim.db.tool_spools), home = async (when) => { await sleep(700); const t = await p.text(); eq([t.includes('couldn’t display this page'), await p.js(`document.querySelector('#screen [data-act="tool"][data-arg="1"] .b span')?.innerText`)], [false, want], when); };
  await p.see('Ready'); await home('at once'); await p.reload(); await p.see('Ready'); await home('after a reload'); await p.tap('Control'); await sleep(300); eq((await p.text()).includes('couldn’t display this page'), false, 'Control'); await p.js(`dockside.acts.go('home');0`);
  sim.scenarios.print.call(sim); await p.see('Printing'); await sleep(400); await p.tap('Pause'); await p.see('Paused'); eq(JSON.stringify(sim.db.tool_spools), kept, 'nothing was deleted or written over');
}, { before: (sim) => { sim.db.tool_spools = { '1_lx1': { at: Date.now(), spool } }; } });
// ... and of a print that waits for the plate: "Plate is clear" says why it isn't set again, and it waits no more
for (const [what, damage, want] of [['nothing for one of its tools', (w) => { w.has[1] = null; }, 'T1 may have different filament now'], ['a number as the name', (w) => { w.has[1].look = 5; }, 'T1 may have different filament now'], ['no tools in its plan', (w) => { w.plan = 5; }, 'Its tool assignments can’t be read'],
  ['a text as its time', (w) => { w.at = 'x'; }, 'Its start time isn’t known'], ['a time in some thousand years', (w) => { w.at = 1e15; }, 'Its start time isn’t known'], ['a number as the clock of its time', (w) => { w.by = 5; }, ''], ['a text in the clock of its time', (w) => { w.by.time = 'x'; }, ''], ['all of it, the control', () => {}, '']]) await test(`427: a print that waits for the plate with ${what} in its note: ${want ? 'it isn’t set again, and that is said' : 'it is set again'}`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await waits158(p, q, s); damage(s.sim.db.plate.wait); await p.reload(); await p.see('Ready', 20000).catch(() => {}); await p.see('needs a clear plate'); if (/plan/.test(what)) { await p.js(`dockside.acts.sheet('pending')`); await p.see('Its tool assignments can’t be read.'); eq(await p.js(`document.querySelectorAll('.plan').length`), 0, 'and no list of others'); await p.tap('Back'); }
  const sent = cmds(s); await p.ready('Plate is clear'); await p.tap('Plate is clear'); if (!want) { await p.see('is scheduled for'); return near350(sent350(sent), 60, 'set again, for its time'); }
  await p.see('won’t start automatically'); await p.see(`${want}.`); await p.tap('Close'); await sleep(900); eq([timer(s).file, sent.filter((x) => /FILE/.test(x)), s.sim.db.plate.wait], ['', [], null], 'nothing was set, and it waits no more');
}));
// ... and one of which the time can't be read: it is still looked at before its start (there: the page has seen how long the printer waits.  Else nobody
// knows how long that is, and it is looked at once), and a restart of Klipper doesn't take it away without a word
for (const [what, damage] of [['a number as the clock of its time', (d) => { d.by = 5; }], ['a number that can’t be in that clock', (d) => { d.by.up = 5; }], ['a time in some thousand years', (d) => { d.at = 1e15; }]]) for (const there of [true, false]) await test(`427: a scheduled print with ${what} in its note is looked at in time, on a page that ${there ? 'was there when it was set' : 'is opened later'}`, 'control=1', async (p, { s }) => {
  set350 = Date.now(); await inHour(p); await sleep(900); damage(s.sim.db.plate.due); if (there) await p.js(`dockside.acts.go('home');import('./store.js').then((x)=>x.syncPlate())`); else await p.reload(); await p.see('is scheduled', 20000); await sleep(1500);
  if (there) near350(await inMin350(p), 60, 'the start that it names'); await abs350(p, s); if (there) return soon350(p, s); await p.see('Scheduled print canceled', 15000); eq(timer(s).file, '', 'canceled');
});
// (q only looks: it hears what the other one has noted of it)
const NOTIME427 = 'cable_clip_4x was scheduled, but its start time can’t be read. The printer restarted, which cancels a scheduled print. If it hasn’t been printed yet, schedule it again.';
for (const [what, damage, want] of [['a number as the clock of its time', (d) => { d.by = 5; }], ['a text in that clock', (d) => { d.by.time = 'x'; }], ['a text as its number', (d) => { d.id = 'x'; }], ['a text as its time', (d) => { d.at = 'x'; }, NOTIME427], ['a number as its file', (d) => { d.file = 5; }, NOTIME427], ['all of it, the control', () => {}]]) await test(`427: a restart of Klipper is said to cancel a scheduled print with ${what} in its note`, 'control=1', async (p, { s }) => {
  const q = await open(`printer=localhost:${PORT}`); try {
    await inHour(p); await q.see(/is scheduled for \d+:\d\d/, 20000); await sleep(900); damage(s.sim.db.plate.due); await p.reload(); await p.see(/is scheduled|scheduled, but/, 20000); await sleep(1500); s.sim.restart();
    const said = await allSay([p, q], want, 25000); if (!want && !/^cable_clip_4x was scheduled for \d+:\d\d(?: tomorrow)? and won’t start\. The printer restarted/.test(said)) throw new Error(said); eq(s.sim.db.plate.due, null, 'and the note is gone'); if (q.problems.length) throw new Error(q.problems.join());
  } finally { await q.close(); }
});
await test('427: a note that can’t be read goes with its print, and a later one from the console is told as what it is', 'control=1', async (p, { s }) => {
  await inHour(p); await sleep(900); s.sim.db.plate.due.file = 5; await p.reload(); await p.see('what was noted about it can’t be read', 20000); await s.sim.script('PRINT_AFTER CANCEL=1'); await p.gone('what was noted about it'); await till370(() => s.sim.db.plate.due === null, 'the note is gone');
  await s.sim.script('PRINT_AFTER FILE="m600_test.gcode" MINUTES=60'); await p.see('is scheduled'); await sleep(1500); await p.gone('what was noted about it'); await p.tap('m600_test'); await p.see('Scheduled outside Dockside');
});
// 411: the same filament of your own, at two screens
const RED411 = { r1: { type: 'PLA', name: 'Red', vendor: 'Acme', color: '#ff0000', at: 5 } }, red411 = (s) => s.sim.db.filaments?.r1, is411 = (s, want, what) => eq(['type', 'name', 'vendor', 'color', 'at'].map((k) => red411(s)?.[k]), want, what);
const edit411 = async (p, o, name = 'Red') => { if (!await p.js('!!dockside.ui.fil')) await p.tap(`Custom ${name}`); await p.see('Edit filament'); await p.js(`Object.assign(dockside.ui.fil,${JSON.stringify(o)});dockside.set({})`); }, list411 = async (p) => { await p.see('Ready'); await p.tap('Settings'); await p.tap('Filaments'); await p.see('1 saved'); };
const both411 = (name, fn, more) => test(`411: ${name}`, 'control=1', async (p, { s }) => { await list411(p); await two(p, s, async (q) => { await list411(q); await fn(p, q, s); }); }, { before: (sim) => { sim.db.filaments = structuredClone(RED411); sim.db.tool_spools = { '1_lx1': { at: 5, spool: { id: 'r1', type: 'PLA', name: 'Red', vendor: 'Acme', color: '#ff0000' } } }; }, ...more });
for (const [how, first] of [['the editor is open', true], ['the list is open', false]]) await both411(`an edit keeps what another screen has changed since, when ${how}`, async (a, b, s) => {
  if (first) await edit411(b, {}); await edit411(a, { name: 'Crimson', vendor: 'Better' }); await a.tap('Save'); await a.see('Filament updated'); is411(s, ['PLA', 'Crimson', 'Better', '#ff0000', 5], 'the first');
  await edit411(b, { color: '#00ff00' }); await b.tap('Save'); await b.see('Filament updated'); await b.see('Crimson'); is411(s, ['PLA', 'Crimson', 'Better', '#00ff00', 5], 'and the second');
  for (let i = 0; i < 80 && s.sim.spoolsKept[1]?.color !== '#00ff00'; i++) await sleep(50); eq([s.sim.spoolsKept[1].name, s.sim.spoolsKept[1].vendor, s.sim.spoolsKept[1].color], ['Crimson', 'Better', '#00ff00'], 'the tool that has it');
  // the control: with nothing changed since, an edit is saved without a word
  await edit411(b, { vendor: '' }, 'Crimson'); await b.tap('Save'); await b.see('Filament updated'); await sleep(300); is411(s, ['PLA', 'Crimson', '', '#00ff00', 5], 'its own edit');
});
await both411('where both have changed the same it asks, and shows what is there', async (a, b, s) => {
  await edit411(b, {}); await edit411(a, { name: 'Crimson', vendor: 'Better' }); await a.tap('Save'); await a.see('Filament updated');
  await edit411(b, { name: 'Ruby', color: '#00ff00' }); await b.js(`dockside.acts.filsave();0`); await b.see('This filament was changed on another screen: name Crimson. Do you want to replace that with yours?'); await b.js(`dockside.acts.filsave();0`); await sleep(500); is411(s, ['PLA', 'Crimson', 'Better', '#ff0000', 5], 'nothing yet, and a second tap is no answer');
  eq(await b.js('[dockside.ui.fil.name,dockside.ui.fil.vendor,dockside.ui.fil.color]'), ['Ruby', 'Better', '#00ff00'], 'the editor has what was typed, and the rest as it is now');
  // ... changed once more meanwhile: asked again
  await edit411(a, { name: 'Wine' }, 'Crimson'); await a.tap('Save'); await sleep(400); await b.tap('Replace'); await b.see('name Wine'); is411(s, ['PLA', 'Wine', 'Better', '#ff0000', 5], 'not over that one'); await b.tap('Replace'); await b.see('Filament updated'); await sleep(300); is411(s, ['PLA', 'Ruby', 'Better', '#00ff00', 5], 'then it is saved');
  // who goes back instead leaves it as it is
  await edit411(b, { name: 'Rose' }, 'Ruby'); await edit411(a, { name: 'Brick' }, 'Wine'); await b.tap('Save'); await b.see('Filament updated'); await a.tap('Save'); await a.see('name Rose'); await a.tap('Back'); await a.see('Rose'); is411(s, ['PLA', 'Rose', 'Better', '#00ff00', 5], 'left alone');
});
await both411('one that was deleted at another screen does not come back unasked', async (a, b, s) => {
  await edit411(b, {}); await edit411(a, {}); await a.tap('Delete'); await a.see('Delete Red?'); await a.tap('Delete'); await a.see('Filament deleted'); eq(red411(s), undefined, 'gone');
  await edit411(b, { color: '#00ff00' }); await b.tap('Save'); await b.see('This filament was deleted on another screen. Do you want to put it back?'); await b.js(`dockside.acts.filsave();0`); await sleep(400); eq(red411(s), undefined, 'it stays gone'); eq(await b.js('dockside.ui.fil.color'), '#00ff00', 'and the editor has what was typed');
  await b.tap('Put it back'); await b.see('Filament added'); is411(s, ['PLA', 'Red', 'Acme', '#00ff00', 5], 'on purpose');
  // ... and who goes back finds the list without it
  await edit411(b, { color: '#0000ff' }); await a.tap('Settings'); await a.tap('Filaments').catch(() => {}); await a.see('1 saved'); await edit411(a, {}); await a.tap('Delete'); await a.see('Delete Red?'); await a.tap('Delete'); await a.see('Filament deleted'); await b.tap('Save'); await b.see('was deleted on another screen'); await b.tap('Back'); await b.see('0 saved'); eq(red411(s), undefined, 'gone');
});
await both411('a filament that the printer does not tell is not written over', async (a, b, s) => {
  await edit411(b, { color: '#00ff00' }); await edit411(a, { name: 'Crimson' }); await a.tap('Save'); await a.see('Filament updated'); const call = s.sim.call, posts = []; let no = true; s.sim.call = async (m, q) => { if (m === 'server.database.get_item' && q.key === 'filaments.r1' && no) throw new Error('Timeout'); if (/post_item|delete_item/.test(m)) posts.push(q.key); return call.call(s.sim, m, q); };
  await b.tap('Save'); await b.see('Changes not saved'); await b.tap('OK'); await b.see('This filament wasn’t saved. Your changes are still here.'); is411(s, ['PLA', 'Crimson', 'Acme', '#ff0000', 5], 'as it was'); eq([posts, await b.js('dockside.ui.fil.color')], [[], '#00ff00'], 'nothing written, nothing lost'); no = false; await b.tap('Save'); await b.see('Filament updated'); await sleep(300); is411(s, ['PLA', 'Crimson', 'Acme', '#00ff00', 5], 'at the second try'); s.sim.call = call;
});
await both411('the question fits on the display, also for a filament of the catalog with a material that the printer does not list', async (a, b, s) => {
  const NOTES = 'OpenPrintTag catalog, which lists nozzle 250–280°'; await edit411(b, {}); await b.see(NOTES); eq(await b.audit(), [], 'before'); await edit411(a, { name: 'Crimson with glitter, matte', vendor: 'Better Filaments Company', color: '#00ff00' }); await a.tap('Save'); await a.see('Filament updated');
  await edit411(b, { name: 'Ruby', vendor: 'Best', color: '#0000ff' }); await b.tap('Save'); await b.see('Do you want to replace that with yours?'); eq(await b.audit(), [], 'cut off'); await b.shot('edit-asks'); await b.tap('Replace'); await b.see('Filament updated'); is411(s, ['PETG-CF', 'Ruby', 'Best', '#0000ff', 5], 'saved');
  await edit411(b, {}, 'Ruby'); await b.see(NOTES);
}, { before: (sim) => { sim.db.filaments = { r1: { ...RED411.r1, type: 'PETG-CF', opt: { nozzle: [250, 280], bed: [80, 90] } } }; } });

// --- Docks, screws, and a head that moves for somebody else ---
// (docks)
// 355: two screens that may both write, and one hand in the printer
const THEIRS355 = 'Dock 2 is being calibrated at another screen', TAKEN355 = 'Another screen has taken over dock 2', accepts355 = (s) => { const got = sentTo(s); return () => got(/INDX_DOCK_ACCEPT/).length; };
await test('355: the second screen can’t measure a dock before it took over, and the first one learns of it before anything moves', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const sent = accepts355(s); await hand280(p); await p.ready('Measure dock'); await q.see(/Dock 2 is being|into dock 2/, 9000); await sleep(1500); await q.js(`dockside.acts.dockin('2');0`); await sleep(1500); eq([sent(), s.sim.o.indx_toolchanger.calibrating], [0, 2], 'nothing is measured'); await q.see(THEIRS355); eq(await asks280(q), [false, false, false], 'no push, no arrow, no button'); eq(await asks280(p), [true, true, true], 'the first one goes on'); await q.shot('two-hand-theirs');
  await q.ready('Take over'); await q.tap('Take over'); await p.see(TAKEN355, 3000); eq([await asks280(p), await asks280(q)], [[false, false, false], [false, false, false]], 'the first one has seen it, and the other one waits still'); await p.shot('two-hand-taken'); await p.js(`dockside.acts.dockin('2');0`); await q.js(`dockside.acts.dockin('2');0`); await sleep(800); eq(sent(), 0, 'nobody measures');
  await q.see(PUSH280, 12000); await q.ready('Measure dock'); eq(await asks280(p), [false, false, false]); await q.tap('Measure dock'); await q.see('1 dock measured', 20000); eq(sent(), 1, 'once'); await p.see('Dock 2 was measured at another screen', 9000); await p.shot('two-hand-measured');
}));
// (the wait is for the other screen, which has to see it: a clock that is set in that time makes it neither shorter nor longer)
for (const [how, secs] of [['forward', -3600], ['back', 3600]]) await test(`355: a take-over waits as long as ever when the clock is set ${how} by an hour in that time`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const sent = accepts355(s), NO = [false, false, false]; await hand280(p); await p.ready('Measure dock'); await q.see(THEIRS355, 9000); await q.ready('Take over'); await q.tap('Take over'); const from = Date.now(); await q.see('Taking over dock 2', 3000); await setBack(q, secs); await p.see(TAKEN355, 3000);
  while (Date.now() - from < 3500) { eq([await asks280(p), await asks280(q)], [NO, NO], 'nobody is asked for a hand'); await sleep(100); } await q.js(`dockside.acts.dockin('2');0`);
  await q.see(PUSH280, 5000); await q.ready('Measure dock'); await sleep(1000); eq([await asks280(p), await asks280(q), sent()], [NO, [true, true, true], 0], 'then it is, and nothing was sent before'); await q.tap('Measure dock'); await q.see('1 dock measured', 20000); eq(sent(), 1, 'measured');
}));
// (that a dock was measured is a line of the printer, and that it waits for it no more is in its status.  The printer says the line first, the
// simulated one the status, and the page can be drawn between the two: on a slow computer a screen that waited there then asked to tighten the
// screws, and never said that the dock was measured.  seen355: what such a page says from that status on, until it says that)
const LINE355 = / Dock 2: x=/, seen355 = (p) => p.js(`window.seen=[];setInterval(()=>{const t=document.querySelector('#screen').innerText;if(dockside.s.p.indx_toolchanger.calibrating===null&&!t.includes('measured at another screen'))seen.push(['Push the printhead','Tighten the silver screw','ended at another screen','Hold to start'].filter((x)=>t.includes(x)).join()||(t.includes('Keep your hands out of the printer')?'hands out':t))},20);0`);
// (each of them keeps back what comes second, and gives what lets it go.  After the line that is all that the printer tells, in the order in which it was said)
const late355 = (s) => { const tell = s.sim.notify, kept = []; s.sim.notify = (m, ...a) => { if (kept.length || (m === 'notify_gcode_response' && LINE355.test(a[0]))) kept.push([m, ...a]); else tell.call(s.sim, m, ...a); }; return () => { s.sim.notify = tell; for (const x of kept) tell.call(s.sim, ...x); }; };
const first355 = (s) => { const respond = s.sim.respond; s.sim.respond = function (t) { if (LINE355.test(t)) this.publish = () => {}; return respond.call(this, t); }; return () => { delete s.sim.publish; }; };
for (const [when, how, between] of [['after', late355, 'seen.length>5'], ['before', first355, `dockside.s.log.some((x)=>${LINE355}.test(x))`]]) await test(`355: a screen that waited at a dock says that it was measured elsewhere, also when that line comes ${when} the status`, 'control=1', async (p, { s }) => {
  await hand280(p); await p.ready('Measure dock'); const go = how(s); void s.sim.script('INDX_DOCK_ACCEPT DOCK=2'); await p.see('Keep your hands out of the printer', 9000); await seen355(p); await till370(() => p.js(between), 'the first of the two is there'); await sleep(300); go(); await p.see('Dock 2 was measured at another screen', 9000);
  eq([...new Set(await p.js('seen'))].filter((x) => x !== 'hands out'), [], 'until both are there it says to keep the hands out, and nothing else'); await p.see('leave the dock screws as they are'); eq(await asks280(p), [false, false, false], 'no hand');
});
// (the page goes on to the next dock that the other screen has measured, and waits for that line as it did for the first one.  While it waits
// there is nothing to cancel any more, and no dock to take over: what it would send was meant for the one before)
await test('355: ... and so at the next dock, and while it waits nothing of the dock before can be canceled or taken over', 'control=1', async (p, { s }) => {
  const foot = (p) => p.js(`[...document.querySelectorAll('#screen button')].filter((b)=>/^(Cancel calibration|Take over|Measure dock)/.test(b.innerText.trim())&&!b.disabled).map((b)=>b.innerText.trim().split('\\n')[0])`), line = (n) => new RegExp(` Dock ${n}: x=`);
  const late = (n) => { const tell = s.sim.notify, kept = []; s.sim.notify = (m, ...a) => { if (kept.length || (m === 'notify_gcode_response' && line(n).test(a[0]))) kept.push([m, ...a]); else tell.call(s.sim, m, ...a); }; return () => { s.sim.notify = tell; for (const x of kept) tell.call(s.sim, ...x); }; };
  await hand280(p); await p.ready('Measure dock');
  for (const n of [2, 3]) {
    if (n === 3) { await sleep(5500); void s.sim.script('INDX_DOCK_CALIBRATE DOCK=3'); await p.see(/Dock 3 is being|into dock 3/, 20000); await sleep(900); }
    const go = late(n); void s.sim.script(`INDX_DOCK_ACCEPT DOCK=${n}`); await till370(() => p.js('dockside.s.p.indx_toolchanger.calibrating===null'), 'the status is there'); await p.see(`Checking dock ${n}`, 3000);
    for (let i = 0; i < 15; i++) { eq([await foot(p), (await p.text()).includes(`Checking dock ${n}`)], [[], true], `dock ${n}: nothing can be pressed for it`); await sleep(100); }
    go(); await p.see(`Dock ${n} was measured at another screen`, 9000);
  }
});
// (and one that was given up has no such line.  Its page is there as soon as the printer is at rest, and soon if it goes on with something else)
await test('355: a dock that is given up elsewhere is said to be that, also when the printer goes right on with something else', 'control=1', async (p, { s }) => {
  const AWAY = /Move the printhead away from dock\s2/; await hand280(p); await p.ready('Measure dock'); void s.sim.script('INDX_DOCK_ABORT'); await p.see(AWAY, 4000); await p.ready('It’s in the middle'); await p.tap('It’s in the middle'); await p.gone('Move the printhead away'); await looked378(p); await p.js(`dockside.acts.go('home');0`);
  await hand280(p); await p.ready('Measure dock'); await seen355(p); let over; s.sim.OTHER_WORK = () => new Promise((r) => { over = r; }); void s.sim.script('INDX_DOCK_ABORT\nOTHER_WORK'); await p.see(AWAY, 9000); eq([s.sim.o.idle_timeout.state, (await asks280(p))[0]], ['Printing', false], 'it works still'); await p.see('The printer is still working. Keep your hands out of it.');
  eq((await p.js('seen')).filter((x) => /Push|Tighten|Hold to start/.test(x)), [], 'no hand was asked for meanwhile'); over(); await p.see('The X and Y motors are off', 9000);
});
await test('355: a page that is loaded anew takes its dock over again, and one that lost the printer goes on', 'control=1', async (p, { s }) => {
  const sent = accepts355(s); await hand280(p); await p.ready('Measure dock'); s.cut(); await p.see(PUSH280, 20000); await p.ready('Measure dock'); eq(await asks280(p), [true, true, true], 'after a lost connection');
  await p.reload(); await p.see(THEIRS355, 20000); await p.see('after this page was loaded again'); await p.ready('Cancel calibration'); await p.ready('Take over'); await p.tap('Take over'); await p.see(PUSH280, 12000); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); eq(sent(), 1, 'measured');
  await p.ready('All loosened'); await p.tap('All loosened'); await p.js(`dockside.acts.go('home');0`); await hand280(p); await p.reload(); await p.see(THEIRS355, 20000); await p.ready('Cancel calibration'); await p.tap('Cancel calibration'); await p.see('Move the printhead away', 9000); eq([sent(), s.sim.o.indx_toolchanger.calibrating], [1, null], 'canceled');
});
// 368: what is pressed while the connection is silent is looked at once more when the printer answers, and by then another screen can have begun
// something.  It would wait behind that, and move just as that has ended.  Then the same with nobody else: it goes out
const LATE368 = [
  ['Home', /SCREEN_HOME/, `dockside.acts.home()`], ['an arrow', /SCREEN_MOVE/, `dockside.acts.jog('X-1')`], ['Motors off', /M84/, `dockside.acts.motors()`], ['Park', /SCREEN_PARK/, `dockside.acts.park()`], ['Pick up', /SCREEN_PICK/, `dockside.acts.pickup(1)`],
  ['Unload', /UNLOAD_FILAMENT/, `dockside.acts.run()`, `dockside.acts.tfil('unload,1')`], ['Clean', /CLEAN/, `dockside.acts.cleanrun()`, `dockside.acts.sheet('clean')`], ['a cold pull', /COLD_PULL/, `dockside.acts.coldrun(0)`],
  ['a stuck nozzle', /INDX_RELEASE_NOZZLE/, `dockside.acts.stuckgo()`], ['Nozzle offsets', /TOOL_OFFSET_CALIBRATE/, `dockside.acts.calrun()`, `dockside.acts.cal('offsets')`], ['Pressure advance', /SCREEN_PICK/, `dockside.acts.calrun()`, `dockside.acts.cal('pa');dockside.acts.calall()`],
  ['the answer that parks a stuck nozzle', /_RELEASE_NOZZLE_RUN/, `dockside.acts.prompt('_RELEASE_NOZZLE_RUN DOCK=3')`, `dockside.acts.stuckgo()`],
];
for (const [what, script, press, first] of LATE368) await test(`368: ${what}, held back by a silent connection, is not sent behind what another screen has begun meanwhile`, 'control=1', async (p, { s }) => {
  await p.see('Ready'); await p.js(`dockside.acts.go('control');0`); if (first) await p.js(`${first};0`); await sleep(1200); const got = sentTo(s), late = async () => { s.quiet(); await sleep(3300); await p.js(`${press};0`); await sleep(300); };
  await late(); let over; s.sim.BED_MESH_CALIBRATE = () => new Promise((f) => { over = f; s.sim.o.extruder.target = 170; }); s.sim.script('BED_MESH_CALIBRATE').catch(() => {}); await sleep(500); s.back(); await p.see('The printer is still moving. Try again when it stops. No command was sent.', 4000); eq(got(script), [], 'while the other one is at work'); await p.shot(`368-late-${what.replace(/\W+/g, '-')}`);
  over(); await sleep(1500); eq([got(script), got(/TARGET=0/), s.sim.o.extruder.target, (await p.text()).includes('waste bin')], [[], [], 170, false], 'nor as it ends, and the heat of that one stays on: nothing of this one has begun'); s.sim.o.extruder.target = 0; s.sim.publish();
  await p.js(`dockside.s.errors=[];dockside.set({flow:null,cal:null,sheet:null});${first || ''};0`); await sleep(1200); await late(); s.back(); for (let i = 0; i < 30 && !got(script).length; i++) await sleep(100); eq(got(script).length > 0, true, 'with nobody else it goes out');
});
await test('378: tight dock screws hold back the tools at every screen, also after a reload, until one says that they are loose', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const LOOSE = 'Are the dock screws loosened?', got = sentTo(s), picks = () => got(/SCREEN_PICK/).length, TIGHT = 'The dock screws are still tight';
  await q.js(`dockside.acts.pickup(3);0`); await sleep(500); eq(picks(), 1, 'before it, a tool can be fetched'); await hand280(p); eq(s.sim.db.plate.screws, true, 'kept before a hand is asked for'); await p.ready('Measure dock'); await p.js(`dockside.acts.dockin('2');0`); await p.see('1 dock measured', 20000);
  await q.js(`dockside.acts.go('home');0`); await q.see(TIGHT); await sleep(2500); await q.js('dockside.acts.pickup(1);0'); await q.see(LOOSE);   // (it has to see first that the home lasts)
  await sleep(300); eq(picks(), 1, 'the other screen'); await q.tap('Back');
  await p.reload(); await p.see(TIGHT, 20000); await p.js('dockside.acts.pickup(1);0'); await p.see(LOOSE); await sleep(300); eq(picks(), 1, 'loaded anew'); await p.ready('All loosened'); await p.tap('All loosened'); await sleep(300); eq(s.sim.db.plate.screws, null, 'the word of one');
  await q.gone(TIGHT, 9000); await q.js('dockside.acts.pickup(1);0'); await sleep(500); eq(picks(), 2, 'goes for both');
}));

// (docks, one after the other, and a home before each that takes so many ms.  NEW355: a printer that says when the head is out of
// the dock, so whoever looks on doesn't have to guess how a dock has ended)
const NEW355 = { before: (sim) => next(sim, true, true) };
const slow355 = (s, ms) => { const home = s.sim.SCREEN_HOME; s.sim.SCREEN_HOME = async function (a) { await sleep(ms); return home.call(this, a); }; }, docks355 = async (p, ns) => { await p.see('Ready'); await p.js(`dockside.acts.park();0`); await sleep(400); await rest355(p); await p.js(`dockside.acts.go('care');dockside.acts.cal('docks');${ns.map((n) => `dockside.acts.calpick(${n});`).join('')}dockside.acts.calrun();0`); await p.see(`Push the printhead into dock ${ns[0]}`, 20000); };
const rest355 = async (p) => { for (let i = 0; i < 200 && await p.js(`dockside.s.p.indx_toolchanger.tool>=0||dockside.s.running>0||dockside.s.p.idle_timeout.state==='Printing'`); i++) await sleep(100); }, says355 = (p) => p.js(`(()=>{const t=document.querySelector('#screen').innerText;return [/[Ll]oosen each silver/.test(t),/Keep your hands out/.test(t),[...document.querySelectorAll('#screen button')].some((b)=>/^All loosened/.test(b.innerText.trim()))]})()`);
await test('355: between two docks the second screen asks for no hand at them, and none while the head goes to the next one', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await docks355(p, [1, 2]); await q.see('Dock 1 is being calibrated at another screen', 9000); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('Continue to dock 2', 20000); await q.see('Dock 1 was measured at another screen', 9000); await rest355(q); await sleep(1200); eq(await says355(q), [false, false, false], 'between them: the screws stay as they are'); await q.see('leave the dock screws as they are'); await q.shot('two-between');
  slow355(s, 3000); await p.ready('Continue to dock 2'); await p.tap('Continue to dock 2'); const seen = []; for (const end = Date.now() + 2600; Date.now() < end; await sleep(120)) seen.push(await says355(q)); eq([seen.length > 8, seen.filter(([ask, , way]) => ask || way).length, seen.slice(5).filter(([, out]) => !out).length], [true, 0, 0], 'on the way: no hand is asked for, and hands stay out');
  await p.see('Push the printhead into dock 2', 20000); await q.see('Dock 2 is being calibrated at another screen', 9000); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('2 docks measured', 20000); await p.see('Loosen each silver dock screw', 9000); await p.ready('All loosened');
}), NEW355);
await test('355: a page that loses the printer while the head is on its way goes on with its dock', 'control=1', async (p, { s }) => {
  const sent = accepts355(s); slow355(s, 2500); await p.see('Ready'); await p.js(`dockside.acts.park();0`); await sleep(400); await rest355(p); await p.js(`dockside.acts.go('care');dockside.acts.cal('docks');dockside.acts.calpick(2);dockside.acts.calrun();0`); await p.see('Moving to dock 2', 9000); await sleep(500); eq(s.sim.o.indx_toolchanger.calibrating, null, 'not there yet'); s.cut();
  // (what was lost with the connection is said first, and until somebody has read it nobody is asked for a hand: 374)
  await p.see('confirmed this: Home, Calibration.', 9000); await p.gone('Printer connection lost', 9000); await till370(() => s.sim.o.indx_toolchanger.calibrating === 2 && s.sim.o.idle_timeout.state === 'Ready', 'the head is there', 25000); await sleep(1500); eq(await asks280(p), [false, false, false], 'not read yet'); await p.tap('OK');
  await p.see(PUSH280, 3000); await sleep(1500); eq([await asks280(p), (await p.text()).includes('at another screen')], [[true, true, true], false], 'its own dock'); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); eq(sent(), 1, 'measured');
});
await test('378: with docks left to measure the screws stay tight at every screen, and who loosens them all the same is asked about again', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const got = sentTo(s), picks = () => got(/SCREEN_PICK/).length, LOOSE = 'Are the dock screws loosened?', homes = () => got(/INDX_DOCK_CALIBRATE/).length;
  await docks355(p, [1, 2]); eq(s.sim.db.plate.screws, [2], 'the dock that is left goes with the note'); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('Continue to dock 2', 20000); await q.see('Dock 1 was measured at another screen', 9000); await rest355(q); await sleep(1200); eq((await says355(q))[2], false, 'no button for it on that page');
  const n = picks(); await q.js(`dockside.acts.go('home');0`); await sleep(2500); await q.js('dockside.acts.pickup(1);0'); await q.see(LOOSE); await q.see('Docks left to measure: 2'); await q.shot('two-docks-left'); await sleep(300); eq(picks(), n, 'no tool'); await q.ready('All loosened'); await q.tap('All loosened'); await sleep(400); eq(s.sim.db.plate.screws, null, 'somebody says so all the same');
  const m = homes(); await p.js(`dockside.ui.cal.state==='next'&&dockside.acts.docknext();0`);   // (or it has read that by itself)
  await p.see('Tighten them again before you measure.', 9000); await sleep(500); eq(homes(), m, 'the first screen measures no dock with loose screws'); await p.shot('two-tighten-again');
  await p.ready('Measure dock 2'); await p.tap('Measure dock 2'); await p.see(PUSH280, 20000); eq([homes(), s.sim.db.plate.screws], [m + 1, true], 'tight again, and none is left'); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); await p.ready('All loosened', 9000); await p.tap('All loosened'); await sleep(400); eq(s.sim.db.plate.screws, null, 'loose'); await sleep(2500); await q.js('dockside.acts.pickup(1);0'); await sleep(500); eq(picks(), n + 1, 'and tools are fetched again');
}), NEW355);
await test('378: a word that the screws are loose, kept back by a lost connection, takes no newer note away', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const got = sentTo(s), picks = () => got(/SCREEN_PICK/).length, LOOSE = 'Are the dock screws loosened?'; await p.js(`(()=>{const send=WebSocket.prototype.send;window.mute=false;WebSocket.prototype.send=function(d){window.sock=this;return mute?undefined:send.call(this,d)}})();0`);
  await docks355(p, [2]); await p.ready('Measure dock'); await p.tap('Measure dock'); await p.see('1 dock measured', 20000); await p.ready('All loosened'); await p.js('mute=true;sock.onmessage=null;0'); await p.tap('All loosened'); await sleep(300); eq([s.sim.db.plate.screws, await p.js('dockside.s.plate.screws')], [true, null], 'only that page has it');
  await q.js(`dockside.acts.go('home');0`); await s.sim.script('SCREEN_HOME AXES=XY'); await sleep(1200); await rest355(q); await q.js(`dockside.acts.cal('docks');dockside.acts.calpick(3);dockside.acts.calrun();0`); await q.see('Push the printhead into dock 3', 20000); await q.ready('Measure dock'); await q.tap('Measure dock'); await q.see('1 dock measured', 20000); eq(s.sim.db.plate.screws, true, 'another dock since');
  await p.see('Printer connection lost', 20000); await p.js('mute=false;sock.close();0'); await p.gone('Printer connection lost', 20000); await sleep(3000); eq([s.sim.db.plate.screws, await p.js('dockside.s.plate.screws')], [true, true], 'the newer note stays');
  await q.js(`dockside.acts.go('home');0`); await rest355(q); await sleep(2500); const n = picks(); await q.js('dockside.acts.pickup(1);0'); await q.see(LOOSE); await sleep(300); eq(picks(), n, 'no tool'); await q.ready('All loosened'); await q.tap('All loosened'); await sleep(400); eq(s.sim.db.plate.screws, null, 'somebody says it now'); await q.js('dockside.acts.pickup(1);0'); await sleep(500); eq(picks(), n + 1, 'and it is fetched');
}), NEW355);

// 352, 368: what one screen has begun, at another one, and at the same after it lost the printer or was loaded anew
const OUT352 = 'Keep your hands out of the printer', STILL368 = 'The printer is still moving. Try again when it stops.', h1of = (p) => p.js(`document.querySelector('main h1').textContent`), rest352 = async (s, p, ms = 60000) => { for (const end = Date.now() + ms; s.sim.o.idle_timeout.state === 'Printing'; await sleep(50)) if (Date.now() > end) throw new Error('It goes on'); await sleep(700); await p.js(`dockside.acts.go('home');0`); await p.see('Ready', 5000); await p.gone(OUT352); };
for (const [name, start] of [['Bed mesh', '7 Bed mesh'], ['Vibrations', '8 Vibrations']]) await test(`352: ${name}: a second screen, one that lost the printer and one that was loaded anew say that it works`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const got = sentTo(s), begin = async () => { await p.js(`dockside.acts.go('care');dockside.acts.caretab('cal');0`); await p.see('Pressure advance'); await p.tap(start); await p.ready('Start', 9000); await p.tap('Start'); await sleep(600); await q.see('Working', 9000); await q.see(OUT352, 5000); };
  await q.see('Ready'); await begin(); eq((await p.text()).includes('Keep your hands out of the printer.'), true, 'the first one, on its page'); await q.shot(`352-second-${name.slice(0, 3).toLowerCase()}`);
  // the second one: an arrow, a home and a tool are not sent behind it
  await q.js(`dockside.acts.go('control');0`); await q.see(STILL368); const n = got(/SCREEN_|UNLOAD/).length; for (const x of [`jog('X-1')`, 'home()', 'pickup(1)', 'park()', 'motors()']) await q.js(`dockside.acts.${x};0`); await q.js(`dockside.acts.go('home');0`);
  // the first one loses the printer, and is loaded anew
  s.cut(); await p.see('Pressure advance', 20000); await p.see(OUT352, 5000); await p.js(`dockside.acts.go('home');0`); await p.see(OUT352); eq(await h1of(p), 'Working', 'after a cut'); await p.reload(); await p.see('Working', 20000); await p.see(OUT352, 5000); await p.shot(`352-anew-${name.slice(0, 3).toLowerCase()}`);
  await rest352(s, p); await q.see('Ready', 5000); await q.gone(OUT352); await sleep(500); eq([got(/SCREEN_|UNLOAD/).length - n, got(/M84/).length], [0, 0], 'and nothing has waited');
  await q.js(`dockside.acts.go('control');0`); await q.see('Touch and hold'); await q.js(`dockside.acts.jog('X-1');0`); await sleep(400); eq(got(/SCREEN_MOVE/).length, 1, 'at rest it moves');
}));
await test('352: a screen that only looks says so, too', '', async (p, { s }) => {
  await p.see('Ready'); s.sim.script('SCREEN_HOME\nBED_MESH_CALIBRATE').catch(() => {}); await p.see('Working', 5000); await p.see(OUT352, 5000); await p.shot('352-look'); await p.reload(); await p.see('Working', 20000); await p.see(OUT352, 5000); await rest352(s, p); await p.see('T3 in printhead');
});

// 408: a row of tools, when the page that leads it loses the printer or is loaded anew.  (T1 is measured until go() is called)
const row408 = async (p, s) => {
  const got = sentTo(s), pa = s.sim.INDX_PA_CALIBRATE; let go; const wait = new Promise((r) => { go = r; }), sent = () => got(/SCREEN_|INDX_PA|TEMPERATURE|M10[49]|M84/); s.sim.INDX_PA_CALIBRATE = async function (a) { if (this.o.indx_toolchanger.tool === 1) { this.o.indx_pressure_advance.running = true; await wait; } return pa.call(this, a); };
  await p.see('Ready'); await p.js(`dockside.acts.cal('pa');dockside.set({cal:{...dockside.ui.cal,pick:[0,1,2,3]}});dockside.acts.calrun();0`); for (const end = Date.now() + 60000; !(s.sim.o.indx_toolchanger.tool === 1 && s.sim.o.indx_pressure_advance.running); await sleep(50)) if (Date.now() > end) throw new Error('T1 is not measured'); await sleep(300);
  eq([sent().filter((x) => /INDX_PA/.test(x)).length, (await p.text()).includes('Stop after this tool')], [2, true], 'the second one of four'); return { go, sent, n: sent().length };
};
const left408 = async (p, s, { go, sent, n }, why) => {
  await p.see('The calibration was interrupted', 20000); await p.see(why); await p.see('T1 is still being measured. Not measured: T2, T3.'); await p.see('Keep your hands out until it stops.'); eq(await p.js(`[...document.querySelectorAll('.acts button')].map((b)=>b.disabled)`), [false, true, true], 'while it is measured nothing is begun, and it can be left');
  go(); await p.see('Not measured: T2, T3. T1 is in the printhead.', 30000); await p.ready('Park T1', 9000); await p.ready('Measure 2 tools'); await sleep(1000); eq([sent().length - n, s.sim.o.extruder.target, s.sim.o.indx_toolchanger.tool], [0, 0, 1], 'nothing moves or heats by itself');
};
await test('408: pressure advance of several tools that loses the printer: what is left, and the tool in the head', 'control=1', async (p, { s }) => {
  const r = await row408(p, s); s.cut(); await p.see('Printer connection lost'); await p.gone('Printer connection lost', 9000); await p.see('confirmed this: Pick up T1, Calibration.'); await p.tap('OK');   // (what was lost with the connection is said first: 374)
  await left408(p, s, r, 'The connection to the printer was lost during the calibration. No more commands were sent.'); await p.shot('408-cut');
  // just those: with a hold, and the last one is parked
  await p.tap('Measure 2 tools'); await p.see('Hold to start'); eq(await p.js('dockside.ui.cal.pick'), [2, 3], 'selected'); await p.ready('Measure 2 tools'); await p.tap('Measure 2 tools'); await p.see('2 tools measured', 60000); eq([r.sent().slice(r.n).filter((x) => /INDX_PA/.test(x)).map((x) => x.split('\n')[0]), s.sim.o.indx_toolchanger.tool], [['SCREEN_PICK TOOL=2', 'SCREEN_PICK TOOL=3'], -1], 'measured and parked'); await p.reload(); await p.see('Ready', 20000); await sleep(600); eq((await p.text()).includes('interrupted'), false, 'over');
});
await test('408: pressure advance of several tools on a page that is loaded anew', 'control=1', async (p, { s }) => {
  const r = await row408(p, s); await p.reload(); await left408(p, s, r, 'This page was loaded again during the calibration. No more commands were sent.'); await p.shot('408-anew');
  // (another screen has nothing to say of it)
  await two(p, s, async (q) => { await sleep(500); eq((await q.text()).includes('interrupted'), false, 'not there'); });
  // parked from there: the page stays with what is left, until somebody leaves it
  await p.tap('Park T1'); await p.gone('T1 is in the printhead', 20000); eq(s.sim.o.indx_toolchanger.tool, -1, 'parked'); await p.see('Not measured: T2, T3.'); await p.reload(); await p.see('Not measured: T2, T3.', 20000); await p.js(`dockside.acts.go('home');0`); await p.see('Ready'); await sleep(500); await p.reload(); await p.see('Ready', 20000); await sleep(800); eq((await p.text()).includes('interrupted'), false, 'read, and gone');
});
// (the connection stays open all the time: Klipper alone was restarted, and nothing was lost)
for (const how of ['firmware_restart', 'restart']) await test(`408: pressure advance of several tools when another screen restarts Klipper (${how})`, 'control=1', async (p, { s }) => {
  const r = await row408(p, s), opened = s.tries(); s.sim.call(`printer.${how}`).catch(() => {}); await sleep(300); r.go(); await p.see('The calibration was interrupted', 20000); await p.see('The printer was stopped or restarted during the calibration. No more commands were sent.'); eq([(await p.text()).includes('connection to the printer was lost'), s.tries() - opened], [false, 0], 'and not the connection'); await p.shot('408-restarted'); await sleep(1500); eq(r.sent().slice(r.n), [], 'nothing more was sent');
});
await test('408: a copied tab says nothing of a row that goes on in the first one', 'control=1', async (p, { s }) => {
  const r = await row408(p, s), kept = await p.js('JSON.stringify({...sessionStorage})'); eq(/dockside\.row/.test(kept), true, 'noted');
  // (a frame has the storage of its tab, as a copy has when it is made)
  await p.js(`(()=>{const f=document.createElement('iframe');f.id='copy';f.style.cssText='position:fixed;left:0;top:0;width:1280px;height:720px;opacity:0;pointer-events:none';f.src=location.href;document.body.append(f)})();0`); const copy = (js) => p.js(`(()=>{const w=document.getElementById('copy').contentWindow;return w.dockside?w.eval(${JSON.stringify(js)}):null})()`);
  for (let i = 0; i < 200 && !(await copy('!!dockside.s.synced')); i++) await sleep(100); await sleep(2000); eq(await copy(`[document.body.innerText.includes('interrupted'),document.body.innerText.includes('Measure 2 tools')]`), [false, false], 'nothing is interrupted'); await p.js(`document.getElementById('copy').remove();0`);
  await p.js(`for(const [k,v] of Object.entries(${kept}))if(/dockside.row/.test(k))sessionStorage.setItem(k,v);0`); await p.reload(); await left408(p, s, r, 'This page was loaded again during the calibration.');
});
await test('408: a print that has begun meanwhile has the page', 'control=1', async (p, { s }) => {
  const r = await row408(p, s); await p.reload(); r.go(); await p.see('Not measured: T2, T3.', 30000); await p.js(`dockside.s.running;0`); await s.sim.script('SDCARD_PRINT_FILE FILENAME="cable_clip_4x.gcode"'); await p.see('Print in progress', 9000); await p.js(`dockside.acts.go('home');0`); await p.see('Printing'); await p.reload(); await p.see('Printing', 20000); await sleep(600); eq((await p.text()).includes('interrupted'), false, 'not over a print');
});

// --- Filament changes, faults and typing ---
// (flow)
// 376: a spool is chosen for one filament change.  (numbered: the buttons say which change they are for, as those of the printer do)
const numbers376 = (sim) => { next(sim, true, true, true, true); const ask = sim.prompt.bind(sim); sim.prompt = (title, texts, buttons, ...more) => { const m = sim.o['gcode_macro M600']; return ask(title, texts, buttons.map((b) => b.replace(/\|(_PRINT_CHANGE_\w+)\|/, `|$1 PAUSE=${m.pause} JOB=${m.job} CHANGE=${m.change}|`)), ...more); }; };
const both376 = [['a printer that numbers its changes', { fdb: 'on', before: numbers376 }], ['one that doesn’t', OLD308]];
const change376 = async (p, s) => { const sim = s.sim; sim.scenarios.print(); await p.see('Printing'); const { n } = M600_313(s), sent = sent308(s);
  return { n, sent, begin: () => { sim.script('M600').catch(() => {}); return till308(() => sim.o['gcode_macro M600'].step === 'unloaded', 'out'); }, ends: async () => { await sim.script('_PRINT_CHANGE_LOAD'); await sim.script('_PRINT_CHANGE_RESUME'); },
    choose: async (key) => { await p.see('55 mm back', 20000); await sleep(600); await p.tap(WHICH308); await p.see('Keep the same material'); await p.js(`dockside.acts.spoolin('${key}')`); await p.see('New spool'); },
    here: async () => { await p.ready('Continue', 9000); await p.tap('Continue'); await p.see('Is only the new color', 20000); await p.ready('Resume print'); await p.tap('Resume print'); await p.see('Printing', 20000); await sleep(4000); return [slots308(s, [n])[0], (await known308(p, [n]))[0], sent(/SET_FILAMENT_SPOOL/).filter((x) => /sp-/.test(x)).length]; } }; };
for (const [what, printer] of both376) await test(`376: a spool that was chosen for one filament change is nothing to the next one of that tool, ${what}`, 'control=1', async (p, { s }) => {
  const c = await change376(p, s); await c.begin(); await c.choose('dsp-3'); await away308(p, s, async () => { await c.ends(); await c.begin(); });
  await p.see('55 mm back', 20000); await p.see(WHICH308); await p.shot('change-another'); eq(await says308(p, 'New spool'), false, 'nobody has said it for this one'); eq(await c.here(), [null, null, 0], 'so it isn’t known');
  await c.begin(); await c.choose('dsp-1'); eq(await c.here(), ['sp-1', 'sp-1', 1], 'one that is chosen for it is written');
}, printer);
for (const [what, printer] of both376) await test(`376: ... and a screen that was away for the end of its own change writes it, once, ${what}`, 'control=1', async (p, { s }) => {
  const c = await change376(p, s); await c.begin(); await c.choose('dsp-3'); await away308(p, s, async () => { await c.ends(); await sleep(500); }); await p.see('Printing', 20000); await sleep(5000);
  eq([slots308(s, [c.n]), await known308(p, [c.n]), c.sent(/SET_FILAMENT_SPOOL/).filter((x) => /sp-/.test(x)).length], [['sp-3'], ['sp-3'], 1], 'it is in the tool');
  await c.begin(); await p.see('55 mm back', 20000); eq(await says308(p, 'New spool'), false, 'and nothing of it is left'); eq(await c.here(), [null, null, 1], 'at the next one');
}, printer);
// (away in the middle of its own change, and back in the same one: that is what it was chosen for)
for (const [what, printer] of both376) await test(`376: ... and one that is back in the same change still knows it, ${what}`, 'control=1', async (p, { s }) => {
  const c = await change376(p, s); await c.begin(); await c.choose('dsp-3'); await away308(p, s, () => sleep(500)); await p.see('55 mm back', 20000); await p.see('New spool'); eq(await c.here(), ['sp-3', 'sp-3', 1], 'and writes it');
}, printer);
// 380: a question that this screen can't answer is there again when the page is loaded anew, and can be put away again
await test('380: a page that is loaded anew has the prompt that was put away, and Pause reaches the printer behind it', 'control=1', async (p, { s }) => {
  s.sim.scenarios.print(); await p.see('Printing'); const sent = sentTo(s); s.sim.prompt('Chamber preheat', ['Waiting for the chamber to reach 45 C.'], []); await p.see('Waiting for the chamber'); await sleep(600); await p.tap('Later'); await p.see('Still open: Chamber preheat');
  await p.reload(); await p.see('Waiting for the chamber', 20000); await sleep(600); await p.tap('Later'); await p.see('Still open: Chamber preheat'); await p.ready('Pause'); await p.tap('Pause'); await p.see('Paused'); eq(sent(/^PAUSE/).length, 1, 'it reached the printer');
  // (a connection that was lost: the same.  And one that is over by then is gone)
  s.cut(); await p.see('Waiting for the chamber', 20000); await sleep(600); await p.tap('Later'); await p.see('Still open: Chamber preheat'); s.sim.end(); await p.gone('Still open'); s.cut(); await p.see('Paused', 20000); await sleep(1500); eq((await p.text()).includes('Chamber preheat'), false, 'over');
}, NEW310);
// (what the page is told of the time before it has a prompt in it that is over)
await test('380: ... also when another prompt has ended before the page was opened', 'control=1', async (p, { s }) => {
  s.sim.scenarios.print(); await p.see('Printing'); s.sim.prompt('Bed check', ['Look at the bed.'], ['Fine|M400|primary']); await p.see('Look at the bed.'); s.sim.end(); await p.gone('Look at the bed.'); await p.reload(); await p.see('Printing', 20000); await sleep(1500); eq((await p.text()).includes('Bed check'), false, 'over');
  s.sim.prompt('Chamber preheat', ['Waiting for the chamber to reach 45 C.'], []); await p.see('Waiting for the chamber'); await sleep(600); await p.tap('Later'); await p.see('Still open: Chamber preheat'); await sleep(1000); await p.tap('Show prompt'); await p.see('Waiting for the chamber');
  await sleep(600); await p.tap('Later'); await p.see('Still open: Chamber preheat'); s.sim.end(); await p.gone('Still open');
}, NEW310);
// 409: a screen that comes in a pause knows why the printer has made it
for (const [ev, says] of [['tangled', 'T1’s filament is stuck'], ['nofeed', 'T1 isn’t feeding']]) await test(`409: a screen that connects during the pause says why the print waits: ${says}`, 'control=1', async (p, { s }) => {
  s.sim.scenarios.print(); await p.see('Printing'); s.sim.more[ev](); await p.see('Close'); await sleep(600); await p.tap('Close'); await p.see(says); const q = await open(`printer=localhost:${PORT}&control=1&busy=1`);
  try { await q.see('Paused', 20000); await q.see(says); await q.ready('Resume'); await q.tap('Resume'); await q.see('Printing', 20000); await q.gone(says); await p.gone(says); } finally { await q.close(); }
}, NEW310);
// 402: a screen that only looks is asked for no spool, and shows the one that the printer has.  (who names it: nobody, with a screen that may write
// or without one, or that other screen)
const WHICH402 = 'Which spool are you loading?', name402 = (w, n) => w.js(`(()=>{const t=dockside.s.spools[${n}];return t?t.name:null})()`), asks402 = (w) => w.js(`!!document.querySelector('[data-act="spoolask"]')`);
for (const [what, other, names] of [['named at the other screen', true, true], ['named by nobody', true, false], ['with no other screen', false, false]]) for (const [which, o] of [['', {}], [', with the numbers of a newer printer', NEW310]]) await test(`402: a screen that only looks doesn’t ask for the spool of a filament change, and shows the printer’s: ${what}${which}`, '', async (p, { s }) => {
  const q = other ? await open(`printer=localhost:${PORT}&control=1`) : null;
  try {
    s.sim.scenarios.print(); await p.see('Printing'); await q?.see('Printing'); const n = s.sim.o.indx_toolchanger.tool, type = s.sim.o.filaments.loaded[n], sent = sentTo(s), step = () => s.sim.o['gcode_macro M600'].step;
    s.sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); await sleep(600); if (other) { await q.see(WHICH402); eq(await asks402(q), true, 'the screen that may write asks'); }
    await p.see('Continue'); eq([await asks402(p), await p.js(`document.querySelector('.acts [data-act=prompt]').getAttribute('aria-disabled')`)], [false, 'true'], 'this one doesn’t, and its answer is dimmed'); await p.shot(`look-change${which ? '-new' : ''}`);
    const blue = await p.js(`(async()=>{const {LIBRARY}=await import('./library.js');return LIBRARY.filter(x=>x.type==='${type}').at(-1).name})()`); if (names) { await q.tap(WHICH402); await q.tap(blue); await q.see('New spool'); }
    s.sim.o.indx_filament_sensors.filament_detected[n] = true;
    s.sim.script('_PRINT_CHANGE_LOAD').catch(() => {}); await p.see('Is only the new color', 20000); await sleep(600); eq(await asks402(p), false, 'nor at the last question'); s.sim.script('_PRINT_CHANGE_RESUME').catch(() => {}); await p.see('Printing', 20000); await sleep(2500);
    eq([step(), await name402(p, n)], ['', s.sim.spoolsKept[n]?.name ?? null], 'the one that the printer has'); if (names) eq(s.sim.spoolsKept[n]?.name, blue, 'that is the new one'); if (other) eq(await name402(q, n), await name402(p, n), 'the same at both');
    eq(sent(/SPOOL|FILAMENT/).filter((x) => !names || !x.includes(blue)), [], 'and nobody else has said anything'); if (q?.problems.length) throw new Error(q.problems.join());
  } finally { await q?.close(); }
}, o);

// --- 437: an offer to load over "Cold pull complete", and somebody takes it elsewhere ---
// (said: all that a page has said since, also behind the question.  The printer's status comes a moment after its words)
const TUBE437 = 'reattach the PTFE tube', says437 = (w) => w.js(`(()=>{const e=document.getElementById('screen'),f=()=>said.push(e.innerText);window.said=[];new MutationObserver(f).observe(e,{childList:true,subtree:true,characterData:true});f()})()`), tube437 = (w) => w.js(`said.filter((x)=>/PTFE/.test(x)).map((x)=>x.slice(-200))`);
const done437 = async ({ sim }, ...ws) => { for (const w of ws) await w.see('Ready'); sim.o.filaments.loaded[1] = '---'; sim.o.indx_filament_sensors.filament_detected[1] = false; sim.hold(1); sim.cp(1, 'dock'); sim.script('_COLD_PULL_DOCK').catch(() => {}); for (const w of ws) await w.see(TUBE437, 30000); await sleep(600); };
const offer437 = async ({ sim }, ...ws) => { sim.o.indx_filament_sensors.filament_detected[1] = true; sim.offers(1); for (const w of ws) await w.see('Filament in tool 1'); await sleep(600); }, LOAD437 = (sim) => sim.script(`_AUTOLOAD_LOAD TOOL=1 FILAMENT=PLA OFFER=${sim.offer}`).catch(() => {});
const BACK437 = (sim) => { next(sim, true, true, true, true, true, true); asKlipper(sim); };
for (const [where, control] of [['at another screen', 'control=1'], ['in Mainsail', '']]) for (const [which, before] of [['the newest printer', BACK437], ['one from before #414', asKlipper]]) await test(`437: an offer over “Cold pull complete” is taken ${where}: no screen sends a hand to the tube while the head fetches the tool (${which})`, control, async (p, { s }) => two(p, s, async (q) => {
  await done437(s, p, q);
  // put off at one of them it is back at both, and covered anew
  await offer437(s, p, q); await q.tap('Not now'); await p.see(TUBE437, 5000); await q.see(TUBE437, 5000); await sleep(600); await offer437(s, p, q); await says437(p); await says437(q);
  if (control) { await q.tap('PLA'); await q.tap('Any PLA'); await q.tap('Load tool 1'); } else LOAD437(s.sim);
  for (const w of [p, q]) await w.see('Push the filament', 20000); await s.sim.script('_LOAD_FILAMENT_ABORT'); for (const w of [p, q]) await w.gone('Push the filament', 20000); await sleep(1500); eq([await tube437(p), await tube437(q)], [[], []], 'from the offer on, and after an Abort');
}), { speed: 2, before });
// (Finish at another screen: the printer keeps which cold pull it was, so only its words tell that the page is done with)
const NOT437 = (sim) => sim.script(`_AUTOLOAD_DISMISS TOOL=1 OFFER=${sim.offer}`), FINISH437 = (sim) => sim.script(`_COLD_PULL_FINISH PULL=${sim.o['gcode_macro COLD_PULL'].pull}`);
await test('437: after Finish at another screen “Cold pull complete” is not back at one that was away, and after Not now alone it is not either', 'control=1', async (p, { s }) => {
  for (const [what, then] of [['Not now and Finish', async () => { await NOT437(s.sim); await FINISH437(s.sim); }], ['Not now', () => NOT437(s.sim)]]) {
    await done437(s, p); await offer437(s, p); await says437(p); s.cut(); await then(); await p.see('Printer connection lost'); await p.see('Ready', 20000); await sleep(2500); eq([await tube437(p), await p.js('dockside.s.prompt')], [[], null], what);
  }
}, { speed: 5, before: BACK437 });
await test('437: ... nor at one that has another page of the offer open meanwhile', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  await done437(s, p, q); await offer437(s, p, q); const load = s.sim._AUTOLOAD_LOAD; s.sim._AUTOLOAD_LOAD = async () => { throw new Error('You can\'t load tool 1 yet'); };
  await p.tap('PLA'); await p.tap('Any PLA'); await p.tap('Load tool 1'); await p.see('You can\'t load tool 1 yet'); s.sim._AUTOLOAD_LOAD = load; await says437(p); await sleep(600);
  await q.tap('Not now'); await q.see(TUBE437, 5000); await sleep(600); await q.tap('Finish'); await q.gone(TUBE437, 5000); await sleep(600);
  await p.tap(await p.js(`[...document.querySelectorAll('button')].some((b)=>b.innerText.trim()==='Close')?'Close':'OK'`)); await sleep(2500); eq([await tube437(p), await p.js('dockside.s.prompt')], [[], null], 'after Finish at the other one');
}), { speed: 5, before: BACK437 });
await test('437: “Finish” leaves the page also when the offer over it was only closed in Mainsail, and the printer says nothing', 'control=1', async (p, { s }) => {
  await done437(s, p); await offer437(s, p); s.sim.respond('// action:prompt_end'); await p.see(TUBE437, 5000); await p.ready('Finish'); await sleep(600); const n = s.sim.store.length;
  await p.tap('Finish'); await p.gone(TUBE437, 6000); eq(s.sim.store.slice(n).filter((x) => /prompt_end/.test(x.message)).length, 0, 'said by the printer'); await sleep(2500); eq(await p.js('dockside.s.prompt'), null, 'and it stays away');
}, { speed: 5, before: BACK437 });
await test('437: ... nor does a screen that loses its connection meanwhile', 'control=1', async (p, { s }) => {
  const cut = async (then = () => {}) => { s.cut(); then(); await p.see('Printer connection lost'); };
  await done437(s, p); await offer437(s, p); await says437(p); await cut(); await p.see('Filament in tool 1', 20000); await sleep(600); eq(await tube437(p), [], 'while the offer is up');
  await p.tap('Not now'); await p.see(TUBE437, 5000); await sleep(600); await offer437(s, p); await says437(p);
  s.sim.speed = .5; await cut(() => LOAD437(s.sim)); await p.see('Push the filament', 30000); eq(await tube437(p), [], 'while the tool is fetched');
}, { before: BACK437 });

// (a print waits for somebody to empty the bin, and the head goes over that bin for a filament change from another screen)
await test('437: nobody is sent to the full waste bin while another screen changes the filament in that pause', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const BIN = 'Empty the bin and put it back', other = async (label) => { await q.ready(label); await q.tap(label); }; s.sim.scenarios.print(); for (const w of [p, q]) await w.see('Printing'); await s.sim.scenarios.binfull(); for (const w of [p, q]) await w.see(BIN); await sleep(900);
  await other('Later'); await q.see('Paused'); await other(`Change filament on T${s.sim.o.indx_toolchanger.tool}`); await other('Change filament'); await p.see('Keep your hands out of the printer. The printer is still moving.', 5000); await says437(p);
  await p.see('55 mm back', 30000); eq(await p.js(`said.filter((x)=>x.includes('${BIN}')).length`), 0, 'from then on');
}), { speed: 2, before: BACK437 });

// --- The simulated printer and the tests themselves ---
// (tests)
const NEWEST407 = { before: (sim) => next(sim, true, true, true, true, true) }, errs407 = (p) => p.js('dockside.s.errors.map((e)=>e.text)');
// (a printer that counts its filament changes: the last word on such a change is that of its number)
for (const another of [false, true]) await test(`407: a screen that was away writes the spool that it has named for a filament change, where the printer counts them${another ? ': not after another change' : ''}`, 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const sim = s.sim; await p.see('Ready'); await sim.SDCARD_PRINT_FILE({ FILENAME: 'brackets/shelf_bracket_v3.gcode' }); await p.see('Printing', 20000); await till308(() => sim.o.indx_toolchanger.tool >= 0, 'a tool in the head'); const { n, sees } = M600_313(s); sees(true);
  sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); await q.see('55 mm back', 20000); await sleep(600); await q.tap(WHICH308); await q.see('Keep the same material'); await q.js(`dockside.acts.spoolin('dsp-3')`); await q.see('New spool'); sees(false); await p.see('No filament detected at the inlet'); sees(true);
  const goes = async () => { await p.ready('Continue', 9000); await p.tap('Continue'); await p.see('Is only the new color', 20000); await sleep(600); await p.tap('Resume print'); await p.see('Printing', 20000); };
  await away308(q, s, async () => { await goes(); await sleep(1000); if (another) { sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); await sleep(600); await goes(); await sleep(1000); } });
  await q.see('Printing', 20000); await sleep(5000); eq([sim.o['gcode_macro M600'].change, sim.o.filaments.slots[n].spool_id ?? null, sim.o.filaments.slots[n].name ?? null], another ? [2, null, null] : [1, 'sp-3', 'Prusament PLA Jungle Green'], 'what the tool has');
}), { fdb: 'on', before: (sim) => next(sim, true, true, true, true) });
// (each one is begun as a person does it: the tools of that dialog are off until the printer has said that the command before is over.
// It says so up to a quarter of a second after the question of a cold pull that was stopped has gone, and nothing is begun until then)
await test('407: the button of an earlier cold pull, or of a step that is over, pressed on a second page does nothing', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const is = () => { const m = s.sim.o['gcode_macro COLD_PULL']; return [m.step, m.pull]; }, begins = async () => { await p.js(`dockside.acts.sheet('cold');0`); await p.ready('T6', 20000); await p.tap('T6'); await p.see('Have light-colored PLA ready', 20000); await q.see('Have light-colored PLA ready', 20000); await sleep(600); };
  // the press of one is on its way while the other one stops this cold pull and begins another
  await begins(); onWay311(s, /^_COLD_PULL_PICK/, async () => { await p.tap('Stop'); await p.gone('Have light-colored PLA ready', 9000); await begins(); }); await q.tap('Continue'); await q.see('This button belongs to an earlier cold pull', 30000); eq([is(), await errs407(p)], [['pick', 2], []], 'the new one still asks, and only that page is told');
  // ... and while the other one has answered the same question
  await q.js('dockside.set({errors:[]});dockside.s.errors.length=0;0'); await q.ready('Continue', 9000); onWay311(s, /^_COLD_PULL_PICK/, async () => { await p.ready('Continue', 9000); await p.tap('Continue'); await p.see('Press down the blue fitting', 20000); }); await q.tap('Continue'); await till308(() => q.js(`/isn.t the current step of the cold pull/.test(document.getElementById('screen').innerText)`), 'told'); eq([is(), await errs407(p)], [['filament', 2], []], 'one step, and not two');
  // the button of the question that is up is taken from either
  await q.js('dockside.s.errors.length=0;dockside.set({});0'); await q.ready('Continue', 9000); await q.tap('Continue'); await p.see('through the top port until', 20000); eq(is(), ['flush', 2], 'and on');
}), NEWEST407);
await test('407: Skip pressed on two pages at the same question of the calibration skips one step', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const cal = () => s.sim.o['gcode_macro CALIBRATE_PRINTER'].step; await s.sim.script('CALIBRATE_PRINTER STEP=sensors'); await p.see('teaches the sensors', 20000); await q.see('teaches the sensors', 20000); await sleep(600);
  onWay311(s, /^_CAL_SKIP/, async () => { await p.tap('Skip'); await p.see('waste bin and nozzle cleaner must be installed', 20000); }); await q.tap('Skip'); await q.see('This button belongs to an earlier calibration prompt', 20000); await sleep(600); eq([cal(), await errs407(p)], ['bin', []], 'the bin was not skipped, and only that page is told');
  await q.js('dockside.s.errors.length=0;dockside.set({});0'); await q.ready('Skip', 9000); await q.tap('Skip'); await p.see('Bed heater', 20000); eq(cal(), 'bed', 'the question that is up can be');
}), NEWEST407);

// --- What the documents say ---
// (the address that pi/kiosk.py opens, which pi/test_kiosk.py has.  A display that is mounted upright, or is smaller, is a small window)
await test('422: the page on the display of the Raspberry Pi is wide at 1280 x 720, and has the phone layout where it is upright or small', 'light=1&control=1&page', async (p, { s }) => {
  const wide = async () => { const b = await box66(p); return [b.l, b.t, b.r, b.b, b.live, b.kiosk, await p.js('document.documentElement.classList.contains("narrow")')]; };
  eq(await wide(), [0, 0, 1280, 720, true, false, false], 'as it is installed');
  for (const [w, h] of [[720, 1280], [800, 480]]) {
    await p.size(w, h); await sleep(400); eq(await p.js(`[document.documentElement.classList.contains('narrow'),document.documentElement.scrollWidth<=innerWidth]`), [true, true], `${w} x ${h}: the phone layout, as wide as the window`); await p.shot(`display-${w}`);
    const stop = await p.find('STOP'); eq([stop.x < w, stop.y < h], [true, true], `${w} x ${h}: STOP is in the window`); await p.tap('Control'); await p.see('Motors off'); await p.tap('Files'); await p.see('cable_clip'); await p.tap('Home'); await p.see('Ready');
  }
  await p.size(1280, 720); await sleep(400); eq(await wide(), [0, 0, 1280, 720, true, false, false], 'and back'); await p.tap('STOP'); await p.see('Tap again within 4 seconds'); eq(s.sim.o.webhooks.state, 'ready', 'one tap');
});

// --- 439: what heats, and a chamber that has become critical while it waited for the connection: [what, the line, the press, and what comes before it]
const LATE439 = [['Heat', /M140 S60/, `dockside.acts.hgo()`, `dockside.acts.heat('bed');dockside.acts.hset(60)`], ['Unload', /UNLOAD_FILAMENT/, `dockside.acts.run()`, `dockside.acts.tfil('unload,1')`], ['Clean', /CLEAN/, `dockside.acts.cleanrun()`, `dockside.acts.sheet('clean')`],
  ['a cold pull', /COLD_PULL/, `dockside.acts.coldrun(0)`], ['the heater test', /SELFTEST/, `dockside.acts.calrun()`, `dockside.acts.cal('heaters')`]];
for (const [what, script, press, first] of LATE439) await test(`439: ${what}, held back by a silent connection, is not sent into a chamber that has become critical meanwhile`, 'control=1', async (p, { s }) => {
  const { sim } = s, air = (state, t) => { sim.guardAir = () => {}; Object.assign(sim.o.chamber_protection, { state, temperature: t }); sim.o['temperature_sensor chamber'].temperature = t; sim.publish(); }, late = async () => { s.quiet(); await sleep(3300); await p.js(`${press};0`); await sleep(300); };
  await p.see('Ready'); if (first) await p.js(`${first};0`); await sleep(1200); const got = sentTo(s); await late(); air('critical', 70); s.back(); await p.see('The chamber is too hot. The printer keeps the heaters off until', 6000); await p.see('No command was sent'); eq(got(script), [], 'not sent'); air('ok', 40); await sleep(500);
  await p.js(`dockside.s.errors=[];dockside.set({flow:null,cal:null,sheet:null});${first || ''};0`); await sleep(1200); await late(); s.back(); for (let i = 0; i < 30 && !got(script).length; i++) await sleep(100); eq(got(script).length > 0, true, 'into one that is not, it goes out');
});
await test('439: ... and what only cools goes out all the same', 'control=1', async (p, { s }) => {
  const { sim } = s; sim.o.heater_bed.target = 60; sim.publish(); await p.see('Ready'); await p.ready('Cool down'); const got = sentTo(s); s.quiet(); await sleep(3300); await p.js('dockside.acts.cooldown();0'); await sleep(300); sim.guardAir = () => {}; Object.assign(sim.o.chamber_protection, { state: 'critical', temperature: 70 }); sim.publish(); s.back();
  for (let i = 0; i < 30 && !got(/TURN_OFF_HEATERS/).length; i++) await sleep(100); eq([got(/TURN_OFF_HEATERS/).length > 0, sim.o.heater_bed.target], [true, 0], 'sent');
});

// (the error says why, once, on each screen that is there then)
await test('441: why the heaters weren’t tested is there on the other screens, and after a reload', 'control=1', async (p, { s }) => two(p, s, async (q) => {
  const WHY = 'The INDX head has faults. Clear them with INDX_HEAD_CLEAR_FAULTS', opens = async (w) => { await w.js(`dockside.acts.go('care');dockside.set({care:'cal',cal:null});0`); await w.see('Heaters not tested', 9000); await w.tap('4 Heater test'); await w.see(WHY); await w.see("The test didn't start"); };
  Object.assign(s.sim.o.indx_heater_selftest, { nozzle: 'failed', nozzle_message: 'it heats too slowly', bed: 'passed' }); s.sim.o.indx_head.latched_faults = ['nozzle_max_temp']; s.sim.publish(); await p.js(`dockside.acts.go('care');dockside.acts.cal('heaters');0`); await p.ready('Start', 9000); await p.tap('Start'); await p.see('No result', 20000); await p.see(WHY);
  await q.see(WHY); await q.tap('OK'); await opens(q); await q.shot('heaters-refused-other'); await p.tap('Back to calibration'); await opens(p); await p.reload(); await p.see('Ready', 20000); await opens(p);
}), { before: (sim) => next(sim, true, true, true, true, true, true) });

process.exit(only.unknown('test/socket.mjs') || bad ? 1 : 0);
