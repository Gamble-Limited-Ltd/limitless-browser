// BF-3 split view (features.splitView, off by default; docs/2.0/specs/12-browser-features.md).
const { test, expect } = require('@playwright/test');
const { boot, isolate, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const A = 'https://a.test/';
const B = 'https://b.test/';
const C = 'https://c.test/';
const page_ = (n) => `<html><head><title>${n}</title></head><body><h1 id="here">${n}</h1><input id="in"><a id="go" href="/two">next</a></body></html>`;

async function setup(page, { on = true, tier = 'cardinal', sites = false } = {}) {
  if (sites) await isolate(page, { sites: true });
  const errors = await boot(page, { features: { ...LEGACY_FEATURES, splitView: on, cmdBar: true }, init: () => { if (window === window.top) localStorage.setItem('limitless:tour:v1', 'done'); } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  await page.evaluate((t) => { window.LB_member = { membership: 'on', plan: { tier: t } }; }, tier);
  await page.evaluate((pages) => {
    for (const [url, body] of pages) __respond(url, { status: 200, headers: { 'content-type': 'text/html' }, body });
  }, [[A, page_('A')], [B, page_('B')], [C, page_('C')], [A + 'two', page_('A2')]]);
  return errors;
}
const ids = (page) => page.evaluate(() => LB_cmd.tabs().map((t) => t.id));
const active = (page) => page.evaluate(() => LB_cmd.tabs().find((t) => t.active).id);
const main = (page) => page.frameLocator('#frame').locator('#here');
const side = (page) => page.frameLocator('#lbSplitFrame').locator('#here');
async function load(page, url) {
  await page.evaluate((u) => LB_go(u), url);
  await expect(main(page)).toBeVisible({ timeout: 8000 });
}
const newTab = (page) => page.locator('#newTab').click();
// two loaded tabs, tab A active; returns [aId, bId]
async function twoTabs(page) {
  await load(page, A);
  await newTab(page);
  await load(page, B);
  await expect(main(page)).toHaveText('B');
  const [a, b] = await ids(page);
  await page.evaluate((id) => LB_cmd.switchTo(id), a);
  await expect(main(page)).toHaveText('A');
  return [a, b];
}
const menu = async (page, tabId, label) => {
  await page.locator(`.tab[data-tab-id="${tabId}"]`).click({ button: 'right' });
  await page.locator('#tabContextMenu button', { hasText: label }).click();
};
async function split(page) {
  const [a, b] = await twoTabs(page);
  await menu(page, b, 'Split with current tab');
  await expect(main(page)).toHaveText('B');
  await expect(side(page)).toHaveText('A');
  return [a, b];
}
const bar = (page) => page.locator('#lbSplitBar [role="separator"]');
const rect = (page, sel) => page.locator(sel).boundingBox();

test('switch off: no menu item, no command, one frame', async ({ page }) => {
  const errors = await setup(page, { on: false });
  const [, b] = await twoTabs(page);
  await page.locator(`.tab[data-tab-id="${b}"]`).click({ button: 'right' });
  await expect(page.locator('#tabContextMenu')).toBeVisible();
  await expect(page.locator('#tabContextMenu button', { hasText: /split/i })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('#url').focus();
  await page.keyboard.press('Control+k');
  await page.locator('#lbCmdIn').fill('split');
  await expect(page.locator('#lbCmd [role="option"] .lb-cmd-l', { hasText: /split/i })).toHaveCount(0);
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('open side by side; the clicked side becomes the active tab and neither page reloads', async ({ page }) => {
  const errors = await setup(page);
  const [a, b] = await twoTabs(page);
  await page.frameLocator('#frame').locator('#in').fill('kept A');
  await menu(page, b, 'Split with current tab');
  await expect(main(page)).toHaveText('B');
  await expect(side(page)).toHaveText('A');
  // the current tab stays on the left, the picked one opens on the right
  expect((await rect(page, '#lbSplitFrame')).x).toBeLessThan((await rect(page, '#frame')).x);
  await expect(page.frameLocator('#lbSplitFrame').locator('#in')).toHaveValue('kept A');
  await expect(page.locator('#url')).toHaveValue(/b\.test/);

  await page.frameLocator('#lbSplitFrame').locator('#here').click();
  await expect.poll(() => active(page)).toBe(a);
  await expect(page.locator('#url')).toHaveValue(/a\.test/);
  await expect(main(page)).toHaveText('A');
  await expect(side(page)).toHaveText('B');
  await expect(page.frameLocator('#frame').locator('#in')).toHaveValue('kept A');
  expect((await rect(page, '#frame')).x).toBeLessThan((await rect(page, '#lbSplitFrame')).x);

  // keyboard focus counts too
  await page.frameLocator('#lbSplitFrame').locator('#in').focus();
  await expect.poll(() => active(page)).toBe(b);
  expect(errors).toEqual([]);
});

test('each side has its own address and history; back follows the focused side; a link clicked in the other side is followed there', async ({ page }) => {
  await setup(page);
  const [a, b] = await split(page);
  await page.frameLocator('#lbSplitFrame').locator('#go').click();
  await expect.poll(() => active(page)).toBe(a);
  await expect(main(page)).toHaveText('A2', { timeout: 8000 });
  await expect(side(page)).toHaveText('B');
  await expect(page.locator('#url')).toHaveValue(/a\.test\/two/);
  await page.locator('#back').click();
  await expect(main(page)).toHaveText('A', { timeout: 8000 });
  await expect(side(page)).toHaveText('B');
  await page.evaluate((id) => LB_cmd.switchTo(id), b);
  await expect(page.locator('#url')).toHaveValue(/b\.test/);
  await expect(side(page)).toHaveText('A');
});

test('divider: arrow keys and dragging, held between 30 and 70 percent', async ({ page }) => {
  await setup(page);
  await split(page);
  await expect(bar(page)).toHaveAttribute('aria-valuenow', '50');
  await bar(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(bar(page)).toHaveAttribute('aria-valuenow', '52');
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight');
  await expect(bar(page)).toHaveAttribute('aria-valuenow', '70');
  await page.keyboard.press('Home');
  await expect(bar(page)).toHaveAttribute('aria-valuenow', '30');
  const view = await rect(page, '.view');
  expect(Math.abs((await rect(page, '#lbSplitFrame')).width - view.width * 0.3)).toBeLessThan(8);
  const box = await bar(page).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40);
  await page.mouse.down();
  await page.mouse.move(view.x + view.width * 0.6, box.y + box.height - 40, { steps: 5 });
  await page.mouse.up();
  await expect(bar(page)).toHaveAttribute('aria-valuenow', '60');
});

test('swap sides, close one side, close a tab, switch to a third tab and back', async ({ page }) => {
  const errors = await setup(page);
  const [a, b] = await split(page);
  await page.getByRole('button', { name: 'Swap sides' }).click();
  expect((await rect(page, '#frame')).x).toBeLessThan((await rect(page, '#lbSplitFrame')).x);
  await expect(main(page)).toHaveText('B');

  // a third tab is shown alone; coming back shows the pair again
  await newTab(page);
  await load(page, C);
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
  await expect(page.locator('#lbSplitBar')).toBeHidden();
  await page.evaluate((id) => LB_cmd.switchTo(id), a);
  await expect(main(page)).toHaveText('A');
  await expect(side(page)).toHaveText('B');

  // closing the left side keeps the right one, both tabs stay
  await page.getByRole('button', { name: 'Close left side' }).click();
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
  await expect(main(page)).toHaveText('A');
  expect(await ids(page)).toHaveLength(3);

  await menu(page, b, 'Split with current tab');
  await expect(side(page)).toHaveText('A');
  await page.locator(`.tab[data-tab-id="${b}"] .tab-close`).click();   // the focused side's tab
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
  await expect(main(page)).toHaveText('A', { timeout: 8000 });
  await expect.poll(() => active(page)).toBe(a);
  expect(errors).toEqual([]);
});

test('closing the other side\'s tab ends the split', async ({ page }) => {
  await setup(page);
  const [a, b] = await split(page);
  await page.locator(`.tab[data-tab-id="${a}"] .tab-close`).click();
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
  await expect(main(page)).toHaveText('B');
  expect(await active(page)).toBe(b);
});

test('the other side is never slept; after a sleep the split comes back and the dropped side offers to load', async ({ page }) => {
  const errors = await setup(page);
  const [a, b] = await split(page);
  expect(await page.evaluate(() => { window.LB_sleep.run(Date.now() + 3600e3, 10); window.LB_sleep.now(); return window.LB_sleep.state().filter((t) => t.sleeping).length; })).toBe(0);
  await expect(side(page)).toHaveText('A');

  await newTab(page);
  await load(page, C);
  expect(await page.evaluate(() => window.LB_sleep.now())).toBe(2);
  await page.evaluate((id) => LB_cmd.switchTo(id), a);
  await expect(main(page)).toHaveText('A', { timeout: 8000 });
  await page.getByRole('button', { name: 'Load this side' }).click();
  await expect.poll(() => active(page)).toBe(b);
  await expect(main(page)).toHaveText('B', { timeout: 8000 });
  await expect(side(page)).toHaveText('A');
  expect(errors).toEqual([]);
});

test('narrow screen: only the active side is shown', async ({ page }) => {
  await setup(page);
  const [a] = await split(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
  await expect(page.locator('#lbSplitBar')).toBeHidden();
  await expect(main(page)).toHaveText('B');
  const view = await rect(page, '.view');
  expect((await rect(page, '#frame')).width).toBeGreaterThan(view.width - 4);
  await page.evaluate((id) => LB_cmd.switchTo(id), a);
  await expect(main(page)).toHaveText('A', { timeout: 8000 });
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(side(page)).toHaveText('B');
});

test('free members see the item with the plan name; it opens Plans', async ({ page }) => {
  await setup(page, { tier: 'ordinal' });
  const [, b] = await twoTabs(page);
  await menu(page, b, 'Split view (Cardinal)');
  await expect.poll(() => page.evaluate(() => LB_cmd.tabs().find((t) => t.active).url)).toBe('limitless://plans');
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
});

test('command bar: split with a tab, swap, close', async ({ page }) => {
  await setup(page);
  await twoTabs(page);
  const run = async (label) => {
    await page.locator('#url').focus();
    await page.keyboard.press('Control+k');
    await page.locator('#lbCmdIn').fill(label);
    await page.keyboard.press('Enter');
  };
  await run('Split with');
  await expect(side(page)).toHaveText('A');
  await expect(main(page)).toHaveText('B');
  await run('Swap split sides');
  expect((await rect(page, '#frame')).x).toBeLessThan((await rect(page, '#lbSplitFrame')).x);
  await run('Close split view');
  await expect(page.locator('#lbSplitFrame')).toHaveCount(0);
});

test('a live connection stays with the page that opened it', async ({ page }) => {
  await setup(page);
  const [a] = await split(page);   // B focused, A at the side
  // the other side asks for a stream: the answer must reach it, not the focused page
  const got = async (sel) => (await (await page.locator(sel).elementHandle()).contentFrame()).evaluate(() => window.__msgs || []);
  for (const sel of ['#frame', '#lbSplitFrame']) await (await (await page.locator(sel).elementHandle()).contentFrame()).evaluate(() => { window.__msgs = []; addEventListener('message', (e) => e.data && /^stream/.test(e.data.t) && window.__msgs.push(e.data.i)); });
  await page.evaluate((u) => __respond(u, { status: 200, headers: { 'content-type': 'text/plain' }, body: 'x' }), 'https://a.test/s');
  await (await (await page.locator('#lbSplitFrame').elementHandle()).contentFrame()).evaluate(() => window.top.postMessage({ t: 'stream', i: 991, url: 'https://a.test/s', opts: {} }, '*'));
  await expect.poll(() => got('#lbSplitFrame')).toContain(991);
  expect(await got('#frame')).not.toContain(991);
  expect(await active(page)).not.toBe(a);
});

test('per-site isolation on: the two sides cannot reach each other', async ({ page }) => {
  await setup(page, { sites: true });
  await split(page);
  const frameOf = async (sel) => (await page.locator(sel).elementHandle()).contentFrame();
  const l = await frameOf('#lbSplitFrame'), r = await frameOf('#frame');
  const host = async (sel) => (await page.locator(sel).elementHandle()).contentFrame().then((f) => f.evaluate(() => location.host));
  expect(await host('#lbSplitFrame')).not.toBe(await host('#frame'));
  await l.evaluate(() => { document.body.appendChild(document.createElement('iframe')).contentWindow.localStorage.setItem('mine', 'A'); });
  const tried = await r.evaluate(() => {
    const t = (fn) => { try { return fn(); } catch (_) { return 'blocked'; } };
    const others = [];
    for (let i = 0; i < parent.parent.length; i++) others.push(i);
    const reach = [];
    const walk = (w) => { for (let i = 0; i < w.length; i++) { const c = w[i]; if (c !== window) reach.push(t(() => c.document.querySelector('#here')?.textContent || '')); walk(c); } };
    walk(window.top);
    return { reach, store: document.body.appendChild(document.createElement('iframe')).contentWindow.localStorage.getItem('mine') };
  });
  expect(tried.reach.length).toBeGreaterThan(0);
  expect(tried.reach).not.toContain('A');
  expect(tried.store).toBe(null);
});
