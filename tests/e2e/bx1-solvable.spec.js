const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// BX-1 (docs/2.0/specs/10-bot-checks-2.md): the ad blocker never touches the hosts a bot check needs.
test('blocklist and custom filters never match challenge hosts or google.com/recaptcha', async ({ page }) => {
  await boot(page);
  const blocked = await page.evaluate(() => {
    LB_blocklist.setList(['cloudflare.com', 'hcaptcha.com', 'recaptcha.net', 'google.com', 'gstatic.com']);
    const urls = ['https://challenges.cloudflare.com/turnstile/v0/api.js', 'https://hcaptcha.com/1/api.js', 'https://js.hcaptcha.com/1/api.js',
      'https://www.recaptcha.net/recaptcha/api.js', 'https://www.google.com/recaptcha/api.js', 'https://www.google.com/recaptcha/api2/anchor?k=x'];
    return urls.filter((u) => LB_shouldSkip(u));
  });
  expect(blocked).toEqual([]);
});

// A widget frame (data: URL, origin "null") and its page must be able to talk with real origins, the way Turnstile and reCAPTCHA do.
const { SETUP } = require('./s3-helpers');
// Run twice: an ordinary widget host (data: frame), and a check vendor host with features.secureChecks (sandboxed blob: frame).
const O = 'https://bx1.test';
for (const [W, secure] of [['https://widget.test', false], ['https://newassets.hcaptcha.com', true]]) test.describe(secure ? 'secure blob frame' : 'data frame', () => {
const PAGE = '<html><head><title>p</title></head><body><div id="ok">ok</div><p id="res">waiting</p><script src="' + O + '/p.js"></script></body></html>';
const PAGEJS = 'var log=[],f=document.createElement("iframe");window.addEventListener("message",function(e){if(typeof e.data!=="string")return;' +
  'log.push(["page",e.origin,e.data,e.source===f.contentWindow]);document.getElementById("res").textContent=JSON.stringify(log)});' +
  'f.src="' + W + '/w.html";document.body.appendChild(f);' +
  'setTimeout(function(){f.contentWindow.postMessage("ping","' + W + '")},2500);';
const WIDGET = '<html><head><title>w</title></head><body><script>' +
  'parent.postMessage("hello","' + O + '");' +
  'window.addEventListener("message",function(e){if(e.data==="ping")parent.postMessage("pong:"+e.origin+":"+e.data,"' + O + '")});' +
  '</script></body></html>';

async function run(page, on, pageJs = PAGEJS, widget = WIDGET, extra = {}) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, solvableChecks: on, secureChecks: secure } });
  await page.evaluate(SETUP);
  await page.evaluate(([o, w, p, wi, pj]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: p });
    __respond(o + '/p.js', { headers: { 'content-type': 'application/javascript' }, body: pj });
    __respond(w + '/w.html', { headers: { 'content-type': 'text/html' }, body: wi });
    __respond(w + '/w.html#frame=x&id=7', { headers: { 'content-type': 'text/html' }, body: wi });
    __respond(w + '/wk.js', { headers: { 'content-type': 'application/javascript' }, body: 'onmessage=function(e){postMessage("echo:"+e.data)}' });
  }, [O, W, PAGE, widget, pageJs]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok');
  await page.waitForTimeout(3000);
  return fr.evaluate(() => document.getElementById('res').textContent);
}

test('solvableChecks on: page and widget frame exchange messages with real origins', async ({ page }) => {
  const res = JSON.parse(await run(page, true));
  expect(res).toContainEqual(['page', W, 'hello', true]);
  expect(res).toContainEqual(['page', W, 'pong:' + O + ':ping', true]);
});

test('solvableChecks off: the widget cannot reach its page (null origin)', async ({ page }) => {
  expect(await run(page, false)).toBe('waiting');
});

// What reCAPTCHA and hCaptcha need on top of the message hooks: a widget reads its id from location.hash (a data: URL keeps the fragment), its page reads
// HTMLIFrameElement off a clean frame (a bound constructor loses .prototype), the widget awaits requestStorageAccess (a data: frame is insecure and rejects)
// and talks to a Worker it listens to and posts to before the worker exists.
const PAGEJS2 = 'var out={},b=document.createElement("iframe");document.body.appendChild(b);out.ctor=typeof b.contentWindow.HTMLIFrameElement.prototype;' +
  'window.addEventListener("message",function(e){if(typeof e.data==="string"&&e.data.indexOf("w:")===0){out.w=JSON.parse(e.data.slice(2));document.getElementById("res").textContent=JSON.stringify(out)}});' +
  'var f=document.createElement("iframe");f.src="' + W + '/w.html#frame=x&id=7";document.body.appendChild(f);';
const WIDGET2 = '<html><head><title>w</title></head><body><script>var r={hash:location.hash};function up(){parent.postMessage("w:"+JSON.stringify(r),"*")}up();' +
  'try{var wk=new Worker("' + W + '/wk.js");wk.addEventListener("message",function(e){r.wk=e.data;up();Promise.resolve(document.requestStorageAccess()).then(function(){r.rsa="ok"},function(x){r.rsa="rejected"}).then(up)});wk.postMessage("hi")}catch(x){r.err=String(x);up()}</script></body></html>';

test('solvableChecks on: widget keeps its hash, worker queue, storage access and constructor statics', async ({ page }) => {
  const res = JSON.parse(await run(page, true, PAGEJS2, WIDGET2));
  expect(res).toEqual({ ctor: 'object', w: { hash: '#frame=x&id=7', wk: 'echo:hi', rsa: 'ok' } });
});

// reCAPTCHA cause 4: its reload call answered 403 because every request a widget makes was sent with the page's Origin, Referer and Sec-Fetch-Site
// (Google compares them with the widget's own). With the switch on a request from a widget carries the widget's origin and URL.
const WIDGET4 = '<html><body><script>fetch("' + W + '/api",{method:"POST",body:"x"}).catch(function(){});</script></body></html>';
const PAGEJS4 = 'var f=document.createElement("iframe");f.src="' + W + '/w4.html#h";document.body.appendChild(f);';

async function widgetReq(page, on) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, solvableChecks: on, secureChecks: secure } });
  await page.evaluate(SETUP);
  await page.evaluate(([o, w, p, pj, wi]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: p });
    __respond(o + '/p.js', { headers: { 'content-type': 'application/javascript' }, body: pj });
    __respond(w + '/w4.html', { headers: { 'content-type': 'text/html' }, body: wi });
    __respond(w + '/w4.html#h', { headers: { 'content-type': 'text/html' }, body: wi });
    __respond(w + '/api', { headers: { 'content-type': 'text/plain' }, body: 'ok' });
  }, [O, W, PAGE, PAGEJS4, WIDGET4]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction((w) => window.__net.log.some((x) => x.url === w + '/api'), W, { timeout: 15000 });
  return page.evaluate((w) => { const h = window.__net.log.find((x) => x.url === w + '/api').headers; return { origin: h.origin, referer: h.referer, site: h['sec-fetch-site'] }; }, W);
}

test('solvableChecks on: a request from a widget carries the widget origin, referer and same-origin', async ({ page }) => {
  expect(await widgetReq(page, true)).toEqual({ origin: W, referer: W + '/w4.html', site: 'same-origin' });
});

test('solvableChecks off: a request from a widget still carries the page origin', async ({ page }) => {
  expect((await widgetReq(page, false)).origin).toBe(O);
});
});
