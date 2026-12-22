/* Limitless Browser, fork of GUST by Nautilus Labs, GNU AGPLv3 (see LICENSE and NOTICE).
   libcurl.js: Copyright (C) 2024 ading2210, GNU LGPL v3, https://github.com/ading2210/libcurl.js (glue in vendor/libcurl/0.7.5/libcurl-glue.js).
   features.curlWorker (docs/1.2/SWCURL-DESIGN.md 2): libcurl runs here, off the page's main thread. app/curlproxy.js is the main-thread side.
   main -> worker: {t:'session', sid, wisp, conns}  {t:'conns', sid, n, host}  {t:'close', sid}  {t:'fetch', id, sid, url, opts}  {t:'abort', id}
   worker -> main: {t:'ready'}  {t:'head', id, status, headers:[[k,v]]}  {t:'chunk', id, buf}  {t:'end', id}  {t:'err', id, name, message}
                   {t:'drop', base}  {t:'fail', base, host}  {t:'dlrefused'}  {t:'h3', ok, ms, message}
   main -> worker also: {t:'token', own, url, token, exp} (our relay's token, renewed by the page).
   the router (LB_makeRouter: shards, multi-relay, race, dl/ v/ sockets) runs here from the page's source (slice 3); the page keeps its own LB_router for the main-thread session, Settings and tests.
   main -> worker also: {t:'router', src}  {t:'rcfg', cfg, reset}  {t:'rdl', op, hp, kind}  {t:'rstat'}; worker -> main also: {t:'rstat', opens, router}.
   main -> worker: {t:'ping'}, answered {t:'pong'} (features.stallRescue watchdog). */
'use strict';
const Q = new URLSearchParams(self.location.search);
self.__lbWasm = Q.get('w');
importScripts(Q.get('g'));
// After the import on purpose: Emscripten sets ENVIRONMENT_IS_WEB from `typeof window`, and the web branch calls document.*.
self.window = self;

