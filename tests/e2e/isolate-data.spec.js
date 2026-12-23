// @ts-check
// features.isolate: the one-time move of a site's old IndexedDB data from the app origin to its view host, and who may ask the
// view shell for it (docs/2.0/ISOLATION-TURN-ON.md "Old IndexedDB data").
const { test, expect } = require('@playwright/test');
const { boot, isolate, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const SITE = 'https://game.example';
const HTML = '<!doctype html><title>g</title><p id="ok">g</p><script>window.api = 1;</script>';
const PORT = process.env.LB_E2E_PORT || '8599';
const done = () => { if (window === window.top) localStorage.setItem('limitless:tour:v1', 'done'); };

async function stubs(page) {
  await page.addLocatorHandler(page.locator('#lbRelayNo'), (b) => b.click());
  await page.waitForFunction(() => window.LB_access === 'ok' && window.LB_net && window.LB_net.curl);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  await page.evaluate(([u, body]) => __respond(u + '/', { headers: { 'content-type': 'text/html' }, body }), [SITE, HTML]);
}
async function start(page, features = LEGACY_FEATURES) {
  await isolate(page, { sites: true });
  const errors = await boot(page, { features, init: done, tourTimeout: 1000 });
  await stubs(page);
  return errors;
}
async function open(page) {
  const old = await page.$('#frame');
  if (old) await (await old.contentFrame())?.evaluate(() => { window.api = 0; }).catch(() => {});   // wait for the new load, not this one
  await page.evaluate((u) => window.LB_go(u), SITE + '/');
  let frame;
  await expect.poll(async () => {
    const el = await page.$('#frame');
    frame = el && await el.contentFrame();
    return !!frame && frame.evaluate(() => window.api === 1).catch(() => false);
  }, { timeout: 15000 }).toBe(true);
  return frame;
}
// a database of the site as it was before the switch: on the app origin, under the page runtime's prefix
const seed = (page, name, mark, pfx = '_s_') => page.evaluate(([full, mark]) => new Promise((res, rej) => {
  const q = indexedDB.open(full, 4);
  q.onupgradeneeded = () => {
    const d = q.result;
    d.createObjectStore('files');
    const hero = d.createObjectStore('hero', { keyPath: 'id' });
    hero.createIndex('byName', 'name', { unique: true });
    hero.createIndex('byTag', 'tags', { multiEntry: true });
    d.createObjectStore('log', { autoIncrement: true });
  };
  q.onsuccess = () => {
    const t = q.result.transaction(['files', 'hero', 'log'], 'readwrite');
    t.objectStore('files').put({ blob: new Blob([mark], { type: 'text/x-mark' }), when: new Date(5000), buf: new Uint8Array([1, 2]).buffer, view: new Int16Array([-3]), map: new Map([['k', mark]]) }, '/save');
    t.objectStore('hero').put({ id: 7, name: mark, tags: ['a', 'b'] });
    t.objectStore('log').put('first');
    t.objectStore('log').put('second');
    t.oncomplete = () => { q.result.close(); res(); };
  };
  q.onerror = () => rej(q.error);
}), [pfx + SITE + '_' + name, mark]);
// what a page sees under its own name for it (the runtime adds the prefix)
const read = (frame, name) => frame.evaluate(async (name) => {
  if (!(await indexedDB.databases()).some((d) => d.name === name || d.name.endsWith('_' + name))) return null;   // bare once there are profiles
  const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); });
  const t = db.transaction(['files', 'hero', 'log'], 'readwrite');
  const get = (q) => new Promise((r) => { q.onsuccess = () => r(q.result); });
  const hero = t.objectStore('hero'), unique = hero.index('byName').unique, [f, byName, byTag, keys, next] = await Promise.all([
    get(t.objectStore('files').get('/save')), get(hero.index('byName').getAll()), get(hero.index('byTag').count('b')), get(t.objectStore('log').getAllKeys()), get(t.objectStore('log').add('third'))]);
  const out = { version: db.version, mark: f.map.get('k'), blob: [f.blob.type, await f.blob.text()], when: f.when.getTime(), buf: Array.from(new Uint8Array(f.buf)), view: [f.view.constructor.name, f.view[0]],
    hero: byName.map((h) => h.name), unique, tagged: byTag, keys, next };
  db.close();
  return out;
}, name);
const moved = (mark) => ({ version: 4, mark, blob: ['text/x-mark', mark], when: 5000, buf: [1, 2], view: ['Int16Array', -3], hero: [mark], unique: true, tagged: 1, keys: [1, 2], next: 3 });
const appDbs = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => /^_(p\d+_)?s_/.test(n)).sort());
const marks = (page, key = 'limitless:idbmoved:v1') => page.evaluate((k) => Object.values(JSON.parse(localStorage.getItem(k) || '{}')), key);

