const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// Text a web page controls (its title, an address, a search) must never become markup in the app: the app's own page holds every site's cookies.
const EVIL = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
const clean = async (page, errors) => { await page.waitForTimeout(400); expect(await page.evaluate(() => window.__xss)).toBeUndefined(); expect(errors).toEqual([]); };

test('dragging a tab shows its title as text', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate((t) => { document.querySelector('.tab .tab-title').textContent = t; }, EVIL);   // what an escaped page title reads back as
  const b = await page.locator('.tab').first().boundingBox();
  await page.mouse.move(b.x + 30, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 90, b.y + 12, { steps: 6 });
  await expect(page.locator('.tab-drag-ghost')).toContainText('<img');
  await page.mouse.up();
  await clean(page, errors);
});

test('a log line keeps our icon and colours, and shows page text as text', async ({ page }) => {
  const errors = await boot(page);
  const html = await page.evaluate((evil) => {
    document.querySelectorAll('.log-entry').forEach((e) => e.remove());
    const r = window.LB_logRender('<i class="fas fa-check" style="color:var(--ok)" onclick="x()"></i>https://a.test/' + evil + '<span style="background:url(https://leak.test/)">end</span><svg><script>window.__xss=9</script></svg>');
    document.body.appendChild(r); return r.innerHTML;
  }, EVIL);
  expect(html).toContain('<i class="fas fa-check" style="color:var(--ok)"></i>');
  expect(html).not.toMatch(/<img|<svg|<script|onclick|leak\.test/);
  await clean(page, errors);
});

test('an extension search shows the query as text', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => {   // the store answers with a page that lists nothing
    window.LB_swapSession = async () => window.LB_net.curl;
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, fetch: async () => ({ status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => new TextEncoder().encode('<html><body>nothing</body></html>').buffer }) };
  });
  await page.evaluate((q) => window.LB_go('limitless://extensions/search/' + encodeURIComponent(q)), EVIL);
  await expect(page.locator('.xs-empty')).toContainText('No results parsed for "<img');
  await clean(page, errors);
});
