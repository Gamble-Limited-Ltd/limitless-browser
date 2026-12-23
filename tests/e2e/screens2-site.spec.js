const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// features.screens2: the site menu is one panel per site ("one big answer"), opened by the address bar chip and the shield.
const O = 'https://www.site.test';
const PAGE = '<html><head><title>Big Story</title></head><body><article><h1>Big Story</h1>' + ('<p>A long paragraph, written so the reader has enough text to call this an article and offer Lite view. </p>'.repeat(14)) + '</article></body></html>';
const ON = { ...LEGACY_FEATURES, screens2: true };
const SHOTS = process.env.LB_SHOTS;

const jarCookie = (d, n, ho = 0) => ({ n, v: '1', d, ho, p: '/', exp: null, http: 0 });
const JAR = [jarCookie('site.test', 'login'), jarCookie('www.site.test', 'here', 1), jarCookie('m.site.test', 'sub', 1), jarCookie('other.test', 'keep'),
  jarCookie('notsite.test', 'keep2'), jarCookie('site.test.evil.test', 'keep3', 1), jarCookie('test', 'keep4')];

async function visit(page, url) {
  await page.evaluate((u) => window.LB_go(u), url);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(300);
}
async function load(page, features = ON, { url = O + '/a', init, arg } = {}) {
  const errors = await boot(page, { features, init, arg });
  await page.evaluate(SETUP);
  await page.evaluate(([u, body]) => __respond(u, { headers: { 'content-type': 'text/html' }, body }), [url, PAGE]);
  await page.evaluate(() => window.LB_featuresReady);
  if (url) await visit(page, url);
  return errors;
}
const panel = (page) => page.locator('#lbSitePanel');
const head = (page) => page.locator('#lbSpHead');
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.endsWith(k))) || 'null'), key);
const jarNames = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('limitless:cookies:v1') || '[]').map((c) => c.n).sort());

test('chip and shield open one panel; allow and block ads on this site, and blocking off everywhere', async ({ page }) => {
  const errors = await load(page);
  await page.locator('#securityChip').click();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('#siteInfoPopup')).not.toHaveClass(/open/);
  await expect(page.locator('#lbSpSite')).toHaveText('site.test');
  await expect(head(page)).toHaveText('Protected');
  await expect(page.locator('#lbSpSub')).toHaveText('Ads and trackers are blocked here');

  await page.locator('#lbSpAds').click();
  await expect(head(page)).toHaveText('Ads allowed');
  await expect(page.locator('#lbSpAds')).toHaveText('Block ads on this site');
  expect(await stored(page, 'limitless:adblock:allowlist:v1')).toEqual(['www.site.test']);
  await expect(panel(page)).toBeVisible();
  await page.locator('#lbSpAds').click();
  await expect(head(page)).toHaveText('Protected');
  expect(await stored(page, 'limitless:adblock:allowlist:v1')).toEqual([]);

  await page.locator('#lbSpMore').click();
  await page.locator('#lbSpAll').click();
  await expect(head(page)).toHaveText('Not protected');
  await expect(page.locator('#lbSpAds')).toHaveText('Turn on ad blocking');
  await page.locator('#lbSpAds').click();
  await expect(head(page)).toHaveText('Protected');

  await page.locator('#blockToggle').click();   // the shield toggles the same panel
  await expect(panel(page)).toBeHidden();
  await page.locator('#blockToggle').click();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('#adblockModal')).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("clearing cookies asks first and removes this site's cookies only, subdomains included", async ({ page }) => {
  await load(page, ON, { init: (jar) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('limitless:cookies:v1', JSON.stringify(jar)); } }, arg: JAR });
  await page.locator('#securityChip').click();
  await page.locator('#lbSpCookies').click();
  await expect(page.locator('#lbSpAsk')).toHaveText('This signs you out of this site.');
  await page.locator('#lbSpNo').click();
  await page.waitForTimeout(500);
  expect(await jarNames(page)).toEqual(['here', 'keep', 'keep2', 'keep3', 'keep4', 'login', 'sub']);

  await page.locator('#lbSpCookies').click();
  await page.locator('#lbSpYes').click();
  await expect(page.locator('#lbSpDone')).toHaveText('Cookies cleared for this site.');
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => jarNames(page)).toEqual(['keep', 'keep2', 'keep3', 'keep4']);
});

