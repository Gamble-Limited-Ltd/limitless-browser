// EN-1 step 4: features.chromeMatch with features.curlWorker. The matched engine (BoringSSL libcurl.js) runs inside app/curl-worker.js and
// sends the same Chrome profile as the main thread. Real WISP relay on localhost (wispserver.js) in front of the TLS echo fixture
// (scripts/lib/tls-echo.mjs: JA4 + Akamai HTTP/2) and of a small https server for zstd, HTTP/1.1 only and TLS 1.2 only.
const { test, expect } = require('@playwright/test');
const https = require('https');
const zlib = require('zlib');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { boot } = require('./helpers');
const { startWisp } = require('./wispserver');

const PROFILES = require('../../vendor/chromematch/profiles.json');
test.describe.configure({ mode: 'serial' });   // one echo port and one relay for the file
let wisp, echo, srv, srvPort, dir;
const ECHO_PORT = 8741 + Number(process.env.LB_E2E_PORT || 8599) % 50;

test.beforeAll(async () => {
  wisp = await startWisp();
  echo = (await import('../../scripts/lib/tls-echo.mjs')).startEcho(ECHO_PORT);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-en1-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
  // HTTP/1.1 only (no h2 in ALPN), TLS 1.2 only, zstd body
  srv = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')), maxVersion: 'TLSv1.2', ALPNProtocols: ['http/1.1'] }, (req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'zstd', 'x-http': req.httpVersion });
    res.end(zlib.zstdCompressSync(Buffer.from('zstd ok ' + 'x'.repeat(5000))));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  srvPort = srv.address().port;
});
test.afterAll(async () => { srv.closeAllConnections(); srv.close(); echo.close(); await wisp.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// profiles.json with the smoke-only _noVerify added (the fixtures use a self-signed cert); the page picks the profile for its own Chrome major
async function start(page) {
  await page.context().route('**/vendor/chromematch/profiles.json', (r) => r.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ ...PROFILES, majors: PROFILES.majors.map((m) => ({ ...m, curl: { ...m.curl, _noVerify: true } })) }) }));
  if (process.env.V) page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: true, chromeMatch: true } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36' }); });
  await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
  await page.waitForFunction(() => window.LB_chromeMatch.session && window.LB_chromeMatch.session.sid, null, { timeout: 30000 });
  return errors;
}
const matchedGet = (page, url) => page.evaluate(async (u) => {
  const before = LB_CurlWorker.stats.fetches;
  const r = await LB_chromeMatch.session.fetch(u, { headers: { 'user-agent': 'x', accept: '*/*' } });
  return { status: r.status, headers: Object.fromEntries(r.headers), body: await r.text(), viaWorker: LB_CurlWorker.stats.fetches - before };
}, url);

test('on + curlWorker: the Worker sends the Chrome profile (JA4 and HTTP/2 equal the capture)', async ({ page }) => {
  const errors = await start(page);
  const r = await matchedGet(page, 'https://127.0.0.1:' + ECHO_PORT + '/json');
  expect(r.viaWorker, 'the matched fetch must run in the Worker').toBe(1);
  expect(await page.evaluate(() => LB_CurlWorker.stats.created)).toBe(2);   // the browsing session and the matched one
  const got = JSON.parse(r.body), want = PROFILES.majors.find((m) => m.major === 156);
  expect(got.ja4).toBe(want.ja4); expect(got.akamai).toBe(want.akamai);
  expect(got.alpn).toBe('h2');
  expect(errors).toEqual([]);
});

test('on + curlWorker: zstd decodes; HTTP/1.1-only and TLS 1.2-only still connect', async ({ page }) => {
  await start(page);
  const r = await matchedGet(page, 'https://127.0.0.1:' + srvPort + '/');
  expect(r.status).toBe(200); expect(r.headers['x-http']).toBe('1.1');
  expect(r.body.startsWith('zstd ok xxxx')).toBe(true); expect(r.body.length).toBe(5008);
  expect(r.viaWorker).toBe(1);
});

// EN-1 spike finding: closing a matched session in the same tick as its last response crashed the renderer (a request's deferred cleanup ran twice).
test('main-thread matched engine: close() right after a response does not crash the page', async ({ page }) => {
  await page.context().route('**/vendor/chromematch/profiles.json', (r) => r.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ ...PROFILES, majors: PROFILES.majors.map((m) => ({ ...m, curl: { ...m.curl, _noVerify: true } })) }) }));
  await boot(page, { features: { ownRelay: true, ownSockets: 4, chromeMatch: true } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36' }); });
  await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
  await page.waitForFunction(() => window.LB_chromeMatch.session, null, { timeout: 30000 });
  for (let i = 0; i < 4; i++) {
    const r = await page.evaluate(async (u) => { const s = LB_chromeMatch.session; const r = await s.fetch(u, {}); const b = await r.text(); s.close(); return b.length; }, 'https://127.0.0.1:' + srvPort + '/');
    expect(r).toBe(5008);
    await page.waitForTimeout(300);
    await page.evaluate((u) => window.LB_swapSession(u), wisp.url);   // a fresh matched session for the next round
    await page.waitForFunction(() => window.LB_chromeMatch.session, null, { timeout: 30000 });
  }
  expect(await page.evaluate(() => 1 + 1)).toBe(2);
});
