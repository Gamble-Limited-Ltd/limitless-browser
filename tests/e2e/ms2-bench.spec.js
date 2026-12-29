const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const SITES = ['https://one.example.test/', 'https://two.example.test/'];

const FAST = { memGap: 0, memWait: 100, gameMs: 300, gameSettle: 50, checkSeen: 200, checkMs: 300, reloadMs: 300, retryMs: [10, 10] };

// The tab and the page load are stubbed: open() starts a __lbPerf run and fills its marks a moment later. resession() records the
// curlWorker value each new libcurl session is made under.
async function stub(page, limits) {
  await page.evaluate(({ sites, limits }) => {
    window.LB_benchSites = sites;
    window.LB_benchChecks = ['https://check.example.test/'];
    window.LB_benchLimits = limits;
    window.__sessions = [];
    window.LB_benchNative = async () => ({ firstBytes: 77 });
    window.__opened = 0;
    window.LB_benchTab = {
      open(url) {
        window.__opened++;
        const c = window.__lbPerf.start(url);
        setTimeout(() => { for (const m of ['firstBytes', 'dom', 'shown', 'load']) window.__lbPerf.mark(m); c.long = 123.4; }, 50);
        return window.__opened;
      },
      close() {},
      resession: async () => { window.__sessions.push(window.LB_features.curlWorker); },
      info: () => ({ active: window.__opened, total: 3, sleeping: 1, awakeLimit: 2, title: '', text: '' }),
    };
  }, { sites: SITES, limits: limits || FAST });
}

async function owner(page) {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({ owner: true, version: 'abc1234', stepup: false })));
  return boot(page);
}
// every POST to /_lb/bench goes in `posts`; `status` answers it
function capture(page, status) {
  const posts = [];
  return page.route('**/_lb/bench', (r) => { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ status: status || 200, contentType: 'application/json', body: '{"ok":true}' }); }).then(() => posts);
}

test('owner: one Start runs speed A/B, memory, game and the check, uploads, and puts every switch back', async ({ page }) => {
  const errors = await owner(page);
  const posts = await capture(page);
  expect(await page.evaluate(() => window.LB_benchProbe())).toBe(true);
  await stub(page);
  await page.evaluate(() => { Object.assign(window.LB_features, { curlWorker: false, gameMode: false, solvableChecks: false, challengeCards: false }); });
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await expect(page.locator('#lbBench')).toBeVisible();
  await expect(page.locator('#lbBench')).toContainText('Press Quick test (about 5 minutes) or Full test (about 30 minutes) and leave this tab open.');
  await expect(page.locator('#lbBenchBar')).toBeHidden();
  await expect(page.locator('#lbBench input[type=number]')).toHaveCount(0);
  await page.locator('#lbBenchStart').click();
  await expect(page.locator('#lbBench .lb-bench-row')).toHaveCount(1);
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 30000 });
  // the bar is what the member sees over the opened tabs: it must not stay on "Sending the results..."
  await expect(page.locator('#lbBenchBar')).toContainText('Results sent');
  await expect(page.locator('#lbBenchDone')).toBeVisible();
  await expect(page.locator('#lbBench .lb-bench-row')).toHaveCount(4);
  await expect(page.locator('#lbBench .lb-bench-row').first()).toContainText('123');
  // the switches are back, and the libcurl session was made under on, off, on (site 2 runs off then on), then the original (off)
  const after = await page.evaluate(() => ({ f: window.LB_features, s: window.__sessions }));
  expect([after.f.curlWorker, after.f.gameMode, after.f.solvableChecks, after.f.challengeCards]).toEqual([false, false, false, false]);
  expect(after.s).toEqual([true, false, true, false]);
  // partial after the speed rows, then the whole
  expect(posts.map((p) => p.kind)).toEqual(['partial', 'partial', 'partial', 'partial', 'final']);   // after every second site row, memory, game, then the whole
  const fin = posts[4];
  expect(fin.header.build).toBeTruthy();
  expect(fin.header).toHaveProperty('ua');
  // one site at a time, the order turned round on every other site
  expect(fin.rows.map((r) => [r.site, r.curlWorker, r.turn])).toEqual([[SITES[0], 'on', 1], [SITES[0], 'off', 2], [SITES[1], 'off', 1], [SITES[1], 'on', 2]]);
  await expect(page.locator('#lbBench .lb-bench-row td:nth-child(2)')).toHaveText(['on 1st', 'off 2nd', 'off 1st', 'on 2nd']);
  expect(fin.rows[0].cold.diag).toMatchObject({ stage: 'load', wasActive: true });
  expect(fin.rows[0].cold.diag.marks.length).toBeGreaterThan(0);
  expect(fin.memory).toMatchObject({ tabsOpened: 10, tabsTotal: 3, sleeping: 1, awake: 2 });
  expect(fin.game.off.frames).toBeGreaterThan(3);
  expect(fin.game.on).toHaveProperty('medianFps');
  expect(fin.humanCheck.seen).toBe(false);
  expect(fin.flags.restored).toEqual({ curlWorker: false, gameMode: false, solvableChecks: false, challengeCards: false });
  expect(posts[0].memory).toBeNull();
  expect(posts[0].rows.length).toBeGreaterThanOrEqual(1);
  expect(posts[1].rows).toHaveLength(4);
  expect(posts[2].memory).toMatchObject({ tabsOpened: 10 });
  const text = await page.evaluate(() => window.LB_benchText());
  const lines = text.split('\n');
  expect(lines[0]).toMatch(/^Limitless bench /);
  for (const h of ['Build: ', 'Plan: ', 'Memory GB: ', 'Cores: ', 'Screen: ', 'Memory: tabs 10', 'Game mode off: ', 'Game mode on: ', 'JSON: ']) expect(text).toContain(h);
  const siteLines = lines.filter((l) => l.startsWith('https://'));
  expect(siteLines).toHaveLength(4);
  expect(siteLines[0]).toContain('curlWorker on 1st');
  expect(siteLines[0]).toContain('longest task 123');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('the next Full test on the same device starts with the other order', async ({ page }) => {
  await owner(page);
  const posts = await capture(page);
  await stub(page);
  await page.evaluate(() => { window.LB_benchSteps = ['speed']; window.LB_features.curlWorker = true; window.LB_go('limitless://bench'); });
  const order = async (n) => {
    await page.locator('#lbBenchStart').click();
    await expect.poll(() => posts.filter((p) => p.kind === 'final').length, { timeout: 30000 }).toBe(n);
    return posts.at(-1).rows.map((r) => r.curlWorker + ' ' + r.turn);
  };
  expect(await order(1)).toEqual(['on 1', 'off 2', 'off 1', 'on 2']);
  expect(await order(2)).toEqual(['off 1', 'on 2', 'on 1', 'off 2']);
  expect(await order(3)).toEqual(['on 1', 'off 2', 'off 1', 'on 2']);
});

