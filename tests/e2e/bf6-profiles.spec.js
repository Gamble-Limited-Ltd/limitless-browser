// BF-6 profiles (features.profiles, off by default; docs/2.0/specs/12-browser-features.md).
const { test, expect } = require('@playwright/test');
const { boot, isolate, menuItem, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const O = 'https://pf.test';
const ON = { ...LEGACY_FEATURES, profiles: true };
const done = () => localStorage.setItem('limitless:tour:v1', 'done');

async function ready(page) {
  await page.addLocatorHandler(page.locator('#lbRelayNo'), (no) => no.click());
  await page.waitForFunction(() => window.LB_profiles && window.LB_access === 'ok' && window.LB_net && window.LB_net.curl, null, { timeout: 30000 });
  await page.evaluate(() => window.LB_featuresReady);
  await expect(page.locator('#url')).toBeVisible();
  await page.waitForTimeout(800);   // init() finishes building the first tab
  await page.evaluate(SETUP);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>Site</title></head><body><h1>site</h1></body></html>' });
  }, O);
}
async function setup(page, { features = ON, init = done } = {}) {
  const errors = await boot(page, { features, init, tourTimeout: 1000 });
  await ready(page);
  return errors;
}
async function reloaded(page, act) {
  await Promise.all([page.waitForEvent('load'), act()]);
  await ready(page);
}
const member = (page, profiles) => page.evaluate((profiles) => {
  window.LB_member = { membership: 'on', name: 'Sam', number: '0102', tier: 'cardinal', standing: 'good', receipts: [], plan: { tier: 'cardinal', limits: profiles === undefined ? {} : { profiles }, catalog: {} } };
  document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member }));
}, profiles);
const create = (page, name) => page.evaluate((n) => LB_profiles.create(n, 1), name);
const go = (page, id) => reloaded(page, () => page.evaluate((i) => LB_profiles.go(i), id));
const current = (page) => page.evaluate(() => window.LB_profile);
const keys = (page) => page.evaluate(() => Object.keys(localStorage).sort());

async function site(page) {
  await page.evaluate((u) => LB_go(u), O + '/');
  await expect(page.frameLocator('#frame').locator('h1')).toHaveText('site', { timeout: 15000 });
  return page.frames().find((f) => f !== page.mainFrame() && /^blob:|\/view\/frame\.html/.test(f.url()));
}
// Everything a site can keep, written from inside the page.
const keep = (frame, who) => frame.evaluate(async (who) => {
  document.cookie = 'c_' + who + '=1; path=/; max-age=3600';
  localStorage.setItem('k_' + who, who);
  sessionStorage.setItem('s_' + who, who);
  await new Promise((ok) => { const q = indexedDB.open('db_' + who); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => { q.result.close(); ok(); }; q.onerror = () => ok(); });
}, who);
const seen = (frame) => frame.evaluate(async () => ({
  cookie: document.cookie,
  local: Object.keys({ ...{} }).concat([localStorage.getItem('k_one'), localStorage.getItem('k_two')]),
  session: [sessionStorage.getItem('s_one'), sessionStorage.getItem('s_two')],
  dbs: (await indexedDB.databases()).map((d) => d.name).filter((n) => /db_(one|two)/.test(n)),
}));
const favs = (page) => page.evaluate(() => JSON.parse(LB_ls.getItem('limitless:favorites:v1') || '[]').map((f) => f.name));
const addFav = (page, name) => page.evaluate((n) => LB_ls.setItem('limitless:favorites:v1', JSON.stringify([{ name: n, url: 'https://' + n + '.test/' }])), name);
const visits = (page) => page.evaluate(() => LB_cmd.recent().map((p) => p.url));

/** Every store of the origin, as one string per entry. */
const dump = (page) => page.evaluate(async () => {
  const out = [];
  for (const [kind, s] of [['ls', localStorage], ['ss', sessionStorage]]) for (let i = 0; i < s.length; i++) out.push(kind + ':' + s.key(i) + '=' + s.getItem(s.key(i)));
  for (const { name } of await indexedDB.databases()) out.push('db:' + name);
  for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push('cache:' + n + ':' + r.url);
  return out.sort();
});

