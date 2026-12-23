// @ts-check
// S9 (docs/1.0/PAID-TIERS-PLAN.md 10c): plans page, account panel, request form, trial button, expiry and fallback notices.
// The gate is mocked at /_lb/*; every decision stays the gate's, the app only shows and asks.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { boot } = require('./helpers');

const DAY = 86400000;
const catalog = {
  ordinal: { priceUsdYear: 0, tabs: 4, weeklyGb: 0, monthlyGb: 0, speedMbps: 3, downloadMbPerFile: 10, dailyMinutes: 240, downloadsPerDay: 10, videoMaxP: 480, loadNowPerDay: 0 },
  cardinal: { priceUsdYear: 15, tabs: 15, weeklyGb: 12, monthlyGb: 0, speedMbps: 15, downloadMbPerFile: 100, dailyMinutes: 0, downloadsPerDay: 0, videoMaxP: 720, loadNowPerDay: 0 },
  prime: { priceUsdYear: 35, tabs: 25, weeklyGb: 0, monthlyGb: 100, speedMbps: 30, downloadMbPerFile: 1024, dailyMinutes: 0, downloadsPerDay: 0, videoMaxP: 1080, loadNowPerDay: 0 },
};
const baseMe = (plan = {}, extra = {}) => ({
  membership: 'on', number: '0102', tier: 'ordinal', standing: 'good', busy: false, receipts: [],
  plan: { tier: 'ordinal', paidUntil: null, plansOpen: true, trialAvailable: false, trial: null, catalog, cap: { over: false, usedGb: 0, capGb: 0, period: null, topupGbLeft: 0 }, fallback: null, loadNowLeft: 0, request: null, topupGbLeft: 0, ...plan },
  ...extra,
});

