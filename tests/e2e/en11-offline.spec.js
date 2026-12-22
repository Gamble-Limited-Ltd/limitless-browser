const { test, expect } = require('@playwright/test');

// EN-11: with the boot check unreachable and a good signed-in boot remembered on this device, the shell shows a local-only home.
const VJ = (on) => JSON.stringify({ version: 'x', sha: 'dev', features: { offlineHome: on } });
const ok = (on) => (r) => r.fulfill({ contentType: 'application/json', body: VJ(on) });
const seed = () => {
  const id = localStorage.getItem('limitless:inst:v1') || 'gi_test';
  localStorage.setItem('limitless:inst:v1', id);
  localStorage.setItem(id + ':limitless:bookmarks:v1', JSON.stringify([{ name: 'Wiki Bookmark', url: 'https://en.wikipedia.org/' }]));
  localStorage.setItem(id + ':limitless:recent', JSON.stringify([{ url: 'https://example.org/page', time: Date.now() }]));
};

async function goodBoot(page, on) {
  await page.route('**/version.json*', ok(on));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.LB_access === 'ok');
  await page.evaluate(seed);
}
async function cutAndReload(page, ws) {
  await page.unroute('**/version.json*');
  await page.route('**/version.json*', (r) => r.abort('connectionrefused'));
  await page.goto('/index.html');
}

test('switch on, good boot, then no network: local home with bookmarks, history, Retry, within 1 s', async ({ page }) => {
  const ws = []; page.on('websocket', (w) => ws.push(w.url()));
  await goodBoot(page, true);
  // Leave the booted page first: it is still probing relays, and its sockets are not the offline home's.
  await page.goto('about:blank');
  ws.length = 0;   // only sockets opened after the cut count
  await cutAndReload(page);
  const t0 = Date.now();
  await expect(page.locator('#lbOfflineHome')).toBeVisible({ timeout: 1000 });
  expect(Date.now() - t0).toBeLessThan(1000);
  await expect(page.locator('#lbOfflineHome')).toContainText('Wiki Bookmark');
  await expect(page.locator('#lbOfflineHome')).toContainText('example.org/page');
  await expect(page.locator('#lbOfflineRetry')).toBeVisible();
  await page.locator('.lbOfflineLink').first().click();
  await expect(page.locator('#lbOfflineNote')).toContainText('Retry');
  expect(page.url()).toContain('/index.html');
  expect(await page.evaluate(() => ({ access: window.LB_access, curl: window.LB_net.curl }))).toEqual({ access: 'offline', curl: null });
  expect(ws).toEqual([]);
});

test('Retry with the network back reaches the start page', async ({ page }) => {
  await goodBoot(page, true);
  await cutAndReload(page);
  await expect(page.locator('#lbOfflineHome')).toBeVisible();
  await page.unroute('**/version.json*');
  await page.route('**/version.json*', ok(true));
  await page.locator('#lbOfflineRetry').click();
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#lbOfflineHome')).toHaveCount(0);
});

test('Retry while still offline stays on the local home', async ({ page }) => {
  await goodBoot(page, true);
  await cutAndReload(page);
  await page.locator('#lbOfflineRetry').click();
  await expect(page.locator('#lbOfflineNote')).toContainText('Still offline');
});

test('switch off at the last good boot: today\'s Cannot reach screen', async ({ page }) => {
  await goodBoot(page, false);
  await cutAndReload(page);
  await expect(page.locator('#overlayText')).toHaveText(/Cannot reach Limitless/, { timeout: 30000 });
  await expect(page.locator('#lbOfflineHome')).toHaveCount(0);
});

test('never had a good boot: today\'s Cannot reach screen', async ({ page }) => {
  await page.route('**/version.json*', (r) => r.abort('connectionrefused'));
  await page.goto('/index.html');
  await expect(page.locator('#overlayText')).toHaveText(/Cannot reach Limitless/, { timeout: 30000 });
  await expect(page.locator('#lbOfflineHome')).toHaveCount(0);
});

for (const [status, name] of [[401, 'sign-in'], [403, 'invite']]) {
  test(`${name} answer clears the flag and the shell cache; the next offline open shows no local home`, async ({ page }) => {
    await goodBoot(page, true);
    await page.evaluate(async () => { await (await caches.open('lb-shell-test')).put('/index.html', new Response('x')); });
    await page.unroute('**/version.json*');
    await page.route('**/version.json*', (r) => r.fulfill({ status, body: 'no' }));
    await page.route('**/auth/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>gate</p>' }));
    await page.goto('/index.html');
    await page.waitForURL(/\/auth\//);
    expect(await page.evaluate(() => localStorage.getItem('limitless:offhome:v1'))).toBeNull();
    expect(await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('lb-shell-')))).toEqual([]);
    await page.unroute('**/version.json*');
    await page.route('**/version.json*', (r) => r.abort('connectionrefused'));
    await page.goto('/index.html');
    await expect(page.locator('#overlayText')).toHaveText(/Cannot reach Limitless/, { timeout: 30000 });
    await expect(page.locator('#lbOfflineHome')).toHaveCount(0);
  });
}
