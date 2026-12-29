// BF-4 workspaces (features.workspaces, off by default; docs/2.0/specs/12-browser-features.md).
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const KEY = 'limitless:workspaces:v1';
const O = 'https://ws.test';
const features = (on) => ({ ...LEGACY_FEATURES, workspaces: on });
const done = () => localStorage.setItem('limitless:tour:v1', 'done');
async function ready(page) {
  await page.addLocatorHandler(page.locator('#lbRelayNo'), (no) => no.click());   // shown again on a reload or a second window
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  await page.evaluate((o) => ['a', 'b', 'c', 'd'].forEach((p) => __respond(o + '/' + p, { headers: { 'content-type': 'text/html' }, body: `<title>${p}</title><h1 id="here">${p}</h1><input id="i">` })), O);
}
async function setup(page, on = true) {
  const errors = await boot(page, { features: features(on), init: done, tourTimeout: 1000 });
  await ready(page);
  return errors;
}
const plan = (page, limit) => page.evaluate((limit) => {
  window.LB_member = { membership: 'on', name: 'Sam', number: '0102', tier: 'cardinal', standing: 'good', receipts: [], plan: { tier: 'cardinal', limits: { workspaces: limit }, catalog: {} } };
  document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member }));
}, limit);
async function load(page, p) {
  await page.evaluate((u) => LB_go(u), `${O}/${p}`);
  await expect(page.frameLocator('#frame').locator('#here')).toHaveText(p, { timeout: 10000 });
}
const tabs = (page) => page.evaluate(() => LB_cmd.tabs().map((t) => (t.active ? '*' : '') + t.url.replace(/^https:\/\/ws\.test\/|^limitless:\/\//, '')));
const stored = (page) => page.evaluate((k) => { for (let i = 0; i < localStorage.length; i++) { const n = localStorage.key(i); if (n.endsWith(k)) return JSON.parse(localStorage.getItem(n)); } return null; }, KEY);
const urls = async (page) => Object.fromEntries((await stored(page)).list.map((w) => [w.name, w.tabs.map((t) => t.url.replace(O + '/', '').replace('limitless://', ''))]));
const open = async (page) => { await page.locator('#lbWsBtn').click(); await expect(page.locator('#lbWs')).toBeVisible(); };
const row = (page, name) => page.locator('#lbWs .lb-ws-row', { has: page.locator('.lb-ws-n', { hasText: name }) });
async function create(page, name) {
  await open(page);
  await page.locator('#lbWsNew').click();
  await page.locator('#lbWsName').fill(name);
  await page.locator('#lbWsName').press('Enter');
  await expect(page.locator('#lbWs')).toHaveCount(0);
}
async function go(page, name) {
  await open(page);
  await row(page, name).locator('.lb-ws-go').click();
  await expect(page.locator('#lbWs')).toHaveCount(0);
}

test('create two, switch keeps tabs, history and position; tabs come back asleep', async ({ page }) => {
  const errors = await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await load(page, 'b');          // tab 1 has history a, b
  await page.locator('#newTab').click();
  await load(page, 'c');
  await create(page, 'Games');
  expect(await tabs(page)).toEqual(['*newtab']);
  await expect(page.locator('#lbWsBtn')).toContainText('Games');
  await load(page, 'd');
  await go(page, 'Main');
  expect(await tabs(page)).toEqual(['b', '*c']);
  await expect(page.frameLocator('#frame').locator('#here')).toHaveText('c');
  expect((await page.evaluate(() => LB_sleep.state())).map((t) => t.blob)).toEqual([false, true]);   // only the active tab is loaded
  await page.locator('.tab').first().click();
  await expect(page.frameLocator('#frame').locator('#here')).toHaveText('b');
  await page.locator('#back').click();
  await expect(page.frameLocator('#frame').locator('#here')).toHaveText('a');
  await go(page, 'Games');
  expect(await tabs(page)).toEqual(['*d']);
  expect(errors).toEqual([]);
});

test('over the plan limit "New workspace" opens Plans; unlimited does not', async ({ page }) => {
  await setup(page);
  await plan(page, 1);
  await load(page, 'a');
  await open(page);
  await page.locator('#lbWsNew').click();
  await expect(page.locator('#lbWs')).toHaveCount(0);
  await expect.poll(async () => (await tabs(page))[0]).toBe('*plans');
  expect(await stored(page)).toBe(null);
  await plan(page, -1);
  for (const n of ['B', 'C', 'D', 'E', 'F', 'G']) await create(page, n);
  expect((await stored(page)).list).toHaveLength(7);
});

test('a plan that ends leaves extra workspaces openable but read-only', async ({ page }) => {
  await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Extra');
  await load(page, 'b');
  await go(page, 'Main');
  await plan(page, 1);
  await open(page);
  await expect(row(page, 'Extra')).toContainText('Read only');
  await expect(row(page, 'Extra').locator('.lb-ws-ren')).toBeDisabled();
  await expect(row(page, 'Main').locator('.lb-ws-ren')).toBeEnabled();
  await row(page, 'Extra').locator('.lb-ws-go').click();
  expect(await tabs(page)).toEqual(['*b']);
  await load(page, 'c');
  expect((await urls(page)).Extra).toEqual(['b']);                 // not changed
  await open(page);                                                 // leaving says the change is not kept
  await row(page, 'Main').locator('.lb-ws-go').click();
  await expect(page.locator('#lbWs')).toContainText('read-only');
  expect(await tabs(page)).toEqual(['*c']);
  await page.locator('#lbWsYes').click();
  expect(await tabs(page)).toEqual(['*a']);
  expect((await urls(page)).Extra).toEqual(['b']);
  await open(page);                                                 // deleting it is allowed
  await row(page, 'Extra').locator('.lb-ws-del').click();
  await page.locator('#lbWsYes').click();
  expect((await stored(page)).list.map((w) => w.name)).toEqual(['Main']);
});

test('a reload in the middle of a switch loses nothing; full storage changes nothing', async ({ page }) => {
  const errors = await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Games');
  await load(page, 'b');
  // the page dies between the two writes of a switch
  await page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.endsWith('limitless:tabs:v1')) { window.__died = 1; throw new DOMException('full', 'QuotaExceededError'); } return set.call(this, k, v); }; });
  await open(page);
  await row(page, 'Main').locator('.lb-ws-go').click();
  await expect(page.locator('#lbWs')).toContainText('storage is full');
  expect(await tabs(page)).toEqual(['*b']);
  await page.reload();
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  await ready(page);
  await plan(page, 5);
  expect(await tabs(page)).toEqual(['*b']);
  expect(await urls(page)).toEqual({ Main: ['a'], Games: ['b'] });
  await go(page, 'Main');
  expect(await tabs(page)).toEqual(['*a']);
  await go(page, 'Games');
  expect(await tabs(page)).toEqual(['*b']);
  expect(errors).toEqual([]);
});

