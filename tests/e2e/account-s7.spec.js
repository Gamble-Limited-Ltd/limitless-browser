// @ts-check
// S7: site requests (MB-7), Labs (MB-8), speed receipt (MB-6 item 5) on the account page. The gate is mocked at /_lb/*.
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');

const DAY = 86400000;
const me = (tier, extra = {}) => ({
  membership: 'on', name: 'Sam', number: '0102', tier, standing: 'good', receipts: [],
  plan: { tier, paidUntil: tier === 'ordinal' ? null : Date.now() + 40 * DAY, plansOpen: true, catalog: {}, limits: {}, topupGbLeft: 0, cap: { usedGb: 0, capGb: 0 } },
  ...extra,
});
const json = (o, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(o) });
const item = (id, domain, status, extra = {}) => ({ id, domain, kind: 'no_load', note: '', status, reason: '', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...extra });

async function bootWith(page, meObj, { labs, versionLabs, extra = {} } = {}) {
  await page.route('**/_lb/me', (r) => r.fulfill(json(meObj)));
  await page.route('**/version.json*', (r) => r.fulfill(json({ version: 'dev', sha: 'dev', features: { ...LEGACY_FEATURES, accountPage: true, ...extra, ...(labs ? { labs: true } : {}) }, ...(versionLabs ? { labs: versionLabs } : {}) })));
  const errors = await boot(page, { features: null });
  await page.evaluate(() => window.LB_featuresReady);
  return errors;
}
const open = async (page, url = 'limitless://account') => { await page.evaluate((u) => window.LB_go(u), url); };

test.describe('site requests', () => {
  /** @param {import('@playwright/test').Page} page */
  async function mockSr(page, state) {
    const posts = [];
    await page.route('**/_lb/site-requests', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill(json({ used: state.used, limit: state.limit, resetsAt: '2027-01-01T06:00:00Z', notices: state.notices || [], items: state.items }));
      posts.push(route.request().postDataJSON());
      if (state.err) return route.fulfill(json({ error: state.err }, 400));
      state.used++; state.items.unshift(item(9, 'quizlet.com', 'queued')); return route.fulfill(json({ item: state.items[0] }, 201));
    });
    await page.route('**/_lb/site-requests/*/cancel', async (route) => { state.items[0].status = 'cancelled'; await route.fulfill(json({ item: state.items[0] })); });
    return posts;
  }

  test('hidden when /_lb/me has no siteRequests', async ({ page }) => {
    await bootWith(page, me('prime')); await open(page);
    await expect(page.locator('#lbAcPlan')).toBeVisible();
    await expect(page.locator('#lbAcSites')).toHaveCount(0);
  });

  test('count, list with plain statuses, send a request, cancel', async ({ page }) => {
    const state = { used: 1, limit: 3, notices: [{ text: 'Your site request for a.com is fixed.', at: '2026-12-02T00:00:00Z' }], items: [item(1, 'a.com', 'working'), item(2, 'b.com', 'cannot_fix', { reason: 'Needs a login we cannot test' }), item(3, 'c.com', 'queued')] };
    const posts = await mockSr(page, state);
    const errors = await bootWith(page, me('prime', { siteRequests: { used: 1, limit: 3, resetsAt: '2027-01-01T06:00:00Z' } })); await open(page);
    const t = page.locator('#lbAcSites');
    await expect(t.locator('#lbAcSrCount')).toHaveText('1 of 3 used this month');
    await expect(t.locator('#lbAcSrNotices')).toContainText('Your site request for a.com is fixed.');
    await expect(t).toContainText('a.com: We are working on it');
    await expect(t).toContainText('b.com: Could not fix. Needs a login we cannot test');
    await t.locator('#lbAcSrSite').fill('https://quizlet.com/x'); await t.locator('#lbAcSrKind').selectOption('bot_check');
    await t.locator('#lbAcSrNote').fill('hello'); await expect(t.locator('#lbAcSrChars')).toHaveText('5 / 500');
    await t.locator('#lbAcSrGo').click();
    await expect(t.locator('#lbAcSrMsg')).toContainText('Request sent');
    expect(posts).toEqual([{ domain: 'https://quizlet.com/x', kind: 'bot_check', note: 'hello' }]);
    await expect(t.locator('#lbAcSrCount')).toHaveText('2 of 3 used this month');
    await t.getByRole('button', { name: 'Cancel request for quizlet.com' }).click();
    await expect(t.locator('#lbAcSrMsg')).toHaveText('Request cancelled.');
    await expect(t).toContainText('quizlet.com: Cancelled');
    expect(await t.innerText()).not.toMatch(new RegExp(String.fromCharCode(0x2014)));
    expect(errors).toEqual([]);
  });

  for (const [code, text] of [['duplicate_open', 'You already have an open request for that site.'], ['bad_domain', 'That does not look like a site address.'], ['limit_reached', 'You have used all your site requests this month.'], ['note_too_long', 'That note is too long. Keep it to 500 characters.']]) {
    test(`error ${code} becomes a plain sentence`, async ({ page }) => {
      await mockSr(page, { used: 0, limit: 3, items: [], err: code });
      await bootWith(page, me('cardinal', { siteRequests: { used: 0, limit: 3 } })); await open(page);
      await page.locator('#lbAcSrSite').fill('x.com'); await page.locator('#lbAcSrGo').click();
      await expect(page.locator('#lbAcSrMsg')).toHaveText(text);
    });
  }

  test('unlimited (-1) and used up', async ({ page }) => {
    await mockSr(page, { used: 12, limit: -1, items: [] });
    await bootWith(page, me('executive', { siteRequests: { used: 12, limit: -1 } })); await open(page);
    await expect(page.locator('#lbAcSrCount')).toHaveText('12 used this month, no limit');
    await expect(page.locator('#lbAcSrGo')).toBeEnabled();
  });

  test('used up disables the form', async ({ page }) => {
    await mockSr(page, { used: 1, limit: 1, items: [] });
    await bootWith(page, me('cardinal', { siteRequests: { used: 1, limit: 1 } })); await open(page);
    await expect(page.locator('#lbAcSrCount')).toHaveText('1 of 1 used this month');
    await expect(page.locator('#lbAcSrGo')).toBeDisabled();
  });

  test('Ordinal sees the greyed section and no form', async ({ page }) => {
    await bootWith(page, me('ordinal', { siteRequests: { used: 0, limit: 0 } })); await open(page);
    await expect(page.locator('#lbAcSites')).toContainText('Site requests come with Cardinal and up.');
    await expect(page.locator('#lbAcSites.locked')).toHaveCount(1);
    await expect(page.locator('#lbAcSrForm')).toHaveCount(0);
  });
});