test('game mode and Lite view use the existing per-site switches', async ({ page }) => {
  await load(page, { ...ON, gameMode: true, liteView: true });
  await page.locator('#securityChip').click();
  await expect(page.locator('#lbSpGame')).toHaveText('Game mode off');
  await page.locator('#lbSpGame').click();
  await expect(page.locator('#lbSpGame')).toHaveText('Game mode on');
  await expect(page.locator('#lbSpGame')).toHaveAttribute('aria-pressed', 'true');
  expect(await stored(page, 'limitless:gamemode:v1')).toEqual({ 'www.site.test': true });
  await expect(panel(page)).toBeVisible();

  await page.locator('#lbSpLite').click();
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#lbLite h1')).toHaveText('Big Story');
  await page.locator('#securityChip').click();
  await expect(page.locator('#lbSpSite')).toHaveText('site.test');
  await expect(head(page)).toHaveText('Lite view');
  await expect(page.locator('#lbSpAds')).toBeHidden();
  await expect(page.locator('#lbSpLite')).toHaveText('Lite view on');
  await page.locator('#lbSpLite').click();
  await expect(page.locator('#lbLite h1')).toBeHidden();
});

test('tiles stay away when their switches are off; report opens the existing dialog with this site', async ({ page }) => {
  await load(page);
  await page.locator('#securityChip').click();
  await expect(page.locator('#lbSpGame')).toBeHidden();
  await expect(page.locator('#lbSpLite')).toBeHidden();
  await page.locator('#lbSpReport').click();
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#lbReportDlg')).toBeVisible();
  await expect(page.locator('#lbRepCat')).toHaveValue('broken');
});

test('Details keeps what the old popups had', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await load(page);
  await page.locator('#securityChip').click();
  const more = page.locator('#lbSpMore');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#lbSpDetails')).toBeHidden();
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  for (const t of ['Connection is proxied', 'www.site.test', 'HTTPS - Encrypted', 'Cookies', 'Cache', 'Blocked on this page', 'Savings']) await expect(page.locator('#lbSpDetails')).toContainText(t);
  await page.locator('#lbSpCopy').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(O + '/a');
  await page.locator('#lbSpSettings').click();
  await expect(panel(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.getElementById('url').value)).toContain('settings');
});

test('keyboard: chip and shield open it, focus moves in, Escape returns focus', async ({ page }) => {
  await load(page);
  for (const id of ['securityChip', 'blockToggle']) {
    await page.locator('#' + id).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('#lbSpAds')).toBeFocused();
    expect(await page.locator('#lbSpAds').evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('#' + id)).toBeFocused();
  }
});

test('a Limitless page shows only what makes sense there', async ({ page }) => {
  await load(page, ON, { url: '' });
  await page.locator('#securityChip').click();
  await expect(head(page)).toHaveText('Limitless page');
  for (const id of ['lbSpAds', 'lbSpGame', 'lbSpLite', 'lbSpReport', 'lbSpCookies', 'lbSpCopy']) await expect(page.locator('#' + id)).toBeHidden();
  await page.locator('#lbSpMore').click();
  await expect(page.locator('#lbSpSettings')).toBeVisible();
});

