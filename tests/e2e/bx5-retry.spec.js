// BX-5 (features.checkRetry): one quiet retry before a challenge card.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// __plan = statuses answered per document fetch in order (last repeats): 'c' challenge, 'ok' normal page
const SETUP = `
  window.__docs = []; window.__plan = ['c', 'ok'];
  window.LB_swapSession = async () => window.LB_net.curl;
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      if (!url.includes("/page")) return { status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };   // favicons etc. are not document fetches
      const i = window.__docs.push((o && o.method) || 'GET') - 1;
      const k = window.__plan[Math.min(i, window.__plan.length - 1)];
      const b = new TextEncoder().encode(k === 'c' ? '<html><head><title>Just a moment...</title></head><body>Checking</body></html>' : '<html><head><title>Hello</title></head><body><h1>Real page</h1></body></html>');
      return { status: k === 'c' ? 403 : 200, headers: new Headers(k === 'c' ? { 'content-type': 'text/html', 'cf-mitigated': 'challenge' } : { 'content-type': 'text/html' }), arrayBuffer: async () => b.buffer.slice(0) };
    },
  };
`;
const U = 'https://example.test/page';
async function start(page, on, plan) {
  await boot(page);
  await page.evaluate(SETUP);
  await page.evaluate(([o, p]) => { LB_features.challengeCards = true; LB_features.checkRetry = o; window.__plan = p; }, [on, plan]);
}
const card = (page) => page.frameLocator('#frame').locator('h1');

test('on: challenge then a normal page shows the page, 2 fetches', async ({ page }) => {
  await start(page, true, ['c', 'ok']);
  await page.evaluate((u) => LB_go(u), U);
  await expect(card(page)).toHaveText('Real page', { timeout: 15000 });
  expect(await page.evaluate(() => __docs.length)).toBe(2);
});

test('on: both challenged shows the card after exactly one retry', async ({ page }) => {
  await start(page, true, ['c']);
  await page.evaluate((u) => LB_go(u), U);
  await expect(card(page)).toHaveText("This site's check cannot run inside Limitless", { timeout: 15000 });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => __docs.length)).toBe(2);
});

test('on: a second challenged navigation to the same host within 10 minutes gets no retry', async ({ page }) => {
  await start(page, true, ['c']);
  await page.evaluate((u) => LB_go(u), U);
  await expect(card(page)).toHaveText("This site's check cannot run inside Limitless", { timeout: 15000 });
  await page.evaluate(() => { __docs.length = 0; });
  await page.evaluate((u) => LB_go(u + '?b=2'), U);
  await expect(page.frameLocator('#frame').locator('#retry')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => __docs.length)).toBe(1);
});

test('on: a POST navigation is never retried', async ({ page }) => {
  await start(page, true, ['c', 'ok']);
  await page.evaluate((u) => LB_goPost(u, 'a=1'), U);
  await expect(card(page)).toHaveText("This site's check cannot run inside Limitless", { timeout: 15000 });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => __docs.length)).toBe(1);
});

test('off: one fetch, the card as today', async ({ page }) => {
  await start(page, false, ['c', 'ok']);
  await page.evaluate((u) => LB_go(u), U);
  await expect(card(page)).toHaveText("This site's check cannot run inside Limitless", { timeout: 15000 });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => __docs.length)).toBe(1);
});
