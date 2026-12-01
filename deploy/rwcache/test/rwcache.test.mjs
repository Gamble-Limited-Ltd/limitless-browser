import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SignJWT, generateKeyPair, exportJWK } from 'jose';
import { startRwcache, Lanes } from '../server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VER = 'a'.repeat(64);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
const other = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
const pubEnv = Buffer.from(JSON.stringify(await exportJWK(publicKey))).toString('base64url');
const tok = (plan, o = {}) => new SignJWT({ plan }).setProtectedHeader({ alg: 'EdDSA', typ: o.typ || 'lb-relay' })
  .setIssuer('lb-main').setAudience(o.aud || 'lb-relay').setSubject(o.sub || 'm-' + plan).setJti('j' + Math.random())
  .setIssuedAt().setExpirationTime(o.exp || '5m').sign(o.key || privateKey);
const src = (tag, n = 20000) => Buffer.from(`var t="${tag}";location.href;` + crypto.randomBytes(n / 2).toString('hex'));

const cleanup = [];
async function boot(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwc-'));
  const lines = [];
  const s = await startRwcache({ port: 0, host: '127.0.0.1', dir, maxBytes: 3 * 1024 ** 3, minFree: 0, publicKey: pubEnv, loader: path.join(HERE, 'fake-rewriter.mjs'), root: HERE, maxQueue: 16, burst: 10, perMin: 20, jobTimeoutMs: 30000, logEveryMs: 1e9, log: (l) => lines.push(l), ...over });
  cleanup.push(async () => { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const url = (p) => `http://127.0.0.1:${s.port}${p}`;
  return { s, dir, lines, url };
}
after(async () => { for (const c of cleanup) await c(); });

const H = (s, ver = VER, i = false) => `/rw/h/${s.t}/${s.sha}/${ver}${i ? '/i' : ''}`;
const put = (b, path, s, extra = {}) => fetch(b.url(path), { method: 'PUT', body: zlib.gzipSync(s), headers: { 'Content-Encoding': 'gzip', ...extra } });
async function path3(plan, source, o) { const t = await tok(plan, o); return `/rw/h/${t}/${sha(source)}/${VER}`; }

test('ver needs no token', async () => {
  const b = await boot();
  assert.deepEqual(await (await fetch(b.url('/rw/ver'))).json(), { rwVer: VER });
});

test('tokens: ordinal 403 on PUT and GET, bad sig / wrong aud / expired / no typ 401', async () => {
  const b = await boot(); const s = src('tok');
  for (const m of ['GET', 'PUT']) {
    const r = await fetch(b.url(await path3('ordinal', s)), { method: m, ...(m === 'PUT' ? { body: zlib.gzipSync(s), headers: { 'Content-Encoding': 'gzip' } } : {}) });
    assert.equal(r.status, 403);
  }
  for (const o of [{ key: other.privateKey }, { aud: 'x' }, { exp: Math.floor(Date.now() / 1000) - 60 }, { typ: 'JWT' }]) {
    assert.equal((await fetch(b.url(await path3('prime', s, o)))).status, 401);
  }
  assert.equal((await fetch(b.url(`/rw/h/aaa.bbb.ccc/${sha(s)}/${VER}`))).status, 401);
  assert.equal((await put(b, await path3('cardinal', s), s)).status, 403);
});

test('miss, PUT, hit; br vs identity; headers', async () => {
  const b = await boot(); const s = src('hit');
  const p = await path3('prime', s);
  assert.equal((await fetch(b.url(p))).status, 404);
  assert.equal((await put(b, p, s)).status, 204);
  assert.equal((await put(b, p, s)).status, 204); // already stored
  const want = s.toString().replaceAll('location', '__lbLoc');
  const r = await fetch(b.url(await path3('cardinal', s)), { headers: { 'Accept-Encoding': 'identity' } });
  assert.equal(r.status, 200);
  const body = await r.text();
  assert.equal(body, want);
  assert.equal(r.headers.get('x-lb-out-sha'), sha(want));
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.equal(r.headers.get('access-control-expose-headers'), 'X-LB-Out-Sha');
  assert.equal(r.headers.get('cross-origin-resource-policy'), 'cross-origin');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('content-encoding'), null);
  const raw = await new Promise((res) => { const h = new URL(b.url(p)); require_http(h, p, res); });
  assert.equal(raw.enc, 'br');
  assert.equal(zlib.brotliDecompressSync(raw.body).toString(), want);
  // import flavour is a different entry
  assert.equal((await fetch(b.url(p + '/i'))).status, 404);
});
import http from 'node:http';
async function require_http(h, p, res) {
  const t = p; // raw request so fetch does not decode br for us
  http.get({ host: h.hostname, port: h.port, path: t, headers: { 'Accept-Encoding': 'br' } }, (r) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ enc: r.headers['content-encoding'], body: Buffer.concat(c) })); });
}

