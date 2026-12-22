// @ts-check
// SY-1 sync (docs/2.0/specs/14-sync-and-saves.md; features.sync, LB_FEATURE_SYNC). The gate is mocked at /_lb/*: one store
// shared by two browser contexts, standing in for two devices of one member.
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');

function gate() {
  const g = { items: new Map(), seq: 0, puts: [], calls: [], status: 0 };
  g.seed = (key, value, deviceId = 'seed') => g.items.set(key, { key, value: JSON.stringify(value), updatedAt: ++g.seq, deviceId });
  g.value = (key) => JSON.parse(g.items.get(key).value);
  g.attach = async (context, who) => {
    await context.route('**/_lb/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ membership: 'on', name: 'Sam', number: who.number, tier: 'cardinal', standing: 'good', receipts: [], plan: { tier: 'cardinal', limits: {}, catalog: {} }, sync: who.sync }) }));
    await context.route('**/_lb/sync*', async (r) => {
      const req = r.request(), method = req.method(), url = new URL(req.url());
      g.calls.push(method);
      const send = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (g.status) return send(g.status, { error: g.status === 409 ? 'over_limit' : 'paid_only' });
      if (method === 'DELETE') { g.items.clear(); return send(200, { ok: true }); }
      if (method === 'PUT') {
        const b = req.postDataJSON(); g.puts.push(b);
        for (const it of b.items) g.items.set(it.key, { key: it.key, value: it.value, updatedAt: ++g.seq, deviceId: b.deviceId });
        return send(200, { ok: true, since: g.seq });
      }
      const since = Number(url.searchParams.get('since') || 0);
      return send(200, { items: [...g.items.values()].filter((x) => x.updatedAt > since), since: g.seq });
    });
  };
  return g;
}
const member = () => ({ number: '0102', sync: { allowed: true } });

async function device(browser, g, { who = member(), on = true, local = {}, features = {} } = {}) {
  const context = await browser.newContext();
  await g.attach(context, who);
  const page = await context.newPage();
  // Seed once, under this device's instance prefix (the app namespaces its storage).
  const errors = await boot(page, {
    features: { ...LEGACY_FEATURES, sync: on, ...features }, arg: local,
    init: (vals) => {
      if (window !== window.top || sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('limitless:inst:v1', 'gi_test');
      localStorage.setItem('limitless:tour:v1', 'done');   // the member tour would sit on top of Settings
      for (const [k, v] of Object.entries(vals)) localStorage.setItem((k === 'limitless:theme:v1' || k === 'limitless:tablayout:v1' ? '' : 'gi_test:') + k, typeof v === 'string' ? v : JSON.stringify(v));
    },
  });
  await page.waitForFunction(() => !!window.LB_member);
  await page.addLocatorHandler(page.locator('#lbRelayNo'), (b) => b.click());   // no relay here: its notice can open at any time
  return { page, context, errors, who };
}
const section = async (page) => {
  await page.evaluate(() => window.LB_go('limitless://settings'));
  await page.locator('.settings-nav-item[data-section="sync"]').click();
};
const turnOn = async (page) => { await section(page); await page.locator('#lbSyncOn').click(); };
const isOn = (page) => expect(page.locator('#lbSyncState')).toContainText('Sync is on');
const pull = (page) => page.evaluate(() => window.LB_sync.run(true));
const get = (page, key) => page.evaluate((k) => localStorage.getItem('gi_test:' + k), key);
const FAV = 'limitless:favorites:v1', BM = 'limitless:bookmarks:v1';
const fav = (n) => ({ name: n, url: `https://${n}.example/` });
// The app's own add-favourite dialog.
const addFavourite = async (page, n) => {
  await page.evaluate(() => window.LB_go('limitless://newtab'));
  await page.locator('#ntFavAddBtn').click();
  await page.locator('#favoriteUrlInput').fill(`https://${n}.example/`);
  await page.locator('#favoriteNameInput').fill(n);
  await page.locator('#addFavoriteSave').click();
};
const favNames = (page) => page.locator('.nt-fav-title', { hasNotText: 'Add' });

test('switch off: no Sync section and no sync request', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { on: false, local: { 'limitless:sync:v1': { on: true, who: '0102', base: {} } } });
  await a.page.evaluate(() => window.LB_go('limitless://settings'));
  await expect(a.page.locator('.settings-nav-item[data-section="sync"]')).toHaveCount(0);
  await addFavourite(a.page, 'one');
  await a.page.waitForTimeout(6000);
  expect(g.calls).toEqual([]);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('a bookmark name is text, not markup (page titles become bookmark names)', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { on: false, local: { [BM]: [{ name: '<img src=x onerror="window.__xss=1">', url: 'https://b.example/' }] } });
  await expect(a.page.locator('.bookmark span').first()).toHaveText('<img src=x onerror="window.__xss=1">');
  expect(await a.page.evaluate(() => window.__xss)).toBeUndefined();
  await a.context.close();
});

