// @ts-check
// Page isolation, server side: a view host (v-<12 characters>) answers one public file and nothing else, signed in or not.
const { test, expect } = require('@playwright/test');

const VIEW = 'v-abcdefgh2345.taps-holdings.org';

test('a view host serves the shell with exactly its headers, everything else is 404', async ({ request }) => {
  const get = (path, host = VIEW) => request.get(path, { headers: { host }, maxRedirects: 0 });
  const r = await get('/view/frame.html');
  expect(r.status()).toBe(200);
  const h = r.headers();
  expect(h['content-type']).toBe('text/html; charset=utf-8');
  expect(h['content-security-policy']).toBe('frame-ancestors https://limitless.taps-holdings.org');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['cache-control']).toBe('public, max-age=3600');
  expect(h['referrer-policy']).toBe('no-referrer');
  for (const no of ['set-cookie', 'permissions-policy', 'cross-origin-embedder-policy', 'cross-origin-opener-policy', 'content-encoding']) expect(h[no], no).toBeUndefined();
  expect(await r.text()).toMatch(/var APP = 'https?:\/\/[^']+'/);
  for (const p of ['/', '/index.html', '/version.json', '/app/main.js', '/legal/', '/view/', '/_lb/me', '/wisp/', '/_gate/check']) expect((await get(p)).status(), p).toBe(404);
  // any other name still gets the app's own sign-in rules
  for (const name of ['v-abcdefgh234.taps-holdings.org', 'v-abcdefgh2345.example.org']) expect((await get('/index.html', name)).status(), name).not.toBe(200);
});
