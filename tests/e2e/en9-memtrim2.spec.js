const { test, expect } = require('@playwright/test');
const { serve, open, load, tenTabs, measure } = require('./en9-memtrim2-probe');

// features.memTrim2 (EN-9): on a device with 4 GB or less the idle rewrite Workers are closed (rewriteCache off here so every script
// really goes to a Worker). The last two tests are the memory probe (EN9B lines, LB_EN9_PROBE=1).
let srv;
test.beforeAll(async () => { srv = await serve(); });
test.afterAll(async () => { await srv.close(); });

const pool = (page) => page.evaluate(() => LB_rewrite.poolSize());
const stats = (page) => page.evaluate(() => LB_rewrite.stats());
async function idled(page, features, opts) {
  const errors = await open(page, srv, features, opts);
  await page.evaluate(() => { LB_rewrite.idleMs = 300; });
  await load(page, srv.base + '/p0');
  expect((await stats(page)).worker).toBeGreaterThan(0);
  await page.frameLocator('#frame').locator('#in').fill('typed');
  await page.waitForTimeout(1200);
  return errors;
}

test('on, 4 GB: idle rewrite Workers close, the page keeps its state, the next page rewrites in a Worker again', async ({ page }) => {
  const errors = await idled(page, { memTrim2: true, rewriteCache: false });
  expect(await pool(page)).toBe(0);
  await expect(page.frameLocator('#frame').locator('#in')).toHaveValue('typed');
  const before = await stats(page);
  await load(page, srv.base + '/p1');
  const after = await stats(page);
  expect(after.worker).toBeGreaterThan(before.worker);
  expect([after.sync, after.fallback]).toEqual([before.sync, before.fallback]);
  expect(errors).toEqual([]);
});

test('on, 4 GB: a navigation starts a Worker at once, before any script arrives', async ({ page }) => {
  await idled(page, { memTrim2: true, rewriteCache: false });
  expect(await pool(page)).toBe(0);
  await page.evaluate((u) => { window.LB_go(u); }, srv.base + '/slow');
  await expect.poll(() => pool(page), { timeout: 2000 }).toBe(1);
});

for (const [name, features, deviceMemory] of [['switch off', { memTrim2: false }, 4], ['8 GB', { memTrim2: true }, 8]]) {
  test(`${name}: the rewrite Workers stay`, async ({ page }) => {
    await idled(page, { rewriteCache: false, ...features }, { deviceMemory });
    expect(await pool(page)).toBeGreaterThan(0);
  });
}

for (const on of [false, true]) test(`probe: 10 heavy tabs then idle, memTrim2 ${on}`, async ({ page, browser }) => {
  test.skip(!process.env.LB_EN9_PROBE, 'measurement, set LB_EN9_PROBE=1');
  test.setTimeout(180000);
  const errors = await open(page, srv, { memTrim2: on });
  await page.evaluate(() => { LB_rewrite.idleMs = 10000; });
  await tenTabs(page, srv);
  await page.waitForTimeout(34000);   // the renderer gives memory back for about 30 s after the last load
  console.log('EN9B ' + JSON.stringify({ on, ...(await measure(page, browser)), rwWorkers: await pool(page) }));
  expect(errors).toEqual([]);
});
