const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// createTab(url) used to load the page twice (switchToTab loaded it, then createTab loaded it again, aborting the first).
const U = 'https://one.fx.test/';
const page1 = { headers: { 'content-type': 'text/html' }, body: '<html><head><title>one</title></head><body>hi</body></html>' };

test('a new tab opened with a url loads it once and keeps history [url] at index 0', async ({ page }) => {
  await setup(page);
  await page.evaluate(([u, p]) => { window.__respond(u, p); window.__n0 = window.__lbPerf.runs.length; }, [U, page1]);
  const id = await page.evaluate((u) => window.LB_benchTab.open(u), U);
  expect(id).toBeGreaterThan(0);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  expect(await page.evaluate((u) => window.__lbPerf.runs.slice(window.__n0).filter((r) => r.url === u).length, U)).toBe(1);
  expect(await page.evaluate(() => window.__count(/one\.fx\.test\/$/))).toBe(1);
  expect(await page.locator('#url').inputValue()).toBe(U);
  // history: back is disabled (a fresh tab has one entry)
  expect(await page.locator('#back').isDisabled()).toBe(true);
});
