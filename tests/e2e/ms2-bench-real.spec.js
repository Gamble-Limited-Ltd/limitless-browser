const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// Bench v2 (docs/1.3/BENCH-V2.md): the real LB_benchTab (a real tab, one go()) against scripted sites, one of which never answers.
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const HTML = (t) => ({ headers: { 'content-type': 'text/html' }, body: '<html><head><title>' + t + '</title></head><body><h1>' + t + '</h1></body></html>' });
const FAST = { memGap: 0, memWait: 100, gameMs: 300, gameSettle: 50, checkSeen: 200, checkMs: 300, reloadMs: 300, retryMs: [10, 10], timeout: 8000, grace: 800, cardGrace: 500 };

test('Quick test: real tabs, a site that never answers ends on the error card and the run goes on', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({ owner: true, version: 'abc1234', stepup: false })));
  const posts = [];
  await page.route('**/_lb/bench', (r) => { posts.push(JSON.parse(r.request().postData())); return r.fulfill(json({ ok: true })); });
  const errors = await setup(page);
  await page.evaluate(() => {
    for (const h of ['one', 'three', 'hang']) window.__respond('https://' + h + '.fx.test/', h === 'hang' ? { delay: 600000, body: 'x' } : { headers: { 'content-type': 'text/html' }, body: '<html><head><title>' + h + '</title></head><body><h1>' + h + '</h1></body></html>' });
  });
  await page.evaluate((lim) => {
    window.LB_benchSites = ['https://one.fx.test/', 'https://three.fx.test/', 'https://hang.fx.test/'];   // hang last: its timeout makes the app reconnect, which drops the scripted network
    window.LB_benchLimits = lim;
    window.LB_benchNative = async () => ({ firstBytes: 55 });
    window.LB_deadlines.connect = 1000;   // the app's own first-byte deadline, shortened
  }, FAST);
  expect(await page.evaluate(() => window.LB_benchProbe())).toBe(true);
  await page.evaluate(() => window.LB_go('limitless://bench'));
  const tabsBefore = await page.evaluate(() => document.querySelectorAll('.tab[data-tab-id]').length);
  await page.locator('#lbBenchQuick').click();
  // the stage line names the site, the visit and the stage
  await expect(page.locator('#lbBenchBar')).toContainText(/Site \d of 3: \w+\.fx\.test first visit, .*, \d+\.\d s/, { timeout: 15000 });
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 60000 });
  const final = posts[posts.length - 1];
  expect(final.kind).toBe('final');
  expect(final.mode).toBe('quick');
  expect(final.rows.map((r) => r.site)).toEqual(['https://one.fx.test/', 'https://three.fx.test/', 'https://hang.fx.test/']);
  expect(typeof final.rows[0].cold.shown).toBe('number');
  expect(typeof final.rows[1].warm.load).toBe('number');
  expect(final.rows[0].native).toEqual({ firstBytes: 55 });
  expect(final.rows[2].cold.shown).toMatch(/^error card: /);   // the card the app drew, not the bench's own limit
  expect(final.rows[2].cold.diag.elapsedMs).toBeLessThan(FAST.timeout);
  // EN-4: the finished run shows a copyable result code that decodes to the same stages
  const code = (await page.locator('#lbBenchCodeText').textContent()).trim();
  expect(code).toMatch(/^LBK1\.[A-Za-z0-9_-]+$/);
  await expect(page.locator('#lbBenchCode')).toBeVisible();
  const o = JSON.parse(Buffer.from(code.slice(5), 'base64url').toString('utf8'));
  expect(o.m).toBe('q');
  expect(o.r.map((r) => r[0])).toEqual(['one.fx.test', 'three.fx.test', 'hang.fx.test']);
  expect(o.r[2][2]).toBe('e');
  expect(o.r[0][2]).toBe('l');
  // a partial after every second site
  expect(posts.filter((p) => p.kind === 'partial')).toHaveLength(1);
  // each site opened and closed one tab
  expect(await page.evaluate(() => document.querySelectorAll('.tab[data-tab-id]').length)).toBe(tabsBefore);
  expect(errors.filter((e) => !/fx\.test/.test(e)), errors.join('\n')).toEqual([]);
});

// The bench opens a blank tab and navigates once, like typing the address (createTab(url) used to start the load twice).
test('the bench tab starts one navigation per load', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => window.__respond('https://one.fx.test/', { headers: { 'content-type': 'text/html' }, body: '<html><body>hi</body></html>' }));
  const id = await page.evaluate(() => { const n = window.__lbPerf.runs.length; window.__n0 = n; return window.LB_benchTab.open('https://one.fx.test/'); });
  expect(id).toBeGreaterThan(0);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  expect(await page.evaluate(() => window.__lbPerf.runs.slice(window.__n0).filter((r) => r.url === 'https://one.fx.test/').length)).toBe(1);
  expect(await page.evaluate(() => window.__count(/one\.fx\.test\/$/))).toBe(1);
});
