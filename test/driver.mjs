// The test driver itself: a page that does not come leaves nothing behind
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { open, sleep, firstPage } from './drive.mjs';

// the browser that this test has started, and the profile that it was given
const ps = (...a) => { try { return execFileSync(...a).toString().trim(); } catch { return ''; } };
const child = () => { for (const pid of ps('pgrep', ['-P', String(process.pid)]).split('\n').filter(Boolean)) { const dir = /--user-data-dir=(\S+)/.exec(ps('ps', ['-ww', '-o', 'command=', '-p', pid]))?.[1]; if (dir) return { pid, dir }; } return null; };
let bad = 0, mine = null;
// a port that was free a moment ago, and where nobody answers
const port = await new Promise((r) => { const x = http.createServer().listen(0, '127.0.0.1', () => { const { port: n } = x.address(); x.close(() => r(n)); }); });
const look = setInterval(() => { mine ||= child(); }, 100);
let why = ''; try { await open('', `http://127.0.0.1:${port}/app/`, 1500); } catch (e) { why = e.message; }
clearInterval(look); await sleep(300);
const check = (ok, what) => { if (!ok) { bad = 1; console.log('FAILED', what); } };
check(/^Not seen: STOP/.test(why), `the first error is told, not: ${why}`);
check(!!mine, 'there was a browser');
check(mine && !existsSync(mine.dir), 'its profile is gone');
check(mine && !ps('pgrep', ['-f', mine.dir]), 'the browser is gone');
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
  const own = process.env.CHROME; process.env.CHROME = exe; const { open: openIt } = await import('./drive.mjs?stand-in'); if (own === undefined) delete process.env.CHROME; else process.env.CHROME = own;
  mine = null; const see = setInterval(() => { mine ||= child(); }, 100); at = Date.now(); no = ''; try { await openIt('', 'http://127.0.0.1:1/app/', 1500); } catch (e) { no = e.message; } clearInterval(see); const all = Date.now() - at; await sleep(300);
  check(/opened no page within 5 s/.test(no) && all < 9000, `a browser like that is given up, not after ${all} ms: ${no}`); check(!!mine, 'there was one'); check(mine && !existsSync(mine.dir), 'its profile is gone too'); check(mine && !ps('pgrep', ['-f', mine.dir]), 'and it is gone');
  s.closeAllConnections(); s.close(); rmSync(dir, { recursive: true, force: true }); if (bad === was) console.log('ok     177: a list of pages that never ends is given up in time, and leaves nothing'); }
process.exit(bad);
