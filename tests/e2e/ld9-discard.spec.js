const { test, expect } = require('@playwright/test');
const { SETUP, setup } = require('./s3-helpers');

// LD-9 (features.discardRestore): after ChromeOS discards the tab, the saved active tab shows from the page cache at once,
// marked "Refreshing", before libcurl is up; background tabs come back sleeping. Switch off: nothing changes.
const O = 'https://dc.test';
const DOC = `<html><head><title>Cached</title></head><body><h1>Cached</h1></body></html>`;
const HEAD = { 'content-type': 'text/html', 'cache-control': 'max-age=300' };
const frameDoc = async (page, js) => (await (await page.locator('#frame').elementHandle()).contentFrame()).evaluate(js);

// document.wasDiscarded is only faked once the test has set the flag, so the first (priming) load is normal.
const INIT = () => {
  if (localStorage.getItem('__fakeDiscard') === '1') Object.defineProperty(document, 'wasDiscarded', { value: true, configurable: true });
  window.__st = [];
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.__st.push(document.getElementById('statusText').textContent))
    .observe(document.getElementById('statusText'), { childList: true, characterData: true, subtree: true }));
};

async function run(page, on) {
  await page.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 'dev', sha: 'dev', features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, discardRestore: on } }) }));
  await setup(page, INIT);
  await page.evaluate(([o, h, b]) => { __respond(o + '/p', { headers: h, body: b }); }, [O, HEAD, DOC]);
  await page.evaluate((u) => { window.LB_go(u); }, O + '/p');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => LB_pc.kv.count())).toBe(1);
  await page.evaluate(() => { window.LB_go('limitless://settings/search'); localStorage.setItem('__fakeDiscard', '1'); });
  await page.evaluate((u) => { window.LB_go(u); }, O + '/p');
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  const no = page.locator('#lbRelayNo');
  if (await no.isVisible().catch(() => false)) await no.click();
  await page.evaluate(SETUP);
  await page.evaluate(([o, h, b]) => { __respond(o + '/p', { headers: h, body: b, delay: 8000 }); }, [O, HEAD, DOC]);
}

test('discarded tab: the cached page shows marked Refreshing before the network answers', async ({ page }) => {
  await run(page, true);
  await expect.poll(() => frameDoc(page, 'document.title'), { timeout: 5000 }).toBe('Cached');
  expect(await page.evaluate(() => window.__st)).toContain('Refreshing');
});

test('switch off: no Refreshing state', async ({ page }) => {
  await run(page, false);
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => window.__st)).not.toContain('Refreshing');
});
