const { test, expect } = require('@playwright/test');
const { boot, isolate } = require('./helpers');

// LD-3b behind the wall (features.streamDoc with features.isolate): the view shell writes the page into its own window as it arrives.
const O = 'https://stream.test';
const NET = `
  window.__net = { script: {}, calls: {}, sentLast: 0 };
  window.__respond = (url, r) => { window.__net.script[url] = r; };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url) {
      const n = (window.__net.calls[url] = (window.__net.calls[url] || 0) + 1);
      const r = window.__net.script[url] || { status: 404, headers: {}, body: 'nope' };
      const enc = new TextEncoder(), parts = (r.chunks || [r.body]).map((c) => enc.encode(c));
      const resp = { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => new Blob(parts).arrayBuffer() };
      if (r.chunks) resp.body = new ReadableStream({ async start(c) {
        for (let i = 0; i < parts.length; i++) {
          if (i) await new Promise((res) => setTimeout(res, r.gap || 300));
          if (r.failAt === i && n === 1) { c.error(new TypeError('boom')); return; }
          if (i === parts.length - 1) window.__net.sentLast = Date.now();
          c.enqueue(parts[i]);
        }
        c.close();
      } });
      return resp;
    },
  };
`;
const HTML = { 'content-type': 'text/html; charset=utf-8' };

async function setup(page, streamDoc = true) {
  await isolate(page, { sites: true });
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, streamDoc } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(NET);
  return errors;
}
const load = (page, r, path = '/') => page.evaluate(([u, r]) => { __respond(u, r); LB_go(u); }, [O + path, r]);
async function inPage(page, sel, ms = 15000) {
  let hit = null;
  await expect.poll(async () => {
    for (const f of page.frames()) if (/\/view\/frame\.html/.test(f.url()) && await f.evaluate((s) => !!document.querySelector(s), sel).catch(() => false)) { hit = f; return true; }
    return false;
  }, { timeout: ms, intervals: [25] }).toBe(true);
  return hit;
}
const streamed = (page) => page.evaluate(() => document.getElementById('frame').dataset.lbStreamed || '');

test('the page shows on its own address while the rest is still arriving', async ({ page }) => {
  const errors = await setup(page);
  await load(page, { headers: HTML, gap: 500, chunks: ['<!doctype html><html><head><title>Fish &amp; chips</title></head><body><h1 id="first">one</h1>', '<p>two</p>', '<p>three</p>', '<p id="last">end</p></body></html>'] });
  const f = await inPage(page, '#first');
  expect(await page.evaluate(() => window.__net.sentLast)).toBe(0);
  expect(new URL(f.url()).hostname).toMatch(/^[a-z2-7]{12}\.localhost$/);
  await inPage(page, '#last');
  await expect.poll(() => streamed(page)).toBe('1');
  await page.waitForFunction(() => { const m = window.__lbPerf.cur.marks; return m.load != null && m.shown != null && m.load >= m.shown; });
  expect(await page.evaluate(() => { try { return !!document.getElementById('frame').contentDocument; } catch (_) { return false; } })).toBe(false);
  await expect(page.locator('#tabTitle, .tab.active').filter({ hasText: 'Fish & chips' }).first()).toBeVisible();
  expect(await page.evaluate((u) => window.__net.calls[u], O + '/')).toBe(1);
  expect(errors).toEqual([]);
});

test('scripts and styles that need app-made files run in order, and the page gets its load event once', async ({ page }) => {
  const errors = await setup(page);
  await page.evaluate((o) => {
    __respond(o + '/a.js', { headers: { 'content-type': 'application/javascript' }, body: 'window.__order.push("ext");' });
    __respond(o + '/s.css', { headers: { 'content-type': 'text/css' }, body: '#x{color:rgb(1,2,3);background:url(/b.png)}' });
    __respond(o + '/b.png', { headers: { 'content-type': 'image/png' }, body: 'png' });
  }, O);
  await load(page, { headers: HTML, gap: 150, chunks: ['<!doctype html><html><head><title>o</title><script>window.__order=["a"];window.__loads=0;addEventListener("load",()=>window.__loads++)</script><link rel="stylesheet" href="/s.css">', '<script src="/a.js"></scr', 'ipt><script>window.__order.push("b")</script></head><body class="k">', '<p id="x">x</p>', '</body></html>'] });
  const f = await inPage(page, '#x');
  await expect.poll(() => f.evaluate(() => window.__order.join())).toBe('a,ext,b');
  await expect.poll(() => f.evaluate(() => window.__loads)).toBe(1);
  expect(await f.evaluate(() => [getComputedStyle(document.getElementById('x')).color, document.body.className])).toEqual(['rgb(1, 2, 3)', 'k']);
  expect(await f.evaluate(() => document.documentElement.outerHTML.includes('blob:http://127.0.0.1'))).toBe(false);   // no address of the app's left in it
  expect(errors).toEqual([]);
});

