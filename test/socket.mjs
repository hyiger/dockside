// The client for the real Moonraker, against a websocket on this machine
import { open, sleep } from './drive.mjs';
import { serve } from './fake-moonraker.mjs';
import { next } from '../app/sim/next.js';
import { relay } from './fake-go2rtc.mjs';
const PORT = +(process.env.FAKE_PORT || 7199), only = process.argv.slice(2); let bad = 0;
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };
const test = async (name, query, fn, { before = () => {}, at = 'localhost', ...more } = {}) => { if (only.length && !only.some((x) => name.includes(x))) return; const s = serve(PORT, { speed: 4, ...more }); before(s.sim); const box = { s }; const p = await open(`printer=${at}:${PORT}&${query}`); try { await fn(p, box); if (p.problems.length) throw new Error(p.problems.join()); console.log('ok    ', name); } catch (e) { bad++; console.log('FAILED', name, '\n', e.message); } await p.close(); box.s.stop(); await sleep(200); };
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
  eq([await src('root.gcode'), await src('parts/review.gcode'), await src('my parts/in here/a b.gcode')], [`${at}.thumbs/root.png`, `${at}parts/.thumbs/review.png`, `${at}my%20parts/in%20here/.thumbs/a%20b.png`], 'where they are');
});
// --- 63: whether the plate is clear, when the printer does not say or keep it
const db = {}, dbx = (sim) => { const call = sim.call.bind(sim); db.get = db.post = false; sim.call = async (m, a) => { if (/^plate(\.|$)/.test(a?.key) && ((m === 'server.database.get_item' && db.get) || (m === 'server.database.post_item' && db.post))) throw new Error('Timeout waiting for the database'); return call(m, a); }; };
// (without its mark: which start of Klipper and how many prints, see plate.js)
// (and in one order: every field is written by itself)
const bare = (o) => { if (!o) return o; const { mark, ...x } = o; return Object.fromEntries(Object.entries(x).sort()); };
const plate = async (p) => bare(await p.js('dockside.s.plate')), file = async (p) => { await p.js(`dockside.acts.go('files')`); await p.tap('m600_test, 9 min'); }, start = (p) => p.js(`document.querySelector('.acts [data-act=start]').disabled`);
// (homed, so that nobody has to look first whether the head was left in a dock: that is noted with the plate)
const homed = (sim) => { sim.o.toolhead.homed_axes = 'xyz'; };
await test('63: a plate state that can not be read is not a clear plate', 'control=1', async (p, { s }) => {
  await p.see('Ready'); eq(await plate(p), { clear: false, job: null, unread: true }, 'not read'); await file(p); await p.see('Is the plate clear?'); await p.see('Plate status unavailable'); eq(await start(p), true, 'Start print');
  await p.js(`dockside.acts.start('m600_test.gcode')`); await sleep(300); eq(s.sim.o.print_stats.state, 'standby', 'nothing starts'); await p.shot('plate-unread');
  // the next try reads it: a print was left there
  db.get = false; await sleep(3800); eq(await plate(p), { clear: false, job: null }, 'what was kept'); await p.see('Previous print removed'); eq(await start(p), true, 'Start print, still');
  await p.tap('Plate is clear'); await p.find('Start print'); await sleep(200); eq(bare(s.sim.db.plate), { clear: true, job: null }, 'kept'); eq(typeof s.sim.db.plate.mark?.id, 'string', 'kept with its mark');
}, { before: (sim) => { dbx(sim); db.get = true; homed(sim); sim.db.plate = { clear: false, job: null }; } });
await test('63: somebody says that the plate is clear while it can not be read', 'control=1', async (p, { s }) => {
  await p.see('Ready'); await file(p); await p.see('Plate status unavailable'); await sleep(1800); await p.tap('Plate is clear'); await p.find('Start print'); await sleep(200);
  eq(await plate(p), { clear: true, job: null }, 'on the screen'); eq(bare(s.sim.db.plate), { clear: true, job: null }, 'kept, and nothing of "not read" with it');
}, { before: (sim) => { dbx(sim); db.get = true; homed(sim); } });
await test('63: a delayed print stays with the printer while the plate state can not be read', 'control=1', async (p, { s }) => {
  const set = () => s.sim.o['gcode_macro PRINT_AFTER'].file;
  await p.see('Ready'); await s.sim.script('PRINT_AFTER FILE="m600_test.gcode" HOURS=1'); await sleep(900); eq([(await plate(p)).unread, set()], [true, 'm600_test.gcode'], 'not taken back');
  db.get = false; await sleep(3800); eq([await plate(p), set()], [{ clear: true }, 'm600_test.gcode'], 'read: the plate is clear, and it stays');
}, { before: (sim) => { dbx(sim); db.get = true; } });
await test('63: nothing kept yet is a clear plate', 'control=1', async (p) => { await p.see('Ready'); eq(await plate(p), { clear: true }, 'a new printer'); await file(p); await p.find('Start print'); }, { before: dbx });
await test('63: a full plate that the printer did not keep is full after a reload', 'control=1', async (p, { s }) => {
  const note = () => p.js(`localStorage.getItem('dockside.plate.full localhost:${PORT}')`);
  await p.see('Ready'); s.sim.scenarios.print(); await p.see('Printing'); await sleep(400); eq([s.sim.db.plate, await note()], [undefined, '1'], 'not kept by the printer, noted in the browser');
  // over and closed: nothing at the printer says any more that a print ran
  await s.sim.script('CANCEL_PRINT'); await p.see('Canceled'); await sleep(900); await p.tap('Close'); await p.see('Print a file'); eq(s.sim.o.print_stats.state, 'standby', 'closed');
  await p.reload(); await p.see('Print a file'); await sleep(500); eq((await plate(p)).clear, false, 'after the reload'); await file(p); await p.see('Is the plate clear?'); eq(await start(p), true, 'Start print');
  // the printer keeps things again: it is told without anybody asking
  db.post = false; await sleep(3800); eq([s.sim.db.plate?.clear, await note()], [false, null], 'kept at the next try');
  await p.tap('Plate is clear'); await p.find('Start print'); await sleep(200); eq(s.sim.db.plate.clear, true, 'said to be clear');
}, { before: (sim) => { dbx(sim); db.post = true; } });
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
if (!only.length || only.some((x) => '196: a question without an answer'.includes(x))) {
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
    await two(p, s, async (q) => { await q.see('was canceled', 9000); eq([timer(s).file, s.sim.db.plate.due ?? null], ['', null], 'canceled'); await p.gone('is scheduled'); });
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
// (p only looks and writes nothing: nobody else says that the old spool is gone)
await test('130: a screen that comes in the middle of a load forgets the old spool too', '', async (p, { s }) => {
  const sim = s.sim, run = (x) => { sim.script(x).catch(() => {}); }, till = async (fn, what) => { for (const end = Date.now() + 25000; !fn(); await sleep(50)) if (Date.now() > end) throw new Error('Never: ' + what); }, lf = () => sim.o['gcode_macro LOAD_FILAMENT'];
  const old = { type: 'PLA', name: 'Old Red', vendor: 'Example', color: '#aa0000', left: 500 }, begin = async () => { sim.keepSpool(1, { ...old }); sim.o.filaments.slots[1] = { material: 'PLA', vendor: 'Example', name: 'Old Red', color: '#aa0000', filament_id: null, spool_id: null }; await sleep(400); run('LOAD_FILAMENT TOOL=1 FILAMENT=PLA'); await till(() => lf().waiting && sim.o.indx_filament_sensors.filament_detected[1], 'the question'); };
  const feed = () => run('_LOAD_FILAMENT_RUN'), checks = () => till(() => lf().check, 'fed'), done = async () => { await checks(); run('_LOAD_FILAMENT_DONE'); await till(() => !lf().check, 'done'); await sleep(3500); };
  const come = async (what, fn) => { const q = await open(`printer=localhost:${PORT}&control=1&busy=1`); try { await q.see('STOP', 20000); await fn(q); eq([sim.spoolsKept[1], await q.js('dockside.s.spools[1]')], [null, null], what); if (q.problems.length) throw new Error(q.problems.join()); } finally { await q.close(); } };
  await begin(); await come('at the first question', async () => { await sleep(600); feed(); await done(); });
  await begin(); feed(); await sleep(300); await come('while it is fed', done);
  await begin(); feed(); await sleep(300); lf().active = true; await come('while it is fed, and the printer says that a load runs', async () => { await checks(); lf().active = false; await done(); });
  await begin(); feed(); await checks(); await come('at the second question', done);
  // the kept spools can not be read at first, and the load goes on
  const call = sim.call; let no = 0; sim.call = async (m, a) => { if (m === 'server.database.get_item' && a.key === 'tool_spools' && no-- > 0) throw { code: 500, message: 'busy' }; return call.call(sim, m, a); };
  await begin(); no = 1; await come('and the kept spools are read later', async (q) => { eq(no < 1, true, 'the first reading was refused'); feed(); await sleep(3500); await done(); }); sim.call = call;
  // one that was named already is not forgotten
  await begin(); feed(); await checks(); run('_LOAD_FILAMENT_DONE'); await till(() => !lf().check, 'done'); await sleep(1200); const q = await open(`printer=localhost:${PORT}&control=1&busy=1`);
  try { await q.see('STOP', 20000); await sleep(1500); await q.js(`dockside.setSpool(1,{type:'PLA',name:'Named',color:'#00aa00'})`); await sleep(1200); await q.js('location.reload()'); await sleep(500); await q.see('STOP', 20000); await sleep(1500); eq([sim.spoolsKept[1]?.name, await q.js('dockside.s.spools[1]?.name')], ['Named', 'Named'], 'after a load that is over'); } finally { await q.close(); }
});
await test('130: ... and one that comes in the middle of a filament change', '', async (p, { s }) => {
  const sim = s.sim; sim.scenarios.print(); await p.see('Printing'); const n = sim.o.indx_toolchanger.tool, was = sim.spoolsKept[n]; if (!was?.name) throw new Error('no spool before'); sim.script('M600').catch(() => {}); await p.see('55 mm back', 20000); eq(sim.spoolsKept[n]?.name, was.name, 'nobody has said it yet');
  const q = await open(`printer=localhost:${PORT}&control=1&busy=1`); try { await q.see('Is only the new color', 30000).catch(() => {}); await sleep(800); eq([sim.spoolsKept[n], await q.js(`dockside.s.spools[${n}]`)], [null, null], 'gone when it came'); await answers(q); await sleep(1800); eq([sim.spoolsKept[n], await q.js(`dockside.s.spools[${n}]`)], [null, null], 'and nobody named the new one'); } finally { await q.close(); }
});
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
  const away = () => p.see('to the middle of the bed', 20000); await p.see('Print a file'); s.sim.script('INDX_DOCK_CALIBRATE DOCK=3'); await p.see('Push the printhead into dock 3', 20000); await p.js('dockside.acts.dockabort()'); await away(); await p.reload(); await away(); s.sim.restart(); await sleep(400); await away();
  await s.sim.script('SCREEN_HOME AXES=XY'); await p.gone('to the middle of the bed'); await sleep(300); await p.reload(); await p.see('STOP'); await sleep(1500); eq([(await p.text()).includes('to the middle of the bed'), s.sim.db.plate.dock], [false, null], 'over, and no note is left');
});
await test('again: a screen that only looks is not held on the page of a dock', '', async (p, { s }) => {
  await p.see('View only'); s.sim.db.plate = { ...s.sim.db.plate, dock: 3 }; s.sim.restart(); await sleep(2500); await p.see('Print a file'); eq((await p.text()).includes('Move the printhead away'), false, 'no takeover');
  s.sim.script('INDX_DOCK_CALIBRATE DOCK=3'); await p.see('Push the printhead into dock 3', 20000); s.sim.script('INDX_DOCK_ABORT'); await sleep(1200); await p.tap('Home'); await p.see('Print a file'); await sleep(600); await p.see('Print a file');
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
  const r = relay(7311); try {
    await p.see('Galaxy Black'); byName(s, 'http://klipper.local:7311/stream.html?src=testcam'); await p.ready('Camera', 8000); await p.tap('Camera'); await p.see('Live', 15000); eq([r.open(), r.asked.length], [1, 1], 'one connection, to the printer as this page knows it'); await p.shot('camera-away');
  } finally { r.stop(); }
}, { at: AWAY });
// (and the page of the camera is open already when the printer says what it is called)
await test('camera: open before the name of the printer is known, and it plays by itself when it is', '', async (p, { s }) => {
  const r = relay(7331); try {
    await p.ready('Camera', 15000); await p.tap('Camera'); await p.see('The camera isn’t responding', 15000); eq(r.asked.length, 0, 'asked by a name that nothing answers to'); s.sim.said = true;
    await p.see('Live', 20000); eq([r.open(), await p.js('dockside.s.cams.length'), (await p.text()).includes('isn’t responding')], [1, 1, false], 'one camera, one connection, nothing to choose');
  } finally { r.stop(); }
}, { at: AWAY, before: (sim) => { sim.cams = [{ ...CAM, stream_url: 'http://klipper.local:7331/stream.html?src=testcam' }]; const call = sim.call.bind(sim); sim.call = async (m, a) => { if (m === 'printer.info' && !sim.said) throw new Error('Not now'); return call(m, a); }; } });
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
  await p.see('The printer is starting'); await sleep(2500); await p.see('The printer is starting'); await p.js(`(()=>{const n=Date.now.bind(Date);Date.now=()=>n()+61000})()`); await p.see('Klipper hasn’t started', 6000); await p.shot('klipper-missing'); const all = await p.js(`[...document.querySelectorAll('#screen .prob button')].map(b=>[b.innerText.split('\\n')[0],!!b.dataset.hold])`); eq(all, [['Restart Pi', true], ['Restart Klipper', true]], 'the ways out');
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
const PUSH280 = 'Push the printhead into dock 2', OUT280 = 'Keep your hands out of the printer', hand280 = async (p) => { await p.see('Ready'); await p.js(`dockside.acts.go('care');dockside.acts.cal('docks');dockside.acts.calpick(2);dockside.acts.calrun();0`); await p.see(PUSH280, 20000); };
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
  await p.see('Ready'); void s.sim.script('CALIBRATE_PRINTER STEP=docks').catch(() => {}); await p.see('2 of 9: Docks'); await sleep(700); await p.tap('Start'); await p.see('Push the head straight into dock 0', 30000); s.quiet(); await sleep(2100); eq((await p.text()).includes('Push the head straight'), false, 'silent'); await p.see(OUT280); await p.shot('setup-silent'); s.back(); await p.see('Push the head straight into dock 0', 4000);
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
  await p.reload(); await p.see('is scheduled', 20000); await sleep(800); await p.js(`dockside.setSpool(${n},{type:${JSON.stringify(has[n].type)},name:'Azure Blue',vendor:'Prusament',color:'#2060d0'});0`); for (const w of [p, q]) await w.see(`T${n} has different filament now`, 9000);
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
  await p.see('Ready'); const sent = sendsOf(s); void s.sim.script('INDX_DOCK_CALIBRATE DOCK=2').catch(() => {}); await p.see(PUSH280, 20000); await sleep(600); await s.sim.script('INDX_DOCK_ABORT'); await p.see('Move the printhead away', 9000); sent.n = 0;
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
// --- a scheduled print that one screen cancels by itself is said at every screen that showed it ---
// (what each screen says of it.  behind: that one reads the record of the plate later, so the other one is first and has canceled it by then)
const goneAt = (w) => w.js(`dockside.s.errors.filter((e)=>e.title==='Scheduled print canceled').map((e)=>e.text)`), behind = (w, ms = 900) => w.js(`(()=>{const f=WebSocket.prototype.send;WebSocket.prototype.send=function(x){if(/get_item/.test(x)&&/"key":"plate"/.test(x))setTimeout(()=>f.call(this,x),${ms});else f.call(this,x)}})();0`);
const wasGone = (what, then = '', f = 'cable_clip_4x') => `${f} ${what}, so the scheduled print was canceled.${then}`, REPLACED = wasGone('was replaced after it was scheduled', ' Review the new file, then schedule it again.');
// (each says it, with the same words, and once: also when all of it is read some times more)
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
  // (a minute before its time at the one screen, and for the other one there is still time to put it right)
  await bothShow(p, q); for (const [w, sec] of [[p, 3540], [q, 3480]]) await w.js(`(()=>{const now=Date.now.bind(Date);Date.now=()=>now()+${sec}*1000;dispatchEvent(new PointerEvent('pointerdown'));dockside.set({})})()`);
  s.sim.o.filaments.loaded[1] = 'ASA'; s.sim.publish(); await allSay([p, q], wasGone('no longer matches the tools (T1: ASA loaded)', ' Check the tools, then schedule it again.'));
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
process.exit(bad);