test('switch on but not opted in: nothing is requested; plans without sync see one line', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await addFavourite(a.page, 'one');
  await a.page.waitForTimeout(6000);
  await section(a.page);
  await expect(a.page.locator('#lbSyncState')).toHaveText('Sync is off on this device.');
  expect(g.calls).toEqual([]);
  const b = await device(browser, g, { who: { number: '0103', sync: { allowed: false } } });
  await section(b.page);
  await expect(b.page.locator('#lbSyncPage')).toContainText('Sync starts at Cardinal.');
  await expect(b.page.locator('#lbSyncOn')).toHaveCount(0);
  expect(g.calls).toEqual([]);
  await a.context.close(); await b.context.close();
});

test('a favourite added on one device appears on the other after a pull, with no echo push', async ({ browser }) => {
  const g = gate(), a = await device(browser, g), b = await device(browser, g);
  await turnOn(a.page); await isOn(a.page);
  await turnOn(b.page); await isOn(b.page);
  await addFavourite(a.page, 'alpha');
  await expect.poll(() => g.items.has('favourites'), { timeout: 15000 }).toBe(true);
  expect(g.puts.at(-1).items.map((i) => i.key)).toEqual(['favourites']);   // only what changed
  const puts = g.puts.length;
  await b.page.evaluate(() => window.LB_go('limitless://newtab'));
  await pull(b.page);
  await expect(favNames(b.page)).toHaveText(['alpha']);
  await b.page.waitForTimeout(6000);
  expect(g.puts.length).toBe(puts);
  expect(a.errors.concat(b.errors)).toEqual([]);
  await a.context.close(); await b.context.close();
});

