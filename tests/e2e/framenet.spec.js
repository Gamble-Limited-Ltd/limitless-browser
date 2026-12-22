const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// features.frameNet: what a worker or a nested frame loads by itself comes through the proxy. Any request that reaches these hosts for real is a leak.
const O = 'https://fnet.test', C = 'https://cdn.fnet.test';
async function run(page, context, files, on = true, extra = {}) {
  const direct = [];
  await context.route(/fnet\.test/, (r) => { direct.push(r.request().url()); r.fulfill({ status: 418, headers: { 'access-control-allow-origin': '*' }, body: 'direct' }); });
  await context.routeWebSocket(/fnet\.test/, (ws) => { direct.push(ws.url()); ws.close(); });
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, frameNet: on, ...extra } });
  await page.evaluate(SETUP);
  await page.evaluate((f) => { for (const [u, t, b] of f) __respond(u, { headers: { 'content-type': t }, body: b }); }, files);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#res', { state: 'attached' });
  return { fr, direct, seen: (u) => page.evaluate((u) => window.__net.log.filter((x) => x.url === u).length, u) };
}
const JS = 'application/javascript', HTML = 'text/html';
const pg = (js) => [O + '/', HTML, `<html><head><title>t</title></head><body><p id="res"></p><script>var out=[];function put(x){out.push(x);document.getElementById("res").textContent=JSON.stringify(out)}${js}</script></body></html>`];
const res = (fr) => fr.locator('#res').textContent().then((t) => JSON.parse(t || '[]'));
const blobWorker = (src, after = '') => `var w=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(src)}])));w.onmessage=function(e){put(e.data)};w.onerror=function(e){put("error")};${after}`;

for (const lockdown of [false, true]) {
  test(`worker fetch, XHR and importScripts go through the proxy (lockdown ${lockdown})`, async ({ page, context }) => {
    const src = `importScripts("${C}/lib.js");fetch("${C}/a.json").then(r=>r.json().then(j=>postMessage(["fetch",r.status,r.url,j.a])));` +
      `var x=new XMLHttpRequest();x.open("GET","${C}/b.txt");x.onload=function(){postMessage(["xhr",x.status,x.responseText,x.getResponseHeader("content-type")])};x.send();postMessage(["lib",LIB])`;
    const { fr, direct } = await run(page, context, [pg(blobWorker(src)), [C + '/lib.js', JS, `importScripts("${C}/deep.js");var LIB="lib"+DEEP`], [C + '/deep.js', JS, 'var DEEP="+deep"'],
      [C + '/a.json', 'application/json', '{"a":7}'], [C + '/b.txt', 'text/plain', 'bee']], true, { lockdown });
    await expect.poll(async () => (await res(fr)).length, { timeout: 10000 }).toBe(3);
    const r = await res(fr);
    expect(r).toContainEqual(['lib', 'lib+deep']);
    expect(r).toContainEqual(['fetch', 200, C + '/a.json', 7]);
    expect(r).toContainEqual(['xhr', 200, 'bee', 'text/plain']);
    expect(direct).toEqual([]);
  });

  test(`a nested frame's own scripts and styles go through the proxy, in order (lockdown ${lockdown})`, async ({ page, context }) => {
    const { fr, direct } = await run(page, context, [pg(`addEventListener("message",function(e){if(Array.isArray(e.data)&&e.data[0]==="n")put(e.data)});var f=document.createElement("iframe");f.src="${C}/w.html";document.body.appendChild(f);`),
      [C + '/w.html', HTML, `<html><head><link rel="stylesheet" href="/s.css"><script src="/one.js"></script><script>window.a+="2"</script><script src="${C}/three.js" defer></script></head><body><b id="b">x</b></body></html>`],
      [C + '/one.js', JS, 'window.a="1"'], [C + '/three.js', JS, 'window.a+="3";(function t(){var c=getComputedStyle(document.getElementById("b")).color;if(c==="rgb(1, 2, 3)")parent.postMessage(["n",window.a,c],"*");else setTimeout(t,50)})()'],
      [C + '/s.css', 'text/css', '#b{color:rgb(1,2,3)}']], true, { lockdown, solvableChecks: true });
    await expect.poll(() => res(fr), { timeout: 10000 }).toEqual([['n', '123', 'rgb(1, 2, 3)']]);
    expect(direct).toEqual([]);
  });
}

