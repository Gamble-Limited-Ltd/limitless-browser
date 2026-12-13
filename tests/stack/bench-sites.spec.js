// @ts-check
// MS-2 bench, real path: no stubs. Signs in as the owner, opens limitless://bench, runs it on a few real sites under the Chromebook
// profile and fails on any timeout row. The e2e spec (tests/e2e/ms2-bench.spec.js) stubs the tab, so it never caught the
// 2026-12-06 "every row timed out" result on the school Chromebook.
//   GATE_CONTEXT=<lbgate worktree with POST /_lb/bench> LB_BENCH=1 flock /tmp/limitless-rehearsal.lock deploy/rehearsal/run.sh --project=chromebook tests/stack/bench-sites.spec.js
const { test, expect } = require('@playwright/test');
const { applyProfile } = require('../lib/profile');

const MOCK = process.env.REHEARSAL_MOCK || 'http://127.0.0.1:8591';
const SITES = (process.env.LB_BENCH_SITES || 'https://www.desmos.com/calculator,https://www.khanacademy.org/,https://quizlet.com/').split(',');

test.skip(!process.env.LB_BENCH, 'real-site bench: LB_BENCH=1 only');

test('bench finishes real sites without timeout rows', async ({ page }, testInfo) => {
  test.setTimeout(15 * 60000);
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in with GLL ID' }).click();
  await page.waitForURL(`${MOCK}/oidc/authorize**`);
  await page.locator('input[name=user][value=owner]').check();
  await page.locator('#continue').click();
  await page.waitForLoadState('load');
  await expect(page.locator('#url')).toBeVisible({ timeout: 90000 });
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click(); } catch (_) {}
  await applyProfile(page, testInfo);
  await expect.poll(() => page.evaluate(() => window.LB_benchProbe && window.LB_benchProbe()), { timeout: 30000 }).toBe(true);
  await page.evaluate((s) => { window.LB_benchSites = s; }, SITES);
  await page.evaluate(() => window.LB_go('limitless://bench'));
  await page.locator('#lbBenchStart').click();
  // the human-check step is skipped (no one to click): press Skip as soon as the bar offers it
  const skip2 = page.locator('#lbBenchSkip');
  const done = /Results sent|Could not send/;
  const t0 = Date.now();
  while (Date.now() - t0 < 14 * 60000) {
    if (done.test(await page.locator('#lbBench').innerText())) break;
    if (await skip2.isVisible().catch(() => false)) await skip2.click().catch(() => {});
    await page.waitForTimeout(1000);
  }
  await expect(page.locator('#lbBench')).toContainText('Results sent');
  const text = await page.evaluate(() => window.LB_benchText());
  console.log(text.split('\n').filter((l) => !l.startsWith('JSON: ')).join('\n'));
  await testInfo.attach('bench.txt', { body: text, contentType: 'text/plain' });
  const lines = text.split('\n').filter((l) => /^https:\/\/| error|^Errors:|^Game error/.test(l));
  expect(lines.length).toBeGreaterThanOrEqual(SITES.length * 2);
  expect(lines.join('\n')).not.toMatch(/timeout|no tab|error/i);
});
