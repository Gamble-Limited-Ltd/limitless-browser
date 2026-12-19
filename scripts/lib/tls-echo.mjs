// Local TLS + HTTP/2 echo for BX-3 fingerprint work. Loopback only, self-signed cert.
// For every connection it records the ClientHello (parsed, with JA4) and the HTTP/2 frames the client sends first
// (SETTINGS in order, WINDOW_UPDATE, PRIORITY, HEADERS order), then answers 200 with the fingerprint as JSON.
// Exports: startEcho(port) -> { captures, close() }, parseClientHello(buf), ja4(hello), akamai(h2).
import net from 'node:net';
import { Duplex } from 'node:stream';
import tls from 'node:tls';
import http2 from 'node:http2';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const isGrease = (x) => (x & 0x0f0f) === 0x0a0a && (x >> 8) === (x & 0xff);

export function parseClientHello(d) {
  // d: bytes starting at the TLS record header
  let o = 5 + 4; const legacyVersion = d.readUInt16BE(o); o += 2 + 32;
  o += 1 + d[o];
  const cl = d.readUInt16BE(o); o += 2;
  const ciphers = []; for (let i = 0; i < cl; i += 2) ciphers.push(d.readUInt16BE(o + i)); o += cl;
  o += 1 + d[o];
  const el = d.readUInt16BE(o); o += 2; const end = o + el;
  const exts = []; const data = {};
  while (o < end) { const t = d.readUInt16BE(o), l = d.readUInt16BE(o + 2); exts.push(t); data[t] = d.subarray(o + 4, o + 4 + l); o += 4 + l; }
  const u16list = (b, skip = 2) => { const r = []; for (let i = skip; i + 1 < b.length; i += 2) r.push(b.readUInt16BE(i)); return r; };
  const h = { legacyVersion, ciphers, exts, sni: !!data[0] };
  h.groups = data[10] ? u16list(data[10]) : [];
  h.sigAlgs = data[13] ? u16list(data[13]) : [];
  h.versions = data[43] ? u16list(data[43], 1) : [];
  h.certCompression = data[27] ? u16list(data[27], 1) : [];
  h.recordSizeLimit = data[28] ? data[28].readUInt16BE(0) : null;
  h.alpn = []; if (data[16]) { let p = 2; while (p < data[16].length) { const n = data[16][p]; h.alpn.push(data[16].toString('latin1', p + 1, p + 1 + n)); p += 1 + n; } }
  h.keyShares = []; if (data[51]) { let p = 2; while (p + 3 < data[51].length) { const g = data[51].readUInt16BE(p), n = data[51].readUInt16BE(p + 2); h.keyShares.push(g); p += 4 + n; } }
  // trust_anchors (0xca34): u16 list length, then u8-length relative OIDs; returned as dotted arcs in wire order
  h.trustAnchors = []; if (data[51764]) { let p = 2; const b = data[51764]; while (p < b.length) { const n = b[p++]; const arcs = []; let v = 0; for (let i = 0; i < n; i++) { const c = b[p + i]; v = v * 128 + (c & 127); if (!(c & 128)) { arcs.push(v); v = 0; } } h.trustAnchors.push(arcs.join('.')); p += n; } }
  return h;
}

const hex4 = (x) => x.toString(16).padStart(4, '0');
const sha12 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);

export function ja4(h) {
  const nz = (a) => a.filter((x) => !isGrease(x));
  const ciphers = nz(h.ciphers), exts = nz(h.exts);
  const v = nz(h.versions).sort((a, b) => b - a)[0] ?? h.legacyVersion;
  const ver = { 0x0304: '13', 0x0303: '12', 0x0302: '11', 0x0301: '10' }[v] || '00';
  const a = h.alpn[0] || '00';
  const alpn = a === '00' ? '00' : a[0] + a[a.length - 1];
  const part1 = `t${ver}${h.sni ? 'd' : 'i'}${String(ciphers.length).padStart(2, '0')}${String(exts.length).padStart(2, '0')}${alpn}`;
  const b = sha12(ciphers.map(hex4).sort().join(','));
  const extStr = exts.filter((x) => x !== 0 && x !== 16).map(hex4).sort().join(',');
  const c = sha12(extStr + (h.sigAlgs.length ? '_' + nz(h.sigAlgs).map(hex4).join(',') : ''));
  return `${part1}_${b}_${c}`;
}

export function akamai(f) {
  const s = f.settings.map(([k, v]) => `${k}:${v}`).join(';');
  const pr = f.priorities.length ? f.priorities.map((p) => `${p.stream}:${p.exclusive}:${p.dep}:${p.weight}`).join(',') : '0';
  const pseudo = f.pseudo.map((n) => n[1]).join(',');
  return `${s}|${f.windowUpdate ?? 0}|${pr}|${pseudo}`;
}

