const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// features.swDoc (docs/1.2/SWCURL-DESIGN.md 3): the frame document is served by sw.js from /~lb/doc/<appKey>.<docId>; requests of that frame to
// other origins come back to the app page and go through the proxy path (stubbed libcurl here, as in compat.spec.js).
// Network proof: context.route sees every request that reaches the network, from the page or from the worker, so a request that was
// bounced through the proxy never shows up there.

const O = 'https://lane.test';
const SETUP = `
  window.__net = { log: [], script: {} };
  window.__respond = (url, r) => { window.__net.script[url] = r; };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      window.__net.log.push({ url, h: o && o.headers });
      const r = window.__net.script[url] || { status: 404, headers: {}, body: 'nope' };
      const bytes = new TextEncoder().encode(r.body);
      return { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
  window.__count = (re) => window.__net.log.filter((x) => re.test(x.url)).length;
`;
const PAGE = `<html><head><title>lane</title>
<style>#b{width:4px;height:4px;background:url(${O}/bg.png)}</style></head>
<body><div id="b"></div><h1 id="h">hello</h1>
<script type="module">import('${O}/mod.js').then((m) => { window.__mod = m.default; }).catch((e) => { window.__modErr = String(e); });</script>
</body></html>`;

async function setup(page, context, features) {
  const direct = [];
  await context.route(O + '/**', (route) => { direct.push(route.request().url()); route.fulfill({ status: 418, body: 'direct' }); });
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, ...features } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  return { direct, errors };
}
async function load(page, html) {
  await page.evaluate(([o, html]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: html });
    __respond(o + '/mod.js', { headers: { 'content-type': 'application/javascript' }, body: 'export default 42;' });
    __respond(o + '/bg.png', { headers: { 'content-type': 'image/png' }, body: 'x' });
    LB_go(o + '/');
  }, [O, html]);
  await expect.poll(() => page.evaluate(() => (window.__lbPerf.cur ? window.__lbPerf.cur.marks.shown : 0) || 0), { timeout: 20000 }).toBeGreaterThan(0);
}
const pageFrame = (page) => page.frames().find((f) => /^blob:|\/~lb\/doc\//.test(f.url()));
// the frame navigates a moment after shown: wait for its /~lb/doc/ URL before using it
async function docFrame(page) {
  await expect.poll(() => { const f = pageFrame(page); return f ? f.url() : ''; }, { timeout: 10000 }).toMatch(/\/~lb\/doc\/[a-z0-9]+\.[a-z0-9]+$/);
  return pageFrame(page);
}

test('off by default: the frame is a blob: document and no lane starts', async ({ page, context }) => {
  const { direct } = await setup(page, context, {});
  expect(await page.evaluate(() => window.LB_features.swDoc)).toBe(false);
  await load(page, PAGE);
  await expect.poll(() => { const f = pageFrame(page); return f ? f.url() : ''; }, { timeout: 10000 }).toMatch(/^blob:/);   // the frame navigates a moment after shown
  expect(await page.evaluate(() => window.LB_swDoc.state)).not.toBe('ready');
  // the control: an inline <style> url() of another origin is fetched by the browser itself today (the leak the lane closes)
  await expect.poll(() => direct, { timeout: 15000 }).toContain(O + '/bg.png');
});

test('on: the frame is served from /~lb/doc/ and import() and inline CSS url() reach the proxy, nothing direct', async ({ page, context }) => {
  const { direct, errors } = await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await load(page, PAGE);
  const f = await docFrame(page);
  await expect.poll(() => f.evaluate(() => window.__mod), { timeout: 15000 }).toBe(42);
  await expect.poll(() => page.evaluate(() => window.__count(/\/bg\.png/)), { timeout: 15000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__count(/\/mod\.js/))).toBeGreaterThan(0);
  expect(direct).toEqual([]);
  expect(await page.evaluate(() => window.LB_swDoc.stats.bounced)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('on: the document is not served to a top-level navigation, and a missing one is a 404', async ({ page, context }) => {
  await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await load(page, PAGE);
  const url = (await docFrame(page)).url();
  const res = await page.request.get(url);
  expect(res.status()).toBe(404);   // fetch() from a page is not an iframe navigation: the worker leaves it to the server, which has no such file
  const tab = await context.newPage();
  const nav = await tab.goto(url);
  expect(nav.status()).toBe(404);
  expect(await tab.content()).not.toContain('hello');
});

test('on: a worker without the lane (older release) is detected and blob: documents are used', async ({ page, context }) => {
  await context.route('**/sw.js', (r) => r.fulfill({ contentType: 'application/javascript', body: "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil(self.clients.claim()));" }));
  await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('off');
  await load(page, PAGE);
  await expect.poll(() => { const f = pageFrame(page); return f ? f.url() : ''; }, { timeout: 10000 }).toMatch(/^blob:/);   // the frame navigates a moment after shown
});

test('on: features.sw = false keeps the lane off (blob: documents)', async ({ page, context }) => {
  await setup(page, context, { swDoc: true, sw: false });
  expect(await page.evaluate(() => window.LB_swDoc.start())).toBe(false);
  await load(page, PAGE);
  await expect.poll(() => { const f = pageFrame(page); return f ? f.url() : ''; }, { timeout: 10000 }).toMatch(/^blob:/);   // the frame navigates a moment after shown
});

// ---- TL-3 gaps ----
const NEST = `<html><head><title>nest</title></head><body><h1>outer</h1>
<iframe id="st" src="${O}/inner.html"></iframe>
<script>var d = document.createElement('iframe'); d.id = 'dy'; document.body.appendChild(d); d.src = '${O}/inner2.html';</script>
</body></html>`;
const INNER = (n) => `<html><head><style>#b{width:4px;height:4px;background:url(${O}/${n}.png)}</style></head><body><div id="b"></div><p id="p">inner</p></body></html>`;

test('on: cross-origin iframes (static and script-made) get their own lane document and their CSS url() is bounced', async ({ page, context }) => {
  const { direct } = await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await page.evaluate(([o, a, b]) => {
    __respond(o + '/inner.html', { headers: { 'content-type': 'text/html' }, body: a });
    __respond(o + '/inner2.html', { headers: { 'content-type': 'text/html' }, body: b });
    __respond(o + '/in1.png', { headers: { 'content-type': 'image/png' }, body: 'x' });
    __respond(o + '/in2.png', { headers: { 'content-type': 'image/png' }, body: 'x' });
  }, [O, INNER('in1'), INNER('in2')]);
  await load(page, NEST);
  await docFrame(page);
  await expect.poll(() => page.frames().map((f) => f.url().slice(0, 40)).join(' '), { timeout: 15000 }).toMatch(/(doc.*){3}/);
  await expect.poll(() => page.evaluate(() => window.__count(/\/in1\.png/) && window.__count(/\/in2\.png/)), { timeout: 15000 }).toBeGreaterThan(0);
  expect(direct).toEqual([]);
});

test('on: a dedicated worker made by a page is served by the lane and its fetch is bounced', async ({ page, context }) => {
  const { direct } = await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await page.evaluate((o) => {
    __respond(o + '/w.js', { headers: { 'content-type': 'application/javascript' }, body: "fetch('" + o + "/wdata.json').then((r) => r.text()).then((t) => postMessage('got:' + t)).catch((e) => postMessage('err:' + e));" });
    __respond(o + '/wdata.json', { headers: { 'content-type': 'application/json' }, body: 'W1' });
  }, O);
  await load(page, `<html><body><script>window.__w = null; var w = new Worker('${O}/w.js'); w.onmessage = function (e) { window.__w = e.data; };</script></body></html>`);
  const f = await docFrame(page);
  await expect.poll(() => f.evaluate(() => window.__w), { timeout: 15000 }).toBe('got:W1');
  expect(await page.evaluate(() => window.__count(/\/wdata\.json/))).toBeGreaterThan(0);
  expect(direct).toEqual([]);
});

test('on: a viewer page is a lane document', async ({ page, context }) => {
  await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await page.evaluate((o) => { __respond(o + '/note.txt', { headers: { 'content-type': 'text/plain' }, body: 'plain words' }); LB_go(o + '/note.txt'); }, O);
  await docFrame(page);
  expect(await page.evaluate(() => window.LB_swDoc.stats.docs)).toBeGreaterThan(0);
});

test('blobFallback: zero while the lane is ready, counted when the worker has no lane', async ({ page, context }) => {
  await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await load(page, PAGE);
  await docFrame(page);
  expect(await page.evaluate(() => window.LB_swDoc.stats.blobFallback)).toBe(0);
});

test('blobFallback: an older worker without the lane counts every blob document', async ({ page, context }) => {
  await context.route('**/sw.js', (r) => r.fulfill({ contentType: 'application/javascript', body: "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil(self.clients.claim()));" }));
  await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('off');
  await load(page, PAGE);
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.stats.blobFallback), { timeout: 10000 }).toBeGreaterThan(0);
});

test('edge: features.sw = false on the next load deletes lb-docs', async ({ page }) => {
  let features = { ownRelay: true, ownSockets: 4, swDoc: true };
  await page.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 'dev', sha: 'dev', features }) }));
  await boot(page, { features: null });
  await page.evaluate(() => window.LB_featuresReady);
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  expect(await page.evaluate(() => window.LB_swDoc.put('<p>x</p>'))).toMatch(/\/~lb\/doc\//);
  expect(await page.evaluate(() => caches.keys())).toContain('lb-docs');
  features = { ...features, sw: false };
  await page.reload();
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 15000 }).not.toContain('lb-docs');
});

