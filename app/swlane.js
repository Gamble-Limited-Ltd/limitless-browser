/* Limitless Browser, fork of GUST by Nautilus Labs, GNU AGPLv3 (see LICENSE and NOTICE).
   features.swDoc (docs/1.2/SWCURL-DESIGN.md 3): page side of the service worker document lane. The frame document is stored in the Cache API
   under /~lb/doc/<appKey>.<docId> and served by /sw.js; every cross-origin request of that frame comes back here as a 'lbfetch' message and
   is fetched through the normal proxy path (LB_queueFetch: queue, cookies, cache, blocklist, relay, curl worker). Loaded after app/main.js. */
(function () {
  'use strict';
  const rnd = () => { const a = new Uint8Array(10); crypto.getRandomValues(a); return Array.from(a, (b) => (b % 36).toString(36)).join(''); };
  const KEY = rnd();
  const api = { key: KEY, state: 'idle', stats: { docs: 0, bounced: 0, errors: 0, blobFallback: 0, codePuts: 0 } };
  let starting = null;
  const ev = []; api.ev = ev; const lg = (m) => { ev.push(Math.round(performance.now()) + ' ' + m); }; api.log = lg;   // DIAG (cold-regress)
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;

  async function probe(reg) {
    const w = reg.active; if (!w) return false;
    return new Promise((ok) => { const ch = new MessageChannel(); const t = setTimeout(() => ok(false), 1500); ch.port1.onmessage = (e) => { clearTimeout(t); ok(!!(e.data && e.data.lane)); }; w.postMessage({ type: 'lane?' }, [ch.port2]); });
  }
  async function start() {
    const f = window.LB_features || {};
    if (f.swDoc !== true || f.sw === false || !sw || !window.caches || !/^https?:$/.test(location.protocol)) return (api.state = 'off', false);
    try {
      lg('start'); let reg = await sw.getRegistration(), cold = false;
      if (!reg) {
        // First visit: registering now starts the shell precache in the middle of the first page load (item gate 2026-12-19: cold shown +700 to
        // +1000 ms, firstBytes +440 ms). Wait for load plus the same delay as LB_swSync (a dev build precaches nothing, no wait); until the lane is
        // ready store() answers null at once and the page uses a blob: document.
        cold = true; api.state = 'cold';
        const stamped = window.LB_BUILD_SHA && window.LB_BUILD_SHA !== 'dev';
        if (stamped) {
          if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
          await new Promise((r) => setTimeout(r, window.LB_SW_DELAY != null ? window.LB_SW_DELAY : 8000));
        }
        lg('cold wait done'); reg = await sw.register(new URL('sw.js', location.href).href, { scope: new URL('./', location.href).pathname });
      }
      // a first install downloads the whole shell: nobody waits for it (store() skips a cold lane), so give it more than the 4 s of a warm start
      await Promise.race([sw.ready, new Promise((_, ko) => setTimeout(() => ko(new Error('sw not active')), cold ? 60000 : 4000))]);
      lg('sw.ready'); reg = (await sw.getRegistration()) || reg;
      api.state = (await probe(reg)) ? 'ready' : 'off'; lg('probe -> ' + api.state + ' active=' + (reg.active && reg.active.state));
      if (api.state === 'ready') sweep();
    } catch (_) { api.state = 'off'; }
    return api.state === 'ready';
  }
  api.start = () => starting || (starting = start());

  const JS_MAX = 150 * 1024 * 1024, JS_AGE = 30 * 864e5;
  async function sweepJs() {   // CL-6 B: oldest-used first until under the cap; nothing older than 30 days
    try {
      const c = await caches.open('lb-js'), all = [];
      for (const r of await c.keys()) { const h = await c.match(r); all.push({ r, t: Number(h.headers.get('x-lb-t') || 0), n: Number(h.headers.get('x-lb-n') || 0) }); }
      all.sort((a, b) => b.t - a.t);
      let sum = 0;
      for (const e of all) { sum += e.n; if (sum > JS_MAX || Date.now() - e.t > JS_AGE) await c.delete(e.r); }
    } catch (_) {}
  }
  async function sweep() {   // documents older than a day belong to tabs that are long gone
    if ((window.LB_features || {}).codeCache === true) sweepJs();
    try {
      const c = await caches.open('lb-docs');
      for (const r of await c.keys()) { const hit = await c.match(r); if (Date.now() - Number(hit.headers.get('x-lb-t') || 0) > 864e5) await c.delete(r); }
    } catch (_) {}
  }

  // The frame document for `html`: an absolute /~lb/doc/ URL, or null (not ready: the caller uses a blob: URL as before).
  async function store(body, type, worker) {
    if (api.state === 'idle') { await Promise.race([api.start(), new Promise((r) => setTimeout(r, 800))]); }   // 'cold' (first install pending) never waits
    if (api.state !== 'ready') { api.stats.blobFallback++; return null; }
    try {
      const path = '/~lb/doc/' + KEY + '.' + rnd();
      const headers = { 'content-type': type, 'x-lb-t': String(Date.now()) };
      if (worker) headers['x-lb-w'] = '1';   // sw.js serves a worker script to a worker request only, an HTML document to an iframe only
      await (await caches.open('lb-docs')).put(path, new Response(body, { headers }));
      api.stats.docs++; lg('put ' + path.slice(-8));
      return location.origin + path;
    } catch (_) { api.stats.blobFallback++; return null; }
  }
  api.put = (html) => store(html, 'text/html;charset=utf-8', false);
  api.putWorker = (buf) => store(buf, 'application/javascript', true);
  // CL-6 step B (features.codeCache, only with swDoc, which is what makes the lane ready): the rewritten script `bytes` under a stable
  // /~lb/js/<sha256 of bytes>.<8 hex of sha256(rwVer)>.js URL, so a changed script or rewriter gets a new URL. Returns the absolute URL, or null (blob as before).
  const hex = async (b) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), (x) => x.toString(16).padStart(2, '0')).join('');
  api.putJs = async function (bytes, ver) {
    if ((window.LB_features || {}).codeCache !== true || api.state !== 'ready' || !window.caches) return null;
    try {
      const path = '/~lb/js/' + (await hex(bytes)) + '.' + (await hex(new TextEncoder().encode(String(ver)))).slice(0, 8) + '.js';
      const c = await caches.open('lb-js'), hit = await c.match(path);
      if (!hit || Date.now() - Number(hit.headers.get('x-lb-t') || 0) > 864e5) {   // a hit older than a day is re-stamped so the sweep keeps it
        await c.put(path, new Response(bytes, { headers: { 'content-type': 'text/javascript', 'x-lb-t': String(Date.now()), 'x-lb-n': String(bytes.byteLength) } }));
        if (!hit) api.stats.codePuts++;
      }
      return location.origin + path;
    } catch (_) { return null; }
  };
  api.isDoc = (u) => typeof u === 'string' && u.indexOf('/~lb/doc/') >= 0;
  api.drop = function (u) {
    if (!api.isDoc(u) || !window.caches) return;
    try { const p = new URL(u, location.href).pathname; caches.open('lb-docs').then((c) => c.delete(p)).catch(() => {}); } catch (_) {}
  };

  async function bounce(d, port) {
    try {
      const o = { method: d.method, headers: Object.fromEntries(d.headers || []) };
      if (d.body && d.body.byteLength) o.body = d.body;
      const r = await window.LB_queueFetch(d.url, o);
      api.stats.bounced++;
      if (r.skipped) { port.postMessage({ status: 200, headers: [['content-type', 'text/plain']], body: new ArrayBuffer(0) }); return; }
      let buf = r.buf.slice(0);
      const mime = String(r.mime || '');
      // A script the browser loads itself skips go()'s rewrite stage: run the same location rewrite here (module and classic alike).
      if ((d.dest === 'script' || /javascript|ecmascript/i.test(mime)) && r.status === 200 && window.LB_rewrite && buf.byteLength) {
        try { buf = new TextEncoder().encode(await window.LB_rewrite.async(new TextDecoder().decode(buf))).buffer; } catch (_) {}
      }
      port.postMessage({ status: r.status, headers: Object.entries(r.headers || {}), body: buf }, [buf]);
    } catch (e) {
      api.stats.errors++;
      port.postMessage({ err: { name: e && e.name, message: String(e && e.message || e) } });
    }
  }
  if (sw) sw.addEventListener('message', (ev) => {
    const d = ev.data, port = ev.ports && ev.ports[0];
    if (!d || !port) return;
    if (d.type === 'lbwho') port.postMessage({ mine: d.key === KEY });
    else if (d.type === 'lbfetch') bounce(d, port);
  });

  window.LB_swDoc = api;
  if (window.LB_featuresReady) window.LB_featuresReady.then(() => { if ((window.LB_features || {}).swDoc === true) api.start(); });
})();
