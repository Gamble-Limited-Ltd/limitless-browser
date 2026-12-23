const { test, expect } = require('@playwright/test');
const { boot, menuItem, LEGACY_FEATURES } = require('./helpers');

// BF-5 private tabs (features.privateTabs): a second window that keeps nothing on the device.

const STUB = `
  window.__net = { log: [], script: {} };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      window.__net.log.push({ url, cookie: (o && o.headers && (o.headers.Cookie || o.headers.cookie)) || '' });
      const r = window.__net.script[url] || { status: 404, headers: {}, body: 'nope' };
      const bytes = new TextEncoder().encode(r.body);
      return { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
`;
const ON = { ...LEGACY_FEATURES, privateTabs: true, frameNet: true };
const html = (title, script = '') => `<html><head><title>${title}</title></head><body><p>${title}</p><a id="l" href="https://private.test/two" target="_blank">two</a><script>${script}</script></body></html>`;

// Everything a proxied page can keep: cookie, both storages, IndexedDB, Cache Storage, a child frame, a worker.
const KEEP = `
  document.cookie = 'js=secret-js; path=/';
  localStorage.setItem('mk', 'secret-ls'); sessionStorage.setItem('mk', 'secret-ss');
  window.__idb = new Promise(function (ok) { try { var q = indexedDB.open('secret-idb'); q.onsuccess = function () { ok('open'); }; q.onerror = function () { ok('refused'); }; } catch (e) { ok('refused'); } });
  var f = document.createElement('iframe'); document.body.appendChild(f);
  f.contentWindow.localStorage.setItem('child', 'secret-child');
  window.__child = new Promise(function (ok) { var q = f.contentWindow.indexedDB.open('secret-child-idb'); q.onsuccess = function () { ok('open'); }; q.onerror = function () { ok('refused'); }; });
  window.__wk = new Promise(function (ok) {
    var w = new Worker(URL.createObjectURL(new Blob(["try{var q=indexedDB.open('secret-worker-idb');q.onsuccess=function(){postMessage('open')};q.onerror=function(){postMessage('refused')}}catch(e){postMessage('refused')}"], { type: 'application/javascript' })));
    w.onmessage = function (e) { ok(e.data); };
  });
`;

async function serve(p) {
  await p.evaluate(STUB);
  await p.evaluate(([one, two, sub]) => {
    const H = { 'content-type': 'text/html' };
    __net.script['https://private.test/'] = { headers: { ...H, 'set-cookie': 'srv=secret-srv; Path=/' }, body: one };
    __net.script['https://private.test/two'] = { headers: H, body: two };
    __net.script['https://private.test/sub'] = { headers: { 'content-type': 'text/plain' }, body: sub };
  }, [html('one', KEEP), html('two'), 'ok']);
}
function frameWith(p, title) {
  return Promise.all(p.frames().filter((f) => /^blob:|\/view\/frame\.html/.test(f.url())).map((f) => f.title().then((t) => (t === title ? f : null), () => null))).then((l) => l.find(Boolean) || null);
}
async function frameOf(p, title) { await expect.poll(() => frameWith(p, title), { timeout: 20000 }).toBeTruthy(); return frameWith(p, title); }
async function visit(p, url, title) { await p.evaluate((u) => LB_go(u), url); return frameOf(p, title); }
async function openPrivate(page) {
  const [priv] = await Promise.all([page.context().waitForEvent('page'), page.evaluate(() => window.LB_newPrivateTab())]);
  await priv.waitForFunction(() => window.LB_access === 'ok' && window.LB_net && window.LB_net.curl, null, { timeout: 30000 });
  await expect(priv.locator('#url')).toBeVisible();
  await priv.waitForTimeout(1500);   // init() finishes building the first tab
  await serve(priv);
  return priv;
}

/** Every localStorage pair and every IndexedDB record of the origin, as one string. */
const dump = (p) => p.evaluate(async () => {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out.push(k + '=' + localStorage.getItem(k)); }
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((ok, no) => { const q = indexedDB.open(name); q.onsuccess = () => ok(q.result); q.onerror = no; });
    out.push('db:' + name);
    for (const s of db.objectStoreNames) {
      const rows = await new Promise((ok) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => ok(q.result); });
      for (const r of rows) out.push(name + '/' + s + ':' + JSON.stringify(r));
    }
    db.close();
  }
  for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push('cache:' + n + ':' + r.url);
  return out.sort().join('\n');
});

