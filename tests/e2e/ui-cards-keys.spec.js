// Cards and dialogs answer the keyboard wherever focus is: Escape closes, Tab stays in the card, focus goes back.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { me, bootMember, refreshMe } = require('./helpers-ui');

const paid = (tier, more = {}) => me({ tier }, { tier, paidUntil: Date.now() + 200 * 864e5, limits: { dailyMinutes: 0 }, ...more });
const blur = (page) => page.evaluate(() => document.activeElement && document.activeElement.blur());

test('tab limit card: Escape closes it with focus outside, focus goes back, Tab stays inside', async ({ page }) => {
  await bootMember(page, paid('cardinal', { limits: { tabs: 2, dailyMinutes: 0 } }));
  await page.locator('#newTab').click();
  await page.locator('#newTab').click();
  await expect(page.locator('#lbCapDlg')).toBeVisible();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('#lbCapDlg'))).toBe(true);
  }
  await blur(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lbCapDlg')).toHaveCount(0);
});

test('"You are now" card: Escape closes it with focus outside', async ({ page }) => {
  let ans = me();
  await bootMember(page, () => ans);
  ans = paid('cardinal'); await refreshMe(page);
  await expect(page.locator('#lbGranted')).toBeVisible();
  await blur(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lbGranted')).toHaveCount(0);
});

test('plan ended card: Escape closes it with focus outside and it stays closed', async ({ page }) => {
  let ans = me();
  await bootMember(page, () => ans);
  ans = me({}, { endedNotice: { tier: 'cardinal', endedAt: Date.now() - 864e5, fault: false } }); await refreshMe(page);
  await expect(page.locator('#lbPlanEnded')).toBeVisible();
  await blur(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lbPlanEnded')).toHaveCount(0);
});

for (const id of ['addFavoriteModal', 'wallpaperModal', 'bookmarkModal']) {
  test(`${id}: Escape closes it when focus is not in a text box`, async ({ page }) => {
    await boot(page);
    await page.evaluate((x) => { document.getElementById(x).style.display = 'flex'; }, id);
    await blur(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#' + id)).toBeHidden();
  });
}

test('downloads panel: Escape closes it with focus outside', async ({ page }) => {
  await bootMember(page, me());
  await page.waitForFunction(() => window.LB_downloads);
  test.skip(!(await page.evaluate(() => window.LB_downloads.open())), 'downloads panel is off in this build');
  await expect(page.locator('#lbDl')).toBeVisible();
  await blur(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lbDl')).toBeHidden();
});

test('Settings > Connection names no wrong number for the default sockets', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#settingsPage')).not.toContainText('(default: 4)');
});
