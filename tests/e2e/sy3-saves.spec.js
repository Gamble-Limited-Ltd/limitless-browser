// @ts-check
// SY-3 cloud game saves (docs/2.0/specs/14-sync-and-saves.md; features.cloudSaves, LB_FEATURE_CLOUDSAVES). The gate is mocked
// at /_lb/*: one store shared by two browser contexts, standing in for two devices of one member. The game is a fixture page
// loaded through the app (stubbed libcurl), with a framed part and an IndexedDB of 3 stores.
const { test, expect } = require('@playwright/test');
const { boot, menuItem, isolate, LEGACY_FEATURES } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const GAME = 'https://game.example/', FRAME = 'https://cdn.game.example/f.html';
const page_ = (body) => `<!doctype html><html><head><title>g</title></head><body>${body}</body></html>`;
const GAME_HTML = page_(`<p id="out"></p><script>
window.api = {
  open() { return new Promise((res, rej) => { const q = indexedDB.open('/idbfs', 3);
    q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('FILE_DATA'); d.createObjectStore('hero', { keyPath: 'id' }).createIndex('byName', 'name'); d.createObjectStore('log', { autoIncrement: true }); };
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async play(level) {
    localStorage.setItem('level', String(level)); localStorage.setItem('access_token', 'SECRET-TOKEN-' + level); localStorage.setItem('_ga', 'noise' + Math.random());
    localStorage.setItem('profile', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.SECRETJWT');
    const d = await this.open(), t = d.transaction(['FILE_DATA', 'hero', 'log'], 'readwrite');
    t.objectStore('FILE_DATA').put({ when: new Date(5000), mode: 33206, contents: new Uint8Array([level, 2, 255]) }, '/save.dat');
    t.objectStore('hero').put({ id: 1, name: 'ana', level, bag: new Map([['k', new Set([level])]]) });
    t.objectStore('log').put('entry ' + level, 1);
    await new Promise((r) => { t.oncomplete = r; }); d.close();
  },
  async read() {
    const d = await this.open(), t = d.transaction(['FILE_DATA', 'hero', 'log'], 'readonly');
    const g = (s, k) => new Promise((r) => { const q = t.objectStore(s).get(k); q.onsuccess = () => r(q.result); });
    const [f, h, l] = await Promise.all([g('FILE_DATA', '/save.dat'), g('hero', 1), g('log', 1)]); d.close();
    return { level: localStorage.getItem('level'), token: localStorage.getItem('access_token'), when: f && f.when.getTime(), bytes: f && Array.from(f.contents), hero: h && [h.level, Array.from(h.bag.get('k'))], log: l || null };
  },
};
document.getElementById('out').textContent = localStorage.getItem('level') || 'new';
</script>`);

function gate() {
  const g = { saves: [], calls: [], max: 5 * 1024 * 1024, status: 0 };
  g.newest = (d = 'game.example') => g.saves.filter((s) => s.domain === d).sort((a, b) => b.slot - a.slot)[0];
  g.text = (s) => require('zlib').gunzipSync(s.data).toString();
  g.attach = async (context, who) => {
    await context.route('**/_lb/me', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ membership: 'on', name: 'Sam', number: who.number, tier: 'cardinal', standing: 'good', receipts: [], plan: { tier: 'cardinal', limits: {}, catalog: {} }, ...(who.saves ? { cloudSaves: who.saves } : {}) }) }));
    await context.route(/\/_lb\/saves(\/data)?$/, async (r) => {
      const req = r.request(), method = req.method(), h = req.headers();
      g.calls.push(method);
      const send = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (g.status) return send(g.status, {});
      const d = h['x-save-domain'];
      if (req.url().endsWith('/data')) { const s = g.saves.find((x) => x.domain === d && x.slot === Number(h['x-save-slot'])); return s ? r.fulfill({ contentType: 'application/octet-stream', body: s.data }) : send(404, {}); }
      if (method === 'DELETE') { g.saves = g.saves.filter((x) => d && x.domain !== d); return send(200, { ok: true }); }
      if (method === 'PUT') {
        const data = req.postDataBuffer(), top = g.newest(d), base = h['x-save-base'] || '';
        if (top && top.hash === h['x-save-hash']) return send(200, { ok: true, slot: top.slot });
        if (top && top.hash !== base) return send(409, { error: 'conflict' });
        if (!top && base) return send(409, { error: 'deleted' });
        if (data.length > g.max) return send(413, { error: 'too_large' });
        const slot = top ? top.slot + 1 : 1;
        g.saves.push({ domain: d, slot, hash: h['x-save-hash'], size: data.length, data, deviceId: h['x-save-device'], device: 'Chromebook', createdAt: Date.now() });
        g.saves = g.saves.filter((x) => x.domain !== d || x.slot > slot - 3);
        return send(200, { ok: true, slot });
      }
      return send(200, { saves: g.saves.map(({ data, ...m }) => m).sort((a, b) => b.slot - a.slot), maxBytes: 50 * 1024 * 1024, maxGameBytes: g.max });
    });
  };
  return g;
}
const member = () => ({ number: '0102', saves: { allowed: true } });

