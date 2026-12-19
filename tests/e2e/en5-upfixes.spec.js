const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// EN-5 (docs/2.0/specs/16-reliability.md): small GUST ports behind features.upFixes (build LB_FEATURE_UPFIXES, default false).
const O = 'https://en5.test', W = 'https://widget5.test';
const PAGE = '<html><head><title>p</title></head><body><div id="ok">ok</div><p id="res">waiting</p><script src="' + O + '/p.js"></script></body></html>';

async function run(page, features, pageJs, widget) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, ...features } });
  await page.evaluate(SETUP);
  await page.evaluate(([o, w, p, pj, wi]) => {
    const f = window.LB_net.curl.fetch;   // SETUP logs headers only: keep the body too
    window.LB_net.curl.fetch = (url, opts) => { window.__bodies = window.__bodies || {}; window.__bodies[url] = opts && opts.body; return f.call(window.LB_net.curl, url, opts); };
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: p });
    __respond(o + '/p.js', { headers: { 'content-type': 'application/javascript' }, body: pj });
    __respond(w + '/w.html', { headers: { 'content-type': 'text/html' }, body: wi || '<html><body></body></html>' });
    __respond(o + '/beacon', { headers: { 'content-type': 'text/plain' }, body: 'ok' });
  }, [O, W, PAGE, pageJs, widget]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok');
  return fr;
}

// sendBeacon: a typed Blob keeps its Content-Type and bytes (analytics and report endpoints read JSON from it).
const BEACON_JS = 'navigator.sendBeacon("' + O + '/beacon", new Blob(["{\\"a\\":1}"], { type: "application/json" }));';
async function beacon(page, upFixes) {
  await run(page, { upFixes }, BEACON_JS);
  await page.waitForFunction((u) => window.__net.log.some((x) => x.url === u), O + '/beacon', { timeout: 10000 });
  return page.evaluate((u) => {
    const b = window.__bodies[u];
    return { type: window.__net.log.find((x) => x.url === u).headers['content-type'], body: typeof b === 'string' ? b : b ? new TextDecoder().decode(b) : '' };
  }, O + '/beacon');
}
test('upFixes on: sendBeacon sends a Blob body with its Content-Type', async ({ page }) => {
  const r = await beacon(page, true);
  expect(r.type).toContain('application/json');
  expect(r.body).toContain('{"a":1}');
});
test('upFixes off: sendBeacon drops a Blob body (old behaviour)', async ({ page }) => {
  expect((await beacon(page, false)).body).not.toContain('{"a":1}');
});

// A message posted to a proxied iframe before it loads is held and delivered after the load.
const EARLY_JS = 'window.addEventListener("message",function(e){if(typeof e.data==="string"&&e.data.indexOf("got:")===0)document.getElementById("res").textContent=e.data});' +
  'var f=document.createElement("iframe");f.src="' + W + '/w.html";document.body.appendChild(f);f.contentWindow.postMessage("early","*");';
const EARLY_W = '<html><body><script>window.addEventListener("message",function(e){parent.postMessage("got:"+e.data,"*")})</script></body></html>';
async function early(page, on) {
  const fr = await run(page, { solvableChecks: true, upFixes: on }, EARLY_JS, EARLY_W);
  await page.waitForTimeout(3500);
  return fr.evaluate(() => document.getElementById('res').textContent);
}
test('upFixes on: an early postMessage reaches a proxied iframe after it loads', async ({ page }) => {
  expect(await early(page, true)).toBe('got:early');
});
test('upFixes off: an early postMessage to a proxied iframe is lost', async ({ page }) => {
  expect(await early(page, false)).toBe('waiting');
});
