// Static server for the prototype: node serve.mjs [port]
// Serves this folder for this computer only, and never lets the browser cache.
// (The address it prints has the number: Moonraker refuses a page from "localhost".)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 8127);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.otf': 'font/otf', '.json': 'application/json' };

http.createServer(async (req, res) => {
  try {
    // (in here, too: an address that can't be read, as "/100%" or "//", is one more file that isn't there)
    // (one slash at the start: with two, normalize on Windows takes it for the name of a computer and leaves ".." in)
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^[\\/]+/, '/'));
    // (normalize gives "\" on Windows)
    if (/[\\/]$/.test(path)) path += 'index.html';
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': (types[extname(path)] || 'application/octet-stream') + '; charset=utf-8',
      'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/app/`));
