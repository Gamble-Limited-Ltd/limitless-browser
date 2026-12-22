const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// Ad boxes and a member's own hide filters. Before this fix no rule was ever applied: it was written to a document without a view.
const O = 'https://hide.test';
const box = (id, attr) => `<div id="${id}" ${attr} style="height:20px">x</div>`;
const PAGE = '<html><head><title>t</title></head><body>' + box('slot', 'data-ad-slot="1"') + box('gpt', '') .replace('id="gpt"', 'id="div-gpt-ad-1"') +
  box('pad', 'class="keypad-row"') + box('thr', 'class="thread-list download-box"') + box('own', 'class="promo"') + box('host', 'class="side"') + box('ok', '') + '</body></html>';

async function run(page, { filters, on = false, stream = false, allow } = {}) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, adHide: on, streamDoc: stream } });
  await page.evaluate(SETUP);
  await page.evaluate(([o, html, f, al]) => {
    if (f) LB_ls.setItem('limitless:custom-filters:v1', f);
    if (al) LB_ls.setItem('limitless:adblock:allowlist:v1', JSON.stringify([al]));
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: html });
  }, [O, PAGE, filters, allow]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok', { state: 'attached' });
  return fr.evaluate(() => [...document.querySelectorAll('body > div[id]')].filter((e) => getComputedStyle(e).display === 'none').map((e) => e.id));
}

for (const stream of [false, true]) {
  test(`switch on: ad boxes are hidden, look-alike names stay (streamed ${stream})`, async ({ page }) => {
    expect(await run(page, { on: true, stream })).toEqual(['slot', 'div-gpt-ad-1']);
  });
  test(`a member's own filters hide with the switch off, one bad line does not stop the rest (streamed ${stream})`, async ({ page }) => {
    expect(await run(page, { stream, filters: '! note\n##..bad[\n##.promo\nhide.test##.side\nother.test###ok\n##body{color:red}' })).toEqual(['own', 'host']);
  });
}
test('a site on the allowlist hides nothing', async ({ page }) => {
  expect(await run(page, { on: true, filters: '.promo', allow: 'hide.test' })).toEqual([]);
});
test('switch off and no filters: nothing hidden', async ({ page }) => {
  expect(await run(page)).toEqual([]);
});
