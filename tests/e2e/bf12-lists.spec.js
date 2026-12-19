const { test, expect } = require('@playwright/test');
const crypto = require('node:crypto');
const { boot } = require('./helpers');

// BF-12 rule 2: daily lists from the home server (features.dailyLists, default off). Stubbed lists.json via page.route.
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function hashBin(host) {
  let a = 0x811c9dc5, b = 0x9e3779b1;
  for (let i = 0; i < host.length; i++) { const c = host.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
  b = (b ^ (b >>> 15)) >>> 0;
  return Buffer.from(new Uint32Array([a, b]).buffer);
}
const BIN = hashBin('stub-list.test');
const COOKIES = Buffer.from(JSON.stringify({ g: [], h: { 'x.test': ['.z'] } }));
const man = (o = {}) => JSON.stringify({ date: '2099-01-01', sha256: { 'hosts.bin': sha(BIN), 'cookies.json': sha(COOKIES) }, ...o });

async function setup(page, on, { manifest = man(), status = 200, bin = BIN } = {}) {
  await page.route('**/lists/lists.json', (r) => r.fulfill({ status, contentType: 'application/json', body: manifest }));
  await page.route('**/lists/hosts.bin*', (r) => r.fulfill({ status: 200, body: bin }));
  await page.route('**/lists/cookies.json*', (r) => r.fulfill({ status: 200, body: COOKIES }));
  await boot(page);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((on) => { LB_features.dailyLists = on; LB_features.cookieHide = true; LB_blocklist.reset(); LB_dailyLists.reset(); }, on);
}
const blockList = (page) => page.evaluate(async () => { await LB_blocklist.load(); return { size: LB_blocklist.size(), stub: LB_blocklist.hostBlocked('stub-list.test') }; });
const cookieSels = (page) => page.evaluate(async () => { await LB_cookies.load(); return LB_cookies.apply(document, 'x.test'); });

test('switch off: vendored lists, no lists.json request', async ({ page }) => {
  let hit = 0; page.on('request', (r) => { if (r.url().includes('/lists/')) hit++; });
  await setup(page, false);
  const r = await blockList(page);
  expect(r.stub).toBe(false); expect(r.size).toBeGreaterThan(1000);
  expect(hit).toBe(0);
});

test('switch on, newer list with matching hashes is used', async ({ page }) => {
  await setup(page, true);
  expect(await blockList(page)).toEqual({ size: 1, stub: true });
  expect(await cookieSels(page)).toBe(1);
});

test('failed fetch keeps the vendored list', async ({ page }) => {
  await setup(page, true, { status: 500 });
  const r = await blockList(page);
  expect(r.stub).toBe(false); expect(r.size).toBeGreaterThan(1000);
});

test('hash mismatch is ignored', async ({ page }) => {
  await setup(page, true, { manifest: man({ sha256: { 'hosts.bin': 'a'.repeat(64), 'cookies.json': 'b'.repeat(64) } }) });
  const r = await blockList(page);
  expect(r.stub).toBe(false); expect(r.size).toBeGreaterThan(1000);
});

test('list not newer than the vendored one is ignored', async ({ page }) => {
  await setup(page, true, { manifest: man({ date: '2026-11-15' }) });
  expect((await blockList(page)).stub).toBe(false);
});
