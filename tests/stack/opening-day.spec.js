// @ts-check
// Opening day, in order (docs/2.0/PLANS-READINESS.md), a whole purchase, then sync: real app build + real gate + mock GATE. The owner grants
// through the Lighthouse plug routes (a throwaway key pair; the JWKS server runs inside the gate container). Local rehearsal only.
//   LB_REHEARSAL_MEMBERSHIP=1 flock -w 3600 /tmp/limitless-rehearsal.lock deploy/rehearsal/run.sh tests/stack/opening-day.spec.js
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const { finishCeremony } = require('./helpers-member');

const BASE = process.env.REHEARSAL_BASE || 'http://127.0.0.1:8590';
const MOCK = process.env.REHEARSAL_MOCK || 'http://127.0.0.1:8591';
const GATE = `${process.env.REHEARSAL_PROJECT || 'limitless-browser-rehearsal'}-lbgate-1`;
const API = '/_lb/admin/api';
const DAY = 24 * 3600_000;

test.skip(process.env.LB_REHEARSAL_MEMBERSHIP !== '1', 'needs the gate with MEMBERSHIP=on (LB_REHEARSAL_MEMBERSHIP=1)');
test.describe.configure({ mode: 'serial', timeout: 180000 });

// ------------------------------------------------------------------ inside the gate container
const inGate = (code, ...args) => execFileSync('docker', ['exec', GATE, 'node', '-e', code, ...args], { encoding: 'utf8' });
const sql = (q, ...p) => inGate(
  "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.env.DATA_DIR?process.env.DATA_DIR+'/gate.sqlite':'/data/gate.sqlite');d.exec('PRAGMA busy_timeout=5000');d.prepare(process.argv[1]).run(...JSON.parse(process.argv[2]))",
  q, JSON.stringify(p));

const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function lighthouse(method, path, body) {
  const iat = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'ES256', kid: 'stack' })}.${b64({ iss: 'lighthouse', aud: 'limitless', iat, exp: iat + 30, jti: crypto.randomUUID() })}`;
  const sig = crypto.sign('sha256', Buffer.from(head), { key: pair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const out = inGate(
    "const [m,p,t,b]=process.argv.slice(1);fetch('http://127.0.0.1:3316/lighthouse/v1/'+p,{method:m,headers:{authorization:'Bearer '+t,...(b?{'content-type':'application/json'}:{})},body:b||undefined}).then(async r=>console.log(JSON.stringify({status:r.status,json:await r.json()})))",
    method, path, `${head}.${sig}`, body ? JSON.stringify(body) : '');
  return JSON.parse(out);
}

// ------------------------------------------------------------------ browsers
const json = { origin: BASE, 'content-type': 'application/json' };
const mock = async (path, data = {}) => {
  const res = await fetch(`${MOCK}/__mock${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) throw new Error(`mock ${path}: ${res.status}`);
};
const contexts = [];
async function signIn(browser, who) {
  const context = await browser.newContext({ baseURL: BASE });
  contexts.push(context);
  const page = await context.newPage();
  // The one-time public relay notice (Ordinal members) covers the page at any moment.
  await page.addLocatorHandler(page.locator('#lbRelayNotice'), (n) => n.locator('button').first().click());
  // So does the "your new plan" card after a grant or a code.
  await page.addLocatorHandler(page.locator('#lbGranted'), (d) => d.getByRole('button', { name: 'Later' }).click());
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in with GLL ID' }).click();
  await page.waitForURL(`${MOCK}/oidc/authorize**`);
  await page.locator(`input[name=user][value=${who}]`).check();
  await page.locator('#continue').click();
  await page.waitForLoadState('load');
  return { login: who, context, page, req: context.request };
}
async function join(browser, who) {
  const s = await signIn(browser, who);
  await finishCeremony(s.req);
  return s;
}
const me = async (s) => (await s.req.get('/_lb/me')).json();
const post = (s, path, data) => s.req.post(path, { data, headers: json });
// The gate allows a burst of 10 plan writes per member, then one each 30 s: wait that out, as a member would.
async function ask(s, o = {}) {
  const send = () => post(s, '/_lb/plan-request', { tier: 'cardinal', months: 12, meet: { kind: 'after_school' }, allowed: true, paidRules: true, ...o });
  let r = await send();
  if (r.status() === 429) { await new Promise((done) => setTimeout(done, 31_000)); r = await send(); }
  return r;
}
const queue = () => lighthouse('GET', 'sales/queue').json;
// Everyone signs as "Stack Tester", so members are found by their number.
const subOf = async (s) => {
  const { number } = await me(s);
  return lighthouse('GET', `sales/members?q=${number}`).json.find((x) => x.number === number).sub;
};
const days = (from, to) => Math.round((to - from) / DAY);