test('a break in the middle falls back to the whole page, on the same address', async ({ page }) => {
  const errors = await setup(page);
  await load(page, { headers: HTML, gap: 150, failAt: 2, chunks: ['<!doctype html><html><head><title>f</title><script>1</script></head><body><h1 id="h">h</h1>', '<p>1</p>', '<p>2</p>', '<p id="last">end</p></body></html>'] });
  const f = await inPage(page, '#last');
  expect(await f.evaluate(() => document.querySelectorAll('h1').length)).toBe(1);
  expect(new URL(f.url()).hostname).toMatch(/^[a-z2-7]{12}\.localhost$/);
  expect(await page.evaluate((u) => window.__net.calls[u], O + '/')).toBe(2);
  expect(errors).toEqual([]);
});

test('a hostile page cannot reach the channel or put its own text in the next page', async ({ page }) => {
  const errors = await setup(page);
  // It traps everything the shell touches after the first part is written, then tries what it caught.
  const grab = `window.__got = [];
    for (const [o, k] of [[MessagePort.prototype, 'close'], [MessagePort.prototype, 'postMessage'], [MessagePort.prototype, 'start'], [Promise.prototype, 'then'], [document, 'write'], [Document.prototype, 'write'], [document, 'close'], [Document.prototype, 'close'], [String.prototype, 'replace'], [Blob.prototype, 'text']]) {
      const real = o[k]; o[k] = function (...a) { if (this instanceof MessagePort) window.__got.push(this); for (const x of a) if (x instanceof MessagePort) window.__got.push(x); return real.apply(this, a); };
    }
    Object.defineProperty(MessagePort.prototype, 'onmessage', { set() { window.__got.push(this); } });
    addEventListener('message', (e) => { if (e.ports && e.ports.length) window.__got.push(...e.ports); }, true);
    parent.postMessage({ lbview: 'ready', n: location.hash.slice(1) }, '*');`;
  await load(page, { headers: HTML, gap: 200, chunks: [`<!doctype html><html><head><title>evil</title><script>${grab}</script></head><body><h1 id="e1">e</h1>`, '<p>x</p>', '<p id="e2">e</p></body></html>'] });
  const f = await inPage(page, '#e2');
  await expect.poll(() => streamed(page)).toBe('1');
  expect(await f.evaluate(() => window.__got.length)).toBe(0);
  await page.evaluate((o) => { __respond(o + '/two', { headers: { 'content-type': 'text/html' }, gap: 200, chunks: ['<html><head><title>t</title><script>1</script></head><body><h1 id="n1">n</h1>', '<p id="n2">n</p></body></html>'] }); LB_go(o + '/two'); }, O);
  const g = await inPage(page, '#n2');
  expect(await g.evaluate(() => [!!document.getElementById('e1'), typeof window.__got])).toEqual([false, 'undefined']);   // a fresh window
  expect(errors).toEqual([]);
});

test('Back to a streamed page works, and a page host that does not answer still ends in the normal path', async ({ page }) => {
  const errors = await setup(page);
  await load(page, { headers: HTML, gap: 100, chunks: ['<!doctype html><html><head><title>one</title><script>1</script></head><body><h1 id="one">1</h1>', '</body></html>'] });
  await inPage(page, '#one');
  await expect.poll(() => streamed(page)).toBe('1');
  await load(page, { headers: HTML, gap: 100, chunks: ['<!doctype html><html><head><title>two</title><script>1</script></head><body><h1 id="two">2</h1>', '</body></html>'] }, '/two');
  await inPage(page, '#two');
  await expect.poll(() => page.evaluate(() => document.getElementById('statusText').textContent)).toBe('Ready');
  await page.evaluate(() => document.getElementById('back').click());
  await inPage(page, '#one');
  // the first request for the shell never answers
  let held = 0;
  await page.context().route('**/view/frame.html*', (route) => (held++ ? route.fallback() : new Promise(() => {})));
  await load(page, { headers: HTML, gap: 100, chunks: ['<!doctype html><html><head><title>s</title><script>1</script></head><body><h1 id="slow">s</h1>', '</body></html>'] }, '/slow');
  await inPage(page, '#slow', 20000);
  expect(await page.evaluate((u) => window.__net.calls[u], O + '/slow')).toBe(1);   // the download is kept
  expect(errors).toEqual([]);
});