test('switch off: no profile row, no profile keys, today\'s names', async ({ page }) => {
  const errors = await setup(page, { features: LEGACY_FEATURES });
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu [data-id="profile"]')).toHaveCount(0);
  await keep(await site(page), 'one');
  await page.waitForTimeout(700);
  expect((await dump(page)).filter((k) => /limitless:profile|\.p\d|_p\d_|:p\d/.test(k))).toEqual([]);
  expect(errors).toEqual([]);
});

test('the first profile reads the old keys; a second one keeps its own cookies, favourites, site data and history', async ({ page }) => {
  // data written by an app without profiles
  await page.addInitScript((o) => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    localStorage.setItem('limitless:inst:v1', 'gi_old');
    localStorage.setItem('gi_old:limitless:favorites:v1', JSON.stringify([{ name: 'oldfav', url: 'https://oldfav.test/' }]));
    localStorage.setItem('limitless:cookies:v1', JSON.stringify([{ n: 'old', v: '1', d: 'pf.test', ho: true, p: '/', exp: Date.now() + 36e5 }]));
    localStorage.setItem('limitless:pagels:v1', JSON.stringify({ [o]: { was: 'here' } }));
    localStorage.setItem('_s_' + o + '_k_one', 'from-before');
  }, O);
  const errors = await setup(page);
  expect(await favs(page)).toEqual(['oldfav']);
  let frame = await site(page);
  expect(await frame.evaluate(() => [document.cookie, localStorage.getItem('k_one')])).toEqual(['old=1', 'from-before']);
  await keep(frame, 'one');
  await page.waitForTimeout(700);

  await member(page, 3);
  expect(await create(page, 'School')).toBe(2);
  await go(page, 2);
  expect(await current(page)).toBe(2);
  expect(await favs(page)).toEqual([]);
  expect(await visits(page)).not.toContain(O + '/');
  frame = await site(page);
  expect(await seen(frame)).toEqual({ cookie: '', local: [null, null], session: [null, null], dbs: [] });
  await keep(frame, 'two');
  await addFav(page, 'school');
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k === 'limitless:cookies:v1:p2').length)).toBe(1);

  await page.reload(); await ready(page);
  expect(await current(page), 'a reload stays in the profile').toBe(2);
  expect(await favs(page)).toEqual(['school']);

  await go(page, 1);
  expect(await favs(page)).toEqual(['oldfav']);
  expect(await visits(page)).toContain(O + '/');
  const s = await seen(await site(page));
  expect(s.cookie).toBe('old=1; c_one=1');
  expect(s.local).toEqual(['one', null]);
  expect(s.session).toEqual(['one', null]);
  expect(s.dbs.join()).not.toContain('db_two');
  expect(errors).toEqual([]);
});