test('pulled settings, theme, tab layout, search engine and ad block rules apply without a reload', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await turnOn(a.page); await isOn(a.page);
  g.seed('settings', { clock: false, adblock: false, shortcuts: false, clock24: true, language: 'fr' });
  g.seed('theme', { theme: 'retro', mode: 'dark', mark: 'lens' });
  g.seed('tabLayout', 'side');
  g.seed('searchEngine', { engine: 'bing', name: null, url: null });
  g.seed('adblockAllow', ['site.example']);
  g.seed('adblockFilters', '||ads.example^');
  const puts = g.puts.length;
  await pull(a.page);
  await expect(a.page.locator('html')).toHaveAttribute('data-lb-theme', 'retro');
  await expect(a.page.locator('html')).toHaveAttribute('data-lb-tabs', 'side');
  await expect(a.page.locator('#settingsClockSwitch')).not.toHaveClass(/\bon\b/);
  expect(await get(a.page, 'limitless:block:v1')).toBe('false');
  expect(await get(a.page, 'limitless:shortcutsEnabled')).toBe('0');
  expect(await get(a.page, 'limitless:engine:v1')).toBe('bing');
  expect(await get(a.page, 'limitless:adblock:allowlist:v1')).toBe('["site.example"]');
  expect(await get(a.page, 'limitless:custom-filters:v1')).toBe('||ads.example^');
  await a.page.waitForTimeout(6000);
  expect(g.puts.length).toBe(puts);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

for (const choice of ['device', 'server']) {
  test(`first sync with values on both sides asks once: ${choice}`, async ({ browser }) => {
    const g = gate();
    g.seed('favourites', [fav('cloud')]);
    g.seed('adblockAllow', ['cloud.example']);
    const a = await device(browser, g, { local: { [FAV]: [fav('local')], [BM]: [fav('mine')] } });
    await turnOn(a.page);
    await expect(a.page.locator('#lbSyncPage')).toContainText("Use this device's settings or your synced ones?");
    expect(await get(a.page, FAV)).toContain('local');
    expect(g.puts).toEqual([]);
    await a.page.locator(choice === 'device' ? '#lbSyncDevice' : '#lbSyncServer').click();
    await isOn(a.page);
    expect(await get(a.page, 'limitless:adblock:allowlist:v1')).toContain('cloud.example');   // nothing local to lose
    if (choice === 'device') {
      expect(await get(a.page, FAV)).toContain('local');
      await expect.poll(() => g.value('favourites')[0].name).toBe('local');
      expect(g.value('bookmarks')[0].name).toBe('mine');
    } else {
      expect(await get(a.page, FAV)).toContain('cloud');
      await a.page.waitForTimeout(6000);
      expect(g.puts).toEqual([]);
    }
    await a.context.close();
  });
}

test('a different GLL ID on this device: sync turns off and nothing goes to the new account without the question', async ({ browser }) => {
  const g = gate(), who = member(), a = await device(browser, g, { who, local: { [FAV]: [fav('first')] } });
  await turnOn(a.page); await isOn(a.page);
  await expect.poll(() => g.items.has('favourites')).toBe(true);
  g.items.clear(); g.puts.length = 0;
  who.number = '0200';
  await addFavourite(a.page, 'second');
  await a.page.waitForTimeout(6000);   // the push asks who is signed in first
  expect(g.puts).toEqual([]);
  await section(a.page);
  await expect(a.page.locator('#lbSyncMsg')).toContainText('different account');
  await a.page.locator('#lbSyncOn').click();
  await expect(a.page.locator('#lbSyncPage')).toContainText("Use this device's settings or your synced ones?");
  expect(g.puts).toEqual([]);
  await a.context.close();
});

test('bad pulled values are skipped whole; synced names are shown as text', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { local: { [FAV]: [fav('keep')] } });
  await turnOn(a.page); await isOn(a.page);
  g.seed('favourites', [fav('ok'), { name: 'x', url: 'javascript:alert(1)' }]);
  g.items.set('theme', { key: 'theme', value: '{not json', updatedAt: ++g.seq, deviceId: 'seed' });
  g.seed('settings', { clock: 'no' });
  g.seed('bookmarks', [{ name: '<img src=x onerror="window.__xss=1">', url: 'https://b.example/' }]);
  g.seed('searchEngine', { engine: 'custom', name: '<img src=x onerror="window.__xss=2">', url: 'https://s.example/?q={q}&<img src=x onerror="window.__xss=3">' });
  g.seed('nonsense', 1);
  await pull(a.page);
  await section(a.page);
  await a.page.locator('.settings-nav-item[data-section="search"]').click();
  await expect(a.page.locator('#settingsEngineRows .engine-name').last()).toHaveText('<img src=x onerror="window.__xss=2">');
  await a.page.waitForTimeout(500);
  expect(await get(a.page, FAV)).toContain('keep');
  expect(await get(a.page, FAV)).not.toContain('ok.example');
  expect(await get(a.page, 'limitless:showclock:v1')).toBeNull();
  expect(await a.page.locator('.bookmark span').first().textContent()).toContain('<img');
  expect(await a.page.evaluate(() => window.__xss)).toBeUndefined();
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('delete asks once, removes the synced data and turns sync off', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { local: { [FAV]: [fav('one')] } });
  await turnOn(a.page); await isOn(a.page);
  await a.page.locator('#lbSyncDelete').click();
  expect(g.calls).not.toContain('DELETE');
  await a.page.locator('#lbSyncDeleteGo').click();
  await expect(a.page.locator('#lbSyncState')).toHaveText('Sync is off on this device.');
  expect(g.items.size).toBe(0);
  const calls = g.calls.length;
  await addFavourite(a.page, 'two');
  await a.page.waitForTimeout(6000);
  expect(g.calls.length).toBe(calls);
  await a.context.close();
});

