const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// Second GUST batch (13d8cd1, docs/UPSTREAM.md) behind features.upFixes2 (build LB_FEATURE_UPFIXES2, default false).
const O = 'https://en5b.test', W = 'https://widget5b.test';
const JS = { 'content-type': 'application/javascript' };

async function run(page, features, routes) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, ...features } });
  await page.evaluate(SETUP);
  await page.evaluate((r) => { for (const [u, v] of Object.entries(r)) __respond(u, v); }, routes);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok');
  return fr;
}
const html = (body) => ({ headers: { 'content-type': 'text/html' }, body: '<html><head><title>p</title></head><body><div id="ok">ok</div><p id="res">waiting</p>' + body + '</body></html>' });
const res = (fr) => fr.evaluate(() => document.getElementById('res').textContent);

// Prodigy: s.src = x; s.type = 'module'
async function late(page, on) {
  const fr = await run(page, { upFixes2: on, rwGaps: true }, {
    [O + '/']: html('<script src="' + O + '/p.js"></script>'),
    [O + '/p.js']: { headers: JS, body: 'var s=document.createElement("script");s.src="/m.js";s.type="module";document.body.appendChild(s);' },
    [O + '/m.js']: { headers: JS, body: 'import { v } from "./dep.js"; document.getElementById("res").textContent = v;' },
    [O + '/dep.js']: { headers: JS, body: 'export const v = "module";' },
  });
  await page.waitForTimeout(2000);
  return res(fr);
}
test('upFixes2 on: type=module set after src runs as a module', async ({ page }) => { expect(await late(page, true)).toBe('module'); });
test('upFixes2 off: it does not (old behaviour)', async ({ page }) => { expect(await late(page, false)).toBe('waiting'); });

// A redirected module's relative import resolves against where it landed.
async function esm(page, on) {
  const fr = await run(page, { upFixes2: on }, {
    [O + '/']: html('<script type="module" src="' + O + '/a.js"></script>'),
    [O + '/a.js']: { status: 302, headers: { location: O + '/v2/a.js' }, body: '' },
    [O + '/v2/a.js']: { headers: JS, body: 'import { v } from "./dep.js"; document.getElementById("res").textContent = v;' },
    [O + '/v2/dep.js']: { headers: JS, body: 'export const v = "dep";' },
  });
  await page.waitForTimeout(2000);
  return res(fr);
}
test('upFixes2 on: imports of a redirected module resolve against the final URL', async ({ page }) => { expect(await esm(page, true)).toBe('dep'); });
test('upFixes2 off: they resolve against the requested URL (old behaviour)', async ({ page }) => { expect(await esm(page, false)).toBe('waiting'); });

// Krillion / Coolmathgames class: a widget walking parent until window.top must end.
async function walk(page, on) {
  const fr = await run(page, { solvableChecks: true, upFixes2: on }, {
    [O + '/']: html('<script src="' + O + '/p.js"></script>'),
    [O + '/p.js']: { headers: JS, body: 'addEventListener("message",function(e){if(String(e.data).indexOf("got:")===0)document.getElementById("res").textContent=e.data});var f=document.createElement("iframe");f.src="' + W + '/w.html";document.body.appendChild(f);' },
    [W + '/w.html']: { headers: { 'content-type': 'text/html' }, body: '<html><body><script>var w=window,n=0;while(w!==window.top&&n<50){w=w.parent;n++}window.parent.postMessage("got:"+n,"*")</script></body></html>' },
  });
  await expect.poll(() => res(fr), { timeout: 10000 }).toContain('got:');
  return res(fr);
}
test('upFixes2 on: a widget walking to window.top gets there', async ({ page }) => { expect(await walk(page, true)).toBe('got:2'); });
test('upFixes2 off: it never does (old behaviour)', async ({ page }) => { expect(await walk(page, false)).toBe('got:50'); });