async function device(browser, g, { who = member(), on = true, hosts = ['game.example'], isolated = /isolate-sites/.test(process.env.LB_E2E_FEATURES || '') } = {}) {
  const context = await browser.newContext();
  await g.attach(context, who);
  await context.route('**/game-hosts.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ hosts }) }));
  const page = await context.newPage();
  if (isolated) await isolate(page, { sites: true });
  const errors = await boot(page, {
    features: { ...LEGACY_FEATURES, cloudSaves: on, accountPage: true, screens2: true },
    init: () => { if (window === window.top) localStorage.setItem('limitless:tour:v1', 'done'); },
  });
  await page.addLocatorHandler(page.locator('#lbRelayNo'), (b) => b.click());
  await page.evaluate(SETUP);
  await page.evaluate(([a, h]) => __respond(a, { headers: { 'content-type': 'text/html' }, body: h }), [GAME, GAME_HTML]);
  await page.waitForFunction(() => !!window.LB_member);
  if (on && who.saves && who.saves.allowed) await page.waitForFunction(() => !!window.LB_saves);
  return { page, context, errors, who, isolated };
}
async function open(dev, url = GAME) {
  const old = dev.isolated && await dev.page.$('#frame');
  if (old) await (await old.contentFrame())?.evaluate(() => { window.api = undefined; }).catch(() => {});   // wait for the new load
  await dev.page.evaluate((u) => window.LB_go(u), url);
  if (!dev.isolated) await expect.poll(() => dev.page.frames().some((f) => f.url().startsWith('blob:')), { timeout: 15000 }).toBe(true);
  let fr;
  await expect.poll(async () => { fr = await (await dev.page.locator('#frame').elementHandle()).contentFrame(); return fr.evaluate(() => !!window.api).catch(() => false); }, { timeout: 15000 }).toBe(true);
  return fr;
}
// what the device holds for the game: its own key, or with isolation the app's store for the site
const kept = (page, k) => page.evaluate((k) => localStorage.getItem('_s_https://game.example_' + k) ?? (JSON.parse(localStorage.getItem('limitless:pagels:v1') || '{}')['https://game.example'] || {})[k] ?? null, k);
const play = async (dev, level) => (await open(dev)).evaluate((n) => window.api.play(n), level);
const read = async (dev) => (await open(dev)).evaluate(() => window.api.read());
const backUp = async (page) => { await page.locator('#securityChip').click(); await page.locator('#lbSpSave').click(); };

test('switch off: saves.js is not loaded and nothing is sent', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { on: false });
  const loaded = [];
  a.page.on('request', (r) => { if (/saves\.js/.test(r.url())) loaded.push(r.url()); });
  await play(a, 2);
  await a.page.locator('#securityChip').click();
  await expect(a.page.locator('#lbSpSave')).toBeHidden();
  expect(await a.page.evaluate(() => !!window.LBSaves)).toBe(false);
  expect(g.calls).toEqual([]);
  expect(loaded).toEqual([]);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('progress made on one device appears on the other, without the sign-in values', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await play(a, 7);
  await backUp(a.page);
  await expect(a.page.locator('#lbSaveBar')).toContainText('backed up');
  const sent = g.text(g.newest());
  expect(sent).not.toContain('SECRET');
  expect(sent).not.toContain('noise');
  const b = await device(browser, g);
  await expect.poll(() => kept(b.page, 'level')).toBe('7');
  const got = await read(b);
  expect(got).toEqual({ level: '7', token: null, when: 5000, bytes: [7, 2, 255], hero: [7, [7]], log: 'entry 7' });
  await expect(b.page.locator('#lbSaveBar')).toHaveCount(0);
  expect(a.errors.concat(b.errors)).toEqual([]);
  await a.context.close(); await b.context.close();
});

