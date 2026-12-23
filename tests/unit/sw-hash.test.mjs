// A proxied page shares our origin, so it can write to Cache Storage. sw.js must never start the app from a file that does not match
// the build (HASHES, stamped by scripts/build-static.sh).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';

const O = 'https://lb.test';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const src = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');

function worker(files, net) {
  const stamped = src.replace(/^const HASHES = null;/m, 'const HASHES = ' + JSON.stringify(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, sha(v)]))) + ';');
  const store = new Map(); const on = {}; const asked = [];
  const key = (k) => (typeof k === 'string' && k.startsWith('/') ? O + k : k.url || k);
  const cache = { match: async (k) => store.get(key(k))?.clone(), put: async (k, r) => void store.set(key(k), r), delete: async (k) => store.delete(key(k)), keys: async () => [] };
  const reply = (body) => { const r = new Response(body, { headers: { etag: '"1"', 'content-type': 'text/plain' } }); Object.defineProperty(r, 'type', { value: 'basic' }); return r; };
  const ctx = { self: { location: { origin: O }, addEventListener: (t, f) => { on[t] = f; }, clients: {} }, caches: { open: async () => cache, keys: async () => [] },
    fetch: async (r) => { const p = new URL(r.url).pathname; asked.push(p); if (!(p in net)) throw new Error('offline'); return reply(net[p]); },
    crypto: webcrypto, Response, URL, Headers, Map, Set, Promise, setTimeout, clearTimeout, MessageChannel };
  vm.runInNewContext(stamped, ctx);
  const get = async (path, mode = 'no-cors') => { let out; on.fetch({ request: { url: O + path, method: 'GET', mode, headers: new Headers(), destination: 'script' }, respondWith: (p) => { out = p; } }); return (await out).text(); };
  return { get, store, asked };
}

test('a cached app file that matches the build is served without the network', async () => {
  const w = worker({ '/app/x/main.js': 'good' }, {});
  w.store.set(O + '/app/x/main.js', new Response('good'));
  assert.equal(await w.get('/app/x/main.js'), 'good');
  assert.deepEqual(w.asked, []);
});

test('a changed cached app file is replaced from the network', async () => {
  const w = worker({ '/app/x/main.js': 'good' }, { '/app/x/main.js': 'good' });
  w.store.set(O + '/app/x/main.js', new Response('evil'));
  assert.equal(await w.get('/app/x/main.js'), 'good');
  assert.equal(await w.get('/app/x/main.js'), 'good');
  assert.equal(w.asked.length, 1);
});

test('a cached file the build does not know is never served', async () => {
  const w = worker({ '/app/x/main.js': 'good' }, {});
  w.store.set(O + '/app/x/extra.js', new Response('evil'));
  await assert.rejects(w.get('/app/x/extra.js'));
});

test('offline, a changed page shell or theme is not served', async () => {
  const w = worker({ '/index.html': 'shell', '/theme/a.css': 'css' }, {});
  w.store.set(O + '/index.html', new Response('evil')); w.store.set(O + '/theme/a.css', new Response('evil'));
  await assert.rejects(w.get('/', 'navigate')); await assert.rejects(w.get('/theme/a.css'));
  w.store.set(O + '/index.html', new Response('shell')); w.store.set(O + '/theme/a.css', new Response('css'));
  assert.equal(await w.get('/', 'navigate'), 'shell'); assert.equal(await w.get('/theme/a.css'), 'css');
});
