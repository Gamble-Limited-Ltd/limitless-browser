const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// BF-10 site fix packs: a pack entry changes a fixture page (css + removeElement + setConstant); unknown scriptlet ignored; switch off changes nothing.
const O = 'https://bf10.test';
const PAGE = '<html><head><title>t</title></head><body><p id="p">hello</p><div id="ad">ad</div><div id="keep">keep</div></body></html>';
const PACK = { v: 1, entries: [{ host: 'bf10.test', css: '#p{color:rgb(1, 2, 3)}', scriptlets: [
  { name: 'removeElement', args: ['#ad'] }, { name: 'setConstant', args: ['lbFix.flag', 7] }, { name: 'evilEval', args: ['alert(1)'] }] }] };

async function load(page, on) {
  await page.context().route('**/fixes/fixes.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(PACK) }));
  await boot(page);
  await page.evaluate(SETUP);
  await page.evaluate(([o, html]) => { __respond(o + '/a', { headers: { 'content-type': 'text/html' }, body: html }); }, [O, PAGE]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((v) => { LB_features.fixPacks = v; return window.LB_fixes.load(); }, on);
  await page.evaluate((u) => window.LB_go(u), O + '/a');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  return (await (await page.locator('#frame').elementHandle()).contentFrame());
}
const probe = (fr) => fr.evaluate(() => ({ color: getComputedStyle(document.getElementById('p')).color, ad: !!document.getElementById('ad'), keep: !!document.getElementById('keep'), flag: window.lbFix && window.lbFix.flag }));

test('switch on: css, removeElement and setConstant apply; the unknown scriptlet is ignored', async ({ page }) => {
  const r = await probe(await load(page, true));
  expect(r).toEqual({ color: 'rgb(1, 2, 3)', ad: false, keep: true, flag: 7 });
});
test('switch off: the page is untouched', async ({ page }) => {
  const r = await probe(await load(page, false));
  expect(r.ad).toBe(true); expect(r.color).not.toBe('rgb(1, 2, 3)'); expect(r.flag).toBeUndefined();
});
