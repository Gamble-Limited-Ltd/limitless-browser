const { test, expect } = require('@playwright/test');
const { boot, isolate } = require('./helpers');

// 1.2 native image lane (docs/1.2/IMGLANE.md). The relay's /i/ endpoint is a mocked route; the page's own network is a stub libcurl.
// Lane URL: https://<relay host>/i/<token>/<w|s>/<image url>, only for Cardinal and above unless the member turned it off, with features.imgLane on.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SETUP = `
  window.__net = [];
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url) {
      window.__net.push(url);
      if (url === 'https://img.test/') {
        const b = new TextEncoder().encode(window.__html);
        return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => b.buffer.slice(0) };
      }
      const png = Uint8Array.from(atob('${PNG.toString('base64')}'), (c) => c.charCodeAt(0));
      return { status: 200, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => png.buffer.slice(0) };
    },
  };
`;
const HTML = '<html><head><title>lane</title></head><body><img id="i" src="https://img.test/pics/a.png?x=1#frag"></body></html>';

async function setup(page, { tier = 'prime', feature = true, optIn = true, saver = false, cookie = false, sessStatus = 204, wall = false } = {}) {
  if (wall) await isolate(page, { sites: true });
  const lane = [], sess = [];
  await page.route('https://relay.test/i/**', (route) => {
    if (route.request().method() === 'POST') { sess.push({ url: route.request().url(), body: route.request().postData() }); return route.fulfill({ status: sessStatus, headers: { 'access-control-allow-origin': route.request().headers().origin || '*', 'access-control-allow-credentials': 'true' } }); }
    lane.push(route.request().url()); return route.fulfill({ status: lane.status || 200, contentType: 'image/png', body: PNG });
  });
  const errors = await boot(page);
  await page.evaluate(SETUP);
  await page.evaluate(([html, tier, feature, optIn, saver, cookie]) => {
    window.__html = html;
    LB_features.imgLane = feature;
    LB_features.laneCookie = cookie;
    window.LB_member = { membership: 'on', plan: { tier } };
    window.LB_relayStatus = () => ({ ours: true, ownRelay: true, fallbackAllowed: false });
    LB_relayTok.cur = { url: 'wss://relay.test/wisp/', token: 'aa.bb.cc', ttl: 300, at: Date.now() };
    LB_relayTok.get = async () => LB_relayTok.cur;
    if (optIn !== null) LB_ls.setItem('limitless:imglane:v1', optIn ? '1' : '0');
    if (saver) LB_ls.setItem('limitless:datasaver:v1', '1');
  }, [HTML, tier, feature, optIn, saver, cookie]);
  return { lane, sess, errors };
}
async function loadAndGetImg(page) {
  await page.evaluate(() => LB_go('https://img.test/'));
  let f;
  await expect.poll(async () => { f = page.frames().find((x) => /^blob:|\/view\/frame\.html/.test(x.url())); return f ? f.evaluate(() => !!document.getElementById('i') && document.getElementById('i').complete && document.getElementById('i').naturalWidth).catch(() => 0) : 0; }, { timeout: 15000 }).toBeGreaterThan(0);
  return f;
}

test('Prime with the opt-in: the image loads from the relay lane URL, not through libcurl', async ({ page }) => {
  const { lane } = await setup(page);
  const f = await loadAndGetImg(page);
  expect(lane).toEqual(['https://relay.test/i/aa.bb.cc/w/https://img.test/pics/a.png?x=1']);
  expect(await page.evaluate(() => window.__net.filter((u) => /a\.png/.test(u)))).toEqual([]);
  expect(await f.evaluate(() => document.getElementById('i').getAttribute('src').startsWith('https://relay.test/i/'))).toBe(true);
});

test('Data saver sends mode s', async ({ page }) => {
  const { lane } = await setup(page, { tier: 'cardinal', saver: true });
  await loadAndGetImg(page);
  expect(lane[0]).toContain('/i/aa.bb.cc/s/');
});

test('a lane error falls back to the normal path and the image still loads', async ({ page }) => {
  const { lane } = await setup(page);
  await page.unroute('https://relay.test/i/**');
  await page.route('https://relay.test/i/**', (route) => { lane.push(route.request().url()); return route.fulfill({ status: 502, body: '' }); });
  const f = await loadAndGetImg(page);
  expect(lane.length).toBe(1);
  expect(await page.evaluate(() => window.__net.filter((u) => /a\.png/.test(u)).length)).toBeGreaterThan(0);
  expect(await f.evaluate(() => document.getElementById('i').getAttribute('src').startsWith('blob:'))).toBe(true);
});

for (const [name, opts] of [['Ordinal', { tier: 'ordinal' }], ['the member turned it off', { optIn: false }], ['the build switch is off', { feature: false }]]) {
  test(`no lane when ${name}`, async ({ page }) => {
    const { lane } = await setup(page, opts);
    await loadAndGetImg(page);
    expect(lane).toEqual([]);
    expect(await page.evaluate(() => window.__net.filter((u) => /a\.png/.test(u)).length)).toBeGreaterThan(0);
  });
}

test('a Cardinal member with no saved choice gets the lane by default (1.2.13), and the settings switch shows on', async ({ page }) => {
  const { lane } = await setup(page, { tier: 'cardinal', optIn: null });
  await loadAndGetImg(page);
  expect(lane.length).toBeGreaterThan(0);
  await page.evaluate(() => { document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })); });
  await page.evaluate(() => LB_go('limitless://settings/connection'));
  await expect(page.locator('#settingsImgLaneSwitch')).toHaveAttribute('aria-checked', 'true');
});

test('LB_imgLane.url refuses non-public looking and odd destinations', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(() => ['http://localhost/a.png', 'https://10.0.0.1/a.png', 'https://intranet/a.png', 'https://[::1]/a.png', 'https://u:p@img.test/a.png', 'https://img.test:8443/a.png', 'ftp://img.test/a.png', 'data:image/png;base64,AAAA', 'https://img.test/a.png'].map((u) => LB_imgLane.url(u)));
  expect(r.slice(0, 8).every((x) => x === null)).toBe(true);
  expect(r[8]).toBe('https://relay.test/i/aa.bb.cc/w/https://img.test/a.png');
});

test('SVG images stay on the normal path (the VPS lane refuses SVG, and a refusal must not count toward the five-failure switch-off)', async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(() => ['https://img.test/logo.svg', 'https://img.test/a.SVG?v=2', 'https://img.test/b.svgz', 'https://img.test/svg/a.png'].map((u) => LB_imgLane.url(u)));
  expect(r.slice(0, 3)).toEqual([null, null, null]);
  expect(r[3]).toBe('https://relay.test/i/aa.bb.cc/w/https://img.test/svg/a.png');
});

test('five failures in a row switch the lane off for two minutes', async ({ page }) => {
  await setup(page);
  expect(await page.evaluate(() => { for (let i = 0; i < 5; i++) LB_imgLane.note(false); return LB_imgLane.on(); })).toBe(false);
});

test('the settings card shows only for paid members when the build has the lane', async ({ page }) => {
  await setup(page, { tier: 'cardinal' });
  await page.evaluate(() => { document.dispatchEvent(new CustomEvent('lb-member', { detail: window.LB_member })); });
  await page.evaluate(() => LB_go('limitless://settings/connection'));
  await expect(page.locator('#settingsImgLaneCard')).toBeVisible();
  await page.locator('#settingsImgLaneSwitch').click();
  expect(await page.evaluate(() => LB_ls.getItem('limitless:imglane:v1'))).toBe('0');
});

test('laneCookie on: the session POST carries the token, then images use the /i/c/ form', async ({ page }) => {
  const { lane, sess } = await setup(page, { cookie: true });
  await page.evaluate(() => LB_imgLane.on());
  await expect.poll(() => sess.length).toBe(1);
  expect(sess[0]).toEqual({ url: 'https://relay.test/i/session', body: 'aa.bb.cc' });
  // the POST is seen before its answer is applied: poll the result, not the request
  await expect.poll(() => page.evaluate(() => LB_imgLane.url('https://img.test/a.png'))).toBe('https://relay.test/i/c/w/https://img.test/a.png');
  await loadAndGetImg(page);
  expect(lane).toEqual(['https://relay.test/i/c/w/https://img.test/pics/a.png?x=1']);
});

test('laneCookie on, session POST fails: token form stays and the same token is not retried', async ({ page }) => {
  const { lane, sess } = await setup(page, { cookie: true, sessStatus: 500 });
  await page.evaluate(() => LB_imgLane.on());
  await expect.poll(() => sess.length).toBe(1);
  await loadAndGetImg(page);
  await page.evaluate(() => { LB_imgLane.url('https://img.test/b.png'); LB_imgLane.on(); });
  expect(lane).toEqual(['https://relay.test/i/aa.bb.cc/w/https://img.test/pics/a.png?x=1']);
  expect(sess.length).toBe(1);
});

test('laneCookie on: a new token triggers a new session POST and uses the token form until it lands', async ({ page }) => {
  const { sess } = await setup(page, { cookie: true });
  await page.evaluate(() => LB_imgLane.on());
  await expect.poll(() => sess.length).toBe(1);
  const first = await page.evaluate(() => { LB_relayTok.cur = { url: 'wss://relay.test/wisp/', token: 'dd.ee.ff', ttl: 300, at: Date.now() }; return LB_imgLane.url('https://img.test/a.png'); });
  expect(first).toBe('https://relay.test/i/dd.ee.ff/w/https://img.test/a.png');
  await expect.poll(() => sess.length).toBe(2);
  expect(sess[1].body).toBe('dd.ee.ff');
  await expect.poll(() => page.evaluate(() => LB_imgLane.url('https://img.test/a.png'))).toBe('https://relay.test/i/c/w/https://img.test/a.png');
});

test('laneCookie off: no session POST, token form', async ({ page }) => {
  const { lane, sess } = await setup(page, { cookie: false });
  await loadAndGetImg(page);
  expect(sess).toEqual([]);
  expect(lane).toEqual(['https://relay.test/i/aa.bb.cc/w/https://img.test/pics/a.png?x=1']);
});

// SV-3 (features.imgResize): the lane URL carries the layout width in device pixels, rounded up to a bucket.
const SIZED = '<html><head><title>lane</title></head><body><img id="i" style="width:200px;height:100px" src="https://img.test/pics/a.png"></body></html>';
test.describe('SV-3 resize bucket', () => {
  test.use({ deviceScaleFactor: 2 });
  for (const [on, want] of [[true, 'https://relay.test/i/aa.bb.cc/w/480/https://img.test/pics/a.png'], [false, 'https://relay.test/i/aa.bb.cc/w/https://img.test/pics/a.png']]) {
    test(`switch ${on ? 'on: 200 CSS px at DPR 2 = bucket 480' : 'off: no bucket'}`, async ({ page }) => {
      const { lane } = await setup(page);
      await page.evaluate(([h, on]) => { window.__html = h; LB_features.imgResize = on; }, [SIZED, on]);
      await loadAndGetImg(page);
      expect(lane).toEqual([want]);
    });
  }
});

// 1.12.1: strict protection is on for everyone, so the frame's policy must let our own relay's image route through (and only that)
test('lockdown on: lane images still load natively from our relay', async ({ page }) => {
  const { lane } = await setup(page);
  await page.evaluate(() => { window.LB_features.lockdown = true; });
  const f = await loadAndGetImg(page);
  expect(lane.length).toBe(1);
  expect(await page.evaluate(() => window.__net.filter((u) => /a\.png/.test(u)))).toEqual([]);
  expect(await f.evaluate(() => document.getElementById('i').getAttribute('src').startsWith('https://relay.test/i/'))).toBe(true);
  const csp = () => page.evaluate(async () => /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(await (await fetch(document.getElementById('frame').src)).text())[1]);
  expect((await csp()).match(/img-src[^;]*/)[0]).toContain(' https://relay.test/i/ ');
  expect((await csp()).replace(/img-src[^;]*;/, '')).not.toContain('relay.test');
});

// Behind the wall (features.isolate) a page could read a URL we give it, and the token form holds the member's relay pass.
test('behind the wall: images load from the relay with the cookie form, and the page never sees the relay pass', async ({ page }) => {
  const { lane, sess, errors } = await setup(page, { cookie: true, wall: true });
  await page.evaluate(() => LB_imgLane.on());
  await expect.poll(() => sess.length).toBe(1);
  await expect.poll(() => page.evaluate(() => LB_imgLane.cookieFor)).toBe('aa.bb.cc');
  const f = await loadAndGetImg(page);
  expect(lane).toEqual(['https://relay.test/i/c/w/https://img.test/pics/a.png?x=1']);
  expect(await page.evaluate(() => window.__net.filter((u) => /a\.png/.test(u)))).toEqual([]);
  // a hostile page asking by hand, in every state of the pass
  const ask = () => f.evaluate(() => new Promise((res) => { const on = (e) => { if (e.data && e.data.i === 987654) { removeEventListener('message', on); res(e.data.u); } }; addEventListener('message', on); window.top.postMessage({ t: 'lane', i: 987654, u: 'https://img.test/z.png', w: 100 }, '*'); }));
  expect(await ask()).toBe('https://relay.test/i/c/w/https://img.test/z.png');
  await page.evaluate(() => { LB_imgLane.cookieFor = null; LB_imgLane.cookieTried = 'aa.bb.cc'; });
  expect(await ask()).toBe('');
  expect(await f.evaluate(() => document.documentElement.outerHTML.includes('aa.bb.cc'))).toBe(false);
  expect(errors).toEqual([]);
});

test('behind the wall without the cookie: images take the normal path', async ({ page }) => {
  const { lane } = await setup(page, { cookie: true, sessStatus: 500, wall: true });
  await loadAndGetImg(page);
  expect(lane).toEqual([]);
  expect(await page.evaluate(() => window.__net.filter((u) => /a\.png/.test(u)).length)).toBe(1);
});