for (const choice of ['#lbSaveCloud', '#lbSaveKeep']) {
  test(`both devices have progress: asked once, nothing changes before the answer (${choice})`, async ({ browser }) => {
    const g = gate(), a = await device(browser, g), b = await device(browser, g);
    await play(b, 3);
    await play(a, 9);
    await backUp(a.page);
    await expect.poll(() => g.saves.length).toBe(1);
    await open(b);
    await expect(b.page.locator('#lbSaveBar')).toContainText("use the progress from Chromebook");
    await b.page.evaluate(() => window.LB_saves.tick());
    expect(g.saves.length).toBe(1);   // unanswered: the newer save is not replaced
    expect((await read(b)).level).toBe('3');
    await b.page.locator(choice).click();
    if (choice === '#lbSaveCloud') {
      await expect.poll(() => kept(b.page, 'level')).toBe('9');
      const got = await read(b);
      expect([got.level, got.hero[0], got.token]).toEqual(['9', 9, 'SECRET-TOKEN-3']);   // this device's sign-in stays
      // what this device had went up before it was replaced, then the chosen save became the newest again
      await expect.poll(() => g.saves.length).toBe(3);
      expect(g.saves.map((x) => g.text(x)).some((t) => t.includes('"level":"3"'))).toBe(true);
      expect(g.text(g.newest())).toContain('"level":"9"');
    } else {
      await expect.poll(() => g.saves.length).toBe(2);
      expect(g.text(g.newest())).toContain('"level","3"'.replace(',', ':'));
      expect((await read(b)).level).toBe('3');
    }
    expect(b.errors).toEqual([]);
    await a.context.close(); await b.context.close();
  });
}

test('a site the member turned on (not a listed game) travels too', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { hosts: [] });
  await play(a, 8);
  await a.page.evaluate(() => window.LB_saves.tick());
  expect(g.saves).toEqual([]);   // not listed and not turned on: nothing leaves the device
  await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(1);
  const b = await device(browser, g, { hosts: [] });
  await expect.poll(() => kept(b.page, 'level')).toBe('8');
  await a.context.close(); await b.context.close();
});

test('a framed part of the site keeps its progress too', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await a.page.evaluate(([u, f, h]) => { __respond(u, { headers: { 'content-type': 'text/html' }, body: h }); __respond(f, { headers: { 'content-type': 'text/html' }, body: '<script>localStorage.setItem("coins","41")</script>' }); },
    [GAME + 'framed', FRAME, page_(`<script>var f=document.createElement('iframe');f.src='${FRAME}';document.body.appendChild(f);window.api={}</script>`)]);
  await open(a, GAME + 'framed');
  await expect.poll(() => a.page.evaluate(() => localStorage.getItem('limitless:pagels:v1'))).toContain('coins');
  await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(1);
  const b = await device(browser, g);
  await expect.poll(() => b.page.evaluate(() => localStorage.getItem('limitless:pagels:v1') || '')).toContain('"coins":"41"');
  await a.context.close(); await b.context.close();
});

test('too large to back up: a plain line, nothing stored', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  g.max = 200;
  await play(a, 1);
  await backUp(a.page);
  await expect(a.page.locator('#lbSaveBar')).toContainText('too big to back up');
  expect(g.saves).toEqual([]);
  expect(g.calls).not.toContain('PUT');
  await a.context.close();
});

test('a save cannot write outside its own site', async ({ browser }) => {
  const g = gate(), zlib = require('zlib');
  const evil = { v: 1, o: [['https://game.example', { ls: { level: '1' }, fr: {}, db: [] }], ['https://other.example', { ls: { level: 'x' }, fr: {}, db: [] }]] };
  g.saves.push({ domain: 'game.example', slot: 1, hash: 'a'.repeat(64), size: 1, data: zlib.gzipSync(JSON.stringify(evil)), deviceId: 'x', device: 'Chromebook', createdAt: 1 });
  const a = await device(browser, g);
  await open(a);
  await a.page.waitForTimeout(1500);
  expect(await a.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('_s_')))).toEqual([]);
  await a.context.close();
});

