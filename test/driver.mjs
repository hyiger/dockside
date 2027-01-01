// The test driver itself: a page that does not come leaves nothing behind, and no test is left out without a word
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { open, sleep, firstPage, browsers } from './drive.mjs';
import { SUITES } from './all.mjs';

// The browser that a test has started, and the profile that it was given, is what the driver says as soon as it opens one.
// (pgrep and ps were asked for it.  Where one of them is refused, as in a sandbox, there was "no browser", and none was left either)
const runs = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
let bad = 0;
// a port that was free a moment ago, and where nobody answers
const port = await new Promise((r) => { const x = http.createServer().listen(0, '127.0.0.1', () => { const { port: n } = x.address(); x.close(() => r(n)); }); });
let why = ''; const opens = open('', `http://127.0.0.1:${port}/app/`, 1500), [mine] = browsers();
try { await opens; } catch (e) { why = e.message; }
await sleep(300); for (let i = 0; i < 40 && mine && existsSync(mine.dir); i++) await sleep(100);   // (see wiped in drive.mjs)
const check = (ok, what) => { if (!ok) { bad++; console.log('FAILED', what); } };
check(/^Not seen: STOP/.test(why), `the first error is told, not: ${why}`);
check(!!mine?.pid, `there was a browser, not: ${why}`);
check(mine && !existsSync(mine.dir), 'its profile is gone');
check(!mine?.pid || !runs(mine.pid), 'the browser is gone'); check(!browsers().length, 'and the driver has none left');
if (!bad) console.log('ok     53: a page that does not come leaves no browser and no profile');
// 144: the browser answers before its page is there, and one whose page never comes
{ let asked = 0, from = 3; const s = http.createServer((q, r) => r.end(JSON.stringify(++asked < from ? [] : [{ type: 'page' }, { type: 'page', webSocketDebuggerUrl: 'ws://x' }]))); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const host = `127.0.0.1:${s.address().port}`, was = bad;
  check((await firstPage(host)).webSocketDebuggerUrl === 'ws://x' && asked === 3, 'the page is waited for'); from = Infinity; const at = Date.now(); let no = ''; try { await firstPage(host, 400); } catch (e) { no = e.message; }
  check(/opened no page/.test(no) && Date.now() - at < 2000, `a page that never comes ends the wait, not: ${no}`); s.close(); if (bad === was) console.log('ok     144: the first page of the browser is waited for, and not for ever'); }
// 177: a list of pages that begins and never ends, alone and with a browser that has it
{ const was = bad, cut = []; const s = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.flushHeaders(); r.on('close', () => cut.push(Date.now())); }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const host = `127.0.0.1:${s.address().port}`;
  let at = Date.now(), no = ''; try { await firstPage(host, 400); } catch (e) { no = e.message; } const took = Date.now() - at; await sleep(100);
  check(/opened no page within 0.4 s/.test(no) && took >= 390 && took < 1200, `it ends in its time, not after ${took} ms: ${no}`); check(cut.length === 1, 'the question is taken back');
  // (a stand-in for the browser: it says where it is, and stays)
  const dir = mkdtempSync(join(tmpdir(), 'stand-in-')), exe = join(dir, 'browser'); writeFileSync(exe, `#!/usr/bin/env node\nconsole.error('DevTools listening on ws://${host}/x'); setInterval(() => {}, 1000);\n`, { mode: 0o755 });
  const own = process.env.CHROME; process.env.CHROME = exe; const { open: openIt, browsers: open2 } = await import('./drive.mjs?stand-in'); if (own === undefined) delete process.env.CHROME; else process.env.CHROME = own;
  at = Date.now(); no = ''; const it = openIt('', 'http://127.0.0.1:1/app/', 1500, 30000, 1000), [one] = open2(); try { await it; } catch (e) { no = e.message; } const all = Date.now() - at; await sleep(300);
  check(/opened no page within 9 s/.test(no) && all >= 12900 && all < 21000, `a browser like that is given up after three tries, each with more time (1, 3 and 9 s), not after ${all} ms: ${no}`); check(!open2().length, 'none of them is left'); check(!!one?.pid, 'there was one'); check(one && !existsSync(one.dir), 'its profile is gone too'); check(!one?.pid || !runs(one.pid), 'and it is gone');
  s.closeAllConnections(); s.close(); rmSync(dir, { recursive: true, force: true }); if (bad === was) console.log('ok     177: a list of pages that never ends is given up in time, and leaves nothing'); }
