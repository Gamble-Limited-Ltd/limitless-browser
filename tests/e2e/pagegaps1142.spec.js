const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// 1.14.2: gaps in the page runtime. Any request that reaches these hosts for real left the page past the relay.
const O = 'https://gaps.test', C = 'https://cdn.gaps.test';
const JS = 'application/javascript', HTML = 'text/html';
const FONT = fs.readFileSync(path.join(__dirname, '../../fonts/SpaceGrotesk-latin.woff2')).toString('base64');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpfmgAAAABJRU5ErkJggg==';

async function run(page, context, files, extra = {}) {
  const direct = [];
  await context.route(/gaps\.test/, (r) => { direct.push(r.request().url()); r.fulfill({ status: 418, headers: { 'access-control-allow-origin': '*' }, body: 'direct' }); });
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, ...extra } });
  await page.evaluate(SETUP);
  await page.evaluate((f) => {
    for (const [u, t, b, o] of f) __respond(u, Object.assign({ headers: { 'content-type': t }, body: b }, o));
    const text = window.LB_net.curl.fetch;
    window.LB_net.curl.fetch = async function (url, o) {   // b64: binary bodies
      const res = await text.call(this, url, o), r = window.__net.script[url];
      if (r && r.b64) res.arrayBuffer = async () => Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0)).buffer;
      return res;
    };
  }, files);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/dir/');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#res', { state: 'attached' });
  return { fr, direct };
}
const pg = (js, body = '') => [O + '/dir/', HTML, `<html><head><title>t</title></head><body><p id="res"></p>${body}<script>var out=[];function put(x){out.push(x);document.getElementById("res").textContent=JSON.stringify(out)}${js}</script></body></html>`];
const res = (fr) => fr.locator('#res').textContent().then((t) => JSON.parse(t || '[]'));
const until = async (fr, n) => { await expect.poll(async () => (await res(fr)).length, { timeout: 10000 }).toBeGreaterThanOrEqual(n); return res(fr); };
const script = (u, b) => [u, JS, b, {}];

// frameNet is on in live builds; both ways must work.
for (const frameNet of [false, true]) {
test(`a module worker runs its imports, import.meta.url and relative fetch through the proxy, and gets early messages (frameNet ${frameNet})`, async ({ page, context }) => {
  const { fr, direct } = await run(page, context, [
    pg(`var w=new Worker("w.js",{type:"module"});w.onmessage=function(e){put(e.data)};w.onerror=function(){put("error")};w.postMessage("early");`),
    script(O + '/dir/w.js', `import {a} from "./dep.js";import {b} from "${C}/abs.js";
      onmessage=async function(e){const l=await import("./lazy.js");const j=await (await fetch("data.json")).json();postMessage([e.data,a,b,l.c,j.d,import.meta.url])};`),
    script(O + '/dir/dep.js', `import {b} from "${C}/abs.js";export const a="a"+b;`), script(C + '/abs.js', 'export const b="b";'),
    script(O + '/dir/lazy.js', 'export const c="c";'), [O + '/dir/data.json', 'application/json', '{"d":"d"}']], { frameNet });
  expect((await until(fr, 1))[0]).toEqual(['early', 'ab', 'b', 'c', 'd', O + '/dir/w.js']);
  expect(direct).toEqual([]);
});

test(`a module worker made from a blob imports absolute URLs; a classic worker keeps messages and listeners set up before it exists (frameNet ${frameNet})`, async ({ page, context }) => {
  const { fr, direct } = await run(page, context, [
    pg(`var w=new Worker(URL.createObjectURL(new Blob(['import {b} from "${C}/abs.js";onmessage=function(){postMessage("mod "+b)}'],{type:"text/javascript"})),{type:"module"});w.onmessage=function(e){put(e.data)};w.onerror=function(){put("error")};w.postMessage(1);
      var c=new Worker("c.js");c.addEventListener("message",function(e){put(e.data)});c.postMessage("classic");`),
    script(C + '/abs.js', 'export const b="b";'), script(O + '/dir/c.js', 'onmessage=function(e){postMessage(e.data)}')], { frameNet });
  expect((await until(fr, 2)).sort()).toEqual(['classic', 'mod b']);
  expect(direct).toEqual([]);
});
}

test('script-made FontFace loads relative and absolute URLs through the proxy and joins document.fonts', async ({ page, context }) => {
  const { fr, direct } = await run(page, context, [
    pg(`var A=new FontFace("Rel",'url("f.woff2") format("woff2")',{weight:"700"});
      A.load().then(function(f){document.fonts.add(f);put(["rel",f===A,A.status,A instanceof FontFace,document.fonts.has(A),document.fonts.check("700 16px Rel")])},function(e){put(["rel",e.name])});
      var B=new FontFace("Abs","url(${C}/f.woff2)");document.fonts.add(B);
      document.fonts.load("16px Abs").then(function(l){put(["abs",l.length,B.status])},function(e){put(["abs",e.name])});
      B.loaded.then(function(){return document.fonts.ready}).then(function(){document.fonts.delete(B);put(["del",document.fonts.has(B),[...document.fonts].filter(function(f){return f.family.indexOf("Abs")>=0}).length])});
      new FontFace("No","url(missing.woff2)").load().then(function(){put(["no","loaded"])},function(e){put(["no",e.name])});`),
    [O + '/dir/f.woff2', 'font/woff2', '', { b64: FONT }], [C + '/f.woff2', 'font/woff2', '', { b64: FONT }]]);
  const r = await until(fr, 4);
  expect(r).toContainEqual(['rel', true, 'loaded', true, true, true]);
  expect(r).toContainEqual(['abs', 1, 'loaded']);
  expect(r).toContainEqual(['del', false, 0]);
  expect(r).toContainEqual(['no', 'NetworkError']);
  expect(direct).toEqual([]);
});

