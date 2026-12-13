// @ts-check
// BC-4 step 1: what do captcha widgets do inside Limitless? Opt-in (LB_CHALLENGE=1), stack, NOT in npm test. Run through the rehearsal stack:
//   LB_CHALLENGE=1 flock /tmp/limitless-rehearsal.lock deploy/rehearsal/run.sh --project=chromebook tests/stack/challenge.spec.js
// Pages come from tests/fixtures/sites/server.js (/challenge/<case>) and use the vendors' published TEST sitekeys only.
// Records per case: renders (widget iframe/element present), error (the page's error text or an error card), token (length, 0 = none).
// Output: test-results/challenge-<sha>.json; copy the rows into docs/1.3/BOTCHECK-RESULTS.md. Nothing solves anything. BX-1: the harness also records the
// widget iframes, the vendor requests, console errors and page errors, and (LB_CHALLENGE_CLICK=1, TEST sitekeys only) clicks the widget once like a member would.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { applyProfile } = require('../lib/profile');

const BASE = process.env.REHEARSAL_BASE || 'http://127.0.0.1:8590';
const FIX = process.env.LB_FIXTURES_URL || 'http://10.89.85.10:8080';
const CASES = ['turnstile-pass', 'turnstile-fail', 'turnstile-interactive', 'hcaptcha-pass', 'recaptcha-pass'];
const MOCK = process.env.REHEARSAL_MOCK || 'http://127.0.0.1:8591';
const out = [];

// Same mock-GATE sign-in as sites.spec.js (alice).
async function signIn(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in with GLL ID' }).click();
  await page.waitForURL(`${MOCK}/oidc/authorize**`);
  await page.locator('input[name=user][value=alice]').check();
  await page.locator('#continue').click();
  await expect(page.locator('#url')).toBeVisible({ timeout: 90000 });
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click(); } catch (_) {}
  const no = page.locator('#lbRelayNo');
  if (await no.isVisible().catch(() => false)) await no.click();
}

test.skip(process.env.LB_CHALLENGE !== '1', 'LB_CHALLENGE=1 only');
test.describe.configure({ mode: 'serial' });
test.setTimeout(180000);

for (const name of CASES) {
  test('challenge fixture ' + name, async ({ browser }, testInfo) => {
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    const row = { case: name, renders: false, error: null, token: 0, date: new Date().toISOString().slice(0, 10), iframes: [], vendorReqs: [], logs: [] };
    const VENDOR = /challenges\.cloudflare\.com|hcaptcha\.com|recaptcha\.net|google\.com\/recaptcha|gstatic\.com\/recaptcha/;
    page.on('request', (rq) => { if (VENDOR.test(rq.url()) && row.vendorReqs.length < 20) row.vendorReqs.push(rq.url().slice(0, 110)); });
    page.on('console', (m) => { if (/error|warn/.test(m.type()) && !/escape its sandboxing|404 \(Not Found\)|requestStorageAccess/.test(m.text()) && row.logs.length < 40) row.logs.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => { if (row.logs.length < 40) row.logs.push('pageerror: ' + String(e.message).slice(0, 200)); });
    try {
      await applyProfile(page, testInfo);
      await signIn(page);
      await page.locator('#url').fill(`${FIX}/challenge/${name}`);
      await page.keyboard.press('Enter');
      const fh = await page.waitForSelector('#frame', { timeout: 30000 });
      await page.waitForTimeout(20000);
      const srcdoc = await fh.getAttribute('srcdoc');
      if (srcdoc && /Error - Limitless/.test(srcdoc)) row.error = 'error card: ' + srcdoc.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160);
      else {
        const frame = await fh.contentFrame();
        const probe = () => frame.evaluate(() => ({ renders: !!document.querySelector('.cf-turnstile iframe, .h-captcha iframe, .g-recaptcha iframe'), res: (document.getElementById('result') || {}).textContent || '', ifr: [...document.querySelectorAll('iframe')].map((f) => (f.getAttribute('data-lb-frame-src') || f.src || '').slice(0, 100) + ' @' + Math.round(f.getBoundingClientRect().width) + 'x' + Math.round(f.getBoundingClientRect().height)) }));
        let r = await probe();
        if (process.env.LB_CHALLENGE_CLICK === '1' && !/^token:/.test(r.res)) {
          // Turnstile keeps its iframe in a closed shadow root: click the left side of the widget's container, where the checkbox is
          const box = await frame.locator('.cf-turnstile, .h-captcha iframe, .g-recaptcha iframe').first().boundingBox();
          if (box) { await page.mouse.click(box.x + 30, box.y + box.height / 2); await page.waitForTimeout(15000); r = await probe(); row.clicked = true; }
        }
        row.renders = r.renders; row.iframes = r.ifr;
        const m = /^token:(\d+)/.exec(r.res); if (m) row.token = +m[1]; else if (/^error:/.test(r.res)) row.error = r.res.slice(0, 80);
      }
    } catch (e) { row.error = 'harness: ' + String(e.message).slice(0, 120); }
    out.push(row);
    await ctx.close();
  });
}

test.afterAll(() => {
  if (!out.length) return;
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync(path.join('test-results', `challenge-${process.env.LB_SPEED_SHA || 'dev'}.json`), JSON.stringify(out, null, 1));
});
