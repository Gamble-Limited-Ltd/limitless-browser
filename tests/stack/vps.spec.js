// @ts-check
// MS-4 real-VPS lane (docs/1.3/specs/01-measuring.md). Runs only with LB_VPS=1, through scripts/vps-lane.sh (which enforces the
// 22:00 to 06:00 Chicago window and the monthly GB meter, and loads the credentials). NOT part of `npm test`.
// Opens PROD Limitless, signs in once through the real GLL ID page as the lbtest (Cardinal) or lbtest-free (Ordinal) account, saves the
// session cookies to ~/.local/state/limitless-tests/results/vps-state-<account>.json (gitignored, mode 600), then loads tests/stack/official-sites.json in the
// chromebook profile: LB_VPS_REPS (3) fresh contexts per site, each loading cold then warm, exactly like speed.spec.js (same helpers,
// tests/lib/speed-core.js). Output ~/.local/state/limitless-tests/results/vps-<date>-<account>[-<LB_VPS_TAG>].json has speed.spec.js's shape, so
//   node scripts/x-native.mjs test-results/vps-....json test-results/native-....json
// works (native: LB_NATIVE=1 LB_SPEED_SITES=tests/stack/official-sites.json, see CLAUDE.md).
// Bytes meter: every CDP Network.loadingFinished encodedDataLength plus WebSocket frames in all pages of the run (sign-in excluded
// only when it used the saved session; scrolling included) = what crossed the browser's network = what the VPS carried. The total is
// written to LB_VPS_BYTES_FILE (after every site, so a crash still counts) and into the output as `vpsBytes`. The run stops itself when
// the total passes LB_VPS_BUDGET (bytes left until 50 GB) or when the app reports the abuse throttle.
// Credentials: env LB_VPS_USER / LB_VPS_PASS only. Typed with keyboard.insertText (fill() would echo them in Playwright call logs),
// never logged; errors from sign-in are replaced by a generic message.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { applyProfile } = require('../lib/profile');
const { initScript, navigate, summarize } = require('../lib/speed-core');

const BASE = process.env.LB_VPS_BASE || 'https://limitless.taps-holdings.org';
const REPS = parseInt(process.env.LB_VPS_REPS || '3', 10);
const ACCOUNT = process.env.LB_VPS_ACCOUNT || 'lbtest';
const PUBLANE = process.env.LB_VPS_PUBLANE === '1'; // sets the device-only key that turns features.pubLane on
const TAG = [PUBLANE ? 'publane' : '', (process.env.LB_VPS_TAG || '').replace(/[^\w.-]/g, '')].filter(Boolean).map((t) => `-${t}`).join('');
const BUDGET = process.env.LB_VPS_BUDGET ? Number(process.env.LB_VPS_BUDGET) : Infinity;
const ONLY = process.env.LB_VPS_ONLY ? process.env.LB_VPS_ONLY.split(',') : null;
const SITES = JSON.parse(fs.readFileSync(process.env.LB_VPS_SITES || path.join(__dirname, 'official-sites.json'), 'utf8'));
const MARKS = ['firstBytes', 'dom', 'shown', 'load', 'vpImages'];
const EXTRA = ['rxBytes', 'txBytes', 'longTaskCount', 'longTaskMs', 'cls', 'vpImagesN'];
const THROTTLE = /throttl|too many|slow(ed)? down|rate limit/i;
const DIR = process.env.LB_VPS_OUT || path.join(require('os').homedir(), '.local', 'state', 'limitless-tests', 'results');   // outside test-results/: Playwright wipes that folder on every run
const STATE = path.join(DIR, `vps-state-${ACCOUNT}.json`);

const laneStats = (page) => page.evaluate(() => { try { return window.LB_pubLane && window.LB_pubLane.stats ? JSON.parse(JSON.stringify(window.LB_pubLane.stats())) : null; } catch (e) { return null; } }).catch(() => null);
const total = { bytes: 0 }; // everything the run's pages received and sent

async function openPage(browser, testInfo, cookies) {
  const ctx = await browser.newContext({ baseURL: BASE, ...(cookies ? { storageState: { cookies, origins: [] } } : {}) });
  await ctx.addInitScript(initScript);
  if (PUBLANE) await ctx.addInitScript(() => { try { localStorage.setItem('limitless:publane-test:v1', '1'); } catch (e) {} });
  const page = await ctx.newPage();
  const cdp = (await applyProfile(page, testInfo)) || (await ctx.newCDPSession(page));
  await cdp.send('Network.enable');
  const bytes = { rx: 0, tx: 0 };
  const wsLen = (r) => (r.opcode === 1 ? Buffer.byteLength(r.payloadData || '') : Math.floor(((r.payloadData || '').length * 3) / 4));
  cdp.on('Network.loadingFinished', (e) => { bytes.rx += e.encodedDataLength || 0; total.bytes += e.encodedDataLength || 0; });
  cdp.on('Network.webSocketFrameReceived', (e) => { bytes.rx += wsLen(e.response); total.bytes += wsLen(e.response); });
  cdp.on('Network.webSocketFrameSent', (e) => { bytes.tx += wsLen(e.response); total.bytes += wsLen(e.response); });
  return { ctx, page, bytes };
}

async function dismissOverlays(page) {
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click(); } catch (_) {}
  const no = page.locator('#lbRelayNo');
  if (await no.isVisible().catch(() => false)) await no.click();
}

