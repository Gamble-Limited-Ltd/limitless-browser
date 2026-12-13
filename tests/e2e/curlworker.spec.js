const { test, expect } = require('@playwright/test');
const http = require('http');
const { boot } = require('./helpers');
const { startWisp } = require('./wispserver');

// features.curlWorker (docs/1.2/SWCURL-DESIGN.md 2): libcurl runs in app/curl-worker.js. These tests use the real libcurl.js and a real
// WebSocket WISP relay on localhost, so the worker path is exercised end to end (page.routeWebSocket does not reach Worker sockets).
let wisp, web, port;
const BIG = Buffer.alloc(300000); for (let i = 0; i < BIG.length; i++) BIG[i] = (i * 7) & 255;
test.beforeAll(async () => {
  wisp = await startWisp();
  web = http.createServer((req, res) => {
    if (req.url === '/big') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': BIG.length }); res.end(BIG); }
    else if (req.url === '/slow') { res.writeHead(200, { 'content-length': 10 }); res.write('abc'); /* never finishes */ }
    else if (req.url === '/echo') { let b = ''; req.on('data', (d) => b += d); req.on('end', () => { res.setHeader('x-method', req.method); res.setHeader('set-cookie', ['a=1', 'b=2']); res.end(b); }); }
    else { res.setHeader('content-type', 'text/plain'); res.end('hello ' + req.url); }
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  port = web.address().port;
});
test.afterAll(async () => { web.closeAllConnections && web.closeAllConnections(); await new Promise((r) => web.close(r)); await wisp.close(); });

async function start(page, curlWorker) {
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
  return errors;
}
const get = (page, path, o) => page.evaluate(async ([p, port, o]) => {
  try { const r = await window.LB_queueFetch('http://127.0.0.1:' + port + p, o || {}); return { s: r.status, n: r.buf.byteLength, t: new TextDecoder().decode(r.buf.slice(0, 40)), h: r.headers }; }
  catch (e) { return { err: e.message, name: e.name, cat: e.lbCat, code: e.lbCode }; }
}, [path, port, o]);

test('default off: libcurl stays on the main thread and no Worker is created', async ({ page }) => {
  const errors = await start(page, undefined);
  expect(await page.evaluate(() => window.LB_features.curlWorker)).toBe(false);
  expect((await get(page, '/a')).t).toBe('hello /a');
  expect(await page.evaluate(() => window.LB_CurlWorker.stats)).toEqual({ created: 0, fetches: 0 });
  expect(errors).toEqual([]);
});

test('on: requests go through the Worker, bodies are intact, headers and POST work', async ({ page }) => {
  const errors = await start(page, true);
  expect((await get(page, '/a')).t).toBe('hello /a');
  const big = await page.evaluate(async (port) => { const r = await window.LB_queueFetch('http://127.0.0.1:' + port + '/big', {}); const a = new Uint8Array(r.buf); let ok = a.length === 300000; for (let i = 0; i < a.length && ok; i++) if (a[i] !== ((i * 7) & 255)) ok = false; return { n: a.length, ok }; }, port);
  expect(big).toEqual({ n: 300000, ok: true });
  const post = await get(page, '/echo', { method: 'POST', body: 'payload', headers: { 'content-type': 'text/plain' } });
  expect(post.t).toBe('payload'); expect(post.h['x-method']).toBe('POST');
  const st = await page.evaluate(() => window.LB_CurlWorker.stats);
  expect(st.created).toBeGreaterThanOrEqual(1); expect(st.fetches).toBeGreaterThanOrEqual(3);
  expect(wisp.stats.connects).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('on: lbCat/lbCode errors and AbortError cross the boundary', async ({ page }) => {
  await start(page, true);
  const dead = await page.evaluate(async () => { try { await window.LB_queueFetch('http://127.0.0.1:1/', {}); return null; } catch (e) { return { m: e.message, cat: e.lbCat, code: e.lbCode }; } });
  expect(dead && dead.m, JSON.stringify(dead)).toContain('error code');
  expect(dead.cat).toBeTruthy(); expect(dead.code).toBeGreaterThan(0);
});

test('on: a deadline abort reaches the worker, rejects as TimeoutError and frees the slot', async ({ page }) => {
  await start(page, true);
  const r = await page.evaluate(async (port) => {
    window.LB_deadlines.body = 500;   // runQueue aborts the job's own AbortController at this deadline
    try { await window.LB_queueFetch('http://127.0.0.1:' + port + '/slow', {}); return 'finished'; } catch (e) { return e.name + ':' + e.lbCat; }
  }, port);
  expect(r).toBe('TimeoutError:timeout');
  expect((await get(page, '/after')).t).toBe('hello /after');
});

test('on: the session swap retires the old worker session and the new one works', async ({ page }) => {
  await start(page, true);
  await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
  expect((await get(page, '/b')).t).toBe('hello /b');
  expect(await page.evaluate(() => window.LB_CurlWorker.stats.created)).toBeGreaterThanOrEqual(2);
});

test('on: a worker script that cannot load falls back to the main thread', async ({ page }) => {
  await page.route('**/curl-worker.js*', (r) => r.fulfill({ status: 404, body: 'no' }));
  await start(page, true);
  expect((await get(page, '/c')).t).toBe('hello /c');
  expect(await page.evaluate(() => window.LB_CurlWorker.stats.created)).toBe(0);
});

test('on: our relay sockets in the Worker carry lb.v1 + lbt.<token>, and a renewed token is used for new sockets', async ({ page }) => {
  let tok = 'T1';
  await page.route('**/_lb/relay-token', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: wisp.url, token: tok, ttl: 300 }) }));
  await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: true } });
  await page.evaluate(() => window.LB_featuresReady);
  const own = await page.evaluate(() => location.origin.replace(/^http/, 'ws') + '/wisp/');
  const n0 = wisp.stats.protos.length;
  await page.evaluate((u) => window.LB_swapSession(u), own);
  expect(await page.evaluate(() => window.LB_CurlWorker.stats.created)).toBeGreaterThanOrEqual(1);
  expect((await get(page, '/own')).t).toBe('hello /own');
  expect(wisp.stats.protos.slice(n0)).toContain('lb.v1, lbt.T1');
  // the page renews: the next socket the Worker opens must use the new token
  tok = 'T2';
  await page.evaluate(() => window.LB_relayTok.get(true));
  const n1 = wisp.stats.protos.length;
  await page.evaluate((u) => window.LB_swapSession(u), own + '2/');   // a shard URL: a new relay connection
  expect((await get(page, '/own2')).t).toBe('hello /own2');
  expect(wisp.stats.protos.slice(n1)).toContain('lb.v1, lbt.T2');
});

