// 1.14.1 human checks: secure widget frame (secureChecks), one relay per checked site, honest card, the browser's own identity on checked sites.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

const O = 'https://c115.test', V = 'https://newassets.hcaptcha.com';
const CUSTOM = 'Mozilla/5.0 (X11; Linux x86_64) Custom/1.0';
const html = (body) => ({ headers: { 'content-type': 'text/html' }, body });

async function open(page, routes, { features = {}, init, ua, url = O + '/' } = {}) {
  await boot(page, { init, features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, solvableChecks: true, challengeCards: true, ...features } });
  await page.evaluate(SETUP);
  if (ua) await page.evaluate((u) => { const p = window._sessionInstId + ':limitless:ua:'; localStorage.setItem(p + 'request:v1', u); localStorage.setItem(p + 'page:v1', u); }, ua);
  await page.evaluate((r) => { for (const [u, v] of Object.entries(r)) __respond(u, v); }, routes);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), url);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return (c && c.marks.shown != null) || /data-lb-card/.test(document.getElementById('frame').srcdoc || ''); }, null, { timeout: 15000 });
  return (await page.locator('#frame').elementHandle()).contentFrame();
}

// ── Secure widget frame ──
// Everything the widget can try against the app, its page and its own storage, reported to the page.
const PROBE = `<html><body><script>
var r = { secure: isSecureContext, subtle: !!(window.crypto && crypto.subtle), hash: location.hash };
function t(k, f) { try { var v = f(); r[k] = 'READ:' + String(v).slice(0, 80); } catch (e) { r[k] = 'blocked'; } }
var P = Object.getOwnPropertyDescriptor(window, 'parent'); var realTop = window.top;
t('parentDoc', function () { return window.parent.document.title; });
t('topDoc', function () { return realTop.document.title; });
t('topStorage', function () { return realTop.localStorage.getItem('c115:secret'); });
t('parentStorage', function () { return window.parent.localStorage.getItem('c115:secret'); });
t('storage', function () { return localStorage.getItem('c115:secret'); });
t('cookie', function () { return document.cookie; });
parent.postMessage('r:' + JSON.stringify(r), '*');
</script></body></html>`;
const PAGE = '<html><head><title>p</title></head><body><pre id="res">waiting</pre><script>' +
  'window.addEventListener("message",function(e){if(typeof e.data==="string"&&e.data.indexOf("r:")===0){var f=document.getElementById("w");' +
  'document.getElementById("res").textContent=JSON.stringify(Object.assign(JSON.parse(e.data.slice(2)),{sandbox:f.getAttribute("sandbox"),src:f.src}))}});' +
  'var f=document.createElement("iframe");f.id="w";f.src="' + V + '/w.html#frame=a";document.body.appendChild(f);</script></body></html>';

async function probe(page, secureChecks) {
  const fr = await open(page, { [O + '/']: html(PAGE), [V + '/w.html']: html(PROBE), [V + '/w.html#frame=a']: html(PROBE) }, {
    features: { secureChecks },
    init: () => { try { localStorage.setItem('c115:secret', 's3cret'); document.cookie = 'c115secret=s3cret'; } catch (_) {} },
  });
  await expect(fr.locator('#res')).not.toHaveText('waiting');
  const res = JSON.parse(await fr.locator('#res').textContent());
  const widget = page.frames().find((f) => f.parentFrame() === fr);
  return { res, url: widget.url() };
}

