// BX-6 (docs/2.0/specs/10-bot-checks-2.md): "Report this site" on the challenge card, the Site Refused card and the error card.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

const SETUP = `
  window.__script = {};
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url) {
      const r = window.__script[new URL(url).hostname] || { status: 404, body: '' };
      if (r.throw) { const e = new Error(r.throw); e.lbCat = r.cat; throw e; }
      const b = new TextEncoder().encode(r.body);
      return { status: r.status, headers: new Headers(Object.assign({ 'content-type': 'text/html' }, r.headers || {})), arrayBuffer: async () => b.buffer.slice(0) };
    },
  };
`;
const CH = { status: 403, headers: { 'cf-mitigated': 'challenge' }, body: '<html><head><title>Just a moment...</title></head><body>Checking</body></html>' };
const EMPTY = { status: 403, body: '' };

async function setup(page) {
  const posts = [];
  await page.route('**/_lb/report', (route) => { posts.push(JSON.parse(route.request().postData())); route.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); });
  await boot(page);
  await page.evaluate(SETUP);
  return posts;
}
const go = (page, host, script) => page.evaluate(([h, s]) => { LB_features.challengeCards = true; __script[h] = s; LB_go('https://' + h + '/p'); }, [host, script]);

test('challenge card: one report with the registrable domain and a kind; button reads Reported, thanks; a second click and a second card post nothing', async ({ page }) => {
  const posts = await setup(page);
  await go(page, 'www.example.co.uk', CH);
  const f = page.frameLocator('#frame');
  await expect(f.locator('h1')).toHaveText("This site's check cannot run inside Limitless", { timeout: 6000 });
  const b = f.locator('#reportSite');
  await expect(b).toHaveText('Report this site');
  await b.click();
  await expect(b).toHaveText('Reported, thanks');
  await expect(b).toBeDisabled();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toMatchObject({ category: 'broken', site: 'https://example.co.uk/', includeSite: true });
  expect(posts[0].note).toContain('kind: interstitial');
  await page.evaluate(() => LB_go('https://www.example.co.uk/again'));
  await expect(f.locator('#reportSite')).toHaveText('Reported, thanks');
  await expect(f.locator('#reportSite')).toBeDisabled();
  await page.waitForTimeout(300);
  expect(posts.length).toBe(1);
});

test('Site Refused and a timeout error card show the button and post once; another host the same day still posts', async ({ page }) => {
  const posts = await setup(page);
  const f = page.frameLocator('#frame');
  await go(page, 'refused.test', EMPTY);
  await expect(f.locator('h1')).toHaveText('This site sent back an empty page', { timeout: 6000 });
  await f.locator('#reportSite').click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].note).toContain('kind: site_refused');
  await go(page, 'slow.test', { throw: 'Connection timeout', cat: 'timeout' });
  await expect(f.locator('#reportSite')).toBeVisible({ timeout: 20000 });
  await f.locator('#reportSite').click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toMatchObject({ site: 'https://slow.test/', includeSite: true });
  expect(posts[1].note).toMatch(/kind: \w*timeout/);
});

test('challengeCards off: the old Human Check card has no report button', async ({ page }) => {
  await setup(page);
  await page.evaluate(([s]) => { __script['old.test'] = s; LB_go('https://old.test/p'); }, [CH]);
  await expect(page.frameLocator('#frame').locator('h1')).toBeVisible({ timeout: 6000 });
  await expect(page.frameLocator('#frame').locator('#reportSite')).toHaveCount(0);
});
