// @ts-check
// What the automated checks cannot see: screenshots of bot checks and worker sites with the frameNet and lockdown switches off and on.
//   LB_SHOTS=1 flock /tmp/limitless-rehearsal.lock deploy/rehearsal/run.sh --project=chromium --workers=3 tests/stack/lockdown-shots.spec.js
// Output: $LB_SHOTS_DIR (default <tmp>/lockdown-shots)/<site>-<mode>.png and .json (blocked hosts, frame texts). Look at the pictures before any turn-on.
const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');
const BASE = process.env.REHEARSAL_BASE || 'http://127.0.0.1:8590';
const OUT = process.env.LB_SHOTS_DIR || path.join(require('os').tmpdir(), 'lockdown-shots');   // not test-results: every other Playwright run empties it
const SITES = { recaptcha: 'https://www.google.com/recaptcha/api2/demo', hcaptcha: 'https://accounts.hcaptcha.com/demo', turnstile: 'https://2captcha.com/demo/cloudflare-turnstile', twitch: 'https://www.twitch.tv/monstercat', kahoot: 'https://kahoot.it/' };
const MODES = { off: {}, net: { frameNet: true }, lock: { frameNet: true, lockdown: true } };
const MOCK = process.env.REHEARSAL_MOCK || 'http://127.0.0.1:8591';
const only = (process.env.LB_SHOTS_ONLY || '').split(',').filter(Boolean);
test.skip(process.env.LB_SHOTS !== '1', 'set LB_SHOTS=1');
async function signIn(page) {
  await page.goto(BASE + '/');
  await page.getByRole('link', { name: 'Sign in with GLL ID' }).click();
  await page.waitForURL(`${MOCK}/oidc/authorize**`);
  await page.locator('input[name=user][value=owner]').check();
  await page.locator('#continue').click();
  await expect(page.locator('#url')).toBeVisible({ timeout: 90000 });
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click(); } catch (_) {}
  const no = page.locator('#lbRelayNo'); if (await no.isVisible().catch(() => false)) await no.click();
}
for (const [s, url] of Object.entries(SITES)) for (const [m, f] of Object.entries(MODES)) {
  if (only.length && !only.includes(s)) continue;
  test(`${s} ${m}`, async ({ page, context }) => {
    test.setTimeout(120000);
    await context.route('**/version.json*', async (r) => { const x = await r.fetch(); const j = await x.json(); Object.assign(j.features, f); await r.fulfill({ response: x, json: j }); });
    await signIn(page);
    await page.evaluate(() => window.LB_featuresReady);
    await page.evaluate((u) => { window.LB_go(u); }, url);
    await page.waitForFunction(() => { const c = window.__lbPerf && window.__lbPerf.cur; return c && c.marks.shown != null; }, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(12000);
    fs.mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: path.join(OUT, `${s}-${m}.png`) });
    const texts = []; for (const fr of page.frames().slice(1)) texts.push((await fr.evaluate(() => (document.body ? document.body.innerText : '').slice(0, 160)).catch(() => 'x')).replace(/\s+/g, ' '));
    const css = []; for (const fr of page.frames().slice(1)) css.push(await fr.evaluate(() => [...document.querySelectorAll('link[rel~=stylesheet],style')].map((l) => [l.tagName, (l.getAttribute('href') || '').slice(0, 40), l.getAttribute('data-original-href'), l.sheet ? l.sheet.cssRules.length : null, (l.textContent.match(/url\(/g) || []).length])).catch(() => 'x'));
    const st = await page.evaluate(() => ({ on: [window.LB_features.frameNet, window.LB_features.lockdown], blocked: window.LB_rewrite.stats().cspBlocked || {}, recent: (window.LB_lockdown || {}).recent || [] }));
    fs.writeFileSync(path.join(OUT, `${s}-${m}.json`), JSON.stringify({ ...st, texts, css }, null, 1));
    expect(st.on).toEqual([!!f.frameNet, !!f.lockdown]);
  });
}
