// Loads a libcurl.js build in Chromium, makes one https request at the local capture port, prints the ClientHello summary.
// Usage: node smoke.mjs <build-dir> [port]  (starts server.py itself, stops it at the end)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = path.resolve(process.argv[2]); const port = Number(process.argv[3] || 8700);
const here = path.dirname(fileURLToPath(import.meta.url));
writeFileSync(path.join(dir, 'index.html'), '<!doctype html><script src="libcurl.js"></script>');
const srv = spawn('python3', ['-I', path.join(here, 'server.py'), dir, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
let out = {};
try {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('response', r => process.env.V && console.log('resp', r.status(), r.url()));
  p.on('console', m => process.env.V && console.log('page:', m.text()));
  await p.goto(`http://127.0.0.1:${port}/index.html`);
  out.version = await p.evaluate(async (port) => {
    await libcurl.load_wasm('/libcurl.wasm');
    libcurl.transport = 'wsproxy'; libcurl.set_websocket(`ws://127.0.0.1:${port}/ws/`);
    return libcurl.version.lib;
  }, port).catch(e => 'load failed: ' + e);
  out.fetch = await p.evaluate(async (port) => { try { await libcurl.fetch('https://127.0.0.1:' + (port + 1) + '/'); return 'ok'; } catch (e) { return String(e).slice(0, 120); } }, port);
  await b.close();
} finally { srv.kill(); }
console.log(JSON.stringify(out));
const hex = JSON.parse(readFileSync(path.join(dir, 'hello.json'), 'utf8'))[0];
const d = Buffer.from(hex, 'hex');
// TLS record 5 bytes, handshake 4 bytes, version 2, random 32, sid, ciphers, comp, exts
let o = 5 + 4 + 2 + 32; o += 1 + d[o];
const cl = d.readUInt16BE(o); o += 2;
const ciphers = []; for (let i = 0; i < cl; i += 2) ciphers.push(d.readUInt16BE(o + i)); o += cl;
o += 1 + d[o];
const el = d.readUInt16BE(o); o += 2; const end = o + el; const exts = [];
while (o < end) { const t = d.readUInt16BE(o), l = d.readUInt16BE(o + 2); exts.push(t); o += 4 + l; }
const grease = x => (x & 0x0f0f) === 0x0a0a;
out.hello = { ciphers: ciphers.length, greaseCipher: ciphers.some(grease), exts: exts.map(x => grease(x) ? 'GREASE' : x), };
console.log(JSON.stringify(out));
process.exit(0);
