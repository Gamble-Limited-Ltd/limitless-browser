const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// SV-7 public file lane (features.pubLane). The relay's /p/ route is mocked; libcurl is a stub that records what reaches it.
// Token form https://relay.test/p/<token>/<url>, cookie form /p/c/<url>, only Cardinal and above, only cookie-less GETs of public file types.

const SETUP = `
  window.__net = [];
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      window.__net.push(url);
      const h = { 'content-type': /\\.css/.test(url) ? 'text/css' : 'application/javascript' };
      if (/setck/.test(url)) h['set-cookie'] = 'sid=1; Path=/';
      const b = new TextEncoder().encode('/* libcurl */');
      return { status: 200, headers: new Headers(h), arrayBuffer: async () => b.buffer.slice(0) };
    },
  };
`;

async function setup(page, { tier = 'prime', feature = true, cookie = false, status = 200 } = {}) {
  const lane = { urls: [], status };
  await page.route('https://relay.test/p/**', (route) => {
    lane.urls.push(route.request().url());
    const css = /\.css/.test(route.request().url());
    return route.fulfill({
      status: lane.status, contentType: css ? 'text/css' : 'application/javascript',
      headers: { 'access-control-allow-origin': route.request().headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-expose-headers': 'x-lb-origin-acao, x-lb-origin-acac', 'x-lb-origin-acao': 'https://site.test', 'x-lb-origin-acac': 'true' },
      body: '/* lane */',
    });
  });
  const errors = await boot(page);
  await page.evaluate(SETUP);
  await page.evaluate(([tier, feature, cookie]) => {
    LB_features.pubLane = feature;
    LB_features.laneCookie = cookie;
    window.LB_member = { membership: 'on', plan: { tier } };
    window.LB_relayStatus = () => ({ ours: true, ownRelay: true, fallbackAllowed: false });
    LB_relayTok.cur = { url: 'wss://relay.test/wisp/', token: 'aa.bb.cc', ttl: 300, at: Date.now() };
    LB_relayTok.get = async () => LB_relayTok.cur;
    if (cookie) LB_imgLane.cookieFor = 'aa.bb.cc';
    LB_pubLane._reset();
  }, [tier, feature, cookie]);
  return { lane, errors };
}
const get = (page, url, opts) => page.evaluate(([u, o]) => LB_queueFetch(u, o || {}, 2).then((r) => ({ status: r.status, text: new TextDecoder().decode(r.buf), headers: r.headers })), [url, opts]);
const curlHits = (page) => page.evaluate(() => window.__net.slice());

test('a script and a stylesheet go to the lane in token form and skip libcurl; CORS headers come from x-lb-origin-*', async ({ page }) => {
  const { lane } = await setup(page);
  const js = await get(page, 'https://cdn.test/lib/app.js?v=1');
  const css = await get(page, 'https://cdn.test/lib/site.css');
  expect(js.text).toBe('/* lane */');
  expect(css.text).toBe('/* lane */');
  expect(lane.urls).toEqual(['https://relay.test/p/aa.bb.cc/https://cdn.test/lib/app.js?v=1', 'https://relay.test/p/aa.bb.cc/https://cdn.test/lib/site.css']);
  expect(await curlHits(page)).toEqual([]);
  expect(js.headers['access-control-allow-origin']).toBe('https://site.test');
  expect(js.headers['access-control-allow-credentials']).toBe('true');
  expect(await page.evaluate(() => LB_pubLane.stats())).toEqual({ hit: 2, fallback: 0, breaker: 0, ownPaths: 0 });
});

test('with the lane cookie live the cookie form /p/c/ is used', async ({ page }) => {
  const { lane } = await setup(page, { cookie: true });
  await get(page, 'https://cdn.test/a.js');
  expect(lane.urls).toEqual(['https://relay.test/p/c/https://cdn.test/a.js']);
});

for (const code of [409, 415, 413]) {
  test(`${code}: falls back to libcurl at once and the host + first path segment is remembered`, async ({ page }) => {
    const { lane } = await setup(page, { status: code });
    const a = await get(page, 'https://cdn.test/assets/a.js');
    expect(a.text).toBe('/* libcurl */');
    expect(await curlHits(page)).toEqual(['https://cdn.test/assets/a.js']);
    await get(page, 'https://cdn.test/assets/b.js');   // same host + first segment: no lane request
    expect(lane.urls.length).toBe(1);
    await get(page, 'https://cdn.test/other/c.js');    // a different first segment still tries the lane
    expect(lane.urls.length).toBe(2);
    expect(await page.evaluate(() => LB_pubLane.stats())).toEqual({ hit: 0, fallback: 2, breaker: 0, ownPaths: 2 });
  });
}

test('5 failures in a row open the breaker; later requests skip the lane', async ({ page }) => {
  const { lane } = await setup(page, { status: 503 });
  for (let i = 0; i < 5; i++) expect((await get(page, `https://cdn.test/p${i}/a.js`)).text).toBe('/* libcurl */');
  expect(lane.urls.length).toBe(5);
  await get(page, 'https://cdn.test/zz/a.js');
  expect(lane.urls.length).toBe(5);
  expect(await page.evaluate(() => LB_pubLane.stats().breaker)).toBe(1);
});

test('403 stops the lane for the session', async ({ page }) => {
  const { lane } = await setup(page, { status: 403 });
  await get(page, 'https://cdn.test/a/a.js');
  await get(page, 'https://cdn.test/b/a.js');
  expect(lane.urls.length).toBe(1);
});

test('a request that would send a jar cookie never uses the lane', async ({ page }) => {
  const { lane } = await setup(page);
  await get(page, 'https://cdn.test/setck/boot.html');   // libcurl answers with Set-Cookie: sid=1 (the first request itself is cookie-less)
  const before = lane.urls.length;
  await page.evaluate(() => LB_pubLane._reset());
  const r = await get(page, 'https://cdn.test/next/a.js');
  expect(r.text).toBe('/* libcurl */');
  expect(lane.urls.length).toBe(before);
});

test('auth headers, Range and POST never use the lane', async ({ page }) => {
  const { lane } = await setup(page);
  await get(page, 'https://cdn.test/a/a.js', { headers: { Authorization: 'Bearer x' } });
  await get(page, 'https://cdn.test/b/a.js', { headers: { Range: 'bytes=0-9' } });
  await get(page, 'https://cdn.test/c/a.js', { method: 'POST', body: 'x' });
  await get(page, 'https://cdn.test/d/page.html');
  expect(lane.urls).toEqual([]);
});

test('Ordinal never uses the lane', async ({ page }) => {
  const { lane } = await setup(page, { tier: 'ordinal' });
  expect((await get(page, 'https://cdn.test/a.js')).text).toBe('/* libcurl */');
  expect(lane.urls).toEqual([]);
});

test('switch off sends nothing to /p/', async ({ page }) => {
  const { lane } = await setup(page, { feature: false });
  expect((await get(page, 'https://cdn.test/a.js')).text).toBe('/* libcurl */');
  expect(lane.urls).toEqual([]);
});

test('the device test key turns the lane on without the build switch (MS-4 runs)', async ({ page }) => {
  await boot(page, { init: () => localStorage.setItem('limitless:publane-test:v1', '1') });
  expect(await page.evaluate(() => LB_features.pubLane)).toBe(true);
});

test('without the device test key the build switch decides', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => LB_features.pubLane)).toBe(false);
});
