// SP-4 (features.warmSites + limitless:warmsites:v1): opt-in posts registrable domains only; off posts nothing; opt-out deletes.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { me, bootMember, openSettings } = require('./helpers-ui');

async function start(page, { feature = true, tier = 'prime' } = {}) {
  const calls = [];
  await page.route('**/_lb/warm', async (route) => {
    const r = route.request();
    calls.push({ method: r.method(), body: r.postData() ? JSON.parse(r.postData()) : null });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await boot(page);
  await page.evaluate(([f, t]) => {
    LB_features.warmSites = f; LB_features.siteReport = true;
    window.LB_member = { membership: 'on', plan: { tier: t, limits: {} } };
    LB_ls.setItem('limitless:favorites:v1', JSON.stringify([{ url: 'https://www.news.example.com/a/b?x=1', title: 'N' }, { url: 'https://shop.example.co.uk/' }]));
    LB_siteBytes('https://cdn.wiki.example.org/x.js', 5000);
  }, [feature, tier]);
  return calls;
}
const fire = (page) => page.evaluate(() => document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })));

test('opt-in posts registrable domains only, favourites first', async ({ page }) => {
  const calls = await start(page);
  await page.evaluate(() => LB_ls.setItem('limitless:warmsites:v1', JSON.stringify({ on: 1, at: 0 })));
  // two triggers before the answer arrives must still post once
  await page.evaluate(() => { for (let i = 0; i < 2; i++) document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })); });
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].method).toBe('POST');
  expect(Object.keys(calls[0].body)).toEqual(['domains']);
  expect(calls[0].body.domains).toEqual(['example.com', 'example.co.uk', 'example.org']);
  await fire(page); // once a day
  await page.waitForTimeout(400);
  expect(calls.length).toBe(1);
});

test('not opted in, feature off or free plan: nothing is posted', async ({ page }) => {
  let calls = await start(page);
  await fire(page);
  await page.waitForTimeout(400);
  expect(calls.length).toBe(0);
  await page.evaluate(() => { LB_ls.setItem('limitless:warmsites:v1', JSON.stringify({ on: 1, at: 0 })); LB_features.warmSites = false; });
  await fire(page);
  await page.waitForTimeout(400);
  expect(calls.length).toBe(0);
  await page.evaluate(() => { LB_features.warmSites = true; window.LB_member.plan.tier = 'ordinal'; });
  await fire(page);
  await page.waitForTimeout(400);
  expect(calls.length).toBe(0);
});

test('the Settings card opts in and out; opt-out sends DELETE', async ({ page }) => {
  const calls = [];
  await page.route('**/_lb/warm', async (route) => {
    const r = route.request();
    calls.push({ method: r.method(), body: r.postData() ? JSON.parse(r.postData()) : null });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await bootMember(page, me({ tier: 'prime' }, { tier: 'prime' }));
  await page.evaluate(() => { LB_features.warmSites = true; });
  await openSettings(page, 'membership');
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })));
  const box = page.locator('#lbWarmOpt');
  await expect(box).toBeVisible();
  await box.check();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].method).toBe('POST');
  await box.uncheck();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toEqual({ method: 'DELETE', body: null });
  expect(await page.evaluate(() => JSON.parse(LB_ls.getItem('limitless:warmsites:v1')).on)).toBe(0);
});