test('secureChecks on: the vendor widget is a secure blob: frame that cannot read the app', async ({ page }) => {
  const { res, url } = await probe(page, true);
  expect(url).toMatch(/^blob:.*#frame=a$/);
  expect(res).toMatchObject({ secure: true, subtle: true, hash: '#frame=a', src: V + '/w.html#frame=a' });
  expect(res.sandbox).toContain('allow-scripts');
  expect(res.sandbox).not.toContain('allow-same-origin');
  for (const k of ['parentDoc', 'topDoc', 'topStorage', 'parentStorage']) expect(res[k], k).toBe('blocked');
  expect(res.storage).not.toContain('s3cret');
  expect(res.cookie).not.toContain('s3cret');
});

test('secureChecks off: the vendor widget stays a data: frame without crypto.subtle', async ({ page }) => {
  const { res, url } = await probe(page, false);
  expect(url).toMatch(/^data:/);
  expect(res).toMatchObject({ secure: false, subtle: false, sandbox: null });
});

// ── One relay per checked site, the browser's own identity ──
test('a page with a check widget: no relay rotation for it or the vendor; other sites still rotate', async ({ page }) => {
  await open(page, { [O + '/']: html('<html><body><div class="cf-turnstile" data-sitekey="k"></div>hi</body></html>') });
  const r = await page.evaluate(() => [window.LB_pickRelay('c115.test'), window.LB_pickRelay('www.c115.test'), window.LB_pickRelay('newassets.hcaptcha.com'), window.LB_pickRelay('other.test')]);
  expect(r.slice(0, 3)).toEqual([null, null, null]);
  expect(r[3]).toMatch(/^wss?:/);
});

const UAPAGE = '<html><body><pre id="ua"></pre><script>document.getElementById("ua").textContent=navigator.userAgent</script></body></html>';

test('a custom User-Agent is used on an ordinary site', async ({ page }) => {
  const fr = await open(page, { [O + '/']: html(UAPAGE) }, { ua: CUSTOM });
  await expect(fr.locator('#ua')).toHaveText(CUSTOM);
  expect(await page.evaluate((u) => window.__net.log.find((x) => x.url === u).headers['user-agent'], O + '/')).toBe(CUSTOM);
});

test('with no custom User-Agent an ordinary site reads the browser\'s own, the same one requests send', async ({ page }) => {
  const fr = await open(page, { [O + '/']: html(UAPAGE) });
  const real = await page.evaluate(() => [navigator.userAgent, navigator.platform]);
  await expect(fr.locator('#ua')).toHaveText(real[0]);
  expect(await fr.evaluate(() => navigator.platform)).toBe(real[1]);
  expect(await page.evaluate((u) => window.__net.log.find((x) => x.url === u).headers['user-agent'], O + '/')).toBe(real[0]);
});

const CHALLENGE = { status: 403, headers: { 'content-type': 'text/html', server: 'cloudflare', 'cf-mitigated': 'challenge', 'cf-ray': '8a1b2c3d4e5f6a7b-ORD' }, body: '<html><head><title>Just a moment...</title></head><body></body></html>' };

test('challenged site: the card says why, shows the Ray ID, and the retry sends the browser identity', async ({ page }) => {
  const fr = await open(page, { [O + '/']: CHALLENGE }, { ua: CUSTOM });
  await expect(fr.locator('main[data-lb-card]')).toContainText('This site wants to check you are a person. Limitless shares one address between members, so sites ask more often.');
  await expect(fr.locator('#ray code')).toHaveText('8a1b2c3d4e5f6a7b-ORD');
  await expect(fr.locator('#rayCopy')).toBeVisible();
  await expect(fr.locator('#uaNote')).toContainText('You changed your browser identity in Settings');
  await page.evaluate(([u, body]) => { __respond(u, { headers: { 'content-type': 'text/html' }, body }); window.LB_go(u); }, [O + '/', UAPAGE]);
  const real = await page.evaluate(() => navigator.userAgent);
  await expect((await (await page.locator('#frame').elementHandle()).contentFrame()).locator('#ua')).toHaveText(real);
  expect(await page.evaluate((u) => window.__net.log.filter((x) => x.url === u).pop().headers['user-agent'], O + '/')).toBe(real);
});

test('a pass that was sent and refused is named as such', async ({ page }) => {
  const fr = await open(page, { [O + '/']: { ...CHALLENGE, headers: { ...CHALLENGE.headers, 'set-cookie': 'x=1' } } }, {
    init: () => { try { localStorage.setItem('limitless:cookies:v1', JSON.stringify([{ n: 'cf_clearance', v: 'abc', d: 'c115.test', p: '/', ho: true }])); } catch (_) {} },
  });
  await expect(fr.locator('main[data-lb-card]')).toContainText('The site did not accept the pass. Open it outside Limitless.');
  await expect(fr.locator('#uaNote')).toHaveCount(0);
});

test('Cloudflare address ban (error 1006) says the address is blocked and offers no retry', async ({ page }) => {
  const fr = await open(page, { [O + '/']: { status: 403, headers: { 'content-type': 'text/html', server: 'cloudflare', 'cf-ray': '8a1b2c3d4e5f6a7b-ORD' }, body: '<html><head><title>Access denied</title></head><body><h1>Error <span class="cf-error-code">1006</span></h1></body></html>' } });
  await expect(fr.locator('h1')).toHaveText('This site blocks the address Limitless connects from');
  await expect(fr.locator('#outside')).toBeVisible();
  await expect(fr.locator('#retry')).toHaveCount(0);
});

test('a check page with no proving header keeps the general text', async ({ page }) => {
  const fr = await open(page, { [O + '/']: { status: 403, headers: { 'content-type': 'text/html' }, body: '<title>Security check</title><p>Verify you are human</p><div class="cf-turnstile"></div>' } });
  await expect(fr.locator('.cause').first()).toHaveText('The site asked to confirm you are a person, and that check does not work here. You can try again, or open the address outside Limitless.');
  await expect(fr.locator('#ray')).toHaveCount(0);
});

test('secureChecks on: a frame made inside the widget loads the same way', async ({ page }) => {
  const outer = '<html><body><script>window.addEventListener("message",function(e){if(String(e.data).indexOf("n:")===0)parent.postMessage(e.data,"*")});' +
    'var f=document.createElement("iframe");f.src="' + V + '/n.html";document.body.appendChild(f);</script></body></html>';
  const inner = '<html><body><script>parent.postMessage("n:"+isSecureContext+":"+!!crypto.subtle,"*")</script></body></html>';
  const pg = '<html><body><pre id="res">waiting</pre><script>window.addEventListener("message",function(e){if(String(e.data).indexOf("n:")===0)document.getElementById("res").textContent=e.data});' +
    'var f=document.createElement("iframe");f.src="' + V + '/o.html";document.body.appendChild(f);</script></body></html>';
  const fr = await open(page, { [O + '/']: html(pg), [V + '/o.html']: html(outer), [V + '/n.html']: html(inner) }, { features: { secureChecks: true } });
  await expect(fr.locator('#res')).toHaveText('n:true:true');
});