test('nothing from a private tab reaches the device, and cookies never cross either way', async ({ page }) => {
  await boot(page, { features: ON });
  await serve(page);
  // a normal-tab login
  await page.evaluate(() => { __net.script['https://private.test/login'] = { headers: { 'content-type': 'text/html', 'set-cookie': 'normal=N1; Path=/' }, body: '<title>login</title>' }; });
  await visit(page, 'https://private.test/login', 'login');
  await page.waitForTimeout(7000);   // let the normal tab's own debounced saves land
  const before = await dump(page);

  const priv = await openPrivate(page);
  const f = await visit(priv, 'https://private.test/', 'one');
  expect(await f.evaluate(() => Promise.all([window.__idb, window.__child, window.__wk]))).toEqual(['refused', 'refused', 'refused']);
  await f.evaluate(() => fetch('https://private.test/sub').then((r) => r.text()));
  const log = await priv.evaluate(() => __net.log);
  expect(log.filter((e) => e.cookie.includes('normal='))).toEqual([]);                 // the normal login is not sent
  expect(log.find((e) => e.url.endsWith('/sub')).cookie).toContain('srv=secret-srv');  // the subresource uses the private jar
  expect(log.find((e) => e.url.endsWith('/sub')).cookie).toContain('js=secret-js');
  await priv.waitForTimeout(1500);   // saves are debounced

  const after = await dump(page);
  expect(after).not.toContain('secret-');
  expect(after).not.toContain('private.test/two');
  expect(after).toBe(before);   // not one stored byte changed

  // the normal tab never sees the private cookies
  await page.evaluate(() => { __net.log = []; });
  await visit(page, 'https://private.test/two', 'two');
  const seen = (await page.evaluate(() => __net.log)).map((e) => e.cookie).join(' ');
  expect(seen).toContain('normal=N1');
  expect(seen).not.toContain('secret-');
});

test('the private window is marked, has no history, keeps popups private, and is wiped on last close', async ({ page }) => {
  await boot(page, { features: ON });
  await serve(page);
  const priv = await openPrivate(page);
  await expect(priv.locator('#lbPrivChip summary')).toHaveText('Private');
  await expect(priv.locator('#lbPrivChip p')).toContainText('school or network can still see traffic');
  await expect(page.locator('#lbPrivChip')).toHaveCount(0);
  expect(await priv.evaluate(() => [window.opener, window.LB_features.sw, window.LB_features.noDirect, 'serviceWorker' in navigator])).toEqual([null, false, true, false]);

  const f = await visit(priv, 'https://private.test/', 'one');
  await f.evaluate(() => document.getElementById('l').click());   // target=_blank
  await frameOf(priv, 'two');
  expect(await priv.evaluate(() => window.LB_PRIVATE)).toBe(true);
  // a second "new private tab" lands in the same window and shares its jar
  const pages = page.context().pages().length;
  const tabs = await priv.locator('.tab').count();
  await page.evaluate(() => window.LB_newPrivateTab());
  await expect(priv.locator('.tab')).toHaveCount(tabs + 1);
  expect(page.context().pages().length).toBe(pages);
  expect(await dump(page)).not.toContain('private.test');

  // closing the last tab closes the window; the next one starts empty
  await expect.poll(async () => { if (!priv.isClosed()) await priv.evaluate(() => { const b = document.querySelector('.tab .tab-close'); if (b) b.click(); }).catch(() => {}); return priv.isClosed(); }, { timeout: 15000 }).toBe(true);
  const again = await openPrivate(page);
  await visit(again, 'https://private.test/two', 'two');
  expect((await again.evaluate(() => __net.log)).map((e) => e.cookie).join('')).toBe('');

  // reloading Limitless ends the private tabs and restores none
  await page.reload();
  await expect.poll(() => again.isClosed(), { timeout: 15000 }).toBe(true);
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  expect(await dump(page)).not.toContain('private.test/two');
});

test('a private tab sends nothing about its sites', async ({ page }) => {
  await boot(page, { features: ON });
  const priv = await openPrivate(page);
  const sent = [];
  page.context().on('request', (r) => { if (r.method() !== 'GET' && /\/_lb\/(autoreport|report|perf|warm)/.test(r.url())) sent.push(r.url()); });
  expect(await priv.evaluate(() => ['autoReports', 'perf', 'slowReport', 'siteReport', 'warmSites'].filter((k) => window.LB_features[k] !== false))).toEqual([]);
  // even if something switches a reporter back on later
  await priv.evaluate(() => { window.LB_features.autoReports = true; window.LB_member = { membership: 'on' }; window.LB_autoReport('page_crash', 'private.test'); });
  await priv.waitForTimeout(500);
  expect(sent).toEqual([]);
});

test('menu item opens it when the switch is on', async ({ page }) => {
  await boot(page, { features: ON });
  const [priv] = await Promise.all([page.context().waitForEvent('page'), menuItem(page, 'private')]);
  await expect(priv.locator('#lbPrivChip')).toBeVisible({ timeout: 30000 });
});

test('switch off: no menu item, no window, nothing marked', async ({ page }) => {
  await boot(page);
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu .lb-mi[data-id="private"]')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+N');
  expect(await page.evaluate(() => [window.LB_newPrivateTab(), !!window.LB_PRIVATE, window.LB_features.privateTabs])).toEqual([false, false, false]);
  expect(page.context().pages().length).toBe(1);
});
