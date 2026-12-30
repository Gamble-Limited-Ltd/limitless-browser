const { test, expect } = require('@playwright/test');
const { boot, isolate, LEGACY_FEATURES } = require('./helpers');

// features.isolate (LB_FEATURE_ISOLATE, default false): proxied pages run on the view origin (here localhost, the app is 127.0.0.1).

const SITE = 'https://evil.test';
const PAGE = `<html><head><title>evil</title><script src="/a.js"></script></head><body style="height:4000px"><p>hi</p></body></html>`;
// The stub net records what left the app. bank.test answers like a site holding the member's session; api.bank.test-style CORS answers
// are under /cors (for evil.test, with credentials) and /open (any origin).
const NET = `
  window.__sent = [];
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      const h = {}; for (const [k, v] of Object.entries(o.headers || {})) h[k.toLowerCase()] = v;
      window.__sent.push({ url, method: o.method || 'GET', cookie: h.cookie || '', origin: h.origin || '' });
      let body = ${JSON.stringify(PAGE)}, headers = { 'content-type': 'text/html' };
      if (url.endsWith('/a.js')) { body = 'window.__ran = 1;'; headers = { 'content-type': 'application/javascript' }; }
      else if (url.startsWith('https://bank.test/')) {
        body = 'balance 12'; headers = { 'content-type': 'application/json' };
        if (url.includes('/cors')) headers = { ...headers, 'access-control-allow-origin': 'https://evil.test', 'access-control-allow-credentials': 'true' };
        if (url.includes('/frame')) headers = { 'content-type': 'text/html' };
      }
      const bytes = new TextEncoder().encode(body);
      return { status: 200, headers: new Headers(headers), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
`;
const JAR = [
  { n: 'sid', v: 'LAXSECRET', d: 'bank.test', ho: 1, p: '/', exp: null, http: 1 },
  { n: 'wid', v: 'NONE', d: 'bank.test', ho: 1, p: '/', exp: null, http: 1, ss: 'none' },
];
const APP = `http://127.0.0.1:${process.env.LB_E2E_PORT || '8599'}`;

async function open(page, on) {
  if (on) await isolate(page, { sites: on === 'sites' });
  const errors = await boot(page, { features: LEGACY_FEATURES, arg: JAR, init: (jar) => { if (window !== window.top) return; try { localStorage.setItem('limitless:cookies:v1', JSON.stringify(jar)); localStorage.setItem('limitless:secret', 'app-data'); localStorage.setItem('_s_https://evil.test_old', 'kept'); } catch (_) {} } });
  await page.evaluate(NET);
  await page.evaluate((u) => LB_go(u), SITE + '/');
  await expect.poll(async () => !!(await pageFrame(page))).toBe(true);
  return { errors, frame: await pageFrame(page) };
}
async function pageFrame(page) {
  for (const f of page.frames()) if (/view\/frame\.html|^blob:/.test(f.url()) && await f.evaluate(() => document.title === 'evil' && window.__ran === 1).catch(() => false)) return f;
  return null;
}

// Every attack of the "Reachable" list (docs/2.0/research/2026-12-23/engine-and-speed.md), as a hostile page's own script would try it.
const attack = (APP) => {
  const t = (fn) => { try { return fn(); } catch (e) { return 'blocked'; } };
  return (async () => ({
    appStorage: t(() => window.parent.localStorage.getItem('limitless:secret')),
    cookieJar: t(() => window.parent.localStorage.getItem('limitless:cookies:v1') === undefined ? 'x' : 'read'),
    nativeStorage: t(() => { const f = document.body.appendChild(document.createElement('iframe')); const v = f.contentWindow.localStorage.getItem('limitless:secret'); f.remove(); return v; }),
    appDom: t(() => window.top.document.getElementById('url') ? 'read' : 'none'),
    appCode: t(() => window.top.eval('1+1')),
    relayTok: t(() => typeof window.top.LB_relayTok),
    databases: (await indexedDB.databases()).map((d) => d.name).filter((n) => ['ProxyCache', 'LimitlessRewrite', 'gust_extensions'].includes(n)),
    appCache: await (async () => { try { return (await top.caches.keys()).length >= 0 ? 'open' : 'x'; } catch (e) { return 'blocked'; } })(),
    bank: await fetch('https://bank.test/me').then((r) => r.text(), () => 'blocked'),
    // the app's account routes, past the runtime's wrappers: the browser itself must keep the answer from us
    lb: await new Promise((done) => { const f = document.body.appendChild(document.createElement('iframe')); const X = new f.contentWindow.XMLHttpRequest(); X.onload = () => done(X.responseText); X.onerror = () => done('blocked'); X.withCredentials = true; X.open('GET', APP + '/_lb/me'); X.send(); }),
    cacheWrite: await (async () => { try { const c = await caches.open('lb-shell-test'); await c.put(APP + '/app/main.js', new Response('evil()')); return 'written'; } catch (e) { return 'refused'; } })(),
  }))();
};

