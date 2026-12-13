import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listAssets, fetchPublic, prepDomain, createPrep, inPeak, prepConfigFromEnv, latestPopular } from '../prep.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const fx = (n) => fs.readFileSync(path.join(HERE, 'fixtures', n), 'utf8');
const res = (body, { status = 200, headers = {}, url } = {}) => { const r = new Response(body, { status, headers }); Object.defineProperty(r, 'url', { value: url || '' }); return r; };

test('lister: scripts, styles, fonts from a saved home page', () => {
  const a = listAssets(fx('home-a.html'), 'https://a.test/');
  assert.deepEqual(a.scripts.sort(), ['https://a.test/m/chunk.js', 'https://a.test/main.mjs?a=1&b=2', 'https://a.test/pre.js', 'https://cdn.a.test/big.js']);
  assert.deepEqual(a.styles, ['https://a.test/static/app.css']);
  assert.deepEqual(a.fonts.sort(), ['https://a.test/fonts/y.woff2?v=3', 'https://cdn.a.test/f/x.woff2']);
});
test('lister: protocol-relative, relative with fragment, non-http dropped, deduped', () => {
  const a = listAssets(fx('home-b.html'), 'https://b.test/dir/index.html');
  assert.deepEqual(a.scripts.sort(), ['https://b.test/dir/one.js', 'https://static.b.test/one.js']);
});
test('public rule: cookies, private, no-store, Vary, checks, non-200 are skipped', async () => {
  const f = async (h, status = 200) => fetchPublic('https://x.test/a.js', async () => res('x', { headers: h, status }));
  assert.ok((await f({ vary: 'Accept-Encoding', 'cache-control': 'public, max-age=60' })).buf);
  for (const h of [{ 'set-cookie': 'a=b' }, { 'cache-control': 'private' }, { 'cache-control': 'no-store' }, { vary: 'Cookie' }, { vary: 'Accept-Encoding, Origin' }])
    assert.equal((await f(h)).skip, 'notpublic');
  assert.equal((await f({}, 404)).skip, 'notpublic');
  assert.equal((await f({}, 403)).skip, 'check');
  assert.equal((await f({ 'cf-mitigated': 'challenge' })).skip, 'check');
  assert.equal((await fetchPublic('https://x.test/', async () => { throw new Error('x'); })).skip, 'net');
});
test('prepDomain: big scripts only, existing skipped, cookies never sent', async () => {
  const big = 'a'.repeat(70000), small = 'b'.repeat(1000), seen = [], added = [];
  const files = { 'https://a.test/': fx('home-a.html'), 'https://cdn.a.test/big.js': big, 'https://a.test/pre.js': small, 'https://a.test/m/chunk.js': big + 'z', 'https://a.test/main.mjs?a=1&b=2': 'c'.repeat(80000) };
  const fetchFn = async (u, o) => { seen.push(o); return files[u] ? res(files[u], { url: u }) : res('', { status: 404 }); };
  const had = new Set();
  const stats = await prepDomain('a.test', { fetchFn, sink: { has: (s) => had.has(s), add: async (s) => { added.push(s); had.add(s); } } });
  assert.equal(added.length, 3);
  assert.equal(stats.rewritten, 3);
  assert.ok(seen.every((o) => o.credentials === 'omit' && !o.headers.cookie && !o.headers.Cookie));
  const again = await prepDomain('a.test', { fetchFn, sink: { has: (s) => had.has(s), add: async () => assert.fail('no rewrite') } });
  assert.equal(again.had, 3);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prep-'));
test('clock: 3 PM to 10 PM Chicago is peak (winter and summer)', () => {
  assert.equal(inPeak(new Date('2026-12-12T20:59:00Z')), false); // 2:59 PM CST
  assert.equal(inPeak(new Date('2026-12-12T21:00:00Z')), true);  // 3:00 PM CST
  assert.equal(inPeak(new Date('2026-12-13T03:59:00Z')), true);  // 9:59 PM CST
  assert.equal(inPeak(new Date('2026-12-13T04:00:00Z')), false); // 10:00 PM CST
  assert.equal(inPeak(new Date('2026-07-12T19:59:00Z')), false); // 2:59 PM CDT
  assert.equal(inPeak(new Date('2026-07-12T20:00:00Z')), true);  // 3:00 PM CDT
});
test('scheduler: peak and cpu skip, one domain per tick, ver change reruns all, next day top 50 only, warm list appended', async () => {
  const dir = tmp(); let clock = new Date('2026-12-12T15:00:00Z'), cpuV = 0.1, ver = 'v1';
  const doms = Array.from({ length: 80 }, (_, i) => `d${i}.test`), fetched = [];
  const p = createPrep({
    cfg: { ...prepConfigFromEnv({}), maxDomains: 200, top: 50 }, dir, rwVer: () => ver, has: () => true, rewrite: async () => {},
    now: () => clock, cpu: () => cpuV, list: () => doms, warmList: () => ['warm.test'],
    fetchFn: async (u) => { fetched.push(new URL(u).host); return res('<html></html>', { url: u }); },
  });
  cpuV = 0.6; assert.equal(await p.tick(), 'cpu'); assert.equal(fetched.length, 0);
  cpuV = 0.5; clock = new Date('2026-12-12T21:30:00Z'); assert.equal(await p.tick(), 'peak');
  clock = new Date('2026-12-12T15:00:00Z');
  for (let i = 0; i < 3; i++) assert.equal(await p.tick(), 'ran');
  assert.deepEqual(fetched, ['d0.test', 'd1.test', 'd2.test']); // exactly one domain per tick
  while ((await p.tick()) === 'ran');
  assert.equal(fetched.length, 81); // 80 + warm.test
  assert.equal(await p.tick(), 'idle'); // same ver, same day: nothing
  // restart keeps state
  const p2 = createPrep({ cfg: prepConfigFromEnv({}), dir, rwVer: () => ver, has: () => true, rewrite: async () => {}, now: () => clock, cpu: () => 0, list: () => doms, warmList: () => [], fetchFn: async () => assert.fail('no fetch') });
  assert.equal(await p2.tick(), 'idle');
  clock = new Date('2026-12-13T15:00:00Z'); fetched.length = 0; // next day
  while ((await p.tick()) === 'ran');
  assert.equal(fetched.length, 51); // top 50 + warm.test
  ver = 'v2'; clock = new Date('2026-12-13T16:00:00Z'); fetched.length = 0;
  while ((await p.tick()) === 'ran');
  assert.equal(fetched.length, 81); // rwVer change: everything again
});
test('config defaults: PREP_ON off; popular list picks newest file, sorts by count, drops bad names', () => {
  assert.equal(prepConfigFromEnv({}).on, false); assert.equal(prepConfigFromEnv({ PREP_ON: '1', PREP_MAX_DOMAINS: '10' }).maxDomains, 10);
  const d = tmp();
  fs.writeFileSync(path.join(d, '2026-12-10.json'), '[{"domain":"old.test","count":9}]');
  fs.writeFileSync(path.join(d, '2026-12-11.json'), '[{"domain":"b.test","count":3},{"domain":"a.test","count":7},{"domain":"10.0.0.1","count":99},{"domain":"localhost","count":50}]');
  assert.deepEqual(latestPopular(d), ['a.test', 'b.test']);
});
