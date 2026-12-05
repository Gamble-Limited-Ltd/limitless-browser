// MS-9: "Tell us this page was slow" (menu item after a load over 5 s, report only on the member's click)
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

const load = (page, ms) => page.evaluate((ms) => { const c = __lbPerf.start('https://shop.example.co.uk/cart/secret?token=abc'); c.t0 -= ms; __lbPerf.mark('shown'); }, ms);
const item = (page) => page.locator('#lbMenu .lb-mi[data-id="slow"]');

test('slow load: item shows, nothing is sent until Send, body has the domain and timings but no URL', async ({ page }) => {
  const bodies = [];
  await page.route('**/_lb/report', (route) => { bodies.push(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await boot(page);
  await load(page, 6000);
  await page.locator('#lbMenuBtn').click();
  await expect(item(page)).toBeVisible();
  await item(page).click();
  await expect(page.locator('#lbRepCat')).toHaveValue('slow');
  expect(bodies).toEqual([]);
  await page.locator('#lbRepSend').click();
  await expect(page.locator('#lbRepMsg')).toHaveText('Thank you. Your report was sent.');
  expect(bodies.length).toBe(1);
  const b = JSON.parse(bodies[0]);
  expect(b.category).toBe('slow');
  expect(b.site).toBe('https://example.co.uk/');
  expect(b.timings.ms).toBeGreaterThanOrEqual(6000);
  expect(b.timings.metric).toBeUndefined();
  expect(bodies[0]).not.toMatch(/cart|secret|token/);
});

test('fast load: no item', async ({ page }) => {
  await boot(page);
  await load(page, 1000);
  await page.locator('#lbMenuBtn').click();
  await expect(item(page)).toBeHidden();
});

test('features.slowReport=false hides the item', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { LB_features.slowReport = false; });
  await load(page, 6000);
  await page.locator('#lbMenuBtn').click();
  await expect(item(page)).toBeHidden();
});
