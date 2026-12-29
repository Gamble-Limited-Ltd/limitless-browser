import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const worker = (await import('data:text/javascript,' + encodeURIComponent(readFileSync(new URL('../../deploy/checktest/worker.js', import.meta.url), 'utf8')))).default;
const env = { SITEKEY: '0x"k', SECRET: 'shh' };
const get = (p, e = env) => worker.fetch(new Request('https://t.example' + p), e);
const verify = (token) => worker.fetch(new Request('https://t.example/verify', { method: 'POST', body: new URLSearchParams(token ? { token } : {}) }), env);

test('pages: box, full, not found, not set up', async () => {
  const html = await (await get('/')).text();
  assert.match(html, /data-sitekey="0x&#34;k"/);
  assert.ok(!html.includes('shh'));
  assert.match(await (await get('/full')).text(), /PASSED/);
  assert.equal((await get('/x')).status, 404);
  assert.equal((await get('/', {})).status, 503);
});

test('verify: only a real yes counts', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  let sent;
  const answer = (v) => { globalThis.fetch = async (u, o) => { sent = o.body; if (v instanceof Error) throw v; return Response.json(v); }; };
  answer({ success: true });
  assert.deepEqual(await (await verify('tok')).json(), { success: true, codes: [] });
  assert.equal(sent.get('secret'), 'shh');
  answer({ success: false, 'error-codes': ['timeout-or-duplicate'] });
  assert.deepEqual(await (await verify('tok')).json(), { success: false, codes: ['timeout-or-duplicate'] });
  answer(new Error('down'));
  assert.deepEqual(await (await verify('tok')).json(), { success: false, codes: ['verify-unreachable'] });
  assert.equal((await verify()).status, 400);
});
