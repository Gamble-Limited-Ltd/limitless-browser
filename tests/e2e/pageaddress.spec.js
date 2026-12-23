const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// A page that changes its own address (history.pushState, most modern sites) sees the new one, and so do the address bar, reload and Back.
const O = 'https://app.test', AD = 'https://ad.test';
const html = (title, js) => `<html><head><title>${title}</title></head><body><p id="v"></p><script>var pops=[];addEventListener("popstate",function(e){pops.push(location.pathname)});
function go(u,r){history[r?"replaceState":"pushState"]({u:u},"",u)}function see(){return [location.href,location.pathname,document.URL,new URL("x.json",document.baseURI).href]}${js || ''}</script></body></html>`;
async function open(page) {
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, instantBack: true } });
  await page.evaluate(SETUP);
  await page.evaluate((f) => { for (const [u, b] of f) __respond(u, { headers: { 'content-type': 'text/html' }, body: b }); }, [
    [O + '/', html('home')], [O + '/shop/42?a=1', html('item')], [O + '/clean', html('home')], [O + '/other', html('other')], [O + '/based', html('based').replace('<head>', '<head><base href="/">')],
    [O + '/ads', html('ads', `var f=document.createElement("iframe");f.src="${AD}/ad.html";document.body.appendChild(f);addEventListener("message",function(e){if(e.data==="pushed")document.getElementById("v").textContent="pushed"});`)],
    [AD + '/ad.html', '<html><body><script>history.pushState({},"","/bank-login");parent.postMessage("pushed","*")</script></body></html>'],
  ]);
  await nav(page, O + '/', 'home');
  return errors;
}
const frame = async (page) => (await page.locator('#frame').elementHandle()).contentFrame();
const bar = (page) => page.evaluate(() => document.getElementById('url').value);
const shows = (page, title) => expect.poll(async () => (await frame(page)).title().catch(() => ''), { timeout: 10000 }).toBe(title);
async function nav(page, u, title) { await page.evaluate((u) => window.LB_go(u), u); await shows(page, title); }
const loads = (page, u) => page.evaluate((u) => window.__net.log.filter((x) => x.url === u).length, u);

test('pushState: the page and the address bar both show the new address', async ({ page }) => {
  const errors = await open(page), fr = await frame(page);
  expect(await fr.evaluate(() => { go('/shop/42?a=1'); return see(); })).toEqual([O + '/shop/42?a=1', '/shop/42', O + '/shop/42?a=1', O + '/shop/x.json']);
  await expect.poll(() => bar(page)).toBe(O + '/shop/42?a=1');
  expect(await fr.evaluate(() => { go('?a=2'); return see()[0]; })).toBe(O + '/shop/42?a=2');
  await fr.evaluate(() => go('/shop/42?a=1'));
  expect(await fr.evaluate(() => { go('#top'); return see()[0]; })).toBe(O + '/shop/42?a=1#top');
  expect(errors).toEqual([]);
  // a page with its own <base> keeps it
  await nav(page, O + '/based', 'based');
  expect(await (await frame(page)).evaluate(() => { go('/deep/er'); return see(); })).toEqual([O + '/deep/er', '/deep/er', O + '/deep/er', O + '/x.json']);
});

test('back and forward inside the page put the address back before the page hears about it', async ({ page }) => {
  await open(page); const fr = await frame(page);
  await fr.evaluate(() => { go('/a'); go('/b'); });
  await fr.evaluate(() => history.back());
  await expect.poll(() => fr.evaluate(() => pops)).toEqual(['/a']);
  await expect.poll(() => bar(page)).toBe(O + '/a');
  await fr.evaluate(() => history.back());
  await expect.poll(() => fr.evaluate(() => pops)).toEqual(['/a', '/']);
  await fr.evaluate(() => history.go(2));
  await expect.poll(() => fr.evaluate(() => pops)).toEqual(['/a', '/', '/b']);
  await expect.poll(() => bar(page)).toBe(O + '/b');
});

test('reload and Back open the address the page moved to; a tidied address keeps instant Back', async ({ page }) => {
  await open(page); let fr = await frame(page);
  await fr.evaluate(() => go('/shop/42?a=1'));
  await expect.poll(() => bar(page)).toBe(O + '/shop/42?a=1');
  await page.locator('#reload').click();
  await shows(page, 'item');
  await nav(page, O + '/', 'home');
  await (await frame(page)).evaluate(() => go('/clean', true));
  await expect.poll(() => bar(page)).toBe(O + '/clean');
  await nav(page, O + '/other', 'other');
  await page.locator('#back').click();
  await shows(page, 'home');
  expect(await bar(page)).toBe(O + '/clean');
  expect(await loads(page, O + '/clean')).toBe(0);   // from memory
});

test('a form without a target of its own is sent to the address the page is at', async ({ page }) => {
  await open(page);
  await page.evaluate((o) => __respond(o + '/find?q=x', { headers: { 'content-type': 'text/html' }, body: '<html><head><title>found</title></head><body></body></html>' }), O);
  await (await frame(page)).evaluate(() => { go('/find'); document.body.insertAdjacentHTML('beforeend', '<form><input name="q" value="x"><button id="s">Go</button></form>'); });
  await (await frame(page)).locator('#s').click();
  await shows(page, 'found');
  expect(await bar(page)).toBe(O + '/find?q=x');
  await nav(page, O + '/', 'home');   // the same from a script, and with "#"
  await (await frame(page)).evaluate(() => { go('/find'); document.body.insertAdjacentHTML('beforeend', '<form action="#"><input name="q" value="x"></form>'); document.forms[0].submit(); });
  await shows(page, 'found');
});

test('nobody else changes the address shown: not another site, not a frame inside the page', async ({ page }) => {
  await open(page); let fr = await frame(page);
  await fr.evaluate(() => { go('https://bank.test/login'); parent.postMessage({ t: 'uc', u: 'https://bank.test/login' }, '*'); });
  await fr.evaluate(() => go('/mine'));
  await expect.poll(() => bar(page)).toBe(O + '/mine');
  expect(await fr.evaluate(() => see()[0])).toBe(O + '/mine');
  await nav(page, O + '/ads', 'ads');
  fr = await frame(page);
  await expect.poll(() => fr.evaluate(() => document.getElementById('v').textContent), { timeout: 10000 }).toBe('pushed');
  expect(await bar(page)).toBe(O + '/ads');
});
