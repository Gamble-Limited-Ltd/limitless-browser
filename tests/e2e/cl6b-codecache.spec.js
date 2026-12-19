const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// CL-6 step B (features.codeCache, needs features.swDoc): a rewritten script is served from a stable same-origin
// /~lb/js/<sha>.<rwtag>.js lane URL (Cache Storage lb-js) instead of a fresh blob: URL, so V8's code cache can reuse it across visits.
const O = 'https://cc.test';
const PAGE = (t, n) => `<html><head><title>${t}</title><script src="/${n}"></script></head><body><h1>${t}</h1></body></html>`;
const SETUP = `
  window.__net = { log: [], script: {} };
  window.__respond = (url, r) => { window.__net.script[url] = r; };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      window.__net.log.push({ url });
      const r = window.__net.script[url] || { status: 404, headers: {}, body: 'nope' };
      const bytes = new TextEncoder().encode(r.body);
      return { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
`;
async function start(page, features) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, instantBack: false, ...features } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  if (features.swDoc) await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
}
async function visit(page, js, name = 'app.js') {   // a changed script is a new URL: the proxy's response cache keeps the old body per URL
  await page.evaluate(([o, js, html, name]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: html });
    __respond(o + '/' + name, { headers: { 'content-type': 'application/javascript' }, body: js });
    LB_go(o + '/');
  }, [O, js, PAGE('p', name), name]);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const f = page.frames().find((x) => /^blob:|\/~lb\/doc\//.test(x.url()));
  return f.evaluate(() => (/ src="([^"]+)"/.exec(document.querySelector('script[data-original-src]').outerHTML) || [])[1]);
}

test('codeCache + swDoc: the same script gets the same lane URL on two visits, one store; a changed script gets a new URL', async ({ page }) => {
  await start(page, { swDoc: true, codeCache: true });
  const a = await visit(page, 'window.__v = 1;');
  expect(a).toMatch(/^https?:\/\/[^/]+\/~lb\/js\/[0-9a-f]{64}\.[0-9a-f]{8}\.js$/);
  const puts = await page.evaluate(() => LB_swDoc.stats.codePuts);
  const b = await visit(page, 'window.__v = 1;');
  expect(b).toBe(a);
  expect(await page.evaluate(() => LB_swDoc.stats.codePuts)).toBe(puts);   // second visit stored nothing new
  const c = await visit(page, 'window.__v = 2;', 'app2.js');
  expect(c).not.toBe(a);
  expect(await page.evaluate(() => window.LB_swDoc.stats.codePuts)).toBe(puts + 1);
  const f = page.frames().find((x) => /\/~lb\/doc\//.test(x.url()));
  expect(await f.evaluate(() => window.__v)).toBe(2);
  // lane only: a top-level fetch of the script is not served
  expect((await page.request.get(c)).status()).toBe(404);
});

test('codeCache off: blob: script URLs as before', async ({ page }) => {
  await start(page, { swDoc: true, codeCache: false });
  expect(await visit(page, 'window.__v = 1;')).toMatch(/^blob:/);
});

test('codeCache on but swDoc off: blob: script URLs as before', async ({ page }) => {
  await start(page, { swDoc: false, codeCache: true });
  expect(await visit(page, 'window.__v = 1;')).toMatch(/^blob:/);
});