async function openPage(s, url, sel) {
  await s.page.goto('/');
  await s.page.waitForFunction((u) => typeof window.LB_go === 'function' && window.LB_featuresReady, url);
  // The app opens its own start page during boot, which can land after this call: ask again then.
  await expect(async () => {
    await s.page.evaluate((u) => window.LB_featuresReady.then(() => window.LB_go(u)), url);
    await expect(s.page.locator(sel)).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 30000 });
}
const openPlans = (s) => openPage(s, 'limitless://plans', '#lbPlans');

let owner, alice, carol, dave;
const launchUntil = Date.now() + 30 * DAY;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180000);
  await mock('/reset');
  for (const who of ['carol', 'dave']) await mock('/users', { login: who, email: `${who}@kmlhs.org`, password: `${who}-pass-1`, approved: true }).catch(() => {});
  const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'stack', alg: 'ES256' };
  execFileSync('docker', ['exec', '-d', GATE, 'node', '-e', "require('node:http').createServer((q,r)=>r.end(process.argv[1])).listen(9911,'127.0.0.1')", JSON.stringify({ keys: [jwk] })]);
  owner = await join(browser, 'owner');
  expect((await post(owner, `${API}/step-up`, { login: 'owner', password: 'owner-pass-1' })).status()).toBe(200);
  alice = await join(browser, 'alice');
  carol = await join(browser, 'carol');
});
test.afterAll(async () => { for (const c of contexts) await c.close(); });

test('before opening: nothing can be bought', async () => {
  expect((await ask(alice)).status()).toBe(403);
  await openPlans(alice);
  await expect(alice.page.locator('.lb-pl-card[data-tier="cardinal"] .lb-pl-go')).toHaveText('Not open yet');
  await expect(alice.page.locator('#lbPlansTable tr', { hasText: 'Labs' })).toHaveCount(0);
});

test('opening steps in order, each checked', async () => {
  // Step 2: the app already ships the account page on (1.13.0).
  const version = await (await alice.req.get('/version.json')).json();
  expect(version.features.accountPage).toBe(true);
  // Step 3
  const s3 = await (await post(owner, `${API}/membership/settings`, { codes: true, devices: true, siteRequests: true })).json();
  expect(s3).toMatchObject({ plansOpen: false, codes: true, devices: true, siteRequests: true });
  let m = await me(alice);
  expect(m.codes).toBeTruthy();
  expect(m.devices).toBeTruthy();
  // Step 4
  expect((await (await post(owner, `${API}/membership/settings`, { plansOpen: true })).json()).plansOpen).toBe(true);
  expect((await (await post(owner, `${API}/membership/settings`, { launchUntil })).json()).launchUntil).toBe(launchUntil);
  m = await me(alice);
  expect(m.plan).toMatchObject({ plansOpen: true, launchUntil, tier: 'ordinal' });
  expect(m.plan.catalog.cardinal).toMatchObject({ priceUsdYear: 20, launchUsdYear: 15 });
  expect(m.plan.catalog.prime).toMatchObject({ priceUsdYear: 40, launchUsdYear: 30 });
  expect(Object.keys(m.plan.catalog)).toEqual(['ordinal', 'cardinal', 'prime']);
  expect(queue()).toEqual([]);
});