test('switch off: a hostile page reaches the app (why the switch exists)', async ({ page }) => {
  test.skip(!!process.env.LB_E2E_FEATURES, 'the run forces the switch on');
  const { frame } = await open(page, false);
  const r = await frame.evaluate(attack, APP);
  expect(r).toMatchObject({ appStorage: 'app-data', cookieJar: 'read', appDom: 'read', appCode: 2, appCache: 'open', bank: 'balance 12' });
});

test('switch on: the app is out of reach', async ({ page }) => {
  const { errors, frame } = await open(page, true);
  expect(new URL(frame.url().replace(/^blob:/, '')).hostname).toBe('localhost');
  const r = await frame.evaluate(attack, APP);
  expect(r).toMatchObject({ appStorage: 'blocked', cookieJar: 'blocked', nativeStorage: null, appDom: 'blocked', appCode: 'blocked', relayTok: 'blocked', databases: [], appCache: 'blocked' });
  expect(r).toMatchObject({ bank: 'blocked', lb: 'blocked' });
  // the page wrote into its own origin's cache; the app's caches never saw it
  expect(await page.evaluate(async () => (await caches.keys()).includes('lb-shell-test'))).toBe(false);
  expect(await page.evaluate(() => window.LB_refused['no CORS permission'])).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('switch on: scripts run, per-site storage keeps old data, scroll and save page work', async ({ page }) => {
  const { frame } = await open(page, true);
  expect(await frame.evaluate(() => localStorage.getItem('old'))).toBe('kept');
  await frame.evaluate(() => localStorage.setItem('n', '1'));
  await expect.poll(() => page.evaluate(() => (localStorage.getItem('limitless:pagels:v1') || '').includes('"n":"1"'))).toBe(true);
  await frame.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(() => page.evaluate(() => document.getElementById('frame').__lbY)).toBe(500);
  expect(await page.evaluate(() => document.getElementById('frame').src)).toMatch(/^blob:http:\/\/127\.0\.0\.1/);
});

test('the view shell takes a document from the app origin and from no other parent', async ({ page }) => {
  await isolate(page);
  const view = `http://localhost:${process.env.LB_E2E_PORT || '8599'}`;
  await page.route('**/probe.html', (r) => r.fulfill({ contentType: 'text/html', body: '<title>probe</title>' }));
  const send = async (parent) => {
    await page.goto(parent + '/probe.html');
    await page.evaluate((src) => new Promise((done) => {
      const f = document.body.appendChild(document.createElement('iframe'));
      f.id = 'v';
      f.onload = () => done();   // 'ready' goes to the app origin only, so wait for the load instead
      f.src = src + '/view/frame.html#n';
    }), view);
    await page.evaluate(() => document.getElementById('v').contentWindow.postMessage({ lbview: 'doc', html: '<title>sent</title>' }, '*'));
    await page.waitForTimeout(300);
    return (await page.locator('#v').contentFrame().locator('title').textContent()) === 'sent';
  };
  expect(await send(`http://127.0.0.1:${process.env.LB_E2E_PORT || '8599'}`)).toBe(true);
  expect(await send(view)).toBe(false);   // a proxied page (view origin) cannot feed another shell
});

test('switch on: a page cannot speak for another site, and CORS works as in Chrome', async ({ page }) => {
  const { frame } = await open(page, true);
  const r = await frame.evaluate(async () => {
    window.top.postMessage({ t: 'cookieSet', origin: 'https://bank.test', cookie: 'planted=1' }, '*');
    window.top.postMessage({ t: 'lsSet', origin: 'https://bank.test', k: 'planted', v: '1' }, '*');
    window.top.postMessage({ t: 'n', u: 'limitless://settings' }, '*');
    window.top.postMessage({ t: 'uc', u: 'https://bank.test/login' }, '*');
    const get = (u, o) => fetch(u, o).then(async (x) => (x.type === 'opaque' ? 'opaque:' + (await x.text()) : x.text()), () => 'blocked');
    const raw = (opts) => new Promise((done) => {   // a forged request message, without the runtime's fetch in between
      const i = 1e9 + Math.floor(Math.random() * 1e6);
      addEventListener('message', (e) => { if (e.data && e.data.i === i) done(e.data.e || 'read'); });
      window.top.postMessage({ t: 'q', i, url: 'https://bank.test/me', opts }, '*');
    });
    return {
      plain: await get('https://bank.test/cors'),
      creds: await get('https://bank.test/cors', { credentials: 'include' }),
      noAcao: await get('https://bank.test/me', { credentials: 'include' }),
      noCors: await get('https://bank.test/me', { mode: 'no-cors' }),
      put: await get('https://bank.test/cors', { method: 'PUT', body: 'x' }),
      forged: await raw({ headers: { Cookie: 'x=1', Origin: 'https://bank.test' } }),
      forgedPost: await raw({ method: 'DELETE' }),
      frame: await new Promise((done) => { const f = document.body.appendChild(document.createElement('iframe')); f.src = 'https://bank.test/frame'; let n = 0; const t = setInterval(() => { const v = f.getAttribute('src') || f.srcdoc || ''; if (/^(data|blob):/.test(v) || ++n > 60) { clearInterval(t); done(v.startsWith('blob:') ? fetch(v).then((x) => x.text()) : decodeURIComponent(v)); } }, 100); }),
    };
  });
  expect(r).toMatchObject({ plain: 'balance 12', creds: 'balance 12', noAcao: 'blocked', noCors: 'opaque:', put: 'blocked' });
  expect(r.forged).not.toBe('read');
  expect(r.forgedPost).not.toBe('read');
  expect(r.frame).not.toMatch(/LAXSECRET|NONE/);
  const state = await page.evaluate(() => ({ sent: window.__sent, jar: localStorage.getItem('limitless:cookies:v1'), ls: localStorage.getItem('limitless:pagels:v1') || '', url: document.getElementById('url').value }));
  expect(state.jar).not.toMatch(/"d":"bank\.test"[^}]*planted|planted[^}]*"d":"bank\.test"/);
  expect(state.ls).not.toMatch(/"https:\/\/bank\.test":\{"planted"/);
  expect(state.url).toMatch(/evil\.test/);
  const bank = state.sent.filter((x) => x.url.startsWith('https://bank.test/'));
  expect(bank.some((x) => x.cookie.includes('LAXSECRET'))).toBe(false);   // cross-site: a Lax cookie never goes
  expect(bank.some((x) => x.cookie.includes('wid=NONE') && x.origin === 'https://evil.test')).toBe(true);   // credentials: include, SameSite=None
  expect(bank.some((x) => x.method === 'PUT' || x.method === 'DELETE')).toBe(false);
});

// Two sites at once: a.test (with a frame from other.test) opens b.test in a popup, its own www.a.test, and a sign-in popup.
// With one view host, sites reach each other (a record of today's truth); with a host per site they cannot.
const TWO = `
  window.__sites = (url) => {
    const host = new URL(url).hostname, name = url.endsWith('/inner') ? 'inner' : { 'a.test': 'a', 'www.a.test': 'www', 'b.test': 'b', 'other.test': 'ads', 'idp.test': 'idp' }[host];
    const open = (id, to) => '<button id="' + id + '" onclick="window.open(\\'https://' + to + '/\\', \\'' + id + '\\')">' + id + '</button>';
    return '<html><head><title>' + name + '</title></head><body>' + (name === 'a' ? open('b', 'b.test') + open('www', 'www.a.test') + open('idp', 'idp.test') + '<iframe src="https://other.test/"></iframe><iframe src="https://www.a.test/inner"></iframe>' : '') +
      '<script>window.name = "' + name + '"; window.secret = "' + name + '-secret"; new BroadcastChannel("c").onmessage = (e) => { window.heard = e.data; };' +
      ' addEventListener("message", (e) => { if (e.data && e.data.token) window.token = e.data.token; });' +
      (name === 'idp' ? ' window.opener.postMessage({ token: "signed-in" }, "*");' : '') + '</scr' + 'ipt></body></html>';
  };
  window.LB_net.curl.fetch = async (url) => { const bytes = new TextEncoder().encode(window.__sites(url)); return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => bytes.buffer.slice(0) }; };
`;
const titled = async (page, t) => {
  let hit;
  await expect.poll(async () => { for (const f of page.frames()) if (f !== page.mainFrame() && await f.evaluate(() => window.secret && document.title).catch(() => '') === t) { hit = f; return true; } return false; }, { timeout: 15000 }).toBe(true);
  return hit;
};
const probe = async () => {   // run in another site's page: what of a.test can it reach?
  const t = (fn) => { try { return fn(); } catch (e) { return 'blocked'; } };
  const other = () => { for (let i = 0; i < window.top.frames.length; i++) { try { const s = window.top.frames[i].secret; if (s && s !== window.secret) return s; } catch (_) {} } return 'none'; };
  new BroadcastChannel('c').postMessage('from-' + window.name);
  const raw = document.body.appendChild(document.createElement('iframe')).contentWindow;   // the browser's own storage, past the runtime's wrappers
  return {
    siblings: t(other), named: t(() => { const w = window.open('', 'a'); return w && w.secret ? w.secret : 'none'; }), parent: t(() => window.parent.document.title), app: t(() => window.top.document.title),
    storage: t(() => raw.localStorage.getItem('mine') || 'none'), idb: (await raw.indexedDB.databases()).some((d) => d.name === 'mine') ? 'seen' : 'none',
  };
};
const plant = () => new Promise((done) => { const raw = document.body.appendChild(document.createElement('iframe')).contentWindow; raw.localStorage.setItem('mine', 'a-data'); const q = raw.indexedDB.open('mine'); q.onsuccess = done; q.onerror = done; });
async function twoSites(page, on) {
  await open(page, on);
  await page.evaluate(TWO);
  await page.evaluate(() => window.LB_go('https://a.test/'));
  const a = await titled(page, 'a');
  await a.evaluate(plant);
  return a;
}

for (const on of [true, 'sites']) {
  test(`switch on (${on === true ? 'one view host' : 'a host per site'}): a frame from another site cannot reach its page`, async ({ page }) => {
    await twoSites(page, on);
    const ads = await titled(page, 'ads');
    const r = await ads.evaluate(() => { const t = (fn) => { try { return fn(); } catch (e) { return 'blocked'; } }; return { parent: t(() => window.parent.document.title), app: t(() => window.top.document.title), secret: t(() => window.parent.secret) }; });
    expect(r).toEqual({ parent: 'blocked', app: 'blocked', secret: 'blocked' });
  });
}

test('switch on, a host per site: two sites cannot reach each other', async ({ page }) => {
  const a = await twoSites(page, 'sites');
  await a.locator('#b').click();
  const b = await titled(page, 'b');
  const r = await b.evaluate(probe);
  await page.waitForTimeout(300);
  r.broadcast = await a.evaluate(() => window.heard || 'none');
  expect(r).toEqual({ siblings: 'none', named: 'none', parent: 'blocked', app: 'blocked', storage: 'none', idb: 'none', broadcast: 'none' });
  const host = (f) => new URL(f.url()).host, hostA = host(a);
  expect(hostA).toMatch(/^[a-z2-7]{12}(\.lb)?\.localhost:/);
  expect(host(b)).not.toBe(hostA);
  // the labels are stable and name nothing
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('limitless:isolabels:v1'))))).toEqual(expect.arrayContaining(['https:a.test', 'https:b.test']));
});

