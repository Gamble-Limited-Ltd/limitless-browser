// @ts-check
// Speed harness. Runs only with LB_SPEED=1, against the rehearsal stack:
//   LB_SPEED=1 deploy/rehearsal/run.sh tests/stack/speed.spec.js        (npm run test:speed)
// run.sh then also starts the fixture sites container (tests/fixtures/sites) and gives the relay the test-only config.
// Runs once per Playwright project: `chromium` (unthrottled) and `chromebook` (1366x768, 4x CPU, 10/5 Mbit/s, 40 ms RTT,
// tests/lib/profile.js). For each site in speed-sites.json, REPS times: a fresh browser context (empty caches, new
// session), sign in as the mock user alice, load the site cold, then load the same URL again warm.
// Per navigation: marks from window.__lbPerf (index.html go()): firstBytes, dom, shown, load in ms since the navigation
// started (plus vpImages: all first-viewport images loaded, and cls: layout shift score of the first 5 s, LD-1, report only); rxBytes/txBytes (CDP: HTTP encoded bytes plus WebSocket frames, i.e. what crossed the browser's network);
// longTaskCount/longTaskMs while the page is scrolled. All measured from outside, so the same harness runs against
// older builds (the 0.2.3 baseline). Boot timings (navigation start to splash hidden, to start page interactive) are
// taken on the sign-in landing (cold) and on a reload (repeat). The fixture news page also gets an in-page DOMParser
// and script-rewrite timing (the app's own LB_rewrite.sync on the fixture scripts).
// Output: test-results/speed-<sha>-<project>.json (medians). Gate only on `fixture: true` sites (public sites are
// reported). Compare two runs with scripts/speed-compare.mjs.
// Env: LB_SPEED_REPS (7), LB_SPEED_PUBLIC_REPS (3), LB_SPEED_PUBLIC=0 (fixtures only), LB_SPEED_ONLY=a,b, LB_SPEED_SHA.
// LB_NATIVE=1: no app, no relay, no sign-in: every non-fixture site is loaded directly (same profile and throttle), cold only,
// and written to test-results/native-<date>-<project>.json in the same shape (`blocked: true` when the site challenged it). Compare: scripts/x-native.mjs.
// Quick tier (npm run test:speed:quick): chromebook only, 3 reps, fixtures only. Release gate: npm run test:speed.
// The mock sign-in runs once per project; later contexts start from the saved cookies only (every other store is empty).
// A navigation that ends in the error card is recorded as an error and not waited out (T3).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { applyProfile } = require('../lib/profile');
const { nativeLoad } = require('../lib/native');
const { initScript, navigate, summarize, viewFrame } = require('../lib/speed-core');
const { finishCeremony, grantRelayPlan } = require('./helpers-member');

const BASE = process.env.REHEARSAL_BASE || 'http://127.0.0.1:8590';
const MOCK = process.env.REHEARSAL_MOCK || 'http://127.0.0.1:8591';
const REPS = parseInt(process.env.LB_SPEED_REPS || '7', 10);
const PUBLIC_REPS = parseInt(process.env.LB_SPEED_PUBLIC_REPS || '3', 10);
const MARKS = ['firstBytes', 'dom', 'shown', 'load', 'vpImages'];
const EXTRA = ['rxBytes', 'txBytes', 'longTaskCount', 'longTaskMs', 'cls', 'vpImagesN'];
const SITES = JSON.parse(fs.readFileSync(process.env.LB_SPEED_SITES || path.join(__dirname, 'speed-sites.json'), 'utf8')); // LB_SPEED_SITES: other site list, e.g. tests/stack/official-sites.json
const NO_PUBLIC = process.env.LB_SPEED_PUBLIC === '0';
const ONLY = process.env.LB_SPEED_ONLY ? process.env.LB_SPEED_ONLY.split(',') : null;
// LB_SPEED_TIER=ordinal|cardinal (run with LB_REHEARSAL_MEMBERSHIP=1): alice finishes the ceremony (Ordinal), or is also granted Cardinal.
const TIER = process.env.LB_SPEED_TIER || '';
// Lanes share one member: the owner, whose socket and stream limits are high enough for several browsers (a member stops at 8 sockets).
const USER = Number(process.env.LB_SPEED_LANES) > 1 && !TIER ? 'owner' : 'alice';
let TIER_DONE = false;
const FIXTURE_ORIGIN = 'http://10.89.85.10:8080';

