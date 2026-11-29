#!/usr/bin/env node
// CL-19 step 1: what does one fresh HTTPS connection cost in libcurl.js (WASM, Mbed TLS) under the Chromebook profile?
//   node scripts/conn-profile.mjs [--n=8] [--delay=20] [--out=test-results/conn-profile.json]
// Real libcurl.js on the page's main thread, tests/e2e/wispserver.js as relay (--delay ms each way stands in for the 40 ms RTT, because CDP
// network throttling does not touch WebSockets), a local TLS server with a throwaway self-signed cert (temp dir, deleted at the end).
// The WASM has no name section, so function names are not available; the split comes from server-side marks instead:
//   fetch start -> TCP accepted (dispatch + WISP CONNECT) -> ClientHello seen (SNI callback; includes the CA bundle parse, which curl does
//   before the handshake) -> handshake finished (server flight, client cert check + ECDH, Finished) -> fetch rejected/resolved.
// CPU per phase = main-thread JS+wasm sample time from a CDP CPU profile cut at those marks ((program), (idle), (root) left out: under
// 4x throttling (program) is mostly the throttle's own wait, even while the thread is waiting on the network). The self-signed cert fails verification AFTER the
// handshake (curl uses optional verify in Mbed TLS), so the cert check runs against all CAs and the fetch rejects: the control is plain HTTP.
import { createRequire } from 'module';
import { spawn, execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path'; import tls from 'tls'; import http from 'http';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { chromium } = require('@playwright/test');
const { startWisp } = require(path.join(ROOT, 'tests/e2e/wispserver.js'));
const { PROFILES } = require(path.join(ROOT, 'tests/lib/profile.js'));
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const N = +arg('n', 12), DELAY = +arg('delay', 20), OUT = arg('out', '');
const PORT = 8597, med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const r1 = (x) => Math.round(x * 10) / 10;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'connprof-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', path.join(tmp, 'k.pem'), '-out', path.join(tmp, 'c.pem'), '-days', '1', '-subj', '/CN=fixture.test', '-addext', 'subjectAltName=DNS:*.test'], { stdio: 'ignore' });
const marks = new Map();   // key (host or tcp seq) -> {tcp, hello, done}
let cur = null;
const tlsSrv = tls.createServer({ key: fs.readFileSync(path.join(tmp, 'k.pem')), cert: fs.readFileSync(path.join(tmp, 'c.pem')), SNICallback: (name, cb) => { if (cur) cur.hello = Date.now(); cb(null); } }, (s) => { if (cur) cur.done = Date.now(); s.on('error', () => {}); s.on('data', () => {}); s.end('HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok'); });
tlsSrv.on('connection', (s) => { s.on('error', () => {}); if (cur && !cur.tcp) cur.tcp = Date.now(); });
tlsSrv.on('tlsClientError', () => {});
const plainSrv = http.createServer((q, r) => r.end('ok'));
plainSrv.on('connection', () => { if (cur && !cur.tcp) cur.tcp = Date.now(); });
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