test('edge: a worker killed while idle rebuilds the owner map (lbwho) and the lane keeps bouncing', async ({ page, context }) => {
  const { direct } = await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await load(page, PAGE);
  const f = await docFrame(page);
  await expect.poll(() => f.evaluate(() => window.__mod), { timeout: 15000 }).toBe(42);
  const cdp = await context.newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');
  await page.evaluate((o) => { __respond(o + '/late.js', { headers: { 'content-type': 'application/javascript' }, body: 'export default 7;' }); }, O);
  expect(await f.evaluate((o) => import(o + '/late.js').then((m) => m.default), O)).toBe(7);
  expect(direct).toEqual([]);
});

// Cold-visit regression (2026-12-19 item gate: cold shown +700 to +1000 ms, firstBytes +440 ms on every fixture): a stamped build with no
// worker yet must not register one, or start its shell precache, in the middle of the first page load. Like LB_swSync it waits for load plus
// LB_SW_DELAY; until then documents are blob: URLs and go() never waits for the lane. A visit that already has a worker is unchanged.
test('cold visit: no worker is registered and no document waits before load + LB_SW_DELAY, then the lane comes up', async ({ page, context }) => {
  await page.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: '9.9.9', sha: 'coldtest1', features: { ownRelay: true, ownSockets: 4, swDoc: true } }) }));
  await boot(page, { features: null, tourTimeout: 3000, init: () => { window.LB_BUILD_SHA = 'coldtest1'; window.LB_SW_DELAY = 12000; } });
  await page.evaluate(() => window.LB_featuresReady);
  const t0 = Date.now();
  const r = await page.evaluate(async () => { const t = performance.now(); const u = await window.LB_swDoc.put('<p>x</p>'); return { u, ms: performance.now() - t, regs: (await navigator.serviceWorker.getRegistrations()).length, state: window.LB_swDoc.state }; });
  expect(r.u).toBeNull();
  expect(r.ms).toBeLessThan(300);
  expect(r.regs).toBe(0);
  expect(r.state).not.toBe('ready');
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 30000 }).toBe('ready');
  expect(Date.now() - t0).toBeGreaterThan(3000);   // not before the delay (the page loaded a few seconds before t0)
  expect(await page.evaluate(() => window.LB_swDoc.put('<p>x</p>'))).toMatch(/\/~lb\/doc\//);
});

