const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');

// EN-6 (features.rwWasm, default off): the wasm scanner in the rewrite Worker gives the same bytes, every failure falls back to the JS
// scanner and is counted, and nothing is fetched with the switch off.
const PAD = '/*' + 'x'.repeat(20000) + '*/\n';
const CASES = ['var a = location.href; var b = top.location.hash;', 'function f(location) { return location.href; } var p = top.location;',
  'location.href = "/x"; import("./a.js");', 'var x = "\ud800"; var a = location.href;'];

async function run(browser, on, wasmRoute) {
  const page = await browser.newPage();
  const reqs = [];
  page.on('request', (r) => { if (/tokrw\.wasm|tokwasm\.js/.test(r.url())) reqs.push(r.url()); });
  if (wasmRoute) await page.route('**/tokrw.wasm', wasmRoute);
  await boot(page, { features: { ...LEGACY_FEATURES, tokRewrite: true, rwWasm: on, rewriteCache: false } });
  // the module compiles beside the first scripts and the JS scanner answers until then: warm up first
  if (on) await page.evaluate(async (pad) => { for (let i = 0; i < 50 && !LB_rewrite.stats().wasm && !LB_rewrite.stats().wasmFail; i++) { LB_rewrite.dropMemo(); await LB_rewrite.async('location.a;' + i + pad); await new Promise((r) => setTimeout(r, 50)); } }, PAD);
  const out = await page.evaluate(async ([cases, pad]) => {
    const res = [];
    for (const c of cases) { LB_rewrite.dropMemo(); res.push(await LB_rewrite.async(c + '\n' + pad)); }
    return { res, stats: LB_rewrite.stats() };
  }, [CASES, PAD]);
  await page.close();
  return { ...out, reqs };
}

test('rwWasm: identical output, used in the Worker, silent fallback, nothing fetched when off', async ({ browser }) => {
  const off = await run(browser, false);
  const on = await run(browser, true);
  const broken = await run(browser, true, (r) => r.fulfill({ contentType: 'application/wasm', body: 'not wasm' }));
  // a module without the expected exports: every call traps and is answered by the JS scanner
  const trap = await run(browser, true, (r) => r.fulfill({ contentType: 'application/wasm', body: Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]) }));
  expect(on.res).toEqual(off.res);
  expect(broken.res).toEqual(off.res);
  expect(trap.res).toEqual(off.res);
  expect(off.res[0]).toContain('__lbLoc');
  expect(off.reqs).toEqual([]);
  expect(off.stats.wasm + off.stats.wasmFail).toBe(0);
  expect(on.stats.wasm).toBeGreaterThanOrEqual(3);
  expect(on.stats.wasmFail).toBe(1);   // the lone surrogate
  for (const s of [broken, trap]) { expect(s.stats.wasm).toBe(0); expect(s.stats.wasmFail).toBeGreaterThan(0); expect(s.stats.fallback).toBe(0); expect(s.stats.tok).toBeGreaterThan(0); }
});
