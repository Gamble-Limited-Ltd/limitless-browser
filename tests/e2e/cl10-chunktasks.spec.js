const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');

// CL-10 (features.chunkTasks): keying a big script for the rewrite cache (hash + UTF-8 encode) runs in slices with a yield
// between, so the page stays responsive. Off: one sync pass, as before. Same rewritten text either way.
test('chunkTasks: on has shorter main-thread tasks than off, same output', async ({ page }) => {
  await setup(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const r = await page.evaluate(async () => {
    const mk = (tag) => { let b = ''; const s = 'var ' + tag + ' = location.href;\n' + 'a'.repeat(1000) + '\n'; while (b.length < 6e6) b += s; return b; };
    const lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => lt.push(e.duration))).observe({ type: 'longtask' });
    const run = async (on, tag) => {
      window.LB_features.chunkTasks = on; lt.length = 0;
      await new Promise((r) => setTimeout(r, 200));
      const out = await window.LB_rewrite.async(mk(tag));
      await new Promise((r) => setTimeout(r, 300));
      return { max: Math.max(0, ...lt), n: out.split('\n').length };
    };
    return { off: await run(false, 'x'), on: await run(true, 'y') };
  });
  console.log('chunkTasks', JSON.stringify(r));
  expect(r.on.n).toBe(r.off.n);
  expect(r.on.max).toBeLessThan(r.off.max);
});

// CL-10 follow-up: the module transform (import.meta.url, import specifiers, __LB_IMU__ swap) is byte-identical on or off,
// and on has the shorter longest task.
test('chunkTasks: transformModuleSource and imuAsync same text, shorter tasks', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {   // load one small module page so the module loader (and its test hook) exists
    window.__respond('https://m.test/', { headers: { 'content-type': 'text/html' }, body: '<html><head><script type="module" src="/a.js"></script></head><body>x</body></html>' });
    window.__respond('https://m.test/a.js', { headers: { 'content-type': 'application/javascript' }, body: 'window.__ran = 1;' });
    window.LB_go('https://m.test/');
  });
  await page.waitForFunction(() => typeof window.__lbEsmXform === 'function', null, { timeout: 15000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await page.evaluate(async () => {
    const line = 'import a from "data:text/javascript,1"; export * from "node:fs"; var u = import.meta.url; var d = import("data:x"); var m = "__LB_IMU__";\n' + 'b'.repeat(200) + '\n';
    let src = ''; while (src.length < 3e6) src += line;
    const lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => lt.push(e.duration))).observe({ type: 'longtask' });
    const run = async (on) => {
      window.LB_features.chunkTasks = on; lt.length = 0;
      await new Promise((r) => setTimeout(r, 200));
      const out = await window.__lbEsmXform(src, 'https://x.test/m.js', false, false);
      const imu = await window.LB_rewrite.imuAsync(src, 'https://x.test/m.js');
      await new Promise((r) => setTimeout(r, 300));
      return { max: Math.max(0, ...lt), out, imu };
    };
    const off = await run(false), on = await run(true);
    return { offMax: off.max, onMax: on.max, same: off.out === on.out && off.imu === on.imu, len: on.out.length, swapped: on.imu.indexOf('__LB_IMU__') === -1 };
  });
  console.log('chunkTasks module', JSON.stringify(r));
  expect(r.same).toBe(true);
  expect(r.swapped).toBe(true);
  expect(r.onMax).toBeLessThan(r.offMax);
});