for (const lockdown of [false, true]) {
  test(`a nested frame's inline styles: files are proxied, unwanted font subsets are not fetched (lockdown ${lockdown})`, async ({ page, context }) => {
    const face = (f, r) => `@font-face{font-family:F;src:url(${C}/${f}.woff2) format("woff2");unicode-range:${r}}`;
    const { fr, direct, seen } = await run(page, context, [pg(`addEventListener("message",function(e){if(Array.isArray(e.data)&&e.data[0]==="i")put(e.data)});var f=document.createElement("iframe");f.src="${C}/i.html";document.body.appendChild(f);`),
      [C + '/i.html', HTML, `<html><head><style>${face('latin', 'U+0000-00FF')}${face('cyr', 'U+0400-045F')}@import url("/imp.css");#b{color:rgb(1,2,3);font-family:F;background:url(/bg.png)}</style></head><body><b id="b">x</b><script>(function t(){var c=getComputedStyle(document.getElementById("b"));if(/^url\\("(blob|data):.+/.test(c.backgroundImage)&&c.backgroundImage.length>14&&c.borderTopWidth==="3px")parent.postMessage(["i",c.color],"*");else setTimeout(t,50)})()</script></body></html>`],
      [C + '/imp.css', 'text/css', '#b{border:3px solid}'], [C + '/latin.woff2', 'font/woff2', 'x'], [C + '/cyr.woff2', 'font/woff2', 'x'], [C + '/bg.png', 'image/png', 'png']], true, { lockdown, solvableChecks: true });
    await expect.poll(() => res(fr), { timeout: 10000 }).toEqual([['i', 'rgb(1, 2, 3)']]);
    expect([await seen(C + '/latin.woff2'), await seen(C + '/cyr.woff2')]).toEqual([1, 0]);
    expect(direct).toEqual([]);
  });
}

test('a computed importScripts address restarts the worker with the file, and messages sent before are kept', async ({ page, context }) => {
  const src = `var p="${C}/";importScripts(p+"chunk"+1+".js");onmessage=function(e){postMessage([CHUNK,e.data])}`;
  const { fr, direct } = await run(page, context, [pg(blobWorker(src, 'w.postMessage("early");')), [C + '/chunk1.js', JS, 'var CHUNK="c1"']]);
  await expect.poll(() => res(fr), { timeout: 10000 }).toEqual([['c1', 'early']]);
  expect(direct).toEqual([]);
});

test('a missing import fails once like in a browser, no restart loop', async ({ page, context }) => {
  const { fr, seen } = await run(page, context, [pg(blobWorker(`importScripts("${C}/"+"gone.js");postMessage("never")`))]);
  await expect.poll(() => res(fr), { timeout: 10000 }).toEqual(['error']);
  await page.waitForTimeout(500);
  expect(await res(fr)).toEqual(['error']);
  expect(await seen(C + '/gone.js')).toBeLessThan(4);
});

test('a worker POST keeps its bytes and type; relative addresses use the worker script', async ({ page, context }) => {
  const { fr } = await run(page, context, [pg(`var w=new Worker("${C}/dir/wk.js");w.onmessage=function(e){put(e.data)};`),
    [C + '/dir/wk.js', JS, 'fetch("up",{method:"POST",body:new URLSearchParams({a:"1"})}).then(r=>r.text()).then(t=>postMessage(t))'], [C + '/dir/up', 'text/plain', 'done']]);
  await expect.poll(() => res(fr), { timeout: 10000 }).toEqual(['done']);
  const h = await page.evaluate((u) => window.__net.log.find((x) => x.url === u).headers, C + '/dir/up');
  expect(h['content-type']).toContain('application/x-www-form-urlencoded');
});

test('switch off: a worker is started as before', async ({ page, context }) => {
  const { fr } = await run(page, context, [pg(blobWorker('postMessage(String(fetch).includes("native code"))'))], false);
  await expect.poll(() => res(fr), { timeout: 10000 }).toEqual([true]);
});
