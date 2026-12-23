// The simulated printer behind a real websocket, so that the client for
// the real Moonraker can be tried without the printer.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { SimPrinter } from '../app/sim/printer.js';
import '../app/sim/calibrations.js';
import '../app/sim/setup.js';

export function serve(port, options) {
  const sim = new SimPrinter(options), sockets = new Set();
  const frame = (text) => { const b = Buffer.from(text), n = b.length; const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255])]); return Buffer.concat([h, b]); };
  sim.up = true;
  sim.on('notify', (method, params) => { for (const k of sockets) k.write(frame(JSON.stringify({ jsonrpc: '2.0', method, params }))); });
  const server = http.createServer((q, r) => { r.writeHead(404); r.end(); });
  server.on('upgrade', (req, k) => {
    k.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    sockets.add(k); let buf = Buffer.alloc(0);
    k.on('close', () => sockets.delete(k)); k.on('error', () => sockets.delete(k));
    k.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 6) return; let n = buf[1] & 127, o = 2; if (n === 126) { n = buf.readUInt16BE(2); o = 4; }
        if (buf.length < o + 4 + n) return;
        const mask = buf.subarray(o, o + 4), body = Buffer.from(buf.subarray(o + 4, o + 4 + n)).map((x, i) => x ^ mask[i % 4]), op = buf[0] & 15; buf = buf.subarray(o + 4 + n);
        if (op === 8) return k.end(); if (op !== 1) continue;
        const { id, method, params } = JSON.parse(body.toString());
        sim.call(method, params).then((result) => k.write(frame(JSON.stringify({ jsonrpc: '2.0', result, id }))), (e) => k.write(frame(JSON.stringify({ jsonrpc: '2.0', error: e.code ? { code: e.code, message: e.message } : { code: 400, message: `{'error': 'WebRequestError', 'message': '${e.message.replace(/'/g, "\\'")}'}` }, id }))));
      }
    });
  });
  server.listen(port, '127.0.0.1');
  return { sim, cut: () => { for (const k of sockets) k.destroy(); }, stop: () => { for (const k of sockets) k.destroy(); server.close(); } };
}