// Our relay (features.curlWorker slice 2): the page posts {t:'token', own, url, token, exp} at session start and on every renewal. The glue
// calls LB_openRelaySocket for each WISP socket (same hook as the page's LBRelaySocket): our relay sockets go to the token's URL with
// `lb.v1, lbt.<token>` (+ `lbk.dl` for the dl/ base); no valid token or any other URL = a plain WebSocket, like the page's fallback.
let tok = null;
// features.h3Relay (EN-7, the member's switch in Settings, off by default): the same WISP sockets over one WebTransport session (HTTP/3) to
// deploy/h3bridge on our VPS, one QUIC stream per socket, so a lost packet holds up one socket and not the others. The bridge hands every stream
// to the same gate, so token, caps and kill switch are unchanged. No session within H3_WAIT ms = plain WebSockets until the page says otherwise.
const H3_WAIT = 2500, H3_CLOSE = 0xFFFFFFFF;
let wt = null, h3Off = false;
function h3Session() {
  if (wt) return wt;
  const o = C.h3, t = new WebTransport(o.url || tok.url.replace(/^ws/, 'http').replace(/\/wisp\/.*$/, '/wt'), Object.assign({ requireUnreliable: false },
    o.hash ? { serverCertificateHashes: [{ algorithm: 'sha-256', value: new Uint8Array(o.hash) }] } : {}));
  const t0 = Date.now(), p = wt = new Promise((ok, ko) => {
    const timer = setTimeout(() => { ko(new Error('timeout')); try { t.close(); } catch (_) {} }, H3_WAIT);
    t.ready.then(() => { clearTimeout(timer); postMessage({ t: 'h3', ok: true, ms: Date.now() - t0 }); ok(t); }, (e) => { clearTimeout(timer); ko(e); });
  });
  p.catch((e) => { h3Off = true; postMessage({ t: 'h3', ok: false, message: String(e && e.message || e).slice(0, 80) }); });
  const gone = () => { if (wt === p) wt = null; };
  t.closed.then(gone, gone);
  return p;
}
class H3Socket extends EventTarget {   // the part of WebSocket the libcurl glue uses
  constructor(url, protocols) {
    super();
    this.url = url; this.protocol = ''; this.binaryType = 'arraybuffer'; this.readyState = 0; this.bufferedAmount = 0; this.ws = null; this.w = null;
    this._run(protocols);
  }
  async _run(protocols) {
    let st, rd;
    try { st = await (await h3Session()).createBidirectionalStream(); }
    catch (_) { if (this.readyState === 0) this._plain(protocols); return; }
    let code = 1006;
    try {
      rd = st.readable.getReader(); this.w = st.writable.getWriter(); this.w.closed.catch(() => {});
      if (this.readyState !== 0) { this.w.abort().catch(() => {}); return; }
      const p = new TextEncoder().encode(protocols.join(',')), hello = new Uint8Array(2 + p.length);
      new DataView(hello.buffer).setUint16(0, p.length); hello.set(p, 2);
      this.w.write(hello).catch(() => {});
      let parts = [], have = 0;
      const take = async (n) => {   // exactly n bytes in a buffer of their own, or throws at the end of the stream
        while (have < n) { const { done, value } = await rd.read(); if (done) throw new Error('end'); if (value.length) { parts.push(value); have += value.length; } }
        const out = new Uint8Array(n); let o = 0;
        while (o < n) { const c = parts[0], k = Math.min(c.length, n - o); out.set(k === c.length ? c : c.subarray(0, k), o); o += k; if (k === c.length) parts.shift(); else parts[0] = c.subarray(k); }
        have -= n; return out;
      };
      const u32 = async () => new DataView((await take(4)).buffer).getUint32(0), u16 = async () => new DataView((await take(2)).buffer).getUint16(0);
      if ((await take(1))[0] !== 1) { await take(3); code = await u16(); throw new Error('refused'); }   // refused: the close mark (4 bytes of 255) and a code
      if (this.readyState !== 0) return;
      this.readyState = 1; this.protocol = 'lb.v1'; this.dispatchEvent(new Event('open'));
      for (;;) {
        const n = await u32();
        if (n === H3_CLOSE) { code = await u16(); break; }
        const m = await take(n);
        if (this.readyState !== 1) break;
        this.dispatchEvent(new MessageEvent('message', { data: m.buffer }));
      }
    } catch (_) {} finally { if (rd) rd.cancel().catch(() => {}); if (this.w) this.w.close().catch(() => {}); }
    this._end(code);
  }
  _plain(protocols) {
    const ws = this.ws = new WebSocket(this.url, protocols); ws.binaryType = 'arraybuffer';
    ws.addEventListener('open', () => { if (this.readyState) return; this.readyState = 1; this.protocol = ws.protocol; this.dispatchEvent(new Event('open')); });
    ws.addEventListener('message', (e) => { if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: e.data })); });
    ws.addEventListener('close', (e) => this._end(e.code, e.reason));
  }
  _end(code, reason) {
    if (this.readyState === 3) return;
    const early = this.readyState === 0; this.readyState = 3;
    if (early) this.dispatchEvent(new Event('error'));
    this.dispatchEvent(new CloseEvent('close', { code, reason: reason || '' }));
  }
  send(data) {
    if (this.readyState !== 1) throw new DOMException('not open', 'InvalidStateError');
    if (this.ws) return this.ws.send(data);
    const b = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength), m = new Uint8Array(4 + b.length);
    new DataView(m.buffer).setUint32(0, b.length); m.set(b, 4);
    this.bufferedAmount += m.length;
    const sent = () => { this.bufferedAmount -= m.length; };
    this.w.write(m).then(sent, sent);
  }
  close(code) {
    if (this.readyState === 3) return;
    if (this.ws) this.ws.close(); else if (this.w) this.w.close().catch(() => {});
    this._end(code || 1000);
  }
}
const relaySocket = (url, protocols) => (C.h3 && !h3Off && typeof WebTransport === 'function' ? new H3Socket(url, protocols) : new WebSocket(url, protocols));
self.LB_openRelaySocket = (url) => {
  if (tok && tok.own && url.startsWith(tok.own) && Date.now() < tok.exp) {
    const dl = url.startsWith(tok.own + 'dl/');
    const ws = relaySocket(tok.url, dl ? ['lb.v1', 'lbt.' + tok.token, 'lbk.dl'] : ['lb.v1', 'lbt.' + tok.token]);
    // Same signal as the page's LBRelaySocket: a download socket the relay refuses (429, allowance used up) tells the Downloads panel.
    // shortcut: the page also treats "never opened while normal sockets work" as a refusal; the Worker has no relay-up state, so only the 429 close counts here.
    if (dl) ws.addEventListener('close', (e) => { if (e.code === 4429 || /429/.test(e.reason || '')) postMessage({ t: 'dlrefused' }); });
    return ws;
  }
  return new WebSocket(url);
};

// The router (CL-8 slice 3): the page sends the source of its LB_makeRouter ({t:'router'}) and its settings snapshot ({t:'rcfg'}: own relay base,
// sockets, multi-relay mode, relay health and cooldowns), and every WISP stream libcurl opens goes through it, same as LBTransport on the page.
// Its drop and failure signals go back as {t:'drop'} and {t:'fail'} (page: LB_router.noteDrop, markWispFailed).
let R = null, R2 = null, RSRC = null, C = {}, CD = new Map();
const rstat = { opens: 0 };
const rank = (urls, host) => { const now = Date.now(), H = C.health || {}; return (urls || []).filter((u) => !H[u] || H[u][0] !== false).filter((u) => { const c = CD.get(u + '|' + host); return !c || c <= now; }).sort((a, b) => ((H[a] && H[a][1]) ?? 5000) - ((H[b] && H[b][1]) ?? 5000)); };
function makeRouter(src, lib) {   // lib() = the libcurl whose WispWebSocket the router opens streams with
  const r = new Function(src)()({
    ownBase: () => C.ownBase, videoSock: () => C.videoSock, ownSockets: () => C.ownSockets, multiOn: () => C.multiOn, mode: () => C.mode,
    candidates: (h) => rank(C.pool, h), publicRoots: (h) => rank(C.pub, h),
    markFailed: (root, host) => { CD.set(root + '|' + host, Date.now() + 300000); postMessage({ t: 'fail', base: root, host }); },
    onDrop: (base) => postMessage({ t: 'drop', base }),
    get Socket() { return lib().wisp.WispWebSocket; },
  });
  lib().transport = class { constructor(url, protocols) { rstat.opens++; return r.open(url, protocols); } };
  return r;
}

