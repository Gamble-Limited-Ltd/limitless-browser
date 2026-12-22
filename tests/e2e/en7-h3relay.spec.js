const { test, expect } = require('@playwright/test');
const http = require('http');
const { spawnSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { boot } = require('./helpers');
const { startWisp } = require('./wispserver');

// EN-7 (features.h3Relay): the real bridge (deploy/h3bridge) in front of the test WISP relay, a real WebTransport session from the curl Worker.
// Needs the bridge binary: LB_H3_BIN, or ~/.cache/limitless-gate/h3bridge (built by scripts/build-h3bridge.sh). Without it only the fallback tests run.
const BIN = process.env.LB_H3_BIN || path.join(os.homedir(), '.cache/limitless-gate/h3bridge');
const has = fs.existsSync(BIN);
let wisp, web, port, dir, bridge, udp, hash;
const BIG = crypto.randomBytes(700000);

test.beforeAll(async () => {
  wisp = await startWisp();
  web = http.createServer((req, res) => {
    if (req.url === '/big') { res.end(BIG); return; }
    if (req.method === 'POST') { const h = crypto.createHash('sha1'); req.on('data', (d) => h.update(d)); req.on('end', () => res.end(h.digest('hex'))); return; }
    res.end('hello ' + req.url);
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); port = web.address().port;
  if (!has) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-h3-'));
  const c = path.join(dir, 'c.pem'), k = path.join(dir, 'k.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '10', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', k, '-out', c]);
  hash = [...crypto.createHash('sha256').update(new crypto.X509Certificate(fs.readFileSync(c)).raw).digest()];
  udp = 20000 + Math.floor(Math.random() * 20000);
  bridge = spawn(BIN, [], { env: { CERT: c, KEY: k, LISTEN: `127.0.0.1:${udp}`, RELAY_WS: wisp.url }, stdio: ['ignore', 'ignore', 'pipe'] });
  await new Promise((ok, ko) => { bridge.stderr.on('data', (d) => /listening/.test(d) && ok()); bridge.on('exit', ko); });
});
test.afterAll(async () => { if (bridge) bridge.kill(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); web.closeAllConnections(); await new Promise((r) => web.close(r)); await wisp.close(); });

async function start(page, { on = true, url } = {}) {
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: true, h3Relay: true } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(async ([ws, own, on, test]) => {
    window.LB_h3Test = test;
    if (on) window.LB_ls.setItem('limitless:h3relay:v1', '1');
    window.LB_CurlWorker.token(ws, { url: ws, token: 'test', at: Date.now(), ttl: 3600 });
    await window.LB_swapSession(ws);
  }, [wisp.url, null, on, { url, hash }]);
  return errors;
}
const get = (page, p, o) => page.evaluate(async ([p, port, o]) => {
  try { const r = await window.LB_queueFetch('http://127.0.0.1:' + port + p, o || {}); const d = new Uint8Array(await crypto.subtle.digest('SHA-1', r.buf)); return { n: r.buf.byteLength, t: new TextDecoder().decode(r.buf.slice(0, 60)), sha: [...d].map((x) => x.toString(16).padStart(2, '0')).join('') }; } catch (e) { return { err: e.message }; }
}, [p, port, o]);
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex');

test('switch on: pages load over HTTP/3, big bodies arrive whole both ways', async ({ page }) => {
  test.skip(!has, 'no bridge binary');
  await start(page, { url: `https://127.0.0.1:${udp}/wt` });
  expect((await get(page, '/a')).t).toBe('hello /a');
  expect(await page.evaluate(() => window.LB_relayStatus().h3)).toBe('on');
  const all = await Promise.all([0, 1, 2, 3].map((i) => get(page, '/big?' + i).then(() => get(page, '/big'))));
  for (const r of all) expect(r.sha).toBe(sha(BIG));
  const body = 'x'.repeat(400000);
  expect((await get(page, '/up', { method: 'POST', body })).t).toBe(sha(body));
  // the bridge passed the page's own subprotocols on: the relay stays the one that checks the token
  expect(wisp.stats.protos.some((p) => /lb\.v1.*lbt\.test/.test(p))).toBe(true);
});

test('nothing answers on UDP: the page still loads over the normal connection, and the block is remembered', async ({ page }) => {
  await start(page, { url: 'https://127.0.0.1:9/wt' });
  const t0 = Date.now();
  expect((await get(page, '/b')).t).toBe('hello /b');
  expect(Date.now() - t0).toBeLessThan(6000);
  expect(await page.evaluate(() => window.LB_relayStatus().h3)).toBe('blocked');
  expect(await page.evaluate(() => window.LB_h3.cfg())).toBe(null);
});

test('switch off (default): no WebTransport is opened', async ({ page }) => {
  await start(page, { on: false, url: `https://127.0.0.1:${udp || 9}/wt` });
  expect((await get(page, '/c')).t).toBe('hello /c');
  expect(await page.evaluate(() => [window.LB_relayStatus().h3, window.LB_h3.state])).toEqual(['off', null]);
});

test('bridge dies mid-session: the next request works again', async ({ page }) => {
  test.skip(!has, 'no bridge binary');
  await start(page, { url: `https://127.0.0.1:${udp}/wt` });
  expect((await get(page, '/d')).t).toBe('hello /d');
  bridge.kill('SIGKILL');
  await expect.poll(async () => (await get(page, '/e')).t, { timeout: 45000 }).toBe('hello /e');
});
