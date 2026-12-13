import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { generateKeyPair, exportJWK } from 'jose';
import { startRwcache } from '../server.mjs';
import { runPacks, pauseReason } from '../../packs/packs.mjs';

const RWT = path.dirname(fileURLToPath(import.meta.url));
const { publicKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
const pubEnv = Buffer.from(JSON.stringify(await exportJWK(publicKey))).toString('base64url');
const TOKEN = 'owner-secret-token', VER = 'a'.repeat(64);
const big = (t) => `var t="${t}";location.href;` + 'x'.repeat(70000);
const rw = { rwVer: VER, rewriteTok: (s) => s.replaceAll('location', '__lbLoc') + '/*i*/' };
const cleanup = []; after(async () => { for (const c of cleanup) await c(); });
async function boot(ownerToken = TOKEN) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-'));
  const s = await startRwcache({ port: 0, host: '127.0.0.1', dir, maxBytes: 1e9, minFree: 0, publicKey: pubEnv, loader: path.join(RWT, 'fake-rewriter.mjs'), root: RWT, maxQueue: 16, burst: 10, perMin: 20, jobTimeoutMs: 30000, logEveryMs: 1e9, log: () => {}, ownerToken });
  cleanup.push(async () => { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { s, base: `http://127.0.0.1:${s.port}` };
}
const res = (body, u) => { const r = new Response(body, { status: 200 }); Object.defineProperty(r, 'url', { value: u }); return r; };
const files = { 'https://p.test/': '<script src="/a.js"></script><script src="/b.js"></script>', 'https://p.test/a.js': big('a'), 'https://p.test/b.js': big('b') };
const site = (hits = []) => async (u, o) => { if (u.startsWith('http://127.0.0.1')) return fetch(u, o); hits.push(u); return files[u] ? res(files[u], u) : new Response('', { status: 404 }); };
const pull = () => [{ domain: 'p.test', count: 5 }, { domain: 'q.test', count: 9 }];
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

test('PUT /rw/pack: 401 without or with a wrong token, 200s with, GET /rw/pack asks for presence', async () => {
  const b = await boot(), out = big('z').replace('location', '__lbLoc'), q = `?sha=${sha('s1')}&ver=${VER}&imp=1`;
  const put = (h) => fetch(b.base + '/rw/pack' + q, { method: 'PUT', body: zlib.gzipSync(out), headers: { 'Content-Encoding': 'gzip', ...h } });
  assert.equal((await put({})).status, 401);
  assert.equal((await put({ Authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await put({ Authorization: 'Bearer ' + TOKEN.slice(0, -1) })).status, 401);
  assert.equal((await fetch(b.base + '/rw/pack' + q)).status, 401);
  assert.equal((await fetch(b.base + '/rw/pack' + q, { headers: { Authorization: 'Bearer ' + TOKEN } })).status, 404);
  assert.equal((await put({ Authorization: 'Bearer ' + TOKEN })).status, 204);
  assert.equal((await fetch(b.base + '/rw/pack' + q, { headers: { Authorization: 'Bearer ' + TOKEN } })).status, 204);
  assert.equal((await fetch(b.base + '/rw/pack' + q.replace(VER, 'b'.repeat(64)), { headers: { Authorization: 'Bearer ' + TOKEN } })).status, 409);
  assert.ok(b.s.index.has(`${sha('s1')}.${VER}.i`));
});
test('PUT /rw/pack is off when no owner token is configured', async () => {
  const b = await boot('');
  assert.equal((await fetch(b.base + `/rw/pack?sha=${sha('s')}&ver=${VER}`, { method: 'PUT', headers: { Authorization: 'Bearer ' } })).status, 401);
});
test('packs run: pulls list, rewrites at home, PUTs; second run finds them stored; dry-run puts nothing', async () => {
  const b = await boot(), env = { PACKS_URL: b.base, PACKS_TOKEN: TOKEN }, logs = [];
  const dry = await runPacks({ env, rw, dry: true, pause: () => null, pull, fetchFn: site(), log: (l) => logs.push(l) });
  assert.equal(dry.would_rewrite, 2); assert.equal(b.s.index.size, 0);
  const hits = [], run = await runPacks({ env, rw, pull, fetchFn: site(hits), pause: () => null, log: (l) => logs.push(l) });
  assert.equal(run.rewritten, 2); assert.equal(b.s.index.size, 2);
  assert.ok(b.s.index.has(`${sha(files['https://p.test/a.js'])}.${VER}.i`));
  const again = await runPacks({ env, rw, pull, fetchFn: site(), pause: () => null, log: () => {} });
  assert.equal(again.had, 2); assert.equal(again.rewritten, undefined);
});
test('packs run stops on pause, on rwVer mismatch, and without a token', async () => {
  const b = await boot();
  const paused = await runPacks({ env: { PACKS_URL: b.base, PACKS_TOKEN: TOKEN }, rw, pull, fetchFn: site(), pause: () => 'prebuild.pause', log: () => {} });
  assert.equal(paused.aborted, 'prebuild.pause'); assert.equal(paused.domains, 0);
  assert.equal((await runPacks({ env: { PACKS_URL: b.base, PACKS_TOKEN: TOKEN }, rw: { ...rw, rwVer: 'c'.repeat(64) }, pull, fetchFn: site(), log: () => {} })).aborted, 'ver');
  assert.equal((await runPacks({ env: {}, rw, pull, fetchFn: site(), log: () => {} })).aborted, 'config');
});
test('pauseReason: prebuild pause file, locked gate run, otherwise free', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
  assert.equal(pauseReason({ home, locked: () => false }), null);
  assert.equal(pauseReason({ home, locked: () => true }), 'rehearsal.lock');
  fs.writeFileSync(path.join(home, '.gll-prebuild.pause'), '');
  assert.equal(pauseReason({ home, locked: () => false }), 'prebuild.pause');
});
