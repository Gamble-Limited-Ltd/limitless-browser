// LD-3a experiment (docs/1.3/specs/03-loading-times.md). Standalone, no product code.
// Fixture HTML is delivered in 5 byte-chunks 200 ms apart; variants: 1 blob, 2 document.write, 3 SW ReadableStream.
// Run: PW=/path/to/node_modules node scripts/proto/streamdoc-bench.mjs [runs]
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire((process.env.PW || '/home/thestrongest/Browser/node_modules') + '/x.js');
const { chromium } = require('playwright-core');
const PORT = 8594, FX = 8595, RUNS = +process.argv[2] || 5, CHUNKS = 5, GAP = 200;
const fx = spawn('node', [new URL('../../tests/fixtures/sites/server.js', import.meta.url).pathname], { env: { ...process.env, PORT: FX }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const get = (path) => new Promise((res, rej) => http.get({ port: FX, host: '127.0.0.1', path, headers: { 'accept-encoding': 'identity' } }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => res(Buffer.concat(b))); }).on('error', rej));

const SW = `const ctl = {};
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const feed = (c, d) => (d.t === 'chunk' ? c.enqueue(new Uint8Array(d.b)) : c.close());
self.addEventListener('message', (e) => { const d = e.data; if (d.t === 'open') ctl[d.id] = { q: [] }; else if (ctl[d.id].c) feed(ctl[d.id].c, d); else ctl[d.id].q.push(d); });
self.addEventListener('fetch', (e) => { const m = new URL(e.request.url).pathname.match(/^\\/sw\\/doc\\/(\\w+)/); if (!m || e.request.mode !== 'navigate') return;
  const s = ctl[m[1]];
  e.respondWith(new Response(new ReadableStream({ start(c) { s.c = c; s.q.forEach((d) => feed(c, d)); s.q = []; } }), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); });`;