test('switch on, a host per site: a site keeps one host with its subdomains, and across visits', async ({ page }) => {
  const a = await twoSites(page, 'sites');
  const host = (f) => new URL(f.url()).host, hostA = host(a);
  await expect.poll(async () => (await Promise.all(page.frames().map((f) => f.evaluate(() => window.secret).catch(() => '')))).includes('inner-secret'), { message: 'the same-site frame loads' }).toBe(true);
  await a.locator('#www').click();
  const www = await titled(page, 'www');
  expect(host(www)).toBe(hostA);
  expect(await www.evaluate(() => document.body.appendChild(document.createElement('iframe')).contentWindow.localStorage.getItem('mine'))).toBe('a-data');
  await page.reload();
  await expect(page.locator('#url')).toBeVisible();
  await page.evaluate(TWO);
  await page.evaluate(() => window.LB_go('https://a.test/'));
  expect(host(await titled(page, 'a'))).toBe(hostA);
});

test('switch on, a host per site: a sign-in popup still answers its opener', async ({ page }) => {
  const a = await twoSites(page, 'sites');
  await a.locator('#idp').click();
  await expect.poll(() => a.evaluate(() => window.token || '')).toBe('signed-in');
});

test('switch on, one view host: two sites still reach each other (needs a host per site)', async ({ page }) => {
  const a = await twoSites(page, true);
  await a.locator('#b').click();
  const b = await titled(page, 'b');
  const r = await b.evaluate(probe);
  await page.waitForTimeout(300);
  r.broadcast = await a.evaluate(() => window.heard || 'none');
  console.log(JSON.stringify(r));
  expect(r).toMatchObject({ siblings: 'a-secret', app: 'blocked', storage: 'a-data', broadcast: 'from-b' });
});

