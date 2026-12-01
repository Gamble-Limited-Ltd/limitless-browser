const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// LD-1 measurement: __lbPerf mark vpImages (all images in the first viewport loaded) and run.cls (layout shift of the first 5 s).
// Mark-only: nothing here changes how the page loads. The network is a stub on the libcurl session, as in pipeline.spec.js.
const SETUP = `
  window.__script = {};
  window.__respond = (url, r) => { window.__script[url] = r; };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url) {
      const r = window.__script[url] || { status: 404, headers: {}, body: 'nope' };
      if (r.delay) await new Promise((res) => setTimeout(res, r.delay));
      const bytes = new TextEncoder().encode(r.body);
      return { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
  window.__waitRun = (key, ms) => new Promise((res) => {
    const t0 = performance.now();
    const iv = setInterval(() => { const c = window.__lbPerf.cur; const v = c && (key === 'cls' ? c.cls : c.marks[key]); if (v != null || performance.now() - t0 > ms) { clearInterval(iv); res(v == null ? null : v); } }, 20);
  });
`;
const O = 'https://vp.test';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="red"/></svg>';

async function setup(page) {
  const errors = await boot(page);
  await page.evaluate(SETUP);
  return errors;
}

function html(inView, below) {
  let b = '<h1>t</h1>';
  for (let i = 0; i < inView; i++) b += '<img src="/in' + i + '.svg" width="300" height="100" style="display:block">';
  b += '<div style="height:3000px"></div>';
  for (let i = 0; i < below; i++) b += '<img src="/low' + i + '.svg" width="300" height="100" style="display:block">';
  return '<html><head><title>t</title></head><body>' + b + '</body></html>';
}

test('vpImages waits for the in-view images only, and cls is recorded', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async ([o, doc, svg]) => {
    LB_features.lazyImg = false; // below-fold images are fetched too, so the mark must not wait for them
    const img = (delay) => ({ headers: { 'content-type': 'image/svg+xml' }, body: svg, delay });
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: doc });
    [200, 700, 1300].forEach((d, i) => __respond(o + '/in' + i + '.svg', img(d)));
    for (let i = 0; i < 10; i++) __respond(o + '/low' + i + '.svg', img(6000));
    LB_go(o + '/');
    const vp = await __waitRun('vpImages', 5000);
    const marks = { ...__lbPerf.cur.marks }, n = __lbPerf.cur.vpImagesN;
    const cls = await __waitRun('cls', 9000);
    return { vp, marks, n, cls };
  }, [O, html(3, 10), SVG]);
  expect(r.vp).not.toBeNull();
  expect(r.vp).toBeGreaterThanOrEqual(1300);
  expect(r.vp).toBeLessThan(5000);
  expect(r.marks.shown).toBeLessThanOrEqual(r.vp);
  expect(r.marks.load == null || r.marks.load < r.vp + 5000).toBe(true);
  expect(r.n).toBe(3);
  expect(typeof r.cls).toBe('number');
});

test('a page with no images in view marks vpImages at shown', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async ([o]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>t</title></head><body><h1>t</h1><p>no images</p></body></html>' });
    LB_go(o + '/');
    const vp = await __waitRun('vpImages', 5000);
    return { vp, shown: __lbPerf.cur.marks.shown, n: __lbPerf.cur.vpImagesN };
  }, [O]);
  expect(r.vp).not.toBeNull();
  expect(r.vp).toBe(r.shown);
  expect(r.n).toBe(0);
});
