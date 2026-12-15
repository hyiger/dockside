// The client for the real Moonraker, against a websocket on this machine
import { open, sleep } from './drive.mjs';
import { serve } from './fake-moonraker.mjs';
const PORT = 7199; let bad = 0;
const test = async (name, query, fn) => { const s = serve(PORT, { speed: 4 }); const box = { s }; const p = await open(`printer=localhost:${PORT}&${query}`); try { await fn(p, box); if (p.problems.length) throw new Error(p.problems.join()); console.log('ok    ', name); } catch (e) { bad++; console.log('FAILED', name, '\n', e.message); } await p.close(); box.s.stop(); await sleep(200); };
await test('status over the websocket', '', async (p) => { await p.see('Galaxy Black'); await p.see('T3 in the head'); });
await test('look only: nothing is sent', '', async (p, { s }) => { let sent = 0; const call = s.sim.call.bind(s.sim); s.sim.call = (m, a) => { if (/script|print\.|stop|restart|post/.test(m)) sent++; return call(m, a); };
  await p.tap('Chamber light'); await p.see('set to look only'); await p.tap('OK'); await p.tap('STOP'); await p.tap('AGAIN'); await sleep(400); if (sent) throw new Error(sent + ' calls got through'); if (s.sim.o.webhooks.state !== 'ready') throw new Error('stopped'); });
await test('a load and a refusal, allowed to act', 'control=1', async (p) => { await p.tap('6 Empty'); await p.tap('Load'); await p.tap('Teal'); await p.tap('Load tool 6'); await p.see('Push the filament'); await sleep(250); await p.see('Filament seen'); await p.tap('Continue'); await p.see('Did filament'); await p.tap('Yes'); await p.see('Tool 6 is loaded'); });
await test('connects again by itself', 'control=1', async (p, box) => { await p.see('Ready'); box.s.stop(); await p.see('No connection'); await sleep(2500); box.s = serve(PORT, { speed: 4 }); await p.see('Galaxy Black'); await p.gone('No connection'); });
process.exit(bad);
