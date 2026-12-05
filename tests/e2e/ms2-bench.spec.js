const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const SITES = ['https://one.example.test/', 'https://two.example.test/'];

// The tab and the page load are stubbed: open() starts a __lbPerf run and fills its marks a moment later.
async function stub(page) {
  await page.evaluate((sites) => {
    window.LB_benchSites = sites;
    window.LB_benchTab = {
      open(url) {
        const c = window.__lbPerf.start(url);
        setTimeout(() => { for (const m of ['firstBytes', 'dom', 'shown', 'load']) window.__lbPerf.mark(m); c.long = 123.4; }, 50);
        return 1;
      },
      close() {},
    };
  }, SITES);
}

test('owner: the page runs two stubbed sites and Copy has the header and one line per site', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({ owner: true, version: 'abc1234', stepup: false })));
  const errors = await boot(page);
  expect(await page.evaluate(() => window.LB_benchProbe())).toBe(true);
  await stub(page);
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await expect(page.locator('#lbBench')).toBeVisible();
  await page.locator('#lbBenchStart').click();
  await expect(page.locator('#lbBench .lb-bench-row')).toHaveCount(2);
  await expect(page.locator('#lbBench')).toContainText('Done', { timeout: 20000 });
  await expect(page.locator('#lbBench .lb-bench-row').first()).toContainText('123');
  await page.locator('#lbBench input[type=number]').first().fill('2.5');
  const text = await page.evaluate(() => window.LB_benchText());
  const lines = text.split('\n');
  expect(lines[0]).toMatch(/^Limitless bench /);
  for (const h of ['Build: ', 'Plan: ', 'Memory GB: ', 'Cores: ', 'Screen: ']) expect(text).toContain(h);
  const siteLines = lines.filter((l) => l.startsWith('https://'));
  expect(siteLines).toHaveLength(2);
  expect(siteLines[0]).toContain('native 2.5');
  expect(siteLines[0]).toContain('longest task 123');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a Cardinal member is refused', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({}, 404)));
  await boot(page);
  await page.evaluate(() => { window.LB_member = { membership: 'on', plan: { tier: 'cardinal' } }; });
  expect(await page.evaluate(() => window.LB_benchProbe())).toBe(false);
  await expect(page.locator('#lbAboutBench')).toBeHidden();
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await expect(page.locator('#lbBench')).toContainText('not available');
  await expect(page.locator('#lbBenchStart')).toHaveCount(0);
});
