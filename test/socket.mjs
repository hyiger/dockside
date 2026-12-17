// The client for the real Moonraker, against a websocket on this machine
import { open, sleep } from './drive.mjs';
import { serve } from './fake-moonraker.mjs';
const PORT = 7199; let bad = 0;
const test = async (name, query, fn, { before = () => {}, ...more } = {}) => { const s = serve(PORT, { speed: 4, ...more }); before(s.sim); const box = { s }; const p = await open(`printer=localhost:${PORT}&${query}`); try { await fn(p, box); if (p.problems.length) throw new Error(p.problems.join()); console.log('ok    ', name); } catch (e) { bad++; console.log('FAILED', name, '\n', e.message); } await p.close(); box.s.stop(); await sleep(200); };
await test('status over the websocket', '', async (p) => { await p.see('Galaxy Black'); await p.see('T3 in the head'); });
await test('look only: nothing is sent', '', async (p, { s }) => { let sent = 0; const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/script|print\.|stop|restart|post/.test(m)) sent++; return call(m, a); };
  await p.tap('Chamber light'); await p.see('set to look only'); await p.tap('OK'); await p.tap('STOP'); await p.tap('AGAIN'); await sleep(400); if (sent) throw new Error(sent + ' calls got through'); if (s.sim.o.webhooks.state !== 'ready') throw new Error('stopped'); });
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
process.exit(bad);