test('PUT: hash mismatch 422, size limits 413, rwVer mismatch', async () => {
  const b = await boot(); const s = src('lim');
  const wrong = `/rw/h/${await tok('prime')}/${sha(Buffer.from('other'))}/${VER}`;
  assert.equal((await put(b, wrong, s)).status, 422);
  const small = Buffer.alloc(100, 'a');
  assert.equal((await put(b, await path3('prime', small), small)).status, 413);
  const big = Buffer.alloc(4 * 1024 * 1024 + 1, 'a');
  assert.equal((await put(b, await path3('prime', big), big)).status, 413);
  const gz = zlib.gzipSync(Buffer.alloc(2 * 1024 * 1024 + 10).map(() => Math.random() * 256));
  assert.ok(gz.length > 2 * 1024 * 1024);
  assert.equal((await fetch(b.url(await path3('prime', s)), { method: 'PUT', body: gz, headers: { 'Content-Encoding': 'gzip' } })).status, 413);
  const bad = `/rw/h/${await tok('prime')}/${sha(s)}/${'b'.repeat(64)}`;
  assert.equal((await put(b, bad, s)).status, 409);
  assert.equal((await fetch(b.url(bad))).status, 404);
});

test('gzip bomb refused', async () => {
  const b = await boot(); const bomb = Buffer.alloc(200 * 1024 * 1024, 0);
  const gz = zlib.gzipSync(bomb); assert.ok(gz.length < 2 * 1024 * 1024);
  const r = await fetch(b.url(await path3('prime', bomb)), { method: 'PUT', body: gz, headers: { 'Content-Encoding': 'gzip' } });
  assert.equal(r.status, 413);
});

test('corrupt file: 404 and deleted', async () => {
  const b = await boot(); const s = src('bad'); const p = await path3('prime', s);
  await put(b, p, s);
  const f = path.join(b.dir, `${sha(s)}.${VER}.br`);
  const d = fs.readFileSync(f); d[d.length - 3] ^= 0xff; d[5] ^= 0xff; fs.writeFileSync(f, d);
  assert.equal((await fetch(b.url(p))).status, 404);
  assert.equal(fs.existsSync(f), false);
});

test('LRU eviction at the cap', async () => {
  const b = await boot({ maxBytes: 30000 });
  const [A, B, Cc] = [src('A', 24000), src('B', 24000), src('C', 24000)];
  for (const s of [A, B]) { await put(b, await path3('prime', s), s); await new Promise((r) => setTimeout(r, 10)); }
  assert.equal((await fetch(b.url(await path3('prime', A)))).status, 200); // touch A
  await new Promise((r) => setTimeout(r, 10));
  await put(b, await path3('prime', Cc), Cc);
  const st = async (s) => (await fetch(b.url(await path3('prime', s)))).status;
  assert.deepEqual([await st(A), await st(B), await st(Cc)], [200, 404, 200]);
  assert.match(b.s.logLine(), /"evict":1/);
});