function sha() {
  if (process.env.LB_SPEED_SHA) return process.env.LB_SPEED_SHA;
  try { return execSync('git rev-parse --short HEAD', { cwd: __dirname }).toString().trim(); } catch { return 'local'; }
}

let SAVED = null; // cookies of the first sign-in (per worker process, so per project run)
async function signIn(page) {
  await page.goto('/');
  if (!SAVED) {
    await page.getByRole('link', { name: 'Sign in with GLL ID' }).click();
    await page.waitForURL(`${MOCK}/oidc/authorize**`);
    await page.locator(`input[name=user][value=${USER}]`).check();
    await page.locator('#continue').click();
  }
  await page.waitForLoadState('load');
  if (TIER && !TIER_DONE) {
    await finishCeremony(page.request);
    if (TIER === 'cardinal') await grantRelayPlan(page.context().browser(), 'alice', 'cardinal');
    TIER_DONE = true;
    await page.goto('/');
  }
  await expect(page.locator('#url')).toBeVisible({ timeout: 90000 });
  // First-run overlays would not block navigation, but dismiss them so they cannot add noise.
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click(); } catch (_) {}
  const no = page.locator('#lbRelayNo');
  if (await no.isVisible().catch(() => false)) await no.click();
  if (!SAVED) { try { SAVED = await page.context().cookies(); } catch (_) {} }
}

/** New context + page with the project profile, byte counters and the init script. */
async function openPage(browser, testInfo, side) {
  const ctx = await browser.newContext({ baseURL: BASE, ...(SAVED ? { storageState: { cookies: SAVED, origins: [] } } : {}) });
  if (side) await ctx.addCookies([{ name: 'lbab', value: side, url: BASE }]);   // nginx picks the A or B tree by this cookie (run.sh)
  await ctx.addInitScript(initScript);
  const page = await ctx.newPage();
  const cdp = (await applyProfile(page, testInfo)) || (await ctx.newCDPSession(page));
  const bytes = { rx: 0, tx: 0 };
  await cdp.send('Network.enable');
  cdp.on('Network.loadingFinished', (e) => { bytes.rx += e.encodedDataLength || 0; });
  const wsLen = (r) => (r.opcode === 1 ? Buffer.byteLength(r.payloadData || '') : Math.floor(((r.payloadData || '').length * 3) / 4));
  cdp.on('Network.webSocketFrameReceived', (e) => { bytes.rx += wsLen(e.response); });
  cdp.on('Network.webSocketFrameSent', (e) => { bytes.tx += wsLen(e.response); });
  return { ctx, page, bytes };
}

/** Wait for the boot timings (splash hidden, start page interactive) and return them. */
async function readBoot(page) {
  try { await page.waitForFunction(() => window.__lbm && window.__lbm.boot.interactive != null, null, { timeout: 60000, polling: 50 }); } catch (_) {}
  return page.evaluate(() => ({ ...window.__lbm.boot }));
}

/** DOMParser and script-rewrite time on the fixture news page, using the app's own functions (see header). */
async function microBench(page) {
  return page.evaluate(async (origin) => {
    const text = async (p) => (await libcurl.fetch(origin + p)).text();
    const html = await text('/news');
    const js = []; for (let i = 1; i <= 12; i++) js.push(await text(`/news/js/${i}.js`));
    const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const parse = [], rw = [];
    for (let k = 0; k < 5; k++) {
      let t = performance.now(); new DOMParser().parseFromString(html, 'text/html'); parse.push(performance.now() - t);
      t = performance.now(); for (const s of js) window.LB_rewrite.sync(s); rw.push(performance.now() - t);
    }
    return { domParserMs: Math.round(med(parse)), rewriteMs: Math.round(med(rw)), htmlBytes: html.length, scriptBytes: js.reduce((a, s) => a + s.length, 0) };
  }, FIXTURE_ORIGIN);
}


