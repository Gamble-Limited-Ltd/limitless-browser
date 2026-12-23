const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// 1.14.1: what game loaders rely on inside a proxied page.
async function run(page, script) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, rwGaps: true } });
  await page.evaluate(SETUP);
  await page.evaluate((html) => {
    __respond('https://game.test/', { headers: { 'content-type': 'text/html' }, body: html });
    __respond('https://game.test/i.svg', { headers: { 'content-type': 'image/svg+xml' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>', delay: 200 });
    for (const u of ['gone.js', 'gone2.js']) __respond('https://game.test/' + u, { status: 404, headers: { 'content-type': 'text/javascript' }, body: 'window.ran = 1' });
    __respond('https://game.test/d', { headers: { 'content-type': 'text/plain' }, body: 'abc' });
  }, '<html><head><title>g</title></head><body><p id="ok">x</p><script>' + script + '</script></body></html>');
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { window.LB_go('https://game.test/'); });
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok');
  return fr;
}
const done = async (fr) => (await fr.waitForFunction(() => window.R, null, { timeout: 8000 })).jsonValue();

test('img onload fires once, with the image ready', async ({ page }) => {
  const fr = await run(page, 'var n=[],i=new Image();i.onload=function(){n.push(i.naturalWidth)};i.src="i.svg";setTimeout(function(){window.R=n},1200);');
  expect(await done(fr)).toEqual([4]);
});

test('img.complete is false and img.decode() waits while the image is on its way', async ({ page }) => {
  const fr = await run(page, 'var i=new Image();i.src="i.svg";var c=i.complete;i.decode().then(function(){window.R=[c,i.complete,i.naturalWidth]},function(e){window.R=[c,String(e)]});');
  expect(await done(fr)).toEqual([false, true, 4]);
});

test('XHR events carry their target', async ({ page }) => {
  const fr = await run(page, 'var x=new XMLHttpRequest(),o=[];x.open("GET","d");x.onprogress=function(e){o.push(e.target===x)};x.addEventListener("load",function(e){o.push(e.target.responseText,e.currentTarget===x);window.R=o});x.send();');
  expect(await done(fr)).toEqual([true, 'abc', true]);
});

test('a script the site answers with an error status is not run, and its onerror fires (as in Chrome)', async ({ page }) => {
  const fr = await run(page, 'window.o=[];</script><script src="gone.js" onerror="o.push(\'static\')"></script><script>' +
    'var s=document.createElement("script");s.onload=function(){o.push("loaded")};s.onerror=function(){o.push("dynamic")};s.src="gone2.js";document.body.appendChild(s);' +
    'setTimeout(function(){window.R=[o.sort(),window.ran||null]},1200);');
  expect(await done(fr)).toEqual([['dynamic', 'static'], null]);
});
