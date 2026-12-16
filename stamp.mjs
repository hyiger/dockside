// Gives the files of the app a version number: node stamp.mjs
//
// The web server of the public page lets a browser keep every file for ten
// minutes.  After a change it would show old files, or old and new ones
// together.  So index.html asks for each file under a name that changes with
// what is in the files.  Run it after every change; "npm test" starts with
// node stamp.mjs --check, which fails if it was forgotten.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// What index.html has to be for the files that are in "app" now
export function stamped(app) {
  const files = readdirSync(app, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(js|css)$/.test(f.name))
    .map((f) => relative(app, join(f.parentPath ?? f.path, f.name)).split(sep).join('/')).sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f + '\0').update(readFileSync(join(app, f))).update('\0');
  const v = hash.digest('hex').slice(0, 10), old = readFileSync(join(app, 'index.html'), 'utf8');
  const map = JSON.stringify({ imports: Object.fromEntries(files.filter((f) => f.endsWith('.js') && f !== 'app.js').map((f) => [`./${f}`, `./${f}?v=${v}`])) }, null, 1);
  const put = (text, re, by) => { if (!re.test(text)) throw new Error(`index.html has no ${re}`); return text.replace(re, () => by); };
  let html = put(old, /href="style\.css[^"]*"/, `href="style.css?v=${v}"`);
  html = put(html, /<script type="importmap">[^]*?<\/script>/, `<script type="importmap">${map}</script>`);
  html = put(html, /src="app\.js[^"]*"/, `src="app.js?v=${v}"`);
  return { v, html, same: html === old };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = join(dirname(fileURLToPath(import.meta.url)), 'app'), { v, html, same } = stamped(app);
  if (process.argv.includes('--check')) { if (!same) { console.error('The files have changed since the last version number: run "node stamp.mjs"'); process.exit(1); } }
  else { writeFileSync(join(app, 'index.html'), html); console.log(`Version ${v}${same ? ', as before' : ''}`); }
}
