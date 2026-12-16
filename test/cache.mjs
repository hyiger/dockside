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
const server = http.createServer((q, r) => {
  let f = new URL(q.url, 'http://x').pathname; if (f.endsWith('/')) f += 'index.html';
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
} catch (e) { bad = 1; console.log('FAILED a change shows when the page is loaded again\n', e.message); }
await p.close(); server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true });
process.exit(bad);
