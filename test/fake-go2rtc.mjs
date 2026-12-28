// A camera relay as go2rtc is one, as far as Dockside uses it: its websocket
// (/api/ws?src=<name>) gives the moving picture as MP4 pieces (MSE).  The
// picture is test/camera.mp4, a moving square that the test browser made
// itself (H.264 in fragmented MP4): no camera of anybody's.
//
//   relay(port) -> { url, stop(), cut() }   url: what Moonraker would list
//   cut(): every connection ends, as when the relay is restarted
//   refuse: true, and a connection is told an error and left open, as go2rtc
//   does when it can not reach the camera
//   mute: true, and a connection is answered and then given nothing
//   still: true, and it gives single pictures too (/api/frame.jpeg?src=<name>), as go2rtc does when it
//   is let; stills: how many were asked for.  hold: true, and it lets them wait
//   endless: true, and the pieces go on, one after the other, as those of a real camera do; hush: true, and
//   no more of them come while the connection stays
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const CLIP = readFileSync(new URL('./camera.mp4', import.meta.url)), MIME = 'video/mp4; codecs="avc1.42E01F"';
// The clip's boxes: ftyp and moov first (the start), then moof and mdat by twos (the pieces)
const boxes = []; for (let o = 0; o + 8 <= CLIP.length;) { const n = CLIP.readUInt32BE(o); if (n < 8) break; boxes.push([CLIP.toString('latin1', o + 4, o + 8), CLIP.subarray(o, o + n)]); o += n; }
const start = Buffer.concat(boxes.filter(([t]) => t === 'ftyp' || t === 'moov').map(([, b]) => b));
const pieces = []; for (let i = 0; i < boxes.length; i++) if (boxes[i][0] === 'moof') pieces.push(Buffer.concat([boxes[i][1], boxes[i + 1]?.[1] || Buffer.alloc(0)]));

// (the first piece again and again, each time as much later as it is long: its times are in "tfdt", in the units of "mdhd")
const find = (b, t) => { const at = []; for (let i = b.indexOf(t, 0, 'latin1'); i >= 0; i = b.indexOf(t, i + 1, 'latin1')) at.push(i); return at; };
const [UNITS] = find(start, 'mdhd').map((i) => start.readUInt32BE(i + 4 + (start[i + 4] ? 20 : 12))), when = (b, i) => (b[i + 4] ? Number(b.readBigUInt64BE(i + 8)) : b.readUInt32BE(i + 8));
const STEP = when(pieces[1], find(pieces[1], 'tfdt')[0]) - when(pieces[0], find(pieces[0], 'tfdt')[0]), LONG = STEP / UNITS * 1000;
const later = (n) => { const b = Buffer.from(pieces[0]); for (const i of find(b, 'tfdt')) { const t = when(b, i) + n * STEP; if (b[i + 4]) b.writeBigUInt64BE(BigInt(t), i + 8); else b.writeUInt32BE(t, i + 8); } return b; };

const frame = (op, body) => { const n = body.length, h = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127]), Buffer.from([0, 0, 0, 0, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])]); return Buffer.concat([h, body]); };
export function relay(port, { name = 'testcam', codecs = MIME } = {}) {
  const sockets = new Set(), asked = [], me = { refuse: false, mute: false, still: false, stills: 0, hold: false, endless: false, hush: false };
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); if (u.pathname !== '/api/frame.jpeg' || u.searchParams.get('src') !== name) { r.writeHead(404); return r.end(); }
    me.stills++; if (me.hold) return; if (!me.still) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }); r.end(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#345"/><circle cx="${40 + (me.stills % 9) * 30}" cy="90" r="24" fill="#fb4"/></svg>`);
  });
  server.on('upgrade', (req, k) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/api/ws' || u.searchParams.get('src') !== name) { k.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
    k.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    sockets.add(k); let buf = Buffer.alloc(0); const timers = [];
    const end = () => { sockets.delete(k); timers.forEach(clearTimeout); timers.forEach(clearInterval); };
    k.on('close', end); k.on('error', end);
    k.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 6) return; let n = buf[1] & 127, o = 2; if (n === 126) { n = buf.readUInt16BE(2); o = 4; }
        if (buf.length < o + 4 + n) return;
        const mask = buf.subarray(o, o + 4), body = Buffer.from(buf.subarray(o + 4, o + 4 + n)).map((x, i) => x ^ mask[i % 4]), op = buf[0] & 15; buf = buf.subarray(o + 4 + n);
        if (op === 8) { k.end(); return; } if (op !== 1) continue;
        let m; try { m = JSON.parse(body.toString()); } catch { continue; }
        if (m.type !== 'mse') continue;
        asked.push(String(m.value));
        if (me.refuse) { k.write(frame(1, Buffer.from(JSON.stringify({ type: 'error', value: 'streams: dial tcp: i/o timeout' })))); continue; }
        // (as go2rtc: the kind of picture first, as text, then the start, then the pieces as they come)
        k.write(frame(1, Buffer.from(JSON.stringify({ type: 'mse', value: codecs }))));
        if (me.mute) continue;
        k.write(frame(2, start));
        if (me.endless) { const from = Date.now(); let n = 0; timers.push(setInterval(() => { for (; n * LONG <= Date.now() - from; n++) if (!me.hush && k.writable) k.write(frame(2, later(n))); }, 50)); continue; }
        pieces.forEach((b, i) => timers.push(setTimeout(() => k.writable && k.write(frame(2, b)), 150 + i * 2200)));
      }
    });
  });
  server.listen(port, '127.0.0.1');
  return Object.assign(me, { url: `http://127.0.0.1:${port}/stream.html?src=${name}`, asked, open: () => sockets.size, cut: () => { for (const k of sockets) k.destroy(); }, stop: () => { for (const k of sockets) k.destroy(); server.close(); } });
}