async function mock(page, meFn) {
  const posts = [];
  await page.route('**/_lb/me', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(meFn()) }));
  await page.route(/\/_lb\/(trial|plan-request(\/change|\/cancel)?)$/, async (route) => {
    const req = route.request();
    posts.push({ path: new URL(req.url()).pathname, body: req.postDataJSON() });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  return posts;
}
const openPlans = async (page) => {
  await page.evaluate(() => window.LB_go('limitless://plans'));
  await expect(page.locator('#lbPlans')).toBeVisible();
};

test('plans page shows three plans with typical limits and the invitation footnote, and no payment fields', async ({ page }) => {
  await mock(page, () => baseMe());
  const errors = await boot(page);
  await openPlans(page);
  await expect(page.locator('.lb-pl-card')).toHaveCount(3);
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$15 per year');
  await expect(page.locator('.lb-pl-card[data-tier="prime"]')).toContainText('100 GB per month');
  await expect(page.locator('#lbPlans')).toContainText('Typical limits');
  await expect(page.locator('#lbPlans')).toContainText('Further plans are granted by invitation.');
  await expect(page.locator('#lbPlans')).toContainText('never ask for card details');
  expect(await page.locator('#lbPlans input[autocomplete^="cc-"], #lbPlans input[name*="card" i]').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('plans page cards show the 1.1 catalog fields: Ordinal 4 hours, 3 Mbit/s, 10 downloads a day, video cap; files in GB', async ({ page }) => {
  await mock(page, () => baseMe());
  await boot(page);
  await openPlans(page);
  const o = page.locator('.lb-pl-card[data-tier="ordinal"]');
  await expect(o).toContainText('About 4 hours a day');
  await expect(o).toContainText('Speed limited to 3 Mbit/s in the app');
  await expect(o).toContainText('Downloads up to 10 MB per file, 10 a day');
  await expect(o).toContainText('Video up to 480p');
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('Downloads up to 100 MB per file');
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('Video up to 720p');
  await expect(page.locator('.lb-pl-card[data-tier="prime"]')).toContainText('Downloads up to 1 GB per file');
});

const T = (m12, m27) => ({ terms: [{ months: 12, priceUsd: m12 }, { months: 27, priceUsd: m27, label: '2 years + 3 months free' }] });
const catT = { ...catalog, cardinal: { ...catalog.cardinal, ...T(20, 40) }, prime: { ...catalog.prime, ...T(40, 80) }, executive: { ...catalog.prime, ...T(0, 0) } };
const open1 = (extra = {}) => baseMe({ catalog: catT, contactEmail: 'kid@example.test', ...extra });
const submit = (page) => page.locator('#lbPlansRequest button[type=submit]').click();

test('closed with terms: prices and the note show, no form, no Executive', async ({ page }) => {
  await mock(page, () => open1({ plansOpen: false }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansNotice')).toHaveText(NOTE);
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$20 per year');
  await expect(page.locator('#lbPlansNote, #lbPlansSummary, #lbPlansMeetText')).toHaveCount(0);
  await expect(page.locator('#lbPlans')).not.toContainText('Executive');
});

test('open: pick Cardinal, meet at lunch, ask; the card shows amount, number and James line; 2 years switch changes prices', async ({ page }) => {
  let me = open1();
  const posts = await mock(page, () => me);
  await boot(page);
  await openPlans(page);
  await expect(page.locator('.lb-pl-card[data-tier="prime"]')).toContainText('Best for most');
  await expect(page.locator('.lb-pl-card')).toHaveCount(3);
  await page.locator('.lb-pl-card[data-tier="cardinal"] .lb-pl-go').click();
  await page.locator('#lbPlansTerm button[data-months="27"]').click();
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$40, 2 years + 3 months free');
  await expect(page.locator('.lb-pl-card[data-tier="prime"]')).toContainText('$80');
  await expect(page.locator('#lbPlansSummary')).toContainText('Cardinal, 2 years + 3 months free');
  await page.locator('#lbPlansTerm button[data-months="12"]').click();
  await expect(page.locator('#lbPlansSummary')).toContainText('$20');
  await page.locator('#lbPlansAllowed').check();
  await submit(page);
  await expect(page.locator('#lbPlansMsg')).toContainText('where we can meet');
  await page.locator('label.lb-pl-tile', { hasText: 'At lunch' }).click();
  await submit(page);
  await expect(page.locator('#lbPlansMsg')).toContainText('Which lunch?');
  await page.locator('#lbPlansMeetText').fill('B lunch');
  expect(posts).toHaveLength(0);
  me = open1({ request: { ref: 'R-0123', tier: 'cardinal', months: 12, priceUsd: 20, creditUsd: 0, amountUsd: 20, meet: { kind: 'lunch', text: 'B lunch' }, email: 'kid@example.test', status: 'open', decidedAt: null } });
  await submit(page);
  await expect(page.locator('#lbPlansMsg')).toContainText('Paid Plan rules');
  expect(posts).toHaveLength(0);
  await expect(page.locator('#lbPlansRulesLink')).toHaveAttribute('href', 'https://hall.taps-holdings.org/legal/limitless-browser');
  await page.locator('#lbPlansRules').check();
  await submit(page);
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ path: '/_lb/plan-request', body: { tier: 'cardinal', months: 12, meet: { kind: 'lunch', text: 'B lunch' }, email: null, allowed: true, paidRules: true } });
  const card = page.locator('#lbPlansReqCard');
  await expect(card).toContainText('$20 cash. James will email you to set up where to meet.');
  await expect(page.locator('#lbPlansReqRef')).toHaveText('R-0123');
  await expect(page.locator('#lbPlansReqStatus')).toHaveText('Sent');
  await expect(page.locator('#lbPlansRequest')).toContainText('request open');
  await expect(page.locator('#lbPlans')).not.toContainText('Boss');
});

test('a different email is sent as typed; Other needs text', async ({ page }) => {
  const posts = await mock(page, () => open1());
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansEmail')).toBeHidden();
  await page.locator('#lbPlansEmailEdit').click();
  await page.locator('#lbPlansEmail').fill('mom@example.test');
  await page.locator('label.lb-pl-tile', { hasText: 'Other' }).click();
  await page.locator('#lbPlansAllowed').check();
  await page.locator('#lbPlansRules').check();
  await submit(page);
  await expect(page.locator('#lbPlansMsg')).toContainText('Where, and when?');
  await page.locator('#lbPlansMeetText').fill('the library');
  await submit(page);
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].body).toEqual({ tier: 'prime', months: 12, meet: { kind: 'other', text: 'the library' }, email: 'mom@example.test', allowed: true, paidRules: true });
});

test('validation error from the gate is shown in plain words', async ({ page }) => {
  await mock(page, () => open1());
  await page.route(/\/_lb\/plan-request$/, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"meet_text"}' }));
  await boot(page);
  await openPlans(page);
  await page.locator('label.lb-pl-tile', { hasText: 'At lunch' }).click();
  await page.locator('#lbPlansMeetText').fill('x');
  await page.locator('#lbPlansAllowed').check();
  await page.locator('#lbPlansRules').check();
  await submit(page);
  await expect(page.locator('#lbPlansMsg')).toContainText('Say where to meet');
});

test('change and cancel an open request, credit line, one open request at a time', async ({ page }) => {
  const rq = { ref: 'R-0123', tier: 'prime', months: 27, priceUsd: 80, creditUsd: 10, amountUsd: 70, meet: { kind: 'other', text: 'gym door' }, email: 'kid@example.test', status: 'open', decidedAt: null };
  let me = open1({ tier: 'cardinal', request: rq });
  const posts = await mock(page, () => me);
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansReqCard')).toContainText('$70 cash. James will email you');
  await expect(page.locator('#lbPlansReqCard')).toContainText('Includes $10 off for the time left on Cardinal');
  await expect(page.locator('#lbPlansMeetText')).toHaveCount(0);
  await page.locator('#lbPlansChange').click();
  await expect(page.getByLabel('Other')).toBeChecked();
  await expect(page.locator('#lbPlansMeetText')).toHaveValue('gym door');
  await expect(page.locator('#lbPlansSummary')).toContainText('Prime, 2 years + 3 months free');
  await expect(page.locator('#lbPlansRules')).toHaveCount(0);
  await page.locator('#lbPlansMeetText').fill('front office');
  await page.locator('#lbPlansAllowed').check();
  await submit(page);
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ path: '/_lb/plan-request/change', body: { tier: 'prime', months: 27, meet: { kind: 'other', text: 'front office' }, email: null, allowed: true } });
  await expect(page.locator('#lbPlansCancel')).toBeVisible();
  me = open1({ tier: 'cardinal', request: { ...rq, status: 'cancelled' } });
  await page.locator('#lbPlansCancel').click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1].path).toBe('/_lb/plan-request/cancel');
  await expect(page.locator('#lbPlansReqStatus')).toHaveText('Cancelled');
  await expect(page.locator('#lbPlansCancel')).toHaveCount(0);
  await expect(page.locator('#lbPlansMeetText')).toHaveCount(1);
});