test('two windows in two profiles do not mix: cookies, site data, storage events, channels, sync, what is sent', async ({ page }) => {
  const errors = await setup(page, { features: { ...ON, sync: true, warm: false } });   // warm: its cookieless HEAD would count as the page's request
  await member(page, 3);
  await create(page, 'School');
  const b = await page.context().newPage();
  await b.addInitScript(done);
  await b.goto('/index.html'); await ready(b);
  await go(b, 2);
  expect([await current(page), await current(b)]).toEqual([1, 2]);

  const fa = await site(page), fb = await site(b);
  for (const f of [fa, fb]) await f.evaluate(() => {
    window.__got = [];
    addEventListener('storage', (e) => __got.push(String(e.key)));
    window.__ch = new BroadcastChannel('c'); __ch.onmessage = (e) => __got.push('msg:' + e.data);
  });
  await keep(fa, 'one');
  await keep(fb, 'two');
  // neither page can read a profile name through its own storage
  for (const f of [fa, fb]) expect(await f.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, window.name]))).not.toContain('School');
  // the second profile's workers and about:blank children are kept apart too
  const inner = await fb.evaluate(async () => {
    const code = "var q=indexedDB.open('wk');q.onsuccess=function(){caches.open('wkc').then(function(){return indexedDB.databases()}).then(function(l){postMessage(l.map(function(d){return d.name}))})}";
    const w = new Worker(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
    const names = await new Promise((ok) => { w.onmessage = (e) => ok(e.data); });
    const f = document.createElement('iframe'); document.body.appendChild(f);
    return { names, child: f.contentWindow.localStorage.getItem('k_two') };
  });
  expect(inner.child).toBe('two');
  expect(inner.names.sort()).toEqual(['db_two', 'wk']);
  const all = await page.evaluate(async () => ({ dbs: (await indexedDB.databases()).map((d) => d.name), caches: await caches.keys() }));
  expect(all.dbs.filter((n) => /wk/.test(n))).toEqual(['_p2_s_https://pf.test_wk']);
  expect(all.caches.filter((n) => /wkc/.test(n))).toEqual(['_p2_s_https://pf.test_wkc']);
  await fa.evaluate(() => __ch.postMessage('from-one'));
  await fb.evaluate(() => __ch.postMessage('from-two'));
  await page.waitForTimeout(900);
  const [a, c] = [await seen(fa), await seen(fb)];
  expect([a.cookie, c.cookie]).toEqual(['c_one=1', 'c_two=1']);
  expect([a.local, c.local]).toEqual([['one', null], [null, 'two']]);
  expect([a.dbs, c.dbs].map((d) => d.join().replace(/^.*(db_(one|two))$/, '$1'))).toEqual(['db_one', 'db_two']);
  const got = await Promise.all([fa, fb].map((f) => f.evaluate(() => __got)));
  expect(got[0].join()).not.toMatch(/two|_p2_/);
  expect(got[1].join()).not.toMatch(/from-one|k_one|s_one/);

  // the request each window sends carries only its own cookie
  for (const [p, mine, other] of [[page, 'c_one', 'c_two'], [b, 'c_two', 'c_one']]) {
    await p.evaluate((u) => LB_go(u), O + '/');
    await expect.poll(() => p.evaluate(() => (window.__net.log.filter((x) => x.url === 'https://pf.test/').pop() || { headers: {} }).headers.cookie || ''), { timeout: 10000 }).toContain(mine);
    expect(await p.evaluate(() => window.__net.log.map((x) => x.headers.cookie || '').join())).not.toContain(other);
  }

  // sync belongs to the first profile
  await member(b, 3);
  await b.evaluate(() => { window.LB_member.sync = { allowed: true }; document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })); });
  await expect(b.locator('#lbSyncPage #lbSyncProfile')).toContainText('Nothing in this profile is sent', { timeout: 5000 });
  await expect(b.locator('#lbSyncOn')).toHaveCount(0);

  // a profile that is open anywhere cannot be deleted
  expect(await page.evaluate(() => LB_profiles.remove(2))).toBe('open');
  expect(await page.evaluate(() => LB_profiles.list().length)).toBe(2);
  expect(errors).toEqual([]);
});

test('the limit comes from the plan (none sent means 1), over it is the Plans page, and a lapse locks the extra profiles', async ({ page }) => {
  const errors = await setup(page);
  const dlg = page.locator('#lbPf');
  const open = async () => { await page.locator('#lbMenuBtn').click(); await page.locator('#lbMenu [data-id="profile"]').click(); await expect(dlg).toBeVisible(); };
  await member(page, undefined);   // the service sends no number
  await open();
  await page.locator('#lbPfNew').click();
  await expect.poll(() => page.evaluate(() => document.querySelector('#url').value)).toContain('plans');
  expect(await page.evaluate(() => LB_profiles.list().length)).toBe(1);

  await member(page, 2);
  await open();
  await page.locator('#lbPfNew').focus(); await page.keyboard.press('Enter');
  await page.keyboard.type('School');
  await page.keyboard.press('Enter');
  await expect(dlg.locator('.lb-ws-n', { hasText: 'School' })).toBeVisible();
  await expect(dlg.locator('[role="status"]')).toContainText('Profile created');
  await dlg.getByRole('button', { name: 'Rename School' }).click();
  await dlg.locator('#lbPfName').fill('Personal');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.locator('.lb-ws-n', { hasText: 'Personal' })).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Delete Main' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  expect(await page.evaluate(() => LB_profiles.create('x', 0))).toBe('plans');

  await go(page, 2);
  await addFav(page, 'mine');
  await reloaded(page, () => member(page, 1));
  expect(await current(page)).toBe(1);
  await expect(dlg.locator('[role="status"]')).toContainText('Personal is locked: your plan covers 1 profile.');
  await member(page, 1);
  await page.keyboard.press('Escape');
  await open();
  await expect(dlg.locator('[data-pf="2"] .lb-ws-s')).toContainText('Locked');
  await page.evaluate(() => LB_profiles.go(2));
  expect(await current(page)).toBe(1);
  const [file] = await Promise.all([page.waitForEvent('download'), dlg.getByRole('button', { name: 'Export Personal' }).click()]);
  const text = require('fs').readFileSync(await file.path(), 'utf8');
  expect(JSON.parse(text).favourites).toEqual([{ name: 'mine', url: 'https://mine.test/' }]);
  await dlg.getByRole('button', { name: 'Delete Personal' }).click();
  await expect(dlg).toContainText('cookies and sign-ins');
  await dlg.locator('#lbPfYes').click();
  await dlg.locator('#lbPfYes').click();
  await expect(dlg.locator('[role="status"]')).toContainText('Personal was deleted.');
  expect(await keys(page)).not.toContain('limitless:cookies:v1:p2');
  expect(errors).toEqual([]);
});