test('Stop mid-run still uploads and restores curlWorker (originally on), gameMode and solvableChecks', async ({ page }) => {
  await owner(page);
  const posts = await capture(page);
  await stub(page, { ...FAST, memWait: 5000 });
  await page.evaluate(() => { Object.assign(window.LB_features, { curlWorker: true, gameMode: true, solvableChecks: false }); window.LB_go('limitless://bench'); });
  await page.locator('#lbBenchStart').click();
  await expect(page.locator('#lbBench .lb-bench-row')).toHaveCount(4, { timeout: 30000 });
  await page.locator('#lbBenchStop').click();
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 30000 });
  const f = await page.evaluate(() => ({ ...window.LB_features, s: window.__sessions }));
  expect([f.curlWorker, f.gameMode, f.solvableChecks]).toEqual([true, true, false]);
  expect(f.s[f.s.length - 1]).toBe(true);
  // curlWorker was already on: the on pass keeps the boot session, the first swap is the one to off (Boss's Chromebook stalled after a needless swap, 2026-12-14)
  expect(f.s[0]).toBe(false);
  expect(posts[posts.length - 1].stopped).toBe(true);
  expect(posts[posts.length - 1].kind).toBe('final');
});

test('a failed upload is retried three times and then says to press Copy', async ({ page }) => {
  await owner(page);
  let n = 0;
  await page.route('**/_lb/bench', (r) => { n++; return r.fulfill({ status: 500, body: '{}' }); });
  await stub(page, { ...FAST, memWait: 10, gameMs: 100, checkSeen: 50, checkMs: 50, reloadMs: 50 });
  await page.evaluate(() => { window.LB_benchSites = ['https://one.example.test/']; window.LB_go('limitless://bench'); });
  await page.locator('#lbBenchStart').click();
  await expect(page.locator('#lbBench')).toContainText('Could not send, press Copy', { timeout: 30000 });
  await expect(page.locator('#lbBenchBar')).toContainText('Could not send');
  expect(n).toBe(12);   // partial after the 2nd site row, memory and game (3 tries each) + final (3 tries)
});