/** Real sign-in through the GLL ID page. Throws a generic error (no call log, so no credential text). */
async function signInReal(page) {
  const user = process.env.LB_VPS_USER, pass = process.env.LB_VPS_PASS;
  if (!user || !pass) throw new Error('LB_VPS_USER / LB_VPS_PASS not set');
  try {
    // The gate's own direct sign-in form on the Limitless page (identifier + password), not the GLL ID redirect.
    const login = page.locator('input[name="identifier"]');
    await login.waitFor({ timeout: 60000 });
    await login.focus(); await page.keyboard.insertText(user);
    await page.locator('input[name="password"]').focus(); await page.keyboard.insertText(pass);
    await page.keyboard.press('Enter');
    // After a legal version change the gate asks once for the age/terms box plus the password again (company test account only).
    const age = page.locator('input[type="checkbox"]');
    if (await Promise.race([age.first().waitFor({ timeout: 30000 }).then(() => true), page.locator('#url').waitFor({ timeout: 30000 }).then(() => false)]).catch(() => false)) {
      await age.first().check();
      await page.locator('input[name="password"]').focus(); await page.keyboard.insertText(pass);
      await page.getByRole('button', { name: /continue/i }).click();
    }
    await page.locator('#url').waitFor({ state: 'visible', timeout: 90000 });
  } catch (e) {
    if (process.env.LB_VPS_DEBUG) { const u = new URL(page.url()); console.log('signin-debug', u.host + u.pathname, JSON.stringify(await page.locator('h1,h2,[role=alert],.error,.err').allInnerTexts().catch(() => [])), (await page.locator('body').innerText().catch(() => '')).slice(0, 300).replace(/\s+/g, ' ')); }
    throw new Error('sign-in failed (details withheld: sign-in page)');
  }
}

/** Page is at the app; sign in when it shows the sign-in link instead of the address bar. Returns true when it signed in. */
async function ensureSignedIn(page) {
  await page.goto('/');
  let signedIn = false;
  const bar = page.locator('#url');
  if (!(await bar.isVisible({ timeout: 15000 }).catch(() => false))) { await signInReal(page); signedIn = true; }
  await expect(bar).toBeVisible({ timeout: 90000 });
  await dismissOverlays(page);
  return signedIn;
}

function loadState() { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')).cookies; } catch (_) { return null; } }
async function saveState(ctx) {
  const cookies = await ctx.cookies();
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify({ cookies, origins: [] }), { mode: 0o600 });
  fs.chmodSync(STATE, 0o600);
  return cookies;
}
const flushBytes = () => { if (process.env.LB_VPS_BYTES_FILE) fs.writeFileSync(process.env.LB_VPS_BYTES_FILE, String(total.bytes)); };

test.describe('vps', () => {
  test.skip(process.env.LB_VPS !== '1', 'set LB_VPS=1 (and run through scripts/vps-lane.sh)');

  test('official sites through the real VPS', async ({ browser }, testInfo) => {
    const project = testInfo.project.name;
    const date = new Date().toISOString();
    const out = { sha: 'prod', project, date, reps: REPS, publicReps: REPS, base: BASE, account: ACCOUNT, ...(PUBLANE ? { pubLane: true } : {}), ...(TAG ? { tag: TAG.slice(1) } : {}), boot: {}, sites: {} };
    let cookies = loadState();
    let stop = null;

    for (const site of SITES) {
      if (stop || (ONLY && !ONLY.includes(site.name))) continue;
      const runs = { cold: [], warm: [] }, lane = [];
      for (let i = 0; i < REPS && !stop; i++) {
        let { ctx, page, bytes } = await openPage(browser, testInfo, cookies);
        try {
          if (await ensureSignedIn(page)) cookies = await saveState(ctx);
          runs.cold.push(await navigate(page, bytes, site.url));
          runs.warm.push(await navigate(page, bytes, site.url));
          if (PUBLANE) lane.push(await laneStats(page)); // hit, fallback, breaker, ownPaths (cumulative in this context)
        } catch (e) {
          const msg = String(e).slice(0, 160);
          console.log(`vps[${ACCOUNT}]: ${site.name} rep ${i + 1} failed: ${msg}`);
          if (THROTTLE.test(msg)) stop = 'abuse throttle fired';
          if (/sign-in failed|not set/.test(msg)) stop = 'sign-in failed';
        }
        await ctx.close();
        if (total.bytes > BUDGET) stop = 'monthly VPS byte budget reached';
      }
      const keys = [...MARKS, ...EXTRA];
      out.sites[site.name] = { url: site.url, fixture: false, reps: REPS, cold: summarize(runs.cold, keys), warm: summarize(runs.warm, keys), ...(PUBLANE ? { pubLane: lane } : {}) };
      const c = out.sites[site.name].cold;
      console.log(`vps[${ACCOUNT}]: ${site.name.padEnd(16)} cold shown ${c.shown.median} load ${c.load.median} ms, warm shown ${out.sites[site.name].warm.shown.median} load ${out.sites[site.name].warm.load.median} ms (ok: cold ${runs.cold.length}/${REPS}, warm ${runs.warm.length}/${REPS})`);
      flushBytes();
    }
    if (stop) { out.stopped = stop; console.log(`vps[${ACCOUNT}]: STOPPED early: ${stop}`); }
    out.vpsBytes = total.bytes;
    flushBytes();
    fs.mkdirSync(DIR, { recursive: true });
    const file = path.join(DIR, `vps-${date.slice(0, 10)}-${ACCOUNT}${TAG}.json`);
    fs.writeFileSync(file, JSON.stringify(out, null, 2));
    console.log(`vps: wrote ${file} (${(total.bytes / 1e6).toFixed(1)} MB)`);
    expect(Object.keys(out.sites).length).toBeGreaterThan(0);
  });
});