test('delete wipes every store of that profile and nothing else; ids are not reused', async ({ page }) => {
  const errors = await setup(page);
  await keep(await site(page), 'one');
  await addFav(page, 'first');
  await member(page, -1);
  await create(page, 'Two');
  const own = (list) => list.filter((k) => /\.p2[:_]|_p2_s_|:p2=|gust_extensions-p2|pf2\./.test(k));
  await go(page, 2);
  await keep(await site(page), 'two');
  await addFav(page, 'second');
  await page.evaluate(async () => {
    await LB_cache.put('https://pf.test/a.js', new TextEncoder().encode('x').buffer, { mime: 'text/javascript', freshMs: 6e4 });
    await (await caches.open('lb-docs')).put('/~lb/doc/abcdefghijpf2.abcdefgh', new Response('doc'));
    await (await caches.open('lb-docs')).put('/~lb/doc/abcdefghij.abcdefgh', new Response('doc'));
    await new Promise((ok) => { const q = indexedDB.open('gust_extensions-p2'); q.onsuccess = () => { q.result.close(); ok(); }; });
  });
  await page.waitForTimeout(900);
  await go(page, 1);
  const before = own(await dump(page));
  for (const part of ['ls:gi_', 'ls:_p2_s_', 'ss:_p2_s_', 'ls:limitless:cookies:v1:p2', 'ls:limitless:pagels', 'ProxyCache', 'db:_p2_s_', 'db:gust_extensions-p2', 'cache:lb-docs'])
    if (part !== 'ls:limitless:pagels') expect(before.join('\n'), part).toContain(part);
  expect(await page.evaluate(() => LB_profiles.remove(2))).toBe('ok');
  const after = await dump(page);
  expect(own(after)).toEqual([]);
  expect(after.join('\n')).toContain('abcdefghij.abcdefgh');
  expect(after.join('\n')).toContain('c_one');
  expect(await favs(page)).toEqual(['first']);
  await member(page, -1);
  expect(await create(page, 'Again')).toBe(3);
  expect(errors).toEqual([]);
});

test('a private tab belongs to the profile it was opened in', async ({ page }) => {
  const errors = await setup(page, { features: { ...ON, privateTabs: true } });
  await member(page, 3);
  await create(page, 'School');
  await go(page, 2);
  const [priv] = await Promise.all([page.context().waitForEvent('page'), page.evaluate(() => window.LB_newPrivateTab())]);
  await ready(priv);
  expect(await priv.evaluate(() => [window.LB_PRIVATE, window.LB_profile, window.name.startsWith('lb-private-p2-')])).toEqual([true, 2, true]);
  await keep(await site(priv), 'two');
  await priv.waitForTimeout(700);
  expect((await dump(page)).join('\n')).not.toContain('c_two');
  await priv.locator('#lbMenuBtn').click();
  await expect(priv.locator('#lbMenu [data-id="profile"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('switching the feature off again shows the first profile as before, and the others stay stored', async ({ page }) => {
  const errors = await setup(page);
  await addFav(page, 'first');
  await member(page, 3);
  await create(page, 'School');
  await go(page, 2);
  await addFav(page, 'second');
  await page.context().unroute('**/version.json*');
  await page.context().route('**/version.json*', (r) => r.fulfill({ json: { version: 'dev', sha: 'dev', features: LEGACY_FEATURES } }));
  await Promise.all([page.waitForEvent('load'), page.reload()]);
  await expect.poll(() => page.evaluate(() => window.LB_profile).catch(() => 0), { timeout: 30000 }).toBe(1);
  await ready(page);
  expect(await favs(page)).toEqual(['first']);
  await page.locator('#lbMenuBtn').click();
  await expect(page.locator('#lbMenu [data-id="profile"]')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('.p2:limitless:favorites')))).toBe(true);
  expect(errors).toEqual([]);
});