test('the Plans page shows launch prices and never Executive; a request is sent, changed and cancelled', async () => {
  // carol is on a paid plan, to be named as the friend.
  expect(lighthouse('POST', 'sales/grant', { sub: await subOf(carol), tier: 'cardinal', months: 12, amountUsd: 20 }).status).toBe(200);
  await openPlans(alice);
  const p = alice.page;
  await expect(p.locator('.lb-pl-card s')).toHaveCount(0); // N96: no crossed-out price
  await expect(p.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$15 the first year, then $20');
  await expect(p.locator('.lb-pl-card[data-tier="prime"]')).toContainText('$30 the first year, then $40');
  await expect(p.locator('.lb-pl-card[data-tier="prime"]')).toContainText('Launch price. Ends');
  await expect(p.locator('#lbPlans')).not.toContainText('Executive');
  expect((await ask(alice, { tier: 'executive' })).status()).toBe(400);

  await p.locator('.lb-pl-card[data-tier="cardinal"] .lb-pl-go').click();
  await p.locator('label.lb-pl-tile', { hasText: 'After school' }).click();
  await p.locator('#lbPlansFriend').fill(carol.login);
  await p.locator('#lbPlansAllowed').check();
  await p.locator('#lbPlansRules').check();
  await p.getByRole('button', { name: 'Ask for this plan' }).click();
  const card = p.locator('#lbPlansReqCard');
  await expect(card).toContainText('$15 cash');
  await expect(card).toContainText('Bring a friend');
  await expect(card).toContainText('Launch price');
  expect(queue()[0]).toMatchObject({ tier: 'cardinal', months: 12, amountUsd: 15, discount: 'launch', status: 'open' });

  await p.locator('#lbPlansChange').click();
  await p.locator('.lb-pl-card[data-tier="prime"] .lb-pl-go').click();
  await p.locator('#lbPlansTerm button[data-months="27"]').click();
  await p.locator('#lbPlansAllowed').check();
  await p.getByRole('button', { name: 'Save changes' }).click();
  await expect(card).toContainText('$70 cash'); // $30 first year + $40
  expect(queue()[0]).toMatchObject({ tier: 'prime', months: 27, amountUsd: 70 });
  expect(queue()[0].friend).toBeTruthy(); // kept through the change

  await p.locator('#lbPlansCancel').click();
  await expect(p.locator('#lbPlansReqStatus')).toHaveText('Cancelled');
  expect(queue()).toEqual([]);
});

test('declined (48 hour wait) and expired (14 days) requests', async () => {
  expect((await ask(alice)).status()).toBe(200);
  expect(lighthouse('POST', 'sales/decline', { requestId: queue()[0].id }).status).toBe(200);
  expect((await me(alice)).plan.request.status).toBe('declined');
  expect((await (await ask(alice)).json()).error).toBe('retry_later');
  sql('UPDATE plan_requests SET retry_after = 1 WHERE retry_after IS NOT NULL');
  expect((await ask(alice)).status()).toBe(200);
  sql('UPDATE plan_requests SET created_at = ? WHERE decision IS NULL', Date.now() - 15 * DAY);
  expect((await me(alice)).plan.request.status).toBe('expired');
  expect(queue()).toEqual([]);
});

test('grant, undo inside 10 minutes, grant again: the member sees it without signing in again', async () => {
  const before = (await me(carol)).plan.paidUntil;
  expect((await ask(alice, { friend: carol.login })).status()).toBe(200);
  const requestId = queue()[0].id;
  const sale = { requestId, tier: 'cardinal', months: 12, amountUsd: 15 };
  const g = lighthouse('POST', 'sales/grant', sale);
  expect(g.status).toBe(200);
  let m = await me(alice);
  expect(m.plan.tier).toBe('cardinal');
  expect(m.plan.limits.tabs).toBe(m.plan.catalog.cardinal.tabs);
  expect(m.plan.request.status).toBe('approved');
  expect(days(Date.now(), m.plan.paidUntil)).toBe(395); // a year + the friend month
  expect(days(before, (await me(carol)).plan.paidUntil)).toBe(30);
  expect(lighthouse('POST', 'sales/grant', sale).status).toBe(404); // a second tap grants nothing

  expect(lighthouse('POST', 'sales/undo', { purchaseId: g.json.purchaseId }).status).toBe(200);
  m = await me(alice);
  expect(m.plan.tier).toBe('ordinal');
  expect(m.plan.request.status).toBe('open');
  expect((await me(carol)).plan.paidUntil).toBe(before);

  expect(lighthouse('POST', 'sales/grant', sale).status).toBe(200);
  await openPage(alice, 'limitless://account', '#lbAcCard');
  await expect(alice.page.locator('#lbAcCard')).toContainText('Cardinal');
});

test('buying while a plan runs: a renewal stacks; an upgrade to Prime for 2 years takes credit off', async () => {
  let m = await me(alice);
  const first = m.plan.paidUntil;
  const sub = await subOf(alice);
  expect(lighthouse('POST', 'sales/grant', { sub, tier: 'cardinal', months: 12, amountUsd: 20 }).status).toBe(200);
  m = await me(alice);
  expect(days(first, m.plan.paidUntil)).toBe(365);
  expect((await ask(alice, { tier: 'cardinal' })).status()).toBe(409); // renewals are sold by James, not asked for

  expect((await ask(alice, { tier: 'prime', months: 27 })).status()).toBe(200);
  const q = queue()[0];
  const credit = (days(Date.now(), m.plan.paidUntil) - 1) * 20 / 365;
  expect(q.amountUsd).toBe(Math.floor(80 - credit));
  const g = lighthouse('POST', 'sales/grant', { requestId: q.id, tier: 'prime', months: 27, amountUsd: q.amountUsd });
  if (g.status !== 200) {
    // Their number is not a prime: the error sends James to the admin Queue, which must give the same 27 months.
    expect(g.json.error).toContain('new member number');
    const r = await post(owner, `${API}/membership/requests/approve`, { id: q.id, amount: q.amountUsd, howPaid: 'cash', number: '0149' });
    expect(r.status()).toBe(200);
  }
  m = await me(alice);
  expect(m.plan.tier).toBe('prime');
  expect(days(Date.now(), m.plan.paidUntil)).toBe(Math.round(27 * 30.4375));
});

test('codes: a lower plan code queues, a data code adds data, a gift reaches a friend', async ({ browser }) => {
  dave = await join(browser, 'dave');
  const make = (b) => lighthouse('POST', 'sales/codes', b).json.codes[0].code;
  const before = await me(alice);
  const planCode = make({ kind: 'plan', tier: 'cardinal', days: 30 });
  await openPage(alice, 'limitless://account', '#lbAcRedeem');
  await alice.page.locator('#lbAcCode').fill(planCode);
  await alice.page.locator('#lbAcCode').press('Enter');
  await alice.page.locator('#lbAcRedeemGo').click();
  await expect.poll(async () => (await me(alice)).plan.queued.length).toBe(1);
  expect((await me(alice)).plan.paidUntil).toBe(before.plan.paidUntil);
  expect((await post(alice, '/_lb/codes/redeem', { code: make({ kind: 'data', gb: 5 }) })).status()).toBe(200);
  expect((await me(alice)).plan.topupGbLeft).toBe(5);

  const gift = make({ kind: 'plan', tier: 'cardinal', days: 365, giftOf: await subOf(alice) });
  const gifts = await (await alice.req.get('/_lb/codes/gifts')).json();
  expect(gifts.gifts[0].code).toBe(gift);
  expect((await post(alice, '/_lb/codes/send', { code: gift, to: 'dave' })).status()).toBe(200);
  expect((await me(dave)).plan.tier).toBe('cardinal');
  expect((await post(alice, '/_lb/codes/send', { code: gift, to: 'dave' })).status()).not.toBe(200);
});

test('a third device on Cardinal picks one to sign out', async ({ browser }) => {
  const second = await signIn(browser, 'dave');
  expect((await second.req.get('/_lb/me')).status()).toBe(200);
  const third = await signIn(browser, 'dave');
  await expect(third.page).toHaveURL(/\/auth\/devices/);
  await third.page.getByRole('button', { name: 'Sign out this one' }).first().click();
  await expect(third.page).not.toHaveURL(/\/auth\//);
  expect((await third.req.get('/_lb/me')).status()).toBe(200);
  const alive = [(await dave.req.get('/_lb/me', { maxRedirects: 0 })).status(), (await second.req.get('/_lb/me', { maxRedirects: 0 })).status()];
  expect(alive.filter((x) => x === 200)).toHaveLength(1);
});

test('a site request reaches the Sales queue', async () => {
  expect((await post(alice, '/_lb/site-requests', { domain: 'example.org', kind: 'broken' })).status()).toBe(201);
  const items = lighthouse('GET', 'sales/site-requests').json.items;
  expect(items[0]).toMatchObject({ domain: 'example.org', username: alice.login });
  expect(lighthouse('POST', `sales/site-requests/${items[0].id}/status`, { status: 'fixed' }).status).toBe(200);
});

test('after the launch window a first plan is full price; closing plans leaves members who bought alone', async ({ browser }) => {
  await mock('/users', { login: 'erin', email: 'erin@kmlhs.org', password: 'erin-pass-1', approved: true });
  const erin = await join(browser, 'erin');
  expect((await post(owner, `${API}/membership/settings`, { launchUntil: Date.now() - 1000 })).status()).toBe(200);
  expect((await me(erin)).plan.launchUntil).toBeNull();
  await openPlans(erin);
  await expect(erin.page.locator('.lb-pl-card[data-tier="cardinal"]')).toContainText('$20 per year');
  await expect(erin.page.locator('.lb-pl-card s')).toHaveCount(0);
  expect((await ask(erin, { months: 27 })).status()).toBe(200);
  expect(queue()[0]).toMatchObject({ amountUsd: 40, discount: null });

  const before = [(await me(alice)).plan, (await me(dave)).plan];
  expect((await (await post(owner, `${API}/membership/settings`, { plansOpen: false })).json()).plansOpen).toBe(false);
  for (const [i, s] of [alice, dave].entries()) {
    const now = (await me(s)).plan;
    expect([now.tier, now.paidUntil, now.queued]).toEqual([before[i].tier, before[i].paidUntil, before[i].queued]);
  }
  expect((await ask(erin)).status()).toBe(403);
});

test('sync (1.14.0) against the real gate: two devices, another member sees nothing, delete empties it', async ({ browser }) => {
  expect((await me(alice)).sync).toBeUndefined();   // setting off
  expect((await (await post(owner, `${API}/membership/settings`, { sync: true })).json()).sync).toBe(true);
  expect((await me(alice)).sync).toEqual({ allowed: true });
  const laptop = await signIn(browser, 'alice');
  const turnOn = async (s, hasData) => {
    await openPage(s, 'limitless://settings', '.settings-nav-item[data-section="sync"]');
    await s.page.locator('.settings-nav-item[data-section="sync"]').click();
    await s.page.locator('#lbSyncOn').click();
    if (hasData) await s.page.locator('#lbSyncServer').click();   // this device has settings of its own: the app asks which to keep
    await expect(s.page.locator('#lbSyncState')).toContainText('Sync is on');
  };
  const items = async (s) => (await (await s.req.get('/_lb/sync')).json()).items;
  await turnOn(alice);
  await alice.page.evaluate(() => window.LB_go('limitless://newtab'));
  await alice.page.locator('#ntFavAddBtn').click();
  await alice.page.locator('#favoriteUrlInput').fill('https://synced.example/');
  await alice.page.locator('#favoriteNameInput').fill('synced');
  await alice.page.locator('#addFavoriteSave').click();
  await expect.poll(async () => (await items(alice)).some((i) => i.key === 'favourites'), { timeout: 20000 }).toBe(true);
  await turnOn(laptop, true);
  await laptop.page.evaluate(() => window.LB_go('limitless://newtab'));
  await expect(laptop.page.locator('.nt-fav-title', { hasText: 'synced' })).toBeVisible({ timeout: 15000 });
  expect(await items(dave)).toEqual([]);
  await openPage(laptop, 'limitless://settings', '.settings-nav-item[data-section="sync"]');
  await laptop.page.locator('.settings-nav-item[data-section="sync"]').click();
  await laptop.page.locator('#lbSyncDelete').click();
  await laptop.page.locator('#lbSyncDeleteGo').click();
  await expect.poll(async () => (await items(alice)).filter((i) => i.value !== null).length).toBe(0);
});
