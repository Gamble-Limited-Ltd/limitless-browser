// BC-9 site status hints (features.siteHints, off by default; docs/1.3/specs/06-bot-checks.md).
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const LIST = [
  { site: 'accounts.google.com', status: 'cannot-work-here', reason: 'Google sign-in does not work in Limitless' },
  { site: 'checked.test', status: 'human-check', reason: 'This site usually asks you to prove you are a person' },
];

async function setup(page, on) {
  let fetches = 0;
  await page.context().route('**/sites-status.json*', (r) => { fetches++; r.fulfill({ contentType: 'application/json', body: JSON.stringify(LIST) }); });
  await boot(page, { features: { ownRelay: true, ownSockets: 4 } });
  await page.evaluate(SETUP);
  await page.evaluate((o) => { LB_features.siteHints = o; }, on);
  return () => fetches;
}
async function type(page, v) {
  await page.locator('#url').click();
  await page.locator('#url').fill(v);
}
const hint = (page) => page.locator('#lbSiteHint');

test('switch on: a listed host (and its subdomain) shows the reason line, an unlisted one nothing', async ({ page }) => {
  const fetches = await setup(page, true);
  await type(page, 'https://www.checked.test/some/page');
  await expect(hint(page)).toHaveText('This site usually asks you to prove you are a person');
  await type(page, 'accounts.google.com');
  await expect(hint(page)).toHaveText('Google sign-in does not work in Limitless');
  await type(page, 'google.com');
  await expect(hint(page)).toBeHidden();
  await type(page, 'unlisted.test');
  await expect(hint(page)).toBeHidden();
  expect(fetches()).toBe(1);
});

test('switch off: nothing shows and the file is never fetched', async ({ page }) => {
  const fetches = await setup(page, false);
  await type(page, 'checked.test');
  await page.waitForTimeout(400);
  await expect(hint(page)).toBeHidden();
  expect(fetches()).toBe(0);
});

test('the error card shows the same reason line for a listed host, none for an unlisted one', async ({ page }) => {
  await setup(page, true);
  await page.evaluate(() => LB_siteHints.load());
  await page.evaluate(() => {
    const H = { 'content-type': 'text/html' };
    __respond('https://checked.test/empty', { status: 403, headers: H, body: '' });
    __respond('https://other.test/empty', { status: 403, headers: H, body: '' });
    LB_go('https://checked.test/empty');
  });
  const f = page.frameLocator('#frame');
  await expect(f.locator('h1')).toHaveText('This site sent back an empty page', { timeout: 6000 });
  await expect(f.locator('#siteHint')).toHaveText('This site usually asks you to prove you are a person');
  await page.evaluate(() => LB_go('https://other.test/empty'));
  await expect(f.locator('dd', { hasText: 'other.test' })).toHaveCount(1, { timeout: 6000 });
  await expect(f.locator('#siteHint')).toHaveCount(0);
});
