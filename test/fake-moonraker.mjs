// The simulated printer behind a real websocket, so that the client for
// the real Moonraker can be tried without the printer.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { SimPrinter } from '../app/sim/printer.js';
import { FILES } from '../app/sim/data.js';
import '../app/sim/calibrations.js';
import '../app/sim/setup.js';

// (all printers of one run share the list of files: what a test does to a file is not for the next one)
const files = structuredClone(FILES);
export function serve(port, options) {
  FILES.splice(0, FILES.length, ...structuredClone(files));
  const sim = new SimPrinter(options), sockets = new Set(), net = { quiet: false, lag: 0, hang: 0, tries: 0 }, hung = [];   // hang: so many attempts to connect are accepted and not answered (late: now they are).  tries: how many there were.  quiet: nothing gets through either way, and no connection ends.  lag: each word of the printer takes so many ms
  const frame = (text) => { const b = Buffer.from(text), n = b.length; const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255])]); return Buffer.concat([h, b]); };
  const say = (k, o) => { if (net.quiet) return k.out.push(o); const f = frame(JSON.stringify(o)); return net.lag ? setTimeout(() => k.writable && k.write(f), net.lag) : k.write(f); };
  sim.up = true;
  sim.on('notify', (method, params) => { for (const k of sockets) say(k, { jsonrpc: '2.0', method, params }); });
  const server = http.createServer((q, r) => { r.writeHead(404); r.end(); });
  const answer = (req, k) => {
    k.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    sockets.add(k); let buf = Buffer.alloc(0); k.out = []; k.in = [];
    k.on('close', () => sockets.delete(k)); k.on('error', () => sockets.delete(k));
    const take = (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 6) return; let n = buf[1] & 127, o = 2; if (n === 126) { n = buf.readUInt16BE(2); o = 4; }
        if (buf.length < o + 4 + n) return;
        const mask = buf.subarray(o, o + 4), body = Buffer.from(buf.subarray(o + 4, o + 4 + n)).map((x, i) => x ^ mask[i % 4]), op = buf[0] & 15; buf = buf.subarray(o + 4 + n);
        if (op === 8) return k.end(); if (op !== 1) continue;
        const { id, method, params } = JSON.parse(body.toString());
        // (who somebody is, one connection says once: Moonraker refuses it a second time)
        const again = method === 'server.connection.identify' && k.known; if (method === 'server.connection.identify') k.known = true;
        (again ? Promise.reject(Object.assign(new Error('Connection already identified: {}'), { code: 400 })) : sim.call(method, params)).then((result) => say(k, { jsonrpc: '2.0', result, id }), (e) => say(k, { jsonrpc: '2.0', error: e.code ? { code: e.code, message: e.message } : { code: 400, message: `{'error': 'WebRequestError', 'message': '${(e.said || e.message).replace(/'/g, "\\'").replace(/\n/g, '\\n')}'}` }, id }));
      }
    };
    k.on('data', (d) => (net.quiet ? k.in.push(d) : take(d)));
    k.flush = () => { for (const o of k.out.splice(0)) say(k, o); for (const d of k.in.splice(0)) take(d); };
  };
  server.on('upgrade', (req, k) => { net.tries++; if (!net.hang) return answer(req, k); net.hang--; hung.push([req, k]); k.on('error', () => {}); k.resume(); });
  server.listen(port, '127.0.0.1');
  return { sim, hang: (n) => { net.hang = n; }, late: () => { for (const x of hung.splice(0)) if (!x[1].destroyed) answer(...x); }, tries: () => net.tries, open: () => sockets.size, lag: (ms) => { net.lag = ms; }, quiet: () => { net.quiet = true; }, back: () => { net.quiet = false; for (const k of sockets) k.flush(); }, cut: () => { for (const k of sockets) k.destroy(); }, stop: () => { for (const k of [...sockets, ...hung.map((x) => x[1])]) k.destroy(); server.close(); } };
}
