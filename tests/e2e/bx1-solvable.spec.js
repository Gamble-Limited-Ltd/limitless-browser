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
const O = 'https://bx1.test', W = 'https://widget.test';
const PAGE = '<html><head><title>p</title></head><body><div id="ok">ok</div><p id="res">waiting</p><script src="' + O + '/p.js"></script></body></html>';
const PAGEJS = 'var log=[],f=document.createElement("iframe");window.addEventListener("message",function(e){if(typeof e.data!=="string")return;' +
  'log.push(["page",e.origin,e.data,e.source===f.contentWindow]);document.getElementById("res").textContent=JSON.stringify(log)});' +
  'f.src="' + W + '/w.html";document.body.appendChild(f);' +
  'setTimeout(function(){f.contentWindow.postMessage("ping","' + W + '")},2500);';
const WIDGET = '<html><head><title>w</title></head><body><script>' +
  'parent.postMessage("hello","' + O + '");' +
  'window.addEventListener("message",function(e){if(e.data==="ping")parent.postMessage("pong:"+e.origin+":"+e.data,"' + O + '")});' +
  '</script></body></html>';

async function run(page, on) {
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: true, warm: true, solvableChecks: on } });
  await page.evaluate(SETUP);
  await page.evaluate(([o, w, p, wi, pj]) => {
    __respond(o + '/', { headers: { 'content-type': 'text/html' }, body: p });
    __respond(o + '/p.js', { headers: { 'content-type': 'application/javascript' }, body: pj });
    __respond(w + '/w.html', { headers: { 'content-type': 'text/html' }, body: wi });
  }, [O, W, PAGE, WIDGET, PAGEJS]);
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
