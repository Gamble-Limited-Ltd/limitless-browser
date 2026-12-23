const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// 1.14: patterns that broke real sites (GitHub, Spotify) through the proxy.
async function run(page, html, features = {}) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, ...features } });
  await page.evaluate(SETUP);
  await page.evaluate((html) => __respond('https://site.test/', { headers: { 'content-type': 'text/html' }, body: html }), html);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { window.LB_go('https://site.test/'); });
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#out:not(:empty)', { timeout: 10000 });
  return fr.locator('#out').textContent();
}

test('URL keeps its static methods and its prototype', async ({ page }) => {
  const out = await run(page, '<html><head><title>t</title></head><body><p id="out"></p><script>' +
    'var r=[];try{r.push(URL.canParse("https://a.test/x"),!!URL.parse("https://a.test/x"),new URL("https://a.test/") instanceof URL,"searchParams" in URL.prototype)}catch(e){r.push(String(e))}' +
    'document.getElementById("out").textContent=r.join(",");</script></body></html>');
  expect(out).toBe('true,true,true,true');
});

test('a preload link stays readable and loads nothing', async ({ page }) => {
  const out = await run(page, '<html><head><title>t</title><link rel="preload" as="fetch" href="https://cdn.site.test/en.json" data-strings="en"></head><body><p id="out"></p><script>' +
    'var l=document.head.querySelector("link[data-strings]");document.getElementById("out").textContent=l?l.getAttribute("href")+"|"+l.getAttribute("rel"):"missing";</script></body></html>');
  expect(out).toBe('https://cdn.site.test/en.json|null');
  expect(await page.evaluate(() => window.__count(/cdn\.site\.test/))).toBe(0);
});

test('markup with a picture is parsed twice per write, not thousands of times, and its picture still waits for the proxy', async ({ page }) => {
  await page.addInitScript(() => {
    if (window.top === window) return;
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'); window.__sets = 0;
    Object.defineProperty(Element.prototype, 'innerHTML', { configurable: true, get: d.get, set(v) { window.__sets++; d.set.call(this, v); } });
  });
  const out = await run(page, '<html><head><title>t</title></head><body><p id="out"></p><script>' +
    'var d=document.createElement("div"),n=window.__sets;d.innerHTML="<b>x</b><img src=\\"https://cdn.site.test/a.png\\">";n=window.__sets-n;' +
    'var i=d.querySelector("img");document.getElementById("out").textContent=n+"|"+d.firstChild.textContent+"|"+i.hasAttribute("src")+"|"+i.getAttribute("data-lb-src");</script></body></html>', { rwGaps: true });   // on for everyone since 1.12.0
  expect(out).toBe('2|x|false|https://cdn.site.test/a.png');
});
