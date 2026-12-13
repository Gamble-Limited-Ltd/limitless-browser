// Shared rewrite cache (SV-4 G4-2). Plain node:http, one rewrite worker, content-addressed brotli store.
// No URLs, hosts or member ids are ever logged: counters only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { jwtVerify, importJWK } from 'jose';
import { startPrep, prepConfigFromEnv } from './prep.mjs';

const gunzip = promisify(zlib.gunzip), brCompress = promisify(zlib.brotliCompress), brDecompress = promisify(zlib.brotliDecompress);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const MIN_SRC = 16 * 1024, MAX_SRC = 4 * 1024 * 1024, MAX_GZ = 2 * 1024 * 1024;
const WEIGHTS = { executive: 3, prime: 2, cardinal: 1.5 };
const PATH_RE = /^\/rw\/h\/([\w-]{1,2048}\.[\w-]{1,2048}\.[\w-]{1,2048})\/([0-9a-f]{64})\/([0-9a-f]{64})(\/i)?$/;

export function configFromEnv(env = process.env) {
  return {
    port: +(env.PORT || 8080), host: env.HOST || '0.0.0.0',
    dir: env.RW_DIR || '/data', maxBytes: +(env.RW_MAX_BYTES || 3 * 1024 ** 3),
    minFree: +(env.RW_MIN_FREE_BYTES ?? 5e9), publicKey: env.RELAY_TOKEN_PUBLIC_KEY || '',
    loader: env.RW_LOADER || path.resolve(HERE, '../../scripts/rw-node.mjs'),
    root: env.RW_ROOT || path.resolve(HERE, '../..'),
    maxQueue: +(env.RW_MAX_QUEUE || 16), burst: +(env.RW_BUCKET_BURST || 10), perMin: +(env.RW_BUCKET_PER_MIN || 20),
    jobTimeoutMs: +(env.RW_JOB_TIMEOUT_MS || 30000), ownerToken: env.RW_OWNER_TOKEN || '', prep: prepConfigFromEnv(env), logEveryMs: +(env.RW_LOG_EVERY_MS || 600000),
  };
}

// Weighted round robin over non-empty lanes (smooth variant: no bursts of one lane).
export class Lanes {
  q = { executive: [], prime: [], cardinal: [] }; cur = { executive: 0, prime: 0, cardinal: 0 }; size = 0;
  push(plan, job) { this.q[plan].push(job); this.size++; }
  shift() {
    const el = Object.keys(this.q).filter((k) => this.q[k].length);
    if (!el.length) return null;
    const total = el.reduce((s, k) => s + WEIGHTS[k], 0);
    let best = el[0];
    for (const k of el) { this.cur[k] += WEIGHTS[k]; if (this.cur[k] > this.cur[best]) best = k; }
    this.cur[best] -= total;
    for (const k of Object.keys(this.q)) if (!this.q[k].length) this.cur[k] = 0;
    this.size--;
    return this.q[best].shift();
  }
  drain() { const all = []; for (const k of Object.keys(this.q)) { all.push(...this.q[k]); this.q[k] = []; this.cur[k] = 0; } this.size = 0; return all; }
}

const loadPublic = (s) => { const { d: _d, ...pub } = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); return importJWK(pub, 'EdDSA'); };