// A browser that says nothing at all when it starts: another one gets a try, twice, and then that is said.  Nothing of them is left
{ const was = bad, dir = mkdtempSync(join(tmpdir(), 'stand-in-')), exe = join(dir, 'browser'), log = join(dir, 'pids'), own = process.env.CHROME, real = own || (await import('./drive.mjs')).CHROME;
  // (silent: so many of them.  The one after that is the real one)
  const stand = async (silent) => { writeFileSync(log, ''); writeFileSync(exe, `#!/usr/bin/env node\nconst fs = require('fs'); fs.appendFileSync(${JSON.stringify(log)}, process.pid + '\\n');
if (fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').length <= ${silent}) setInterval(() => {}, 1000);
else { const c = require('child_process').spawn(${JSON.stringify(real)}, process.argv.slice(2), { stdio: 'inherit' }); c.on('exit', () => process.exit()); process.on('SIGTERM', () => c.kill()); }\n`, { mode: 0o755 });
    process.env.CHROME = exe; const m = await import(`./drive.mjs?silent-${silent}`); if (own === undefined) delete process.env.CHROME; else process.env.CHROME = own; return m; };
  const pids = () => readFileSync(log, 'utf8').trim().split('\n').map(Number), page = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<div id=screen>STOP<p>Ready</div>'); }); await new Promise((r) => page.listen(0, '127.0.0.1', r));
  let m = await stand(Infinity), no = '', at = Date.now(); try { await m.open('', 'http://127.0.0.1:1/app/', 1500, 1000); } catch (e) { no = e.message; } await sleep(300);
  check(/didn’t say where it is within 1 s/.test(no) && Date.now() - at < 9000, `given up in time, not after ${Date.now() - at} ms: ${no}`); check(pids().length === 3, `three tries, not ${pids().length}`); check(!pids().some(runs) && !m.browsers().length, 'none of them is left');
  m = await stand(1); no = ''; try { const p = await m.open('', `http://127.0.0.1:${page.address().port}/`, 9000, 5000); check(/STOP/.test(await p.text()), 'the page of the second one'); await p.close(); } catch (e) { no = e.message; } check(!no, `the second one works: ${no}`); check(pids().length === 2 && !pids().some(runs), 'two of them, and both are gone');
  page.closeAllConnections(); page.close(); rmSync(dir, { recursive: true, force: true }); if (bad === was) console.log('ok     a browser that says nothing when it starts is given up in time, and another one gets a try'); }