test.describe('labs', () => {
  const LABS = { zzDemo: { name: 'Demo', text: 'A demo feature.', minTier: 'cardinal', execOnlyUntil: null }, zzExec: { name: 'Early', text: 'Executive first.', minTier: 'prime', execOnlyUntil: new Date(Date.now() + 30 * DAY).toISOString() } };
  const feat = (page) => page.evaluate(() => ({ d: window.LB_features.zzDemo, e: window.LB_features.zzExec }));

  test('switch off: no labs page, no link', async ({ page }) => {
    await bootWith(page, me('prime'), { versionLabs: LABS }); await open(page);
    await expect(page.locator('#lbAcLabs')).toHaveCount(0);
    await open(page, 'limitless://labs'); await expect(page.locator('#lbLabs')).toHaveCount(0);
  });

  for (const tier of ['ordinal', 'cardinal']) {
    test(`${tier}: labs link is greyed`, async ({ page }) => {
      await bootWith(page, me(tier), { labs: true, versionLabs: LABS }); await open(page);
      await expect(page.locator('#lbAcLabs.locked')).toContainText('Labs come with Prime and up.');
      await expect(page.locator('#lbAcLabsGo')).toHaveCount(0);
    });
  }

  test('prime: sees demo not the exec-only one, toggle sets the feature for this device and persists', async ({ page }) => {
    await bootWith(page, me('prime'), { labs: true, versionLabs: LABS }); await open(page);
    expect(await feat(page)).toEqual({ d: false, e: false });
    await page.locator('#lbAcLabsGo').click();
    await expect(page.locator('#lbLabs h1')).toHaveText('Labs');
    await expect(page.locator('#lbLabsList')).toContainText('Demo');
    await expect(page.locator('#lbLabsList')).not.toContainText('Early');
    await page.locator('#lbLab_zzDemo').check();
    await expect(page.locator('#lbLabsMsg')).toHaveText('Demo is on for this device.');
    expect((await feat(page)).d).toBe(true);
    expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith('limitless:labs:v1') && JSON.parse(localStorage[k]).zzDemo === true))).toBe(true);
    await page.locator('#lbLab_zzDemo').uncheck();
    expect((await feat(page)).d).toBe(false);
  });

  test('a real switch the build writes as false can still be tried in Labs; a switch on for everyone stays on', async ({ page }) => {
    const L = { gameMode: { name: 'Game mode', text: 't', minTier: 'prime', execOnlyUntil: null }, liveBack: { name: 'Live back', text: 't', minTier: 'prime', execOnlyUntil: null } };
    await bootWith(page, me('prime'), { labs: true, versionLabs: L, extra: { gameMode: false, liveBack: true } }); await open(page, 'limitless://labs');
    await page.locator('#lbLab_gameMode').check();
    expect(await page.evaluate(() => window.LB_features.gameMode)).toBe(true);
    expect(await page.evaluate(() => window.LB_features.liveBack)).toBe(true);
  });

  test('stored choice applies on the next load', async ({ page }) => {
    await bootWith(page, me('prime'), { labs: true, versionLabs: LABS }); await open(page, 'limitless://labs');
    await page.locator('#lbLab_zzDemo').check();
    await page.reload(); await expect(page.locator('#url')).toBeVisible({ timeout: 30000 }); await page.evaluate(() => window.LB_featuresReady);
    await expect.poll(async () => (await feat(page)).d).toBe(true);
  });

  test('executive sees the exec-only feature; after the window Prime does too', async ({ page }) => {
    await bootWith(page, me('executive'), { labs: true, versionLabs: LABS }); await open(page, 'limitless://labs');
    await expect(page.locator('#lbLabsList')).toContainText('Early');
  });

  test('prime sees it once execOnlyUntil has passed', async ({ page }) => {
    const past = { ...LABS, zzExec: { ...LABS.zzExec, execOnlyUntil: new Date(Date.now() - DAY).toISOString() } };
    await bootWith(page, me('prime'), { labs: true, versionLabs: past }); await open(page, 'limitless://labs');
    await expect(page.locator('#lbLabsList')).toContainText('Early');
  });
});