test('a member whose plan lapsed can still delete what was synced', async ({ browser }) => {
  const g = gate(), who = member(), a = await device(browser, g, { who, local: { [FAV]: [fav('one')] } });
  await turnOn(a.page); await isOn(a.page);
  await expect.poll(() => g.items.size).toBeGreaterThan(0);
  who.sync.allowed = false;
  await a.page.reload();
  await a.page.waitForFunction(() => !!window.LB_member);
  await section(a.page);
  await expect(a.page.locator('#lbSyncPage')).toContainText('Sync starts at Cardinal.');
  await a.page.locator('#lbSyncDelete').click();
  await a.page.locator('#lbSyncDeleteGo').click();
  await expect(a.page.locator('#lbSyncMsg')).toHaveText('Your synced data was deleted.');
  expect(g.items.size).toBe(0);
  await a.context.close();
});

test('excluded data never appears in a push', async ({ browser }) => {
  const secret = 'SECRETVALUE';
  const local = { [FAV]: [fav('one')] };
  for (const k of ['limitless:tabs:v1', 'limitless:cookies:v1', 'limitless:wisp:v1', 'limitless:datasaver:v1', 'limitless:gamemode:v1', 'limitless:devmode:v1', 'limitless:recent', 'limitless:history:v1', 'limitless:receipt:v1', 'limitless:newtab-wallpaper:v1', 'limitless:fontsize:v1']) local[k] = secret;
  const g = gate(), a = await device(browser, g, { local });
  await turnOn(a.page); await isOn(a.page);
  await expect.poll(() => g.puts.length).toBeGreaterThan(0);
  const allowed = ['favourites', 'bookmarks', 'searchEngine', 'theme', 'tabLayout', 'adblockAllow', 'adblockFilters', 'settings'];
  for (const p of g.puts) for (const it of p.items) expect(allowed).toContain(it.key);
  expect(JSON.stringify(g.puts)).not.toContain(secret);
  expect(JSON.stringify(g.puts)).not.toContain('gi_test');
  await a.context.close();
});

test('404 hides the section; 409 gets a plain line', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { local: { [FAV]: [fav('one')] } });
  await turnOn(a.page); await isOn(a.page);
  g.status = 409;
  await addFavourite(a.page, 'two');
  await section(a.page);
  await expect(a.page.locator('#lbSyncMsg')).toContainText('Too much to sync', { timeout: 15000 });
  g.status = 404;
  await pull(a.page);
  await expect(a.page.locator('.settings-nav-item[data-section="sync"]')).toBeHidden();
  await a.context.close();
});

test('workspaces sync names and addresses only; a pulled value never touches the open tabs', async ({ browser }) => {
  const WS = 'limitless:workspaces:v1';
  const tab = (u) => ({ title: u, url: `https://${u}.example/`, history: ['https://secret.example/', `https://${u}.example/`], historyIndex: 1 });
  const g = gate(), a = await device(browser, g, { features: { workspaces: true }, local: { [WS]: { list: [{ id: 'w1', name: 'Main', tabs: [], active: 0 }, { id: 'wg', name: 'Games', tabs: [tab('game')], active: 0 }] } } });
  await turnOn(a.page); await isOn(a.page);
  await expect.poll(() => g.items.has('workspaces'), { timeout: 15000 }).toBe(true);
  expect(g.items.get('workspaces').value).toContain('game.example');
  expect(g.items.get('workspaces').value).not.toContain('secret.example');
  await expect(a.page.locator('#lbSyncPage')).toContainText('Workspaces sync too');
  const open = () => a.page.evaluate(() => LB_cmd.tabs().map((t) => t.url));
  const before = await open();
  g.seed('workspaces', { list: [{ id: 'w1', name: 'Renamed', tabs: [{ title: 'x', url: 'https://far.example/' }] }, { id: 'wz', name: 'bad', tabs: [{ url: 'javascript:alert(1)' }] }] });
  await pull(a.page);
  expect(await open()).toEqual(before);
  const names = await a.page.evaluate(() => LB_ws.list().map((w) => w.name + ':' + w.count));
  expect(names[0]).toMatch(/^Renamed:/);
  expect(await get(a.page, WS)).not.toContain('javascript:');
  g.items.set('workspaces', { key: 'workspaces', value: null, updatedAt: ++g.seq, deviceId: 'seed' });   // deleted elsewhere
  await pull(a.page);
  expect(JSON.parse(await get(a.page, WS)).list.length).toBeGreaterThan(0);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