test('account page: restore an older save, delete all', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await play(a, 4); await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(1);
  await play(a, 5); await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(2);
  await a.page.evaluate(() => window.LB_go('limitless://account'));
  const tile = a.page.locator('#lbAcSaves');
  await expect(tile.getByRole('button', { name: /^Restore/ })).toHaveCount(2);
  await tile.getByRole('button', { name: /^Restore/ }).last().click();
  await tile.locator('.lb-save-yes').click();
  await expect(tile).toContainText('Restored');
  expect(await kept(a.page, 'level')).toBe('4');
  await expect.poll(() => g.saves.length).toBe(3);   // the rolled back state is now the newest
  await tile.getByRole('button', { name: 'Delete all my saves' }).click();
  await tile.locator('.lb-save-yes').click();
  await expect(tile).toContainText('All your saves were deleted.');
  expect(g.saves).toEqual([]);
  await play(a, 6);
  await a.page.evaluate(() => window.LB_saves.tick());
  expect(g.saves).toEqual([]);   // not sent again by itself
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('free plan: the plan label, and nothing is loaded', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { who: { number: '0103', saves: { allowed: false } } });
  await play(a, 1);
  await a.page.locator('#securityChip').click();
  await expect(a.page.locator('#lbSpSave')).toContainText('(Cardinal)');
  await a.page.locator('#lbSpSave').click();
  await expect.poll(() => a.page.evaluate(() => window.LB_go && document.querySelector('#url').value)).toContain('plans');
  await a.page.evaluate(() => window.LB_go('limitless://account'));
  await expect(a.page.locator('#lbAcSaves')).toContainText('Game saves start at Cardinal.');
  expect(await a.page.evaluate(() => !!window.LBSaves)).toBe(false);
  expect(g.calls).toEqual([]);
  await a.context.close();
});

const tick = (dev) => dev.page.evaluate(() => window.LB_saves.tick());
const bar = (dev) => dev.page.locator('#lbSaveBar');
// A listed game is looked at once, then asked about when its progress has changed.
const toQuestion = async (dev) => {
  await play(dev, 1); await tick(dev);
  await play(dev, 2); await tick(dev);
};
const ASK = 'Back up your progress in game.example so you can continue on another device?';
const puts = (g) => g.calls.filter((m) => m === 'PUT').length;

test('a listed game is asked about once it has progress; nothing leaves before Yes', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await toQuestion(a);
  await expect(bar(a)).toContainText(ASK);
  expect(puts(g)).toBe(0);
  await a.page.locator('#lbSaveYes').click();
  await expect.poll(() => g.saves.length).toBe(1);
  await play(a, 3); await tick(a);
  await expect.poll(() => g.saves.length).toBe(2);   // yes holds for later progress
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('"Not now" waits seven days; "Never for this site" stays', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await toQuestion(a);
  await a.page.locator('#lbSaveNotNow').click();
  await play(a, 3); await tick(a);
  await expect(bar(a)).toHaveCount(0);
  await a.page.evaluate(() => {
    const k = Object.keys(localStorage).find((n) => n.endsWith('limitless:cloudsaves:v1')), s = JSON.parse(localStorage.getItem(k));
    for (const site of Object.keys(s.later)) s.later[site] -= 7 * 86400000 + 1000;
    localStorage.setItem(k, JSON.stringify(s));
  });
  await play(a, 4); await tick(a);
  await expect(bar(a)).toContainText(ASK);
  await a.page.locator('#lbSaveNever').click();
  await play(a, 5); await tick(a);
  await expect(bar(a)).toHaveCount(0);
  expect(puts(g)).toBe(0);
  await a.context.close();
});

test('the question waits while the game has the keyboard', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await play(a, 1); await tick(a);
  const fr = await open(a);
  await a.page.waitForTimeout(2500);   // the look after leaving the page has run
  await fr.evaluate(() => window.api.play(2));
  await a.page.locator('#frame').focus();
  await tick(a);
  await a.page.waitForTimeout(1500);
  await expect(bar(a)).toHaveCount(0);
  await a.page.locator('#url').focus();
  await expect(bar(a)).toContainText(ASK);
  await a.page.locator('#frame').focus();   // back to the game: out of the way again
  await expect(bar(a)).toHaveCount(0);
  await a.context.close();
});

