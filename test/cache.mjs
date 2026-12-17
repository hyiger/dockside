// The public page lets a browser keep its files for ten minutes.  A change
// has to show all the same when the page is loaded again.
import http from 'node:http';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './drive.mjs';
import { stamped } from '../stamp.mjs';

const dir = mkdtempSync(join(tmpdir(), 'dockside-app-')), app = join(dir, 'app');
cpSync(join(dirname(dirname(fileURLToPath(import.meta.url))), 'app'), app, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.otf': 'font/otf' };
const drop = {};
const server = http.createServer((q, r) => {
  let f = new URL(q.url, 'http://x').pathname; if (f.endsWith('/')) f += 'index.html';
  // a file that does not arrive, so many times
  const lost = Object.keys(drop).find((x) => f.endsWith(x) && drop[x] > 0); if (lost) { drop[lost]--; return q.socket.destroy(); }
  try { const body = readFileSync(join(dir, f)); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' }); r.end(body); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const change = (f, a, b) => { const t = readFileSync(join(app, f), 'utf8'); if (!t.includes(a)) throw new Error(`${f} has no ${a}`); writeFileSync(join(app, f), t.replace(a, b)); };
const p = await open('', `http://127.0.0.1:${server.address().port}/app/`);
let bad = 0;
try {
  const bare = await p.js(`performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/\\.(js|css)$/.test(n))`);
  if (bare.length) throw new Error('Without a version number: ' + bare.join(', '));
  change('app.js', "'files', 'Files'", "'files', 'Changed A'"); change('screens/home.js', 'Print a file', 'Changed B'); change('style.css', '--acc:#6fd0e0', '--acc:#010203');
  if (!process.argv.includes('--unstamped')) writeFileSync(join(app, 'index.html'), stamped(app).html);
  await p.reload(); await p.see('STOP'); await p.see('Ready'); await p.see('Changed A', 3000); await p.see('Changed B', 3000);
  const acc = await p.js(`getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()`); if (acc !== '#010203') throw new Error('The old look: ' + acc);
  if (p.problems.length) throw new Error(p.problems.join('\n'));
  console.log('ok     a change shows when the page is loaded again');
  const turn = async (what, files) => { change('app.js', '// Dockside', '// Dockside, ' + what); writeFileSync(join(app, 'index.html'), stamped(app).html); Object.assign(drop, files); await p.js('window.old=true'); await p.reload().catch(() => {}); const end = Date.now() + 20000; for (;;) { if (await p.js(`!window.old&&!!window.dockside&&document.getElementById('screen').innerText.includes('Ready')&&getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()==='#010203'`).catch(() => false)) break; if (Date.now() > end) throw new Error(what + ': still not there'); await new Promise((r) => setTimeout(r, 100)); } if (Object.values(drop).some((n) => n > 0)) throw new Error(what + ': never asked for'); };
  // (the browser itself asks a second time for a file whose connection broke)
  await turn('a part of it', { 'charts.js': 4 }); await turn('its beginning', { 'app.js': 4 }); await turn('the printer', { 'sim/calibrations.js': 4 }); await turn('its look', { 'style.css': 4 });
  if (await p.js('sessionStorage.tries') !== undefined) throw new Error('It still counts');
  change('app.js', '// Dockside', '// Dockside, again'); writeFileSync(join(app, 'index.html'), stamped(app).html); drop['charts.js'] = 99; await p.reload(); await p.see('did not load completely', 25000); await p.shot('unread'); drop['charts.js'] = 0; await p.see('Ready', 25000);
  console.log('ok     a file that does not arrive: the page loads again by itself');
} catch (e) { bad = 1; console.log('FAILED a change shows when the page is loaded again\n', e.message); }
await p.close(); server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true });
process.exit(bad);