test('old databases are copied to the site\'s view host once, with everything in them; the old ones stay', async ({ page }) => {
  const errors = await start(page);
  await seed(page, 'save', 'ana');
  const frame = await open(page);
  expect(await read(frame, 'save')).toEqual(moved('ana'));
  expect(await appDbs(page)).toEqual(['_s_' + SITE + '_save']);
  expect(await marks(page)).toEqual([true]);
  // a later visit copies nothing again: what the site deleted stays deleted
  await frame.evaluate(() => new Promise((r) => { indexedDB.deleteDatabase('save').onsuccess = r; }));
  expect(await read(await open(page), 'save')).toBeNull();
  expect(errors).toEqual([]);
});

test('a move that fails leaves nothing half done, and a later visit never writes over what the site made', async ({ page }) => {
  await start(page);
  await seed(page, 'a', 'old-a');
  await seed(page, 'b', 'old-b');
  await page.evaluate(() => { const real = window.LB_idbRead; window.__real = real; window.LB_idbRead = (n) => (n.endsWith('_b') ? Promise.reject(new Error('broken')) : real(n)); });
  let frame = await open(page);
  expect(await read(frame, 'a')).toBeNull();
  expect(await read(frame, 'b')).toBeNull();
  expect(await appDbs(page)).toEqual(['_s_' + SITE + '_a', '_s_' + SITE + '_b']);
  expect(await marks(page)).toEqual([1]);
  await frame.evaluate(() => new Promise((r) => { const q = indexedDB.open('a', 9); q.onupgradeneeded = () => q.result.createObjectStore('mine'); q.onsuccess = () => { q.result.close(); r(null); }; }));
  await page.evaluate(() => { window.LB_idbRead = window.__real; });
  frame = await open(page);
  expect(await frame.evaluate(() => new Promise((r) => { const q = indexedDB.open('a'); q.onsuccess = () => { r([q.result.version, Array.from(q.result.objectStoreNames)]); q.result.close(); }; }))).toEqual([9, ['mine']]);
  expect(await read(frame, 'b')).toEqual(moved('old-b'));
  expect(await marks(page)).toEqual([true]);
});

test('profile 2\'s data moves to profile 2\'s host only', async ({ page }) => {
  const features = { ...LEGACY_FEATURES, profiles: true };
  await start(page, features);
  await page.waitForFunction(() => !!window.LB_profiles);
  await page.evaluate(() => { window.LB_member = { membership: 'on', name: 'Sam', number: '0102', tier: 'cardinal', standing: 'good', receipts: [], plan: { tier: 'cardinal', limits: { profiles: 3 }, catalog: {} } }; document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })); });
  const id = await page.evaluate(() => LB_profiles.create('Two', 1));
  await Promise.all([page.waitForEvent('load'), page.evaluate((i) => LB_profiles.go(i), id)]);
  await stubs(page);
  expect(await page.evaluate(() => window.LB_profile)).toBe(2);
  await seed(page, 'one', 'first-profile');
  await seed(page, 'two', 'second-profile', '_p' + id + '_s_');
  const frame = await open(page);
  expect(await read(frame, 'two')).toEqual(moved('second-profile'));
  expect(await read(frame, 'one')).toBeNull();
  expect(await marks(page, 'limitless:idbmoved:v1:p' + id)).toEqual([true]);
  expect(await marks(page)).toEqual([]);
});

