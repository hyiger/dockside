// The real printer: Moonraker's JSON-RPC over a websocket.
//
// Everything above this file talks to an object with
//   start()                  connect, and connect again whenever it drops
//   call(method, params, check)  -> promise of the result, rejects with an Error
//                            (check: asked before it goes out, if that had to wait.  See later)
//   on(event, fn)            'open', 'close', 'notify' (method, params)
//   barred                   '', or why no connection can come of it: 'address', 'https'
//   fileUrl(path)            an URL for a file below "gcodes" (thumbnails)
//   tail(path, from)         the end of such a file, as text
// sim/printer.js is the simulated printer behind the same.
import { steady } from '../store.js';

// What a call gets that this screen may not send (no control=1): said by the
// screen itself, the printer has not heard of it
export const LOOK_ONLY = 'View-only mode. No command was sent.';
// A connection can go silent without being closed: Wi-Fi out of reach, a printer that was switched off.  The
// browser says nothing of that for minutes, and what is sent meanwhile can still arrive when the connection
// comes back.  Moonraker says something every second, so after QUIET ms it is asked, and after ANSWER ms
// without a word the connection is over.  And after DOUBT ms nothing is sent that does something before
// it has answered: nobody expects the printer to home a minute after the button was pressed.  STOP goes out as it is.
const QUIET = 8000, ANSWER = 8000, DOUBT = 3000;
// A page that came over https may not talk to a printer in the network: the browser refuses that, whatever the printer does.  Only
// with what runs on the same computer it may
const HERE = /^(?:localhost|[\w.-]+\.localhost|127\.\d+\.\d+\.\d+|\[::1\])(?::\d*)?$/i, overHttps = (host) => globalThis.location?.protocol === 'https:' && !HERE.test(host);
export const SILENT = 'The printer isn’t answering. No command was sent.';
export const OVERTAKEN = 'STOP was pressed before this command was sent. No command was sent.';
export class Moonraker {
  // host: "name:port".  control: without it every call that could change
  // something on the printer is refused here, before it is sent.
  constructor(host, { control = false } = {}) {
    this.host = host;
    this.control = control;
    this.handlers = { open: [], close: [], notify: [] };
    this.pending = new Map();
    this.id = 0;
    this.retry = 0;
    this.heard = this.asked = this.tick = this.stops = 0;
    this.barred = '';
  }
  on(event, fn) { this.handlers[event].push(fn); return this; }
  emit(event, ...args) { for (const fn of this.handlers[event]) fn(...args); }

