const { expect } = require('@playwright/test');

// The e2e server has no version.json. Since 0.3.0 the defaults are "our relay off, public relays on" (no page cache, no warm-up),
// which makes go() swap libcurl sessions and replaces the stubs most specs install. boot() therefore answers /version.json with the
// pre-0.3 feature set (the 1.0 path) at CONTEXT level, so a test's own page.route for version.json still wins.
// Pass { features: null } to get the real 0.3.0 defaults (no version.json at all).
const LEGACY_FEATURES = { ownRelay: true, ownSockets: 4, pageCache: true, warm: true };
const legacyVersion = (f) => (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 'dev', sha: 'dev', features: process.env.LB_TEST_TOKREWRITE === '1' ? { tokRewrite: true, ...f } : f }) });

// features.isolate with a second local origin: the app is 127.0.0.1, the view shell is served (pinned to it) from localhost.
// boot() turns it on for every spec that uses it when LB_E2E_FEATURES=isolate.
const PORT = process.env.LB_E2E_PORT || '8599', HOST = process.env.LB_E2E_HOST || '127.0.0.1';
const shellHtml = () => require('fs').readFileSync(require('path').join(__dirname, '../../view/frame.html'), 'utf8')
  .replace(/var APP = '[^']*';/, `var APP = 'http://${HOST}:${PORT}';`);
// { sites: true } or LB_E2E_FEATURES=isolate-sites: a view host per site, on <label>.localhost. For timings add LB_E2E_HOST=app.lb.localhost:
// app and view hosts are then one site and share a process, as in prod (127.0.0.1 and *.localhost do not).
async function isolate(page, { sites = /isolate-sites/.test(process.env.LB_E2E_FEATURES || '') } = {}) {
  page.lbIsolated = true;   // the first caller's choice of host wins over the run's
  await page.context().route('**/view/frame.html*', (route) => route.fulfill({ contentType: 'text/html', body: shellHtml() }));
  // whatever answers version.json (this file, a spec's own route), add the switch on the way in
  await page.context().addInitScript((sites) => {
    if (window !== window.top) return;
    const real = window.fetch;
    window.fetch = async function (u, o) {
      const r = await real.call(this, u, o);
      if (!/\/version\.json(\?|$)/.test(String((u && u.url) || u)) || !r.ok) return r;
      const j = await r.json();
      return new Response(JSON.stringify({ ...j, features: { ...j.features, isolate: true }, viewOrigin: location.origin.replace(/127\.0\.0\.1|app\.lb\.localhost/, (h) => (sites ? '{site}.' : '') + (h === '127.0.0.1' ? 'localhost' : 'lb.localhost')) }), { headers: { 'content-type': 'application/json' } });
    };
  }, sites);
}

/** Load the app shell from the static server and dismiss the first-run overlays. Returns the page error list. */
async function boot(page, { init, arg, tourTimeout = 12000, features = LEGACY_FEATURES } = {}) {
  const errors = [];
  if (features) await page.context().route('**/version.json*', legacyVersion(features));
  if (!page.lbIsolated && /\bisolate\b/.test(process.env.LB_E2E_FEATURES || '')) await isolate(page);
  page.on('pageerror', (e) => errors.push(String(e)));
  if (init) await page.addInitScript(init, arg);
  await page.goto('/index.html');
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  const no = page.locator('#lbRelayNo');
  if (await no.isVisible().catch(() => false)) await no.click();
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: tourTimeout }); await skip.click(); } catch (_) {}
  await expect(page.locator('#tutorialOverlay')).toBeHidden();
  if (await no.isVisible().catch(() => false)) await no.click();
  return errors;
}

/** Click an item of the Limitless menu (the toolbar buttons moved into it in 1.0). */
async function menuItem(page, id) {
  await page.locator('#lbMenuBtn').click();
  await page.locator(`#lbMenu .lb-mi[data-id="${id}"]`).click();
}

module.exports = { boot, menuItem, isolate, LEGACY_FEATURES };
