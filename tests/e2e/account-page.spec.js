// @ts-check
// S5 account page (docs/2.0/MEMBERSHIP-EARLY.md 7.4, MB-6, N68; features.accountPage). The gate is mocked at /_lb/*.
const { test, expect } = require('@playwright/test');
const { boot, menuItem, LEGACY_FEATURES } = require('./helpers');

const DAY = 86400000;
const catalog = {
  ordinal: { weeklyGb: 0, topupGb: 0 }, cardinal: { weeklyGb: 12, topupGb: 5 }, prime: { monthlyGb: 100, topupGb: 10 }, executive: { monthlyGb: 0, topupGb: 20 },
};
const LIMITS = { ordinal: {}, cardinal: { weeklyGb: 12, topupGb: 5 }, prime: { monthlyGb: 100, topupGb: 10 }, executive: { topupGb: 20 } };
const me = (tier, extra = {}) => ({
  membership: 'on', name: 'Sam', number: '0102', tier, standing: 'good', receipts: [],
  plan: {
    tier, paidUntil: tier === 'ordinal' ? null : Date.now() + 40 * DAY, plansOpen: true, trialAvailable: false, trial: null, catalog, fallback: null, request: null,
    limits: LIMITS[tier], topupGbLeft: tier === 'ordinal' ? 0 : 3,
    cap: tier === 'ordinal' || tier === 'executive' ? { usedGb: 0, capGb: 0 } : { usedGb: 4, capGb: tier === 'cardinal' ? 12 : 100 },
  },
  ...extra,
});
const DEVICES = { cap: 2, list: [{ id: 'a', label: 'Chromebook', lastSeen: Date.now() - DAY, current: true }, { id: 'b', label: 'Windows Chrome', lastSeen: Date.now() - 3 * DAY, current: false }] };

async function mock(page, meFn) {
  const posts = [];
  await page.route('**/_lb/me', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(meFn()) }));
  await page.route('**/_lb/codes/preview', async (route) => {
    const b = route.request().postDataJSON(); posts.push({ p: 'preview', b });
    if (b.code === 'GOOD') await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, kind: 'plan', mode: 'set', tier: 'cardinal', days: 365, paidUntil: Date.UTC(2028, 2, 12), notice: null }) });
    else await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'bad_code', message: 'That code did not work' }) });
  });
  await page.route('**/_lb/codes/redeem', async (route) => { posts.push({ p: 'redeem', b: route.request().postDataJSON() }); await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await page.route('**/_lb/codes/gifts', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ gifts: [{ id: 1, code: 'GIFT-1234', kind: 'plan', tier: 'cardinal', days: 365, gb: null, status: 'active', usedBy: [] }, { id: 2, code: 'GIFT-9999', kind: 'plan', tier: 'prime', days: 365, gb: null, status: 'used', usedBy: [{ number: '0203', at: Date.UTC(2026, 11, 1) }] }], notices: [] }) }));
  await page.route('**/_lb/devices/signout', async (route) => { posts.push({ p: 'signout', b: route.request().postDataJSON() }); await route.fulfill({ status: 204 }); });
  return posts;
}
const bootOn = async (page, on = true) => { const errors = await boot(page, { features: { ...LEGACY_FEATURES, accountPage: on } }); await page.evaluate(() => window.LB_featuresReady); return errors; };
const open = async (page) => { await page.evaluate(() => window.LB_go('limitless://account')); await expect(page.locator('#lbAccount')).toBeVisible(); };

