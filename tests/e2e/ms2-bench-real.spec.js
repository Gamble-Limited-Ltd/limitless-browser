const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// Bench v2 (docs/1.3/BENCH-V2.md): the real LB_benchTab (a real tab, one go()) against scripted sites, one of which never answers.
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const HTML = (t) => ({ headers: { 'content-type': 'text/html' }, body: '<html><head><title>' + t + '</title></head><body><h1>' + t + '</h1></body></html>' });
const FAST = { memGap: 0, memWait: 100, gameMs: 300, gameSettle: 50, checkSeen: 200, checkMs: 300, reloadMs: 300, retryMs: [10, 10], timeout: 2500, grace: 800 };

test('Quick test: real tabs, a site that never loads times out and the run goes on, partial after every site', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({ owner: true, version: 'abc1234', stepup: false })));
  const posts = [];
  await page.route('**/_lb/bench', (r) => { posts.push(JSON.parse(r.request().postData())); return r.fulfill(json({ ok: true })); });
  const errors = await setup(page);
  await page.evaluate(() => {
    for (const h of ['one', 'hang', 'three']) window.__respond('https://' + h + '.fx.test/', h === 'hang' ? { delay: 600000, body: 'x' } : { headers: { 'content-type': 'text/html' }, body: '<html><head><title>' + h + '</title></head><body><h1>' + h + '</h1></body></html>' });
  });
  await page.evaluate((lim) => {
    window.LB_benchSites = ['https://one.fx.test/', 'https://hang.fx.test/', 'https://three.fx.test/'];
    window.LB_benchLimits = lim;
    window.LB_benchNative = async () => ({ firstBytes: 55 });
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
  expect(final.rows.map((r) => r.site)).toEqual(['https://one.fx.test/', 'https://hang.fx.test/', 'https://three.fx.test/']);
  expect(typeof final.rows[0].cold.shown).toBe('number');
  expect(typeof final.rows[2].warm.load).toBe('number');
  expect(final.rows[0].native).toEqual({ firstBytes: 55 });
  expect(final.rows[1].cold.shown).toMatch(/^timed out at first bytes/);
  // EN-4: the finished run shows a copyable result code that decodes to the same stages
  const code = (await page.locator('#lbBenchCodeText').textContent()).trim();
  expect(code).toMatch(/^LBK1\.[A-Za-z0-9_-]+$/);
  await expect(page.locator('#lbBenchCode')).toBeVisible();
  const o = JSON.parse(Buffer.from(code.slice(5), 'base64url').toString('utf8'));
  expect(o.m).toBe('q');
  expect(o.r.map((r) => r[0])).toEqual(['one.fx.test', 'hang.fx.test', 'three.fx.test']);
  expect(['t', 'n', 'f']).toContain(o.r[1][2]);   // never got past start
  expect(o.r[0][2]).toBe('l');
  // one partial per site, each carrying the rows so far (sent in order; one may carry a later row when the server is slow)
  const partials = posts.filter((p) => p.kind === 'partial');
  const n = partials.map((p) => p.rows.length);
  expect(n).toHaveLength(3);
  expect(n[0]).toBeGreaterThanOrEqual(1);
  expect(n[2]).toBe(3);
  expect([...n].sort()).toEqual(n);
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
