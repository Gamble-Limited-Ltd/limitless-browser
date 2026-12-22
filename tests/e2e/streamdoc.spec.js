const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// LD-3b (features.streamDoc): the document is written into the frame while it arrives (docs/1.3/specs/03-loading-times.md).
// The relay is a stub on the libcurl session whose body is a ReadableStream fed in delayed chunks (a part is a string or a byte array).

const O = 'https://stream.test';
const SETUP = `
  window.__net = { log: [], script: {}, calls: {}, chunkAt: [] };
  window.__respond = (url, r) => { window.__net.script[url] = r; };
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      window.__net.log.push(url);
      const n = (window.__net.calls[url] = (window.__net.calls[url] || 0) + 1);
      const r = window.__net.script[url] || { status: 404, headers: {}, body: 'nope' };
      if (r.delay) await new Promise((res) => setTimeout(res, r.delay));
      const enc = new TextEncoder();
      const parts = (r.chunks || [r.body]).map((c) => (typeof c === 'string' ? enc.encode(c) : new Uint8Array(c)));
      const whole = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let at = 0; for (const p of parts) { whole.set(p, at); at += p.length; }
      const resp = { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => whole.buffer.slice(0) };
      if (r.chunks) resp.body = new ReadableStream({
        async start(c) {
          for (let i = 0; i < parts.length; i++) {
            if (i) await new Promise((res) => setTimeout(res, r.gap || 300));
            if (r.failAt === i && n === 1) { c.error(new TypeError('boom')); return; }
            if (url === '${O}/') window.__net.chunkAt.push(performance.now());
            c.enqueue(parts[i]);
          }
          c.close();
        },
      });
      return resp;
    },
  };
  window.__fdoc = () => document.getElementById('frame').contentDocument;
`;

async function setup(page, context, on = true) {
  const direct = [];
  await context.route(O + '/**', (route) => { direct.push(route.request().url()); route.fulfill({ status: 418, body: 'direct' }); });
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, streamDoc: on } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  return { direct, errors };
}
const go = (page) => page.evaluate((o) => { window.LB_go(o + '/'); }, O);
const waitText = (page, sel, ms = 15000) => page.waitForFunction((s) => { const d = window.__fdoc(); return !!(d && d.querySelector(s)); }, sel, { timeout: ms });

test('the first element is in the frame before the last chunk arrives', async ({ page, context }) => {
  const { errors, direct } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 300, chunks: [
      '<!doctype html><html><head><title>s</title>', '</head><body><h1 id="first">one</h1>', '<p id="two">two</p>', '<p id="three">three</p>', '<p id="last">end</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#first');
  const seen = await page.evaluate(() => performance.now());
  await waitText(page, '#last');
  const t = await page.evaluate(() => window.__net.chunkAt);
  expect(t).toHaveLength(5);
  expect(seen).toBeLessThan(t[4]);   // painted while the body was still coming
  expect(await page.evaluate(() => document.getElementById('frame').getAttribute('src'))).toBe('about:blank');
  expect(await page.evaluate(() => window.__fdoc().querySelector('script[data-lb-injected]') !== null)).toBe(true);   // runtime is in the head
  expect(await page.evaluate(() => window.__fdoc().querySelector('base') && window.__fdoc().querySelector('base').href)).toBe(O + '/');
  expect(await page.evaluate(() => window.__net.calls[`${location.origin}/`] || 0)).toBe(0);
  expect(errors).toEqual([]);
  expect(direct).toEqual([]);
});

