const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// 1.14.1: page runtime bugs. Run with rwGaps (live for everybody) and lockdown, so a direct load cannot pass for a proxied one.
const A = 'https://cdn.gap.test/w_1,c_fill/a.jpg', B = 'https://cdn.gap.test/w_2,c_fill/b.jpg';

async function run(page, body) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, lockdown: true, rwGaps: true } });
  await page.evaluate(SETUP);
  await page.evaluate(([html, imgs]) => {
    __respond('https://gap.test/', { headers: { 'content-type': 'text/html' }, body: html });
    for (const u of imgs) __respond(u, { headers: { 'content-type': 'image/jpeg' }, body: 'x' });
    __respond('https://cdn.gap.test/slow.jpg', { headers: { 'content-type': 'image/jpeg' }, body: 'x', delay: 400 });
  }, ['<html><head><title>t</title></head><body><p id="ok">hello</p><div id="d"></div>' + body + '</body></html>', [A, B, 'https://cdn.gap.test/fast.jpg']]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(() => { window.LB_go('https://gap.test/'); });
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok');
  return fr;
}
const fetched = (page) => page.evaluate(() => window.__net.log.map((x) => x.url).filter((u) => u.includes('cdn.gap.test')));

test('srcset URLs with commas are fetched whole (markup, property, innerHTML)', async ({ page }) => {
  const fr = await run(page, '<img id="s" srcset="' + A + ' 1x, ' + B + ' 3x">' +
    '<script>var i=new Image();i.id="p";i.srcset="' + A + ' 1x,' + B + ' 3x";document.body.appendChild(i);' +
    'document.getElementById("d").innerHTML="<img id=\\"h\\" srcset=\\"' + B + '\\">";</script>');
  for (const id of ['s', 'p', 'h']) await fr.waitForFunction((id) => /^blob:\S+( \d+x)?(, blob:\S+( \d+x)?)*$/.test(document.getElementById(id).getAttribute('srcset') || ''), id);
  expect((await fetched(page)).filter((u) => u !== A && u !== B)).toEqual([]);
});

test('a later srcset wins over a slower earlier one', async ({ page }) => {
  const fr = await run(page, '<script>var i=new Image();i.id="p";document.body.appendChild(i);i.srcset="https://cdn.gap.test/slow.jpg 1x";i.srcset="https://cdn.gap.test/fast.jpg 2x";</script>');
  await page.waitForTimeout(900);
  expect(await fr.evaluate(() => document.getElementById('p').getAttribute('srcset'))).toMatch(/^blob:\S+ 2x$/);
});

test('innerHTML of a script, style or textarea is left as written', async ({ page }) => {
  const fr = await run(page, '<script>var s=document.createElement("script");s.innerHTML="window.got = 1<2 && \'<img src=x.png>\';";document.body.appendChild(s);' +
    'var t=document.createElement("textarea");t.innerHTML="a <img src=x.png>";window.ta=t.value;</script>');
  expect(await fr.evaluate(() => [window.got, window.ta])).toEqual(['<img src=x.png>', 'a <img src=x.png>']);
});

test('a newer style write is not undone when an older url() write finishes', async ({ page }) => {
  const u = 'url(https://cdn.gap.test/slow.jpg)';
  const fr = await run(page, '<div id="a"></div><div id="b"></div><div id="c"></div><div id="e"></div><style id="st"></style><script>var $=function(i){return document.getElementById(i)};' +
    '$("a").style.backgroundImage="' + u + '";$("a").style.backgroundImage="none";' +
    '$("b").style.cssText="background-image:' + u + ';width:1px";$("b").style.width="7px";' +
    '$("c").style.setProperty("background-image","' + u + '");$("c").style.setProperty("background-image","none");' +
    '$("e").setAttribute("style","background-image:' + u + '");$("e").setAttribute("style","width:3px");' +
    '$("st").textContent="#d{background-image:' + u + '}";$("st").textContent="#d{color:red}";</script>');
  await page.waitForTimeout(900);
  expect(await fr.evaluate(() => {
    const g = (i) => document.getElementById(i);
    return [g('a').style.backgroundImage, g('b').style.width, g('b').style.backgroundImage.slice(0, 10), g('c').style.backgroundImage, g('e').getAttribute('style'), g('st').textContent];
  })).toEqual(['none', '7px', 'url("blob:', 'none', 'width:3px', '#d{color:red}']);
});

test('WebSocket and EventSource have their state constants', async ({ page }) => {
  const fr = await run(page, '<script>var w=new WebSocket("wss://gap.test/s"),e=new EventSource("/e");window.k=[w.CONNECTING,w.OPEN,w.CLOSING,w.CLOSED,WebSocket.prototype.OPEN,EventSource.CONNECTING,EventSource.OPEN,EventSource.CLOSED,e.CLOSED];w.close();e.close();</script>');
  expect(await fr.evaluate(() => window.k)).toEqual([0, 1, 2, 3, 1, 0, 1, 2, 2]);
});