test('isolation on: each profile has its own page addresses, and deleting a profile empties them', async ({ page, context }) => {
  await isolate(page, { sites: true });
  await setup(page);
  await member(page, 3);
  const view = async () => {
    await page.evaluate((u) => LB_go(u), O + '/');
    await expect(page.frameLocator('#frame').locator('h1')).toHaveText('site', { timeout: 15000 });
    const f = page.frames().find((x) => /\/view\/frame\.html/.test(x.url()) && x.parentFrame() === page.mainFrame());
    await f.evaluate(() => new Promise((ok) => { const q = indexedDB.open('kept'); q.onsuccess = () => { q.result.close(); ok(); }; }));
    return new URL(f.url()).origin;
  };
  const stored = async (origin) => { const p = await context.newPage(); await p.goto(origin + '/view/frame.html'); const n = (await p.evaluate(() => indexedDB.databases())).length; await p.close(); return n; };
  const one = await view();
  const id = await create(page, 'Two');
  await go(page, id);
  const two = await view();
  expect(two).not.toBe(one);
  await go(page, 1);
  expect(await view()).toBe(one);
  expect([await stored(one), await stored(two)].map((n) => n > 0)).toEqual([true, true]);
  expect(await page.evaluate((i) => LB_profiles.remove(i), id)).toBe('ok');
  expect(await stored(two)).toBe(0);
  expect(await stored(one)).toBeGreaterThan(0);
  expect((await keys(page)).filter((k) => k.startsWith('limitless:isolabels'))).toEqual(['limitless:isolabels:v1']);
});

test('switching asks first when typed text or an unfinished download would be lost, and only then', async ({ page }) => {
  const errors = await setup(page);
  await member(page, 3);
  const two = await create(page, 'Two');
  const f = await site(page);
  const pick = async (id) => { if (!await page.locator('#lbPf').isVisible()) await menuItem(page, 'profile'); await page.locator(`#lbPf [data-pf="${id}"] .lb-ws-go`).click(); };
  await f.evaluate(() => { const i = document.body.appendChild(document.createElement('textarea')); i.focus(); });
  await page.frameLocator('#frame').locator('textarea').fill('my essay');
  await pick(two);
  await expect(page.locator('#lbPf')).toContainText('What you have typed in a tab will be lost.');
  await page.locator('#lbPf button', { hasText: 'Cancel' }).click();
  expect(await current(page)).toBe(1);
  await expect(page.frameLocator('#frame').locator('textarea')).toHaveValue('my essay');
  await page.evaluate(() => { const real = LB_downloads.items; LB_downloads.items = () => real().concat({ status: 'active' }); });
  await pick(two);
  await expect(page.locator('#lbPf')).toContainText('typed in a tab will be lost, and downloads');
  await reloaded(page, () => page.locator('#lbPfYes').click());
  expect(await current(page)).toBe(two);
  await member(page, 3);
  await reloaded(page, () => pick(1));   // nothing to lose: no question
  expect(await current(page)).toBe(1);
  expect(errors).toEqual([]);
});

test('workspaces count per member: extra ones in every profile share the plan\'s number, each profile keeps its first', async ({ page }) => {
  await setup(page, { features: { ...ON, workspaces: true } });
  const plan = (n) => page.evaluate((n) => { window.LB_member = { membership: 'on', name: 'Sam', number: '0102', tier: 'cardinal', standing: 'good', receipts: [], plan: { tier: 'cardinal', limits: { profiles: 3, workspaces: n }, catalog: {} } }; document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })); }, n);
  const add = (n) => page.evaluate((n) => LB_ws.create(n).r, n), ro = () => page.evaluate(() => LB_ws.list().map((w) => w.readOnly));
  await plan(3);
  expect(await add('School')).toBe('ok');   // Main + School
  const id = await create(page, 'Second');
  await go(page, id); await plan(3);
  expect(await ro()).toEqual([false]);
  expect(await add('Games')).toBe('ok');   // the third
  expect(await add('Too many')).toBe('plans');
  await plan(2);   // a smaller plan: the first profile's come first
  expect(await ro()).toEqual([false, true]);
  await go(page, 1); await plan(2);
  expect(await ro()).toEqual([false, false]);
  expect(await add('Too many')).toBe('plans');
  await plan(-1);
  expect(await add('No limit')).toBe('ok');
});