test('script order is kept: inline, proxied external, inline', async ({ page, context }) => {
  const { errors, direct } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/a.js', { headers: { 'content-type': 'application/javascript' }, body: 'window.__order.push("ext");', delay: 0 });
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 200, chunks: [
      '<!doctype html><html><head><title>o</title><script>window.__order=["a"]</script>', '<script src="/a.js"></scr', 'ipt><script>window.__order.push("b")</script></head><body>', '<p id="x">x</p>', '</body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#x');
  await page.waitForFunction(() => window.__fdoc().defaultView.__order && window.__fdoc().defaultView.__order.length === 3);
  expect(await page.evaluate(() => window.__fdoc().defaultView.__order)).toEqual(['a', 'ext', 'b']);
  expect(await page.evaluate(() => window.__fdoc().querySelector('script[data-original-src]').outerHTML)).toMatch(/src="blob:/);
  expect(await page.evaluate((o) => window.__net.log.includes(o + '/a.js'), O)).toBe(true);
  expect(errors).toEqual([]);
  expect(direct).toEqual([]);
});

test('a tag cut across chunks is rewritten whole (link, image, quoted ">")', async ({ page, context }) => {
  const { errors, direct } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 150, chunks: [
      '<!doctype html><html><head><title>t</title></head><body><a id="lnk" hre', 'f="/next" title="a > b" cla', 'ss="x">go</a><img id="im" src="/i.', 'png" alt="i"><p id="end">e</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#end');
  const a = await page.evaluate(() => { const e = window.__fdoc().getElementById('lnk'); return { h: e.getAttribute('href'), d: e.getAttribute('data-lb-href'), t: e.getAttribute('title'), c: e.className }; });
  expect(a).toEqual({ h: 'javascript:void(0)', d: O + '/next', t: 'a > b', c: 'x' });
  const im = await page.evaluate(() => { const e = window.__fdoc().getElementById('im'); return { s: e.getAttribute('src'), d: e.getAttribute('data-lb-src') }; });
  expect(await page.evaluate((o) => window.__net.log.includes(o + '/i.png'), O)).toBe(true);   // fetched by the proxy, not directly
  expect(errors).toEqual([]);
  expect(direct).toEqual([]);
});

test('a late <meta charset> in the head is found before decoding', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  await page.evaluate((o) => {
    const enc = new TextEncoder();
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, gap: 150, chunks: [
      '<!doctype html><html><head><title>c</title>', '<meta charset="windows-1252"></head><body><p id="p">caf', [0xe9], '</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  await page.waitForFunction(() => window.__fdoc().getElementById('p').textContent.length >= 4);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__fdoc().getElementById('p').textContent)).toBe('café');
  expect(errors).toEqual([]);
});

test('an error in the middle of the stream falls back to the complete document, once', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 150, failAt: 3, chunks: [
      '<!doctype html><html><head><title>f</title></head><body><h1 id="h">h</h1>', '<p>1</p>', '<p>2</p>', '<p>3</p>', '<p id="last">end</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#last');
  await page.waitForTimeout(500);
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(2);   // streamed once, then the old path once
  expect(await page.evaluate(() => document.getElementById('frame').src)).toMatch(/^blob:/);
  expect(await page.evaluate(() => window.__fdoc().querySelectorAll('h1').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('an iframe makes the stream hand over to the complete-document path', async ({ page, context }) => {
  await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/f.html', { headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<html><body>f</body></html>' });
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 100, chunks: ['<!doctype html><html><head><title>i</title></head><body><p id="p">p</p>', '<iframe src="/f.html"></iframe>', '</body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.getElementById('frame').src)).toMatch(/^blob:/);
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(1);   // handed over with the bytes already here
});

test('with the switch off the old path runs: one request, a blob document', async ({ page, context }) => {
  const { errors } = await setup(page, context, false);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 150, chunks: ['<!doctype html><html><head><title>n</title></head>', '<body><p id="p">p</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  expect(await page.evaluate(() => document.getElementById('frame').src)).toMatch(/^blob:/);
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(1);
  expect(errors).toEqual([]);
});

test('a page already loaded this session is not streamed again (its files are local, the complete-document path is faster)', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 150, chunks: ['<!doctype html><html><head><title>w</title></head>', '<body><p id="p">p</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  expect(await page.evaluate(() => document.getElementById('frame').getAttribute('src'))).toBe('about:blank');
  await go(page);
  await page.waitForFunction(() => /^blob:/.test(document.getElementById('frame').src || ''), null, { timeout: 15000 });
  await waitText(page, '#p');
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(2);
  expect(errors).toEqual([]);
});

test('a streamed page stays on screen while the next load of the tab runs (no blank frame, no overlay)', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 150, chunks: ['<!doctype html><html><head><title>w</title></head>', '<body><p id="p">p</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, delay: 1500, chunks: ['<!doctype html><html><head><title>w</title></head>', '<body><p id="q">q</p>', '</body></html>'] });
  }, O);
  await go(page);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => { const d = window.__fdoc(); return !!(d && d.querySelector('#p')); })).toBe(true);
  await waitText(page, '#q');
  expect(errors).toEqual([]);
});

// Cause of the fx-news-fresh warm regression: the streamed cold load never stored the document in the device cache, so the repeat
// visit (fresh for 300 s) went to the network instead of the cache like it does with the switch off.
for (const on of [false, true]) {
  test(`a fresh (max-age) document is cached after the first load, streamDoc ${on ? 'on' : 'off'}: the repeat visit makes no request`, async ({ page, context }) => {
    const { errors } = await setup(page, context, on);
    await page.evaluate((o) => {
      __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'max-age=300' }, gap: 100, chunks: ['<!doctype html><html><head><title>w</title></head>', '<body><p id="p">p</p></body></html>'] });
    }, O);
    await go(page);
    await waitText(page, '#p');
    await page.waitForFunction(() => document.getElementById('statusText').textContent === 'Ready');   // the text shows before the body has ended, and the cache store comes after the end
    await go(page);
    await page.waitForFunction(() => /^blob:/.test(document.getElementById('frame').src || ''), null, { timeout: 15000 });
    await waitText(page, '#p');
    expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(1);
    expect(errors).toEqual([]);
  });
}

