const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');
const { SETUP, setup } = require('./s3-helpers');

// 1.14.1 small speed batch: less repeated work when a page saves its data, and rewrite-cache records stored as Blob.
const O = 'https://save.test';
// What the storage shim posts from frames without native storage (cross-site embeds such as games, file://).
const ls = (t, k, v) => `parent.postMessage(${JSON.stringify({ t, origin: O, k, v })}, '*');`;

async function game(page) {
  const errors = await boot(page, { features: LEGACY_FEATURES });
  await page.evaluate(SETUP);
  await page.evaluate((u) => __respond(u, { headers: { 'content-type': 'text/html' }, body: '<html><head><title>Game</title></head><body>game</body></html>' }), O + '/');
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => window.__lbPerf.cur && window.__lbPerf.cur.marks.load != null, null, { timeout: 15000 });
  await page.evaluate(() => {
    window.__writes = { ls: 0, ck: 0, fail: false };
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      const n = k === 'limitless:pagels:v1' ? 'ls' : k === 'limitless:cookies:v1' ? 'ck' : null;
      if (n) { __writes[n]++; if (__writes.fail) throw new DOMException('full', 'QuotaExceededError'); }
      return set.call(this, k, v);
    };
  });
  const frame = page.frames().find((f) => f !== page.mainFrame() && /^blob:|\/view\/frame\.html/.test(f.url()));
  const run = async (js) => { await frame.evaluate(js); await page.waitForTimeout(700); return page.evaluate(() => ({ ...__writes })); };
  const stored = () => page.evaluate((o) => (JSON.parse(localStorage.getItem('limitless:pagels:v1') || '{}')[o] || {}), O);
  return { errors, run, stored };
}

test('saved site data: an unchanged value is not written again, a changed one is', async ({ page }) => {
  const { errors, run, stored } = await game(page);
  expect((await run(ls('lsSet', 'lvl', '3'))).ls).toBe(1);
  expect((await run(ls('lsSet', 'lvl', '3') + ls('lsRemove', 'nothing'))).ls).toBe(1);
  expect((await run(ls('lsSet', 'lvl', '4'))).ls).toBe(2);
  expect(await stored()).toEqual({ lvl: '4' });
  expect((await run(ls('lsRemove', 'lvl'))).ls).toBe(3);
  expect(await stored()).toEqual({});
  expect(errors).toEqual([]);
});

test('saved site data: a failed write and another tab\'s write are both repaired by saving the same value again', async ({ page }) => {
  const { run, stored } = await game(page);
  await page.evaluate(() => { __writes.fail = true; });
  await run(ls('lsSet', 'lvl', '7'));
  await page.evaluate(() => { __writes.fail = false; });
  await run(ls('lsSet', 'lvl', '7'));
  expect(await stored()).toEqual({ lvl: '7' });
  const other = await page.context().newPage();
  await other.goto('/package.json');
  await other.evaluate(() => localStorage.setItem('limitless:pagels:v1', '{}'));
  await page.waitForTimeout(300);
  await run(ls('lsSet', 'lvl', '7'));
  expect(await stored()).toEqual({ lvl: '7' });
});

test('cookie jar: the same cookie again is not written again; a new value and a delete are', async ({ page }) => {
  const { run } = await game(page);
  const jar = () => page.evaluate(() => JSON.parse(localStorage.getItem('limitless:cookies:v1') || '[]').map((c) => c.n + '=' + c.v));
  expect((await run("document.cookie = 'a=1'")).ck).toBe(1);
  expect((await run("document.cookie = 'a=1'; document.cookie = 'gone=1; max-age=0'")).ck).toBe(1);
  expect((await run("document.cookie = 'a=2'")).ck).toBe(2);
  expect(await jar()).toEqual(['a=2']);
  expect((await run("document.cookie = 'a=2; max-age=0'")).ck).toBe(3);
  expect(await jar()).toEqual([]);
});

test('rewrite cache: a Worker rewrite is stored as a Blob, and a string record from before is still read', async ({ page }) => {
  const errors = await setup(page);
  await page.evaluate(() => LB_rewrite.kv.open());
  const records = () => page.evaluate(async () => {
    const db = await LB_rewrite.kv.open();
    return new Promise((ok) => { const r = db.transaction('kv').objectStore('kv').getAll(); r.onsuccess = () => ok(r.result.map((x) => ({ k: x.k, blob: x.v instanceof Blob }))); });
  });
  await page.evaluate(() => LB_rewrite.async(__big()));
  await expect.poll(async () => (await records()).map((r) => r.blob)).toEqual([true]);
  const hit = () => page.evaluate(async () => { LB_rewrite.dropMemo(); const before = LB_rewrite.stats().persistHits; const out = await LB_rewrite.async(__big()); return { same: out === LB_rewrite.sync(__big()), hits: LB_rewrite.stats().persistHits - before }; });
  expect(await hit()).toEqual({ same: true, hits: 1 });
  const [{ k }] = await records();
  await page.evaluate(async (key) => { await LB_rewrite.kv.put(key, LB_rewrite.sync(__big()), 100); }, k);
  expect((await records())[0].blob).toBe(false);
  expect(await hit()).toEqual({ same: true, hits: 1 });
  expect(errors).toEqual([]);
});
