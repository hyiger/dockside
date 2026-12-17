// The client for the real Moonraker, against a websocket on this machine
import { open, sleep } from './drive.mjs';
import { serve } from './fake-moonraker.mjs';
const PORT = 7199; let bad = 0;
const test = async (name, query, fn, { before = () => {}, ...more } = {}) => { const s = serve(PORT, { speed: 4, ...more }); before(s.sim); const box = { s }; const p = await open(`printer=localhost:${PORT}&${query}`); try { await fn(p, box); if (p.problems.length) throw new Error(p.problems.join()); console.log('ok    ', name); } catch (e) { bad++; console.log('FAILED', name, '\n', e.message); } await p.close(); box.s.stop(); await sleep(200); };
await test('status over the websocket', '', async (p) => { await p.see('Galaxy Black'); await p.see('T3 in the head'); });
await test('look only: nothing is sent', '', async (p, { s }) => { let sent = 0; const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/script|print\.|stop|restart|post/.test(m)) sent++; return call(m, a); };
  await p.tap('Chamber light'); await p.see('set to look only'); await p.tap('OK'); await p.see('Look only'); await p.shot('look-only'); await p.js(`dockside.acts.estop();dockside.acts.estop()`); await p.see('can not stop the printer'); await sleep(400); if (sent) throw new Error(sent + ' calls got through'); if (s.sim.o.webhooks.state !== 'ready') throw new Error('stopped'); });