test('two windows never overwrite each other\'s tabs', async ({ page, context }) => {
  await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Games');
  await go(page, 'Main');
  const two = await context.newPage();
  await two.goto('/index.html');
  await expect(two.locator('#url')).toBeVisible({ timeout: 30000 });
  await ready(two);
  await plan(two, 5);
  await load(two, 'b');                // window 2 changes Main
  await load(page, 'a');
  await page.locator('#newTab').click();
  await load(page, 'c');               // window 1 changes Main too
  await go(page, 'Games');
  expect((await urls(page)).Main.sort()).toEqual(['a', 'b', 'c']);
  await go(two, 'Games');
  await go(two, 'Main');
  expect((await tabs(two)).map((u) => u.replace('*', '')).sort()).toEqual(['a', 'b', 'c']);
});

test('typed text asks before a switch; delete the current workspace; rename', async ({ page }) => {
  await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Games');
  await load(page, 'b');
  await page.frameLocator('#frame').locator('#i').fill('unsent');
  await open(page);
  await row(page, 'Main').locator('.lb-ws-go').click();
  await expect(page.locator('#lbWs')).toContainText('typed');
  await page.locator('#lbWsNo').click();
  expect(await tabs(page)).toEqual(['*b']);
  await row(page, 'Games').locator('.lb-ws-ren').click();
  await page.locator('#lbWsName').fill('<b>Chill</b>');
  await page.locator('#lbWsName').press('Enter');
  await expect(row(page, '<b>Chill</b>')).toBeVisible();   // text, not markup
  await row(page, '<b>Chill</b>').locator('.lb-ws-del').click();
  await expect(page.locator('#lbWs')).toContainText('1 tab');
  await page.locator('#lbWsYes').click();
  await expect.poll(() => tabs(page)).toEqual(['*a']);
  expect((await stored(page)).list.map((w) => w.name)).toEqual(['Main']);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lbWs')).toHaveCount(0);
});

