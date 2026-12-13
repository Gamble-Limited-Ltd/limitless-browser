const { test, expect } = require('@playwright/test');
const { SETUP } = require('./s3-helpers');
const { me, bootMember } = require('./helpers-ui');
const fs = require('fs');
const path = require('path');

// SP-10 awake tabs by plan, BF-7 install as an app.
const O = 'https://sp.test';
const PAGE = (t) => `<html><head><title>${t}</title></head><body><h1>${t}</h1><input id="i" value=""></body></html>`;

async function open(page, plan, n, typedFirst, on = true) {
  await bootMember(page, me({}, plan));
  await page.evaluate((v) => { LB_features.awakeTabs = v; }, on);
  await page.evaluate(SETUP);
  await page.evaluate(([o, h]) => { for (let i = 0; i < 6; i++) __respond(o + '/' + i, { headers: { 'content-type': 'text/html' }, body: h.replace(/T/g, 'P' + i) }); }, [O, PAGE('T')]);
  for (let i = 0; i < n; i++) {
    if (i) await page.locator('#newTab').click();
    await page.evaluate((u) => window.LB_go(u), O + '/' + i);
    await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
    await page.waitForTimeout(300);
    if (i === 0 && typedFirst) await (await (await page.locator('#frame').elementHandle()).contentFrame()).evaluate("document.getElementById('i').value='typed'");
  }
  await page.waitForTimeout(200);
}
const sleeping = (page) => page.evaluate(() => LB_sleep.state().filter((t) => t.sleeping).map((t) => t.id));

test('SP-10: switch off (default) = old behaviour, nothing extra sleeps', async ({ page }) => {
  await open(page, { tier: 'ordinal' }, 5, false, false);
  expect(await sleeping(page)).toEqual([]);
});

test('SP-10: free keeps 3 background tabs awake; the 4th sleeps at once, the oldest first', async ({ page }) => {
  await open(page, { tier: 'ordinal' }, 5);   // tabs 1-4 background, 5 active
  expect(await sleeping(page)).toEqual([1]);
});

test('SP-10: Cardinal keeps 6 awake', async ({ page }) => {
  await open(page, { tier: 'cardinal' }, 5);
  expect(await sleeping(page)).toEqual([]);
});

test('SP-10: typed input is never slept', async ({ page }) => {
  await open(page, { tier: 'ordinal' }, 5, true);
  expect(await sleeping(page)).toEqual([2]);
});

test('SP-10: awakeTabs 0 means no extra sleeping', async ({ page }) => {
  await open(page, { tier: 'ordinal', limits: { awakeTabs: 0 } }, 5);
  expect(await sleeping(page)).toEqual([]);
});

test('BF-7: manifest is valid and linked with credentials', async ({ page, request, baseURL }) => {
  const r = await request.get(baseURL + '/manifest.webmanifest');
  expect(r.ok()).toBe(true);
  const j = JSON.parse(await r.text());
  expect(j).toMatchObject({ name: 'Limitless', display: 'standalone', start_url: '/' });
  expect(j.icons.length).toBeGreaterThan(0);
  for (const sz of [192, 512]) {
    const ic = j.icons.find(i => i.sizes === sz + 'x' + sz && i.type === 'image/png');
    expect(ic).toBeTruthy();
    expect((await request.get(baseURL + ic.src)).ok()).toBe(true);
  }
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  expect(html).toMatch(/<link rel="manifest" href="manifest\.webmanifest" crossorigin="use-credentials"/);
});

test('BF-7: install line and menu item appear on beforeinstallprompt and hide after use', async ({ page }) => {
  await bootMember(page, me());
  await expect(page.locator('#lbInstallNote')).toHaveCount(0);
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu .lb-mi[data-id="install"]')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await expect(page.locator('#lbInstallNote')).toBeVisible();
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu .lb-mi[data-id="install"]')).toBeVisible();
  await page.locator('#lbMenu .lb-mi[data-id="install"]').click();
  expect(await page.evaluate(() => window.__prompted)).toBe(true);
  await expect(page.locator('#lbInstallNote')).toHaveCount(0);
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu .lb-mi[data-id="install"]')).toBeHidden();
});