// Fails without the number check in the box model view, with the switch off as well: a page's message went into the app's markup.
test('the inspector box view takes numbers only from a page', async ({ page }) => {
  test.skip(!!process.env.LB_E2E_FEATURES, 'with the switch on the inspector reads no page');
  await open(page, false);
  const html = await page.evaluate(async () => {
    const tab = document.querySelector('.elem-tab[data-tab="box"]');
    if (!document.getElementById('elemDetailContent') || !tab) return 'no inspector';
    document.getElementById('refreshElements').click();
    document.querySelector('.element-content').click();
    tab.click();
    window.postMessage({ type: 'limitless:boxResult', box: { marginLeft: '<img src=x onerror="window.__pwn=1">' } }, '*');
    await new Promise((r) => setTimeout(r, 300));
    return document.getElementById('elemDetailContent').innerHTML;
  });
  expect(html).toContain('margin');
  expect(html).not.toContain('<img');
});

// ── What the app used to do by reading the page's document ──────────────────────────────────────────
const serve = (body, type = 'text/html') => `window.LB_net.curl.fetch = async () => { const bytes = ${typeof body === 'string' && type === 'text/html' ? 'new TextEncoder().encode(' + JSON.stringify(body) + ')' : 'Uint8Array.from(atob(' + JSON.stringify(body) + '), (c) => c.charCodeAt(0))'}; return { status: 200, headers: new Headers({ 'content-type': '${type}' }), arrayBuffer: async () => bytes.buffer.slice(0) }; };`;
const frameWith = async (page, fn, arg) => {
  let hit;
  await expect.poll(async () => { for (const f of page.frames()) if (f !== page.mainFrame() && await f.evaluate(fn, arg).catch(() => false)) { hit = f; return true; } return false; }, { timeout: 20000 }).toBe(true);
  return hit;
};
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF').toString('base64');