// Item gate 2026-12-21: a page shown as a blob: document (the lane was not ready yet) and then a lane document in the same frame. The old page's
// Navigation API 'navigate' listener saw the parent set frame.src to the /~lb/doc/ URL, posted it as a user navigation and go() fetched the lane URL
// through the relay (error card, code 52). A lane document URL is ours: the listener ignores it, like blob:.
test('a blob: page followed by a lane document in the same frame does not turn the lane URL into a navigation', async ({ page, context }) => {
  const { errors } = await setup(page, context, { swDoc: true });
  await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  await page.evaluate(() => { window.LB_swDoc.state = 'cold'; });   // the lane is not ready yet: the first page is a blob: document
  await load(page, PAGE);
  await expect.poll(() => { const f = pageFrame(page); return f ? f.url() : ''; }, { timeout: 10000 }).toMatch(/^blob:/);
  await page.evaluate(() => { window.LB_swDoc.state = 'ready'; });
  await page.evaluate((o) => { __respond(o + '/two', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>two</title></head><body><h1 id="two">two</h1></body></html>' }); LB_go(o + '/two'); }, O);
  await expect.poll(() => { const f = pageFrame(page); return f ? f.url() : ''; }, { timeout: 15000 }).toMatch(/\/~lb\/doc\//);
  await page.waitForTimeout(1500);   // the stray navigation message arrives a moment after the frame loads
  expect(await page.evaluate(() => document.getElementById('url').value)).toBe(O + '/two');
  expect(await page.evaluate(() => window.__count(/~lb\/doc/))).toBe(0);
  expect(await page.evaluate(() => (document.getElementById('frame').srcdoc || '').includes('Error - Limitless'))).toBe(false);
  expect(errors).toEqual([]);
});
