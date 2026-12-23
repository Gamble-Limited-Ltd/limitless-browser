// @ts-check
// Two windows of one device share saved site data and cookies: a save in one must not erase what the other wrote.
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const O = 'https://save.test';
const ls = (t, k, v) => `parent.postMessage(${JSON.stringify({ t, origin: O, k, v })}, '*');`;

async function open(page) {
  const errors = await boot(page, { features: LEGACY_FEATURES });
  await page.evaluate(SETUP);
  await page.evaluate((u) => __respond(u, { headers: { 'content-type': 'text/html' }, body: '<html><head><title>Game</title></head><body>game</body></html>' }), O + '/');
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => window.__lbPerf.cur && window.__lbPerf.cur.marks.load != null, null, { timeout: 15000 });
  const frame = page.frames().find((f) => f !== page.mainFrame() && f.url().startsWith('blob:'));
  return { errors, run: async (js) => { await frame.evaluate(js); await page.waitForTimeout(700); } };
}
const site = (page) => page.evaluate((o) => JSON.parse(localStorage.getItem('limitless:pagels:v1') || '{}')[o] || {}, O);
const jar = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('limitless:cookies:v1') || '[]').map((c) => c.n + '=' + c.v).sort());
async function two(page) {
  const a = await open(page), other = await page.context().newPage(), b = await open(other);
  return { a, b, other };
}

test('saved site data from both windows is kept, and a removal or a clear is not undone', async ({ page }) => {
  const { a, b } = await two(page);
  await a.run(ls('lsSet', 'a', '1'));
  await b.run(ls('lsSet', 'b', '2'));
  expect(await site(page)).toEqual({ a: '1', b: '2' });
  await a.run(ls('lsRemove', 'b'));
  await b.run(ls('lsSet', 'c', '3'));
  expect(await site(page)).toEqual({ a: '1', c: '3' });
  await a.run(ls('lsClear'));
  await b.run(ls('lsSet', 'd', '4'));
  expect(await site(page)).toEqual({ d: '4' });
  expect(a.errors.concat(b.errors)).toEqual([]);
});

test('cookies from both windows are kept, and a delete is not undone', async ({ page }) => {
  const { a, b } = await two(page);
  await a.run("document.cookie = 'a=1'");
  await b.run("document.cookie = 'b=2'");
  expect(await jar(page)).toEqual(['a=1', 'b=2']);
  await a.run("document.cookie = 'b=; max-age=0'");
  await b.run("document.cookie = 'c=3'");
  expect(await jar(page)).toEqual(['a=1', 'c=3']);
  expect(a.errors.concat(b.errors)).toEqual([]);
});
