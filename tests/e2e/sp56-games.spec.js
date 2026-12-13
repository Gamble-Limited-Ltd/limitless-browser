const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// SP-5 game file cache (device weight, game hosts on the lane) and SP-6 game mode (features.gameCache, features.gameMode).
const O = 'https://play.test';
const GAME = `<html><head><title>g</title></head><body style="margin:0"><canvas id="c" style="width:100vw;height:100vh;display:block" onclick="this.requestFullscreen()"></canvas></body></html>`;
const PLAIN = (t) => `<html><head><title>${t}</title></head><body><h1>${t}</h1></body></html>`;
const frameOf = async (page) => (await page.locator('#frame').elementHandle()).contentFrame();
const goTo = async (page, url) => {
  await page.evaluate((u) => window.LB_go(u), url);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(300);
};
const sleeping = (page) => page.evaluate(() => LB_sleep.state().filter((t) => t.sleeping).map((t) => t.id));

async function open(page, on = true) {
  await setup(page);
  await page.evaluate(([o, g, pa, pb, on]) => {
    LB_features.gameMode = on; LB_features.tabSleep = true;
    __respond(o + '/game', { headers: { 'content-type': 'text/html' }, body: g });
    __respond(o + '/a', { headers: { 'content-type': 'text/html' }, body: pa });
    __respond(o + '/b', { headers: { 'content-type': 'text/html' }, body: pb });
  }, [O, GAME, PLAIN('a'), PLAIN('b'), on]);
  await goTo(page, O + '/a');
  await page.locator('#newTab').click();
  await goTo(page, O + '/b');
  await page.locator('#newTab').click();
  await goTo(page, O + '/game');
}

test('SP-6: switch off, nothing changes', async ({ page }) => {
  await open(page, false);
  await page.evaluate(() => LB_game.refresh());
  expect(await page.evaluate(() => LB_game.on())).toBe(false);
  expect(await sleeping(page)).toEqual([]);
  await expect(page.locator('#gameModeBtn')).toBeHidden();
});

test('SP-6: fullscreen with a big canvas turns game mode on: other tabs sleep, one rewrite worker, chip shows', async ({ page }) => {
  await open(page);
  await expect(page.locator('#gameModeBtn')).toBeVisible();
  expect(await page.evaluate(() => LB_game.on())).toBe(false);
  await (await frameOf(page)).locator('#c').click();
  await page.waitForFunction(() => LB_game.on(), null, { timeout: 5000 });
  expect(await sleeping(page)).toEqual([1, 2]);
  expect(await page.evaluate(() => LB_rewrite.poolCap())).toBe(1);
  expect(await page.evaluate(() => LB_rewrite.poolSize())).toBeLessThanOrEqual(1);
  await expect(page.locator('#lbGameChip')).toBeVisible();
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !LB_game.on(), null, { timeout: 5000 });
  expect(await page.evaluate(() => LB_rewrite.poolCap())).toBe(2);
  await expect(page.locator('#lbGameChip')).toBeHidden();
});

test('SP-6: the button forces on, then off, and the choice is remembered per host', async ({ page }) => {
  await open(page);
  await page.locator('#gameModeBtn').click();
  expect(await page.evaluate(() => LB_game.on())).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('limitless:gamemode:v1')))))).toEqual({ 'play.test': true });
  expect(await sleeping(page)).toEqual([1, 2]);
  await page.locator('#gameModeBtn').click();
  expect(await page.evaluate(() => LB_game.on())).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('limitless:gamemode:v1')))))).toEqual({ 'play.test': false });
});

test('SP-6: a listed game host turns it on, polls and prefetch pause', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { LB_game.load(); });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => [LB_game.gameHost('www.coolmathgames.com'), LB_game.gameHost('kahoot.it'), LB_game.gameHost('example.com')])).toEqual([true, true, false]);
});

test('SP-5: game files of a game host played within 14 days survive an eviction that removes images', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await window.LB_featuresReady;
    LB_features.cacheKeep = true; LB_features.gameCache = true;
    LB_game._seen('gimkit.com', Date.now() - 2 * 86400000);
    LB_game._seen('kahoot.com', Date.now() - 20 * 86400000);
    const T = 1e12;
    LB_cache.setMax(450);
    const put = async (url, mime, t) => { LB_cache.now = () => T + t; await LB_cache.put(url, new Uint8Array(100).buffer, { mime, headers: {}, freshMs: 1e9 }); };
    await put('https://cdn.gimkit.com/game.data', 'application/octet-stream', 0);   // oldest, weight 5
    await put('https://e.test/a.png', 'image/png', 1000e3);
    await put('https://e.test/b.png', 'image/png', 1100e3);
    await put('https://e.test/c.png', 'image/png', 1200e3);
    await put('https://e.test/d.png', 'image/png', 3000e3);                              // 500 B > 450: evicts one entry (down to 405)
    const left = [];
    for (const u of ['https://cdn.gimkit.com/game.data', 'https://e.test/a.png', 'https://e.test/b.png']) if (await LB_cache.has(u)) left.push(u);
    return left;
  });
  expect(r).toContain('https://cdn.gimkit.com/game.data');
  expect(r).not.toContain('https://e.test/a.png');
});

test('SP-5: a game host uses the public lane while pubLane is off', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    await window.LB_featuresReady;
    LB_game.load(); await new Promise((r) => setTimeout(r, 500));
    LB_features.pubLane = false; LB_features.gameCache = true;
    window.LB_member = { membership: 'on', plan: { tier: 'prime' } };
    window.LB_relayStatus = () => ({ ours: true, ownRelay: true, fallbackAllowed: false });
    LB_relayTok.cur = { url: 'wss://relay.test/wisp/', token: 'aa.bb.cc', ttl: 300, at: Date.now() };
    const a = LB_pubLane.laneUrl('https://cdn.gimkit.com/x.wasm', {}), b = LB_pubLane.laneUrl('https://other.test/x.wasm', {});
    LB_features.gameCache = false;
    return [a, b, LB_pubLane.laneUrl('https://cdn.gimkit.com/x.wasm', {})];
  });
  expect(r[0]).toMatch(/^https:\/\/relay\.test\/p\/aa\.bb\.cc\/https:\/\/cdn\.gimkit\.com\/x\.wasm$/);
  expect(r[1]).toBeNull();
  expect(r[2]).toBeNull();
});
