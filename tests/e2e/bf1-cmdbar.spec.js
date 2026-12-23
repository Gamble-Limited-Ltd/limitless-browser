// BF-1 command bar (features.cmdBar, off by default; docs/2.0/specs/12-browser-features.md).
const { test, expect } = require('@playwright/test');
const { boot, menuItem, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const PAGE = 'https://keys.test/plain';
const EVIL = '<img src=x onerror="window.__pwned=1">Evil';
async function setup(page, on = true) {
  const errors = await boot(page, {
    features: { ...LEGACY_FEATURES, cmdBar: on },
    init: (evil) => localStorage.setItem('limitless:tour:v1', 'done') || (window.__evil = evil), arg: EVIL,
  });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  return errors;
}
async function load(page, url, body) {
  await page.evaluate(({ url, body }) => { __respond(url, { status: 200, headers: { 'content-type': 'text/html' }, body }); LB_go(url); }, { url, body });
  await expect(page.frameLocator('#frame').locator('#here')).toBeVisible({ timeout: 8000 });
}
const bar = (page) => page.locator('#lbCmd');
const input = (page) => page.locator('#lbCmdIn');
const rows = (page) => page.locator('#lbCmd [role="option"] .lb-cmd-l');
const press = (page) => page.keyboard.press('Control+k');

test('open, filter, run an action; Esc returns focus', async ({ page }) => {
  const errors = await setup(page);
  await page.locator('#url').focus();
  await press(page);
  await expect(bar(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  await expect(page.locator('#lbCmd [role="group"]')).toHaveCount(2); // nothing typed: open tabs and actions
  await page.keyboard.press('Tab');
  await expect(input(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('#url')).toBeFocused();

  const before = await page.evaluate(() => LB_cmd.tabs().length);
  await press(page);
  await input(page).fill('new ta');
  await expect(rows(page).filter({ hasText: /^New tab$/ })).toHaveCount(1);
  await page.locator('#lbCmd [role="option"]', { has: page.getByText('New tab', { exact: true }) }).last().click();
  await expect(bar(page)).toHaveCount(0);
  expect(await page.evaluate(() => LB_cmd.tabs().length)).toBe(before + 1);

  await press(page);
  await input(page).fill('open plans');
  await expect(rows(page).first()).toHaveText('Open Plans');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => LB_cmd.tabs().find((t) => t.active).url)).toBe('limitless://plans');
  expect(errors).toEqual([]);
});

test('word starts come before substrings; arrows move; nothing found says so', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => LB_cmd.saved); // hook present
  await page.evaluate(() => { const list = [{ name: 'Concat notes', url: 'https://a.test/' }, { name: 'My cat page', url: 'https://b.test/' }]; const real = LB_cmd.saved; LB_cmd.saved = () => list.concat(real()); });
  await press(page);
  await input(page).fill('cat');
  const group = page.locator('#lbCmd [role="group"][aria-label="Bookmarks and favourites"] .lb-cmd-l');
  await expect(group).toHaveText(['My cat page', 'Concat notes']);
  await expect(page.locator('#lbCmd [aria-selected="true"]')).toHaveCount(1);
  const first = await input(page).getAttribute('aria-activedescendant');
  await page.keyboard.press('ArrowDown');
  expect(await input(page).getAttribute('aria-activedescendant')).not.toBe(first);
  await input(page).fill('zzzzqqq');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#lbCmd [role="status"]')).toHaveText('Nothing matches.');
});

test('a settings row opens its settings group', async ({ page }) => {
  await setup(page);
  await press(page);
  await input(page).fill('hide cookie');
  await expect(rows(page).first()).toHaveText('Hide cookie popups');
  await page.keyboard.press('Enter');
  await expect(page.locator('#settingsCookieSwitch')).toBeVisible();
});

test('a title containing HTML renders as text', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => { LB_cmd.saved = () => [{ name: window.__evil, url: 'https://evil.test/' }]; });
  await press(page);
  await input(page).fill('evil');
  await expect(rows(page).first()).toHaveText(EVIL);
  await expect(page.locator('#lbCmd img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('Ctrl+K in a page opens the bar; a page that handles it keeps it', async ({ page }) => {
  await setup(page);
  await load(page, PAGE, '<p id="here">plain</p>');
  await page.frameLocator('#frame').locator('#here').click();
  await press(page);
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('Escape');

  await load(page, 'https://keys.test/own', '<p id="here">own</p><script>addEventListener("keydown", (e) => { if (e.ctrlKey && e.key === "k") { e.preventDefault(); document.getElementById("here").textContent = "mine"; } });</script>');
  await page.frameLocator('#frame').locator('#here').click();
  await press(page);
  await expect(page.frameLocator('#frame').locator('#here')).toHaveText('mine');
  await page.waitForTimeout(300);
  await expect(bar(page)).toHaveCount(0);
});

test('menu item opens it', async ({ page }) => {
  await setup(page);
  await menuItem(page, 'cmdbar');
  await expect(input(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#lbMenuBtn')).toBeFocused();
});

test('switch off: Ctrl+K opens nothing, is not swallowed, and there is no menu item', async ({ page }) => {
  await setup(page, false);
  await page.evaluate(() => addEventListener('keydown', (e) => { if (e.key === 'k') setTimeout(() => { window.__prevented = e.defaultPrevented; }); }));
  await press(page);
  await expect.poll(() => page.evaluate(() => window.__prevented)).toBe(false);
  await expect(bar(page)).toHaveCount(0);
  await load(page, PAGE, '<p id="here">plain</p>');
  await page.frameLocator('#frame').locator('#here').click();
  await press(page);
  await page.waitForTimeout(300);
  await expect(bar(page)).toHaveCount(0);
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu .lb-mi[data-id="cmdbar"]')).toBeHidden();
});

for (const [theme, mode] of [['vault', 'dark'], ['ledger', 'light']]) {
  test(`screenshot ${theme} ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await setup(page);
    await page.evaluate(([t, m]) => { const r = document.documentElement; r.setAttribute('data-lb-theme', t); r.setAttribute('data-lb-mode', m); }, [theme, mode]);
    await press(page);
    await page.keyboard.press('ArrowDown');
    await page.screenshot({ path: `test-results/cmdbar-${theme}-${mode}.png` });
  });
}

// 1.14.2: the new tab's start page took the focus 60 ms later, so fast typing into the bar went into the search box behind it.
test('the start page does not take the focus from an open command bar', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => { document.getElementById('newTab').click(); window.LBUI.openCmd(); });
  await page.waitForTimeout(250);
  await expect(input(page)).toBeFocused();
});