// CL-10 (2026-12 pass): a script the page injects at runtime ('qjs' message) was decoded, rewritten (AST, main thread, up to
// 4 s on Reddit and Spotify at 4x), UTF-8 encoded and base64-encoded in one task. On: Worker rewrite, sliced decode, encode and
// base64. Same data: URL either way, shorter longest task on.
test('chunkTasks: runtime-injected script (qjs) same data URL, shorter tasks', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {   // load one small page so the frame-side rewrite hook (window.__lbRewriteJs, the old path) exists
    window.__respond('https://q.test/', { headers: { 'content-type': 'text/html' }, body: '<html><body>x</body></html>' });
    window.LB_go('https://q.test/');
  });
  await page.waitForFunction(() => typeof window.__lbRewriteJs === 'function', null, { timeout: 15000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await page.evaluate(async () => {
    const line = 'var x = location.href; var y = "é中";\n' + 'a'.repeat(1000) + '\n';
    let body = ''; while (body.length < 3e6) body += line;
    // the shared libcurl stub encodes the body on every fetch (a long task of the test, not of the app): hand out pre-encoded bytes
    const bytes = new TextEncoder().encode(body), curl = window.LB_net.curl, stub = curl.fetch.bind(curl);
    curl.fetch = async (url, o) => /^https:\/\/q\.test\/(on|off)\.js$/.test(url) ? { status: 200, headers: new Headers({ 'content-type': 'application/javascript' }), arrayBuffer: async () => bytes.buffer.slice(0) } : stub(url, o);
    const lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => lt.push(e.duration))).observe({ type: 'longtask' });
    let seq = 0;
    const ask = (url) => new Promise((ok) => {
      const i = 'q' + (++seq);
      const h = (ev) => { if (ev.data && ev.data.t === 'r' && ev.data.i === i) { window.removeEventListener('message', h); ok(ev.data); } };
      window.addEventListener('message', h);
      window.postMessage({ t: 'qjs', i, url }, '*');
    });
    const run = async (on, url) => {
      window.LB_features.chunkTasks = on; window.LB_features.rewriteCache = false; lt.length = 0;   // the IndexedDB put of the output (about 134 ms per 3 MB) stays by decision, so it is off here
      await new Promise((r) => setTimeout(r, 200));
      const d = await ask(url);
      await new Promise((r) => setTimeout(r, 300));
      return { max: Math.max(0, ...lt), d: d.d, e: d.e };
    };
    const off = await run(false, 'https://q.test/off.js'), on = await run(true, 'https://q.test/on.js');
        return { offMax: off.max, onMax: on.max, same: off.d === on.d, err: off.e || on.e || null, len: (on.d || '').length, rewritten: !!on.d && on.d.startsWith('data:text/javascript;charset=utf-8;base64,') };
  });
  console.log('chunkTasks qjs', JSON.stringify(r));
  expect(r.err).toBeNull();
  expect(r.rewritten).toBe(true);
  expect(r.same).toBe(true);
  expect(r.onMax).toBeLessThan(r.offMax);
  expect(r.onMax).toBeLessThan(200);
});

// CL-10 (2026-12 pass): a classic script in the page HTML was decoded, __LB_IMU__-swapped and UTF-8 encoded in one task each
// (after the Worker rewrite). On: sliced. The script the frame gets is the same text either way.
test('chunkTasks: page script decode and encode same text, shorter tasks', async ({ page }) => {
  await setup(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const r = await page.evaluate(async () => {
    const line = 'window.__n = (window.__n || 0) + 1; var y = "é中"; var u = location.href;\n' + '//' + 'a'.repeat(1000) + '\n';
    let body = ''; while (body.length < 3e6) body += line;
    const bytes = new TextEncoder().encode(body), curl = window.LB_net.curl, stub = curl.fetch.bind(curl);
    curl.fetch = async (url, o) => /\/big\d\.js$/.test(url) ? { status: 200, headers: new Headers({ 'content-type': 'application/javascript' }), arrayBuffer: async () => bytes.buffer.slice(0) } : stub(url, o);
    const seen = [], OB = window.Blob;   // the script bytes the frame gets are a text/javascript Blob
    window.Blob = function (parts, o) { if (o && o.type === 'text/javascript' && parts[0] && parts[0].length > 1e6) seen.push(parts[0]); return new OB(parts, o); };
    window.Blob.prototype = OB.prototype;
    const lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => lt.push([e.startTime, e.duration]))).observe({ type: 'longtask' });
    const run = async (on, n) => {
      window.LB_features.chunkTasks = on; window.LB_features.rewriteCache = false;
      window.__respond('https://p.test/' + n, { headers: { 'content-type': 'text/html' }, body: '<html><head><script src="/big' + n + '.js"></script></head><body>x</body></html>' });
      await new Promise((r) => setTimeout(r, 200));
      const t0 = performance.now(); lt.length = 0;
      window.LB_go('https://p.test/' + n);
      await window.__waitMark('shown', 30000);
      await new Promise((r) => setTimeout(r, 300));
      return { max: Math.max(0, ...lt.filter(([st]) => st >= t0).map(([, d]) => d)), bytes: seen.pop() };
    };
    const off = await run(false, 1), on = await run(true, 2);
    return { offMax: off.max, onMax: on.max, same: !!off.bytes && !!on.bytes && off.bytes.length === on.bytes.length && off.bytes.every((b, i) => b === on.bytes[i]), len: on.bytes ? on.bytes.length : 0 };
  });
  console.log('chunkTasks pagescript', JSON.stringify(r));
  expect(r.same).toBe(true);
  expect(r.onMax).toBeLessThan(r.offMax);
});