test('waiting for cash: cancel only, no change (the gate allows change only while open)', async ({ page }) => {
  await mock(page, () => open1({ request: { ref: 'R-0201', tier: 'cardinal', months: 12, priceUsd: 20, creditUsd: 0, amountUsd: 20, meet: { kind: 'after_school' }, email: 'kid@example.test', status: 'waiting_cash', decidedAt: Date.now(), retryAfter: null } }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansCancel')).toBeVisible();
  await expect(page.locator('#lbPlansChange')).toHaveCount(0);
});

for (const [status, label] of [['approved', 'Paid and active'], ['declined', 'Not accepted'], ['expired', 'Expired']]) {
  test(`request status label: ${status}`, async ({ page }) => {
    await mock(page, () => open1({ request: { ref: 'R-0200', tier: 'cardinal', months: 12, priceUsd: 20, creditUsd: 0, amountUsd: 20, meet: { kind: 'after_school' }, email: 'kid@example.test', status, decidedAt: Date.now(), retryAfter: null } }));
    await boot(page);
    await openPlans(page);
    await expect(page.locator('#lbPlansReqStatus')).toHaveText(label);
    await expect(page.locator('#lbPlansChange')).toHaveCount(0);
  });
}

test('plans not open: the page still informs, but there is no form and no trial button', async ({ page }) => {
  await mock(page, () => baseMe({ plansOpen: false, trialAvailable: true }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('.lb-pl-card')).toHaveCount(3);
  await expect(page.locator('#lbPlansRequest')).toContainText('not open for requests yet');
  await expect(page.locator('#lbPlansNote')).toHaveCount(0);
  await expect(page.locator('#lbPlansTrial')).toHaveCount(0);
});

const NOTE = 'Plans are not on sale yet. Prices, data amounts and benefits can still change before they open.';

test('plans closed with catalog prices: cards and table show prices and amounts, note on top, buttons stay closed', async ({ page }) => {
  const posts = await mock(page, () => baseMe({ plansOpen: false, catalog: { ...catalog, cardinal: { ...catalog.cardinal, priceUsdYear: 15, weeklyGb: 10 }, prime: { ...catalog.prime, priceUsdYear: 25, weeklyGb: 20, monthlyGb: 0 } } }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansNotice')).toHaveText(NOTE);
  const c = page.locator('.lb-pl-card[data-tier="cardinal"]'), p = page.locator('.lb-pl-card[data-tier="prime"]');
  await expect(c).toContainText('$15 per year');
  await expect(c).toContainText('10 GB per week');
  await expect(p).toContainText('$25 per year');
  await expect(p).toContainText('20 GB per week');
  await expect(page.locator('#lbPlans')).not.toContainText('Not open for sale yet');
  for (const card of [c, p]) { await expect(card.locator('.lb-pl-go')).toHaveText('Not open yet'); await expect(card.locator('.lb-pl-go')).toBeDisabled(); }
  const row = page.locator('#lbPlansTable tr', { has: page.locator('th[scope=row]', { hasText: 'Price' }) });
  await expect(row).toContainText('Free');
  await expect(row).toContainText('$15 per year');
  await expect(row).toContainText('$25 per year');
  await expect(page.locator('#lbPlansRequest')).toContainText('not open for requests yet');
  await expect(page.locator('#lbPlansNote')).toHaveCount(0);
  await expect(page.locator('#lbPlans')).not.toContainText(/estimate(?!d speeds will)/i);
  expect(posts).toEqual([]);
});

test('plans closed and the catalog has no price for a tier: nothing is shown for it', async ({ page }) => {
  await mock(page, () => baseMe({ plansOpen: false, catalog: { ...catalog, cardinal: { ...catalog.cardinal, priceUsdYear: null }, prime: { ...catalog.prime, priceUsdYear: undefined } } }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansNotice')).toHaveText(NOTE);
  for (const t of ['cardinal', 'prime']) {
    await expect(page.locator('.lb-pl-card[data-tier="' + t + '"] .lb-pl-pr')).toHaveText('');
    await expect(page.locator('.lb-pl-card[data-tier="' + t + '"]')).not.toContainText('$');
  }
  await expect(page.locator('#lbPlans')).not.toContainText('Not open for sale yet');
  await expect(page.locator('#lbPlansTable')).not.toContainText('$');
});

test('plans open: no closed-state note, no extra price row, prices on the cards as before', async ({ page }) => {
  await mock(page, () => baseMe());
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansNotice')).toHaveCount(0);
  await expect(page.locator('#lbPlansTable th[scope=row]', { hasText: /^Price$/ })).toHaveCount(0);
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$15 per year');
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"] .lb-pl-go')).toHaveText('Pick Cardinal');
});

test('account panel: tier, paid-until, usage, top-up, fallback line, receipts, decline wait', async ({ page }) => {
  const until = Date.now() + 100 * DAY;
  await mock(page, () => baseMe(
    { tier: 'cardinal', paidUntil: until, cap: { over: true, usedGb: 21, capGb: 20, period: 'week', topupGbLeft: 5 }, topupGbLeft: 5, fallback: 'cap', request: { status: 'declined', tier: 'prime', retryAfter: Date.now() + 2 * DAY } },
    { receipts: [{ id: 1, kind: 'plan', tier: 'cardinal', amount: 15, paidOn: Date.now() - DAY, howPaid: 'cash', paidUntil: until, voided: false }] },
  ));
  await boot(page);
  await openPlans(page);
  const acc = page.locator('#lbPlansAccount');
  await expect(acc).toContainText('Member 0102: Cardinal, paid until');
  await expect(acc).toContainText('Used 21 of 20 GB this week, plus 5 GB of top-up left');
  await expect(acc).toContainText('public relays until it resets');
  await expect(acc).toContainText('cash');
  await expect(acc).toContainText('You can ask again after');
});

test('trial button posts once and the page refreshes', async ({ page }) => {
  let me = baseMe({ trialAvailable: true });
  const posts = await mock(page, () => me);
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansTrial')).toHaveText('Try Cardinal for 24 hours');
  me = baseMe({ tier: 'cardinal', trial: { tier: 'cardinal', endsAt: Date.now() + DAY } });
  await page.locator('#lbPlansTrial').click();
  await expect(page.locator('#lbPlansAccount')).toContainText('Trial of Cardinal');
  expect(posts.map((p) => p.path)).toEqual(['/_lb/trial']);
});

test('load error and offline show a message and a retry', async ({ page }) => {
  let fail = true;
  await page.route('**/_lb/me', (route) => (fail ? route.fulfill({ status: 500, body: '' }) : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(baseMe()) })));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlans')).toContainText('Plans could not be loaded');
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.lb-pl-card')).toHaveCount(3);
});

test('membership off: plans page says not available yet', async ({ page }) => {
  await page.route('**/_lb/me', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"membership":"off","busy":false}' }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlans')).toContainText('not available yet');
});

test('expiry notice: shown once at 14 days and again at 3 days, with a Plans button', async ({ page }) => {
  let until = Date.now() + 10 * DAY;
  await mock(page, () => baseMe({ tier: 'cardinal', paidUntil: until }));
  await boot(page);
  const note = page.locator('#lbPlansExpiry');
  await expect(note).toBeVisible({ timeout: 15000 });
  await expect(note).toContainText('Your Cardinal plan ends on');
  await note.getByRole('button', { name: 'Plans' }).click();
  await expect(page.locator('#lbPlans')).toBeVisible();
  // same stage is not repeated; a nearer stage is
  await page.evaluate((u) => { document.dispatchEvent(new CustomEvent('lb-member', { detail: { plan: { tier: 'cardinal', paidUntil: u } } })); }, until);
  await expect(page.locator('#lbPlansExpiry')).toHaveCount(0);
  until = Date.now() + 2 * DAY;
  await page.evaluate((u) => { document.dispatchEvent(new CustomEvent('lb-member', { detail: { plan: { tier: 'cardinal', paidUntil: u } } })); }, until);
  await expect(page.locator('#lbPlansExpiry')).toBeVisible();
});

test('fallback notice appears the first time a cap or the brake sends the member to public relays', async ({ page }) => {
  await mock(page, () => baseMe({ tier: 'cardinal', paidUntil: Date.now() + 100 * DAY, fallback: 'cap' }));
  await boot(page);
  await expect(page.locator('#lbPlansFallback')).toContainText('public relays', { timeout: 15000 });
});

test('every new gate route is gated in nginx (never ungated) and POST only', () => {
  const nginx = fs.readFileSync(path.join(__dirname, '..', '..', 'deploy/web/nginx.conf'), 'utf8');
  for (const loc of ['trial', 'plan-request', 'load-now', 'perf']) {
    const m = new RegExp(`location = /_lb/${loc} \\{([\\s\\S]*?)\\n  \\}`).exec(nginx);
    expect(m, loc).toBeTruthy();
    expect(m ? m[1] : '').not.toContain('auth_request off');
    expect(m ? m[1] : '').toContain('limit_except POST');
  }
});

// ---- S9b: Load Now button and load-time samples ----
test('Load Now: Executive only, posts, shows uses left, then asks for a fresh relay token', async ({ page }) => {
  let n = 0, tokens = 0;
  await mock(page, () => baseMe({ tier: 'executive', loadNowLeft: 10 }));
  await page.route('**/_lb/load-now', (route) => { n++; route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, left: 9 }) }); });
  await page.route('**/_lb/relay-token', (route) => { tokens++; route.fulfill({ status: 503, body: '' }); });
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansLoadLeft')).toContainText('10');
  const before = tokens;
  await page.locator('#lbPlansLoadNow').click();
  await expect(page.locator('#lbPlansLoadLeft')).toContainText('9');
  expect(n).toBe(1);
  await expect.poll(() => tokens).toBeGreaterThan(before);
});

