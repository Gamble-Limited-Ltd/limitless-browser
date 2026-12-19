// Applies a captured profile to a libcurl.js build, requests the local echo (scripts/lib/tls-echo.mjs), compares JA4 + Akamai h2 to the capture.
// Usage: node profile.mjs <build-dir> <major> [port]   (needs Playwright Chromium only as the page that runs the wasm; no internet, no relay)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { startEcho } from '../../lib/tls-echo.mjs';
const dir = path.resolve(process.argv[2]), major = Number(process.argv[3]), port = Number(process.argv[4] || 8720);
const here = path.dirname(fileURLToPath(import.meta.url));
const prof = JSON.parse(readFileSync(path.join(here, '../../../vendor/chromematch/profiles.json'), 'utf8')).majors.find((m) => m.major === major);
if (!prof) throw new Error('no profile for ' + major);
writeFileSync(path.join(dir, 'index.html'), '<!doctype html><script src="libcurl.js"></script>');
const echo = startEcho(port + 2);
const srv = spawn('python3', ['-I', path.join(here, 'server.py'), dir, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const res = {};
try {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('console', (m) => process.env.V && console.log('page:', m.text()));
  await p.goto(`http://127.0.0.1:${port}/index.html`);
  await p.evaluate(async (port) => { await libcurl.load_wasm('/libcurl.wasm'); libcurl.transport = 'wsproxy'; libcurl.set_websocket(`ws://127.0.0.1:${port}/ws/`); }, port);
  res.out = await p.evaluate(async ([port, curl]) => {
    const s = new libcurl.HTTPSession(); s.set_profile({ ...curl, _noVerify: true });
    try { const r = await s.fetch('https://127.0.0.1:' + (port + 2) + '/json', { headers: { 'user-agent': 'x', accept: '*/*', 'accept-language': 'en-US,en;q=0.9' } }); return { status: r.status, body: await r.text() }; }
    catch (e) { return { error: String(e).slice(0, 200) }; }
  }, [port, prof.curl]);
  await b.close();
} finally { srv.kill(); }
const got = res.out.body ? JSON.parse(res.out.body) : {};
const out = { major, request: res.out.error || res.out.status, ours: { headers: got.headers, exts: got.exts, ja4: got.ja4, akamai: got.akamai }, chrome: { ja4: prof.ja4, akamai: prof.akamai }, ja4Equal: got.ja4 === prof.ja4, akamaiEqual: got.akamai === prof.akamai };
console.log(JSON.stringify(out, null, 1)); echo.close(); process.exit(out.ja4Equal && out.akamaiEqual ? 0 : 1);