const HOST = `<!doctype html><meta charset=utf-8><body style="margin:0"><iframe id=f style="width:1000px;height:700px;border:0"></iframe><script>
const BASE = '<base href="http://127.0.0.1:${PORT}/">';
const inject = (s) => s.replace(/<head([^>]*)>/i, (m) => m + BASE); // stand-in for the runtime script the product puts first in head
async function chunks(page, onChunk) { const r = await fetch('/raw/' + page); const rd = r.body.getReader(), dec = new TextDecoder(); let first = true;
  for (;;) { const { done, value } = await rd.read(); if (done) break; onChunk(value, dec, first); first = false; } }
window.run = async (variant, page) => { const f = document.getElementById('f'); const loaded = new Promise((r) => (f.onload = r));
  if (variant === 1) { const parts = []; await chunks(page, (v) => parts.push(v)); console.log('bodyEnd'); const t = inject(await new Blob(parts).text()); f.src = URL.createObjectURL(new Blob([t], { type: 'text/html' })); await loaded; }
  if (variant === 2) { const d = f.contentDocument; d.open(); let first = true; await chunks(page, (v, dec) => { const s = dec.decode(v, { stream: true }); d.write(first ? inject(s) : s); first = false; }); console.log('bodyEnd'); d.close(); await new Promise((r) => (f.contentWindow.document.readyState === 'complete' ? r() : f.contentWindow.addEventListener('load', r))); }
  if (variant === 3) { const reg = await navigator.serviceWorker.ready, id = 'd' + Math.random().toString(36).slice(2, 8), sw = reg.active; sw.postMessage({ t: 'open', id }); f.src = '/sw/doc/' + id; const enc = new TextEncoder(); let first = true;
    await chunks(page, (v, dec) => { const s = dec.decode(v, { stream: true }); sw.postMessage({ t: 'chunk', id, b: enc.encode(first ? inject(s) : s).buffer }); first = false; }); console.log('bodyEnd'); sw.postMessage({ t: 'end', id }); await loaded; } };
navigator.serviceWorker.register('/sw/sw.js', { scope: '/sw/' });
</script>`;
const srv = http.createServer(async (req, res) => {
  const u = req.url;
  if (u === '/sw/host') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(HOST); }
  if (u === '/sw/sw.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(SW); }
  const m = u.match(/^\/raw\/(\w+)/);
  if (m) { const b = await get('/' + m[1]); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); const n = Math.ceil(b.length / CHUNKS);
    for (let i = 0; i < CHUNKS; i++) { res.write(b.subarray(i * n, (i + 1) * n)); if (i < CHUNKS - 1) await new Promise((r) => setTimeout(r, GAP)); } return res.end(); }
  const p = http.request({ port: FX, host: '127.0.0.1', path: u, method: req.method, headers: { ...req.headers, host: '127.0.0.1:' + FX, 'accept-encoding': 'identity' } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on('error', () => { res.writeHead(502); res.end(); }); req.pipe(p);
}).listen(PORT);

const med = (a) => { const s = a.filter((x) => !isNaN(x)).sort((x, y) => x - y); return s.length ? Math.round(s[Math.floor(s.length / 2)]) : NaN; };
const browser = await chromium.launch();
const out = [], sizes = {};
for (const pg of ['news', 'app', 'article', 'grid']) sizes[pg] = (await get('/' + pg)).length;
const biggest = ['article', 'grid'].sort((a, b) => sizes[b] - sizes[a])[0];
for (const page of ['news', 'app', biggest]) for (const variant of [1, 2, 3]) {
  const R = { fcp: [], dcl: [], shown: [], early: [], total: [] };
  for (let i = 0; i < RUNS; i++) {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(`http://127.0.0.1:${PORT}/sw/host`); await p.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await cdp.send('Page.enable'); await cdp.send('Page.setLifecycleEventsEnabled', { enabled: true });
    const main = (await cdp.send('Page.getFrameTree')).frameTree.frame.id; let t0, bodyEnd = Infinity, fcp = NaN, dcl = NaN; const reqs = [];
    const now = () => performance.now();
    cdp.on('Page.lifecycleEvent', (e) => { if (e.frameId === main) return; if (e.name === 'firstContentfulPaint' && isNaN(fcp)) fcp = now() - t0; if (e.name === 'DOMContentLoaded') dcl = now() - t0; });
    p.on('console', (m) => { if (m.text() === 'bodyEnd') bodyEnd = now(); });
    p.on('request', (r) => { if (r.frame() !== p.mainFrame() && !r.url().startsWith('blob:') && !r.url().includes('/sw/doc/')) reqs.push(now()); });
    t0 = now(); await p.evaluate(([v, pg]) => window.run(v, pg), [variant, page]); const shown = now() - t0; await new Promise((r) => setTimeout(r, 300));
    R.fcp.push(fcp); R.dcl.push(dcl); R.shown.push(shown); R.early.push(reqs.filter((t) => t < bodyEnd).length); R.total.push(reqs.length); await ctx.close();
  }
  out.push({ page, variant, bytes: sizes[page], fcp: med(R.fcp), dcl: med(R.dcl), shown: med(R.shown), early: med(R.early), total: med(R.total) });
  console.error(JSON.stringify(out.at(-1)));
}
// mid-tag check: splits inside a tag, an attribute value, a script and a multibyte char must give the same DOM as one write
const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(`http://127.0.0.1:${PORT}/sw/host`);
const mid = await p.evaluate(() => { const parts = ['<!doctype html><html><head><title>t</title></he', 'ad><body><div cla', 'ss="a b" data-x="1>', '2"><p>café <b', '>x</b></p><scr', 'ipt>document.title="s"</sc', 'ript></div>']; const run = (arr) => { const f = document.createElement('iframe'); document.body.append(f); const d = f.contentDocument; d.open(); arr.forEach((s) => d.write(s)); d.close(); return d.documentElement.outerHTML; }; const a = run(parts), b = run([parts.join('')]); return { same: a === b }; });
console.log(JSON.stringify({ sizes, biggest, mid }));
console.table(out);
await browser.close(); srv.close(); fx.kill();
