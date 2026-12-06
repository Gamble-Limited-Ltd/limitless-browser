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
