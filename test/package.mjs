// Whether the package of a release has all that the page needs:
//   node test/package.mjs <the unpacked folder>
// Starts the server of that folder and gets every file that is asked for, from app/index.html on.  Without a browser: what
// the page does is what the other tests are for, and they run with the same files.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, relative, resolve, sep } from 'node:path';

const dir = resolve(process.argv[2] || '.'), bad = [], got = new Map();
const port = await new Promise((r) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port: n } = x.address(); x.close(() => r(n)); }); });
const server = spawn(process.execPath, [join(dir, 'serve.mjs'), port], { stdio: ['ignore', 'pipe', 'inherit'] });
process.on('exit', () => server.kill());
await new Promise((r) => { server.stdout.once('data', r); server.once('exit', () => { console.log('FAILED the server does not start'); process.exit(1); }); });

const types = { html: /^text\/html/, js: /^text\/javascript/, css: /^text\/css/, svg: /^image\/svg/, otf: /^font\/otf/ };
let imports = {};
// (a module is asked for under the name that the import map of index.html gives it, with its version number)
const named = (url) => imports[url] || url;
async function get(url, by) {
  if (got.has(url)) return;
  got.set(url, by);
  const r = await fetch(url), text = await r.text(), path = new URL(url).pathname, kind = path.endsWith('/') ? 'html' : path.split('.').pop();
  if (!r.ok || !text) return void bad.push(`${url}: ${r.status}, asked for by ${by}`);
  if (!types[kind]?.test(r.headers.get('content-type'))) bad.push(`${url} comes as ${r.headers.get('content-type')}`);
  const asks = new Set(), add = (re, map = (x) => x) => { for (const m of text.matchAll(re)) asks.add(map(new URL(m[1], url).href)); };
  if (kind === 'html') {
    const map = /<script type="importmap">([^]*?)<\/script>/.exec(text);
    if (map) imports = Object.fromEntries(Object.entries(JSON.parse(map[1]).imports).map(([k, v]) => [new URL(k, url).href, new URL(v, url).href]));
    add(/<link rel="stylesheet" href="([^"]+)"/g); add(/<script[^>]* src="([^"]+)"/g); add(/http-equiv="refresh" content="0; url=([^"]+)"/g);
  }
  if (kind === 'css') add(/url\(["']?(?!["']?data:)([^"')]+)/g);
  if (kind === 'js') {
    add(/(?:\bfrom |\bimport |\bimport\()'(\.[^']+)'/g, named);
    // (a picture in a text of the simulated printer: from the page, not from the module)
    for (const m of text.matchAll(/'([\w/-]+\.svg)'/g)) asks.add(new URL(m[1], new URL('/app/', url)).href);
  }
  for (const x of asks) await get(x, path);
}
await get(`http://127.0.0.1:${port}/`, 'whoever opens it');
if (got.size < 40) bad.push(`only ${got.size} files were asked for`);

// What is in app/ and nobody asks for: shown, no failure
const asked = new Set([...got.keys()].map((u) => new URL(u).pathname));
const rest = readdirSync(join(dir, 'app'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => `/${relative(dir, join(f.parentPath ?? f.path, f.name)).split(sep).join('/')}`).filter((f) => !asked.has(f) && f !== '/app/index.html');
console.log(bad.length ? `FAILED ${bad.join('\nFAILED ')}` : `ok     ${got.size} files of the page came`);
if (rest.length) console.log(`       not asked for: ${rest.join(' ')}`);
process.exit(bad.length ? 1 : 0);