test('the view shell tells another origin nothing about its databases', async ({ page }) => {
  await start(page);
  const shell = `http://abcdefabcdef.localhost:${PORT}/view/frame.html#n`;
  await page.context().route('**/embed-test', (r) => r.fulfill({ contentType: 'text/html', body: `<iframe src="${shell}"></iframe><script>
    window.got = [];
    addEventListener('message', (e) => window.got.push(e.data));
    document.querySelector('iframe').addEventListener('load', () => {
      const w = document.querySelector('iframe').contentWindow;
      for (const m of [{ op: 'list' }, { op: 'read', name: 'x' }, { op: 'write', mode: 'new', name: 'planted', db: { ver: 1, s: [] } }]) w.postMessage({ lbview: 'idb', i: 1, ...m }, '*');
      window.sent = true;
    });
  </script>` }));
  const other = await page.context().newPage();
  await other.goto(`http://localhost:${PORT}/embed-test`);
  await other.waitForFunction(() => window.sent);
  await other.waitForTimeout(1000);
  expect(await other.evaluate(() => window.got)).toEqual([]);
  const view = other.frames().find((f) => f.url() === shell);
  expect(await view.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toEqual([]);
});

test('a framed site keeps its own store per surrounding site; a listed game keeps the progress it had, framed or not', async ({ page }) => {
  await start(page);
  const GAME = 'https://g1.poki-gdn.com', WIDGET = 'https://w.example';
  const inner = '<!doctype html><title>i</title><script>var n=Number(localStorage.getItem("n")||0)+1;localStorage.setItem("n",n);parent.postMessage({n:n,cookie:document.cookie},"*")</script>';
  const outer = (src) => `<!doctype html><title>o</title><script>window.got=null;addEventListener("message",function(e){if(e.data&&e.data.n)window.got=e.data})</script><iframe src="${src}/"></iframe>`;
  await page.evaluate(([pages, game]) => {
    for (const [u, body] of pages) __respond(u + '/', { headers: { 'content-type': 'text/html' }, body });
    const pl = JSON.parse(localStorage.getItem('limitless:pagels:v1') || '{}');
    pl[game] = { n: '41' };   // from before the switch
    localStorage.setItem('limitless:pagels:v1', JSON.stringify(pl));
  }, [[[GAME, inner], [WIDGET, inner], ['https://poki.com', outer(GAME)], ['https://a.example', outer(WIDGET)], ['https://b.example', outer(WIDGET)]], GAME]);
  await page.evaluate(() => dispatchEvent(new StorageEvent('storage', { key: 'limitless:pagels:v1' })));
  const visit = async (u) => {
    await page.evaluate((u) => window.LB_go(u), u + '/');
    let v = null;
    await expect.poll(async () => {
      const f = await (await page.$('#frame')).contentFrame();
      v = f && (await f.evaluate((h) => (document.title === 'o' && window.got && document.baseURI.startsWith(h) ? window.got : null), u).catch(() => null));
      return !!v;
    }, { timeout: 15000 }).toBe(true);
    await page.waitForTimeout(600);   // the store is written 400 ms after a change
    return v.n;
  };
  expect(await visit('https://poki.com')).toBe(42);
  expect(await visit('https://a.example')).toBe(1);
  expect(await visit('https://b.example')).toBe(1);   // the widget cannot recognise the member across sites
  expect(await visit('https://a.example')).toBe(2);
  expect(await visit('https://poki.com')).toBe(43);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('limitless:pagels:v1'))).sort())).toEqual([GAME, WIDGET + '^https:a.example', WIDGET + '^https:b.example']);
});

test('what a site kept in the app origin joins its store once, also when it already had one from being framed', async ({ page }) => {
  await start(page);
  await page.evaluate((o) => {
    localStorage.setItem('_s_' + o + '_save', 'level 9');
    localStorage.setItem('limitless:pagels:v1', JSON.stringify({ [o]: { framed: 'yes' } }));
    dispatchEvent(new StorageEvent('storage', { key: 'limitless:pagels:v1' }));
  }, SITE);
  const both = (f) => f.evaluate(() => [localStorage.getItem('save'), localStorage.getItem('framed')]);
  let f = await open(page);
  expect(await both(f)).toEqual(['level 9', 'yes']);
  await f.evaluate(() => localStorage.setItem('save', 'level 10'));
  await page.waitForTimeout(700);
  f = await open(page);
  expect(await both(f)).toEqual(['level 10', 'yes']);   // the old copy does not come back
  expect(await page.evaluate((o) => localStorage.getItem('_s_' + o + '_save'), SITE)).toBe('level 9');   // kept for a rollback
  // storage full: the copies of what moved make room, and the site's data is still saved
  await page.evaluate((o) => { let n = 1 << 20; while (n > 16) { try { localStorage.setItem('_s_' + o + '_pad' + n + Math.random(), 'x'.repeat(n)); } catch (_) { n >>= 1; } } }, SITE);
  await f.evaluate(() => localStorage.setItem('save', 'y'.repeat(50000)));
  await expect.poll(() => page.evaluate((o) => JSON.parse(localStorage.getItem('limitless:pagels:v1'))[o].save.length, SITE), { timeout: 5000 }).toBe(50000);
});
