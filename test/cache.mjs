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
  // 367: what About shows is another version after any change
  const version = () => p.js(`(async()=>{dockside.set({sheet:{k:'about'}});await new Promise((r)=>setTimeout(r,300));const it=document.querySelector('.ver dd').innerText;dockside.set({sheet:null});return it})()`), first = await version();
  change('app.js', "'files', 'Files'", "'files', 'Changed A'"); change('screens/home.js', 'Print a file', 'Changed B'); change('style.css', '--acc:#6fd0e0', '--acc:#010203');
  if (!process.argv.includes('--unstamped')) writeFileSync(join(app, 'index.html'), stamped(app).html);
  await p.reload(); await p.see('STOP'); await p.see('Ready'); await p.see('Changed A', 3000); await p.see('Changed B', 3000);
  const acc = await p.js(`getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()`); if (acc !== '#010203') throw new Error('The old look: ' + acc);
  const second = await version(); if (first === second || !second.endsWith(` (${stamped(app).v})`)) throw new Error(`The version is ${second}, and was ${first}`);
  if (p.problems.length) throw new Error(p.problems.join('\n'));
  console.log('ok     a change shows when the page is loaded again');
  const turn = async (what, files) => { change('app.js', '// Dockside', '// Dockside, ' + what); writeFileSync(join(app, 'index.html'), stamped(app).html); Object.assign(drop, files); await p.js('window.old=true'); await p.reload().catch(() => {}); const end = Date.now() + 20000; for (;;) { if (await p.js(`!window.old&&!!window.dockside&&document.getElementById('screen').innerText.includes('Ready')&&getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()==='#010203'`).catch(() => false)) break; if (Date.now() > end) throw new Error(what + ': still not there'); await new Promise((r) => setTimeout(r, 100)); } if (Object.values(drop).some((n) => n > 0)) throw new Error(what + ': never asked for'); };
  // (the browser itself asks a second time for a file whose connection broke)
  await turn('a part of it', { 'charts.js': 4 }); await turn('its beginning', { 'app.js': 4 }); await turn('the printer', { 'sim/calibrations.js': 4 }); await turn('its look', { 'style.css': 4 });
  if (await p.js('sessionStorage.tries') !== undefined) throw new Error('It still counts');
  change('app.js', '// Dockside', '// Dockside, again'); writeFileSync(join(app, 'index.html'), stamped(app).html); drop['charts.js'] = 99; await p.reload();
  // (nothing of the app is there: the message brings its own look, and is as large as the window allows.  Each size
  // is loaded anew, as nothing fits the page into a window that is changed afterwards)
  const said = async (what) => { const end = Date.now() + 30000; for (;;) { const x = await p.js(`(()=>{const d=document.getElementById('unread'),q=d?.querySelector('p');if(!q)return null;const r=q.getBoundingClientRect(),w=r.width/q.offsetWidth;return{text:q.innerText,role:d.getAttribute('role'),wide:r.width,left:r.left,right:innerWidth-r.right,top:r.top,bottom:innerHeight-r.bottom,px:parseFloat(getComputedStyle(q).fontSize)*w,all:d.getBoundingClientRect().width===innerWidth}})()`).catch(() => null); if (x) {
    if (!/didn’t load completely/.test(x.text) || x.role !== 'alert' || !x.all) throw new Error(`${what}: ${JSON.stringify(x)}`); if (x.px < 19.9 || x.left < 8 || x.right < 8 || x.top < 0 || x.bottom < 0 || Math.abs(x.left - x.right) > 2) throw new Error(`${what}, not to be read: ${JSON.stringify(x)}`); if (x.wide < Math.min(300, await p.js('innerWidth') - 60)) throw new Error(`${what}, narrow: ${JSON.stringify(x)}`); return; } if (Date.now() > end) throw new Error(what + ': nothing is said'); await new Promise((f) => setTimeout(f, 60)); } };
  for (const [w, h, touch] of [[1280, 720, false], [390, 844, true], [844, 390, true]]) { await p.size(w, h, touch, 'any'); await p.reload().catch(() => {}); await said(`${w} x ${h}`); await p.shot(`unread-${w}`).catch(() => {}); }
  // ... also when it is the style sheet that is missing
  change('app.js', '// Dockside', '// Dockside, bare'); writeFileSync(join(app, 'index.html'), stamped(app).html); drop['charts.js'] = 0; drop['style.css'] = 99; await p.reload().catch(() => {}); await said('without the style sheet'); await p.size(1280, 720, false);
  // (the app itself is there then, and STOP on it can be pressed)
  for (const end = Date.now() + 25000, at = `(()=>{const d=document.getElementById('unread'),b=document.querySelector('#screen [data-act="estop"]');if(!d||!b||!window.dockside)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [b.contains(x),d.getBoundingClientRect().top>innerHeight/2]})()`;;) { const x = await p.js(at).catch(() => null); if (x) { if (!x[0] || !x[1]) throw new Error(`STOP under the message: ${x}`); break; } if (Date.now() > end) throw new Error('No STOP without the style sheet'); await new Promise((f) => setTimeout(f, 60)); }
  await p.shot('unread-bare').catch(() => {});
  drop['style.css'] = 0; for (const end = Date.now() + 25000; !(await p.js(`!document.getElementById('unread')&&!!window.dockside&&getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()==='#010203'`).catch(() => false));) { if (Date.now() > end) throw new Error('It still says so'); await new Promise((f) => setTimeout(f, 100)); } await p.see('Ready');
  console.log('ok     a file that does not arrive: the page loads again by itself');
} catch (e) { bad = 1; console.log('FAILED a change shows when the page is loaded again\n', e.message); }
await p.close(); server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true });
process.exit(bad);