test('a restore cut off half way is never uploaded, and what the device had survives', async ({ browser }) => {
  const g = gate(), a = await device(browser, g), b = await device(browser, g);
  await play(b, 3);
  await play(a, 9); await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(1);
  await open(b);
  await b.page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === '_s_https://game.example_level' && v === '9') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
  });
  await b.page.locator('#lbSaveCloud').click();
  await expect(bar(b)).toContainText(/restore/i);
  expect(g.text(g.newest())).toContain('"level":"3"');   // this device's own progress went up first
  const sent = puts(g);
  await tick(b);
  await b.page.waitForTimeout(1000);
  expect(puts(g)).toBe(sent);
  await b.page.reload();
  await expect(b.page.locator('#url')).toBeVisible({ timeout: 30000 });
  await expect.poll(() => kept(b.page, 'level')).toBe('3');
  await a.context.close(); await b.context.close();
});

test('account page: the switch turns a site off and on again', async ({ browser }) => {
  const g = gate(), a = await device(browser, g);
  await play(a, 1); await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(1);
  await a.page.evaluate(() => window.LB_go('limitless://account'));
  const tile = a.page.locator('#lbAcSaves'), sw = tile.getByRole('button', { name: 'Back up game.example on this device' });
  await expect(tile).toContainText('Last backup');
  await expect(sw).toHaveAttribute('aria-pressed', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-pressed', 'false');
  await play(a, 2); await tick(a);
  expect(g.saves).toHaveLength(1);
  await a.page.evaluate(() => window.LB_go('limitless://account'));
  await sw.click();
  await expect(sw).toHaveAttribute('aria-pressed', 'true');
  await a.context.close();
});

// features.isolate with a host per site: the game's localStorage is the app's per-site store, its IndexedDB is on the view host.
const siteLevel = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('limitless:pagels:v1') || '{}')['https://game.example'] || {}).level);

test('isolated: progress travels, to an isolated device and to one that is not', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { isolated: true });
  await play(a, 7);
  await backUp(a.page);
  await expect(a.page.locator('#lbSaveBar')).toContainText('backed up');
  const sent = g.text(g.newest());
  expect(sent).toContain('"level":"7"');
  expect(sent).not.toContain('SECRET');
  const b = await device(browser, g, { isolated: true });
  await expect.poll(() => siteLevel(b.page)).toBe('7');
  expect(await read(b)).toEqual({ level: '7', token: null, when: 5000, bytes: [7, 2, 255], hero: [7, [7]], log: 'entry 7' });
  await expect(b.page.locator('#lbSaveBar')).toHaveCount(0);
  const c = await device(browser, g);
  await expect.poll(() => kept(c.page, 'level')).toBe('7');
  expect((await read(c)).hero).toEqual([7, [7]]);
  expect(a.errors.concat(b.errors, c.errors)).toEqual([]);
  await a.context.close(); await b.context.close(); await c.context.close();
});

test('isolated: a device with progress is asked first; restoring keeps its sign-in and backs its own up', async ({ browser }) => {
  const g = gate(), a = await device(browser, g, { isolated: true }), b = await device(browser, g, { isolated: true });
  await play(b, 3);
  await play(a, 9);
  await backUp(a.page);
  await expect.poll(() => g.saves.length).toBe(1);
  await open(b);
  await expect(b.page.locator('#lbSaveBar')).toContainText('use the progress from Chromebook');
  await b.page.evaluate(() => window.LB_saves.tick());
  expect(g.saves.length).toBe(1);
  expect((await read(b)).level).toBe('3');
  await b.page.locator('#lbSaveCloud').click();
  await expect.poll(() => siteLevel(b.page)).toBe('9');
  await expect.poll(() => g.saves.length).toBe(3);
  const got = await read(b);
  expect([got.level, got.hero[0], got.bytes[0], got.token]).toEqual(['9', 9, 9, 'SECRET-TOKEN-3']);
  expect(g.saves.map((x) => g.text(x)).some((t) => t.includes('"level":"3"'))).toBe(true);
  expect(a.errors.concat(b.errors)).toEqual([]);
  await a.context.close(); await b.context.close();
});
