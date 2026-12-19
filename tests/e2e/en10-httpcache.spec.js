const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// EN-10 rule 1: features.httpCache2 (RFC 9111 gaps: stale-while-revalidate, Vary, invalidation, batched writes).
// Same libcurl stub as cache.spec.js; the clock is moved through LB_cache.now.

const SETUP = `
  window.__net = { log: [], script: {} };
  // script[url] = array of responders {status, headers, body}; the last one repeats.
  window.__respond = (url, list) => { window.__net.script[url] = Array.isArray(list) ? list : [list]; };
  window.LB_net.curl = {
    active_requests: 0,
    close() {},
    set_connections() {},
    async fetch(url, o) {
      const log = window.__net.log;
      const h = {}; for (const [k, v] of Object.entries(o.headers || {})) h[k.toLowerCase()] = v;
      log.push({ url, headers: h, method: o.method });
      const list = window.__net.script[url] || [{ status: 404, headers: {}, body: 'nope' }];
      const n = log.filter((x) => x.url === url).length - 1;
      const r = typeof list[Math.min(n, list.length - 1)] === 'function' ? list[Math.min(n, list.length - 1)](h) : list[Math.min(n, list.length - 1)];
      // not a Response: its guard would drop Set-Cookie, which libcurl.js's own response keeps
      const bytes = new TextEncoder().encode(r.status === 304 ? '' : r.body);
      return { status: r.status, headers: new Headers(r.headers), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
  window.__count = (url) => window.__net.log.filter((x) => x.url === url).length;
  window.__get = async (url, opts) => { const r = await window.LB_queueFetch(url, opts || {}); return { status: r.status, text: new TextDecoder().decode(r.buf), fromCache: !!r.fromCache, revalidated: !!r.revalidated, mime: r.mime }; };
  window.__clock = 0;
  window.LB_cache.now = () => Date.now() + window.__clock;
`;

async function setup(page, init) {
  const errors = await boot(page, init ? { init } : {});
  await page.evaluate(SETUP);
  await page.evaluate(() => window.LB_cache.clearAll());
  return errors;
}

const U = 'https://cdn.example.test/a.css';
const CSSFN = `window.__css = (extra, body) => ({ status: 200, headers: { 'content-type': 'text/css', ...extra }, body });`;
const sleep = (page, ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

for (const on of [false, true]) {
  test.describe('httpCache2 ' + (on ? 'on' : 'off'), () => {
    test.beforeEach(async ({ page }) => {
      await setup(page);
      await page.evaluate(CSSFN);
      await page.evaluate((v) => { window.LB_features.httpCache2 = v; }, on);
    });

    test('stale-while-revalidate serves stale and refreshes in the background', async ({ page }) => {
      await page.evaluate((u) => window.__respond(u, [window.__css({ 'cache-control': 'max-age=10, stale-while-revalidate=100', etag: '"1"' }, 'v1'), window.__css({ 'cache-control': 'max-age=10, stale-while-revalidate=100', etag: '"2"' }, 'v2')]), U);
      expect((await page.evaluate((u) => window.__get(u), U)).text).toBe('v1');
      await page.evaluate(() => { window.__clock = 20000; });
      const second = await page.evaluate((u) => window.__get(u), U);
      expect(second.text).toBe(on ? 'v1' : 'v2');
      await sleep(page, 300);
      expect(await page.evaluate((u) => window.__count(u), U)).toBe(2);
      expect((await page.evaluate((u) => window.__get(u), U)).text).toBe(on ? 'v2' : 'v2');
      await page.evaluate(() => { window.__clock = 500000; });   // past the stale window: always waits for the network
      expect((await page.evaluate((u) => window.__get(u), U)).text).toBe('v2');
    });

    test('heuristic freshness is 10% of Date - Last-Modified, capped at one day', async ({ page }) => {
      const now = Date.now(), lm = new Date(now - 10 * 86400000).toUTCString(), d = new Date(now).toUTCString();
      await page.evaluate(([u, lm, d]) => window.__respond(u, window.__css({ 'last-modified': lm, date: d }, 'x')), [U, lm, d]);
      await page.evaluate((u) => window.__get(u), U);
      await page.evaluate(() => { window.__clock = 20 * 3600 * 1000; });
      await page.evaluate((u) => window.__get(u), U);
      expect(await page.evaluate((u) => window.__count(u), U)).toBe(1);
      await page.evaluate(() => { window.__clock = 26 * 3600 * 1000; });
      await page.evaluate((u) => window.__get(u), U);
      expect(await page.evaluate((u) => window.__count(u), U)).toBe(2);
    });

    test('Vary: stored per request header value; Cookie and Authorization are never stored', async ({ page }) => {
      await page.evaluate((u) => window.__respond(u, window.__css({ 'cache-control': 'max-age=100', vary: 'Accept-Language' }, 'en')), U);
      const get = (lang) => page.evaluate(([u, l]) => window.__get(u, { headers: { 'Accept-Language': l } }), [U, lang]);
      await get('en'); await get('en');
      expect(await page.evaluate((u) => window.__count(u), U)).toBe(on ? 1 : 2);
      await get('fr');
      expect(await page.evaluate((u) => window.__count(u), U)).toBe(on ? 2 : 3);
      const V = 'https://cdn.example.test/c.css';
      await page.evaluate((u) => window.__respond(u, window.__css({ 'cache-control': 'max-age=100', vary: 'Cookie' }, 'c')), V);
      await page.evaluate((u) => window.__get(u), V); await page.evaluate((u) => window.__get(u), V);
      expect(await page.evaluate((u) => window.__count(u), V)).toBe(2);
    });

    test('a POST to the same URL drops the entry', async ({ page }) => {
      await page.evaluate((u) => window.__respond(u, window.__css({ 'cache-control': 'max-age=1000' }, 'x')), U);
      await page.evaluate((u) => window.__get(u), U);
      expect(await page.evaluate((u) => window.LB_cache.has(u), U)).toBe(true);
      await page.evaluate((u) => window.__get(u, { method: 'POST', body: 'a=1' }).catch(() => {}), U);
      expect(await page.evaluate((u) => window.LB_cache.has(u), U)).toBe(!on);
      await page.evaluate((u) => window.__get(u), U);
      expect(await page.evaluate((u) => window.__count(u), U)).toBe(on ? 3 : 2);
    });
  });
}

test('httpCache2 batches writes and flushes on pagehide', async ({ page }) => {
  await setup(page);
  await page.evaluate(CSSFN);
  await page.evaluate(() => { window.LB_features.httpCache2 = true; });
  await page.evaluate((u) => window.__respond(u, window.__css({ 'cache-control': 'max-age=1000' }, 'x')), U);
  await page.evaluate((u) => window.__get(u), U);
  expect(await page.evaluate(() => window.LB_cache.count())).toBe(0);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await sleep(page, 100);
  expect(await page.evaluate(() => window.LB_cache.count())).toBe(1);
  // and without pagehide the timer flushes it
  const W = 'https://cdn.example.test/w.css';
  await page.evaluate((u) => window.__respond(u, window.__css({ 'cache-control': 'max-age=1000' }, 'w')), W);
  await page.evaluate((u) => window.__get(u), W);
  await sleep(page, 900);
  expect(await page.evaluate(() => window.LB_cache.count())).toBe(2);
});
