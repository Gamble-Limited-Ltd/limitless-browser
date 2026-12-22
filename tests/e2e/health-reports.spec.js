// features.healthReports: bot check outcomes and load-time buckets through the BF-14 queue and member switch.
const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

async function start(page, { on = true, store = {}, rnd = 0 } = {}) {
  const posts = [];
  await page.route('**/_lb/autoreport', async (route) => { posts.push(JSON.parse(route.request().postData() || '{}')); await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await boot(page);
  await page.evaluate(([o, s, r]) => {
    LB_features.healthReports = o; LB_features.challengeCards = true; window.LB_AR_T = [500, 100];
    for (const k in s) window.LB_ls.setItem(k, s[k]);
    Math.random = () => r;
    window.__reads = [];
    const gc = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (t === 'webgl') window.__reads.push('webgl'); return gc.call(this, t, ...a); };
    window.__site = {};
    window.LB_swapSession = async () => window.LB_net.curl;
    window.LB_net.curl = { active_requests: 0, close() {}, set_connections() {}, async fetch(url) {
      const p = window.__site[new URL(url).hostname + new URL(url).pathname];
      if (!p) return { status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
      return { status: p.status || 200, headers: new Headers(Object.assign({ 'content-type': 'text/html' }, p.headers)), arrayBuffer: async () => new TextEncoder().encode(p.body).buffer };
    } };
  }, [on, store, rnd]);
  return posts;
}
const events = (posts) => posts.flatMap((p) => p.events || []).map((e) => e.code + ' ' + e.domain).filter((c) => c.startsWith('check_'));
const speed = (posts) => posts.flatMap((p) => p.speed || []);
const site = (page, key, v) => page.evaluate(([k, val]) => { window.__site[k] = val; }, [key, v]);
async function go(page, url) {
  await page.evaluate((u) => window.LB_go(u), url);
  await page.waitForTimeout(500);
}
const CHALLENGE = { status: 403, headers: { 'cf-mitigated': 'challenge' }, body: '<html><head><title>Just a moment...</title></head><body>x</body></html>' };
const OK = { body: '<html><head><title>secret title</title></head><body><p>real content</p></body></html>' };
const WIDGET = (name, tag) => ({ body: '<html><body><form style="width:300px;height:100px"><div style="width:300px;height:70px">' +
  (tag === 'input' ? '<input type="hidden" name="' + name + '">' : '<textarea name="' + name + '" style="display:none"></textarea>') + '</div></form></body></html>' });
const fill = (page, name, v) => page.evaluate(([n, val]) => { document.querySelector('#frame').contentDocument.querySelector('[name="' + n + '"]').value = val; }, [name, v]);

test('a full-page check is shown once and passed once when the site lets us in', async ({ page }) => {
  const posts = await start(page);
  await site(page, 'www.gate.test/secret/path', CHALLENGE);
  await go(page, 'https://www.gate.test/secret/path');
  await expect.poll(() => events(posts)).toEqual(['check_shown:interstitial gate.test']);
  await site(page, 'www.gate.test/secret/path', OK);
  await go(page, 'https://www.gate.test/secret/path');
  await expect.poll(() => events(posts)).toEqual(['check_shown:interstitial gate.test', 'check_passed:interstitial gate.test']);
});

test('the same check three times is stuck once, and never also passed', async ({ page }) => {
  const posts = await start(page);
  await site(page, 'loop.test/', CHALLENGE);
  for (let i = 0; i < 4; i++) await go(page, 'https://loop.test/');
  await site(page, 'loop.test/', OK);
  await go(page, 'https://loop.test/');
  await page.waitForTimeout(1000);
  expect(events(posts)).toEqual(['check_shown:interstitial loop.test', 'check_stuck:interstitial loop.test']);
});

test('a widget that reports success is passed, without its token leaving the page', async ({ page }) => {
  const posts = await start(page);
  await site(page, 'form.test/login', WIDGET('cf-turnstile-response', 'input'));
  await go(page, 'https://form.test/login');
  await expect.poll(() => events(posts)).toEqual(['check_shown:turnstile form.test']);
  await fill(page, 'cf-turnstile-response', 'TOKEN-SECRET');
  await expect.poll(() => events(posts)).toEqual(['check_shown:turnstile form.test', 'check_passed:turnstile form.test']);
  expect(JSON.stringify(posts)).not.toContain('TOKEN-SECRET');
});

test('a checkbox widget is stuck only once the member clicked into it', async ({ page }) => {
  const posts = await start(page);
  await page.evaluate(() => { window.LB_HC_STUCK = 2000; });
  await site(page, 'cap.test/', WIDGET('g-recaptcha-response', 'textarea'));
  for (let i = 0; i < 3; i++) await go(page, 'https://cap.test/');   // seen three times, never touched
  await page.waitForTimeout(4000);
  expect(events(posts)).toEqual(['check_shown:recaptcha cap.test']);
  await page.evaluate(() => { const d = document.querySelector('#frame').contentDocument, f = d.createElement('iframe'); f.srcdoc = '<button>box</button>'; d.querySelector('form div').appendChild(f); f.focus(); });
  await expect.poll(() => events(posts), { timeout: 10000 }).toEqual(['check_shown:recaptcha cap.test', 'check_stuck:recaptcha cap.test']);
});

test('load samples: listed site by domain, any other as "other", no path, title or id', async ({ page }) => {
  const posts = await start(page);
  await site(page, 'en.wikipedia.org/wiki/Secret', OK);
  await site(page, 'private.example/secret', OK);
  await go(page, 'https://en.wikipedia.org/wiki/Secret');
  await go(page, 'https://private.example/secret');
  await expect.poll(() => speed(posts).map((s) => s.domain)).toEqual(['wikipedia.org', 'other']);
  for (const s of speed(posts)) {
    expect(Object.keys(s).sort()).toEqual(['bucket', 'domain']);
    expect(['500', '1000', '1500', '2000', '3000', '5000', '8000', '15000', 'over']).toContain(s.bucket);
  }
  const all = JSON.stringify(posts);
  for (const bad of ['Secret', 'secret', 'private.example', '/wiki', 'title', 'member', '"sub"']) expect(all).not.toContain(bad);
  for (const p of posts) expect(Object.keys(p).sort()).toEqual(['build', 'device', 'events', 'speed', 'tier']);
  expect(await page.evaluate(() => window.__reads)).toEqual([]);
});

test('share device details on: the batch carries the label', async ({ page }) => {
  const posts = await start(page, { store: { 'limitless:devicedetail:v1': '1', 'limitless:devicemodel:v1': 'Lenovo <Duet> 3/11.5' } });
  await site(page, 'label.test/', OK);
  await go(page, 'https://label.test/');
  await expect.poll(() => posts.length).toBeGreaterThan(0);
  const l = posts[0].label;
  expect(l.model).toBe('Lenovo Duet 3/11.5');
  expect(l.cores).toBeGreaterThan(0);
  expect(l.chrome).toBeGreaterThan(0);
  expect(['low', 'mid', 'high', 'unknown']).toContain(l.memory);
  expect(Object.keys(l).every((k) => ['model', 'cores', 'memory', 'gpu', 'chrome'].includes(k))).toBe(true);
});

for (const [name, opts] of [['feature switch off', { on: false }], ['member switch off', { store: { 'limitless:autoreports:v1': '0', 'limitless:devicedetail:v1': '1' } }]]) {
  test(name + ': no check or load report, nothing about the device read', async ({ page }) => {
    const posts = await start(page, opts);
    await site(page, 'gate.test/', CHALLENGE);
    await site(page, 'a.test/', WIDGET('cf-turnstile-response', 'input'));
    await go(page, 'https://gate.test/');
    await go(page, 'https://a.test/');
    await page.waitForTimeout(1500);
    expect(posts.length).toBe(0);
    expect(await page.evaluate(() => window.__reads)).toEqual([]);
  });
}

test('Data saver does not stop reports (same as automatic problem reports)', async ({ page }) => {
  const posts = await start(page, { store: { 'limitless:datasaver:v1': '1' } });
  await site(page, 'a.test/', OK);
  await go(page, 'https://a.test/');
  await expect.poll(() => speed(posts).length).toBe(1);
});

test('the device details rows are hidden until the server turns the feature on', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#lbDeviceDetail')).toHaveAttribute('hidden', '');
  await boot(page, { features: { healthReports: true } });
  await expect(page.locator('#lbDeviceDetail')).not.toHaveAttribute('hidden', '');
  await expect(page.locator('#lbAutoReportsHint')).toContainText('gets stuck on a bot check');
});