test('private window: clearing touches the private cookies only', async ({ page }) => {
  await boot(page, { features: { ...ON, privateTabs: true, frameNet: true } });
  await page.evaluate((jar) => localStorage.setItem('limitless:cookies:v1', JSON.stringify(jar)), JAR);
  const [priv] = await Promise.all([page.context().waitForEvent('page'), page.evaluate(() => window.LB_newPrivateTab())]);
  await priv.waitForFunction(() => window.LB_access === 'ok' && window.LB_net && window.LB_net.curl, null, { timeout: 30000 });
  await expect(priv.locator('#url')).toBeVisible();
  await priv.waitForTimeout(1500);
  if (await priv.locator('#lbRelayNo').isVisible()) await priv.locator('#lbRelayNo').click();
  await priv.evaluate(SETUP);
  await priv.evaluate(([u, body]) => __respond(u, { headers: { 'content-type': 'text/html', 'set-cookie': 'mine=1; Path=/' }, body }), [O + '/a', PAGE]);
  await visit(priv, O + '/a');
  await priv.locator('#securityChip').click();
  await priv.locator('#lbSpCookies').click();
  await priv.evaluate(([u, body]) => __respond(u, { headers: { 'content-type': 'text/html' }, body }), [O + '/a', PAGE]);
  await priv.locator('#lbSpYes').click();
  await priv.locator('#lbSpMore').click();
  await expect(priv.locator('#lbSpDetails')).toContainText('None');
  await page.waitForTimeout(600);
  expect((await jarNames(page)).length).toBe(JAR.length);
});

test('switch off: the old popups, no panel, the chip as before', async ({ page }) => {
  await load(page, LEGACY_FEATURES);
  await page.locator('#securityChip').click();
  await expect(page.locator('#siteInfoPopup')).toHaveClass(/open/);
  await expect(page.locator('#siteInfoHost')).toHaveText('www.site.test');
  await page.locator('#blockToggle').click();
  await expect(page.locator('#adblockModal')).toHaveClass(/open/);
  await expect(panel(page)).toHaveCount(0);
  expect(await page.locator('#securityChip').evaluate((e) => [e.getAttribute('tabindex'), e.getAttribute('role')])).toEqual([null, null]);
});

// Screenshots for the board review: LB_SHOTS=<dir> only.
for (const [name, opts] of [['1366', { width: 1366, height: 768 }], ['400', { width: 400, height: 720 }]]) {
  for (const scheme of ['dark', 'light']) {
    test(`shots ${name} ${scheme}`, async ({ page }) => {
      test.skip(!SHOTS);
      await page.setViewportSize(opts);
      await page.emulateMedia({ colorScheme: scheme });
      await load(page, { ...ON, gameMode: true, liteView: true });
      const open = async (id) => { await page.locator(id).click(); await expect(panel(page)).toBeVisible(); await page.waitForTimeout(300); };
      await open('#securityChip');
      await page.screenshot({ path: `${SHOTS}/protected-${name}-${scheme}.png` });
      await page.locator('#lbSpGame').click();
      await page.locator('#lbSpAds').click();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${SHOTS}/allowed-${name}-${scheme}.png` });
      await page.locator('#lbSpMore').click();
      await page.locator('#lbSpCookies').click();
      await page.screenshot({ path: `${SHOTS}/details-${name}-${scheme}.png` });
      if (name === '1366') {
        await page.keyboard.press('Escape');
        await page.evaluate(() => document.querySelector('.skin-tile[data-skinval="chrome"]').click());
        await expect.poll(() => page.evaluate(() => !!(document.getElementById('skinStyles') || {}).sheet)).toBe(true);
        await open('#securityChip');
        await page.screenshot({ path: `${SHOTS}/skin-chrome-${scheme}.png` });
      }
    });
  }
}

test('a menu opened again while it is still closing stays open', async ({ page }) => {
  await load(page, LEGACY_FEATURES);
  for (const [id, target] of [['contextMenu', '.navbar'], ['tabContextMenu', '#tabStrip .tab']]) {
    const open = await page.evaluate(async ([id, target]) => {
      const right = () => document.querySelector(target).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
      const has = () => document.getElementById(id).classList.contains('active');
      right(); const first = has();
      const away = () => { for (const t of ['mousedown', 'click']) document.body.dispatchEvent(new MouseEvent(t, { bubbles: true })); };
      away(); right();
      await new Promise((r) => setTimeout(r, 400));
      const again = has();
      away();
      await new Promise((r) => setTimeout(r, 400));
      return [first, again, has()];
    }, [id, target]);
    expect(open, id).toEqual([true, true, false]);
  }
});
