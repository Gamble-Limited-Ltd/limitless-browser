// BF-14 (features.autoReports + limitless:autoreports:v1): batched, deduplicated, capped automatic problem reports.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

async function start(page, { on = true, member = null } = {}) {
  const posts = [];
  await page.route('**/_lb/autoreport', async (route) => { posts.push(JSON.parse(route.request().postData() || '{}')); await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await boot(page);
  await page.evaluate(([o, m]) => { LB_features.autoReports = o; window.LB_AR_T = [1500, 100]; if (m) window.LB_ls.setItem('limitless:autoreports:v1', m); }, [on, member]);
  return posts;
}
const sent = (posts) => posts.flatMap((p) => p.events);

test('batched and deduplicated, nothing but code and registrable domain', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => { LB_autoReport('error_card:dns', 'www.shop.example.com'); LB_autoReport('error_card:dns', 'cdn.example.com'); LB_autoReport('challenge:turnstile', 'example.com'); LB_autoReport('page_crash', 'other.org'); });
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].events).toEqual([{ code: 'error_card:dns', domain: 'example.com' }, { code: 'challenge:turnstile', domain: 'example.com' }, { code: 'page_crash', domain: 'other.org' }]);
  expect(Object.keys(posts[0]).sort()).toEqual(['build', 'device', 'events', 'tier']);
  await page.evaluate(() => LB_autoReport('rewrite_fail', 'third.net'));
  await page.waitForTimeout(700);
  expect(posts.length).toBe(1); // at most one POST per window
  await expect.poll(() => posts.length, { timeout: 5000 }).toBe(2);
  expect(sent(posts).length).toBe(4);
});

test('unknown codes and bad hosts are dropped', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => { LB_autoReport('bogus', 'a.com'); LB_autoReport('error_card:Bad Class', 'a.com'); LB_autoReport('page_crash', '10.0.0.1'); LB_autoReport('page_crash', 'localhost'); LB_autoReport('page_crash', ''); });
  await page.waitForTimeout(800);
  expect(posts.length).toBe(0);
});

test('feature switch off sends nothing', async ({ page }) => {
  const posts = await start(page, { on: false });
  await page.evaluate(() => LB_autoReport('page_crash', 'a.com'));
  await page.waitForTimeout(800);
  expect(posts.length).toBe(0);
});

test('member switch off sends nothing', async ({ page }) => {
  const posts = await start(page, { member: '0' });
  await page.evaluate(() => LB_autoReport('page_crash', 'a.com'));
  await page.waitForTimeout(800);
  expect(posts.length).toBe(0);
});

test('at most 50 events a day', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => { for (let i = 0; i < 70; i++) LB_autoReport('page_crash', 'site' + i + '.com'); });
  await expect.poll(() => posts.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(sent(posts).length).toBe(50);
});

test('an empty 403 error card reports error_card:site_refused', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => {
    window.LB_swapSession = async () => window.LB_net.curl;
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch(url) {
      if (!url.includes('/page')) return { status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
      return { status: 403, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => new TextEncoder().encode('<html></html>').buffer };
    } };
  });
  await page.evaluate(() => LB_go('https://example.test/page'));
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].events).toEqual([{ code: 'error_card:site_refused', domain: 'example.test' }]);
});

test('an uncaught error that leaves the page blank reports page_crash, a working page does not', async ({ page }) => {
  const posts = await start(page);
  const H = { 'content-type': 'text/html' };
  await page.evaluate(([H]) => {
    window.LB_swapSession = async () => window.LB_net.curl;
    const pages = { '/blank': '<html><body><script>throw new Error("boom")</script></body></html>', '/fine': '<html><body><p>hello</p><script>throw new Error("boom")</script></body></html>' };
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch(url) {
      const b = pages[new URL(url).pathname];
      if (!b) return { status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
      return { status: 200, headers: new Headers(H), arrayBuffer: async () => new TextEncoder().encode(b).buffer };
    } };
  }, [H]);
  await page.evaluate(() => LB_go('https://fine.test/fine'));
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  expect(posts.length).toBe(0);
  await page.evaluate(() => LB_go('https://blank.test/blank'));
  await expect.poll(() => posts.length, { timeout: 8000 }).toBe(1);
  expect(posts[0].events).toEqual([{ code: 'page_crash', domain: 'blank.test' }]);
});

test('a script the rewrite Worker fails on reports rewrite_fail with the site only', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => {
    window.LB_swapSession = async () => window.LB_net.curl;
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch(url) {
      return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => new TextEncoder().encode('<html><body><p>hi</p></body></html>').buffer };
    } };
  });
  await page.evaluate(() => LB_go('https://rw.test/p'));
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.evaluate(async () => {   // the Worker answers with an error for this script
    const W = window.Worker;
    window.Worker = class extends W { constructor(u) { super(u); this.postMessage = (m) => setTimeout(() => this.onmessage({ data: { id: m.id, err: 'boom' } })); } };
    await LB_rewrite.async('var a = location.href;' + ' '.repeat(20000));
  });
  await expect.poll(() => posts.length, { timeout: 8000 }).toBe(1);
  expect(posts[0].events).toEqual([{ code: 'rewrite_fail', domain: 'rw.test' }]);
});

// The body against the gate's autoReportBody (limitless-gate src/memberroutes.ts, patterns from src/panel.ts).
test('a real error card sends one POST the gate accepts, and a queue left by a closed tab goes out after a reload', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => {
    window.LB_swapSession = async () => window.LB_net.curl;
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch() { throw new TypeError('network error'); } };
  });
  await page.evaluate(() => LB_go('https://www.down.example.com/secret/path?q=1'));
  await expect.poll(() => posts.length, { timeout: 30000 }).toBe(1);
  const b = posts[0];
  expect(b.events.length).toBe(1);
  expect(Object.keys(b.events[0]).sort()).toEqual(['code', 'domain']);
  expect(b.events[0].code).toMatch(/^(?:(?:error_card|challenge):[a-z0-9_-]{1,32}|rewrite_fail|page_crash|chromematch_fallback|search_parse|fixpack_unknown)$/);
  expect(b.events[0].domain).toBe('example.com');
  expect(['ordinal', 'cardinal', 'prime', 'executive']).toContain(b.tier);
  expect(['low', 'mid', 'high', 'unknown']).toContain(b.device);
  expect(b.build.length).toBeLessThanOrEqual(64);
  await page.evaluate(() => LB_autoReport('page_crash', 'left.org'));   // queued behind the 1.5 s window, then the tab goes away
  await page.addInitScript(() => { window.LB_AR_T = [1500, 100]; });
  await page.reload();
  await page.waitForFunction(() => window.LB_autoReport && window.LB_features);
  await page.evaluate(() => { LB_features.autoReports = true; });
  await expect.poll(() => posts.length, { timeout: 15000 }).toBe(2);
  expect(posts[1].events).toContainEqual({ code: 'page_crash', domain: 'left.org' });   // the restored tab may add its own
});