test('a corrupt stored value keeps the open tabs and a copy of the value', async ({ page }) => {
  const errors = await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Games');
  await page.evaluate((k) => { for (const n of Object.keys(localStorage)) if (n.endsWith(k)) localStorage.setItem(n, '{broken'); }, KEY);
  await load(page, 'b');
  expect(await tabs(page)).toEqual(['*b']);
  expect(await page.evaluate((k) => Object.keys(localStorage).some((n) => n.endsWith(k + ':bad') && localStorage.getItem(n) === '{broken'), KEY)).toBe(true);
  expect(errors).toEqual([]);
});

test('the command bar switches workspaces', async ({ page }) => {
  const errors = await boot(page, { features: { ...features(true), cmdBar: true }, init: done, tourTimeout: 1000 });
  await ready(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Games');
  await page.locator('#url').focus();
  await page.keyboard.press('Control+k');
  await page.locator('#lbCmdIn').fill('switch to main');
  await page.keyboard.press('Enter');
  await expect.poll(() => tabs(page)).toEqual(['*a']);
  expect(errors).toEqual([]);
});

test('private windows have no workspaces and are left alone by a switch', async ({ page }) => {
  const errors = await boot(page, { features: { ...features(true), privateTabs: true }, init: done, tourTimeout: 1000 });
  await ready(page);
  await plan(page, 5);
  await load(page, 'a');
  const [priv] = await Promise.all([page.context().waitForEvent('page'), page.evaluate(() => LB_newPrivateTab())]);
  await expect(priv.locator('#url')).toBeVisible({ timeout: 30000 });
  await priv.evaluate(() => window.LB_featuresReady);
  await expect(priv.locator('#lbWsBtn')).toBeHidden();
  await create(page, 'Games');
  expect(priv.isClosed()).toBe(false);
  expect(await urls(page)).toEqual({ Main: ['a'], Games: ['newtab'] });
  expect(errors).toEqual([]);
});

test('switch off: no button, no field, no key', async ({ page }) => {
  const errors = await setup(page, false);
  await load(page, 'a');
  await page.locator('#newTab').click();
  await expect(page.locator('#lbWsBtn')).toBeHidden();
  expect(await stored(page)).toBe(null);
  const saved = await page.evaluate(() => Object.keys(localStorage).filter((n) => n.endsWith('limitless:tabs:v1')).map((n) => JSON.parse(localStorage.getItem(n)))[0]);
  expect(Object.keys(saved).sort()).toEqual(['activeTabId', 'nextTabId', 'tabs']);
  expect(errors).toEqual([]);
});

test('a workspace deleted in another window keeps its name in the window still using it', async ({ page }) => {
  await setup(page);
  await plan(page, 5);
  await load(page, 'a');
  await create(page, 'Games');
  await go(page, 'Main');
  const b = await page.context().newPage();
  await b.goto('/');
  await ready(b);
  await plan(b, 5);
  await b.evaluate(() => LB_ws.switchTo(LB_ws.list().find((w) => w.name === 'Games').id));
  await b.evaluate(() => LB_ws.remove(LB_ws.list().find((w) => w.name === 'Main').id));
  await load(page, 'b');
  expect(Object.keys(await urls(page)).sort()).toEqual(['Games', 'Main']);
});
