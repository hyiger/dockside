// All the tests: every suite is started, whatever the one before it did, and at the end there is a line for each of them.
//   npm test                              all of them, one after the other (with "node serve.mjs" in another window)
//   node test/all.mjs rules socket        these
//   PARTS=4 npm test                      the long ones in four parts side by side, each with ports of its own
//   PART=2/8 node test/all.mjs run        the second eighth of one: the other seven are for other computers (.github/workflows)
// It ends with 0 when all that was asked for has run and passed.  What is noted about the layout is no failed test, and is not
// passed either: somebody has to look at it.
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PAGE } from './drive.mjs';   // (which also lets a Ctrl-C end this in the usual way)

// page: it needs the server.  long: it can be done in parts
const js = (file, more) => ({ cmd: ['node', '--experimental-websocket', file], ...more });
export const SUITES = {
  stamp: { cmd: ['node', 'stamp.mjs', '--check'] },
  rules: js('test/rules.mjs'),
  driver: js('test/driver.mjs'),
  run: js('test/run.mjs', { page: true, long: true }),
  order: js('test/order.mjs', { page: true, long: true }),
  socket: js('test/socket.mjs', { page: true, long: true }),
  cache: js('test/cache.mjs'),
  kiosk: { cmd: ['python3', 'pi/test_kiosk.py'] },
};

const root = dirname(dirname(fileURLToPath(import.meta.url))), going = new Set();
process.on('exit', () => { for (const c of going) c.kill(); });
const start = ({ cmd: [exe, ...args] }, i, n) => new Promise((done) => {
  const env = n > 1 ? { ...process.env, PART: `${i + 1}/${n}`, PORTS: +(process.env.PORTS || 0) + 100 * i } : process.env;
  const c = spawn(exe === 'node' ? process.execPath : exe, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] }); going.add(c);
  // (of several at once each test is shown as a whole: with the next one, or at the end)
  let out = '', rest = ''; const show = (t) => { const all = (rest + t).split(/^(?=(?:ok|FAILED) )/m); rest = n > 1 ? all.pop() : ''; process.stdout.write(all.join('')); };
  for (const from of [c.stdout, c.stderr]) from.setEncoding('utf8').on('data', (t) => { out += t; show(t); });
  c.once('error', (e) => { going.delete(c); done({ why: e.code === 'ENOENT' ? `there is no ${exe} on this computer` : e.message, out }); });
  c.once('close', (code, signal) => { going.delete(c); process.stdout.write(rest); done({ code: code ?? signal, out }); });
});

// A test that failed, by its line.  (Python's unittest has "FAIL: " or "ERROR: " for each, and closes with "FAILED (failures=3)", which is none)
const LOST = /^(?:FAILED (?!\([\w ]+=\d)|(?:FAIL|ERROR): \w+ \().*/gm;
const there = (url) => fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
const long = (ms) => (ms < 90000 ? `${Math.ceil(ms / 1000)} s` : `${Math.round(ms / 60000)} min`);
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

// Which: { name: suite }.  Says what it found, and gives back the number to end with
export async function all(suites, parts = 1) {
  const lines = [], found = []; let well = true;
  for (const [name, suite] of Object.entries(suites)) {
    const at = Date.now(), n = suite.long ? parts : 1, line = (how, what = '') => { if (how !== 'passed') well = false; lines.push(`${how.padEnd(9)}${name.padEnd(8)}${what}`); };
    console.log(`\n=== ${name}: ${suite.cmd.join(' ')}${n > 1 ? `, in ${n} parts` : ''}`);
    // (asked each time: it can end in the middle, and each test would wait for it)
    if (suite.page && !(await there(PAGE))) { line('not run', `there is no page at ${PAGE}. Start it in another window: node serve.mjs`); continue; }
    const r = await Promise.all(Array.from({ length: n }, (_, i) => start(suite, i, n))), no = r.find((x) => x.why); if (no) { line('not run', no.why); continue; }
    const failed = r.flatMap((x) => x.out.match(LOST) || []), look = r.flatMap((x) => x.out.match(/\nLook at:\n((?: {2}.*\n)+)/)?.[1].trimEnd().split('\n') || []), codes = r.map((x) => x.code).filter((x) => x !== 0);
    const took = long(Date.now() - at), note = look.length ? `${count(look.length, 'note')} about the layout` : '';
    found.push(...failed.map((x) => `${name}: ${x}`), ...look.map((x) => `${name}: look at${x}`));
    if (!codes.length) line('passed', took); else if (note && !failed.length) line('look at', `no test failed, ${note}, ${took}`);
    else line('failed', `${failed.length ? count(failed.length, 'failure') : `it ended with ${codes.join(', ')}`}${note && `, and ${note}`}, ${took}`);
  }
  console.log(`\n===\n${found.length ? `${found.join('\n')}\n\n` : ''}${lines.join('\n')}`);
  return well ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = process.argv.slice(2), odd = names.find((x) => !Object.hasOwn(SUITES, x)); if (odd) { console.log(`There is no ${odd}.  There are: ${Object.keys(SUITES).join(', ')}`); process.exit(1); }
  // (in no parts at all nothing would start, and nothing would fail)
  const parts = process.env.PARTS || '1'; if (!/^[1-9]\d*$/.test(parts)) { console.log(`PARTS=${parts} is no number of parts: it is 4, for example`); process.exit(1); }
  process.exit(await all(names.length ? Object.fromEntries(names.map((x) => [x, SUITES[x]])) : SUITES, +parts));
}