await test('a load and a refusal, allowed to act', 'control=1', async (p) => { await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament seen'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); });
await test('connects again by itself', 'control=1', async (p, box) => { await p.see('Ready'); box.s.stop(); await p.see('No connection'); await sleep(2500); box.s = serve(PORT, { speed: 4 }); await p.see('Galaxy Black'); await p.gone('No connection'); });
// What the printer says of a file comes late, or not at all
const sent = [], replies = {};
const before = (sim) => { const call = sim.call.bind(sim); sent.length = 0; sim.call = async (m, a) => { if (m === 'server.files.metadata' && replies[a.filename]) await replies[a.filename](); if (m === 'printer.print.start' || /PRINT_AFTER/.test(a?.script)) sent.push(m); return call(m, a); }; };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };
const off = (p) => p.js(`['later','start'].map(a=>document.querySelector('.acts [data-act='+a+']').disabled)`);
const anyway = async (p, f) => { await p.js(`(async()=>{dockside.set({sheet:{k:'later',file:'${f}'}});await dockside.acts.laterrun(1);dockside.acts.sheet('');await dockside.acts.start('${f}')})()`); await sleep(300); eq(sent, [], 'sent'); };
let free; replies['checker8_clean.gcode'] = () => new Promise((r) => { free = r; });
await test('a file that is still being read', 'control=1', async (p) => {
  await p.tap('Files'); await p.see('checker8_clean'); await p.tap('checker8_clean'); await p.see('Reading the file'); eq(await off(p), [true, true], 'buttons'); await p.shot('file-reading'); await anyway(p, 'checker8_clean.gcode');
  free(); await p.see('Not on this printer'); eq(await off(p), [true, true], 'buttons after it'); await anyway(p, 'checker8_clean.gcode');
}, { tools: 4, before });
let broken = true; for (const f of ['checker8_clean', 'cable_clip_4x']) replies[f + '.gcode'] = async () => { if (broken) throw new Error('Metadata not available'); };
await test('a file that can not be read', 'control=1', async (p) => {
  await p.tap('Files'); await p.see('checker8_clean'); await p.tap('checker8_clean'); await p.see('can not be read'); eq(await off(p), [true, true], 'buttons'); const a = await p.audit(); eq(a, [], 'too small or cut'); await p.shot('file-unread'); await anyway(p, 'checker8_clean.gcode');
  await p.tap('Try again'); await sleep(300); await p.see('can not be read'); broken = false; await p.tap('Try again'); await p.see('Not on this printer'); await p.tap('Back');
  broken = true; await p.tap('cable_clip_4x').catch(() => {}); await p.see('can not be read'); broken = false; await p.tap('Try again'); await p.gone('can not be read'); eq(await off(p), [false, false], 'good now'); await p.tap(/mismatch/.test(await p.text()) ? 'Print anyway' : 'Start print').catch(() => p.tap('Print anyway')); await sleep(500); eq(sent, ['printer.print.start'], 'starts');
}, { tools: 4, before });
await test('pictures of files in folders', '', async (p) => {
  const src = (f) => p.js(`(async()=>{dockside.set({view:'files',file:${JSON.stringify(f)}});await new Promise(r=>setTimeout(r,200));return document.querySelector('.thumb img')?.getAttribute('src')})()`), at = `http://localhost:${PORT}/server/files/gcodes/`;
  await p.js(`dockside.s.files=['root','parts/review','my parts/in here/a b'].map(n=>({path:n+'.gcode',modified:1,meta:{uses:[],thumbnails:[{relative_path:'.thumbs/'+n.split('/').pop()+'.png'}]}}))`);
  eq([await src('root.gcode'), await src('parts/review.gcode'), await src('my parts/in here/a b.gcode')], [`${at}.thumbs/root.png`, `${at}parts/.thumbs/review.png`, `${at}my%20parts/in%20here/.thumbs/a%20b.png`], 'where they are');
});
// --- 45, 47 and 52: what goes out when the printer is not heard -----------
const note = (sim, box) => { const call = sim.call.bind(sim); box.calls = []; box.fail = []; box.hold = []; sim.call = async (m, a) => { const t = a?.script || m; box.calls.push(t); const x = box.fail.find(([r]) => r.test(t)); if (box.hold.some((r) => r.test(t))) await new Promise(() => {}); if (x) throw new Error(x[1]); return call(m, a); }; };
const was = {}, lost = (s) => { const tc = s.sim.o.indx_toolchanger; s.sim.hold(-1); tc.notice = 'The head lost the nozzle of T3'; };
await test('45: STOP in look only, with a fault', '', async (p, { s }) => {
  await p.see('Look only'); await p.see('no STOP'); eq(await p.js(`[document.querySelector('.stop').disabled,document.querySelector('.stop').getAttribute('aria-label')]`), [true, 'This screen only looks. STOP does not work here'], 'STOP'); lost(s); await p.see('fell off the head'); await p.see('Look only'); await p.ready('It is in dock'); await p.shot('look-only-fault'); const b = await p.js(`(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('.stop').getBoundingClientRect())`); await p.touch(...b); await p.touch(...b); await sleep(300); eq(/AGAIN|Tap STOP/.test(await p.text()), false, 'armed'); eq(was.calls.filter((c) => /stop/.test(c)), [], 'sent'); s.stop(); await p.see('No connection'); await p.see('no STOP');
}, { before: (sim) => note(sim, was) });
await test('45: STOP that does not get through', 'control=1', async (p, { s }) => {
  const stops = () => was.calls.filter((c) => /emergency_stop/.test(c)).length; lost(s); await p.see('fell off the head'); was.fail.push([/emergency_stop/, 'Klippy Host not connected']); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('STOP did not get through'); await p.see('Klippy Host not connected'); await p.shot('stop-failed'); eq(stops(), 1, 'sent');
  was.fail.length = 0; was.hold.push(/emergency_stop/); await p.tap('STOP again'); await p.see('STOP was sent'); await p.see('does not confirm STOP'); await p.shot('stop-late'); eq(stops(), 2, 'sent'); await p.tap('Close'); await p.see('fell off the head'); was.hold.length = 0; await p.tap('STOP'); await p.tap('AGAIN'); await p.see('STOP was pressed'); eq([stops(), s.sim.o.webhooks.state], [3, 'shutdown'], 'stopped');
}, { before: (sim) => note(sim, was) });
await test('47: after a lost connection nothing goes out before the state is known', 'control=1', async (p, box) => {
  const sent = () => was.calls.filter((c) => /M84|SCREEN|print\.|M10/.test(c)), again = (fn) => { box.s = serve(PORT, { speed: 4 }); note(box.s.sim, was); box.s.sim.scenarios.print(); fn(); };
  await p.see('Ready'); await p.tap('Control'); await p.find('Motors off'); box.s.stop(); await p.see('No connection'); await sleep(300); again(() => was.fail.push([/subscribe/, 'Timeout waiting for Klippy']));
  await p.see('Asking the printer what it does'); await p.see('Timeout waiting for Klippy'); await p.shot('asking'); box.s.sim.respond('// something'); await sleep(300); await p.see('Asking the printer'); await p.js(`dockside.acts.motors();dockside.acts.home();dockside.acts.pause();dockside.acts['slide-fan'](50)`); await sleep(300); eq([sent(), box.s.sim.o.toolhead.homed_axes], [[], 'xyz'], 'sent'); await p.find('STOP');
  await p.tap('Last readings'); await p.see('has not said yet what it does'); await p.see('None of them is live'); await p.tap('Back'); const tries = was.calls.filter((c) => /subscribe/.test(c)).length; await sleep(2300); if (was.calls.filter((c) => /subscribe/.test(c)).length <= tries) throw new Error('It does not ask again');
  was.fail.length = 0; await p.see('locked while a print runs', 8000); await p.js(`dockside.acts.go('home')`); await p.see('Printing');
  // one that takes its time, and STOP meanwhile
  box.s.stop(); await p.see('No connection'); await sleep(300); again(() => was.hold.push(/subscribe/)); await p.see('Asking the printer', 12000); await sleep(500); await p.js('dockside.acts.motors()'); await sleep(200); eq(sent(), [], 'while it waits'); await p.tap('STOP'); await p.tap('AGAIN'); await p.see('STOP was pressed'); eq(box.s.sim.o.webhooks.state, 'shutdown', 'stopped');
}, { before: (sim) => note(sim, was) });
await test('52: one version, to the printer and on the screen', '', async (p) => {
  await p.tap('Settings'); await p.tap('About and messages'); await p.see('Moonraker'); eq(await p.js(`[...document.querySelectorAll('.ver div')].find(d=>d.innerText.startsWith('Dockside')).querySelector('dd').innerText`), was.version, 'version'); if (!/^\d+\.\d+/.test(was.version)) throw new Error(was.version);
}, { before: (sim) => { const call = sim.call.bind(sim); sim.call = (m, a) => { if (m === 'server.connection.identify') was.version = a.version; return call(m, a); }; } });
await test('42: over the websocket, a load that another client ends', 'control=1', async (p, { s }) => {
  s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await p.see('into tool 6'); await p.see('Filament seen'); s.sim.script('_LOAD_FILAMENT_RUN'); await p.see('Did filament'); s.sim.script('_LOAD_FILAMENT_DONE'); await p.see('Ready'); s.sim.script('LOAD_FILAMENT TOOL=6 FILAMENT=PLA'); await p.see('into tool 6'); s.sim.script('_LOAD_FILAMENT_ABORT'); await p.see('Ready');
});
process.exit(bad);
