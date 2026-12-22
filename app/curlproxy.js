/* Limitless Browser, fork of GUST by Nautilus Labs, GNU AGPLv3 (see LICENSE and NOTICE).
   features.curlWorker (docs/1.2/SWCURL-DESIGN.md 2): main-thread side of app/curl-worker.js. A session made here looks like a libcurl.js
   HTTPSession to the rest of the app: fetch(url, opts) -> Promise<{status, headers, body, arrayBuffer()}>, set_connections(), close(),
   active_requests. The queue, deadlines, speed cap, cookies and cache stay in app/main.js; they only see these promises.
   window.LB_CurlWorker.hooks.drop(base) / .fail(base, host) are set by main.js (router epoch and relay cooldown). */
(function () {
  'use strict';
  let worker = null, workerFail = null, tok = null, nextId = 0, nextSid = 0, routerSent = false;
  let rstat = null;
  const jobs = new Map(), waiting = new Map();   // id -> job, sid -> {ok, ko}
  const api = { hooks: {}, stats: { created: 0, fetches: 0 }, restarts: 0 };
  // features.stallRescue: a dead or silent Worker is replaced once per 5 minutes instead of being given up for good.
  const rescue = () => !!(window.LB_features && window.LB_features.stallRescue === true);
  let restartAt = -Infinity, downUntil = 0, watch = 0, quiet = 0;

  function die(message) {
    const err = new Error('libcurl worker failed: ' + message);
    try { worker.terminate(); } catch (_) {}
    worker = null; routerSent = false; clearInterval(watch); watch = 0;
    if (rescue()) {
      err.lbWorkerDead = true; api.restarts++;
      if (Date.now() - restartAt >= 300000) restartAt = Date.now(); else downUntil = restartAt + 300000;
    } else workerFail = err;
    console.warn('[lb] ' + err.message + (workerFail || Date.now() < downUntil ? ': new sessions use the main thread' : ': a new Worker starts with the next session'));
    for (const j of [...jobs.values()]) { j.ko(err); j.done(); }
    for (const w of [...waiting.values()]) w.ko(err);
    waiting.clear();
  }

  // Open requests and not one message for `ping` ms: ask. No answer within `pong` ms: the Worker is wedged. Counted in timer ticks, so a
  // device that slept does not look like a silent Worker.
  function watchdog() {
    if (watch || !rescue()) return;
    const d = window.LB_deadlines, tick = d.ping / 8;
    quiet = 0;
    watch = setInterval(() => {
      if (!worker || !jobs.size) { clearInterval(watch); watch = 0; return; }
      if (++quiet === 8) send({ t: 'ping' });
      else if (quiet >= 8 + Math.ceil(d.pong / tick)) die('no answer');
    }, tick);
  }

  function rebuild(name, message) {
    const e = name === 'AbortError' ? new DOMException(message || 'Aborted', 'AbortError') : new Error(message);
    if (name && name !== 'Error' && name !== 'AbortError') { try { e.name = name; } catch (_) {} }
    return e;
  }

  function onMessage(ev) {
    const m = ev.data;
    quiet = 0;
    if (m.t === 'ready') { const w = waiting.get(m.sid); waiting.delete(m.sid); if (w) (m.message ? w.ko(rebuild(m.name, m.message)) : w.ok()); return; }
    if (m.t === 'drop') { try { api.hooks.drop && api.hooks.drop(m.base); } catch (_) {} return; }
    if (m.t === 'h3') { try { api.hooks.h3 && api.hooks.h3(m); } catch (_) {} return; }
    if (m.t === 'dlrefused') { window.LB_dlRefusedAt = Date.now(); return; }
    if (m.t === 'fail') { try { api.hooks.fail && api.hooks.fail(m.base, m.host); } catch (_) {} return; }
    if (m.t === 'rstat') { const r = rstat; rstat = null; if (r) r(m); return; }
    const j = jobs.get(m.id);
    if (!j) return;
    if (m.t === 'head') {
      j.headed = true;
      const body = new ReadableStream({ start(c) { j.ctl = c; }, cancel() { send({ t: 'abort', id: m.id }); } });
      const res = {
        status: m.status, ok: m.status >= 200 && m.status < 300, statusText: '', headers: new Headers(m.headers), body,
        arrayBuffer() { return new Response(body).arrayBuffer(); },
        text() { return new Response(body).text(); },
        json() { return new Response(body).json(); },
      };
      j.ok(res);
    } else if (m.t === 'chunk') { if (j.ctl) try { j.ctl.enqueue(new Uint8Array(m.buf)); } catch (_) {} }
    else if (m.t === 'end') { if (j.ctl) try { j.ctl.close(); } catch (_) {} j.done(); }
    else if (m.t === 'err') {
      const e = rebuild(m.name, m.message);
      if (j.headed) { if (j.ctl) try { j.ctl.error(e); } catch (_) {} } else j.ko(e);
      j.done();
    }
  }

  function send(msg) { if (worker) worker.postMessage(msg); }

  function start() {
    if (worker) return worker;
    if (workerFail) throw workerFail;
    if (Date.now() < downUntil) throw new Error('libcurl worker is down');
    if (typeof Worker === 'undefined') throw (workerFail = new Error('no Worker'));
    // The script URL comes from the main script's own src, so a built tree (app/<sha>/) and the source tree both resolve.
    const me = document.querySelector('script[src*="curlproxy.js"]');
    const base = me ? me.src.replace(/curlproxy\.js[^/]*$/, '') : new URL('app/', document.baseURI).href;
    const glue = new URL('vendor/libcurl/0.7.5/libcurl-glue.js?c=2', document.baseURI).href;
    const wasm = new URL('vendor/libcurl/0.7.5/libcurl.wasm', document.baseURI).href;
    try {
      worker = new Worker(base + 'curl-worker.js?g=' + encodeURIComponent(glue) + '&w=' + encodeURIComponent(wasm));
    } catch (e) { throw (workerFail = e); }
    worker.onmessage = onMessage;
    worker.onerror = (e) => die((e && e.message) || 'error');   // a dead worker fails every job; see die() for what comes next
    return worker;
  }

  class Session {
    constructor(sid, w) { this.sid = sid; this.w = w; this.n = 0; this.closed = false; }
    get active_requests() { return this.n; }
    set_connections(a, b, host) { send({ t: 'conns', sid: this.sid, n: Math.max(a, b), host }); }
    close() { if (this.closed) return; this.closed = true; send({ t: 'close', sid: this.sid }); }
    fetch(url, opts) {
      opts = opts || {};
      const signal = opts.signal;
      if (signal && signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
      if (rescue() && this.w !== worker) return Promise.reject(Object.assign(new Error('libcurl worker failed: restarted'), { lbWorkerDead: true }));
      const id = ++nextId;
      api.stats.fetches++;
      this.n++;
      return new Promise((ok, ko) => {
        let off = null;
        const done = () => { if (jobs.delete(id)) this.n--; if (off) off(); };
        jobs.set(id, { ok, ko, done, headed: false, ctl: null });
        if (signal) {
          const ab = () => { send({ t: 'abort', id }); const j = jobs.get(id); if (!j) return; const e = new DOMException('Aborted', 'AbortError'); if (j.headed) { if (j.ctl) try { j.ctl.error(e); } catch (_) {} } else j.ko(e); j.done(); };
          signal.addEventListener('abort', ab, { once: true }); off = () => signal.removeEventListener('abort', ab);
        }
        const o = { method: opts.method, headers: opts.headers instanceof Headers ? Object.fromEntries(opts.headers) : opts.headers, body: opts.body };
        send({ t: 'fetch', id, sid: this.sid, url, opts: o });
        watchdog();
      });
    }
  }

  // Resolves with a session bound to `wisp`, or rejects (no Worker, worker script failed, wasm failed): the caller then uses the main thread.
  // `matched` = {src, wasm, curl} (features.chromeMatch, EN-1): the Worker starts the BoringSSL engine from src/wasm with that profile instead of the old one. `router` = {src, cfg}: the page's LB_makeRouter source (sent once per Worker) and its settings snapshot (CL-8 slice 3, the router runs in the Worker).
  api.session = async function (wisp, conns, router, matched) {
    const w = start();
    if (tok) w.postMessage(tok);
    if (router) { if (!routerSent) { routerSent = true; w.postMessage({ t: 'router', src: router.src }); } w.postMessage({ t: 'rcfg', cfg: router.cfg }); }
    const sid = ++nextSid;
    const ready = new Promise((ok, ko) => waiting.set(sid, { ok, ko }));
    const timer = setTimeout(() => { const x = waiting.get(sid); if (x) { waiting.delete(sid); x.ko(new Error('libcurl worker start timed out')); } }, rescue() ? 12000 : 30000);
    w.postMessage({ t: 'session', sid, wisp, conns, matched });
    try { await ready; } finally { clearTimeout(timer); }
    api.stats.created++;
    return new Session(sid, w);
  };
  // The page's relay token (own = our relay base, t = LB_relayTok.cur): the Worker opens our relay sockets with `lb.v1, lbt.<token>`.
  // Sent at session start and again on every renewal (LB_relayTok.get); a Worker that is not running yet gets it with its first session.
  api.token = function (own, t) { if (!t) return; tok = { t: 'token', own, url: t.url, token: t.token, exp: t.at + t.ttl * 1000 }; if (worker) worker.postMessage(tok); };
  // Router settings or relay health changed on the page (reset: forget the per-site sticky relays); download marks of LB_dl.
  api.sync = function (cfg, reset) { if (worker && routerSent) worker.postMessage({ t: 'rcfg', cfg, reset: !!reset }); };
  api.dl = function (op, hp, kind) { if (worker && routerSent) worker.postMessage({ t: 'rdl', op, hp, kind }); };
  api.routerStats = () => new Promise((ok) => { if (!worker) return ok(null); rstat = ok; worker.postMessage({ t: 'rstat' }); });
  api._kill = () => { if (worker) worker.dispatchEvent(new ErrorEvent('error', { message: 'killed' })); };   // test hook: same path as a dying Worker
  api.open = () => jobs.size;   // MS-2 bench diagnostics: requests still waiting on the Worker
  api.available = () => !workerFail && Date.now() >= downUntil && typeof Worker !== 'undefined';
  window.LB_CurlWorker = api;
})();
