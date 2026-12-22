const http = require('http');
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// Direct loads against a real second local server that counts hits (the libcurl stub never reaches it, so any hit is the
// browser going there itself), in every document mode. The policy that makes it zero is features.lockdown (+ rwGaps), which is
// OFF by default: the last test keeps that fact visible.
const O = 'https://direct.test';
const SETUP = `
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url) {
      const r = (window.__routes || {})[url] || { status: 404, type: 'text/plain', body: 'nope' };
      const bytes = new TextEncoder().encode(r.body);
      return { status: r.status || 200, headers: new Headers({ 'content-type': r.type }), arrayBuffer: async () => bytes.buffer.slice(0),
        body: new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } }) };
    },
  };
`;
let server, H, hits;
test.beforeAll(async () => {
  server = http.createServer((req, res) => { hits.push(req.url); res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  H = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(() => server.close());

// streamDoc falls back to the normal path on static iframes (and module scripts), so for that mode frames are only made by script.
const tries = (n, frames) => `
  <img src="${H}/${n}-static.png"><link rel="stylesheet" href="${H}/${n}-static.css"><script src="${H}/${n}-static.js"></script>
  <style>#c{width:4px;height:4px;background:url(${H}/${n}-bg.png)}@font-face{font-family:z;src:url(${H}/${n}-font.woff2)}#t{font-family:z}</style><div id="c"></div><p id="t">text</p>
  <video src="${H}/${n}-static.mp4" preload="auto"></video>${frames ? `<iframe src="${H}/${n}-static.html"></iframe>` : ''}
  <script>
    var u = '${H}/${n}-js';
    new Image().src = u + '.png';
    var d = document.createElement('div'); d.innerHTML = '<img src="' + u + '-inner.png">'; document.body.appendChild(d);
    var s = document.createElement('script'); s.setAttribute('src', u + '.js'); document.body.appendChild(s);
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u + '.css'; document.head.appendChild(l);
    fetch(u + '-fetch').catch(function () {});
    new FontFace('y', 'url(' + u + '.woff2)').load().catch(function () {});
    new Audio(u + '.mp3').load();
    var f = document.createElement('iframe'); f.src = u + '.html'; document.body.appendChild(f);
  </script>`;

async function load(page, features) {
  hits = [];
  await boot(page, { features: { ownRelay: true, ownSockets: 4, ...features } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(SETUP);
  if (features.swDoc) await expect.poll(() => page.evaluate(() => window.LB_swDoc.state), { timeout: 15000 }).toBe('ready');
  const nested = `<img src="${H}/nested.png"><script src="${H}/nested.js"></script>`;
  const frames = !features.streamDoc;
  const byScript = `<script>var a = document.createElement('iframe'); a.srcdoc = ${JSON.stringify(nested).replace(/</g, '\\x3c')}; document.body.appendChild(a);
    var b = document.createElement('iframe'); b.src = 'data:text/html,${encodeURIComponent(nested)}'; document.body.appendChild(b);</script>`;
  const html = `<html><head><title>d</title></head><body><p id="ok">ok</p>${tries('page', frames)}${frames
    ? `<iframe srcdoc="${nested.replace(/"/g, '&quot;')}"></iframe><iframe src="data:text/html,${encodeURIComponent(nested)}"></iframe>` : byScript}</body></html>`;
  await page.evaluate(([o, html]) => { window.__routes = { [o + '/']: { type: 'text/html', body: html } }; window.LB_go(o + '/'); }, [O, html]);
  await expect.poll(() => page.evaluate(() => (window.__lbPerf.cur ? window.__lbPerf.cur.marks.shown : 0) || 0), { timeout: 20000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  return (await page.locator('#frame').getAttribute('src')) || '';
}

for (const [name, mode, src] of [['both off', {}, /^blob:/], ['streamDoc', { streamDoc: true }, /^about:blank$/], ['swDoc + codeCache', { swDoc: true, codeCache: true }, /\/~lb\/doc\//]]) {
  test(`lockdown on, ${name}: nothing leaves the browser`, async ({ page }) => {
    expect(await load(page, { lockdown: true, rwGaps: true, ...mode })).toMatch(src);
    expect(hits).toEqual([]);
  });
}
test('default switches (lockdown off): runtime loads do go direct', async ({ page }) => {
  await load(page, {});
  expect(hits.length).toBeGreaterThan(0);
});
