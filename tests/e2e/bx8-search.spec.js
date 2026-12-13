// BX-8 (docs/2.0/specs/10-bot-checks-2.md): Limitless search page over html.duckduckgo.com (features.searchPage, off by default).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const FIX = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'ddg-html-results.html'), 'utf8');
const DDG = 'https://html.duckduckgo.com/html/?q=hello%20world';
const H = { 'content-type': 'text/html' };

async function setup(page, on, engine) {
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4 } });
  await page.evaluate(SETUP);
  await page.evaluate((o) => { LB_features.searchPage = o; }, on);
  if (engine) { await page.locator('#ntEngine').click(); await page.locator('#ntEngineDropdown button[data-engine="' + engine + '"]').click(); }
  await page.evaluate((b) => __respond('https://html.duckduckgo.com/html/?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: b }), FIX);
  return errors;
}
const search = (page, q) => page.evaluate((x) => { const i = document.getElementById('url'); i.value = x; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, q);

test('switch off: the address bar still goes to the old engine URL', async ({ page }) => {
  await setup(page, false);
  await page.evaluate((b) => __respond('https://duckduckgo.com/?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: '<html><body>old</body></html>' }), FIX);
  await search(page, 'hello world');
  await expect.poll(() => page.evaluate(() => __count(/^https:\/\/duckduckgo\.com\/\?q=hello%20world/))).toBeGreaterThan(0);
  expect(await page.evaluate(() => __count(/html\.duckduckgo\.com/))).toBe(0);
  expect(await page.evaluate(() => document.getElementById('url').value)).not.toContain('limitless://search');
});

test('switch on: results page renders title, url, snippet; ads and bad links dropped; links use go(); Google link on top', async ({ page }) => {
  const errors = await setup(page, true);
  await page.evaluate((b) => __respond('https://html.duckduckgo.com/html/?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: b }), FIX);
  await search(page, 'hello world');
  const root = page.locator('#lbSearch');
  await expect(root.locator('.lb-sr-item')).toHaveCount(2, { timeout: 8000 });
  await expect(root.locator('.lb-sr-google')).toHaveText('Search Google instead');
  const first = root.locator('.lb-sr-item').first();
  await expect(first.locator('.lb-sr-title')).toHaveText('"Hello, World!" program - Wikipedia');
  await expect(first.locator('.lb-sr-url')).toContainText('en.wikipedia.org');
  await expect(first.locator('.lb-sr-snip')).toContainText('outputs a message');
  expect(await root.locator('script, img, [onerror]').count()).toBe(0);
  await expect(root.locator('.lb-sr-item').nth(1).locator('.lb-sr-title')).toHaveText('Hello example alert(1)');
  expect(await page.evaluate(() => document.getElementById('url').value)).toBe('limitless://search?q=hello%20world');
  // cookies stay home for the search fetch
  expect(await page.evaluate(() => __net.log.filter((x) => /html\.duckduckgo/.test(x.url)).every((x) => !x.headers.cookie && x.headers.origin !== 'null'))).toBe(true);
  // a result click goes through go() to the unwrapped URL
  await page.evaluate(() => __respond('https://en.wikipedia.org/wiki/%22Hello,_World!%22_program', { headers: { 'content-type': 'text/html' }, body: '<html><body>wiki</body></html>' }));
  await first.locator('a.lb-sr-title').click();
  await expect.poll(() => page.evaluate(() => __count(/^https:\/\/en\.wikipedia\.org\//))).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('next page uses the fields DuckDuckGo gave (s, dc, vqd); Google link opens the Google results', async ({ page }) => {
  await setup(page, true);
  await page.evaluate((b) => {
    __respond('https://html.duckduckgo.com/html/?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: b });
    __respond('https://html.duckduckgo.com/html/?q=hello%20world&s=30&nextParams=&v=l&o=json&dc=31&api=d.js&vqd=4-123456789&kl=wt-wt', { headers: { 'content-type': 'text/html' }, body: '<html><body><div class="result"><h2 class="result__title"><a class="result__a" href="https://page2.example/">Page two</a></h2></div></body></html>' });
    __respond('https://www.google.com/search?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: '<html><body>g</body></html>' });
  }, FIX);
  await search(page, 'hello world');
  const root = page.locator('#lbSearch');
  await expect(root.locator('.lb-sr-item')).toHaveCount(2, { timeout: 8000 });
  await root.locator('.lb-sr-next').click();
  await expect(root.locator('.lb-sr-item .lb-sr-title')).toHaveText('Page two', { timeout: 8000 });
  expect(await page.evaluate(() => __count(/s=30.*dc=31.*vqd=4-123456789/))).toBeGreaterThan(0);
  await root.locator('.lb-sr-google').click();
  await expect.poll(() => page.evaluate(() => __count(/^https:\/\/www\.google\.com\/search\?q=hello%20world/))).toBeGreaterThan(0);
});

test('parse failure: falls back to the raw DuckDuckGo html page and calls LB_autoReport', async ({ page }) => {
  await setup(page, true);
  await page.evaluate(() => { window.__rep = []; window.LB_autoReport = (...a) => window.__rep.push(a); });
  await page.evaluate(() => __respond('https://html.duckduckgo.com/html/?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>changed</title></head><body><p id="raw">new markup</p></body></html>' }));
  await search(page, 'hello world');
  await expect(page.frameLocator('#frame').locator('#raw')).toHaveText('new markup', { timeout: 8000 });
  expect(await page.evaluate(() => window.__rep)).toEqual([['search_parse', 'duckduckgo.com']]);
});

test('DuckDuckGo check: card text plus the Google link', async ({ page }) => {
  await setup(page, true);
  await page.evaluate(() => __respond('https://html.duckduckgo.com/html/?q=hello%20world', { status: 403, headers: { 'content-type': 'text/html', 'cf-mitigated': 'challenge' }, body: '<html><head><title>Just a moment...</title></head><body>Checking</body></html>' }));
  await search(page, 'hello world');
  const root = page.locator('#lbSearch');
  await expect(root.locator('.lb-sr-check')).toBeVisible({ timeout: 8000 });
  await expect(root.locator('.lb-sr-google')).toHaveText('Search Google instead');
});

test('chosen engine still wins; ddglite is an alias of the page', async ({ page }) => {
  await setup(page, true, 'bing');
  await page.evaluate(() => __respond('https://www.bing.com/search?q=hello%20world', { headers: { 'content-type': 'text/html' }, body: '<html><body>bing</body></html>' }));
  await search(page, 'hello world');
  await expect.poll(() => page.evaluate(() => __count(/^https:\/\/www\.bing\.com\/search/))).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.getElementById('url').value)).not.toContain('limitless://search');
});

test('ddglite alias uses the page', async ({ page }) => {
  await setup(page, true, 'ddglite');
  await search(page, 'hello world');
  await expect(page.locator('#lbSearch .lb-sr-item')).toHaveCount(2, { timeout: 8000 });
  expect(await page.evaluate(() => document.getElementById('url').value)).toBe('limitless://search?q=hello%20world');
});

test('address bar focus warms html.duckduckgo.com once per 5 minutes', async ({ page }) => {
  await setup(page, true);
  await page.evaluate(() => { window.__heads = []; const c = LB_net.curl; const f = c.fetch; c.fetch = (u, o) => { if (o && o.method === 'HEAD' && /html\.duckduckgo/.test(u)) __heads.push(u); return f.call(c, u, o); }; });
  await page.evaluate(() => { const i = document.getElementById('url'); i.blur(); i.focus(); i.blur(); i.focus(); });
  await expect.poll(() => page.evaluate(() => __heads.length)).toBe(1);
});

test('SP-8: hovering only the top result prefetches it (cross-site), the click reuses it', async ({ page }) => {
  await setup(page, true);
  await page.evaluate(() => __respond('https://en.wikipedia.org/wiki/%22Hello,_World!%22_program', { headers: { 'content-type': 'text/html' }, body: '<html><body>wiki</body></html>' }));
  await search(page, 'hello world');
  const items = page.locator('#lbSearch .lb-sr-item');
  await expect(items).toHaveCount(2, { timeout: 8000 });
  const wiki = () => page.evaluate(() => __count(/^https:\/\/en\.wikipedia\.org\//));
  await items.nth(1).locator('a.lb-sr-title').hover();
  await page.waitForTimeout(400);
  await page.mouse.move(0, 0);
  expect(await page.evaluate(() => __count(/example/))).toBe(0);
  await items.first().locator('a.lb-sr-title').hover();
  await page.waitForTimeout(400);
  expect(await wiki()).toBe(1);
  await items.first().locator('a.lb-sr-title').click();
  await page.waitForTimeout(600);
  expect(await wiki()).toBe(1);
});