// Cold-load fix (fx-grid and fx-article cold shown +175 to +196 ms with the switch on, 2026-12-19): the about:blank hop only pays when there
// is something to show early. A document that has fully arrived within the read-ahead window and has no script, stylesheet link, frame or
// check-page markup has nothing to overlap, so it takes the complete-document path (the earlier "known size" rule never fired: relays send chunked bodies).
test('a small document with nothing to fetch that arrives at once takes the complete-document path (no about:blank hop)', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 10, chunks: ['<!doctype html><html><head><title>g</title><style>p{margin:0}</style></head>', '<body><p id="p">p</p>', '<img src="/i.png" width="4" height="4"></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  expect(await page.evaluate(() => document.getElementById('frame').src)).toMatch(/^blob:/);
  expect(await page.evaluate(() => document.getElementById('frame').dataset.lbStreamed || '')).toBe('');
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(1);
  expect(errors).toEqual([]);
});

test('a document that arrived at once but has a script still streams (the scripts are rewritten while it shows)', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/s.js', { headers: { 'content-type': 'application/javascript' }, body: 'window.__s=1;' });
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 10, chunks: ['<!doctype html><html><head><title>g</title></head>', '<body><p id="p">p</p>', '<script src="/s.js"></scr' + 'ipt></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  expect(await page.evaluate(() => document.getElementById('frame').getAttribute('src'))).toBe('about:blank');
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(1);
  expect(errors).toEqual([]);
});

test('with stallRescue: a streamed page whose first request hangs is shown from the second one, whole', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  const n = await page.evaluate(async (o) => {
    LB_features.stallRescue = true; LB_deadlines.second = 200;
    const live = LB_net.curl, H = { headers: { 'content-type': 'text/html' }, gap: 200, chunks: ['<html><body><h1>top</h1>', '<p id=end>end</p></body></html>'] };
    __respond(o + '/', H);
    let second = 0;
    LB_net.curl = { ...live, fetch: (u, op) => new Promise((_, rj) => op.signal.addEventListener('abort', () => rj(new DOMException('Aborted', 'AbortError')))) };
    LB_net.second = async () => { second++; return live; };
    LB_go(o + '/');
    const t0 = Date.now();
    while (Date.now() - t0 < 8000 && !(__fdoc() && __fdoc().getElementById('end'))) await new Promise((r) => setTimeout(r, 50));
    return [second, __fdoc().querySelector('h1').textContent, __fdoc().getElementById('end').textContent];
  }, O);
  expect(n).toEqual([1, 'top', 'end']);
  expect(errors).toEqual([]);
});

