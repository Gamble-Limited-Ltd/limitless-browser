const { test, expect } = require('@playwright/test');
const http = require('http');
const { boot } = require('./helpers');
const { setup } = require('./s3-helpers');
const { startWisp } = require('./wispserver');

// features.stallRescue: second try for a page with no response head, a wedged libcurl Worker restarts, a dead in-flight entry is
// never joined, the reconnect wait is capped, and slow pages name their slowest step.
const O = 'https://sr.test';

// The first session (LB_net.curl) hangs for URLs with "hang" in them; the second session (LB_net.second) answers at once.
async function hedge(page, on = true) {
  const errors = await setup(page);
  await page.evaluate((on) => {
    LB_features.stallRescue = on;
    LB_deadlines.second = 300;
    window.__second = []; window.__aborted = 0;
    const first = LB_net.curl.fetch;
    LB_net.curl.fetch = (u, o) => {
      if (!/hang/.test(u)) return first(u, o);
      __net.log.push({ url: u, method: o.method });
      return new Promise((_, rj) => o.signal.addEventListener('abort', () => { window.__aborted++; rj(new DOMException('Aborted', 'AbortError')); }));
    };
    LB_net.second = async () => ({
      active_requests: 0, close() {}, set_connections() {},
      async fetch(u) {
        __second.push(u);
        return { status: 200, headers: new Headers([['content-type', 'text/html'], ['set-cookie', 'win=2; Path=/']]), arrayBuffer: async () => new TextEncoder().encode('<h1>rescued</h1>').buffer };
      },
    });
  }, on);
  return errors;
}
const shown = (page) => page.evaluate(() => __waitMark('shown', 5000).then((m) => m.shown != null));

test('a page with no response head gets one second try: it shows, the loser is aborted, one cookie set', async ({ page }) => {
  const errors = await hedge(page);
  await page.evaluate((o) => LB_go(o + '/hang'), O);
  await expect(page.frameLocator('#frame').locator('h1')).toHaveText('rescued', { timeout: 8000 });
  expect(await page.evaluate(() => [__second.length, __count(/hang/), __aborted])).toEqual([1, 1, 1]);
  expect(await page.evaluate((o) => LB_queueFetch(o + '/next').then(() => __net.log.at(-1).headers.cookie), O)).toBe('win=2');
  expect(errors).toEqual([]);
});

test('a fast page sends exactly one request', async ({ page }) => {
  await hedge(page);
  await page.evaluate((o) => { __respond(o + '/fast', { headers: { 'content-type': 'text/html' }, body: '<h1>fast</h1>' }); LB_go(o + '/fast'); }, O);
  expect(await shown(page)).toBe(true);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => [__second.length, __count(/fast$/)])).toEqual([0, 1]);
});

test('a POST never gets a second try', async ({ page }) => {
  await hedge(page);
  await page.evaluate((o) => LB_goPost(o + '/hang', 'a=1'), O);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => [__second.length, __count(/hang/)])).toEqual([0, 1]);
});

test('switch off: a hung page is left to the deadline, no second request', async ({ page }) => {
  await hedge(page, false);
  await page.evaluate((o) => LB_go(o + '/hang'), O);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => [__second.length, __count(/hang/)])).toEqual([0, 1]);
});

test('a body that never ends after an abort: the slot is freed and a later load does not join the dead request', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async (o) => {
    LB_features.stallRescue = true;
    let n = 0;
    LB_net.curl.fetch = async () => { const hang = ++n === 1; return { status: 200, headers: new Headers(), arrayBuffer: () => (hang ? new Promise(() => {}) : Promise.resolve(new ArrayBuffer(2))) }; };
    const ac = new AbortController();
    const a = LB_queueFetch(o + '/x', { signal: ac.signal }).then(() => 'ok', (e) => e.name);
    await new Promise((res) => setTimeout(res, 100));
    ac.abort();
    const b = LB_queueFetch(o + '/x').then((x) => x.status, (e) => e.name);
    const late = new Promise((res) => setTimeout(res, 2000, 'stuck'));
    return { a: await Promise.race([a, late]), b: await Promise.race([b, late]), slots: LB_queueState().fetching };
  }, O);
  expect(r).toEqual({ a: 'AbortError', b: 200, slots: 0 });
});