test('a Cardinal member is refused', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({}, 404)));
  await boot(page);
  await page.evaluate(() => { window.LB_member = { membership: 'on', plan: { tier: 'cardinal' } }; });
  expect(await page.evaluate(() => window.LB_benchProbe())).toBe(false);
  await expect(page.locator('#lbAboutBench')).toBeHidden();
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await expect(page.locator('#lbBench')).toContainText('not available');
  await expect(page.locator('#lbBenchStart')).toHaveCount(0);
});

// A second run starting right after the first (redirect, in-page navigation) must not hide the load of the run the bench opened.
test('a later run that never loads does not turn a finished load into a timeout', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({ owner: true, version: 'abc1234', stepup: false })));
  await boot(page);
  await page.evaluate(() => {
    window.LB_benchSites = ['https://one.example.test/'];
    window.LB_benchNative = async () => ({ firstBytes: 77 });
    window.LB_benchLimits = { ...{ memGap: 0, memWait: 100, gameMs: 300, gameSettle: 50, checkSeen: 200, checkMs: 300, reloadMs: 300, retryMs: [10, 10] }, timeout: 3000, grace: 1000 };
    window.LB_benchTab = {
      open(url) {
        const c = window.__lbPerf.start(url);
        setTimeout(() => { for (const m of ['firstBytes', 'dom', 'shown', 'load']) window.__lbPerf.mark(m); c.long = 5; window.__lbPerf.start(url + 'next'); }, 100);
        return 1;
      },
      close() {},
    };
  });
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await page.locator('#lbBenchStart').click();
  await expect(page.locator('#lbBench')).toContainText(/Results sent|Could not send/, { timeout: 40000 });
  expect(await page.evaluate(() => window.LB_benchText())).not.toContain('timed out');
});

// A page that never shows says where it stopped, with the limit.
test('a load that never shows says which stage it reached', async ({ page }) => {
  await page.route('**/_lb/admin/api/whoami', (r) => r.fulfill(json({ owner: true, version: 'abc1234', stepup: false })));
  await boot(page);
  await page.evaluate(() => {
    window.LB_benchSites = ['https://one.example.test/'];
    window.LB_benchNative = async () => ({ firstBytes: 77 });
    window.LB_benchLimits = { ...{ memGap: 0, memWait: 100, gameMs: 300, gameSettle: 50, checkSeen: 200, checkMs: 300, reloadMs: 300, retryMs: [10, 10] }, timeout: 1000, grace: 500 };
    window.LB_benchTab = { open(url) { window.__lbPerf.start(url); window.__lbPerf.mark('firstBytes'); return 1; }, close() {} };
  });
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await page.locator('#lbBenchStart').click();
  await expect(page.locator('#lbBench')).toContainText(/Results sent|Could not send/, { timeout: 40000 });
  const line = (await page.evaluate(() => window.LB_benchText())).split('\n').find((l) => l.startsWith('https://'));
  expect(line).toContain('cold shown timed out at document parsed after 1 s');
});

// Slow Chromebook (2026-12-14): the app's error card was on screen and the bench waited 60 s without noticing it.
async function cardStub(page, extra) {
  await page.evaluate((extra) => {
    window.LB_benchNative = async () => ({ firstBytes: 77 });
    window.LB_benchLimits = Object.assign({ retryMs: [10, 10], cardGrace: 200 }, extra.limits);
    let n = 0, cur = null;
    window.LB_benchTab = {
      open(url) { window.__lbPerf.start(url); n++; cur = { n, at: Date.now() + 100 }; return n; }, close() { cur = null; },
      card: () => extra.card && cur && Date.now() >= cur.at ? { title: 'This site did not answer', code: 'ERR_TIMEOUT', at: cur.at } : null,
      info: () => ({ active: n, total: 2, sleeping: 0, awakeLimit: 2, title: '', text: '' }),
    };
  }, extra);
}

test('an error card is recorded at once, not waited out', async ({ page }) => {
  await owner(page);
  const posts = await capture(page);
  await page.evaluate(() => { window.LB_benchSites = ['https://one.example.test/']; });
  await cardStub(page, { card: true, limits: {} });
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await page.locator('#lbBenchQuick').click();
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 15000 });
  const row = posts[posts.length - 1].rows[0];
  expect(row.cold.shown).toBe('error card: This site did not answer');
  expect(row.cold.diag).toMatchObject({ stage: 'error', card: { code: 'ERR_TIMEOUT' } });
  expect(Array.isArray(row.cold.diag.log)).toBe(true);
});

