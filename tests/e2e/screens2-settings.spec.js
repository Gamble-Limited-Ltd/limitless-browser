// features.screens2: Settings A (search, Labs entry, Privacy order). Off means the page is as before.
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');
const { openSettings } = require('./helpers-ui');

const start = (page, f = {}) => boot(page, { features: { ...LEGACY_FEATURES, ...f } });
const open = async (page, f, section) => {
  const errors = await start(page, f);
  await page.waitForFunction(() => window.LB_featuresReady);
  await page.evaluate(() => window.LB_featuresReady);
  await openSettings(page, section);
  return errors;
};
const ids = (page) => page.evaluate(() => [...document.querySelectorAll('#settingsPage :is(input, select, textarea, button, .settings-switch)[id]')].map((e) => e.id).sort());
const search = (page) => page.getByRole('searchbox', { name: 'Search all settings' });

test('off: the page is unchanged', async ({ page }) => {
  await open(page, { labs: true }, 'privacy');
  await expect(search(page)).toHaveCount(0);
  await expect(page.locator('#settingsPage.lb-s2, .lb-set-h, .lb-set-title, #lbSetLabs, .lb-set-sites')).toHaveCount(0);
  await expect(page.locator('.settings-nav-item')).toHaveText(['General', 'Appearance', 'Privacy and data', 'Connection', 'Membership', 'About']);
  await expect(page.locator('.settings-card-head', { hasText: 'Privacy &' })).toBeVisible();
  await expect(page.locator('#settingsBlockSwitch')).not.toHaveAttribute('tabindex');
});

test('on: no control is lost', async ({ page }) => {
  await open(page, {});
  const off = await ids(page);
  await open(page, { screens2: true, labs: true });
  await expect(search(page)).toBeVisible();
  const on = await ids(page);
  expect(off.length).toBeGreaterThan(20);
  expect(off.filter((id) => !on.includes(id))).toEqual([]);
});

test('Privacy and data: Blocking, What we get, Clean up, with the same handlers and keys', async ({ page }) => {
  const errors = await open(page, { screens2: true }, 'privacy');
  await expect(page.locator('.lb-set-h')).toHaveText(['Blocking', 'What we get', 'Clean up']);
  await expect(page.locator('.lb-set-block').nth(0).locator('#settingsBlockSwitch, #settingsCookieSwitch, #settingsAllowlistTextarea')).toHaveCount(3);
  await expect(page.locator('.lb-set-block').nth(2).locator('#settingsClearCache, #settingsResetEverything')).toHaveCount(2);
  await expect(page.locator('#lbSetSitesN')).toHaveText('No sites');
  await page.locator('.lb-set-sites summary').press('Enter');
  await page.locator('#settingsAllowlistTextarea').fill('a.test\nb.test');
  await page.locator('#settingsSaveAllowlist').click();
  await expect(page.locator('#lbSetSitesN')).toHaveText('2 sites');
  const sw = page.getByRole('switch', { name: 'Hide cookie banners' });
  const before = await sw.getAttribute('aria-checked');
  await sw.press('Space');
  await expect(sw).not.toHaveAttribute('aria-checked', before);
  expect(await page.evaluate(() => window.LB_ls.getItem('limitless:adblock:cookies:v1'))).toBe(before === 'true' ? 'false' : 'true');
  expect(errors).toEqual([]);
});

test('search finds a setting by label or hint, opens its group and focuses it', async ({ page }) => {
  const errors = await open(page, { screens2: true });
  await search(page).fill('cookie pop');
  await expect(page.getByRole('status').filter({ hasText: 'found' })).toHaveText('1 setting found');
  await expect(page.locator('.lb-set-hit-g')).toHaveText(['Privacy and data']);
  await expect(page.locator('.settings-section:visible')).toHaveCount(0);
  await search(page).press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#settingsCookieSwitch')).toBeFocused();
  await expect(page.locator('.settings-nav-item.active')).toHaveText('Privacy and data');
  await expect(search(page)).toHaveValue('');

  await search(page).fill('paused sites');
  await search(page).press('Enter');
  await expect(page.locator('#settingsAllowlistTextarea')).toBeFocused();

  await search(page).fill('developer');
  await page.locator('.lb-set-hit', { hasText: 'Show developer tools' }).click();
  await expect(page.locator('#lbDevSwitch')).toBeFocused();

  await search(page).fill('zzzz');
  await expect(page.locator('#lbSetStatus')).toHaveText('No settings match "zzzz".');
  await expect(page.locator('#lbSetStatus')).toBeVisible();
  await search(page).press('Escape');
  await expect(page.locator('.settings-section[data-section="search"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Labs entry only with labs on', async ({ page }) => {
  await open(page, { screens2: true });
  await expect(search(page)).toBeVisible();
  await expect(page.locator('#lbSetLabs')).toHaveCount(0);
  await open(page, { screens2: true, labs: true });
  await expect(page.locator('.settings-nav-item:visible')).toHaveText(['General', 'Appearance', 'Privacy and data', 'Connection', 'Membership', 'Labs', 'About']);
  await page.evaluate(() => { window.__went = []; window.LB_go = (u) => window.__went.push(u); });
  await page.locator('#lbSetLabs').press('Enter');
  expect(await page.evaluate(() => window.__went)).toEqual(['limitless://labs']);
  await expect(page.locator('.settings-section[data-section="search"]')).toBeVisible();
});

test('health reports: the approved wording, and search stays usable at 400 px', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 760 });
  await open(page, { screens2: true, healthReports: true }, 'privacy');
  await expect(page.locator('#lbAutoReportsHint')).toContainText('which bot checks came up and if they got stuck');
  await expect(page.locator('#lbSetModelHint')).toHaveText('Chromebooks do not tell websites their model, so you type it.');
  await search(page).fill('device');
  await expect(page.locator('.lb-set-hit', { hasText: 'Share device details' })).toBeVisible();
  expect(await page.locator('.lb-set-main').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});
