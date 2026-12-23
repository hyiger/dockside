// The test driver itself: a page that does not come leaves nothing behind
import { existsSync } from 'node:fs';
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
process.exit(bad);
