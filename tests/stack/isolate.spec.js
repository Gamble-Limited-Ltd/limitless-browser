// @ts-check
// features.isolate against the stack: a proxied page really runs on its own v-<label>.lb.localhost origin and paints.
//   LB_FEATURE_ISOLATE=true deploy/rehearsal/run.sh tests/stack/isolate.spec.js
const { test, expect } = require('@playwright/test');
const { viewFrame } = require('../lib/speed-core');

const MOCK = process.env.REHEARSAL_MOCK || 'http://127.0.0.1:8591';

test('a proxied page runs on a view host and paints', async ({ page }) => {
  test.skip(process.env.LB_FEATURE_ISOLATE !== 'true', 'set LB_FEATURE_ISOLATE=true (and run through deploy/rehearsal/run.sh)');
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in with GLL ID' }).click();
  await page.waitForURL(`${MOCK}/oidc/authorize**`);
  await page.locator('input[name=user][value=alice]').check();
  await page.locator('#continue').click();
  await expect(page.locator('#url')).toBeVisible({ timeout: 90000 });
  const skip = page.locator('#tutorialOverlay button', { hasText: 'Skip tour' });
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click(); } catch (_) {}
  await page.locator('#url').fill('http://10.89.85.10:8080/news');
  await page.keyboard.press('Enter');
  await expect.poll(() => viewFrame(page)?.url() ?? '', { timeout: 60000 }).toMatch(/^http:\/\/v-[a-z2-7]{12}(\.lb)?\.localhost:\d+\/view\/frame\.html/);
  const frame = viewFrame(page);
  expect(new URL(frame.url()).origin).not.toBe(new URL(page.url()).origin);
  await expect(frame.locator('h1').first()).toBeVisible({ timeout: 60000 });
  await page.waitForFunction(() => window.__lbPerf.runs.at(-1)?.marks.load != null, null, { timeout: 60000 });
  // In prod the app and view hosts are one site, so one process: a frame in its own process here would dodge the CPU and network throttle.
  await expect(page.context().newCDPSession(frame)).rejects.toThrow(/separate CDP session/);
});
