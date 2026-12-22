// @ts-check
// screens2: the main menu with quick tiles on top (board "Main menu A"). Off by default.
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');
const { me, bootMember } = require('./helpers-ui');

const ON = { features: { ...LEGACY_FEATURES, screens2: true } };
const ALL = { features: { ...LEGACY_FEATURES, screens2: true, privateTabs: true, cmdBar: true, labs: true, accountPage: true, liteView: true } };
// the Labs row needs the list version.json carries next to the switches
const withLabs = (page) => page.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 'dev', sha: 'dev', features: ALL.features, labs: {} }) }));
const menu = (page) => page.locator('#lbMenu');
const shown = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((b) => b.checkVisibility()).map((b) => b.dataset.id), sel);
const open = async (page) => { await page.locator('#lbMenuBtn').click(); await expect(menu(page)).toBeVisible(); };

test('switch off: the menu is the old one', async ({ page }) => {
  await boot(page); await open(page);
  await expect(page.locator('#lbMenu .lb-mq, #lbMenu #lbMore')).toHaveCount(0);
  await expect(menu(page)).not.toHaveClass(/lb-menu2/);
  expect(await page.evaluate(() => [...document.querySelectorAll('#lbMenu .lb-mi')].map((b) => b.dataset.id)))
    .toEqual(['newtab', 'private', 'home', 'cmdbar', 'history', 'find', 'lite', 'bookmarks', 'theme', 'fullscreen', 'install', 'plans', 'membership', 'slow', 'report', 'settings', 'dev']);
});

test('switch on, everything on: quick tiles, rows in board order, the rest behind More', async ({ page }) => {
  await withLabs(page);
  const errors = await bootMember(page, me({ tier: 'prime' }, { tier: 'prime' }), { features: null }); await open(page);
  expect(await shown(page, '#lbMenu .lb-mq .lb-mi')).toEqual(['newtab', 'private', 'cmdbar', 'history', 'downloads', 'bookmarks']);
  expect(await shown(page, '#lbMenu > .lb-mi')).toEqual(['theme', 'plans', 'account', 'labs', 'report', 'settings', 'more']);
  await expect(page.locator('#lbMenu .lb-mh-sub')).toHaveText('No. 0047, Prime, in good standing');
  const more = page.locator('#lbMenu [data-id="more"]');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#lbMore')).toBeHidden();
  await more.click();
  await expect(menu(page)).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  expect(await shown(page, '#lbMore .lb-mi')).toEqual(['home', 'find', 'lite', 'fullscreen', 'dev']);
  // nothing from the old menu is lost
  const ids = await page.evaluate(() => [...document.querySelectorAll('#lbMenu .lb-mi')].map((b) => b.dataset.id));
  for (const id of ['newtab', 'private', 'home', 'cmdbar', 'history', 'find', 'lite', 'bookmarks', 'theme', 'fullscreen', 'install', 'plans', 'membership', 'slow', 'report', 'settings', 'dev']) expect(ids.filter((x) => x === id)).toEqual([id]);
  await page.keyboard.press('Escape');
  await open(page);
  await expect(page.locator('#lbMore')).toBeHidden();   // collapsed again on each open
  await page.locator('#lbMenu [data-id="labs"]').click();
  await expect(page.locator('#lbLabs h1')).toHaveText('Labs');
  await open(page); await page.locator('#lbMenu [data-id="account"]').click();
  await expect(page.locator('#lbAccount h1')).toHaveText('Account');
  expect(errors).toEqual([]);
});

test('switches off: tiles and rows with no page are not shown, Membership stays', async ({ page }) => {
  await boot(page, ON); await open(page);
  expect(await shown(page, '#lbMenu .lb-mq .lb-mi')).toEqual(['newtab', 'history', 'downloads', 'bookmarks']);
  expect(await shown(page, '#lbMenu > .lb-mi')).toEqual(['theme', 'plans', 'membership', 'report', 'settings', 'more']);
});

test('keyboard: left and right move between tiles, up and down walk the list, Home, End, Escape', async ({ page }) => {
  await boot(page, ON); await page.locator('#lbMenuBtn').focus(); await page.keyboard.press('Enter');
  const at = (id) => expect(page.locator(`#lbMenu [data-id="${id}"]`)).toBeFocused();
  await at('newtab');
  await page.keyboard.press('ArrowRight'); await at('history');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await at('bookmarks');
  await page.keyboard.press('ArrowRight'); await at('newtab');
  await page.keyboard.press('End'); await at('more');
  await page.keyboard.press('ArrowDown'); await at('newtab');   // collapsed rows are skipped
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown'); await at('home');
  await page.keyboard.press('End'); await at('dev');
  await page.keyboard.press('Home'); await at('newtab');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  await expect(page.locator('#lbMenuBtn')).toBeFocused();
});

test('check items and reused handlers work; the slow row sits directly above Report', async ({ page }) => {
  await boot(page, ON);
  await open(page);
  const bm = page.locator('#lbMenu [data-id="bookmarks"]');
  const before = await bm.getAttribute('aria-checked');
  await bm.click(); await open(page);
  await expect(bm).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.LB_slowLast = { url: 'https://a.example/', b: { ms: 9000 } }; });
  await open(page);
  expect(await shown(page, '#lbMenu > .lb-mi')).toEqual(['theme', 'plans', 'membership', 'slow', 'report', 'settings', 'more']);
  await page.locator('#lbMenu [data-id="settings"]').click();
  await expect(page.locator('#settingsPage')).toBeVisible();
});

test('1366x768: the menu stays on screen and scrolls inside when More is open', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await bootMember(page, me({ tier: 'executive' }, { tier: 'executive', cap: { usedGb: 3, capGb: 50 }, download: { usedGb: 1, capGb: 10 } }), ALL);
  await open(page);
  await page.locator('#lbMenu [data-id="more"]').click();
  const box = await menu(page).boundingBox();
  expect(box && box.y + box.height).toBeLessThanOrEqual(768);
  await page.locator('#lbMenu [data-id="dev"]').scrollIntoViewIfNeeded();
  await expect(page.locator('#lbMenu [data-id="dev"]')).toBeInViewport();
});