// 1.12.0 batch gate: the page was opened inside the about:blank load event, so its own load event never fired; and with features.rwGaps our
// own writes went through the page's document.write hook, which re-parsed them (lost <body> attributes, pictures seconds late).
for (const rwGaps of [false, true]) {
  test('a streamed page gets its load event and keeps its markup, rwGaps ' + rwGaps, async ({ page, context }) => {
    await context.route(O + '/**', (route) => route.fulfill({ status: 418, body: 'direct' }));
    await boot(page, { features: { ownRelay: true, ownSockets: 4, streamDoc: true, rwGaps } });
    await page.evaluate(() => window.LB_featuresReady);
    await page.evaluate(SETUP);
    await page.evaluate((o) => {
      __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 150, chunks: [
        '<!doctype html><html><head><title>s</title><script>window.addEventListener("load", function () { document.title = "loaded"; });</script></head>',
        '<body class="b1" data-x="1"><h1 id="first">one</h1><table><tbody id="tb">', '<tr id="row"><td>cell</td></tr>', '</tbody></table><img id="im" src="/a.png"><p id="last">end</p></body></html>'] });
    }, O);
    await go(page);
    await waitText(page, '#last');
    await page.waitForFunction(() => window.__fdoc().title === 'loaded' && window.__lbPerf.cur.marks.load != null, null, { timeout: 5000 });
    expect(await page.evaluate(() => { const d = window.__fdoc(); return [d.body.className, d.body.dataset.x, d.querySelector('#row').parentElement.id, document.getElementById('frame').dataset.lbStreamed]; })).toEqual(['b1', '1', 'tb', '1']);
  });
}

// Desmos, 1.12.0 batch gate: streaming made the ad selectors a live stylesheet, and div[class*="ad-"] hid Desmos's "dcg-keypad-..." button
// (also head-, thread-, download-). The complete-document path never applied them (its rules go into a document without a view).
test('a streamed page keeps elements whose class only contains "ad-"', async ({ page, context }) => {
  await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 100, chunks: [
      '<!doctype html><html><head><title>s</title><script src="/x.js"></script></head><body><h1 id="first">one</h1>', '<div id="kp" class="dcg-keypad-container">keypad</div><p id="last">end</p></body></html>'] });
    __respond(o + '/x.js', { headers: { 'content-type': 'text/javascript' }, body: 'window.x = 1;' });
  }, O);
  await go(page);
  await waitText(page, '#last');
  expect(await page.evaluate(() => [getComputedStyle(window.__fdoc().getElementById('kp')).display, document.getElementById('frame').dataset.lbStreamed])).toEqual(['block', '1']);
});

test('a page that cannot stream: one clock for both tries, and loaded never comes before shown', async ({ page, context }) => {
  await setup(page, context);
  await page.evaluate((o) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 200, delay: 400, chunks: [
      '<!doctype html><html><head><title>m</title><!--' + 'x'.repeat(20000) + '--><script type="module">1</script></head>', '<body><p id="p">x</p></body></html>'] });
  }, O);
  await go(page);
  await waitText(page, '#p');
  await page.waitForFunction(() => window.__lbPerf.cur.marks.load != null && window.__lbPerf.cur.marks.shown != null);
  const runs = await page.evaluate((o) => window.__lbPerf.runs.filter((r) => r.url === o + '/').map((r) => r.marks), O);
  expect(runs).toHaveLength(1);
  expect(runs[0].load).toBeGreaterThanOrEqual(runs[0].shown);
  expect(runs[0].shown).toBeGreaterThan(400);   // the first try counts: the member waited for it
});

test('a page that cannot stream is downloaded once: the normal load uses the bytes already here', async ({ page, context }) => {
  const { errors } = await setup(page, context);
  const body = ['<!doctype html><html><head><title>once é</title><!--' + 'x'.repeat(20000) + '-->', '<noscript>n</noscript></head><body><h1 id="a">é</h1>', '<p id="p">end</p></body></html>'];
  await page.evaluate(([o, chunks]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html; charset=utf-8' }, gap: 200, chunks });
    __respond(o + '/cut', { headers: { 'content-type': 'text/html', 'content-length': '99999' }, gap: 50, chunks });
  }, [O, body]);
  await go(page);
  await waitText(page, '#p');
  expect(await page.evaluate(() => window.__fdoc().querySelector('#a').textContent)).toBe('é');
  expect(await page.evaluate((o) => window.__net.calls[o + '/'], O)).toBe(1);
  // a body that ended early is not trusted: ask again, as before
  await page.evaluate((o) => { window.LB_go(o + '/cut'); }, O);
  await page.waitForFunction((o) => window.__net.calls[o + '/cut'] >= 2, O, { timeout: 15000 });
  expect(errors).toEqual([]);
});