test('boot rebuilds the index from disk', async () => {
  const b = await boot(); const s = src('boot'); await put(b, await path3('prime', s), s);
  const b2 = await boot({ dir: b.dir });
  assert.equal((await fetch(b2.url(await path3('cardinal', s)))).status, 200);
});

test('queue full 503', async () => {
  const b = await boot({ maxQueue: 2 });
  const mk = (t) => { const s = src('SLOW' + t); return [s, null]; };
  const run = async (i) => { const s = src('SLOW' + i); return put(b, await path3('prime', s, { sub: 'q' + i }), s); };
  const a = run(0); await new Promise((r) => setTimeout(r, 150));
  const q = [run(1), run(2)]; await new Promise((r) => setTimeout(r, 150));
  assert.equal((await run(3)).status, 503);
  assert.deepEqual((await Promise.all([a, ...q])).map((r) => r.status), [204, 204, 204]);
  assert.match(b.s.logLine(), /"busy_503":1/);
});

test('per-member bucket 429', async () => {
  const b = await boot(); const out = [];
  for (let i = 0; i < 11; i++) { const s = src('rl' + i); out.push((await put(b, await path3('prime', s, { sub: 'same' }), s)).status); }
  assert.deepEqual(out, [...Array(10).fill(204), 429]);
  const s = src('rl-other'); // another member is unaffected
  assert.equal((await put(b, await path3('prime', s, { sub: 'else' }), s)).status, 204);
});

test('lanes: executive before prime under load, weights 3:2:1.5', async () => {
  const b = await boot(); const order = [];
  const go = async (plan, i) => { const s = src((i === 0 ? 'SLOW' : 'x') + plan + i); await put(b, await path3(plan, s, { sub: plan + i }), s); order.push(plan + i); };
  const blocker = go('prime', 0); await new Promise((r) => setTimeout(r, 150));
  const rest = [go('prime', 1), go('prime', 2), go('executive', 3), go('executive', 4)];
  await Promise.all([blocker, ...rest]);
  assert.match(order.filter((o) => o !== 'prime0')[0], /^executive/); // the blocker's own reply may land after the next job's
  const l = new Lanes(); for (const [p, n] of [['executive', 6], ['prime', 4], ['cardinal', 3]]) for (let i = 0; i < n; i++) l.push(p, p);
  const got = []; for (let j; (j = l.shift());) got.push(j[0]);
  assert.equal(got.slice(0, 6).filter((c) => c === 'e').length, 3); // 3 of first 6.5 slots
  assert.equal(got.slice(0, 13).filter((c) => c === 'c').length, 3);
});

test('worker crash fails the job with 503 and restarts', async () => {
  const b = await boot(); const s = src('CRASH');
  assert.equal((await put(b, await path3('prime', s), s)).status, 503);
  await new Promise((r) => setTimeout(r, 1500));
  const ok = src('after');
  assert.equal((await put(b, await path3('prime', ok), ok)).status, 204);
});

test('CORS preflight', async () => {
  const b = await boot();
  const r = await fetch(b.url('/rw/h/x/y/z'), { method: 'OPTIONS' });
  assert.equal(r.status, 204);
  assert.match(r.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(r.headers.get('access-control-allow-headers'), /Content-Encoding/);
});

test('counters line has no URL, host, token or member id', async () => {
  const b = await boot(); const s = src('cnt');
  const p = await path3('prime', s, { sub: 'secret-member' }); await put(b, p, s); await fetch(b.url(p));
  const line = b.s.logLine();
  const j = JSON.parse(line).rwcache;
  assert.equal(j.put, 1); assert.equal(j.hit, 1);
  for (const bad of ['secret-member', 'http', 'location', sha(s), 'eyJ', '127.0.0.1']) assert.ok(!line.includes(bad), bad);
});
