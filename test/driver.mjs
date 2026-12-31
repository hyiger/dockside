// The test driver itself: a page that does not come leaves nothing behind
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { connect } from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { open, sleep, firstPage, browsers } from './drive.mjs';

// The browser that a test has started, and the profile that it was given, is what the driver says as soon as it opens one.
// (pgrep and ps were asked for it.  Where one of them is refused, as in a sandbox, there was "no browser", and none was left either)
const runs = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
let bad = 0;
// a port that was free a moment ago, and where nobody answers
const port = await new Promise((r) => { const x = http.createServer().listen(0, '127.0.0.1', () => { const { port: n } = x.address(); x.close(() => r(n)); }); });
let why = ''; const opens = open('', `http://127.0.0.1:${port}/app/`, 1500), [mine] = browsers();
try { await opens; } catch (e) { why = e.message; }
await sleep(300);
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
  at = Date.now(); no = ''; const it = openIt('', 'http://127.0.0.1:1/app/', 1500), [one] = open2(); try { await it; } catch (e) { no = e.message; } const all = Date.now() - at; await sleep(300);
  check(/opened no page within 5 s/.test(no) && all >= 14000 && all < 21000, `a browser like that is given up after three tries, not after ${all} ms: ${no}`); check(!open2().length, 'none of them is left'); check(!!one?.pid, 'there was one'); check(one && !existsSync(one.dir), 'its profile is gone too'); check(!one?.pid || !runs(one.pid), 'and it is gone');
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
process.exit(bad ? 1 : 0);
