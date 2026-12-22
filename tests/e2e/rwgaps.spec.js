const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// 1.3 L3: features.rwGaps routes runtime loads that the older hooks missed through the proxy (off by default). Run under lockdown so a
// direct load shows up as a counted CSP block; with the switch on the proxy must fetch the URL instead and nothing is blocked.
const page_ = (script) => '<html><head><title>t</title></head><body><p id="ok">hello</p><div id="d"></div><script>' + script + '</script></body></html>';

async function run(page, script, features) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, lockdown: true, ...features } });
  await page.evaluate(SETUP);
  await page.evaluate((html) => {
    __respond('https://gap.test/', { headers: { 'content-type': 'text/html' }, body: html });
    for (const [u, t] of [['a.jpg', 'image/jpeg'], ['b.jpg', 'image/jpeg'], ['a.mp3', 'audio/mpeg'], ['a.js', 'text/javascript'], ['bg.png', 'image/png'], ['f.woff2', 'font/woff2'], ['a.css', 'text/css'], ['x.png', 'image/png'], ['y.png', 'image/png'], ['z.png', 'image/png'], ['w.png', 'image/png'], ['m.js', 'text/javascript'], ['w.webp', 'image/webp'], ['i.png', 'image/png']]) {
      __respond('https://cdn.gap.test/' + u, { headers: { 'content-type': t }, body: 'x' });
    }
  }, /^<html/.test(script) ? script : page_(script));
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { window.LB_go('https://gap.test/'); });
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok');
  return fr;
}
const blocked = (page) => page.evaluate(() => (window.LB_rewrite.stats().cspBlocked || {})['cdn.gap.test'] || 0);

test('rwGaps: setAttribute srcset, new Audio(url) go through the proxy', async ({ page }) => {
  await run(page, 'var i=new Image();i.setAttribute("srcset","https://cdn.gap.test/a.jpg 1x");document.body.appendChild(i);' +
    'var p=document.createElement("picture"),s=document.createElement("source");s.setAttribute("srcset","https://cdn.gap.test/b.jpg 1x");p.appendChild(s);document.body.appendChild(p);' +
    'window.aud=new Audio("https://cdn.gap.test/a.mp3");', { rwGaps: true });
  for (const f of ['a.jpg', 'b.jpg', 'a.mp3']) await expect.poll(() => page.evaluate((f) => window.__count(new RegExp(f)), f)).toBeGreaterThan(0);
  expect(await blocked(page)).toBe(0);
});

test('rwGaps: setAttribute src on a script and href on a preload link go through the proxy', async ({ page }) => {
  await run(page, 'var s=document.createElement("script");s.setAttribute("src","https://cdn.gap.test/a.js");document.head.appendChild(s);' +
    'var l=document.createElement("link");l.rel="preload";l.setAttribute("as","script");l.setAttribute("href","https://cdn.gap.test/b.jpg");document.head.appendChild(l);', { rwGaps: true });
  await expect.poll(() => page.evaluate(() => window.__count(/cdn\.gap\.test\/a\.js/))).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});

