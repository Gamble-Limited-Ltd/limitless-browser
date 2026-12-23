const { test, expect } = require('@playwright/test');
const crypto = require('crypto');
const zlib = require('zlib');
const { boot } = require('./helpers');

// SV-4 G4-3: the app client for the shared rewrite cache (/rw/ on the relay host). The VPS is a context.route mock; the page's own
// network is a stub libcurl. Calls go straight to LB_rewrite.async(src, pub) unless the test is about a caller.
const RWVER = 'ab'.repeat(32);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'X-LB-Out-Sha', 'access-control-allow-methods': 'GET, PUT, OPTIONS', 'access-control-allow-headers': 'Content-Type, Content-Encoding' };
const script = (tag, kb) => `/*${tag}${'x'.repeat(kb * 1024)}*/ var u = location.href;`;

async function setup(page, { tier = 'prime', on = true, tok = true, stamp = RWVER, ver = RWVER, get = null } = {}) {
  const reqs = [], puts = [];
  const errors = await boot(page);
  await page.route('https://relay.test/rw/**', async (route) => {
    const rq = route.request(), u = rq.url();
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    reqs.push(rq.method() + ' ' + u.replace('https://relay.test/rw/', ''));
    if (rq.method() === 'PUT') { puts.push({ url: u, body: rq.postDataBuffer(), enc: rq.headers()['content-encoding'] }); return route.fulfill({ status: 204, headers: CORS }); }
    if (u.endsWith('/ver')) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ rwVer: ver }) });
    return get ? get(route, u) : route.fulfill({ status: 404, headers: CORS, body: '' });
  });
  await page.evaluate(([tier, on, tok, stamp]) => {
    LB_features.srvRewrite = on; LB_features.tokRewrite = tok; LB_features.rewriteCache = false;
    window.LB_rwVerStamp = stamp;
    window.LB_member = { membership: 'on', plan: { tier } };
    window.LB_relayStatus = () => ({ ours: true, ownRelay: true, fallbackAllowed: false });
    LB_relayTok.cur = { url: 'wss://relay.test/wisp/', token: 'aa.bb.cc', ttl: 300, at: Date.now() };
    LB_relayTok.get = async () => LB_relayTok.cur;
  }, [tier, on, tok, stamp]);
  return { reqs, puts, errors };
}
const rw = (page, src, pub = true) => page.evaluate(([s, p]) => LB_rewrite.async(s, p), [src, pub]);
const stats = (page) => page.evaluate(() => LB_rewrite.stats());
const hit = (text) => (route) => route.fulfill({ status: 200, headers: { ...CORS, 'x-lb-out-sha': sha(text) }, contentType: 'text/javascript', body: text });

test('off by default: no /rw/ request at all', async ({ page }) => {
  const { reqs } = await setup(page, { on: false });
  await rw(page, script('off', 100));
  expect(reqs).toEqual([]);
});

test('hit: server text is returned and verified; a big script does not wait for the Worker', async ({ page }) => {
  const text = '/*SERVER*/';
  const { reqs } = await setup(page, { get: hit(text) });
  expect(await rw(page, script('hit', 300))).toBe(text);
  const s = await stats(page);
  expect(s.srvHit).toBe(1);
  expect(reqs[0]).toBe('GET ver');
  expect(reqs[1]).toMatch(/^GET h\/aa\.bb\.cc\/[0-9a-f]{64}\/ab{1}[0-9a-f]{62}\/i$/);
});

test('a script under 64 KB never asks the server', async ({ page }) => {
  const { reqs } = await setup(page, { get: hit('x') });
  await rw(page, script('small', 40));
  expect(reqs).toEqual([]);
});

test('hash mismatch falls back to the device rewrite', async ({ page }) => {
  const { reqs } = await setup(page, { get: (route) => route.fulfill({ status: 200, headers: { ...CORS, 'x-lb-out-sha': '0'.repeat(64) }, body: '/*BAD*/' }) });
  const out = await rw(page, script('bad', 100), false);
  expect(out).toContain('var u =');
  expect(out).not.toBe('/*BAD*/');
  const s = await stats(page);
  expect(s.srvFail).toBe(1); expect(s.srvHit).toBe(0);
});

test('miss then PUT of the gzip source (prime); the body hash matches the URL', async ({ page }) => {
  const { reqs, puts } = await setup(page);
  const src = script('miss', 100);
  await rw(page, src, true);
  await expect.poll(() => puts.length).toBe(1);
  expect(zlib.gunzipSync(puts[0].body).toString()).toBe(src);
  expect(puts[0].enc).toBe('gzip');
  expect(puts[0].url).toContain('/' + sha(src) + '/' + RWVER + '/i');
  const s = await stats(page);
  expect(s.srvMiss).toBe(1); expect(s.srvPut).toBe(1);
});