// TS-2: record load1 before every rep; while other jobs keep the CPU over 35 percent busy wait up to 60 s, then run and flag the rep noisy.
async function quietRep(env, lanes = 1) {
  const { repNoise, cpuBusy } = await import('../../scripts/lib/gate-quiet.mjs');
  const os = require('os'), fs = require('fs');
  const sample = async () => { const a = fs.readFileSync('/proc/stat', 'utf8'); await new Promise((r) => setTimeout(r, 1000)); return cpuBusy(a, fs.readFileSync('/proc/stat', 'utf8')); };
  let waited = 0, n = repNoise(await sample(), waited, lanes);
  while (n.wait) { await new Promise((r) => setTimeout(r, 4000)); waited += 5; n = repNoise(await sample(), waited, lanes); }
  env.load1.push(Math.round(os.loadavg()[0] * 100) / 100);
  if (n.noisy) env.noisy++;
  if (waited) env.waitedS = (env.waitedS || 0) + waited;
}

/** One boot rep: cold = sign-in landing in a fresh context, repeat = reload. Throws on failure. */
async function bootRep(browser, testInfo, side) {
  const { ctx, page } = await openPage(browser, testInfo, side);
  try {
    await signIn(page);
    const cold = await readBoot(page);
    await page.reload();
    await page.waitForFunction(() => window.__lbm !== undefined);
    return { cold, repeat: await readBoot(page) };
  } finally { await ctx.close(); }
}

/** One site rep in a fresh context: cold load, then the same URL warm. Throws on failure. */
async function siteRep(browser, testInfo, site, micro, side, marksOnly = false) {
  const { ctx, page, bytes } = await openPage(browser, testInfo, side);
  try {
    await signIn(page);
    const cold = await navigate(page, bytes, site.url);
    // the cold load keeps its full pause (the device cache and the service worker settle in it, and warm depends on them)
    const warm = await navigate(page, bytes, site.url, { marksOnly });
    return { cold, warm, micro: micro ? await microBench(page) : null };
  } finally { await ctx.close(); }
}

const BOOT_KEYS = ['splash', 'interactive'];
const SITE_KEYS = [...MARKS, ...EXTRA];
const writeJson = (name, obj) => {
  const dir = path.join(__dirname, '..', '..', 'test-results');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
  console.log(`speed: wrote ${file}`);
};

