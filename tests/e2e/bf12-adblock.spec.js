const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');
const { SETUP } = require('./s3-helpers');

// BF-12 (client parts): cookie-banner hiding with its own switch, one-click per-site switch in the shield popover, device-only
// savings counter (7 days rolling), challenge hosts never blocked.
const O = 'https://bf12.test';
const PAGE = '<html><head><title>t</title><script src="https://doubleclick.net/ad.js"></script></head><body><p>hello</p>' +
  '<div id="AcceptCookies" style="height:20px">We use cookies</div><div id="keep" style="height:20px">keep</div></body></html>';

async function load(page, ls = {}, cookieHide = true, preload = true) {
  await boot(page);
  await page.evaluate(SETUP);
  await page.evaluate(([o, html, ls]) => {
    for (const [k, v] of Object.entries(ls)) LB_ls.setItem(k, v);
    __respond(o + '/a', { headers: { 'content-type': 'text/html' }, body: html });
    LB_blocklist.setList(['doubleclick.net']);
  }, [O, PAGE, ls]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(([on, pre]) => { LB_features.cookieHide = on; return pre && window.LB_cookies.load(); }, [cookieHide, preload]);
}
const go = async (page) => {
  await page.evaluate((u) => window.LB_go(u), O + '/a');
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 15000 });
};
const display = async (page, id) => {
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  return fr.evaluate((i) => getComputedStyle(document.getElementById(i)).display, id);
};

test('switch off (default): banner not hidden', async ({ page }) => {
  await load(page, {}, false);
  await go(page);
  expect(await display(page, 'AcceptCookies')).toBe('block');
});

test('cookie banner hidden by default, shown when the cookie switch is off', async ({ page }) => {
  await load(page);
  await go(page);
  expect(await display(page, 'AcceptCookies')).toBe('none');
  expect(await display(page, 'keep')).toBe('block');
  await page.evaluate(() => LB_ls.setItem('limitless:adblock:cookies:v1', 'false'));
  await go(page);
  expect(await display(page, 'AcceptCookies')).toBe('block');
});

test('cookie switch in Settings writes the key', async ({ page }) => {
  await load(page);
  await page.evaluate(() => window.LB_cookies.on());
  const sw = page.locator('#settingsCookieSwitch');
  await expect(sw).toHaveCount(1);
  await sw.evaluate((e) => e.click());
  expect(await page.evaluate(() => LB_ls.getItem('limitless:adblock:cookies:v1'))).toBe('false');
  await sw.evaluate((e) => e.click());
  expect(await page.evaluate(() => LB_ls.getItem('limitless:adblock:cookies:v1'))).toBe('true');
});

test('shield popover switch toggles the allowlist for this site', async ({ page }) => {
  await load(page);
  await go(page);
  await page.locator('#blockToggle').click();
  const btn = page.locator('#adblockPauseSiteBtn');
  await expect(btn).toContainText('Ad block on this site: on');
  await btn.click();
  expect(await page.evaluate(() => JSON.parse(LB_ls.getItem('limitless:adblock:allowlist:v1')))).toEqual(['bf12.test']);
  await page.waitForTimeout(800);   // the page reloads itself, the popover closes
  await page.locator('#blockToggle').click();
  await expect(btn).toContainText('Ad block on this site: off');
  await btn.click();
  expect(await page.evaluate(() => JSON.parse(LB_ls.getItem('limitless:adblock:allowlist:v1')))).toEqual([]);
});

test('shield popover is usable on the new tab page too', async ({ page }) => {
  await load(page);
  await page.locator('#blockToggle').click();
  await expect(page.locator('#adblockPauseSiteBtn')).toBeVisible();
  await expect(page.locator('#adblockPauseSiteBtn')).toContainText('Ad block on this site');
});

test('counter counts a blocked fixture request, once, device only, 7 days rolling', async ({ page }) => {
  await load(page);
  await page.evaluate(() => { LB_ls.removeItem('limitless:adblock:stats:v1'); LB_adstats.reset(); });
  await go(page);
  await expect.poll(() => page.evaluate(() => LB_adstats.summary().n)).toBeGreaterThan(0);
  const n = await page.evaluate(() => LB_adstats.summary().n);
  await go(page);
  expect(await page.evaluate(() => LB_adstats.summary().n)).toBe(n);   // the same URL is not counted twice
  const r = await page.evaluate(() => {
    LB_adstats.flush();
    const old = new Date(Date.now() - 9 * 864e5), ok = new Date(Date.now() - 5 * 864e5);
    const k = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    LB_ls.setItem('limitless:adblock:stats:v1', JSON.stringify({ d: { [k(old)]: [1000, 1e9], [k(ok)]: [240, 6e8] } }));
    LB_adstats.reset(true);
    return { n: LB_adstats.summary().n, text: LB_adstats.text() };
  });
  expect(r.n).toBe(240);
  expect(r.text).toMatch(/^Blocked 240 ads and trackers, saved about /);
  expect(r.text).toMatch(/this week$/);
});

test('challenge hosts are never blocked, and no cookie selector touches a challenge', async ({ page }) => {
  await load(page);
  const r = await page.evaluate(async () => {
    LB_blocklist.setList(['cloudflare.com', 'hcaptcha.com', 'recaptcha.net', 'challenges.cloudflare.com']);
    const hosts = ['challenges.cloudflare.com', 'js.hcaptcha.com', 'newassets.hcaptcha.com', 'www.recaptcha.net', 'client.arkoselabs.com'];
    const blocked = hosts.filter((h) => LB_shouldSkip('https://' + h + '/x.js'));
    const j = await (await fetch('/vendor/blocklist/cookies-2026-12-12/cookies.json')).json();
    const all = [...j.g, ...Object.values(j.h).flat()];
    return { blocked, bad: all.filter((s) => /captcha|turnstile|challenge|cloudflare/i.test(s)).length, n: j.g.length };
  });
  expect(r.blocked).toEqual([]);
  expect(r.bad).toBe(0);
  expect(r.n).toBeGreaterThan(1000);
});

test('generic cookie selectors are picked by id/class present, far fewer than the full list', async ({ page }) => {
  await load(page);
  const r = await page.evaluate(() => {
    const d = document.implementation.createHTMLDocument('x');
    d.body.innerHTML = '<div id="AcceptCookies">c</div><div class="keep">k</div>';
    const t0 = performance.now(), n = window.LB_cookies.apply(d, 'plain.test'), ms = performance.now() - t0;
    const st = d.head.querySelector('style');
    return { n, ms, hides: st.textContent.includes('AcceptCookies') };
  });
  expect(r.n).toBeLessThan(500);
  expect(r.hides).toBe(true);
  console.log('apply ms', r.ms, 'selectors', r.n);
});

test('BF-12: the first page after boot waits briefly for the list and still gets the banner CSS', async ({ page }) => {
  await load(page, {}, true, false);
  expect(await page.evaluate(() => window.LB_cookies.loaded())).toBe(false);
  await go(page);
  expect(await display(page, 'AcceptCookies')).toBe('none');
});