test('Load Now: no button for other plans; disabled with no uses left; 429 says so', async ({ page }) => {
  let me = baseMe({ tier: 'cardinal' });
  await mock(page, () => me);
  await page.route('**/_lb/load-now', (route) => route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":"limit"}' }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansLoadNow')).toHaveCount(0);
  me = baseMe({ tier: 'executive', loadNowLeft: 1 });
  await openPlans(page);
  await page.evaluate(() => window.LB_go('limitless://plans'));
  await page.locator('#lbPlansLoadNow').click();
  await expect(page.locator('#lbPlans')).toContainText('No Load Now uses left today');
  await expect(page.locator('#lbPlansLoadNow')).toBeDisabled();
});

async function perfRun(page, { rand = 0.1, member = true, features, datasaver = false, marks = 1 } = {}) {
  const posts = [];
  await page.route('**/_lb/perf', (route) => { posts.push(route.request().postDataJSON()); route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await mock(page, () => (member ? baseMe() : { membership: 'off' }));
  await boot(page, {
    init: ([r]) => { Math.random = () => r; },
    arg: [rand],
    ...(features ? { features } : {}),
  });
  if (datasaver) await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^gi_.*limitless:/.test(x)); localStorage.setItem(k.slice(0, k.indexOf('limitless:')) + 'limitless:datasaver:v1', '1'); });
  await page.evaluate(() => window.LB_meRefresh());
  await page.evaluate((k) => { for (let i = 0; i < k; i++) { window.__lbPerf.start('https://secret.example/path'); window.__lbPerf.mark('shown'); } }, marks);
  await page.waitForTimeout(400);
  return posts;
}