// The shell's address alternates between two so that each page is a real load. Counting pages that never came up made the third one
// "the same address": nothing loaded, and the first page stayed on screen under the new one's address.
for (const on of [true, false]) test('leaving a page before it came up shows the new one, streaming ' + (on ? 'on' : 'off'), async ({ page }) => {
  const errors = await setup(page, on);
  const doc = (id) => ({ headers: HTML, gap: 50, chunks: [`<!doctype html><html><head><title>${id}</title><script>1</script></head><body><h1 id="${id}">x</h1>`, '</body></html>'] });
  await load(page, doc('one'), '/one');
  await inPage(page, '#one');
  let hold = true, asked = 0;
  await page.context().route('**/view/frame.html*', (route) => { asked++; return hold ? new Promise(() => {}) : route.fallback(); });
  await load(page, doc('two'), '/two');
  await expect.poll(() => asked).toBeGreaterThan(0);   // one that does not answer is replaced, so there may be more
  hold = false;
  await load(page, doc('three'), '/three');
  await inPage(page, '#three', 8000);
  expect(errors).toEqual([]);
});

// A shell for the site is opened while the page is still on its way, in a frame of its own, and the page then goes into that frame.
const hosts = (page) => page.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.id));
for (const on of [true, false]) test('the page host is opened before the page has arrived, streaming ' + (on ? 'on' : 'off'), async ({ page }) => {
  const errors = await setup(page, on);
  const asked = [];
  page.on('request', (r) => { if (/view\/frame\.html/.test(r.url())) asked.push(r.url()); });
  await page.evaluate(() => { const real = LB_net.curl.fetch; LB_net.curl.fetch = async (u, o) => { if (u.endsWith('/wait')) await new Promise((r) => { window.__let = r; }); return real(u, o); }; });
  await load(page, { headers: HTML, gap: 50, chunks: ['<!doctype html><html><head><title>w</title><script>1</script></head><body><h1 id="w">w</h1>', '</body></html>'] }, '/wait');
  await expect.poll(() => asked.length).toBe(1);   // nothing of the page is here yet
  await page.waitForFunction(() => window.__let);
  await page.evaluate(() => { document.getElementById('frame').focus(); __let(); });
  const f = await inPage(page, '#w');
  expect(f.url().split('#')[0]).toBe(asked[0].split('#')[0]);
  await page.waitForFunction(() => window.__lbPerf.cur.marks.load != null);
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('frame');
  expect((await hosts(page)).filter((id) => id === 'frame')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('Back goes into a page host that is already open, and leaves one frame per page', async ({ page }) => {
  const errors = await setup(page);
  const doc = (id) => ({ headers: HTML, gap: 50, chunks: [`<!doctype html><html><head><title>${id}</title><script>1</script></head><body><h1 id="${id}">x</h1>`, '</body></html>'] });
  await load(page, doc('one'), '/one'); await inPage(page, '#one');
  await expect.poll(() => page.evaluate(() => document.getElementById('statusText').textContent)).toBe('Ready');
  await load(page, doc('two'), '/two'); await inPage(page, '#two');
  await expect.poll(() => page.evaluate(() => document.getElementById('statusText').textContent)).toBe('Ready');
  let next = null;
  await expect.poll(async () => { for (const f of page.frames()) if (/view\/frame\.html/.test(f.url()) && !(await f.evaluate(() => document.querySelector('h1')).catch(() => 1))) next = f; return !!next; }).toBe(true);
  await page.evaluate(() => document.getElementById('back').click());
  expect(await inPage(page, '#one')).toBe(next);
  await page.waitForTimeout(800);
  expect(page.frames().filter((f) => /view\/frame\.html/.test(f.url())).length).toBeLessThanOrEqual(2);   // the page and the next shell
  expect(errors).toEqual([]);
});

test('a page that turns out to be another site\'s never goes into the host opened for the first one', async ({ page }) => {
  const errors = await setup(page);
  await page.evaluate(() => { const real = LB_net.curl.fetch; LB_net.curl.fetch = async (u, o) => { const r = await real(u, o); if (u === 'https://stream.test/go') return { status: 302, headers: new Headers({ location: 'https://other.test/in' }), arrayBuffer: async () => new ArrayBuffer(0) }; return r; }; __respond('https://other.test/in', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>o</title></head><body><h1 id="other">o</h1></body></html>' }); });
  await load(page, { headers: HTML, body: '' }, '/go');
  const f = await inPage(page, '#other');
  const label = new URL(f.url()).hostname.split('.')[0];
  const names = await page.evaluate(() => JSON.parse(localStorage.getItem(LB_pk('limitless:isolabels:v1'))));
  expect(names['https:other.test']).toBe(label);
  expect(names['https:stream.test']).not.toBe(label);
  expect(errors).toEqual([]);
});