test('fetch and XHR answers name their URL, redirects and type; XML answers have responseXML', async ({ page, context }) => {
  const { fr } = await run(page, context, [
    pg(`fetch("a.txt").then(function(r){var c=r.clone();return c.text().then(function(t){put(["same",r.url,r.redirected,r.type,c.url,t,r.clone().clone().url])})});
      fetch(new Request("${C}/old")).then(function(r){put(["moved",r.url,r.redirected,r.type])});
      var x=new XMLHttpRequest();x.open("GET","${C}/old");put(["before",x.responseURL]);x.onload=function(){put(["xhr",x.responseURL])};x.send();
      var y=new XMLHttpRequest();y.open("GET","d.xml");y.onload=function(){put(["xml",y.responseXML&&y.responseXML.querySelector("i").textContent])};y.send();
      var z=new XMLHttpRequest();z.open("GET","d.xml");z.responseType="document";z.onload=function(){put(["doc",z.response.documentElement.nodeName,z.responseXML===z.response])};z.send();
      var h=new XMLHttpRequest();h.open("GET","a.txt");h.onload=function(){put(["plain",h.responseXML])};h.send();`),
    [O + '/dir/a.txt', 'text/plain', 'A'], [C + '/old', 'text/plain', '', { status: 302, headers: { location: '/new' } }], [C + '/new', 'text/plain', 'N'],
    [O + '/dir/d.xml', 'application/xml', '<r><i>one</i></r>']]);
  const r = await until(fr, 7);
  expect(r).toContainEqual(['same', O + '/dir/a.txt', false, 'basic', O + '/dir/a.txt', 'A', O + '/dir/a.txt']);
  expect(r).toContainEqual(['moved', C + '/new', true, 'cors']);
  expect(r).toContainEqual(['before', '']);
  expect(r).toContainEqual(['xhr', C + '/new']);
  expect(r).toContainEqual(['xml', 'one']);
  expect(r).toContainEqual(['doc', 'r', true]);
  expect(r).toContainEqual(['plain', null]);
});

test('WebSocket.send while connecting throws; a sync data: XHR answers at once', async ({ page, context }) => {
  const { fr } = await run(page, context, [
    pg(`var s=new WebSocket("wss://cdn.gaps.test/ws");try{s.send("x");put("sent")}catch(e){put(e.name)}
      var x=new XMLHttpRequest();x.open("GET","data:text/plain,hi",false);x.send();put(x.responseText);`)]);
  expect(await until(fr, 2)).toEqual(['InvalidStateError', 'hi']);
});

test('src and srcset getters give the page its real URLs, not blob:', async ({ page, context }) => {
  const img = [PNG];
  const { fr, direct } = await run(page, context, [
    pg(`function shown(i){return new Promise(function(r){(function t(){if((i.getAttribute("srcset")||"").indexOf("blob:")===0||(i.getAttribute("src")||"").indexOf("blob:")===0)r();else setTimeout(t,30)})()})}
      var a=document.getElementById("a"),b=document.getElementById("b"),c=new Image();c.srcset="c.png 1x";
      Promise.all([shown(a),shown(b),shown(c)]).then(function(){put([a.src,b.srcset,c.srcset]);b.removeAttribute("srcset");put([b.srcset])});`,
      '<img id="a" src="a.png"><img id="b" srcset="b.png 1x">'),
    ...['a', 'b', 'c'].map((n) => [O + `/dir/${n}.png`, 'image/png', '', { b64: img[0] }])]);
  const r = await until(fr, 2);
  expect(r[0][0]).toBe(O + '/dir/a.png');
  expect(r[0][1]).toBe(O + '/dir/b.png 1x');
  expect(r[0][2]).toBe('c.png 1x');
  expect(r[1]).toEqual(['']);
  expect(direct).toEqual([]);
});

test('rwGaps: document.write keeps a tag left open for the next write', async ({ page, context }) => {
  const { fr, direct } = await run(page, context, [
    pg('', `<script>document.write('<div id="w"><scr'+'ipt src="a.js"></scr'+'ipt><img alt="a>b" src="p.png">');document.write('<b>in</b></div>');
      addEventListener("load",function(){setTimeout(function(){put([!!document.querySelector("#w > b"),document.querySelector("#w img").alt,window.a])},500)})</script>`),
    script(O + '/dir/a.js', 'window.a=1'), [O + '/dir/p.png', 'image/png', '', { b64: PNG }]], { rwGaps: true });
  expect((await until(fr, 1))[0]).toEqual([true, 'a>b', 1]);
  expect(direct).toEqual([]);
});
