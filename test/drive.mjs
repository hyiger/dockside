// Presses the screen in a headless Chrome, as a finger does.
//   node --experimental-websocket test/run.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
// The browser of the tests: the one that CHROME names; else a Chrome for Testing in .browser/ of
// this folder, if somebody has put one there; else the Chrome that is installed.  A browser of their
// own leaves the Chrome alone that somebody works with: while a test runs with that one, its icon
// in the Dock brings up the copy without a window.
const OWN = join(here, '.browser', 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
export const CHROME = process.env.CHROME || (existsSync(OWN) ? OWN : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
// The page that is tested: that of serve.mjs, if no other one is named
export const PAGE = process.env.DOCKSIDE || 'http://localhost:8127/app/';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// (after a drag Chromium on Linux takes no tap for a moment, whatever is on the page: docs/TEST_PLAN.md, "On Linux")
const AFTER_DRAG = process.platform === 'linux' ? 1000 : 250;
// Several runs at the same time, on one computer: each has ports of its own (PORTS=100 adds that to every one), and takes
// its part of the tests (PART=2/8: every eighth, from the second one on)
export const PORT = (n) => n + +(process.env.PORTS || 0);
const [nth, of] = (process.env.PART || '1/1').split('/').map(Number); let count = 0;
if (!(Number.isInteger(nth) && Number.isInteger(of) && nth >= 1 && nth <= of)) { console.error(`PART=${process.env.PART} is no part: it is 2/8, for example`); process.exit(1); }
export const myPart = () => count++ % of === nth - 1;
// Which tests: those that have one of these words in their name (none: all), and of them this part.  A word that no test has is a
// mistake, and not a run without a failure: whoever gave it thinks that it was tried.  (Another part can have that test: it is there)
export function chosen(words) {
  const left = new Set(words), it = { ran: 0,
    mine: (name) => { const by = words.filter((x) => name.includes(x)); for (const x of by) left.delete(x); const yes = (!words.length || by.length > 0) && myPart(); if (yes) it.ran++; return yes; },
    unknown: (file, more = '') => { for (const x of left) console.log(`\nNo test of ${file} has "${x}" in its name${more}`); return left.size; } };
  return it;
}
// The versions of the simulated printer that all tests can be run with (PRINTER=, and --fan of order.mjs), as the app has them (?port=, in
// app.js).  One that it doesn't know is the one without them, and nobody would see that.  ?port=old is only for the tests that name it: its
// safety check knows prints of a file alone, and its questions have no numbers
export const PRINTERS = ['414', '415', 'next', 'needs', 'asks', 'fan'];

// Words that stand out at the left or right of the box they are in: a button, or what has a ground or a border of its own, or cuts what is
// beside it, and every box around that.  (nothing here is meant to be scrolled sideways; what ends with "…" is all right)
export const BESIDE = `(()=>{const out=[],box=(a,c)=>/^(BUTTON|LI)$/.test(a.tagName)||c.backgroundColor!=='rgba(0, 0, 0, 0)'||parseFloat(c.borderLeftWidth)>0||/hidden|clip|auto|scroll/.test(c.overflowX);
  for(const e of document.querySelectorAll('#screen *')){if(e.closest('svg'))continue;for(const n of e.childNodes){if(n.nodeType!==3||!n.data.trim())continue;const g=document.createRange();g.selectNodeContents(n);
    for(const t of g.getClientRects())if(t.width&&t.height)for(let a=e;a&&a.id!=='screen';a=a.parentElement){const c=getComputedStyle(a);if(/hidden|clip/.test(c.overflowX)&&c.textOverflow==='ellipsis')break;if(!box(a,c))continue;
      const q=a.getBoundingClientRect(),by=Math.max(t.right-q.right,q.left-t.left);if(by>1){out.push('beside its box by '+Math.round(by)+': '+n.data.trim().slice(0,40));break}}}}
  return out})()`;

// Each test has a browser and a profile of its own.  Both go with it, also
// when the page does not come, and when the tests end in the middle.
const left = new Set();
// (which are open now: for the test of this file)
export const browsers = () => [...left].map(({ chrome, dir }) => ({ pid: chrome.pid, dir }));
const gone = (chrome) => (chrome.exitCode !== null || chrome.signalCode !== null || !chrome.pid ? Promise.resolve() : new Promise((r) => { chrome.once('exit', r); setTimeout(() => { chrome.kill('SIGKILL'); setTimeout(r, 2000); }, 3000).unref(); chrome.kill(); }));
const wipe = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
// (a part of the browser can outlive it for a moment, on Linux, and makes the folder once more: so it is looked at again)
const wiped = new Set(), again = (dir) => { try { if (existsSync(dir)) wipe(dir); } catch { /* it still writes: the system clears it */ } };
process.on('exit', () => { for (const { chrome, dir } of left) { chrome.kill('SIGKILL'); again(dir); } wiped.forEach(again); });
for (const n of ['SIGINT', 'SIGTERM']) process.on(n, () => process.exit(1));

// A browser can stop while it starts, on a busy computer: it then says nothing, for good, and a run of all tests hung there for
// an hour (2026-12-27, twice).  That has nothing to do with the test, so another one gets a try.  start: how long it has
// (first: for its first page, and each further one three times as long.  One that is only slow comes then, and isn't ended each time)
export async function open(query, base = PAGE, ms = 15000, start = 30000, first = 5000) {
  for (let tries = 2; ; tries--, first *= 3) try { return await openOne(query, base, ms, start, first); }
  catch (e) { if (!e.silent || !tries) throw e; console.warn(`${e.message}. Trying another one`); }
}
async function openOne(query, base, ms, silent, first) {
  const dir = mkdtempSync(join(tmpdir(), 'dockside-'));
  const chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--window-size=1280,720', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const own = { chrome, dir, ws: null }; left.add(own);
  const close = async () => { own.ws?.close(); await gone(chrome); await sleep(100); again(dir); left.delete(own); wiped.add(dir); setTimeout(again, 1000, dir).unref(); };   // (a folder that can't be cleared yet, on a busy computer, is no reason to end all tests)
  try { return await start(own, close, query, base, ms, silent, first); }
  catch (e) { await close().catch((x) => console.warn('not cleaned up:', x.message)); throw e; }
}
// The browser tells its address before its first page is there: that is waited for.  (The whole of an
// answer has to come within what is left of the time: one can begin and never end)
export async function firstPage(host, ms = 5000) {
  for (const end = Date.now() + ms; ;) {
    const page = await fetch(`http://${host}/json`, { signal: AbortSignal.timeout(Math.max(1, end - Date.now())) }).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.webSocketDebuggerUrl), () => null);
    if (page) return page;
    if (Date.now() >= end) throw Object.assign(new Error(`The browser started and opened no page within ${ms / 1000} s`), { silent: true });
    await sleep(50);
  }
}
// (what a browser that starts has to do within that time)
const within = (ms, what, f) => new Promise((r, no) => { const t = setTimeout(() => no(Object.assign(new Error(`The browser started and ${what} within ${ms / 1000} s`), { silent: true })), ms); f((x) => { clearTimeout(t); r(x); }, (e) => { clearTimeout(t); no(e); }); });
async function start(own, close, query, base, ms, silent, first) {
  const { chrome } = own;
  const browser = await within(silent, 'didn’t say where it is', (r, no) => { let t = ''; chrome.once('error', no); chrome.once('exit', (c) => no(new Error(`The browser ended by itself (${c})\n${t}`))); chrome.stderr.on('data', (d) => { t += d; const m = /ws:\/\/[^\s]+/.exec(t); if (m) r(m[0]); }); });
  const host = new URL(browser).host;
  const page = await firstPage(host, first);
  const ws = own.ws = new WebSocket(page.webSocketDebuggerUrl);
  await within(silent, 'didn’t answer', (r, no) => { ws.onopen = r; ws.onerror = () => no(new Error('The browser closed the connection')); });
  let id = 0; const wait = new Map(), problems = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  // (a browser that answers no more must not hold a run for hours: it did, on 2026-12-18)
  const send = (method, params = {}) => new Promise((r, no) => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (wait.delete(n)) no(new Error(`The browser did not answer ${method} in 2 minutes`)); }, 120000).unref(); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: `${base}?${/\bpage\b/.test(query) ? '' : 'kiosk&'}${query}` });
  const js = async (expression) => { const r = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
  // Which layout the page has now: html.narrow is that of a phone
  const layout = () => js(`[document.documentElement.classList.contains('narrow')?'narrow':'wide',innerWidth,innerHeight]`);
  let shape = '';   // what it has to be since the window was given its size
  const p = {
    js, problems,
    async busy(sec) { await send('Performance.enable'); const at = async () => (await send('Performance.getMetrics')).result.metrics.find((m) => m.name === 'TaskDuration').value; const a = await at(); await sleep(sec * 1000); return (await at() - a) / sec; },
    reload: () => send('Page.reload'),   // as the button of the browser does
    text: () => js(`document.getElementById('screen').innerText`),
    // what the browser gives a screen reader: every part with its role, its name and its state
    async ax() { await send('Accessibility.enable'); return (await send('Accessibility.getFullAXTree')).result.nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value, name: n.name?.value || '', about: n.description?.value || '', ...Object.fromEntries((n.properties || []).map((q) => [q.name, String(q.value?.value)])) })); },
    // until the screen says it
    async see(words, ms = 15000) {
      const end = Date.now() + ms;
      for (;;) { const t = await p.text().catch(() => ''); if (words instanceof RegExp ? words.test(t) : t.includes(words)) return t; if (Date.now() > end) throw new Error(`Not seen: ${words}\n--- screen ---\n${t}`); await sleep(60); }
    },
    async gone(words, ms = 15000) { const end = Date.now() + ms; while ((await p.text()).includes(words)) { if (Date.now() > end) throw new Error('Still there: ' + words); await sleep(60); } },
    // (the page takes no tap on what has only just come up, and a hand is there later than a test: so what is found has been looked at.  seen in gestures.js)
    async find(label) {
      const at = await js(`(()=>{const L=${JSON.stringify(label)};const top=[...document.querySelectorAll('#screen button, #screen [data-act]')].filter(b=>!b.disabled&&(b.innerText??b.textContent).replace(/\\s+/g,' ').trim().startsWith(L)||b.getAttribute('aria-label')===L);
        for(const b of top.reverse()){b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(b.contains(document.elementFromPoint(x,y))){dockside.seen?.();return{x,y,hold:!!b.dataset.hold,w:r.width,h:r.height}}}return null})()`);
      if (!at) throw new Error(`No button "${label}" that can be pressed\n--- screen ---\n${await p.text()}`);
      return at;
    },
    async touch(x, y, ms = 60) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(ms); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(120); },
    // a button is grey until the printer has answered the command before.  (what presses one gives the page a second to bring it: a slow
    // computer, as those of GitHub, draws it after the test has got there)
    async ready(label, ms = 5000) { for (const end = Date.now() + ms; ;) { try { return await p.find(label); } catch (e) { if (Date.now() > end) throw e; await sleep(60); } } },
    async tap(label) { if (await js('!!dockside.s.prompt&&Date.now()-dockside.s.prompt.at<520')) await sleep(520); const b = await p.ready(label, 1000); await p.touch(b.x, b.y, b.hold ? 760 : 60); },
    // fingers: a list of paths, each a list of [x, y].  Every touch says when it was: on a busy computer the browser answers
    // each of them late, and a quick finger would become a slow one (a flick that takes more than 0.7 s is none).  after: ms until the next thing
    async fingers(paths, ms = 300, after = AFTER_DRAG) {
      const n = Math.max(...paths.map((q) => q.length)), at = (i) => paths.map((q, id) => { const [x, y] = q[Math.min(i, q.length - 1)]; return { x, y, id }; }), t = Date.now() / 1000;
      const touch = (type, touchPoints, i) => send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints, timestamp: t + i * ms / n / 1000 });
      await touch('Start', at(0).slice(0, 1), 0);
      if (paths.length > 1) await touch('Start', at(0), 0);
      for (let i = 1; i < n; i++) { await sleep(ms / n); await touch('Move', at(i), i); }
      await touch('End', [], n - 1); await sleep(after);
    },
    // hands: one thing after the other, [what, the fingers that are on the glass with it, ms until the next].  They can only lift all together: End, [].
    // (late: a page that is busy answers late, and the fingers don't wait for that)
    async hands(steps, late) { for (const [what, on, ms = 60] of steps) { const said = send('Input.dispatchTouchEvent', { type: 'touch' + what, touchPoints: on.map(([x, y, id = 0]) => ({ x, y, id })) }); await (late ? said.catch(() => {}) && 0 : said); await sleep(ms); } },
    // thumb: a finger that the browser itself takes apart into taps, long presses and glides (its own touches of above have none
    // of that): [down, move or up, x, y, ms until the next].  Every touch of this page is one from then on.  (It gives no answer to them.)
    // Each says when it was meant, and a step that comes late makes the next short one shorter: else a busy computer makes a slow finger of a
    // quick one, and that throws nothing.  Not a long step, which is a finger that rests or a wait.  (as: desktop is a browser that scrolls with a finger from
    // 15 px on only, and makes a tap of one that slips by less, as the display's.  mobile: from 8 px on)
    async thumb(steps, as = 'mobile') { await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: as }); let t = Date.now(); for (const [what, x, y, ms = 60] of steps) { send('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[what], x, y, button: 'left', buttons: what === 'up' ? 0 : 1, clickCount: 1, timestamp: t / 1000 }).catch(() => {}); if (ms < 100) { t += ms; await sleep(Math.max(0, t - Date.now())); } else { await sleep(ms); t = Date.now(); } } },
    line: ([x1, y1], [x2, y2], n = 12) => Array.from({ length: n + 1 }, (_, i) => [x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n]),
    async pinch(x, y, from, to) { await p.fingers([p.line([x - from / 2, y], [x - to / 2, y]), p.line([x + from / 2, y], [x + to / 2, y])], 400); },
    async press(label) { const b = await p.ready(label, 1000); await p.touch(b.x, b.y, 650); return b; },
    async slide(name, dx) { const b = await js(`(()=>{dockside.seen?.();const r=document.querySelector('[data-slide="${name}"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,w:r.width}})()`); await p.fingers([p.line([b.x, b.y], [b.x + dx * b.w, b.y])]); },
    async brush(label) { const b = await p.ready(label, 1000); await p.touch(b.x, b.y, 60); },   // a short touch, also on a hold button
    // a key: down, down again as often as it repeats, and up
    async key(key, { repeat = 0, ms = 60 } = {}) {
      const code = { Enter: 13, Tab: 9, Escape: 27, Home: 36, End: 35, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, ' ': 32 }[key], o = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, ...(key === 'Enter' ? { text: '\r' } : key === ' ' ? { text: ' ' } : {}) };
      for (let i = 0; i <= repeat; i++) { await send('Input.dispatchKeyEvent', { type: 'keyDown', autoRepeat: i > 0, ...o }); await sleep(i < repeat ? 200 : ms); }
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...o, text: undefined }); await sleep(120);
    },
    // another window, with a finger or with a mouse
    async mouse([x, y], [x2, y2], ms = 80) { const at = (type, x, y, o) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...o }); await at('mousePressed', x, y, { buttons: 1 }); await sleep(ms); await at('mouseMoved', x2, y2, { buttons: 1 }); await at('mouseReleased', x2, y2); await sleep(120); },   // pressed here, let go there
    safe: (insets) => send('Emulation.setSafeAreaInsetsOverride', { insets }),   // what the camera and the round corners of a phone take
    zone: (timezoneId) => send('Emulation.setTimezoneOverride', { timezoneId }),   // the time zone of the display
    slow: (rate) => send('Emulation.setCPUThrottlingRate', { rate }),   // a computer that is so many times slower
    // Another window.  In one of a phone's size the page has to have a phone's layout: else what is looked at then is the
    // left edge of the wide screen, and says nothing about a phone.  A real printer's page has it by itself, the simulated one
    // with &page&narrow.  is: 'wide' for what keeps the whole screen in every window (the display's page, the prototype
    // with its list), 'any' where the page is not there at all
    async size(width, height, touch = true, is = width < 900 || height < 500 ? 'narrow' : 'wide') {
      await send('Emulation.setTouchEmulationEnabled', { enabled: touch }); await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); shape = is;
      for (const end = Date.now() + 5000; ; await sleep(30)) {
        const at = await layout(); if (at[1] === width && at[2] === height && (is === 'any' || at[0] === is)) return;
        if (Date.now() > end) throw new Error(`A window of ${width} x ${height} with the ${at[0]} layout (${at[1]} x ${at[2]}), not the ${is} one.${is === 'narrow' ? ' Is &page&narrow missing in the address of this test?' : ''}`);
      }
    },
    focus: (selector) => js(`document.querySelector(${JSON.stringify(selector)}).focus()`),
    at: () => js(`(()=>{const e=document.activeElement;return e===document.body?'nothing':(e.getAttribute('aria-label')||e.innerText||e.tagName).replace(/\\s+/g,' ').trim()})()`),
    sim: (name) => js(`(sim.scenarios[${JSON.stringify(name)}]||sim.more[${JSON.stringify(name)}]).call(sim)`).catch(() => {}),
    // (a picture that is called one of a phone is one)
    async shot(name) {
      await sleep(150); if (!/^failed-/.test(name) && (shape === 'narrow' || /phone|narrow/.test(name))) { const at = await layout(); if (at[0] !== 'narrow') throw new Error(`The picture ${name} is to show a phone, and the page has the ${at[0]} layout, ${at[1]} x ${at[2]}`); }
      mkdirSync(join(here, 'shots'), { recursive: true }); const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(here, 'shots', `${name}.png`), Buffer.from(r.result.data, 'base64'));
    },
    // Buttons that are too small for a thumb, and words that do not fit: beside their place, or above
    // and below the row, button or box they are in (what is scrolled, or is cut after some lines, may)
    audit: () => js(`(()=>{const out=[];for(const b of document.querySelectorAll('#screen button')){const r=b.getBoundingClientRect();if(r.width&&(r.width<64||r.height<64))out.push('small '+Math.round(r.width)+'x'+Math.round(r.height)+': '+b.innerText.slice(0,30))}
      for(const e of document.querySelectorAll('#screen *')){if(e.closest('svg'))continue;const own=[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim());if(!own)continue;if(parseFloat(getComputedStyle(e).fontSize)<20)out.push('tiny text: '+e.innerText.slice(0,30));const r=e.getBoundingClientRect();if(e.scrollWidth>e.clientWidth+1&&!e.querySelector('.x')&&getComputedStyle(e).display!=='inline'&&e.clientWidth)out.push('cut: '+e.innerText.slice(0,40));if(!e.closest('.scroll,.dlg .body')&&r.width&&(r.right>1281||r.bottom>721))out.push('off screen: '+e.innerText.slice(0,40));
        for(const n of e.childNodes){if(n.nodeType!==3||!n.data.trim())continue;const g=document.createRange();g.selectNodeContents(n);for(const t of g.getClientRects())if(t.width&&t.height)for(let a=e;a&&a.id!=='screen';a=a.parentElement){const c=getComputedStyle(a);if(c.webkitLineClamp!=='none'||/auto|scroll/.test(c.overflowY))break;if(!/hidden|clip/.test(c.overflowY)&&!/^(BUTTON|LI)$/.test(a.tagName))continue;const q=a.getBoundingClientRect();if(t.bottom>q.bottom+3||t.top<q.top-3){out.push('out of its row by '+Math.round(Math.max(t.bottom-q.bottom,q.top-t.top))+': '+n.data.trim().slice(0,40));break}}}}
      return [...new Set([...out,...${BESIDE}])]})()`),
    close,
  };
  // (STOP, and what Home is headed with when the printer is there)
  // (busy=1 in the address: a page that is opened in the middle of something, which has another headline)
  await p.see('STOP', ms); if (!/\bbusy=1/.test(query)) await p.see(/Ready|Not ready|Printing|Not set up|Setup (needs your input|stopped)/, ms); await sleep(150);
  return p;
}