test('Quick stops early after 3 sites in a row with no first bytes, and still uploads', async ({ page }) => {
  await owner(page);
  const posts = await capture(page);
  await page.evaluate(() => { window.LB_benchSites = [1, 2, 3, 4, 5].map((i) => 'https://s' + i + '.example.test/'); });
  await cardStub(page, { card: false, limits: { timeout: 300 } });
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await page.locator('#lbBenchQuick').click();
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 30000 });
  const fin = posts[posts.length - 1];
  expect(fin.rows).toHaveLength(3);
  expect(fin.earlyStop).toContain('3 sites');
  expect(posts.map((p) => p.kind)).toEqual(['partial', 'final']);   // a partial for every second site only
});

test('1 minute check: two sites, first visit only, with a connection self-check', async ({ page }) => {
  await owner(page);
  const posts = await capture(page);
  await cardStub(page, { card: true, limits: {} });
  await page.evaluate(() => { window.LB_queueFetch = async () => ({ status: 200, buf: new ArrayBuffer(8) }); window.LB_go('limitless://bench'); });
  await page.locator('#lbBenchCheck').click();
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 30000 });
  const fin = posts[posts.length - 1];
  expect(fin.mode).toBe('check');
  expect(fin.rows.map((r) => [r.site, r.warm])).toEqual([['https://example.com/', null], ['https://www.desmos.com/calculator', null]]);
  expect(fin.selfcheck.fetchMs).toEqual(expect.any(Number));
  expect(fin.selfcheck.idb.openMs).toEqual(expect.any(Number));
  expect(fin.selfcheck.idb.rwMs).toEqual(expect.any(Number));
  expect(fin.selfcheck).toHaveProperty('relay');
  expect(fin.selfcheck).toHaveProperty('storage');
  await expect(page.locator('#lbBenchCodeText')).toContainText('LBK1.');
});

// The real app: an address that fails must be reported from the card the app itself draws.
test('the app error card carries a marker the bench can read', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => window.LB_go('limitless://nope'));
  await expect.poll(() => page.evaluate(() => window.LB_benchTab.info().card && window.LB_benchTab.info().card.code)).toBe('ERR_INVALID_LB_URL');
});

test('Quick with HTTP/3 or Chrome matching under test: one pass on, one off, the old value put back; Chrome matching only for a named account', async ({ page }) => {
  const errors = await owner(page);
  const posts = await capture(page);
  await stub(page);
  await page.evaluate(() => {
    window.LB_benchChecks = []; window.__set = []; window.__h3 = false;
    window.LB_h3.want = () => window.__h3; window.LB_h3.set = async (on) => { window.__h3 = on; window.__set.push('h3 ' + on); };
    window.LB_chromeMatch.load = async () => { window.__set.push('load'); }; window.LB_chromeMatch.session = null;
    const rs = LB_benchTab.resession; LB_benchTab.resession = async () => { await rs(); if (LB_features.chromeMatch) LB_chromeMatch.session = {}; };
    window.LB_go('limitless://bench');
  });
  const sel = page.locator('#lbBenchSwitch');
  await expect(sel.locator('option')).toHaveCount(3);
  await sel.selectOption('h3');
  await page.locator('#lbBenchQuick').click();
  await expect(page.locator('#lbBench')).toContainText('Results sent', { timeout: 30000 });
  expect(posts.at(-1).rows.map((r) => r.sw)).toEqual(['on', 'on', 'off', 'off']);
  expect(posts.at(-1).switchTested).toBe('h3');
  expect(await page.evaluate(() => [window.__set, window.__h3])).toEqual([['h3 true', 'h3 false'], false]);

  await page.evaluate(() => document.dispatchEvent(new CustomEvent('lb-member', { detail: { membership: 'on', preview: ['chromeMatch'] } })));
  await expect(sel.locator('option')).toHaveCount(4);
  await page.waitForFunction(() => LB_features.chromeMatch === true);   // the preview itself is on for this account
  await sel.selectOption('chromeMatch');
  await page.locator('#lbBenchQuick').click();
  await expect.poll(() => posts.at(-1).switchTested + posts.at(-1).kind, { timeout: 30000 }).toBe('chromeMatchfinal');
  expect(posts.at(-1).rows.map((r) => r.sw)).toEqual(['on', 'on', 'off', 'off']);
  expect(await page.evaluate(() => LB_features.chromeMatch)).toBe(true);
  expect(errors).toEqual([]);
});
