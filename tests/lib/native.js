// @ts-check
// LB_NATIVE=1 (spec 01 MS-1): load a site straight in the same Chromium with the same profile and throttle (no app, no relay).
// Marks in ms since navigation start: firstBytes, dom, shown (first contentful paint), load. `blocked` = the site showed a human check.
const { applyProfile } = require('./profile');

const CHALLENGE = /just a moment|access denied|captcha|verify you are (a )?human|unusual traffic|request blocked|attention required|are you a robot|pardon our interruption/i;

async function measure(page, url) {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__nfcp != null, null, { timeout: 5000 }).catch(() => {});
  const m = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const r = (x) => (x > 0 ? Math.round(x) : null);
    return { firstBytes: r(n.responseStart), dom: r(n.domContentLoadedEventEnd), shown: window.__nfcp == null ? null : Math.round(window.__nfcp), load: r(n.loadEventStart), head: (document.title + ' ' + (document.body ? document.body.innerText : '')).slice(0, 200) };
  });
  const { head, ...marks } = m;
  return { ...marks, blocked: CHALLENGE.test(head) };
}

/** One fresh context: a cold load, then the same URL again (warm, HTTP cache). Returns { cold, warm }. */
async function nativeLoad(browser, testInfo, url) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await applyProfile(page, testInfo);
    await page.addInitScript(() => {
      window.__nfcp = null;
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__nfcp = e.startTime; }).observe({ type: 'paint', buffered: true }); } catch (e) {}
    });
    const cold = await measure(page, url);
    return { cold, warm: await measure(page, url) };
  } finally { await ctx.close(); }
}

module.exports = { nativeLoad };
