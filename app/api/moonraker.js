// The real printer: Moonraker's JSON-RPC over a websocket.
//
// Everything above this file talks to an object with
//   start()                  connect, and connect again whenever it drops
//   call(method, params)     -> promise of the result, rejects with an Error
//   on(event, fn)            'open', 'close', 'notify' (method, params)
//   fileUrl(path)            an URL for a file below "gcodes" (thumbnails)
// sim/printer.js is the simulated printer behind the same four.
// What a call gets that this screen may not send (no control=1): said by the
// screen itself, the printer has not heard of it
export const LOOK_ONLY = 'View-only mode. No command was sent.';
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
  }
  on(event, fn) { this.handlers[event].push(fn); return this; }
  emit(event, ...args) { for (const fn of this.handlers[event]) fn(...args); }

  start() {
    const ws = this.ws = new WebSocket(`ws://${this.host}/websocket`);
    ws.onopen = () => { this.retry = 0; this.emit('open'); };
    ws.onmessage = (e) => this.receive(JSON.parse(e.data));
    ws.onclose = () => {
      for (const { reject } of this.pending.values()) reject(new Error('Lost connection to the printer'));
      this.pending.clear();
      this.emit('close');
      // 1 s, 2 s, 4 s, then every 5 s, for as long as it takes
      setTimeout(() => this.start(), Math.min(5000, 1000 * 2 ** this.retry++));
    };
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
  call(method, params = {}) {
    if (!this.control && !READ_ONLY.has(method) && !readsAgent(method, params))
      return Promise.reject(new Error(LOOK_ONLY));
    if (this.ws?.readyState !== 1) return Promise.reject(new Error('Not connected to the printer'));
    const id = ++this.id;
    return Object.assign(new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ jsonrpc: '2.0', method, params, id }));
    }), { drop: () => this.pending.delete(id) });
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
  return (m ? m[1] : text || 'Unknown error').replace(/\\n/g, '\n').replace(/\\'/g, "'");
}