test('on: a download socket our relay refuses (4429) in the Worker tells the Downloads panel, like the page socket does', async ({ page }) => {
  const dlw = await startWisp({ refuseDl: true });
  try {
    await page.route('**/_lb/relay-token', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: dlw.url, token: 'D1', ttl: 300 }) }));
    await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: true } });
    await page.evaluate(() => window.LB_featuresReady);
    const own = await page.evaluate(() => location.origin.replace(/^http/, 'ws') + '/wisp/');
    // the refused socket never opens, so neither the session start nor the fetch settles on their own: give each a short window
    await page.evaluate((u) => Promise.race([window.LB_swapSession(u), new Promise((r) => setTimeout(r, 5000))]), own + 'dl/');
    expect(await page.evaluate(() => window.LB_CurlWorker.stats.created)).toBeGreaterThanOrEqual(1);
    page.evaluate((p) => window.LB_queueFetch('http://127.0.0.1:' + p + '/dl', {}).catch(() => 0), port).catch(() => {});
    await expect.poll(() => page.evaluate(() => window.LB_dlRefusedAt || 0)).toBeGreaterThan(0);
    expect(dlw.stats.protos).toContain('lb.v1, lbt.D1, lbk.dl');
  } finally { await dlw.close(); }
});

// CL-8 slice 3: the router runs in the Worker.
const routerOpens = (page) => page.evaluate(() => window.LB_CurlWorker.routerStats());

test('on: the router runs in the Worker (page router untouched), deadline abort keeps lbCat', async ({ page }) => {
  await start(page, true);
  await page.evaluate(() => { window.__pageRoutes = 0; const o = window.LB_router.open; window.LB_router.open = function () { window.__pageRoutes++; return o.apply(this, arguments); }; });
  expect((await get(page, '/r')).t).toBe('hello /r');
  const st = await routerOpens(page);
  expect(st.router).toBe(true); expect(st.opens).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__pageRoutes)).toBe(0);
  const r = await page.evaluate(async (port) => {
    window.LB_deadlines.body = 500;
    try { await window.LB_queueFetch('http://127.0.0.1:' + port + '/slow', {}); return 'finished'; } catch (e) { return e.name + ':' + e.lbCat; }
  }, port);
  expect(r).toBe('TimeoutError:timeout');
});

test('on: multi-relay in the Worker: a dead relay and a live one, traffic goes to the live one', async ({ page }) => {
  const dead = 'ws://127.0.0.1:1/';
  const n0 = wisp.stats.connects;
  // health: every default pool relay and the dead one unhealthy, the live test relay fast; the session itself starts on the dead one
  await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: true }, arg: { live: wisp.url, dead },
    init: ({ live, dead }) => { try {
      localStorage.setItem('limitless:inst:v1', 'gi_t');
      const k = (n) => 'gi_t:limitless:' + n;
      localStorage.setItem(k('relay-fallback:v1'), '1'); localStorage.setItem(k('multirelay:v1'), '1');
      localStorage.setItem(k('fallback:wisp'), live);
      const h = {}; for (const u of ['wss://definitelyscience.com/wisp/', 'wss://mages.io/wisp/', 'wss://lichology.com/wisp/', 'wss://motor-cycle-part.org/wisp/', 'wss://wisp.terbiumon.top/wisp/', 'wss://anura.pro/', 'wss://wisp.mercurywork.shop/', dead]) h[u] = { healthy: false, latency: 9000 };
      h[live] = { healthy: true, latency: 5 };
      localStorage.setItem(k('wisp:health:v1'), JSON.stringify(h));
    } catch (_) {} } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_swapSession(u), dead);
  expect(await page.evaluate(() => window.LB_router.multiActive())).toBe(true);
  expect((await get(page, '/multi')).t).toBe('hello /multi');
  expect(wisp.stats.connects).toBeGreaterThan(n0);
  expect((await routerOpens(page)).opens).toBeGreaterThan(0);
});

test('on: a dying Worker: the next session uses the page thread and the log says so', async ({ page }) => {
  await start(page, true);
  expect((await get(page, '/before')).t).toBe('hello /before');
  const created = await page.evaluate(() => window.LB_CurlWorker.stats.created);
  const ring = await page.evaluate(() => window.LB_logState().ring);
  const warned = page.waitForEvent('console', (m) => /new sessions use the main thread/.test(m.text()));
  await page.evaluate(() => window.LB_CurlWorker._kill());
  await warned;
  await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
  expect((await get(page, '/after-kill')).t).toBe('hello /after-kill');
  expect(await page.evaluate(() => window.LB_CurlWorker.stats.created)).toBe(created);
  expect(await page.evaluate(() => window.LB_logState().ring)).toBeGreaterThan(ring);   // the warn line 'libcurl worker is down' went to the log
});
