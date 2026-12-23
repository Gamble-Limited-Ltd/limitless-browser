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
  if (on) await isolate(page);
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

// What two proxied sites on the one view origin can still do to each other. The app is out of reach (asserted above); sites are not walled
// from each other without a host per site. This test records today's truth so a change is noticed.
test('switch on: two live sites share the view origin', async ({ page }) => {
  await open(page, true);
  await page.evaluate(() => {
    const site = (name) => `<html><head><title>${name}</title></head><body><button id="b" onclick="window.open('https://other.test/', 'w')">o</button><script>window.name = '${name}'; window.secret = '${name}-secret';
      new BroadcastChannel('c').onmessage = (e) => { window.heard = e.data; };</script></body></html>`;
    window.LB_net.curl.fetch = async (url) => { const bytes = new TextEncoder().encode(site(url.includes('other.test') ? 'b' : 'a')); return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => bytes.buffer.slice(0) }; };
    window.LB_go('https://a.test/');
  });
  const frameTitled = async (t) => { let hit; await expect.poll(async () => { for (const f of page.frames()) if (await f.title().catch(() => '') === t && f !== page.mainFrame()) { hit = f; return true; } return false; }).toBe(true); return hit; };
  const a = await frameTitled('a');
  await a.locator('#b').click();
  const b = await frameTitled('b');
  const r = await b.evaluate(() => {
    const t = (fn) => { try { return fn(); } catch (e) { return 'blocked'; } };
    const other = () => { for (let i = 0; i < window.parent.frames.length; i++) { try { const s = window.parent.frames[i].secret; if (s && s !== window.secret) return s; } catch (_) {} } return 'none'; };
    new BroadcastChannel('c').postMessage('from-b');
    return { siblings: t(other), named: t(() => { const w = window.open('', 'a'); return w && w.secret ? w.secret : 'none'; }), app: t(() => window.parent.document.title) };
  });
  await page.waitForTimeout(300);
  r.broadcast = await a.evaluate(() => window.heard || 'none');
  console.log(JSON.stringify(r));
  expect(r.app).toBe('blocked');
  expect(r).toMatchObject({ siblings: 'a-secret', broadcast: 'from-b' });
});

// Fails without the number check in the box model view, with the switch off as well: a page's message went into the app's markup.
test('the inspector box view takes numbers only from a page', async ({ page }) => {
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
