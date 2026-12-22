// BX-4 (features.chromeMatch): profile choice, and the per-site fallback to the old path. The matched session is a fake here.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

const SETUP = `
  window.__old = []; window.__matched = []; window.__reports = [];
  const page = new TextEncoder().encode('<html><head><title>Hello</title></head><body><h1>Real page</h1></body></html>');
  const ok = () => ({ status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => page.buffer.slice(0) });
  const doc = (log, fail) => ({ active_requests: 0, close() {}, set_connections() {},
    async fetch(url) { if (!url.includes('/page')) return { status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
      log.push(new URL(url).hostname); if (fail && new URL(url).hostname === 'bad.test') throw new Error('Request failed with error code 35: TLS connect error'); return ok(); } });
  window.LB_swapSession = async () => window.LB_net.curl;
  window.LB_net.curl = doc(window.__old, false);
  window.LB_chromeMatch.session = doc(window.__matched, true);
  window.LB_chromeMatch.majors = [130, 131];
  window.LB_autoReport = (c, h) => window.__reports.push(c + ':' + h);
`;
async function start(page, on) {
  await boot(page);
  await page.evaluate(SETUP);
  await page.evaluate((o) => { LB_features.chromeMatch = o; }, on);
}
const UA = (v) => `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36`;
const h1 = (page) => page.frameLocator('#frame').locator('h1');
const load = async (page, u) => { await page.evaluate((x) => LB_go(x), u); await expect(h1(page)).toHaveText('Real page', { timeout: 15000 }); };

test('profile choice from UA strings', async ({ page }) => {
  await start(page, true);
  const r = await page.evaluate((u) => { const f = (ua) => { const p = LB_chromeMatch.profileFor(ua); return p && p.major; };
    LB_chromeMatch.majors = [130, 131]; const a = [f(u[0]), f(u[1]), f(u[2]), f(u[3])]; LB_chromeMatch.majors = []; return [...a, f(u[0])]; },
  [UA(131), UA(129), UA(132), 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0']);
  expect(r).toEqual([131, null, 131, null, null]);
});

test('on: two matched failures put the host on the list, then the old path is used', async ({ page }) => {
  await start(page, true);
  await page.evaluate(() => { Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }); });
  await load(page, 'https://bad.test/page');
  expect(await page.evaluate(() => [__matched.length, __old.length, __reports.length])).toEqual([1, 1, 0]);
  await load(page, 'https://bad.test/page?b=2');
  expect(await page.evaluate(() => [__matched.length, __old.length, __reports])).toEqual([2, 2, ['chromematch_fallback:bad.test']]);
  expect(await page.evaluate(() => Object.keys(JSON.parse(LB_ls.getItem('limitless:chromematch:fallback:v1'))))).toEqual(['bad.test']);
  await load(page, 'https://bad.test/page?b=3');
  expect(await page.evaluate(() => [__matched.length, __old.length])).toEqual([2, 3]);
  // a new build sha clears the entry: the matched path is tried again
  await page.evaluate(() => { window.LB_BUILD_SHA = 'newsha'; });
  await load(page, 'https://bad.test/page?b=4');
  expect(await page.evaluate(() => [__matched.length, JSON.parse(LB_ls.getItem('limitless:chromematch:fallback:v1'))['bad.test']])).toEqual([3, undefined]);
});

test('off: matched path never used, no entry, no report', async ({ page }) => {
  await start(page, false);
  await page.evaluate(() => { Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }); });
  await load(page, 'https://bad.test/page');
  await load(page, 'https://bad.test/page?b=2');
  expect(await page.evaluate(() => [__matched.length, __old.length, __reports.length, LB_ls.getItem('limitless:chromematch:fallback:v1')])).toEqual([0, 2, 0, null]);
});

test('owner preview: only an account named by the gate gets it, with a switch; losing the name turns it off', async ({ page }) => {
  await boot(page);
  const st = (detail) => page.evaluate(async (d) => {
    if (d) { document.dispatchEvent(new CustomEvent('lb-member', { detail: d })); await new Promise((r) => setTimeout(r, 50)); }
    return [LB_features.chromeMatch === true, document.getElementById('settingsCmCard').hidden];
  }, detail);
  expect(await st({ membership: 'on' })).toEqual([false, true]);
  expect(await st({ membership: 'on', preview: ['swDoc'] })).toEqual([false, true]);
  expect(await st({ membership: 'on', preview: ['chromeMatch'] })).toEqual([true, false]);
  await page.evaluate(() => document.getElementById('settingsCmSwitch').click());
  expect(await st()).toEqual([false, false]);
  expect(await st({ membership: 'on', preview: ['chromeMatch'] })).toEqual([false, false]);
  await page.evaluate(() => document.getElementById('settingsCmSwitch').click());
  expect(await st()).toEqual([true, false]);
  expect(await st({ membership: 'on' })).toEqual([false, true]);
});