// features.chromeMatch (EN-1): the BoringSSL engine, fetched and started here only when a session message carries `matched`. Own wasm instance
// and own router, like the page's LB_chromeMatch._boot. Emscripten reads `typeof window` once at load, so `window` is hidden while it loads.
let M = null, matchedBoot = null;
function bootMatched(m) {
  return matchedBoot = matchedBoot || (async () => {
    const src = await (await fetch(m.src)).text();
    const w = self.window; self.window = undefined;
    try { M = new Function(src + '\n;return libcurl;')(); } finally { self.window = w; }
    await M.load_wasm(m.wasm);
    R2 = makeRouter(RSRC, () => M);
  })();
}

const sessions = new Map(), jobs = new Map();
let booted = null;

async function pump(id, r) {
  const rd = r.body && r.body.getReader ? r.body.getReader() : null;
  let parts = [], size = 0, timer = 0;
  const flush = () => {
    clearTimeout(timer); timer = 0;
    if (!size) return;
    const out = new Uint8Array(size); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }   // a fresh buffer: libcurl's chunks may be views on the wasm heap, never transfer those
    parts = []; size = 0;
    postMessage({ t: 'chunk', id, buf: out.buffer }, [out.buffer]);
  };
  if (!rd) { const b = new Uint8Array(await r.arrayBuffer()); parts.push(b); size = b.length; flush(); return; }
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); size += value.length;
    if (size >= 65536) flush(); else if (!timer) timer = setTimeout(flush, 20);
  }
  flush();
}

onmessage = async (e) => {
  const m = e.data;
  if (m.t === 'ping') { postMessage({ t: 'pong' }); return; }
  if (m.t === 'token') { tok = m; return; }
  if (m.t === 'router') { try { RSRC = m.src; R = makeRouter(m.src, () => libcurl); } catch (err) { R = null; console.warn('[lb] worker router failed: ' + err.message); } return; }
  if (m.t === 'rcfg') { if (JSON.stringify(C.h3) !== JSON.stringify(m.cfg.h3)) { h3Off = false; if (!m.cfg.h3 && wt) wt.then((t) => t.close(), () => {}); } C = m.cfg; CD = new Map(C.cd); for (const r of [R, R2]) if (r) { r.pinned = C.pinned || null; if (m.reset) r.reset(); } return; }
  if (m.t === 'rdl') { if (R) { if (m.op === 'mark') R.dlMark(m.hp, m.kind); else R.dlUnmark(m.hp); } return; }
  if (m.t === 'rstat') { postMessage({ t: 'rstat', opens: rstat.opens, router: !!R }); return; }
  if (m.t === 'session') {
    try {
      if (!R) throw new Error('worker router missing');   // the page then uses the main thread
      let s;
      if (m.matched) {   // the same Chrome profile the page picked; a failure here is the page's cue to use the main-thread engine
        await bootMatched(m.matched);
        M.set_websocket(m.wisp);
        s = new M.HTTPSession(); s.set_profile(m.matched.curl);
      } else {
        booted = booted || libcurl.load_wasm();
        await booted;
        libcurl.set_websocket(m.wisp);
        s = new libcurl.HTTPSession();
      }
      if (m.conns) s.set_connections(m.conns, m.conns, 6);
      sessions.set(m.sid, s);
      postMessage({ t: 'ready', sid: m.sid });
    } catch (err) { postMessage({ t: 'ready', sid: m.sid, name: err.name, message: String(err && err.message || err) }); }
  } else if (m.t === 'conns') {
    const s = sessions.get(m.sid); if (s) s.set_connections(m.n, m.n, m.host);
  } else if (m.t === 'close') {
    const s = sessions.get(m.sid); sessions.delete(m.sid); if (s) try { s.close(); } catch (_) {}
  } else if (m.t === 'abort') {
    const j = jobs.get(m.id); if (j) j.abort();
  } else if (m.t === 'fetch') {
    const ac = new AbortController(); jobs.set(m.id, ac);
    try {
      const s = sessions.get(m.sid);
      if (!s) throw new Error('libcurl worker session closed');
      const r = await s.fetch(m.url, Object.assign({}, m.opts, { redirect: 'manual', signal: ac.signal }));
      postMessage({ t: 'head', id: m.id, status: r.status, headers: [...r.headers] });
      await pump(m.id, r);
      postMessage({ t: 'end', id: m.id });
    } catch (err) {
      postMessage({ t: 'err', id: m.id, name: err && err.name, message: String(err && err.message || err) });
    } finally { jobs.delete(m.id); }
  }
};