const web = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
let browser, wisp;
const cleanup = async () => { try { await browser?.close(); } catch {} try { await wisp?.close(); } catch {} tlsSrv.close(); plainSrv.close(); web.kill(); fs.rmSync(tmp, { recursive: true, force: true }); };
try {
  const tport = await listen(tlsSrv), hport = await listen(plainSrv);
  wisp = await startWisp({ delayMs: DELAY });
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${PORT}/index.html`, { method: 'HEAD' }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  browser = await chromium.launch();
  const prof = PROFILES.chromebook;
  const ctx = await browser.newContext({ viewport: prof.viewport, baseURL: `http://127.0.0.1:${PORT}` });
  await ctx.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 'dev', sha: 'dev', features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true } }) }));
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    // capture the WASM instance exports (libcurl.js keeps Module private) so the CA bundle in its memory can be swapped
    const wrap = (o) => { const e = o && (o.instance || o).exports; if (e && e.get_cacert) window.__wx = e; return o; };
    const i = WebAssembly.instantiate, is = WebAssembly.instantiateStreaming;
    WebAssembly.instantiate = (...a) => i.apply(WebAssembly, a).then(wrap);
    if (is) WebAssembly.instantiateStreaming = (...a) => is.apply(WebAssembly, a).then(wrap);
    window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([performance.timeOrigin + e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch {} });
  await page.goto('/index.html');
  await page.locator('#url').waitFor({ timeout: 30000 });
  for (const sel of ['#lbRelayNo']) if (await page.locator(sel).isVisible().catch(() => false)) await page.locator(sel).click();
  try { await page.locator('#tutorialOverlay button', { hasText: 'Skip tour' }).click({ timeout: 12000 }); } catch {}
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
  const one = (url) => page.evaluate(async (u) => { const t0 = Date.now(); let res; try { const r = await window.LB_queueFetch(u, {}); res = 'ok ' + r.status; } catch (e) { res = (e.lbCode ? 'code ' + e.lbCode : e.message || e.name).toString().slice(0, 60); } return { t0, t1: Date.now(), res }; }, url);
  await one(`http://warm.test:${hport}/`); cur = {}; await one(`https://warm.test:${tport}/`);   // wasm load, JIT warm-up: not measured
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', prof.net);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpuRate });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  const runs = [];
  const caPem = fs.readFileSync(path.join(tmp, 'c.pem'), 'utf8');
  // mode 'full': bundle untouched. 'full+fixture': first certs of the bundle overwritten by the fixture cert (bundle stays ~same size).
  // 'tiny': fixture cert then NUL, so the C side sees a one-cert bundle. Returns the cert count the C side will parse.
  const setCa = (mode) => page.evaluate(([mode, pem]) => {
    const x = window.__wx, h = new Uint8Array(x.memory.buffer), ptr = x.get_cacert(); let n = 0; while (h[ptr + n]) n++;
    if (!window.__ca0) window.__ca0 = h.slice(ptr, ptr + n + 1);
    h.set(window.__ca0, ptr);
    if (mode === 'full') return (new TextDecoder().decode(window.__ca0).match(/BEGIN CERTIFICATE/g) || []).length;
    const enc = new TextEncoder().encode(pem + '\n');
    if (mode === 'tiny') { h.set(enc, ptr); h[ptr + enc.length] = 0; return 1; }
    const txt = new TextDecoder().decode(window.__ca0); let cut = 0; const END = '-----END CERTIFICATE-----';
    while (cut < enc.length) cut = txt.indexOf(END, cut) + END.length + 1;   // all-ASCII bundle: char index = byte index
    h.set(enc, ptr); h.fill(10, ptr + enc.length, ptr + cut);
    return (txt.slice(cut).match(/BEGIN CERTIFICATE/g) || []).length + 1;
  }, [mode, caPem]);
  const variants = [['http', null], ['https full bundle, cert untrusted', 'full'], ['https full bundle + fixture CA', 'full+fixture'], ['https tiny CA (fixture only)', 'tiny']];
  const certs = {};
  for (const [vi, [name, mode]] of variants.entries()) {
    if (mode) certs[name] = await setCa(mode);
    for (let i = 0; i < N; i++) { cur = {}; const m = cur; const r = await one(mode ? `https://v${vi}x${i}.test:${tport}/` : `http://h${i}.test:${hport}/`); if (mode) await new Promise((r2) => setTimeout(r2, 30)); runs.push({ kind: name, ...r, ...m }); }
  }
  const { profile } = await cdp.send('Profiler.stop'); const pEnd = Date.now();   // profile end is taken as now
  const lt = await page.evaluate(() => window.__lt);
  // busy intervals (epoch ms) from the profile: every sample that is not "(idle)"
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let t = pEnd - (profile.endTime - profile.startTime) / 1000; const iv = [];
  for (let i = 0; i < profile.samples.length; i++) { t += (profile.timeDeltas[i] || 0) / 1000; const cf = byId.get(profile.samples[i]).callFrame; iv.push({ t, w: (profile.timeDeltas[i + 1] || 100) / 1000, fn: cf.functionName, url: cf.url }); }
  const cpu = (a, b, pred = () => true) => iv.reduce((s, x) => (x.t >= a && x.t < b && !/^\((idle|program|root)\)$/.test(x.fn) && pred(x) ? s + x.w : s), 0);
  const isWasm = (x) => /^wasm-function|\.wasm/.test(x.fn + x.url) || /^\d+$/.test(x.fn);
  const rows = {};
  for (const kind of variants.map((v) => v[0])) {
    const rr = runs.filter((r) => r.kind === kind);
    const ph = (r) => kind !== 'http' && r.hello && r.done
      ? [['dispatch + WISP CONNECT', r.t0, r.tcp], ['CA parse + ClientHello out', r.tcp, r.hello], ['handshake (cert check, ECDH, Finished)', r.hello, r.done], ['after handshake, until fetch settles', r.done, r.t1]]
      : [['dispatch + WISP CONNECT', r.t0, r.tcp || r.t1], ['request, response, settle', r.tcp || r.t0, r.t1]];
    rows[kind] = { total: med(rr.map((r) => r.t1 - r.t0)), totalCpu: med(rr.map((r) => cpu(r.t0, r.t1))), wasmCpu: med(rr.map((r) => cpu(r.t0, r.t1, isWasm))), results: [...new Set(rr.map((r) => r.res))], phases: {} };
    for (const r of rr) for (const [n, a, b] of ph(r)) { (rows[kind].phases[n] ||= { wall: [], cpu: [] }); rows[kind].phases[n].wall.push(b - a); rows[kind].phases[n].cpu.push(cpu(a, b)); }
  }
  const all = runs.filter((r) => r.kind !== 'http'), a0 = Math.min(...all.map((r) => r.t0)), a1 = Math.max(...all.map((r) => r.t1));
  const top = new Map(); for (const x of iv) if (x.t >= a0 && x.t < a1 && x.fn !== '(idle)') { const k = x.fn || '(anon)'; top.set(k, (top.get(k) || 0) + x.w); }
  const longTasks = lt.filter(([s]) => s >= a0 && s <= a1).map(([s, d]) => Math.round(d));
  const out = { settings: { cpuRate: prof.cpuRate, net: prof.net, wispDelayEachWayMs: DELAY, n: N, chromium: browser.version() }, rows: {}, topSelf: [...top].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, Math.round(v)]), httpsLongTasksMs: longTasks, runs };
  console.log(`profile: ${prof.cpuRate}x CPU, ${prof.net.downloadThroughput * 8 / 1e6}/${prof.net.uploadThroughput * 8 / 1e6} Mbit/s, WISP delay ${DELAY} ms each way, N=${N}, medians, ms`);
  for (const kind of variants.map((v) => v[0])) {
    const k = rows[kind]; out.rows[kind] = { total: r1(k.total), cpu: r1(k.totalCpu), wasmCpu: r1(k.wasmCpu), results: k.results, phases: {} };
    console.log(`\n${kind} (${certs[kind] || 0} CA certs parsed per connection): total ${r1(k.total)} ms, JS+wasm CPU ${r1(k.totalCpu)} ms (of which wasm ${r1(k.wasmCpu)}), results ${k.results.join(' | ')}`);
    for (const [n, v] of Object.entries(k.phases)) { const w = med(v.wall), c = med(v.cpu); out.rows[kind].phases[n] = { wall: r1(w), cpu: r1(c) }; console.log(`  ${n.padEnd(42)} wall ${String(r1(w)).padStart(7)}  cpu ${String(r1(c)).padStart(7)}  ${Math.round(100 * w / k.total)}% of total`); }
  }
  console.log('\ntop self time (ms, whole https run):', out.topSelf.map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('main-thread long tasks during https run (ms):', longTasks.join(' '));
  if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); }
} finally { await cleanup(); }
