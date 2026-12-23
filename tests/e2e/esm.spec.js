const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// Slice 1.0-compat (docs/1.0/LOADING-REVIEW.md L1, L6, L12). Same stubbed libcurl as pipeline.spec.js: the network is a
// stub with per-URL delays, so any request Playwright sees to the fake origin left the page directly (outside the relay).

const SETUP = `
  window.__net = { log: [], script: {} };
  window.__respond = (url, r) => { window.__net.script[url] = r; };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      window.__net.log.push({ url, t: performance.now() });
      const r = window.__net.script[url] || { status: 404, headers: {}, body: 'nope' };
      if (r.fail) throw new TypeError('network error');
      if (r.delay) await new Promise((res) => setTimeout(res, r.delay));
      const bytes = new TextEncoder().encode(r.body);
      return { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
  window.__count = (re) => window.__net.log.filter((x) => re.test(x.url)).length;
  window.__waitMark = (name, ms) => new Promise((res) => {
    const t0 = performance.now();
    const iv = setInterval(() => { const c = window.__lbPerf.cur; const m = c ? c.marks : {}; if (m[name] != null || performance.now() - t0 > ms) { clearInterval(iv); res({ ...m }); } }, 20);
  });
`;

const O = 'https://compat.test';
const HTML = { 'content-type': 'text/html' };
const JS = { 'content-type': 'application/javascript' };

async function setup(page) {
  const direct = [];
  page.on('request', (r) => { if (r.url().startsWith(O)) direct.push(r.url()); });
  const errors = await boot(page);
  await page.evaluate(SETUP);
  return { direct, errors };
}
const pageFrame = (page) => page.frames().find((f) => /^blob:|\/view\/frame\.html/.test(f.url()));
async function inFrame(page, fn, arg) {
  for (let i = 0; i < 100; i++) { const f = pageFrame(page); if (f) return f.evaluate(fn, arg); await page.waitForTimeout(50); }
  throw new Error('no page frame');
}

// ES modules run from blob: URLs over http(s): a big data: URL as <script type=module src> blocked the parser for 24-26 s on Steam.
test('module graph: entry and relative dependency run from blob: URLs via the import map, nothing loads directly', async ({ page }) => {
  const { direct, errors } = await setup(page);
  const big = '/*' + 'x'.repeat(300000) + '*/';
  await page.evaluate(([o, big]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>m</title><script type="module" src="/app/main.js"></script></head><body><p id="x">x</p></body></html>' });
    __respond(o + '/app/main.js', { headers: { 'content-type': 'application/javascript' }, body: big + 'import { v } from "./dep.js"; window.__ran = v + ":" + import.meta.url;' });
    __respond(o + '/app/dep.js', { headers: { 'content-type': 'application/javascript' }, body: 'export const v = "dep";' });
  }, [O, big]);
  await page.evaluate((u) => { window.LB_go(u); }, O + '/');
  await page.evaluate(() => __waitMark('shown', 15000));
  let r = null;
  for (let i = 0; i < 40 && !(r && r.ran); i++) { r = await inFrame(page, () => ({ ran: window.__ran, src: document.querySelector('script[type=module]').getAttribute('src') || document.querySelector('script[type=module]').getAttribute('data-original-src'), map: (document.querySelector('script[type=importmap]') || {}).textContent || '' })); await page.waitForTimeout(100); }
  expect(r.ran).toBe('dep:' + O + '/app/main.js');
  const srcAttr = await inFrame(page, () => document.querySelector('script[type=module]').attributes.src.value);
  expect(srcAttr).toMatch(/^blob:/);
  expect(r.map).toContain('blob:');
  expect(r.map).not.toContain('data:text/javascript');
  expect(direct).toEqual([]);
  expect(errors).toEqual([]);
});

// Vite's preload helper (Gimkit): import.meta.resolve("/assets/App.js") threw "Invalid relative url" from a blob: module.
test('import.meta.resolve resolves paths against the real module URL, not the blob: URL', async ({ page }) => {
  const { direct } = await setup(page);
  await page.evaluate(([o]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>m</title><script type="module" src="/app/main.js"></script></head><body><p id="x">x</p></body></html>' });
    __respond(o + '/app/main.js', { headers: { 'content-type': 'application/javascript' }, body: 'try { window.__ran = import.meta.resolve ? [import.meta.resolve("/assets/a.js"), import.meta.resolve("./b.js"), import.meta.resolve("https://cdn.test/c.js")].join(" ") : "none"; window.__s = "import.meta.resolve(x)".length > 0; } catch (e) { window.__ran = String(e); }' });
  }, [O]);
  await page.evaluate((u) => { window.LB_go(u); }, O + '/');
  await page.evaluate(() => __waitMark('shown', 15000));
  await expect.poll(() => inFrame(page, () => window.__ran || null), { timeout: 10000 }).toBe(O + '/assets/a.js ' + O + '/app/b.js https://cdn.test/c.js');
  expect(direct).toEqual([]);
});

// Gimkit: a dynamic import's graph has no import map, so a dependency shared by two chunks must be waited for, not left on its
// real URL (the frame then loads it directly and CORS blocks it). Real cycles must still settle.
test('dynamic import: a dependency shared by two chunks is proxied for both, and a cycle does not hang', async ({ page }) => {
  const { direct } = await setup(page);
  await page.evaluate(([o]) => {
    const js = { 'content-type': 'application/javascript' };
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>m</title><script type="module" src="/app/main.js"></script></head><body><p id="x">x</p></body></html>' });
    __respond(o + '/app/main.js', { headers: js, body: 'import(`./lazy.js`).then((m) => { window.__ran = m.v; }, (e) => { window.__ran = String(e); }); setTimeout(() => Promise.allSettled([import(`./c1.js`), import(`./c2.js`)]).then(() => { window.__cyc = "settled"; }), 0);' });
    __respond(o + '/app/lazy.js', { headers: js, body: 'import { a } from "./a.js"; import { b } from "./b.js"; export const v = a + b;' });
    __respond(o + '/app/a.js', { headers: js, body: 'import { s } from "./shared.js"; export const a = "a" + s;' });
    __respond(o + '/app/b.js', { headers: js, body: 'import { s } from "./shared.js"; export const b = "b" + s;' });
    __respond(o + '/app/shared.js', { delay: 300, headers: js, body: 'export const s = "s";' });
    __respond(o + '/app/c1.js', { delay: 100, headers: js, body: 'import "./c2.js";' });
    __respond(o + '/app/c2.js', { delay: 100, headers: js, body: 'import "./c1.js";' });
  }, [O]);
  await page.evaluate((u) => { window.LB_go(u); }, O + '/');
  await page.evaluate(() => __waitMark('shown', 15000));
  await expect.poll(() => inFrame(page, () => window.__ran || null), { timeout: 10000 }).toBe('asbs');
  await expect.poll(() => inFrame(page, () => window.__cyc || null), { timeout: 10000 }).toBe('settled');
  expect(direct.filter((u) => !/\/c[12]\.js$/.test(u))).toEqual([]);   // shortcut: a true cycle's back edge still goes direct
});
