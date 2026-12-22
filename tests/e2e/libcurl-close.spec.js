// libcurl.js session close and abort (0.7.5 upstream bugs): closing a session polled a freed pointer, cleaned a request up twice and skipped
// every other request; an aborted request stayed counted as active, so the 0 ms poll loop never stopped. Each crashed the page or its Worker.
const { test, expect } = require('@playwright/test');
const net = require('net');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { startWisp } = require('./wispserver');
const ROOT = path.join(__dirname, '../..');
const ENGINES = { '0.7.5': 'libcurl-glue.js', '0.7.5-bssl1': 'libcurl.js' };
const V = 'vendor/libcurl/';

let hole, wisp, web, base;   // web: a real loopback page (a routed page counts as public, and Chromium then blocks its local WebSocket)
test.beforeAll(async () => {
  hole = net.createServer((s) => s.on('error', () => {}));   // accepts and never answers, so every request stays in flight
  await new Promise((r) => hole.listen(0, '127.0.0.1', r));
  web = http.createServer((q, r) => { const w = q.url.endsWith('.wasm'); r.setHeader('content-type', w ? 'application/wasm' : 'text/html'); r.end(w ? fs.readFileSync(path.join(ROOT, q.url)) : '<!doctype html>'); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + web.address().port + '/';
  wisp = await startWisp({ connect: () => net.connect(hole.address().port, '127.0.0.1') });
});
test.afterAll(async () => { await wisp.close?.(); hole.close(); web.close(); });

for (const [engine, glue] of Object.entries(ENGINES)) {
  for (const mode of ['close with requests in flight', 'abort, then close', 'close, then abort', 'close twice']) {
    test('libcurl ' + engine + ': ' + mode, async ({ page }) => {
      const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('crash', () => errs.push('CRASH'));
      await page.goto(base);
      const left = await page.evaluate(async ([js, wasm, ws, mode]) => {
        const lib = new Function(js.replace(/^[\s\S]*?(?=const libcurl = )/, '') + '\n;return libcurl;')();
        await lib.load_wasm(wasm); lib.set_websocket(ws);
        const sl = (ms) => new Promise((r) => setTimeout(r, ms));
        const left = [];
        for (let i = 0; i < 5; i++) {
          const s = new lib.HTTPSession(), acs = [1, 2, 3, 4].map(() => new AbortController());
          acs.forEach((ac, k) => s.fetch('https://hole' + k + '.test/', { signal: ac.signal }).catch(() => {}));
          await sl(150);
          const inFlight = s.requests_list.length; const abort = () => acs.forEach((a) => a.abort());
          if (mode === 'abort, then close') abort();
          s.close(); if (mode === 'close twice') s.close();
          await sl(mode === 'close, then abort' ? 20 : 0);
          if (mode === 'close, then abort') abort();
          await sl(150);
          left.push([inFlight, s.requests_list.length, s.event_loop]);
        }
        return left;
      }, [fs.readFileSync(path.join(ROOT, V, engine, glue), 'utf8'), base + V + engine + '/libcurl.wasm', wisp.url, mode]);
      expect(errs).toEqual([]);
      expect(left).toEqual(Array(5).fill([4, 0, null]));
    });
  }

  test('libcurl ' + engine + ': after an abort it counts as idle and stops polling', async ({ page }) => {
    await page.goto(base);
    const r = await page.evaluate(async ([js, wasm, ws]) => {
      const lib = new Function(js.replace(/^[\s\S]*?(?=const libcurl = )/, '') + '\n;return libcurl;')();
      await lib.load_wasm(wasm); lib.set_websocket(ws);
      const s = new lib.HTTPSession(), ac = new AbortController(), sl = (ms) => new Promise((r) => setTimeout(r, ms));
      s.fetch('https://hole.test/', { signal: ac.signal }).catch(() => {});
      await sl(150); const before = s.active_requests; ac.abort(); await sl(300);
      return [before, s.active_requests, s.event_loop];
    }, [fs.readFileSync(path.join(ROOT, V, engine, glue), 'utf8'), base + V + engine + '/libcurl.wasm', wisp.url]);
    expect(r).toEqual([1, 0, null]);
  });
}
