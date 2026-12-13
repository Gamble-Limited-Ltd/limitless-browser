const { test, expect } = require('@playwright/test');
const { SETUP } = require('./s3-helpers');
const { me, bootMember } = require('./helpers-ui');

// SP-7 live back: the previous pages stay alive in hidden frames, up to the plan's count per tab.
const O = 'https://sp7.test';
const PAGE = (t) => `<html><head><title>${t}</title></head><body><h1>${t}</h1><button id="b" onclick="window.n=(window.n||0)+1;this.textContent=window.n">0</button></body></html>`;

async function open(page, plan, on = true, hdr = {}) {
  await bootMember(page, me({}, plan));
  await page.evaluate((v) => { LB_features.liveBack = v; }, on);
  await page.evaluate(SETUP);
  await page.evaluate(([o, h, hd]) => { for (let i = 0; i < 8; i++) __respond(o + '/' + i, { headers: { 'content-type': 'text/html', ...hd }, body: h.replace(/T/g, 'P' + i) }); }, [O, PAGE('T'), hdr]);
}
async function load(page, i) {
  await page.evaluate((u) => window.LB_go(u), O + '/' + i);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(250);
}
const live = (page) => page.evaluate(() => LB_live.list.length);
const title = (page) => page.locator('#frame').elementHandle().then((h) => h.contentFrame()).then((f) => f.evaluate('document.title'));

test('SP-7: Back shows the kept page with its count; Forward too', async ({ page }) => {
  await open(page, { tier: 'ordinal' });
  await load(page, 0);
  await (await (await page.locator('#frame').elementHandle()).contentFrame()).click('#b');
  await (await (await page.locator('#frame').elementHandle()).contentFrame()).click('#b');
  await load(page, 1);
  expect(await live(page)).toBe(1);
  await expect(page.locator('iframe[inert]')).toHaveCount(1);
  await page.locator('#back').click();
  await expect.poll(() => title(page)).toBe('P0');
  expect(await (await (await page.locator('#frame').elementHandle()).contentFrame()).evaluate('window.n')).toBe(2);
  await expect(page.locator('#frame')).toHaveCount(1);
  expect(await live(page)).toBe(1);   // page 1 is kept for Forward
  await page.locator('#fwd').click();
  await expect.poll(() => title(page)).toBe('P1');
});

test('SP-7: switch off (default) keeps nothing', async ({ page }) => {
  await open(page, { tier: 'ordinal' }, false);
  await load(page, 0); await load(page, 1);
  expect(await live(page)).toBe(0);
  await expect(page.locator('iframe[inert]')).toHaveCount(0);
});

test('SP-7: plan counts: free keeps 1', async ({ page }) => {
  await open(page, { tier: 'ordinal' });
  await load(page, 0); await load(page, 1); await load(page, 2);
  expect(await live(page)).toBe(1);
});
test('SP-7: Cardinal keeps 2', async ({ page }) => {
  await open(page, { tier: 'cardinal' });
  await load(page, 0); await load(page, 1); await load(page, 2); await load(page, 3);
  expect(await live(page)).toBe(2);
});
test('SP-7: limits.liveBack 0 keeps nothing (gate field wins)', async ({ page }) => {
  await open(page, { tier: 'prime', limits: { liveBack: 0 } });
  await load(page, 0); await load(page, 1);
  expect(await live(page)).toBe(0);
});

test('SP-7: low memory caps the total and drops the oldest, which falls back to the stored page', async ({ page }) => {
  await open(page, { tier: 'ordinal' });
  await page.evaluate(() => Object.defineProperty(navigator, 'deviceMemory', { value: 4, configurable: true }));
  await page.evaluate(() => { LB_member.plan.limits = { liveBack: 3 }; });   // per tab 3, low caps the total at 6; force it with the heap hook
  await load(page, 0); await load(page, 1); await load(page, 2);
  expect(await live(page)).toBe(2);
  await page.evaluate(() => { LB_live.heapOver = () => LB_live.list.length > 1; LB_live.trim(); });
  expect(await live(page)).toBe(1);
  await load(page, 3);
  await page.locator('#back').click(); await page.locator('#back').click();
  await expect.poll(() => title(page)).toBe('P1');   // P1 was dropped from the kept list but its blob still serves Back
});

test('SP-7: a no-store page is not kept', async ({ page }) => {
  await open(page, { tier: 'ordinal' }, true, { 'cache-control': 'no-store' });
  await load(page, 0); await load(page, 1);
  expect(await live(page)).toBe(0);
});

test('SP-7: a page playing media is not kept', async ({ page }) => {
  await open(page, { tier: 'ordinal' });
  await load(page, 0);
  await (await (await page.locator('#frame').elementHandle()).contentFrame()).evaluate(() => {
    const v = document.createElement('video'); document.body.appendChild(v);
    Object.defineProperty(v, 'paused', { value: false }); Object.defineProperty(v, 'ended', { value: false });
  });
  await load(page, 1);
  expect(await live(page)).toBe(0);
});

test('SP-7: a kept frame idle for the timeout is dropped', async ({ page }) => {
  await open(page, { tier: 'ordinal' });
  await load(page, 0); await load(page, 1);
  expect(await live(page)).toBe(1);
  await page.evaluate(() => { LB_live.idleMs = 100; });
  await page.waitForTimeout(250);
  await page.evaluate(() => LB_live.sweep());
  expect(await live(page)).toBe(0);
  await expect(page.locator('iframe[inert]')).toHaveCount(0);
  await page.locator('#back').click();
  await expect.poll(() => title(page)).toBe('P0');   // lbBF blob fallback
});