function readFrames(buf, f) {
  let o = 0;
  if (!f.prefaceDone) { if (buf.length < 24) return 0; o = 24; f.prefaceDone = true; }
  while (buf.length - o >= 9) {
    const len = buf.readUIntBE(o, 3), type = buf[o + 3], flags = buf[o + 4], id = buf.readUInt32BE(o + 5) & 0x7fffffff;
    if (buf.length - o - 9 < len) break;
    const p = buf.subarray(o + 9, o + 9 + len);
    if (type === 4 && !(flags & 1)) { if (!f.settings.length) for (let i = 0; i + 6 <= p.length; i += 6) f.settings.push([p.readUInt16BE(i), p.readUInt32BE(i + 2)]); }
    else if (type === 8 && id === 0 && f.windowUpdate == null) f.windowUpdate = p.readUInt32BE(0) & 0x7fffffff;
    else if (type === 2) { const d = p.readUInt32BE(0); f.priorities.push({ stream: id, exclusive: d >>> 31, dep: d & 0x7fffffff, weight: p[4] + 1 }); }
    else if (type === 1 && !f.headersSeen) { f.headersSeen = true; f.headersPriority = (flags & 0x20) ? { exclusive: p[(flags & 8) ? 1 : 0] >>> 7, weight: p[((flags & 8) ? 1 : 0) + 4] + 1 } : null; }
    o += 9 + len;
  }
  return o;
}

export function startEcho(port) {
  const dir = mkdtempSync(path.join(tmpdir(), 'lb-echo-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
  const opts = { key: readFileSync(path.join(dir, 'k.pem')), cert: readFileSync(path.join(dir, 'c.pem')), allowHTTP1: true, ALPNProtocols: ['h2', 'http/1.1'] };
  const captures = [];
  const h2 = http2.createServer();   // plain h2 over our own decrypted Duplex, so the frames can be read before node parses them
  const tlsServer = tls.createServer({ key: opts.key, cert: opts.cert, ALPNProtocols: opts.ALPNProtocols });
  let nextCap = null;
  h2.on('session', (sess) => { sess._lbcap = nextCap; });
  const accept = (dup, c0) => {
    const ts = new tls.TLSSocket(dup, { isServer: true, key: opts.key, cert: opts.cert, ALPNProtocols: opts.ALPNProtocols });
    const cap = Object.assign(c0, { requests: [], h2: { settings: [], priorities: [], windowUpdate: null, pseudo: [], headers: [] } });
    ts.on('secure', () => {
      cap.alpn = ts.alpnProtocol; cap.tlsVersion = ts.getProtocol(); cap.cipher = ts.getCipher()?.name;
      let acc = Buffer.alloc(0);
      const inner = new Duplex({ read() {}, write(c, e, cb) { ts.write(c, e, cb); }, final(cb) { ts.end(); cb(); } });
      ts.on('data', (c) => { acc = Buffer.concat([acc, c]); acc = acc.subarray(readFrames(acc, cap.h2)); inner.push(c); });
      ts.on('end', () => inner.push(null)); ts.on('close', () => inner.destroy());
      inner._cap = cap; captures.push(cap);
      if (ts.alpnProtocol === 'h2') { nextCap = cap; h2.emit('connection', inner); } else ts.end();
    });
    ts.on('error', () => {});
  };
  const answer = (req, res) => {
    const cap = req.stream?.session?._lbcap;
    if (cap) {
      cap.h2.headers = req.rawHeaders.filter((_, i) => i % 2 === 0);
      cap.h2.pseudo = cap.h2.headers.filter((n) => n[0] === ':');
      cap.httpVersion = req.httpVersion; cap.acceptEncoding = req.headers['accept-encoding'];
    }
    const out = cap && cap.hello ? { exts: cap.hello.exts.filter((x) => !isGrease(x)).sort((a, b) => a - b), ja4: ja4(cap.hello), akamai: cap.h2.settings.length ? akamai(cap.h2) : null, headers: cap.h2.headers, alpn: cap.alpn } : {};
    cap?.requests.push(cap.h2.headers);
    if (req.url.startsWith('/json')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(out)); }
    // html with a link and a cookie: the second navigation (a click) carries referer and cookie, so headerOrder sees both
    res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'lb=1; Path=/' });
    res.end('<!doctype html><title>echo</title><a id=a href="/b">b</a>');
  };
  h2.on('request', answer);
  const raw = net.createServer((sock) => {
    sock.once('data', (first) => {
      let buf = first;
      const go = () => {
        const need = buf.length >= 5 ? 5 + buf.readUInt16BE(3) : 5;
        if (buf.length < need) return sock.once('data', (c) => { buf = Buffer.concat([buf, c]); go(); });
        let hello = null; try { hello = parseClientHello(buf); } catch { /* not a ClientHello */ }
        // the handle already gave us the first bytes, so TLS reads from a Duplex that replays them
        const dup = new Duplex({ read() {}, write(c, e, cb) { sock.write(c, e, cb); }, final(cb) { sock.end(); cb(); } });
        dup.push(buf); sock.on('data', (c) => dup.push(c)); sock.on('end', () => dup.push(null)); sock.on('close', () => dup.destroy());
        accept(dup, { hello, helloHex: buf.subarray(0, need).toString('hex') });
      };
      go();
    });
    sock.on('error', () => {});
  });
  raw.listen(port, '127.0.0.1');
  return { captures, close: () => { raw.close(); h2.close(); rmSync(dir, { recursive: true, force: true }); } };
}