// 417: the server of the pages goes on when it is asked for an address that nobody can read.  (Written to the socket as it is: nothing tidies the address on the way)
{ const was = bad, at = await new Promise((r) => { const x = http.createServer().listen(0, '127.0.0.1', () => { const { port: n } = x.address(); x.close(() => r(n)); }); });
  const s = spawn(process.execPath, [fileURLToPath(new URL('../serve.mjs', import.meta.url)), String(at)], { stdio: ['ignore', 'pipe', 'pipe'] }), over = new Promise((r) => s.once('exit', r)); process.on('exit', () => s.kill()); let said = ''; for (const o of [s.stdout, s.stderr]) o.on('data', (d) => { said += d; });
  for (const end = Date.now() + 20000; !said.includes(`:${at}/app/`) && s.exitCode === null && Date.now() < end;) await sleep(50);
  const ask = (path) => new Promise((r) => { let t = ''; const k = connect(at, '127.0.0.1', () => k.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`)); k.setTimeout(9000, () => k.destroy()); k.on('data', (d) => { t += d; }); k.on('error', () => {}); k.on('close', () => r(/^HTTP\/1\.1 (\d+)/.exec(t)?.[1] || 'no answer')); });
  for (const path of ['/app/', '/app/app.js', '/app/?x=%']) check(await ask(path) === '200', `${path} is there`);
  for (const path of ['/app/nothing-here.png', '/app/100%25.png', '/%', '/app/100%.png', '/app/%E0', '//']) { const a = await ask(path); check(a === '404', `${path} is not found: ${a}`); check(await ask('/app/') === '200', `after ${path} the page is still there`); }
  check(s.exitCode === null, `the server goes on: ${said.trim().slice(0, 300)}`); s.kill(); await over; if (bad === was) console.log('ok     417: an address that nobody can read does not end the server of the pages'); }

// Whether the tests that somebody asks for are run at all.  (No page is opened for this: a test that is another part's is there, and isn't run)
const says = (args, env = {}) => new Promise((r) => { let out = ''; const c = spawn(process.execPath, args, { cwd: new URL('..', import.meta.url), env: { ...process.env, PART: '', PRINTER: '', ...env }, timeout: 40000 }); for (const from of [c.stdout, c.stderr]) from.on('data', (d) => { out += d; }); c.once('close', (code) => r({ code, out })); });
{ const was = bad, run = 'test/run.mjs', socket = 'test/socket.mjs', other = { PART: '2/2' }, one = { [run]: '232: no print starts while the head may', [socket]: 'status over the websocket' };
  const is = async (what, code, re, args, env) => { const r = await says(args, env); check(r.code === code && re.test(r.out), `${what}: ${r.code}, ${r.out.trim() || 'not a word'}`); };
  for (const file of [run, socket]) {
    await is(`${file} with a name that no test has`, 1, /^\s*No test of test\/\w+\.mjs has "no such test" in its name[^\n]*\s*$/, [file, 'no such test']);
    await is(`${file} with one more`, 1, /^\s*No test of test\/\w+\.mjs has "no such test" in its name[^\n]*\s*$/, [file, one[file], 'no such test'], other);
    await is(`${file}: the control`, 0, /^$/, [file, one[file]], { ...other, PRINTER: 'fan' });
  }
  await is('a printer that is not there', 1, /^There is no PRINTER=fam\. +There are: 414, 415, next, needs, asks, fan, back, /, [run, one[run]], { ...other, PRINTER: 'fam' });
  // (?port=old is for the tests that name it: the others go by numbers that it doesn't have)
  await is('the one that only some tests are about', 1, /^There is no PRINTER=old\. /, [run, one[run]], { ...other, PRINTER: 'old' });
  await is('... for the order of events', 1, /^There is no --fam\./, ['test/order.mjs', '1'], { PRINTER: 'fam' }); await is('a word for it that is no seed', 1, /^There is no a push\./, ['test/order.mjs', 'a push']);
  // (in -1 parts no suite would start, and none would have failed.  Part 1.5 of 2 has no test)
  for (const n of ['-1', '0', '1.5', 'four']) await is(`${n} parts`, 1, new RegExp(`^PARTS=${n} is no number of parts: `), ['test/all.mjs', 'stamp'], { PARTS: n });
  await is('the control: two', 0, /^passed +stamp /m, ['test/all.mjs', 'stamp'], { PARTS: '2' });
  for (const n of ['1.5/2', '0/2', '3/2', '1/x']) await is(`part ${n}`, 1, new RegExp(`^PART=${n} is no part: `), [run, one[run]], { PART: n });
  if (bad === was) console.log('ok     425: a test, a printer, a seed or a part that is not there is an error'); }
// The runner of all suites, with stand-ins for them: one that fails doesn't keep the next one from its turn, and each has its line
{ const was = bad, say = (words, code = 0) => ({ cmd: ['node', '-e', `console.log(${JSON.stringify(words)}); process.exitCode = ${code};`] }), NOTE = '\nLook at:\n  a-picture cut: some words';
  const all = (suites, parts = 1) => says(['--input-type=module', '-e', `import { all } from './test/all.mjs'; process.exit(await all(${JSON.stringify(suites)}, ${parts}));`], { DOCKSIDE: `http://127.0.0.1:${port}/app/` });
  const has = (r, what, ...res) => { for (const re of res) check(re.test(r.out), `${what}: ${re} in\n${r.out}`); };
  const first = say('ok     it runs'), last = say('ok     the last one runs'), middle = say('FAILED one test\n for a reason', 1), note = say(`ok     it runs\n${NOTE}`, 1);
  let r = await all({ first, middle, note, both: say(`FAILED another\n${NOTE}`, 1), cut: { cmd: ['node', '-e', `process.kill(process.pid, 'SIGTERM'); setTimeout(() => {}, 9000);`] }, gone: { cmd: ['no-such-program'] }, served: { ...first, page: true }, last });
  check(r.code === 1, `it ends with 1, not with ${r.code}`); check(/\n===\n[^]*\npassed +last +\d+ s\n$/.test(r.out), 'the last one has run, and the lines are the end of it');
  has(r, 'a line for each', /^passed +first +\d+ s$/m, /^failed +middle +1 failure, \d+ s$/m, /^look at +note +no test failed, 1 note about the layout, /m, /^failed +both +1 failure, and 1 note about the layout, /m, /^failed +cut +it ended with SIGTERM, /m, /^not run +gone +there is no no-such-program on this computer$/m, /^not run +served +there is no page at http:[^ ]+ Start it in another window: node serve\.mjs$/m, /^middle: FAILED one test/m, /^note: look at +a-picture cut: some words$/m);
  r = await all({ first, last }); check(r.code === 0, `all passed: 0, not ${r.code}`); r = await all({ note }); check(r.code === 1, 'a note alone is not passed'); r = await all({ gone: { cmd: ['no-such-program'] } }); check(r.code === 1, 'nor is one that was not run');
  // in parts: each has its own, and ports of its own, and one that fails is one of the suite
  const part = { long: true, cmd: ['node', '-e', `const { PART, PORTS } = process.env; console.log('ok     part ' + PART + ' at ' + PORTS); if (PART === '2/3') { console.log('FAILED in the second'); process.exitCode = 1; }`] };
  r = await all({ part, last }, 3); const at = +(process.env.PORTS || 0); check(r.code === 1, 'one part fails'); has(r, 'in parts', ...[0, 1, 2].map((i) => new RegExp(`^ok +part ${i + 1}/3 at ${at + 100 * i}$`, 'm')), /^failed +part +1 failure, /m, /^passed +last /m);
  // the program of the display is in Python, which has other words for it
  const three = 'import unittest, sys\nclass T(unittest.TestCase):\n def test_a(self): self.fail()\n def test_b(self): self.fail()\n def test_c(self): raise OSError\n def test_d(self): pass\nunittest.main(argv=["x"])';
  r = await all({ python: { cmd: ['python3', '-c', three] }, last }); check(r.code === 1, 'python: one that fails'); has(r, 'python: each by its name', /^failed +python +3 failures, \d+ s$/m, /^python: FAIL: test_a \(/m, /^python: FAIL: test_b \(/m, /^python: ERROR: test_c \(/m); check(!/^python: FAILED/m.test(r.out), 'python: and not its closing line');
  for (const x of ['stamp', 'rules', 'driver', 'run', 'order', 'socket', 'cache', 'kiosk']) check(SUITES[x], `${x} is one of the suites`);
  if (bad === was) console.log('ok     424: every suite is started, and at the end each has a line'); }
process.exit(bad ? 1 : 0);