test.describe('speed', () => {
  test.skip(process.env.LB_SPEED !== '1', 'set LB_SPEED=1 (and run through deploy/rehearsal/run.sh)');

  test('boot, cold and warm page loads', async ({ browser }, testInfo) => {
    test.skip(process.env.LB_SPEED_AB === '1', 'A/B mode runs the interleaved test');
    test.setTimeout(6 * 60 * 60 * 1000);
    const project = testInfo.project.name;
    const out = { sha: sha(), project, date: new Date().toISOString(), reps: REPS, publicReps: PUBLIC_REPS, base: BASE, boot: {}, sites: {}, env: { load1: [], noisy: 0 } };

    // Boot: cold = sign-in landing in a fresh context, repeat = reload.
    if (!ONLY && process.env.LB_NATIVE !== '1') {
      const cold = [], repeat = [];
      for (let i = 0; i < REPS; i++) {
        await quietRep(out.env);
        try { const r = await bootRep(browser, testInfo); cold.push(r.cold); repeat.push(r.repeat); }
        catch (e) { console.log(`speed[${project}]: boot rep ${i + 1} failed: ${String(e).slice(0, 2000)}`); }
      }
      out.boot = { cold: summarize(cold, BOOT_KEYS), repeat: summarize(repeat, BOOT_KEYS) };
      console.log(`speed[${project}]: boot cold splash ${out.boot.cold.splash.median} ms, interactive ${out.boot.cold.interactive.median} ms; repeat splash ${out.boot.repeat.splash.median} ms, interactive ${out.boot.repeat.interactive.median} ms`);
    }

    if (process.env.LB_NATIVE === '1') {
      const nat = { sha: sha(), project, date: out.date, reps: PUBLIC_REPS, native: true, sites: {} };
      for (const site of SITES) {
        if (site.fixture || (ONLY && !ONLY.includes(site.name))) continue;
        const runs = [];
        for (let i = 0; i < PUBLIC_REPS; i++) {
          try { runs.push(await nativeLoad(browser, testInfo, site.url)); } catch (e) { console.log(`native[${project}]: ${site.name} rep ${i + 1} failed: ${String(e).slice(0, 2000)}`); }
        }
        const blocked = runs.length > 0 && runs.every((r) => r.cold.blocked);
        const keys = ['firstBytes', 'dom', 'shown', 'load'];
        const cold = summarize(runs.map((r) => r.cold), keys), warm = summarize(runs.map((r) => r.warm), keys);
        nat.sites[site.name] = { url: site.url, fixture: false, reps: PUBLIC_REPS, ...(blocked ? { blocked: true } : {}), cold, warm };
        console.log(`native[${project}]: ${site.name.padEnd(14)} shown ${cold.shown.median} load ${cold.load.median} ms${blocked ? ' (native blocked)' : ''}`);
      }
      fs.mkdirSync(path.join(__dirname, '..', '..', 'test-results'), { recursive: true });
      const nf = path.join(__dirname, '..', '..', 'test-results', `native-${out.date.slice(0, 10)}-${project}.json`);
      fs.writeFileSync(nf, JSON.stringify(nat, null, 2));
      console.log(`native: wrote ${nf}`);
      return;
    }

    for (const site of SITES) {
      if (ONLY && !ONLY.includes(site.name)) continue;
      if (NO_PUBLIC && !site.fixture) continue;
      const reps = site.fixture ? REPS : PUBLIC_REPS;
      const runs = { cold: [], warm: [] };
      let micro = null;
      for (let i = 0; i < reps; i++) {
        await quietRep(out.env);
        try {
          const r = await siteRep(browser, testInfo, site, site.micro && i === reps - 1);
          runs.cold.push(r.cold); runs.warm.push(r.warm); if (r.micro) micro = r.micro;
        } catch (e) {
          console.log(`speed[${project}]: ${site.name} rep ${i + 1} failed: ${String(e).slice(0, 2000)}`);
        }
      }
      const keys = SITE_KEYS;
      out.sites[site.name] = { url: site.url, fixture: !!site.fixture, reps, cold: summarize(runs.cold, keys), warm: summarize(runs.warm, keys), ...(micro ? { micro } : {}) };
      console.log(`speed[${project}]: ${site.name.padEnd(14)} cold shown ${out.sites[site.name].cold.shown.median} load ${out.sites[site.name].cold.load.median} ms (${Math.round((out.sites[site.name].cold.rxBytes.median || 0) / 1024)} KB), warm shown ${out.sites[site.name].warm.shown.median} load ${out.sites[site.name].warm.load.median} ms`);
    }
    console.log(`speed[${project}]: noisy reps ${out.env.noisy} of ${out.env.load1.length}`);
    writeJson(`speed-${out.sha}-${project}.json`, out);
    expect(Object.keys(out.sites).length).toBeGreaterThan(0);
  });

  // TS-4 (docs/1.3/specs/08-test-speed.md): A and B interleaved in one stack, A then B on even pairs, B then A on odd, each rep in a
  // fresh context. From pair 4 every gated row (boot splash/interactive, fixture shown/load, cold and warm) gets a verdict from
  // scripts/lib/abstat.mjs; an item stops when all its rows are decided, at most 9 pairs. Public sites: PUBLIC_REPS pairs, report only.
  // Env (set by run.sh and gate.mjs): LB_SPEED_AB=1, REHEARSAL_AB_DIR, LB_SPEED_SHA_A, LB_SPEED_SHA_B, LB_SPEED_LANES.
  test('interleaved A/B', async ({ browser }, testInfo) => {
    test.skip(process.env.LB_SPEED_AB !== '1', 'set LB_SPEED_AB=1 with LB_DIST and LB_DIST_B');
    test.setTimeout(8 * 60 * 60 * 1000);
    const AB = process.env.REHEARSAL_AB_DIR;
    expect(AB, 'run.sh sets REHEARSAL_AB_DIR when LB_DIST_B is given').toBeTruthy();
    const { decide, MIN_PAIRS, MAX_PAIRS } = await import('../../scripts/lib/abstat.mjs');
    const CAP = Number(process.env.LB_SPEED_MAX_PAIRS) || MAX_PAIRS;   // TS-13: gate.mjs sets ITEM_MAX_PAIRS on the item tier
    const project = testInfo.project.name;
    const SHA = { a: process.env.LB_SPEED_SHA_A || 'a', b: process.env.LB_SPEED_SHA_B || 'b' };
    const env = { load1: [], noisy: 0 };
    const LANES = Math.max(1, Number(process.env.LB_SPEED_LANES) || 1);
    const check = async (page) => page.evaluate(() => fetch('/version.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null));
    const { sideNames } = await import('../../scripts/lib/gate-args.mjs');
    const [nameA, nameB] = sideNames(SHA.a, SHA.b), NAME = { a: nameA, b: nameB };

    // Self-check: each side really serves its own tree, and is isolated exactly when its build says so, before any timing.
    for (const side of ['a', 'b']) {
      const { ctx, page, bytes } = await openPage(browser, testInfo, side);
      try {
        await signIn(page);
        const v = await check(page);
        expect(String(v?.sha)).toContain(SHA[side]);
        const fixture = SITES.find((s) => s.fixture);
        if (fixture) {
          await navigate(page, bytes, fixture.url, { marksOnly: true });
          const f = viewFrame(page);
          expect(!!f, `side ${side}: isolated page`).toBe(v.features?.isolate === true);
          if (f) await expect(f.locator('body')).not.toBeEmpty();
          console.log(`speed-ab[${project}]: side ${side} page ${f ? `isolated on ${new URL(f.url()).origin}` : 'on the app origin'}`);
        }
      } finally { await ctx.close(); }
    }

    const items = [];
    if (!ONLY) items.push({ name: 'boot', gated: true, rows: ['cold splash', 'cold interactive', 'repeat splash', 'repeat interactive'], run: (br, side) => bootRep(br, testInfo, side) });
    for (const site of SITES) {
      if (ONLY && !ONLY.includes(site.name)) continue;
      if (NO_PUBLIC && !site.fixture) continue;
      items.push({ name: site.name, site, gated: !!site.fixture, rows: ['cold shown', 'cold load', 'warm shown', 'warm load'], run: (br, side, p) => siteRep(br, testInfo, site, site.micro && p === 0, side, p > 0) });
    }
    const reps = new Map(items.map((it) => [it.name, { a: [], b: [] }]));
    const verdicts = {};
    const val = (rep, row) => { if (!rep) return null; const [ph, m] = row.split(' '); const v = rep[ph]?.[m]; return typeof v === 'number' ? v : null; };
    const decideItem = (it) => {
      const r = reps.get(it.name);
      let done = true;
      for (const row of it.rows) {
        const pairs = r.a.map((x, i) => [val(x, row), val(r.b[i], row)]);
        const d = decide(pairs, { maxPairs: CAP });
        verdicts[`${it.name} ${row}`] = { ...d, gated: it.gated, pairs };
        if (d.verdict === 'continue') done = false;
      }
      return done;
    };
    // Lanes (LB_SPEED_LANES): up to that many items at once, each lane in its own browser process. The two sides of a pair still run back to back
    // in one lane, so both see the same machine load. An item goes back in line until its rows are decided.
    const line = items.map((it) => ({ it, p: 0 }));
    let busy = 0;
    const lane = async () => {
      const br = LANES > 1 ? await browser.browserType().launch() : browser;
      try {
        while (line.length || busy) {
          const job = line.shift();
          if (!job) { await new Promise((r) => setTimeout(r, 250)); continue; }
          busy++;
          const { it, p } = job, r = reps.get(it.name);
          await quietRep(env, LANES);
          const got = {};
          for (const side of p % 2 ? ['b', 'a'] : ['a', 'b']) {
            try { got[side] = await it.run(br, side, p); }
            catch (e) { got[side] = null; console.log(`speed-ab[${project}]: ${it.name} pair ${p + 1} side ${side} failed: ${String(e).slice(0, 2000)}`); }
          }
          r.a.push(got.a); r.b.push(got.b);
          const n = p + 1, done = it.gated ? n >= Math.min(MIN_PAIRS, CAP) && decideItem(it) : n >= PUBLIC_REPS;
          if (!done && n < (CAP < MIN_PAIRS ? CAP : MAX_PAIRS)) line.push({ it, p: n });
          busy--;
        }
      } finally { if (br !== browser) await br.close(); }
    };
    await Promise.all(Array.from({ length: Math.min(LANES, items.length) }, lane));
    for (const it of items) if (it.gated) decideItem(it);

    // Per-side files in the old shape, so speed-compare.mjs and the reports keep working.
    for (const side of ['a', 'b']) {
      const out = { sha: SHA[side], project, date: new Date().toISOString(), mode: 'ab', reps: REPS, publicReps: PUBLIC_REPS, base: BASE, boot: {}, sites: {}, env };
      for (const it of items) {
        const list = reps.get(it.name)[side].filter(Boolean);
        if (it.name === 'boot') { out.boot = { cold: summarize(list.map((x) => x.cold), BOOT_KEYS), repeat: summarize(list.map((x) => x.repeat), BOOT_KEYS) }; continue; }
        const micro = list.find((x) => x.micro)?.micro;
        out.sites[it.name] = { url: it.site.url, fixture: it.gated, reps: list.length, cold: summarize(list.map((x) => x.cold), SITE_KEYS), warm: summarize(list.map((x) => x.warm), SITE_KEYS), ...(micro ? { micro } : {}) };
      }
      writeJson(`speed-${NAME[side]}-${project}.json`, out);
    }
    const gated = Object.entries(verdicts).filter(([, v]) => v.gated);
    const count = (k) => gated.filter(([, v]) => v.verdict === k).length;
    const summary = { pass: count('pass'), fail: count('fail'), inconclusive: count('inconclusive'), rows: gated.length };
    for (const [row, v] of gated) console.log(`speed-ab[${project}]: ${row.padEnd(28)} ${v.verdict.padEnd(12)} n ${v.n} A ${v.medianA ?? '-'} B ${v.medianB ?? '-'} 90% [${v.lo ?? '-'}, ${v.hi ?? '-'}] bound ${v.bound ?? '-'}${v.reason ? ` (${v.reason})` : ''}`);
    console.log(`speed-ab[${project}]: ${summary.pass} pass, ${summary.fail} fail, ${summary.inconclusive} inconclusive of ${summary.rows} gated rows; noisy reps ${env.noisy} of ${env.load1.length}`);
    writeJson(`abtest-${SHA.a}-${SHA.b}-${project}.json`, { shaA: SHA.a, shaB: SHA.b, project, date: new Date().toISOString(), summary, rows: verdicts, env });
    expect(gated.length).toBeGreaterThan(0);
  });
});