export async function startRwcache(cfg) {
  const key = await loadPublic(cfg.publicKey);
  fs.mkdirSync(cfg.dir, { recursive: true });
  const C = { req: 0, hit: 0, miss: 0, put: 0, put_refused: 0, bytes_in: 0, bytes_out: 0, cpu_ms: 0, busy_503: 0, rl_429: 0, err: 0, verify_fail: 0, evict: 0, pack: 0 };
  const log = cfg.log || ((l) => console.log(l));

  // ---- store: index key -> {size, atime}; file = 32 byte output sha256 + brotli(output)
  const index = new Map(); let diskBytes = 0;
  const file = (k) => path.join(cfg.dir, k + '.br');
  for (const f of fs.readdirSync(cfg.dir)) {
    const p = path.join(cfg.dir, f);
    if (!f.endsWith('.br')) { if (f.endsWith('.tmp')) fs.rmSync(p, { force: true }); continue; }
    const st = fs.statSync(p); index.set(f.slice(0, -3), { size: st.size, atime: st.mtimeMs }); diskBytes += st.size;
  }
  const drop = (k) => { const e = index.get(k); if (!e) return; index.delete(k); diskBytes -= e.size; fs.rmSync(file(k), { force: true }); };
  const evict = (keep) => {
    while (diskBytes > cfg.maxBytes) {
      let old = null;
      for (const [k, e] of index) if (k !== keep && (!old || e.atime < index.get(old).atime)) old = k; // shortcut: linear scan, fine below ~100k files
      if (!old) break;
      drop(old); C.evict++;
    }
  };
  async function store(k, out) {
    const body = Buffer.from(out, 'utf8');
    const br = await brCompress(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } });
    const data = Buffer.concat([sha256(body), br]), tmp = file(k) + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, data); fs.renameSync(tmp, file(k));
    const old = index.get(k); if (old) diskBytes -= old.size;
    index.set(k, { size: data.length, atime: Date.now() }); diskBytes += data.length;
    evict(k);
  }

  // ---- worker + queue
  const lanes = new Lanes(); const pending = new Map(); // key -> promise (dedupe in flight)
  let worker = null, ready = false, current = null, rwVer = '', nextId = 1, stopping = false;
  const failJob = (j) => j.reject(Object.assign(new Error('worker'), { status: 503 }));
  function pump() {
    if (!ready || current) return;
    const j = lanes.shift(); if (!j) return;
    current = { ...j, id: nextId++ };
    current.timer = setTimeout(() => { C.err++; worker.terminate(); }, cfg.jobTimeoutMs);
    worker.postMessage({ id: current.id, src: j.src, imp: j.imp });
  }
  function spawn() {
    worker = new Worker(path.join(HERE, 'worker.mjs'), { workerData: { loader: cfg.loader.startsWith('file:') ? cfg.loader : pathToFileURL(cfg.loader).href, root: cfg.root }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    const w = worker;
    w.on('message', async (m) => {
      if (m.ready) { rwVer = m.rwVer; ready = true; return firstReady?.(), pump(); }
      const j = current; if (!j || m.id !== j.id) return;
      clearTimeout(j.timer); current = null;
      C.cpu_ms += m.ms || 0;
      if (m.err) { C.err++; j.reject(Object.assign(new Error('rewrite'), { status: 503 })); }
      else { try { await store(j.key, m.out); C.bytes_out += Buffer.byteLength(m.out); j.resolve(); } catch { C.err++; j.reject(Object.assign(new Error('store'), { status: 503 })); } }
      pump();
    });
    w.on('error', () => {});
    w.on('exit', () => {
      if (w !== worker || stopping) return;
      ready = false; C.err++;
      if (current) { clearTimeout(current.timer); failJob(current); current = null; }
      lanes.drain().forEach(failJob);
      setTimeout(() => !stopping && spawn(), 1000).unref();
    });
  }
  let firstReady; const up = new Promise((r) => (firstReady = r)); spawn(); await up; firstReady = null;
  const bucket = new Map(); // sub -> {t, at}
  function allow(sub) {
    const now = Date.now(), b = bucket.get(sub) || { t: cfg.burst, at: now };
    b.t = Math.min(cfg.burst, b.t + ((now - b.at) / 60000) * cfg.perMin); b.at = now;
    bucket.set(sub, b); if (b.t < 1) return false; b.t -= 1; return true;
  }
  const sweep = setInterval(() => { const now = Date.now(); for (const [s, b] of bucket) if (now - b.at > 120000) bucket.delete(s); }, 60000); sweep.unref();

  // ---- http
  async function auth(tok) {
    try {
      const { payload, protectedHeader } = await jwtVerify(tok, key, { algorithms: ['EdDSA'], issuer: 'lb-main', audience: 'lb-relay', clockTolerance: 2 });
      if (protectedHeader.typ !== 'lb-relay' || !payload.jti || !payload.exp) return null;
      if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) return null;
      return { sub: payload.sub, plan: payload.plan };
    } catch { return null; }
  }
  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-LB-Out-Sha' };
  const send = (res, code, headers = {}, body) => { res.writeHead(code, { ...CORS, 'Cache-Control': 'no-store', ...headers }); res.end(body); };

  async function get(res, who, k, accept) {
    const e = index.get(k);
    if (!e) { C.miss++; return send(res, 404); }
    let buf; try { buf = fs.readFileSync(file(k)); } catch { drop(k); C.miss++; return send(res, 404); }
    let text;
    try { text = await brDecompress(buf.subarray(32)); if (!sha256(text).equals(buf.subarray(0, 32))) throw 0; }
    catch { C.verify_fail++; drop(k); C.miss++; return send(res, 404); }
    e.atime = Date.now(); fs.utimes(file(k), new Date(), new Date(), () => {}); C.hit++;
    const br = /(^|[\s,])br\s*(;|,|$)/.test(accept || ''), out = br ? buf.subarray(32) : text;
    C.bytes_out += out.length;
    send(res, 200, { 'Content-Type': 'text/javascript; charset=utf-8', 'X-LB-Out-Sha': buf.subarray(0, 32).toString('hex'), 'Cross-Origin-Resource-Policy': 'cross-origin', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', ...(br ? { 'Content-Encoding': 'br' } : {}), 'Content-Length': out.length }, out);
  }

  function readBody(req, res) {
    return new Promise((resolve) => {
      if (+req.headers['content-length'] > MAX_GZ) { send(res, 413, { Connection: 'close' }); return resolve(null); }
      const parts = []; let n = 0, over = false;
      req.on('data', (c) => { n += c.length; if (n > MAX_GZ) { over = true; parts.length = 0; } else if (!over) parts.push(c); });
      req.on('end', () => (over ? (send(res, 413, { Connection: 'close' }), resolve(null)) : resolve(Buffer.concat(parts))));
      req.on('error', () => resolve(null));
    });
  }

  async function put(req, res, who, sha, ver, imp) {
    if (who.plan !== 'prime' && who.plan !== 'executive') { C.put_refused++; return send(res, 403); }
    if (ver !== rwVer) { C.put_refused++; req.resume(); return send(res, 409); }
    if (!/^gzip$/i.test(req.headers['content-encoding'] || '')) { C.put_refused++; req.resume(); return send(res, 415); }
    const k = `${sha}.${ver}${imp ? '.i' : ''}`;
    if (index.has(k)) { req.resume(); return send(res, 204); }
    const gz = await readBody(req, res); if (!gz) return;
    let src;
    try { src = await gunzip(gz, { maxOutputLength: MAX_SRC + 1 }); }
    catch (e) { C.put_refused++; return send(res, e.code === 'ERR_BUFFER_TOO_LARGE' ? 413 : 400); }
    if (src.length < MIN_SRC || src.length > MAX_SRC) { C.put_refused++; return send(res, 413); }
    if (sha256(src).toString('hex') !== sha) { C.put_refused++; return send(res, 422); }
    C.bytes_in += src.length;
    if (index.has(k)) return send(res, 204);
    let job = pending.get(k);
    if (!job) {
      if (!allow(who.sub)) { C.rl_429++; return send(res, 429, { 'Retry-After': '10' }); }
      if (diskLow()) { C.put_refused++; return send(res, 503); }
      if (lanes.size >= cfg.maxQueue) { C.busy_503++; return send(res, 503, { 'Retry-After': '5' }); }
      job = enqueue(k, src.toString('utf8'), imp, who.plan);
    }
    try { await job; C.put++; send(res, 204); } catch (e) { send(res, e.status || 503); }
  }
  function diskLow() { let free = Infinity; try { const s = fs.statfsSync(cfg.dir); free = s.bavail * s.bsize; } catch {} return free < cfg.minFree; }
  function enqueue(k, src, imp, plan) {
    const job = new Promise((resolve, reject) => lanes.push(plan, { key: k, src, imp, resolve, reject }));
    pending.set(k, job); job.then(() => pending.delete(k), () => pending.delete(k)); pump();
    return job;
  }

  // SP-3: the home server already rewrote the file; the owner token stores the finished text (no worker, no rate bucket).
  const tokenOk = (h) => { const m = /^Bearer (.+)$/.exec(h || ''); return !!(cfg.ownerToken && m && crypto.timingSafeEqual(sha256(m[1]), sha256(cfg.ownerToken))); };
  async function pack(req, res, query) {
    if (!tokenOk(req.headers.authorization)) { req.resume(); return send(res, 401); }
    const q = new URLSearchParams(query), sha = q.get('sha') || '', k = `${sha}.${q.get('ver')}${q.get('imp') === '1' ? '.i' : ''}`;
    if (!/^[0-9a-f]{64}$/.test(sha)) { req.resume(); return send(res, 400); }
    if (q.get('ver') !== rwVer) { req.resume(); return send(res, 409); }
    if (req.method === 'GET') return send(res, index.has(k) ? 204 : 404);
    if (!/^gzip$/i.test(req.headers['content-encoding'] || '')) { req.resume(); return send(res, 415); }
    if (index.has(k)) { req.resume(); return send(res, 204); }
    if (diskLow()) { req.resume(); return send(res, 503); }
    const gz = await readBody(req, res); if (!gz) return;
    let out; try { out = await gunzip(gz, { maxOutputLength: 2 * MAX_SRC }); } catch { return send(res, 400); }
    if (out.length < MIN_SRC) return send(res, 413);
    try { await store(k, out.toString('utf8')); C.pack++; send(res, 204); } catch { C.err++; send(res, 503); }
  }

  const server = http.createServer(async (req, res) => {
    C.req++;
    try {
      const u = req.url.split('?')[0];
      if (req.method === 'OPTIONS') return send(res, 204, { 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Content-Encoding', 'Access-Control-Max-Age': '86400' });
      if (u === '/rw/ver' && req.method === 'GET') return send(res, 200, { 'Content-Type': 'application/json' }, JSON.stringify({ rwVer }));
      if (u === '/rw/pack' && (req.method === 'PUT' || req.method === 'GET')) return await pack(req, res, req.url.split('?')[1] || '');
      const m = PATH_RE.exec(u);
      if (!m || (req.method !== 'GET' && req.method !== 'PUT')) { req.resume(); return send(res, 404); }
      const who = await auth(m[1]);
      if (!who) { req.resume(); return send(res, 401); }
      if (!WEIGHTS[who.plan] || who.plan === 'ordinal') { req.resume(); return send(res, 403); }
      if (req.method === 'GET') { if (m[3] !== rwVer) { C.miss++; return send(res, 404); } return await get(res, who, `${m[2]}.${m[3]}${m[4] ? '.i' : ''}`, req.headers['accept-encoding']); }
      await put(req, res, who, m[2], m[3], !!m[4]);
    } catch { C.err++; if (!res.headersSent) send(res, 500); else res.destroy(); }
  });
  server.requestTimeout = 30000; server.headersTimeout = 10000;
  await new Promise((r) => server.listen(cfg.port, cfg.host, r));

  const logLine = () => {
    const line = JSON.stringify({ rwcache: { ...C, queue: lanes.size + (current ? 1 : 0), disk_bytes: diskBytes, files: index.size } });
    for (const k of Object.keys(C)) C[k] = 0; log(line); return line;
  };
  const timer = setInterval(logLine, cfg.logEveryMs); timer.unref();
  const prep = cfg.prep?.on ? startPrep({ cfg: cfg.prep, dir: cfg.dir, rwVer: () => rwVer, has: (k) => index.has(k), rewrite: (k, src, imp) => (pending.get(k) || (lanes.size >= cfg.maxQueue ? Promise.reject(new Error('busy')) : enqueue(k, src, imp, 'cardinal'))) }) : null;
  return {
    port: server.address().port, logLine, rwVer: () => rwVer, index,
    close: async () => { stopping = true; clearInterval(timer); clearInterval(sweep); await new Promise((r) => { server.close(r); server.closeAllConnections(); }); prep?.stop(); await worker.terminate(); },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cfg = configFromEnv();
  if (!cfg.publicKey) { console.error('RELAY_TOKEN_PUBLIC_KEY missing'); process.exit(1); }
  startRwcache(cfg).then((s) => { console.log(JSON.stringify({ rwcache: 'up', port: s.port, rwVer: s.rwVer() })); for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => s.close().then(() => process.exit(0))); });
}