test.describe('speed receipt', () => {
  test('empty: no pages yet', async ({ page }) => {
    await bootWith(page, me('ordinal')); await open(page);
    await expect(page.locator('#lbAcReceiptLine')).toHaveText('No pages yet this week.');
  });

  test('seeded: pages and typical open, old days ignored, no urls stored', async ({ page }) => {
    await bootWith(page, me('cardinal'));
    await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.endsWith('limitless:inst:v1')) ? Object.keys(localStorage).find((x) => x.endsWith('limitless:inst:v1')).replace('limitless:inst:v1', 'limitless:receipt:v1') : null;
      const pfx = window._sessionInstId ? window._sessionInstId + ':' : (k || '').replace('limitless:receipt:v1', '');
      const d = (n) => { const t = new Date(Date.now() - n * 864e5); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
      localStorage.setItem(pfx + 'limitless:receipt:v1', JSON.stringify({ [d(1)]: { n: 300, ms: [2000, 2100, 2200] }, [d(2)]: { n: 12, ms: [2100] }, [d(30)]: { n: 999, ms: [9000] } }));
    });
    await open(page, 'limitless://settings'); await open(page);
    await expect(page.locator('#lbAcReceiptLine')).toHaveText('This week: 312 pages, typical open 2.1 s');
  });

  test('records a shown page, never the url', async ({ page }) => {
    await bootWith(page, me('cardinal'));
    await page.evaluate(() => window.LB_receiptNote(1500, 'https://secret.example/path'));
    await page.evaluate(() => window.LB_receiptNote(1500, 'limitless://account'));
    const raw = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith('limitless:receipt:v1')); return k ? localStorage[k] : ''; });
    expect(raw).not.toContain('secret'); expect(JSON.parse(raw)).toMatchObject({ [Object.keys(JSON.parse(raw))[0]]: { n: 1, ms: [1500] } });
    await open(page);
    await expect(page.locator('#lbAcReceiptLine')).toHaveText('This week: 1 page, typical open 1.5 s');
  });
});
