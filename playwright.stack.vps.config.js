// @ts-check
// MS-4 real-VPS lane: tests/stack/vps.spec.js against PROD. Not part of `npm test`. Run through scripts/vps-lane.sh.
// No trace, screenshot or video: the sign-in page must never be recorded.
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/stack',
  testMatch: /vps\.spec\.js/,
  timeout: 6 * 60 * 60 * 1000,
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  outputDir: 'test-results-vps',
  use: { baseURL: process.env.LB_VPS_BASE || 'https://limitless.taps-holdings.org', trace: 'off', screenshot: 'off', video: 'off' },
  projects: [
    { name: 'chromebook', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, lbProfile: 'chromebook' } },
  ],
});
