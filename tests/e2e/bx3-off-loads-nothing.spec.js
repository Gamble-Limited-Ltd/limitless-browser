// BX-3 (features.chromeMatch off, the default): nothing of the matched engine is fetched, so the boot size gate is untouched.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { startWisp } = require('./wispserver');

test('switch off: no matched wasm, no profiles.json, no session', async ({ page }) => {
  const urls = [];
  page.on('request', (r) => urls.push(new URL(r.url()).pathname));
  await boot(page);
  await page.waitForTimeout(1500);
  expect(urls.filter((u) => /vendor\/libcurl\/.*bssl|vendor\/chromematch/.test(u))).toEqual([]);
  expect(urls.some((u) => /vendor\/libcurl\/0\.7\.5\/libcurl\.wasm/.test(u))).toBe(true);   // the old engine still loads
  expect(await page.evaluate(() => [LB_features.chromeMatch === true, LB_chromeMatch.session, LB_chromeMatch._lib])).toEqual([false, null, null]);
});

test('switch on but the profile has no curl values: stays on the old path', async ({ page }) => {
  await page.route('**/vendor/chromematch/profiles.json', (r) => r.fulfill({ contentType: 'application/json', body: '{"majors":[130]}' }));
  const urls = [];
  page.on('request', (r) => urls.push(new URL(r.url()).pathname));
  await boot(page);
  const r = await page.evaluate(async () => { LB_features.chromeMatch = true; await LB_chromeMatch.load(); return LB_chromeMatch.swap('wss://x.test/'); });
  expect(r).toBeNull();
  expect(urls.filter((u) => /bssl/.test(u))).toEqual([]);
});

test('switch on with a real profile: the matched engine loads lazily and carries the profile', async ({ page }) => {
  const urls = [];
  page.on('request', (r) => urls.push(new URL(r.url()).pathname));
  await boot(page);
  expect(urls.filter((u) => /bssl/.test(u))).toEqual([]);
  const r = await page.evaluate(async () => {
    LB_features.chromeMatch = true; await LB_chromeMatch.load();
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36' });   // newer than any profile: nearest older
    const s = await LB_chromeMatch.swap('wss://127.0.0.1:1/');
    return { has: !!s && LB_chromeMatch.session === s, major: LB_chromeMatch.profileFor().major, prof: s && s.profile_json.includes('X25519MLKEM768') };
  });
  expect(r.has).toBe(true); expect(r.prof).toBe(true); expect(r.major).toBeGreaterThanOrEqual(153);
  expect(urls.some((u) => /vendor\/libcurl\/0\.7\.5-bssl1\/libcurl\.wasm/.test(u))).toBe(true);
});

// EN-1 rule 6 with the Worker: curlWorker on, chromeMatch off: the Worker runs the old engine only and never fetches the matched one.
test('switch off with curlWorker on: the Worker loads nothing of the matched engine', async ({ page }) => {
  const wisp = await startWisp();
  const urls = [];
  page.context().on('request', (r) => urls.push(new URL(r.url()).pathname));   // context level: Worker requests included
  try {
    await boot(page, { features: { ownRelay: true, ownSockets: 4, curlWorker: true } });
    await page.evaluate(() => window.LB_featuresReady);
    await page.evaluate((u) => window.LB_swapSession(u), wisp.url);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => [LB_CurlWorker.stats.created > 0, LB_chromeMatch.session])).toEqual([true, null]);
    expect(urls.some((u) => /curl-worker\.js/.test(u))).toBe(true);
    expect(urls.filter((u) => /bssl|vendor\/chromematch/.test(u))).toEqual([]);
  } finally { await wisp.close(); }
});
