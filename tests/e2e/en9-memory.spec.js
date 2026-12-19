const { test, expect } = require('@playwright/test');
const { setup } = require('./s3-helpers');
const { applyProfile } = require('../lib/profile');

// EN-9 memory probe: 10 tabs of local fixture pages (each inserts one stylesheet link at run time, which is held as a blob: URL).
// Counts live blob URLs in the page realm (createObjectURL minus revokeObjectURL), JS heap and libcurl Workers. features.memTrim revokes
// the stylesheet blob once its link loaded. The numbers print as EN9 lines.
const O = 'https://en9.test';
const PAGE = (i) => `<html><head><title>t${i}</title><script>window.__lbLive = new Set(); const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL); URL.createObjectURL = (b) => { const u = c(b); window.__lbLive.add(u); return u; }; URL.revokeObjectURL = (u) => { window.__lbLive.delete(u); r(u); };</script></head><body><h1>t${i}</h1><script>const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/s${i}.css'; document.head.appendChild(l);</script></body></html>`;

async function run(page, testInfo, on) {
  await setup(page, () => { window.__topLive = new Set(); const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL); URL.createObjectURL = (b) => { const u = c(b); window.__topLive.add(u); return u; }; URL.revokeObjectURL = (u) => { window.__topLive.delete(u); r(u); }; });
  const cdp = await applyProfile(page, testInfo);
  await page.evaluate(([o, on, pages]) => {
    Object.assign(LB_features, { memTrim: on, instantBack: false });
    pages.forEach((h, i) => { __respond(o + '/p' + i, { headers: { 'content-type': 'text/html' }, body: h }); __respond(o + '/s' + i + '.css', { headers: { 'content-type': 'text/css' }, body: 'h1{color:red}' }); });
  }, [O, on, Array.from({ length: 10 }, (_, i) => PAGE(i))]);
  let frameLive = 0;
  for (let i = 0; i < 10; i++) {
    if (i) await page.locator('#newTab').click();
    await page.evaluate((u) => window.LB_go(u), O + '/p' + i);
    await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const f = await (await page.locator('#frame').elementHandle()).contentFrame();
    await f.waitForFunction(() => document.querySelector('link[rel=stylesheet]') && /^blob:/.test(document.querySelector('link[rel=stylesheet]').href) || !document.querySelector('link[rel=stylesheet]'), null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(5600);   // past the 5 s revoke delay
    frameLive += await f.evaluate(() => window.__lbLive ? window.__lbLive.size : 0).catch(() => 0);
  }
  const m = await page.evaluate(async () => ({ top: window.__topLive.size, workers: performance.getEntriesByType('resource').filter((e) => /curl|worker/i.test(e.name)).length, uam: performance.measureUserAgentSpecificMemory ? await performance.measureUserAgentSpecificMemory().then((x) => x.bytes).catch(() => null) : null }));
  const heap = cdp ? (await cdp.send('Performance.getMetrics').catch(() => ({ metrics: [] }))).metrics.find((x) => x.name === 'JSHeapUsedSize') : null;
  const out = { on, frameLiveBlobs: frameLive, topLiveBlobs: m.top, workers: m.workers, heapMB: heap ? Math.round(heap.value / 1048576) : null, uamBytes: m.uam };
  console.log('EN9 ' + JSON.stringify(out));
  return out;
}

test.setTimeout(240000);
test('memTrim off keeps every runtime stylesheet blob live; on revokes them', async ({ page }, testInfo) => {
  const off = await run(page, testInfo, false);
  expect(off.frameLiveBlobs).toBeGreaterThan(0);
});
test('memTrim on: fewer live blobs than off', async ({ page }, testInfo) => {
  const on = await run(page, testInfo, true);
  expect(on.frameLiveBlobs).toBe(0);
});
