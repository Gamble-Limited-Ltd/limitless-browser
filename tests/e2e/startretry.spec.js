// @ts-check
// A start file lost to a network change (net::ERR_NETWORK_CHANGED) is fetched again by one reload, never more.
const { test, expect } = require('@playwright/test');

for (const [name, times, pages, menu] of /** @type {[string, number, number, number][]} */ ([['once: one reload, the menu is there', 1, 2, 1], ['every time: one reload, no loop', 99, 2, 0]])) {
  for (const file of ['app/ui.js', 'theme/ui.css']) {
    test(`${file} lost ${name}`, async ({ page }) => {
      let lost = 0, loads = 0;
      page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads++; });
      await page.route('**/' + file + '*', (r) => (lost++ < times ? r.abort('connectionaborted') : r.continue()));
      await page.goto('/index.html').catch(() => {});   // the reload can interrupt it
      await expect.poll(() => loads).toBe(pages);
      await page.waitForLoadState('load');
      await expect(page.locator('#lbMenuBtn')).toHaveCount(file.endsWith('.css') ? 1 : menu);
      await page.waitForTimeout(500);
      expect(loads).toBe(pages);
    });
  }
}