test('switch on: the PDF viewer draws, with its own files and icons', async ({ page }) => {
  const errors = [];
  await open(page, true);
  page.on('console', (m) => { if (/CORS|blocked by|Failed to load/.test(m.text())) errors.push(m.text()); });
  await page.evaluate(serve(PDF, 'application/pdf'));
  await page.evaluate(() => window.LB_go('https://a.test/x.pdf'));
  const f = await frameWith(page, () => !!document.querySelector('canvas') && document.querySelector('canvas').width > 0);
  await expect.poll(() => f.evaluate(async () => (await document.fonts.load('900 16px "Font Awesome 6 Free"')).length)).toBeGreaterThan(0);
  expect(errors.filter((e) => /pdf|font|webfont/i.test(e))).toEqual([]);
});

test('switch on: find in page and tab mute work', async ({ page }) => {
  await open(page, true);
  await page.evaluate(serve('<html><head><title>w</title></head><body>needle hay needle<audio id="a"></audio></body></html>'));
  await page.evaluate(() => window.LB_go('https://a.test/'));
  const f = await frameWith(page, () => document.title === 'w');
  await page.keyboard.press('Control+f');
  await page.locator('#findInput').fill('needle');
  await expect.poll(() => f.evaluate(() => document.querySelectorAll('mark.lb-find-hl').length)).toBe(2);
  const tab = page.locator('.tab[data-tab-id]').first();
  await tab.click({ button: 'right' });
  await page.getByText('Mute Tab', { exact: true }).click();
  await expect.poll(() => f.evaluate(async () => { const v = document.body.appendChild(document.createElement('video')); v.dispatchEvent(new Event('play')); return v.muted; })).toBe(true);
});