test('rwGaps: CSS url() from script (setProperty, style element text) goes through the proxy', async ({ page }) => {
  const fr = await run(page, 'document.getElementById("d").style.setProperty("background-image","url(https://cdn.gap.test/bg.png)");' +
    'var st=document.createElement("style");st.textContent="@font-face{font-family:F;src:url(https://cdn.gap.test/f.woff2)} #ok{background:url(https://cdn.gap.test/a.jpg)}";document.head.appendChild(st);', { rwGaps: true });
  await fr.evaluate(() => getComputedStyle(document.getElementById('d')).backgroundImage);
  for (const f of ['bg.png', 'f.woff2', 'a.jpg']) await expect.poll(() => page.evaluate((f) => window.__count(new RegExp(f)), f)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
  expect(await fr.locator('#ok').textContent()).toBe('hello');
});

test('rwGaps: srcset and imagesrcset in innerHTML markup go through the proxy', async ({ page }) => {
  await run(page, 'var h=document.getElementById("d");h.innerHTML="<link rel=preload as=image imagesrcset=\\"https://cdn.gap.test/a.jpg 1x\\" href=\\"https://cdn.gap.test/a.jpg\\"><img srcset=\\"https://cdn.gap.test/b.jpg 1x\\">";', { rwGaps: true });
  await expect.poll(() => page.evaluate(() => window.__count(/b\.jpg/))).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});

test('rwGaps: CSS url() in insertRule, replaceSync and style text nodes goes through the proxy', async ({ page }) => {
  const fr = await run(page, 'var st=document.createElement("style");document.head.appendChild(st);st.sheet.insertRule("#ok{background:url(https://cdn.gap.test/bg.png)}",0);' +
    'var cs=new CSSStyleSheet();cs.replaceSync("#d{background:url(https://cdn.gap.test/a.jpg)}");document.adoptedStyleSheets=[cs];' +
    'var s2=document.createElement("style");s2.appendChild(document.createTextNode("#d{border-image:url(https://cdn.gap.test/b.jpg)}"));document.head.appendChild(s2);' +
    'var s3=document.createElement("style");s3.innerHTML="@font-face{font-family:G;src:url(https://cdn.gap.test/f.woff2)}";document.head.appendChild(s3);', { rwGaps: true });
  await fr.evaluate(() => getComputedStyle(document.getElementById('d')).backgroundImage);
  for (const f of ['bg.png', 'a.jpg', 'b.jpg', 'f.woff2']) await expect.poll(() => page.evaluate((f) => window.__count(new RegExp(f)), f)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});

// Kahoot (styled-components without insertRule) adds every rule as a text node with insertBefore(node, next)
test('rwGaps: CSS url() in a text node put into a style by insertBefore goes through the proxy, order kept', async ({ page }) => {
  const fr = await run(page, 'var st=document.createElement("style");document.head.appendChild(st);st.insertBefore(document.createTextNode("#d{color:red}"),null);' +
    'st.insertBefore(document.createTextNode("#ok{background-image:url(https://cdn.gap.test/bg.png)}"),st.firstChild);', { rwGaps: true });
  await expect.poll(() => page.evaluate(() => window.__count(/cdn\.gap\.test\/bg\.png/))).toBeGreaterThan(0);
  await expect.poll(() => fr.evaluate(() => getComputedStyle(document.getElementById('ok')).backgroundImage)).toMatch(/^url\("(blob|data):/);
  expect(await fr.evaluate(() => getComputedStyle(document.getElementById('d')).color)).toBe('rgb(255, 0, 0)');
  expect(await blocked(page)).toBe(0);
});

test('rwGaps: insertRule with url() keeps rule order and the returned index (CSS-in-JS)', async ({ page }) => {
  const fr = await run(page, 'var st=document.createElement("style");document.head.appendChild(st);var sh=st.sheet;' +
    'window.ix=[sh.insertRule("#ok{color:red}",0),sh.insertRule("#ok{background:url(https://cdn.gap.test/bg.png)}",1),sh.insertRule("#ok{color:blue}",2)];window.sh=sh;', { rwGaps: true });
  expect(await fr.evaluate(() => window.ix)).toEqual([0, 1, 2]);
  await expect.poll(() => page.evaluate(() => window.__count(/bg\.png/))).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  const rules = await fr.evaluate(() => Array.from(window.sh.cssRules, (r) => r.cssText));
  expect(rules.length).toBe(3);
  expect(rules[0]).toContain('red');
  expect(rules[1]).toContain('background');
  expect(rules[1]).not.toContain('cdn.gap.test');
  expect(rules[2]).toContain('blue');
  expect(await fr.evaluate(() => getComputedStyle(document.getElementById('ok')).color)).toBe('rgb(0, 0, 255)');
});

test('rwGaps: link href set before rel still goes through the proxy', async ({ page }) => {
  await run(page, 'var l=document.createElement("link");l.href="https://cdn.gap.test/a.css";l.rel="stylesheet";document.head.appendChild(l);' +
    'var p=document.createElement("link");p.href="https://cdn.gap.test/b.jpg";p.rel="preload";p.as="image";document.head.appendChild(p);', { rwGaps: true });
  await expect.poll(() => page.evaluate(() => window.__count(/a\.css/))).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});

test('rwGaps: a meta refresh made by script navigates through the proxy, not directly', async ({ page }) => {
  const direct = [];
  await page.context().route('https://gap.test/next', (r) => { direct.push(r.request().url()); r.fulfill({ status: 418, body: 'direct' }); });
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, lockdown: true, rwGaps: true } });
  await page.evaluate(SETUP);
  await page.evaluate((html) => {
    __respond('https://gap.test/', { headers: { 'content-type': 'text/html' }, body: html });
    __respond('https://gap.test/next', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>n</title></head><body><p id="ok">next</p></body></html>' });
  }, page_('var m=document.createElement("meta");m.httpEquiv="refresh";m.content="0;url=https://gap.test/next";document.head.appendChild(m);'));
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { window.LB_go('https://gap.test/'); });
  await expect.poll(() => page.evaluate(() => window.__count(/gap\.test\/next/))).toBeGreaterThan(0);
  expect(direct).toEqual([]);
});

// static markup (parser stage): CSS images the page names in its own HTML went to the browser straight (inline style elements kept images
// direct, style attributes and <template>/shadow-root styles were never looked at)
const STATIC = '<html><head><title>t</title><style>#a{background:url(https://cdn.gap.test/x.png)}</style></head><body><p id="ok">hello</p>' +
  '<div id="a" style="width:5px;height:5px"></div>' +
  '<style>#b{background-image:var(--g)}</style><div id="b" style="width:5px;height:5px;--g:url(https://cdn.gap.test/y.png)"></div>' +
  '<div id="c"><template shadowrootmode="open"><style>:host{display:block;width:5px;height:5px;background:url(https://cdn.gap.test/z.png)}</style><p>s</p></template></div>' +
  '<link rel="icon" href="https://cdn.gap.test/w.png"></body></html>';
test('rwGaps: static inline CSS images, style-attribute custom properties and shadow-root styles go through the proxy; frame icon links are dropped', async ({ page }) => {
  await run(page, STATIC, { rwGaps: true });
  for (const f of ['x.png', 'y.png', 'z.png']) await expect.poll(() => page.evaluate((f) => window.__count(new RegExp(f)), f), { message: f }).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect(await blocked(page)).toBe(0);
  expect(await page.evaluate(() => window.__count(/w\.png/))).toBe(0);
});

test('switch off: static inline CSS images still go direct (blocked under lockdown)', async ({ page }) => {
  await run(page, STATIC, {});
  await expect.poll(() => blocked(page)).toBeGreaterThan(0);
});

test('rwGaps: document.write of a script tag loads it through the proxy', async ({ page }) => {
  await run(page, 'document.write("<scr"+"ipt src=\\"https://cdn.gap.test/a.js\\"></scr"+"ipt>");', { rwGaps: true });
  await expect.poll(() => page.evaluate(() => window.__count(/a\.js/))).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});

test('switch off: the same runtime loads still go direct (and are blocked under lockdown)', async ({ page }) => {
  await run(page, 'var i=new Image();i.setAttribute("srcset","https://cdn.gap.test/a.jpg 1x");document.body.appendChild(i);', {});
  expect(await page.evaluate(() => window.LB_features.rwGaps)).toBe(false);
  await expect.poll(() => blocked(page)).toBeGreaterThan(0);
});

test('rwGaps: runtime module scripts and the page import map go through the proxy', async ({ page }) => {
  await run(page, '<html><head><script type="importmap">{"imports":{"zoo":"https://cdn.gap.test/m.js"}}</script></head><body><p id="ok">hello</p><script>' +
    'var s=document.createElement("script");s.type="module";s.src="https://cdn.gap.test/a.js";document.head.appendChild(s);</script></body></html>', { rwGaps: true });
  await expect.poll(() => page.evaluate(() => window.__count(/cdn\.gap\.test\/a\.js/))).toBeGreaterThan(0);   // the runtime module script
  await expect.poll(() => page.evaluate(() => window.__count(/cdn\.gap\.test\/m\.js/))).toBeGreaterThan(0);   // the import map entry
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});

test('rwGaps: icon and manifest links made by script load nothing and keep their URL', async ({ page }) => {
  const fr = await run(page, 'var l=document.createElement("link");l.rel="manifest";l.href="https://cdn.gap.test/i.png";document.head.appendChild(l);' +
    'var k=document.createElement("link");k.setAttribute("href","https://cdn.gap.test/i.png");k.setAttribute("rel","shortcut icon");document.head.appendChild(k);' +
    'document.getElementById("d").innerHTML="<link rel=apple-touch-icon href=https://cdn.gap.test/i.png>";', { rwGaps: true });
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
  expect(await fr.evaluate(() => document.querySelector('link[rel=manifest]').href)).toBe('https://cdn.gap.test/i.png');
});

test('rwGaps: style.background/backgroundImage, setAttribute style and mixed-case or node setters go through the proxy', async ({ page }) => {
  await run(page, 'var d=document.getElementById("d");d.style.backgroundImage="url(https://cdn.gap.test/w.webp)";' +
    'var e=document.createElement("div");e.setAttribute("style","background:url(https://cdn.gap.test/x.png)");document.body.appendChild(e);' +
    'var i=new Image();i.setAttribute("SRCSET","https://cdn.gap.test/y.png 1x");document.body.appendChild(i);' +
    'var j=new Image();j.setAttributeNS(null,"src","https://cdn.gap.test/z.png");document.body.appendChild(j);', { rwGaps: true });
  for (const f of ['w\\.webp', 'x\\.png', 'y\\.png', 'z\\.png']) await expect.poll(() => page.evaluate((f) => window.__count(new RegExp(f)), f)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await blocked(page)).toBe(0);
});
