const { test, expect } = require('@playwright/test');
const { boot, isolate, LEGACY_FEATURES } = require('./helpers');

// features.isolate (LB_FEATURE_ISOLATE, default false): proxied pages run on the view origin (here localhost, the app is 127.0.0.1).

const SITE = 'https://evil.test';
const PAGE = `<html><head><title>evil</title><script src="/a.js"></script></head><body style="height:4000px"><p>hi</p></body></html>`;
const NET = `
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url) {
      const r = url.endsWith('/a.js') ? { type: 'application/javascript', body: 'window.__ran = 1;' }
        : url.startsWith('https://bank.test/') ? { type: 'text/plain', body: 'balance 12' }
        : { type: 'text/html', body: ${JSON.stringify(PAGE)} };
      const bytes = new TextEncoder().encode(r.body);
      return { status: 200, headers: new Headers({ 'content-type': r.type }), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
`;

async function open(page, on) {
  if (on) await isolate(page);
  const errors = await boot(page, { features: LEGACY_FEATURES, init: () => { if (window !== window.top) return; try { localStorage.setItem('limitless:secret', 'app-data'); localStorage.setItem('_s_https://evil.test_old', 'kept'); } catch (_) {} } });
  await page.evaluate(NET);
  await page.evaluate((u) => LB_go(u), SITE + '/');
  await expect.poll(async () => !!(await pageFrame(page))).toBe(true);
  return { errors, frame: await pageFrame(page) };
}
async function pageFrame(page) {
  for (const f of page.frames()) if (f.url().startsWith('blob:') && await f.evaluate(() => document.title === 'evil' && window.__ran === 1).catch(() => false)) return f;
  return null;
}

// Every attack of the "Reachable" list (docs/2.0/research/2026-12-23/engine-and-speed.md), as a hostile page's own script would try it.
const attack = () => {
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
  }))();
};

test('switch off: a hostile page reaches the app (why the switch exists)', async ({ page }) => {
  test.skip(!!process.env.LB_E2E_FEATURES, 'the run forces the switch on');
  const { frame } = await open(page, false);
  const r = await frame.evaluate(attack);
  expect(r).toMatchObject({ appStorage: 'app-data', cookieJar: 'read', appDom: 'read', appCode: 2, appCache: 'open', bank: 'balance 12' });
  expect(await page.evaluate(() => document.getElementById('lbIsoMint'))).toBeNull();
});

test('switch on: the app is out of reach', async ({ page }) => {
  const { errors, frame } = await open(page, true);
  expect(new URL(frame.url().slice(5)).hostname).toBe('localhost');
  const r = await frame.evaluate(attack);
  expect(r).toMatchObject({ appStorage: 'blocked', cookieJar: 'blocked', nativeStorage: null, appDom: 'blocked', appCode: 'blocked', relayTok: 'blocked', databases: [], appCache: 'blocked' });
  // Still open, stage 2: the app answers any page's `q` message, so another site can be read with the member's cookies.
  expect(r.bank).toBe('balance 12');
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
    return page.frames().some((f) => f.url().startsWith('blob:'));
  };
  expect(await send(`http://127.0.0.1:${process.env.LB_E2E_PORT || '8599'}`)).toBe(true);
  expect(await send(view)).toBe(false);   // a proxied page (view origin) cannot feed another shell
});
