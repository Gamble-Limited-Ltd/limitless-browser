const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// "Allow ads on this site" must reach the parent that does the loading, not only the page: before 1.13.0 it kept blocking.
const AD = 'https://ad.doubleclick.net/x.js';
async function open(page, sites, allow) {
  await setup(page);
  await page.evaluate(([ad, sites, allow]) => {
    LB_blocklist.setList(['doubleclick.net']); LB_setBlock(true);
    LB_ls.setItem('limitless:adblock:allowlist:v1', JSON.stringify(allow));
    __respond(ad, { headers: { 'content-type': 'text/javascript' }, body: 'document.body.setAttribute("data-ad", "ran")' });
    for (const s of sites) __respond(s + '/', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>t</title></head><body><p>x</p><script src="' + ad + '"></script></body></html>' });
  }, [AD, sites, allow]);
}
const ad = async (page, site) => {
  await page.evaluate((u) => window.LB_go(u), site + '/');
  await page.waitForFunction((t) => { const c = window.__lbPerf.cur, d = document.getElementById('frame').contentDocument; return c && c.marks.load != null && d && d.querySelector('p') && window.LB_curUrl() === t; }, site + '/', { timeout: 15000 });
  await page.waitForTimeout(500);
  return page.evaluate(() => document.getElementById('frame').contentDocument.body.getAttribute('data-ad'));
};

test('an allowed site loads its ads, the next site does not', async ({ page }) => {
  await open(page, ['https://allowed.test', 'https://blocked.test'], ['allowed.test']);
  expect(await ad(page, 'https://allowed.test')).toBe('ran');
  expect(await ad(page, 'https://blocked.test')).toBe(null);
  expect(await ad(page, 'https://allowed.test')).toBe('ran');
});