  start() {
    // (an address that is none, or that the browser never connects to: it says so at once, and would say the same to every other attempt.
    // One that begins with http:// would be a printer by the name of "http")
    let ws; try { if (/^[a-z][\w+.-]*:\/\//i.test(this.host)) throw new Error('not an address'); ws = this.ws = new WebSocket(`ws://${this.host}/websocket`); }
    catch (e) { this.barred = e.name === 'SecurityError' && overHttps(this.host) ? 'https' : 'address'; return this.emit('close'); }
    this.heard = steady();   // (while it opens: since when nothing has come)
    ws.onopen = () => { if (ws !== this.ws) return; this.retry = 0; this.barred = ''; this.opened = true; this.heard = steady(); this.asked = 0; this.emit('open'); };
    ws.onmessage = (e) => { if (ws !== this.ws) return; this.heard = steady(); this.spoke = performance.now(); this.receive(JSON.parse(e.data)); };
    ws.onclose = () => this.lost(ws);
    if (this.tick) return;
    this.tick = steady(); setInterval(() => this.watch(), 1000);
    // (somebody looks at the page again: an attempt that hangs is given up, and the next one comes in a second)
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (document.hidden || steady() - this.heard < DOUBT) return;
      if (this.ws?.readyState === 1) this.answers().catch(() => this.drop()); else if (this.ws?.readyState === 0) { this.retry = 0; this.drop(); }
    });
  }
  lost(ws) {
    if (ws !== this.ws) return;
    this.ws = null; this.sure = null;
    // (sent: this command is with the printer, and what comes of it can only be heard on the console.  there: the printer has
    // said something for some time after it, so it has it.  Without that the command can still be on its way)
    for (const { reject, sent, at } of this.pending.values()) reject(Object.assign(new Error('Lost connection to the printer'), { sent, there: this.spoke - at > 2000 }));
    this.pending.clear();
    if (!this.opened && overHttps(this.host)) this.barred = 'https';   // (some browsers refuse it only as an attempt that fails.  The next one follows all the same)
    this.emit('close');
    // 1 s, 2 s, 4 s, then every 5 s, for as long as it takes
    setTimeout(() => this.start(), Math.min(5000, 1000 * 2 ** this.retry++));
  }
  drop() { const ws = this.ws; if (!ws || ws.readyState > 1 || steady() - this.heard < DOUBT) return; ws.close(); this.lost(ws); }
  watch() {
    // (slept: this page was put aside, as on a phone.  Then nothing was heard because nobody listened)
    const now = steady(), slept = now - this.tick > 5000; this.tick = now;
    // (an attempt that the network has accepted and nobody answers: the browser waits minutes for it, and there is no other one meanwhile)
    if (this.ws?.readyState === 0 && now - this.heard >= ANSWER) return this.drop();
    if (this.ws?.readyState !== 1 || now - this.heard < QUIET) { this.asked = 0; return; }
    if (!this.asked || slept) { this.asked = now; this.send('server.info', {}).catch(() => {}); } else if (now - this.asked >= ANSWER) this.drop();
  }
  // Does it answer now?  One question for all that wait for it
  answers() {
    const ask = () => { let t; const p = this.send('server.info', {}); return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => (p.drop(), no(new Error(SILENT))), DOUBT); })]).finally(() => { clearTimeout(t); this.sure = null; }); };
    return this.sure ||= ask();
  }
  receive(msg) {
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(Object.assign(new Error(cleanError(msg.error.message)), { code: msg.error.code }));
      else resolve(msg.result);
    } else if (msg.method) {
      this.emit('notify', msg.method, msg.params || []);
    }
  }
  // No timeout: a printer.gcode.script ends when the g-code has, and a
  // filament change takes minutes.  Who waits for a time only says drop()
  // when it is over: the question is forgotten, and an answer that comes
  // after all is nobody's.
  call(method, params = {}, check = null) {
    if (!this.control && !READ_ONLY.has(method) && !readsAgent(method, params))
      return Promise.reject(new Error(LOOK_ONLY));
    if (this.ws?.readyState !== 1) return Promise.reject(new Error('Not connected to the printer'));
    if (method === 'printer.emergency_stop') this.stops++;
    else if (steady() - this.heard > DOUBT && !READ_ONLY.has(method)) return this.later(method, params, check);
    return this.send(method, params);
  }
  // What had to wait for an answer of the printer was decided before that, and only goes out if that still
  // holds.  Nothing that does something goes out behind a STOP that was pressed since, whatever came of it: also one
  // that failed, or is not answered yet.  (What is only kept in the database is no command: a plate that is not
  // clear is that after STOP too.)  And check says whether all is as it was: null, or why not.  went: when it has gone out
  later(method, params, check) {
    const { ws, stops } = this, on = () => {
      if (ws !== this.ws) throw new Error('Lost connection to the printer');
      if (stops !== this.stops && !method.startsWith('server.database.')) throw new Error(OVERTAKEN);
    };
    let out; const went = new Promise((r) => { out = r; });
    return Object.assign((async () => {
      await this.answers(); on();
      if (check) { const no = await check(); on(); if (no) throw new Error(no); }
      const p = this.send(method, params); out(); return p;
    })(), { went });
  }
  send(method, params) {
    const id = ++this.id;
    return Object.assign(new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, at: performance.now(), sent: /^printer\.(gcode\.script|print\.)/.test(method) });
      this.ws.send(JSON.stringify({ jsonrpc: '2.0', method, params, id }));
    }), { drop: () => this.pending.delete(id) });
  }
  // The end of a g-code file, from that byte on
  async tail(path, from) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
    try {
      // (the same address can be another file by now: nothing of it is taken from what the browser has kept)
      const r = await fetch(this.fileUrl(path), { cache: 'no-store', headers: { Range: `bytes=${from}-` }, signal: stop.signal });
      if (r.status !== 206) { stop.abort(); throw new Error('Not a part of the file'); }   // (all of it can be 100 MB)
      return await r.text();
    } finally { clearTimeout(t); }
  }
  fileUrl(path) { return `http://${this.host}/server/files/gcodes/${path.split('/').map(encodeURIComponent).join('/')}`; }
}

const READ_ONLY = new Set(['server.connection.identify', 'server.info', 'printer.info', 'printer.objects.list',
  'printer.objects.query', 'printer.objects.subscribe', 'server.gcode_store', 'server.files.list',
  'server.files.metadata', 'server.database.get_item', 'server.history.list', 'server.webcams.list', 'printer.gcode.help', 'machine.system_info']);

// What an agent of the printer is only asked: the inventory of the bridge to
// Filament DB (coreone/host/filament_db_bridge.py), not its switch
const AGENT_READS = { filament_db: new Set(['status', 'inventory', 'refresh']) };
const readsAgent = (method, p) => (method === 'server.extensions.list') || (method === 'server.extensions.request' && !!AGENT_READS[p?.agent]?.has(p?.method));

// Moonraker passes on Klipper's error as a printed dictionary
export function cleanError(text) {
  const m = /'message': ['"](.*)['"]\}?$/s.exec(text || '');
  return unwrap((m ? m[1] : text || 'Unknown error').replace(/\\n/g, '\n').replace(/\\'/g, "'"));
}
// What a macro of the printer refuses (action_raise_error) comes from Klipper as "Error evaluating 'gcode_macro NAME:gcode':
// gcode.CommandError: <what the macro says>", on the console, in the answer to the command, where a line feed ends it, and
// inside another message ("The delayed print of ... wasn't started. <that>").  What the macro says is all that is for
// somebody at a screen, and all that is compared here.  An error in the macro itself has another name there, and stays whole
export const unwrap = (text) => String(text ?? '').replace(/Error evaluating '[^'\n]*': (?:\w+\.)*CommandError: /g, '').trimEnd();