test('perf sample: signed-in member, sampled, sends only metric, ms and device; at most one per 10 s', async ({ page }) => {
  const posts = await perfRun(page, { marks: 3 });
  expect(posts).toHaveLength(1);
  expect(Object.keys(posts[0])).toEqual(expect.arrayContaining(['device', 'metric', 'ms']));   // a longtask during the run may add longMs
  expect(posts[0].metric).toBe('page_shown');
  expect(['desktop', 'chromebook', 'tablet', 'phone', 'other']).toContain(posts[0].device);
  expect(JSON.stringify(posts)).not.toContain('secret');
});

test('perf sample (MS-8): breakdown numbers only, exactly the allowed keys, never a URL', async ({ page }) => {
  const posts = [];
  await page.route('**/_lb/perf', (route) => { posts.push(route.request().postDataJSON()); route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await mock(page, () => baseMe());
  await boot(page, { init: ([r]) => { Math.random = () => r; }, arg: [0.1] });
  await page.evaluate(() => window.LB_meRefresh());
  await page.evaluate(() => {
    const c = window.__lbPerf.start('https://secret.example/path');
    c.marks.firstBytes = 321; c.rwMs = 45.6; c.rwN = 3; c.long = 88.4; c.bytes = 2048 * 1024 + 5; c.fetches = 10; c.hits = 4;
    window.__lbPerf.mark('shown');
  });
  await page.waitForTimeout(400);
  expect(posts).toHaveLength(1);
  expect(Object.keys(posts[0]).sort()).toEqual(['device', 'docMs', 'hit', 'kb', 'longMs', 'metric', 'ms', 'rwMs', 'rwN']);
  expect(posts[0]).toMatchObject({ docMs: 321, rwMs: 46, rwN: 3, longMs: 88, kb: 2048, hit: 4 });
  for (const k of Object.keys(posts[0])) if (k !== 'metric' && k !== 'device') expect(Number.isInteger(posts[0][k])).toBe(true);
  expect(JSON.stringify(posts)).not.toContain('secret');
});

test('perf sample: not sampled at 1 in 5 odds, nothing sent', async ({ page }) => {
  expect(await perfRun(page, { rand: 0.5 })).toHaveLength(0);
});

test('perf sample: membership off, Data saver on, or features.perf false: nothing sent', async ({ page, browser }) => {
  expect(await perfRun(page, { member: false })).toHaveLength(0);
  const p2 = await (await browser.newContext()).newPage();
  expect(await perfRun(p2, { datasaver: true })).toHaveLength(0);
  const p3 = await (await browser.newContext()).newPage();
  expect(await perfRun(p3, { features: { ...require('./helpers').LEGACY_FEATURES, perf: false } })).toHaveLength(0);
});

// N69/N70: launch price and bring a friend. The gate decides; the app shows the numbers it is given.
const LAUNCH = Date.UTC(2027, 0, 20, 18);   // Jan 20, 2027 noon Central
const catL = { ...catT, cardinal: { ...catT.cardinal, launchUsdYear: 15 }, prime: { ...catT.prime, launchUsdYear: 30 }, executive: { ...catT.executive, launchUsdYear: 0 } };
const launchMe = (extra = {}) => baseMe({ catalog: catL, contactEmail: 'kid@example.test', launchUntil: LAUNCH, ...extra });

test('launch window on: "$X the first term, then $Y", no crossed-out or "was" price (N96); Executive never shown', async ({ page }) => {
  await mock(page, () => launchMe());
  const errors = await boot(page);
  await openPlans(page);
  const c = page.locator('.lb-pl-card[data-tier="cardinal"]'), p = page.locator('.lb-pl-card[data-tier="prime"]');
  await expect(c.locator('.lb-pl-pr')).toContainText('$15 the first year, then $20');
  await expect(c).toContainText('Launch price. Ends Jan 20');
  await expect(p.locator('.lb-pl-pr')).toContainText('$30 the first year, then $40');
  await expect(page.locator('#lbPlans s, #lbPlans [aria-label^="was"]')).toHaveCount(0);
  await expect(page.locator('#lbPlansSummary')).toContainText('$30');
  await expect(page.locator('.lb-pl-card[data-tier="executive"]')).toHaveCount(0);
  await page.locator('#lbPlansTerm button[data-months="27"]').click();
  await expect(c.locator('.lb-pl-pr')).toContainText('$35 the first 2 years + 3 months, then $40');
  await expect(p.locator('.lb-pl-pr')).toContainText('$70 the first 2 years + 3 months, then $80');
  expect(errors).toEqual([]);
});

test('launch window off: prices as before, no launch line', async ({ page }) => {
  await mock(page, () => launchMe({ launchUntil: null }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('.lb-pl-pr s')).toHaveCount(0);
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$20 per year');
  await expect(page.locator('#lbPlans')).not.toContainText('Launch price');
});

test('friend field is optional, sent as friend, and the gate errors show next to it', async ({ page }) => {
  const posts = await mock(page, () => launchMe());
  await boot(page);
  await openPlans(page);
  let fail = null;
  await page.route(/\/_lb\/plan-request$/, async (route) => {
    posts.push({ path: '/_lb/plan-request', body: route.request().postDataJSON() });
    if (fail) await route.fulfill({ status: fail.status, contentType: 'application/json', body: JSON.stringify({ error: fail.error }) });
    else await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await expect(page.locator('#lbPlansRequest')).toContainText('Who told you about Limitless? (username)');
  await expect(page.locator('#lbPlansRequest')).toContainText("If they're a Limitless member, you get a free month when your first plan starts. They get one too if they're on a paid plan.");
  await page.locator('label.lb-pl-tile', { hasText: 'After school' }).click();
  await page.locator('#lbPlansAllowed').check();
  await page.locator('#lbPlansRules').check();
  await page.locator('#lbPlansFriend').fill(' pal99 ');
  fail = { status: 404, error: 'no_such_user' };
  await submit(page);
  await expect(page.locator('#lbPlansFriendErr')).toContainText('No GLL ID account with that username');
  expect(posts[0].body.friend).toBe('pal99');
  fail = { status: 400, error: 'friend_self' };
  await submit(page);
  await expect(page.locator('#lbPlansFriendErr')).toContainText("You can't name yourself");
  fail = null;
  await page.locator('#lbPlansFriend').fill('');
  await submit(page);
  await expect.poll(() => posts.length).toBe(3);
  expect('friend' in posts[2].body).toBe(false);
});

test('request card shows Bring a friend and Launch price when the gate says so', async ({ page }) => {
  const request = { ref: 'R-0200', tier: 'cardinal', months: 12, priceUsd: 15, creditUsd: 0, amountUsd: 15, meet: { kind: 'after_school', text: null }, email: 'kid@example.test', status: 'open', decidedAt: null, discount: 'launch', friend: 'Pal Ninety-Nine' };
  await mock(page, () => launchMe({ request }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansReqCard')).toContainText('Bring a friend: Pal Ninety-Nine');
  await expect(page.locator('#lbPlansReqCard')).toContainText('Launch price');
});

test('request card without discount or friend shows neither line', async ({ page }) => {
  const request = { ref: 'R-0201', tier: 'cardinal', months: 12, priceUsd: 20, creditUsd: 0, amountUsd: 20, meet: { kind: 'after_school', text: null }, email: null, status: 'open', decidedAt: null, discount: null, friend: null };
  await mock(page, () => open1({ request }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansReqCard')).not.toContainText('Bring a friend');
  await expect(page.locator('#lbPlansReqCard')).not.toContainText('Launch price');
});

test('a running trial does not hide the plan being tried: it can still be asked for', async ({ page }) => {
  await mock(page, () => baseMe({ tier: 'cardinal', paidTier: 'ordinal', trial: { tier: 'cardinal', endsAt: Date.now() + DAY } }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('.lb-pl-card[data-tier="cardinal"] .lb-pl-go')).toHaveText('Pick Cardinal');
  await page.locator('.lb-pl-card[data-tier="cardinal"] .lb-pl-go').click();
  await expect(page.locator('#lbPlansSummary')).toContainText('Cardinal, 1 year');
});

// Opening day: the Labs row appears by itself once labs.json has something that plan may try today and plans are open.
const labsList = (execOnlyUntil) => ({ zzDemo: { name: 'Demo', text: 'A demo', minTier: 'prime', ...(execOnlyUntil ? { execOnlyUntil } : {}) } });
for (const [name, list, open, rows] of [
  ['open to Prime', labsList(), true, 1],
  ['still in the Executive week', labsList(new Date(Date.now() + DAY).toISOString()), true, 0],
  ['only "next in line" entries', { zzSoon: { name: 'Soon', text: 'x', soon: true } }, true, 0],
  ['plans closed', labsList(), false, 0],
]) {
  test(`Labs row on the Plans table: ${name}`, async ({ page }) => {
    await page.route('**/version.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 'dev', sha: 'dev', features: { labs: true }, labs: list }) }));
    await mock(page, () => baseMe({ plansOpen: open }));
    await boot(page);
    await openPlans(page);
    await expect(page.locator('#lbPlansTable')).toBeAttached();
    const row = page.locator('#lbPlansTable tr', { hasText: 'Labs' });
    await expect(row).toHaveCount(rows);
    if (rows) await expect(row.locator('td')).toHaveText(['Not included', 'Not included', 'New features, early']);
  });
}

test('friend who is not a member: the gate message shows and the name can be changed (N97)', async ({ page }) => {
  let me = open1();
  const posts = await mock(page, () => me);
  const msg = 'That username is not a Limitless member, so no friend month is added.';
  await page.route(/\/_lb\/plan-request$/, (r) => {
    me = open1({ request: { ref: 'R-0123', tier: 'prime', months: 12, priceUsd: 40, creditUsd: 0, amountUsd: 40, meet: { kind: 'after_school' }, email: 'kid@example.test', status: 'open', decidedAt: null } });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, friendCounted: false, friendError: 'not_member', message: msg }) });
  });
  await boot(page);
  await openPlans(page);
  await page.locator('label.lb-pl-tile', { hasText: 'After school' }).click();
  await page.locator('#lbPlansFriend').fill('nobody');
  await page.locator('#lbPlansAllowed').check();
  await page.locator('#lbPlansRules').check();
  await submit(page);
  await expect(page.locator('#lbPlansFriendErr')).toContainText(msg);
  await expect(page.locator('#lbPlansFriend')).toBeFocused();
  await page.locator('#lbPlansFriend').fill('realfriend');
  await page.locator('#lbPlansAllowed').check();
  await submit(page);
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].path).toBe('/_lb/plan-request/change');
  expect(posts[0].body.friend).toBe('realfriend');
  await expect(page.locator('#lbPlansRequest')).toContainText('request open');
  await expect(page.locator('#lbPlans')).not.toContainText(msg);
});

test('headline and terms make no unproven or wrong claim', async ({ page }) => {
  await mock(page, () => open1({ plansOpen: false }));
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlans h1')).toHaveText('More room, on our own relay.');
  await expect(page.locator('#lbPlansTerms')).toContainText('for the length you picked');
  await expect(page.locator('#lbPlans')).not.toContainText(/faster|estimated speeds/i);
});

test('how asking works: says everything a request carries', async ({ page }) => {
  await mock(page, () => open1());
  await boot(page);
  await openPlans(page);
  await expect(page.locator('#lbPlansSteps')).toContainText('where to meet, and any email or friend\'s username you add');
  await expect(page.locator('#lbPlansSteps')).not.toContainText('nothing else');
});