test('cardinal reads but never PUTs', async ({ page }) => {
  const { reqs, puts } = await setup(page, { tier: 'cardinal' });
  await rw(page, script('card', 100), true);
  await page.waitForTimeout(400);
  expect(reqs.filter((r) => r.startsWith('GET h/')).length).toBe(1);
  expect(puts).toEqual([]);
});

test('a response that is not public (pub false) never PUTs', async ({ page }) => {
  const { puts } = await setup(page);
  await rw(page, script('priv', 100), false);
  await page.waitForTimeout(400);
  expect(puts).toEqual([]);
});

test('a script response with Set-Cookie is not public: lookup yes, PUT no', async ({ page }) => {
  const { puts, reqs } = await setup(page);
  const O = 'https://srv.test';
  await page.evaluate(([O, body]) => {
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch(url) {
      const html = url === O + '/';
      const b = new TextEncoder().encode(html ? '<html><head><title>s</title><script src="/a.js"></script></head><body>x</body></html>' : body);
      const h = html ? { 'content-type': 'text/html' } : { 'content-type': 'application/javascript', 'set-cookie': 'a=1' };
      return { status: 200, headers: new Headers(h), arrayBuffer: async () => b.buffer.slice(0) };
    } };
    LB_go(O + '/');
  }, [O, script('cookie', 100)]);
  await expect.poll(() => reqs.filter((r) => r.startsWith('GET h/')).length).toBe(1);
  await page.waitForTimeout(500);
  expect(puts).toEqual([]);
});

test('503 five times opens the breaker: no further requests', async ({ page }) => {
  const { reqs } = await setup(page, { get: (route) => route.fulfill({ status: 503, headers: CORS, body: '' }) });
  for (let i = 0; i < 5; i++) await rw(page, script('b' + i, 70), false);
  const n = reqs.length;
  await rw(page, script('b6', 70), false);
  expect(reqs.length).toBe(n);
  expect((await stats(page)).srvFail).toBeGreaterThanOrEqual(5);
  await page.evaluate(() => LB_rewrite.srvReset());
  await rw(page, script('b7', 70), false);
  expect(reqs.length).toBeGreaterThan(n);
});

test('403 stops server use for the session', async ({ page }) => {
  const { reqs } = await setup(page, { get: (route) => route.fulfill({ status: 403, headers: CORS, body: '' }) });
  await rw(page, script('f1', 70), false);
  const n = reqs.length;
  await rw(page, script('f2', 70), false);
  expect(reqs.length).toBe(n);
});

test('rwVer mismatch (server or unstamped build): no lookups', async ({ page }) => {
  const a = await setup(page, { ver: 'cd'.repeat(32) });
  await rw(page, script('v1', 100), false);
  expect(a.reqs).toEqual(['GET ver']);
});
test('an unstamped dev build never asks', async ({ page }) => {
  const { reqs } = await setup(page, { stamp: '' });
  await rw(page, script('v2', 100), false);
  expect(reqs).toEqual([]);
});

test('tokRewrite off: the server is not used', async ({ page }) => {
  const { reqs } = await setup(page, { tok: false });
  await rw(page, script('t', 100), false);
  expect(reqs).toEqual([]);
});

test('a module still gets import.meta.url patched after a server hit', async ({ page }) => {
  const O = 'https://compat.test';
  const mk = (u) => '/*SERVER*/ window.__ran = import.meta.url;';
  const { reqs } = await setup(page, { get: (route) => hit('/*SERVER*/ window.__ran = import.meta.url;')(route) });
  await page.evaluate(([O, big]) => {
    const m = { [O + '/']: ['text/html', '<html><head><title>m</title><script type="module" src="/m.js"></script></head><body>x</body></html>'], [O + '/m.js']: ['application/javascript', big] };
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch(url) {
      const r = m[url] || ['text/plain', 'nope'], b = new TextEncoder().encode(r[1]);
      return { status: m[url] ? 200 : 404, headers: new Headers({ 'content-type': r[0] }), arrayBuffer: async () => b.buffer.slice(0) };
    } };
    LB_go(O + '/');
  }, [O, script('esm', 100) + ' import.meta.url;']);
  let v = null;
  for (let i = 0; i < 60 && !v; i++) { const f = page.frames().find((x) => /^blob:|\/view\/frame\.html/.test(x.url())); if (f) v = await f.evaluate(() => window.__ran).catch(() => null); if (!v) await page.waitForTimeout(100); }
  expect(v).toBe(O + '/m.js');
  expect((await stats(page)).srvHit).toBe(1);
});
