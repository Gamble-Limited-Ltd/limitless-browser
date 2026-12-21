// EN-1 spike step 4 numbers (run by hand, skipped otherwise): LB_EN1_MEASURE=1 npx playwright test tests/e2e/en1-measure.spec.js --project=chromium --workers=1
// Boot cost on vs off (page thread at 4x CPU), matched engine start in the Worker, handshake time old engine vs matched engine in the Worker
// (a fresh session = a fresh connection each rep; CDP cannot throttle Workers, so these are 1x and the ratio is what counts).
const { test } = require('@playwright/test');
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { boot } = require('./helpers');
const { startWisp } = require('./wispserver');
const PROFILES = require('../../vendor/chromematch/profiles.json');

test.skip(!process.env.LB_EN1_MEASURE, 'measurement run, LB_EN1_MEASURE=1');
test.describe.configure({ mode: 'serial' });
const REPS = Number(process.env.LB_EN1_REPS || 15);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const UA = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';
let wisp, srv, port, dir;
test.beforeAll(async () => {
  wisp = await startWisp();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-en1m-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', ...(process.env.LB_EN1_KEY === 'rsa' ? ['rsa:2048'] : ['ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1']), '-nodes', '-days', '2', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
  srv = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (_, res) => res.end('ok'));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
});
test.afterAll(async () => { srv.closeAllConnections(); srv.close(); await wisp.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function open(page, { on, noVerify, cpu, worker = true, token }) {
  if (token) await page.context().route('**/_lb/relay-token', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: wisp.url, token: 'T1', ttl: 300 }) }));   // the first swap then takes the Worker path, as in prod
  if (noVerify) await page.context().route('**/vendor/chromematch/profiles.json', (r) => r.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ ...PROFILES, majors: PROFILES.majors.map((m) => ({ ...m, curl: { ...m.curl, _noVerify: true } })) }) }));
  await page.addInitScript((ua) => { Object.defineProperty(navigator, 'userAgent', { get: () => ua }); }, UA);
  if (cpu > 1) { const c = await page.context().newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
  await page.addInitScript(() => { window.__lt = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt += e.duration; }).observe({ type: 'longtask', buffered: true }); } catch (_) {} });
  await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: worker, chromeMatch: on } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.waitForTimeout(3000);   // the matched session starts after boot: its main-thread cost lands here too
  return page.evaluate(() => ({ load: performance.getEntriesByType('navigation')[0].loadEventEnd, longtask: window.__lt, viaWorker: !!(LB_chromeMatch.session && LB_chromeMatch.session.sid) }));
}
// fetch time in ms; errors count too (cert verify failure comes after the key exchange and the certificate parse, same point in both engines)
const timed = (page, which, url) => page.evaluate(async ([w, u]) => {
  const s = w === 'old' ? LB_net.curl : LB_chromeMatch.session, t = performance.now();
  try { const r = await s.fetch(u, { headers: { accept: '*/*' } }); await r.text(); return [performance.now() - t, 'ok']; } catch (e) { return [performance.now() - t, String(e.message).slice(0, 60)]; }
}, [which, url]);
async function swap(page) {
  await page.evaluate(() => { window.__prevM = LB_chromeMatch.session; });
  const t = await page.evaluate(async (u) => { const t = performance.now(); await LB_swapSession(u); return t; }, wisp.url);
  const ms = await page.evaluate(async (t) => { while (!LB_chromeMatch.session || LB_chromeMatch.session === window.__prevM) await new Promise((r) => setTimeout(r, 5)); return performance.now() - t; }, t);
  return ms;
}

for (const worker of [true, false]) test(`handshake, curlWorker ${worker}`, async ({ page }) => {
  test.setTimeout(600000);
  await open(page, { on: true, noVerify: false, worker });
  const url = 'https://127.0.0.1:' + port + '/', old = [], mat = [], start = [];
  let lt0 = 0;
  for (let i = 0; i < REPS + 2; i++) {
    start.push(await swap(page));
    if (i === 1) lt0 = await page.evaluate(() => window.__lt);   // after the cold start of the matched engine
    const o = await timed(page, 'old', url), m = await timed(page, 'm', url);
    if (i >= 2) { old.push(o[0]); mat.push(m[0]); }
    if (i === 0) console.log('EN1 first results', JSON.stringify([o[1], m[1]]));
  }
  console.log('EN1', JSON.stringify({ curlWorker: worker, kind: 'to cert error', old: med(old), matched: med(mat), ratio: med(mat) / med(old), swapReadyMedian: med(start.slice(2)), coldStart: start[0], mainThreadLongtaskAfterCold: (await page.evaluate(() => window.__lt)) - lt0, oldAll: old.map(Math.round), matAll: mat.map(Math.round) }));
});
test('handshake to the end (matched, _noVerify)', async ({ page }) => {
  test.setTimeout(600000);
  await open(page, { on: true, noVerify: true });
  const url = 'https://127.0.0.1:' + port + '/', mat = [];
  for (let i = 0; i < REPS + 2; i++) { await swap(page); const m = await timed(page, 'm', url); if (i >= 2) mat.push(m[0]); if (i === 0) console.log('EN1 first', JSON.stringify(m[1])); }
  console.log('EN1', JSON.stringify({ kind: 'full handshake+GET, matched', median: med(mat), all: mat.map(Math.round) }));
});
for (const cpu of [1, 4]) test(`boot, cpu ${cpu}x`, async ({ browser }) => {
  test.setTimeout(900000);
  const r = { off: [], on: [] };
  for (let i = 0; i < REPS; i++) for (const on of [false, true]) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    r[on ? 'on' : 'off'].push(await open(page, { on, noVerify: false, cpu, token: true }));
    await ctx.close();
  }
  const m = (k, f) => med(r[k].map((x) => x[f]));
  console.log('EN1', JSON.stringify({ kind: 'boot', cpu, loadOff: m('off', 'load'), loadOn: m('on', 'load'), loadDelta: m('on', 'load') - m('off', 'load'),
    longtaskOff: m('off', 'longtask'), longtaskOn: m('on', 'longtask'), longtaskDelta: m('on', 'longtask') - m('off', 'longtask'), onViaWorker: r.on.filter((x) => x.viaWorker).length, all: r }));
});