test('switch off: no account page, and the Membership panel is unchanged', async ({ page }) => {
  await mock(page, () => me('cardinal'));
  const errors = await bootOn(page, false);
  await page.evaluate(() => window.LB_go('limitless://account'));
  await expect(page.locator('#lbAccount')).toHaveCount(0);
  await menuItem(page, 'membership');
  await expect(page.locator('#lbMemberPage')).toBeVisible();
  await expect(page.locator('#lbAccount')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the Account and Plans tabs carry their own icon, not the error mark', async ({ page }) => {
  await mock(page, () => me('cardinal'));
  const errors = await bootOn(page);
  await open(page);
  await expect(page.locator('.tab.active .tab-icon i')).toHaveClass(/fa-user/);
  await page.evaluate(() => window.LB_go('limitless://plans'));
  await expect(page.locator('.tab.active .tab-icon i')).toHaveClass(/fa-crown/);
  expect(errors).toEqual([]);
});

test('switch on: the Membership menu entry opens the account tab', async ({ page }) => {
  await mock(page, () => me('cardinal'));
  await bootOn(page);
  await menuItem(page, 'membership');
  await expect(page.locator('#lbAccount')).toBeVisible();
  await expect(page.locator('#lbAccount h1')).toHaveText('Account');
});

for (const tier of ['ordinal', 'cardinal', 'prime', 'executive']) {
  test(`${tier}: member card, plan and usage tiles`, async ({ page }) => {
    await mock(page, () => me(tier));
    const errors = await bootOn(page);
    await open(page);
    const card = page.locator('#lbAcCard .lb-mc');
    await expect(card).toContainText('Sam');
    await expect(card).toContainText('No. 0102');
    await expect(page.locator('#lbAcCard')).toHaveAttribute('data-tier', tier);
    await expect(page.locator('#lbAcPlan')).toContainText(tier[0].toUpperCase() + tier.slice(1));
    if (tier === 'ordinal') {
      await expect(page.locator('#lbAcPlan')).not.toContainText('Paid until');
      await expect(page.locator('#lbAcUsage')).toContainText('Extra data starts at Cardinal');
      await expect(page.locator('#lbAcLine')).toHaveCount(0);
    } else {
      await expect(page.locator('#lbAcPlan')).toContainText('Paid until');
      await expect(page.locator('#lbAcUsage')).toContainText('Extra data3 GB left');
      await expect(page.locator('#lbAcUsage')).toContainText('Days left on plan');
      await expect(page.locator('#lbAcUsage')).not.toContainText('starts at');
    }
    if (tier === 'cardinal') { await expect(page.locator('#lbAcUsage')).toContainText('4 GB of 12 GB'); await expect(page.locator('#lbAcLine')).toBeVisible(); }
    expect(await page.locator("#lbAccount").innerText()).not.toMatch(new RegExp(String.fromCharCode(0x2014) + "|price lock", "i"));
    expect(errors).toEqual([]);
  });
}

test('queued plans show on the plan tile', async ({ page }) => {
  await mock(page, () => { const m = me('prime'); m.plan.queued = [{ tier: 'cardinal', days: 365 }]; return m; });
  await bootOn(page);
  await open(page);
  await expect(page.locator('#lbAcQueue')).toContainText('Cardinal for 365 days');
});

test('codes tile is hidden without a codes field, and so is devices without devices', async ({ page }) => {
  await mock(page, () => me('cardinal'));
  await bootOn(page);
  await open(page);
  await expect(page.locator('#lbAcCodes')).toHaveCount(0);
  await expect(page.locator('#lbAcDevices')).toHaveCount(0);
});

test('redeem: wrong code shows the gate text, a good code previews, confirms and redeems', async ({ page }) => {
  const posts = await mock(page, () => me('cardinal', { codes: {} }));
  await bootOn(page);
  await open(page);
  await expect(page.locator('#lbAcGifts')).toContainText('GIFT-1234');
  await expect(page.locator('#lbAcGifts')).toContainText('(used on');
  await expect(page.locator('#lbAcGifts')).not.toContainText('GIFT-9999');
  await expect(page.getByRole('button', { name: /Copy code for/ })).toHaveCount(1);
  await page.getByLabel('Code', { exact: true }).fill('NOPE');
  await page.locator('#lbAcCheck').click();
  await expect(page.locator('#lbAcMsg')).toHaveText('That code did not work');
  await page.getByLabel('Code', { exact: true }).fill('GOOD');
  await page.locator('#lbAcCheck').click();
  await expect(page.locator('#lbAcMsg')).toContainText('Cardinal for 365 days. Your plan will run until');
  expect(posts.filter((p) => p.p === 'redeem')).toHaveLength(0);
  await page.locator('#lbAcRedeemGo').click();
  await expect(page.locator('#lbAcMsg')).toContainText('Your code was redeemed');
  expect(posts.filter((p) => p.p === 'redeem')).toEqual([{ p: 'redeem', b: { code: 'GOOD' } }]);
});

test('devices: count, current device has no button, Sign out calls the gate', async ({ page }) => {
  const posts = await mock(page, () => me('cardinal', { devices: DEVICES }));
  await bootOn(page);
  await open(page);
  const t = page.locator('#lbAcDevices');
  await expect(t).toContainText('2 of 2 devices');
  const cur = t.locator('li', { hasText: 'Chromebook' });
  await expect(cur).toContainText('This device');
  await expect(cur.locator('button')).toHaveCount(0);
  await t.getByRole('button', { name: 'Sign out Windows Chrome' }).click();
  await expect.poll(() => posts.filter((p) => p.p === 'signout')).toEqual([{ p: 'signout', b: { id: 'b' } }]);
});

test('devices: unlimited cap shows no total', async ({ page }) => {
  await mock(page, () => me('executive', { devices: { cap: -1, list: DEVICES.list } }));
  await bootOn(page);
  await open(page);
  await expect(page.locator('#lbAcDevices')).toContainText('2 devices');
  await expect(page.locator('#lbAcDevices')).not.toContainText(' of ');
});

test('a running trial shows its end, not "No end date"', async ({ page }) => {
  await mock(page, () => { const m = me('cardinal'); m.plan.paidUntil = null; m.plan.trial = { tier: 'cardinal', endsAt: Date.now() + 3600000 }; return m; });
  await bootOn(page);
  await open(page);
  await expect(page.locator('#lbAcPlan')).toContainText('Trial ends');
  await expect(page.locator('#lbAccount')).not.toContainText('No end date');
});

test('gifts: void and expired codes cannot be copied, data gifts say what they are, notices show', async ({ page }) => {
  await mock(page, () => me('cardinal', { codes: { notices: [{ text: 'No. 0047 gave you Cardinal for a year', at: Date.now() }] } }));
  const g = (id, extra) => ({ id, code: 'GIFT-' + id, kind: 'plan', tier: 'cardinal', days: 365, gb: null, status: 'active', usedBy: [], ...extra });
  await page.route('**/_lb/codes/gifts', (route) => route.fulfill({ json: { gifts: [g(1, { status: 'void' }), g(2, { status: 'expired' }), g(3, { kind: 'data', tier: null, days: null, gb: 10 })] } }));
  await bootOn(page);
  await open(page);
  const gifts = page.locator('#lbAcGifts');
  await expect(gifts).toContainText('10 GB of extra data: GIFT-3');
  await expect(gifts).toContainText('(cancelled)');
  await expect(gifts).toContainText('(expired)');
  await expect(gifts).not.toContainText('GIFT-1');
  await expect(page.getByRole('button', { name: /Copy code for/ })).toHaveCount(1);
  await expect(page.locator('#lbAcCodes')).toContainText('No. 0047 gave you Cardinal for a year');
});

test('redeem: too many tries and offline say so instead of "did not work"', async ({ page }) => {
  await mock(page, () => me('cardinal', { codes: {} }));
  let limited = true;
  await page.route('**/_lb/codes/preview', (route) => (limited ? route.fulfill({ status: 429, json: { error: 'rate_limited' } }) : route.abort()));
  await bootOn(page);
  await open(page);
  await page.getByLabel('Code', { exact: true }).fill('ABC');
  await page.locator('#lbAcCheck').click();
  await expect(page.locator('#lbAcMsg')).toContainText('Too many tries');
  limited = false;
  await page.locator('#lbAcCheck').click();
  await expect(page.locator('#lbAcMsg')).toContainText('offline');
});