test('a slow reconnect does not hold the page load past the cap', async ({ page }) => {
  await setup(page);
  await page.evaluate((o) => {
    LB_features.stallRescue = true; LB_deadlines.reconnect = 300;
    window.LB_swapSession = () => new Promise(() => {});
    __respond(o + '/r', { headers: { 'content-type': 'text/html' }, body: '<h1>r</h1>' });
    window.dispatchEvent(new Event('online'));
    LB_go(o + '/r');
  }, O);
  expect(await shown(page)).toBe(true);
});

test('a page shown after more than 5 s names its slowest step, without the site', async ({ page }) => {
  let body = null;
  await page.route('**/_lb/perf', (r) => { body = r.request().postDataJSON(); r.fulfill({ body: '{}' }); });
  await setup(page);
  await page.evaluate(() => {
    LB_features.stallRescue = true; window.LB_member = { membership: 'on' }; Math.random = () => 0;
    const c = __lbPerf.start('https://secret.test/'); c.t0 -= 9000; c.marks.firstBytes = 8000; __lbPerf.mark('shown');
  });
  await expect.poll(() => body).not.toBeNull();
  expect(body.slowDocMs).toBe(8000);
  expect(JSON.stringify(body)).not.toContain('secret');
});

// ── Worker watchdog: real libcurl over a local WISP relay ──
let wisp, web, port;
test.beforeAll(async () => {
  wisp = await startWisp();
  web = http.createServer((req, res) => {
    if (req.url === '/slow') { res.writeHead(200, { 'content-length': 10 }); res.write('abc'); }
    else res.end('hello ' + req.url);
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  port = web.address().port;
});
test.afterAll(async () => { web.closeAllConnections(); await new Promise((r) => web.close(r)); await wisp.close(); });

// The first Worker stops hearing anything once it is asked for /wedge (a Worker served by page.route could not reach localhost, so this
// is done on the page side). A restarted Worker is a normal one.
async function worker(page, stallRescue) {
  const init = () => {
    const Real = window.Worker; let n = 0;
    window.Worker = class extends Real {
      constructor(url, o) { super(url, o); this.first = /curl-worker/.test(url) && !n++; }
      postMessage(m, t) { if (this.first && /wedge/.test(m && m.url)) this.dead = true; if (!this.dead) super.postMessage(m, t); }
    };
  };
  await boot(page, { init, features: { ownRelay: true, ownSockets: 4, curlWorker: true, stallRescue } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => { LB_deadlines.ping = 400; LB_deadlines.pong = 200; const swap = window.LB_swapSession; window.LB_swapSession = () => swap(u); return swap(u); }, wisp.url);   // a reconnect uses WISP, point it at the test relay too
}
const get = (page, p) => page.evaluate(async ([p, port]) => {
  try { const r = await window.LB_queueFetch('http://127.0.0.1:' + port + p); return new TextDecoder().decode(r.buf); } catch (e) { return 'err: ' + e.message; }
}, [p, port]);

test('a wedged Worker is restarted and the next requests load', async ({ page }) => {
  await worker(page, true);
  expect(await get(page, '/a')).toBe('hello /a');
  expect(await get(page, '/wedge')).toBe('hello /wedge');   // retried on the new Worker
  expect(await get(page, '/b')).toBe('hello /b');
  expect(await page.evaluate(() => [LB_CurlWorker.restarts, LB_CurlWorker.available()])).toEqual([1, true]);
});

test('a slow site with a live Worker is not restarted', async ({ page }) => {
  await worker(page, true);
  await page.evaluate((port) => { window.LB_queueFetch('http://127.0.0.1:' + port + '/slow').catch(() => {}); }, port);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => [LB_CurlWorker.restarts, LB_CurlWorker.open()])).toEqual([0, 1]);
});
