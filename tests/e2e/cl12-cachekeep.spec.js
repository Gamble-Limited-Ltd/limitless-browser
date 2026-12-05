const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// CL-12: features.cacheKeep. Cap from the storage quota (200 MB floor, 400 MB ceiling) and weighted eviction.
const MB = 1024 * 1024;

test('cap follows the storage quota: floor 200 MB, 10 percent in the middle, ceiling 400 MB', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await window.LB_featuresReady;
    LB_features.cacheKeep = true;
    const out = [];
    for (const q of [1000 * 1024 * 1024, 3000 * 1024 * 1024, 20000 * 1024 * 1024]) {
      Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: q }) });
      await LB_cache.applyCap();
      out.push(LB_cache.max());
    }
    return out;
  });
  expect(r).toEqual([200 * MB, Math.floor(300 * MB), 400 * MB]);
});

test('cacheKeep off: the cap stays 200 MB', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    LB_features.cacheKeep = false;
    Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1e12 }) });
    await LB_cache.applyCap();
    return LB_cache.max();
  });
  expect(r).toBe(200 * MB);
});

test('eviction: an old script outlives a newer image when over the cap', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await window.LB_featuresReady;
    LB_features.cacheKeep = true;
    const T = 1e12;
    LB_cache.setMax(450);
    const put = async (name, mime, t) => { LB_cache.now = () => T + t; await LB_cache.put('https://e.test/' + name, new Uint8Array(100).buffer, { mime, headers: {}, freshMs: 1e9 }); };
    await put('app.js', 'application/javascript', 0);        // oldest, weight 3: effective age 1000 s
    await put('a.png', 'image/png', 1000e3);                  // age 2000 s at the end, weight 1
    await put('b.png', 'image/png', 1100e3);
    await put('c.png', 'image/png', 1200e3);
    await put('d.png', 'image/png', 3000e3);                  // 500 B > 450: evicts down to 90 percent (405)
    const left = [];
    for (const n of ['app.js', 'a.png', 'b.png', 'c.png', 'd.png']) if (await LB_cache.has('https://e.test/' + n)) left.push(n);
    return left;
  });
  expect(r).toContain('app.js');
  expect(r).not.toContain('a.png');
});