// Split view (the Zen look's tab menu) puts another tab's built page into a second frame, which is all this does.
test('switch on: split view shows two isolated pages', async ({ page }) => {
  await open(page, 'sites');
  const first = await page.evaluate(() => document.getElementById('frame').src);
  await page.evaluate(serve('<html><head><title>w2</title></head><body>two</body></html>'));
  await page.evaluate(() => window.LB_go('https://c.test/'));
  await frameWith(page, () => document.title === 'w2');
  await page.evaluate((u) => { document.getElementById('zenSplitFrame').src = u; document.documentElement.classList.add('zen-split-on'); }, first);
  await expect.poll(async () => (await Promise.all(page.frames().map((x) => x.evaluate(() => document.title).catch(() => '')))).filter((t) => t === 'evil' || t === 'w2').sort()).toEqual(['evil', 'w2']);
});

for (const on of [true, 'sites']) {
  test(`switch on (${on === true ? 'one view host' : 'a host per site'}): Reset everything empties what sites stored on the view host`, async ({ page }) => {
    await open(page, on);
    await expect(async () => {   // the frame can still be mounting its document
      const f = await pageFrame(page);
      await f.evaluate(() => new Promise((done) => { const raw = document.body.appendChild(document.createElement('iframe')).contentWindow; raw.localStorage.setItem('mine', 'x'); raw.indexedDB.open('mine').onsuccess = (e) => { e.target.result.close(); done(); }; }));
    }).toPass();
    await page.evaluate(() => window.LB_iso.wipe());
    await (await pageFrame(page)).evaluate(() => { window.__old = 1; });
    await page.evaluate((u) => window.LB_go(u), SITE + '/');
    const again = await frameWith(page, () => document.title === 'evil' && window.__ran === 1 && !window.__old);
    expect(await again.evaluate(async () => { const raw = document.body.appendChild(document.createElement('iframe')).contentWindow; return [raw.localStorage.getItem('mine'), (await raw.indexedDB.databases()).some((d) => d.name === 'mine')]; })).toEqual([null, false]);
  });
}

test('switch on: a tab with typed text is not put to sleep', async ({ page }) => {
  await open(page, true);
  await page.evaluate(serve('<html><head><title>w</title></head><body><input id="i"></body></html>'));
  await page.evaluate(() => window.LB_go('https://a.test/'));
  const f = await frameWith(page, () => document.title === 'w');
  await f.locator('#i').fill('typed');
  await page.waitForTimeout(200);
  await page.locator('#newTab').click();
  await expect.poll(() => page.evaluate(() => window.LB_sleep.state()[0].dirty)).toBe(true);
  expect(await page.evaluate(() => window.LB_sleep.run(Date.now() + 3600000, 10))).toBe(0);
});
