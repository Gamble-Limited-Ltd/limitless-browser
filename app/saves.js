// SY-3 cloud game saves (docs/2.0/specs/14-sync-and-saves.md; features.cloudSaves). Loaded by app/main.js only for a member
// With features.isolate the site's IndexedDB is on its view host (env.iso().data) and its localStorage is all in pageLS.
// while the gate's switch is on. A proxied site's data is in this origin under `_s_<site origin>_` (localStorage and IndexedDB),
// and in the app's frame mirror (pageLS) for framed sites. A save from the server is untrusted: it is validated whole and can
// only ever be written back under those same prefixes. Cloud data never replaces device data without a question, unless the
// device has none for that game. Nothing is uploaded before the member says yes for that site (here, or on the device whose
// save is in the cloud), and no question is put up while a game has the keyboard.
window.LBSaves = function (env) {
    'use strict';
    const KEY = 'limitless:cloudsaves:v1', EVERY = 300000, LATER = 7 * 86400000, MAX_GZ = 5 * 1024 * 1024, MAX_RAW = 40 * 1024 * 1024;
    // Never backed up and never overwritten: sign-in, session and bot-check data, then analytics noise (it changes on every visit).
    const SECRET_KEY = /token|auth|session|passw|secret|credential|jwt|bearer|csrf|xsrf|oauth|(^|[^a-z])sso|(^|[_.-])sid($|[_.-])|log[_-]?in|logged|sign[_-]?in|user[_-]?profile|account|firebase|msal|cognito|okta|supabase|refresh|cookie|captcha|datadome|incap_|aws-waf|^cf[_-]|^_px|device[_-]?id/i;
    const NOISE_KEY = /^(_ga|_gcl|_gid|_fbp|_hj|_pk_|_tt_|_uet|_scid|_czy|__recurly|__gads|__gpi|ajs_|amplitude|mp_|ph_|optimizely|sentry|snowplow|intercom|hubspot|ab\.storage|google_|goog_|FCNEC|splitTool|searchClicked|cmg_lpg|web2app_|lscache)/;
    const SECRET_VALUE = /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.|"(access|refresh|id|auth|session)[_-]?token"|"(password|jwt|session_?id)"\s*:/i;
    const SKIP_DB = /cache|firebase|workbox|auth|token|session|sentry|^ot-/i;
    const skipKey = (k) => SECRET_KEY.test(k) || NOISE_KEY.test(k);
    const secret = (v, depth = 0) => {
        if (typeof v === 'string') return SECRET_VALUE.test(v);
        if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || depth > 6) return false;
        return Object.keys(v).some((k) => /^((access|refresh|id|auth|session)[_-]?token|password|jwt)$/i.test(k) || secret(v[k], depth + 1));
    };
    const skipRecord = (key, value) => (typeof key === 'string' && skipKey(key)) || secret(value);

    const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    const json = (s) => { try { return JSON.parse(s); } catch (_) { return undefined; } };
    // yes, off, later (when "Not now" was said) and cut (a restore that did not finish) are the member's choices and marks.
    const state = () => { const s = json(env.ls.getItem(KEY) || 'null'); return Object.assign({ who: null, yes: {}, off: {}, later: {}, seen: {}, base: {}, held: {}, cut: {} }, obj(s) ? s : {}); };
    const save = (fn) => { const s = state(); fn(s); env.ls.setItem(KEY, JSON.stringify(s)); return s; };
    const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
    const devId = () => state().dev || save((s) => { const sync = json(env.ls.getItem('limitless:sync:v1') || 'null'); s.dev = (sync && sync.dev) || newId(); }).dev;

    const seq = {};
    let refreshed = 0, allowed = false, gone = false, me = null, cloud = {}, maxGame = MAX_GZ, started = false, chain = Promise.resolve(), lastGame = false;
    const asked = {}, noted = {};
    // One at a time, across windows too: a second window must not read a game while this one is half way through a restore.
    const queue = (fn) => { const p = chain.then(() => (navigator.locks ? navigator.locks.request('lb-saves', () => fn()) : fn())); chain = p.catch(() => {}); return p; };
    const breathe = () => new Promise((r) => setTimeout(r));
    const idle = (fn) => (window.requestIdleCallback || ((f) => setTimeout(f, 100)))(fn, { timeout: 5000 });

    // ----- which games -----
    let hosts = [];
    const hostsReady = fetch('game-hosts.json', { cache: 'force-cache' }).then((r) => r.json()).then((j) => { hosts = (j.hosts || []).map((h) => String(h).toLowerCase()); }).catch(() => {});
    const under = (host, d) => host === d || host.endsWith('.' + d);
    const hostOf = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : ''; } catch (_) { return ''; } };
    const eligible = () => { const s = state(); return [...new Set([...hosts, ...Object.keys({ ...s.yes, ...s.off }).filter((k) => k.includes('.')), ...Object.keys(cloud)])]; };
    // What the member says yes to. Listed hosts of one family are one site: Poki's games keep their data on poki-gdn.com.
    const site = (d) => (hosts.includes(d) ? d.split('.')[0].split('-')[0] : d);
    const siteName = (k) => hosts.find((h) => site(h) === k) || k;
    const isOn = (k, s = state()) => !s.off[k] && (!!s.yes[k] || Object.keys(cloud).some((d) => site(d) === k));
    // The domains of the game on this host.
    const group = (host) => {
        if (!host) return [];
        const listed = hosts.find((h) => under(host, h));
        return eligible().filter((d) => (listed ? hosts.includes(d) && site(d) === site(listed) : under(host, d)));
    };
    const domainFor = (host) => eligible().find((d) => under(host, d)) || host.replace(/^www\./, '');
    // features.isolate with a host per site (saves are off with one shared host)
    const iso = () => (env.iso && env.iso()) || null;
    const near = (url, d) => { const h = new URL(url).hostname; return under(h, d) || under(d, h); };
    const originIn = (origin, d) => { try { const u = new URL(origin); return u.origin === origin && under(u.hostname, d); } catch (_) { return false; } };

    // ----- structured values to and from JSON -----
    const b64 = async (bytes) => {
        const out = [];
        for (let i = 0; i < bytes.length; i += 0x6000) {
            out.push(btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x6000))));
            if (i && i % 0x60000 === 0) await breathe();
        }
        return out.join('');
    };
    const unb64 = (s) => { const bin = atob(s), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
    const VIEWS = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array, DataView };
    const tooLarge = () => Object.assign(new Error('too_large'), { code: 'too_large' });
    function encoder() {
        let raw = 0, last = performance.now();
        const up = new Set();
        const count = (n) => { if ((raw += n) > MAX_RAW) throw tooLarge(); };
        return async function enc(v) {
            if (performance.now() - last > 8) { await breathe(); last = performance.now(); }
            if (v === null || typeof v === 'boolean') return v;
            if (typeof v === 'string') { count(v.length); return v; }
            if (typeof v === 'number') { count(8); return Number.isFinite(v) && !Object.is(v, -0) ? v : { $: 'n', v: Object.is(v, -0) ? '-0' : String(v) }; }
            if (v === undefined) return { $: 'u' };
            if (typeof v === 'bigint') return { $: 'i', v: String(v) };
            if (v instanceof Date) return { $: 'd', v: v.getTime() };
            if (v instanceof ArrayBuffer) { count(v.byteLength); return { $: 'a', v: await b64(new Uint8Array(v)) }; }
            if (ArrayBuffer.isView(v)) { count(v.byteLength); return { $: 't', c: v.constructor.name, v: await b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }; }
            if (v instanceof Blob) { count(v.size); return { $: 'b', t: v.type, v: await b64(new Uint8Array(await v.arrayBuffer())) }; }
            if (up.has(v)) throw new Error('cycle');
            up.add(v);
            let out;
            if (Array.isArray(v)) { out = []; for (const x of v) out.push(await enc(x)); }
            else if (v instanceof Map || v instanceof Set) { out = { $: v instanceof Map ? 'm' : 's', v: [] }; for (const x of v) out.v.push(await enc(x)); }
            else {
                const p = Object.getPrototypeOf(v);
                if (p !== null && Object.getPrototypeOf(p) !== null) throw new Error('unsupported');
                const e = [];
                for (const k of Object.keys(v)) { count(k.length); e.push([k, await enc(v[k])]); }
                out = Object.prototype.hasOwnProperty.call(v, '$') ? { $: 'o', v: e } : Object.fromEntries(e);
            }
            up.delete(v);
            return out;
        };
    }
    function dec(v) {
        if (v === null || typeof v !== 'object') return v;
        if (Array.isArray(v)) return v.map(dec);
        if (!Object.prototype.hasOwnProperty.call(v, '$')) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]));
        switch (v.$) {
            case 'n': return Number(v.v);
            case 'u': return undefined;
            case 'i': return BigInt(v.v);
            case 'd': return new Date(v.v);
            case 'a': return unb64(v.v).buffer;
            case 't': if (!Object.prototype.hasOwnProperty.call(VIEWS, v.c)) break; return new VIEWS[v.c](unb64(v.v).buffer);
            case 'b': return new Blob([unb64(v.v)], { type: String(v.t) });
            case 'm': return new Map(v.v.map(dec));
            case 's': return new Set(v.v.map(dec));
            case 'o': return Object.fromEntries(v.v.map(([k, x]) => [k, dec(x)]));
        }
        throw new Error('bad_value');
    }

    // ----- IndexedDB -----
    const wait = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
    const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error || new Error('aborted')); });
    const openDb = (name, version, upgrade) => new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('blocked')), 5000);
        const req = version ? indexedDB.open(name, version) : indexedDB.open(name);
        req.onupgradeneeded = () => { if (upgrade) upgrade(req.result); else req.transaction.abort(); };   // no upgrade given: it did not exist
        req.onsuccess = () => { clearTimeout(t); req.result.onversionchange = () => req.result.close(); res(req.result); };
        req.onerror = (e) => { e.preventDefault(); clearTimeout(t); rej(req.error); };
    });
    const dbNames = async () => (indexedDB.databases ? (await indexedDB.databases()).map((x) => x.name).filter(Boolean) : []);
    // A raw database (window.LB_idbRead, or the view shell's) as it goes into a save.
    async function encodeDb(db, n, enc) {
        const s = [];
        let records = 0;
        for (const g of db.s) {   // stores and indexes arrive in name order, as IndexedDB lists them
            const r = [];
            if (g.r.length > 100000) throw tooLarge();
            if (!skipKey(g.n)) for (const [k, v] of g.r) if (!skipRecord(k, v)) r.push([await enc(k), await enc(v)]);
            records += r.length;
            s.push({ n: g.n, kp: g.kp, ai: g.ai, ix: g.ix, r });
        }
        return records ? { n, ver: db.ver, s } : null;
    }

    // ----- snapshot of one game: null when the device has nothing for it -----
    const PREFIXED = /^_s_(https?:\/\/[^/]+?)_([\s\S]*)$/;
    const prefixed = (name, d) => { const m = PREFIXED.exec(name); return m && originIn(m[1], d) ? m : null; };
    async function capture(d) {
        const enc = encoder(), origins = {};
        const at = (o) => origins[o] || (origins[o] = { ls: {}, fr: {}, db: [] });
        let chars = 0;
        const put = (o, where, k, v) => { if (skipKey(k) || secret(v)) return; if ((chars += k.length + v.length) > MAX_RAW) throw tooLarge(); at(o)[where][k] = v; };
        const view = iso();
        for (const key of Object.keys(localStorage).sort()) { const m = prefixed(key, d); if (m) { if (view) env.siteLS(m[1]); else put(m[1], 'ls', m[2], localStorage.getItem(key)); } }
        // isolated, pageLS is the site's localStorage itself: saved as 'ls', so that a device without isolation restores it as that
        for (const [o, kv] of Object.entries(env.pageLS())) if (originIn(o, d)) for (const k of Object.keys(kv).sort()) put(o, view ? 'ls' : 'fr', k, String(kv[k]));
        const read = async (names, raw) => {
            for (const name of names.sort()) {
                const m = prefixed(name, d);
                if (!m || SKIP_DB.test(m[2])) continue;
                const got = await encodeDb(await raw(name), m[2], enc);
                if (got) at(m[1]).db.push(got);
            }
        };
        if (!view) await read(await dbNames(), window.LB_idbRead);
        else for (const url of await view.sites()) if (near(url, d)) await view.data(url, async (call) => read(await call({ op: 'list' }), (name) => call({ op: 'read', name })));
        const o = Object.keys(origins).sort().map((k) => [k, origins[k]]);
        if (!o.length) return null;
        const text = JSON.stringify({ v: 1, o });
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');
        return { text, hash };
    }
    // Chromium compresses each chunk on this thread, so the save goes in small pieces with a breath between them.
    async function gzip(text) {
        const bytes = new TextEncoder().encode(text);
        let i = 0;
        const src = new ReadableStream({ async pull(c) { await breathe(); c.enqueue(bytes.subarray(i, i += 0x8000)); if (i >= bytes.length) c.close(); } });
        return new Uint8Array(await new Response(src.pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    }
    async function gunzip(res) {
        const reader = res.body.pipeThrough(new DecompressionStream('gzip')).getReader(), parts = [];
        for (let size = 0; ;) {
            const { done: end, value } = await reader.read();
            if (end) return new Blob(parts).text();
            if ((size += value.length) > MAX_RAW * 2) { reader.cancel(); throw tooLarge(); }
            parts.push(value);
        }
    }

    // Throws before anything is written when any part is not exactly what capture() makes for this domain.
    function parse(text, d) {
        const bad = () => { throw new Error('bad_save'); };
        const strings = (v) => (obj(v) && Object.values(v).every((x) => typeof x === 'string') ? Object.entries(v).filter(([k, x]) => !skipKey(k) && !secret(x)) : bad());
        const path = (v) => v === null || typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
        const j = JSON.parse(text);
        if (!obj(j) || j.v !== 1 || !Array.isArray(j.o) || j.o.length > 100) bad();
        return j.o.map((pair) => {
            const [origin, x] = Array.isArray(pair) ? pair : bad();
            if (typeof origin !== 'string' || !originIn(origin, d) || !obj(x) || !Array.isArray(x.db)) bad();
            const db = x.db.map((b) => {
                if (!obj(b) || typeof b.n !== 'string' || b.n.length > 200 || SKIP_DB.test(b.n) || !Number.isSafeInteger(b.ver) || b.ver < 1 || !Array.isArray(b.s)) bad();
                return { n: b.n, ver: b.ver, s: b.s.map((s) => {
                    if (!obj(s) || typeof s.n !== 'string' || !path(s.kp) || !Array.isArray(s.ix) || !Array.isArray(s.r)) bad();
                    const ix = s.ix.map((i) => (obj(i) && typeof i.n === 'string' && i.kp !== null && path(i.kp) ? i : bad()));
                    return { n: s.n, kp: s.kp, ai: s.ai === true, ix, r: s.r.map((r) => (Array.isArray(r) && r.length === 2 ? [dec(r[0]), dec(r[1])] : bad())).filter(([k, v]) => !skipRecord(k, v)) };
                }) };
            });
            return { origin, ls: strings(x.ls), fr: strings(x.fr), db };
        });
    }
    const sameShape = (db, want) => db.version === want.ver && want.s.every((s) => db.objectStoreNames.contains(s.n) && (() => {
        const st = db.transaction(s.n).objectStore(s.n);
        return JSON.stringify(st.keyPath) === JSON.stringify(s.kp) && st.autoIncrement === s.ai;
    })());
    const sameRaw = (db, want) => db.ver === want.ver && want.s.every((s) => db.s.some((x) => x.n === s.n && x.ai === s.ai && JSON.stringify(x.kp) === JSON.stringify(s.kp)));
    // Spec: restore without asking only when the database versions on the device match.
    async function clash(snap) {
        const view = iso();
        if (view) {
            for (const x of snap) if (x.db.length && await view.data(x.origin, async (call) => {
                const have = new Set(await call({ op: 'list' }));
                for (const b of x.db) { const name = '_s_' + x.origin + '_' + b.n; if (have.has(name) && !sameRaw(await call({ op: 'read', name }), b)) return true; }
                return false;
            })) return true;
            return false;
        }
        const have = new Set(await dbNames());
        for (const x of snap) for (const b of x.db) {
            const name = '_s_' + x.origin + '_' + b.n;
            if (!have.has(name)) continue;
            const db = await openDb(name), ok = sameShape(db, b);
            db.close();
            if (!ok) return true;
        }
        return false;
    }
    async function writeDb(name, want) {
        if ((await dbNames()).includes(name)) {
            const db = await openDb(name), ok = sameShape(db, want);
            db.close();
            if (!ok) await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(name), t = setTimeout(() => rej(new Error('blocked')), 5000); r.onsuccess = () => { clearTimeout(t); res(); }; r.onerror = () => { clearTimeout(t); rej(r.error); }; });
        }
        const db = await openDb(name, want.ver, (made) => {
            for (const s of want.s) {
                const st = made.createObjectStore(s.n, { keyPath: s.kp, autoIncrement: s.ai });
                for (const i of s.ix) st.createIndex(i.n, i.kp, { unique: !!i.u, multiEntry: !!i.m });
            }
        });
        try {
            if (!want.s.length) return;
            const tx = db.transaction(want.s.map((s) => s.n), 'readwrite'), ended = done(tx);
            for (const s of want.s) {
                const st = tx.objectStore(s.n);
                if (skipKey(s.n)) continue;
                // Sign-in records stay as they are on this device; everything else is replaced.
                const cur = st.openCursor();
                cur.onsuccess = () => {
                    const c = cur.result;
                    if (c) { if (!skipRecord(c.primaryKey, c.value)) c.delete(); c.continue(); return; }
                    for (const [k, v] of s.r) { if (s.kp === null) st.put(v, k); else st.put(v); }
                };
            }
            await ended;
        } finally { db.close(); }
    }
    // writeDb() on a view host: the shell replaces stores whole, so what must stay on this device is read first and goes back in.
    async function writeViewDb(call, have, name, want) {
        const cur = have.has(name) ? await call({ op: 'read', name }) : null, same = !!cur && sameRaw(cur, want);
        const s = !same ? want.s : want.s.map((w) => {
            const kept = cur.s.find((x) => x.n === w.n).r.filter(([k, v]) => skipKey(w.n) || skipRecord(k, v));
            return { ...w, r: skipKey(w.n) ? kept : [...kept, ...w.r] };
        });
        await call({ op: 'write', mode: same ? 'into' : cur ? 'drop' : 'new', name, db: { ver: want.ver, s } });
    }
    async function writeView(view, snap) {
        for (const x of snap) if (x.db.length) await view.data(x.origin, async (call) => {
            const have = new Set(await call({ op: 'list' }));
            for (const b of x.db) await writeViewDb(call, have, '_s_' + x.origin + '_' + b.n, b);
        });
        const next = {};
        for (const x of snap) {
            const kept = Object.entries(env.siteLS(x.origin)).filter(([k, v]) => skipKey(k) || secret(v));
            next[x.origin] = Object.fromEntries([...kept, ...x.fr, ...x.ls]);   // {} stays: an absent entry would bring the old copy back
        }
        env.writePageLS(next);
    }
    async function write(d, snap) {
        const view = iso();
        if (view) return writeView(view, snap);
        for (const x of snap) for (const b of x.db) await writeDb('_s_' + x.origin + '_' + b.n, b);
        const undo = [], put = (k, v) => { undo.push([k, localStorage.getItem(k)]); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); };
        try {
            for (const x of snap) {
                const p = '_s_' + x.origin + '_';
                for (const key of Object.keys(localStorage)) if (key.startsWith(p) && !skipKey(key.slice(p.length)) && !secret(localStorage.getItem(key))) put(key, null);
                for (const [k, v] of x.ls) put(p + k, v);
            }
            const frames = env.pageLS(), next = {};
            for (const x of snap) {
                const kept = Object.entries(frames[x.origin] || {}).filter(([k, v]) => skipKey(k) || secret(v));
                const all = Object.fromEntries([...kept, ...x.fr]);
                next[x.origin] = Object.keys(all).length ? all : null;
            }
            env.writePageLS(next);
        } catch (e) {   // device storage full: put the old progress back
            for (const [k, v] of undo.reverse()) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
            throw e;
        }
    }

    // ----- server -----
    async function api(method, path, head = {}, body) {
        const r = await fetch('/_lb/saves' + path, { method, credentials: 'same-origin', cache: 'no-store', headers: head, body, signal: AbortSignal.timeout(20000) });
        if (r.ok) return r;
        if (r.status === 404 && path === '') gone = true;
        const j = await r.json().catch(() => ({}));
        throw Object.assign(new Error('saves ' + r.status), { status: r.status, code: j.error });
    }
    async function refresh() {
        const j = await (await api('GET', '')).json();
        const next = {};
        for (const s of j.saves || []) if (typeof s.domain === 'string') (next[s.domain] || (next[s.domain] = [])).push(s);
        cloud = next; maxGame = j.maxGameBytes || MAX_GZ; refreshed = Date.now();
    }
    const download = async (d, entry) => parse(await gunzip(await api('GET', '/data', { 'x-save-domain': d, 'x-save-slot': String(entry.slot) })), d);

    // ----- messages -----
    const css = document.createElement('style');
    css.textContent = '.lb-save-bar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:10050;display:flex;flex-wrap:wrap;gap:8px;align-items:center;max-width:min(640px,calc(100vw - 24px));padding:12px 14px;background:var(--bg1,var(--bg0));color:var(--tx);border:1px solid var(--ac);border-radius:14px;box-shadow:0 8px 28px rgba(0,0,0,.35);font-size:14px}'
        + '.lb-save-bar span{flex:1 1 220px}.lb-save-bar button{font:inherit;color:var(--tx);background:var(--bg0);border:1px solid var(--ac);border-radius:999px;padding:6px 14px;cursor:pointer}';
    document.head.appendChild(css);
    let bar = null, barTimer = 0;
    const closeBar = () => { clearTimeout(barTimer); if (bar) bar.remove(); bar = null; };
    function say(text, buttons) {
        if (!buttons && bar && bar.dataset.ask) return;   // a notice never covers an open question
        closeBar();
        bar = document.createElement('div'); bar.className = 'lb-save-bar'; bar.id = 'lbSaveBar';
        bar.setAttribute('role', buttons ? 'alertdialog' : 'status'); bar.setAttribute('aria-label', text);
        const s = document.createElement('span'); s.textContent = text; bar.appendChild(s);
        for (const [id, label, fn] of buttons || []) {
            const b = document.createElement('button'); b.type = 'button'; b.id = id; b.textContent = label;
            b.onclick = () => { closeBar(); fn(); };
            bar.appendChild(b);
        }
        if (buttons) bar.dataset.ask = '1'; else barTimer = setTimeout(closeBar, 8000);
        document.body.appendChild(bar);
    }
    // A question waits for a natural pause and gets out of the way while a game has the keyboard, the pointer or the screen.
    let pending = null, pauseTimer = 0;
    const busy = () => document.visibilityState !== 'visible' || !!document.fullscreenElement || !!document.pointerLockElement || (document.activeElement === env.frame && onGame());
    function settle() {
        const shown = bar && bar.dataset.ask;
        if (!pending) { clearInterval(pauseTimer); pauseTimer = 0; return; }
        if (busy()) { if (shown) closeBar(); }
        else if (!shown) say(pending.text, pending.buttons.map(([id, label, fn]) => [id, label, () => { pending = null; fn(); }]));
    }
    function askLater(q) {
        if (pending && !pending.first && q.first) return;   // "which progress?" comes before "back it up?"
        if (bar && bar.dataset.ask) closeBar();
        pending = q;
        if (!pauseTimer) pauseTimer = setInterval(settle, 1000);
        settle();
    }
    const dropQuestion = () => { if (pending && !pending.first) delete asked[pending.d]; pending = null; closeBar(); };
    const once = (key, text) => { if (!noted[key]) { noted[key] = 1; say(text); } };
    const when = (e) => (e.device || 'another device') + ', ' + new Date(e.createdAt).toLocaleString();

    // ----- the rules -----
    // Writes a save into the site's storage. The page on screen is unloaded first, so the running game cannot write over it.
    // `nav.on`: a navigation is waiting for this and loads the page itself.
    async function apply(d, snap, nav) {
        const on = group(hostOf(env.url())).includes(d) && env.visiblePage();
        if (on) env.blank();
        try { await write(d, snap); } finally { if (on && !(nav && nav.on)) env.reload(); }
    }
    async function push(d, snap, base) {
        if (!(await fresh())) return false;
        const gz = await gzip(snap.text);
        if (gz.length > maxGame) { once('big:' + d, d + ': this save is too big to back up (over 5 MB).'); return false; }
        try {
            const r = await (await api('PUT', '', { 'content-type': 'application/gzip', 'x-save-domain': d, 'x-save-hash': snap.hash, 'x-save-base': base || '', 'x-save-device': devId() }, gz)).json();
            save((s) => { s.base[d] = snap.hash; delete s.held[d]; });
            cloud[d] = [{ domain: d, slot: r.slot, hash: snap.hash, createdAt: Date.now() }, ...(cloud[d] || [])].slice(0, 3);
            return true;
        } catch (e) {
            if (e.code === 'conflict') { await refresh(); if (cloud[d] && group(hostOf(env.url())).includes(d)) question(d, cloud[d][0]); }
            else if (e.code === 'deleted') save((s) => { delete s.base[d]; s.held[d] = 1; });
            else if (e.code === 'over_limit') once('full', 'Your game save space is full. Delete a save on your account page.');
            else if (e.status === 413) once('big:' + d, d + ': this save is too big to back up (over 5 MB).');
            else throw e;
            return false;
        }
    }
    function question(d, entry) {
        if (asked[d] === entry.hash) return;
        asked[d] = entry.hash;
        askLater({ d, text: d + ": use the progress from " + when(entry) + ", or keep this device's?", buttons: [
            ['lbSaveCloud', 'Use that one', () => queue(async () => {
                try { await restore(d, entry); }
                catch (_) { delete asked[d]; say('Could not restore that save. Nothing was changed on the server.'); }
            })],
            ['lbSaveKeep', "Keep this device's", () => queue(async () => { const snap = await capture(d); if (snap) await push(d, snap, entry.hash); })],
            ['lbSaveLater', 'Not now', () => {}],
        ] });
    }
    // The one question before a listed game is first backed up. "Progress worth saving" is data that has changed since
    // this device first looked: a value a site writes once on every visit is not progress.
    function consider(d, local) {
        const k = site(d), s = state();
        if (!hosts.includes(d) || s.held[d] || Date.now() - (s.later[k] || 0) < LATER) return;
        if (!s.seen[d]) { save((x) => { x.seen[d] = local.hash; }); return; }
        if (s.seen[d] === local.hash || asked['first:' + k]) return;
        asked['first:' + k] = 1;
        const name = siteName(k);
        askLater({ d: 'first:' + k, first: true, text: 'Back up your progress in ' + name + ' so you can continue on another device?', buttons: [
            ['lbSaveYes', 'Yes', () => backup(name)],
            ['lbSaveNotNow', 'Not now', () => { delete asked['first:' + k]; save((x) => { x.later[k] = Date.now(); }); }],
            ['lbSaveNever', 'Never for this site', () => save((x) => { x.off[k] = 1; delete x.yes[k]; })],
        ] });
    }
    // Puts a cloud save on this device. What the device has now is uploaded first, so no answer is final. `cut` marks a
    // restore that has started: until it finishes, what is on the device is half a save and is never uploaded.
    async function restore(d, entry, nav) {
        const snap = await download(d, entry), s = state();
        let newest = cloud[d][0];
        if (!s.held[d] && !s.cut[d]) {
            const local = await capture(d);
            if (local && !cloud[d].some((e) => e.hash === local.hash)) {
                if (!(await push(d, local, newest.hash))) throw new Error('not_saved');
                newest = cloud[d][0];
            }
        }
        save((x) => { x.cut[d] = 1; });
        await apply(d, snap, nav);
        save((x) => { delete x.cut[d]; delete x.held[d]; x.base[d] = newest.hash; });
        if (entry.hash !== newest.hash) { const now = await capture(d); if (now) await push(d, now, newest.hash); }   // the chosen save becomes the newest
    }
    async function reconcile(d, { ask, upload, nav, have }) {
        const entry = cloud[d] && cloud[d][0], s = state();
        if (s.off[site(d)]) return;
        if (s.cut[d]) {
            if (!entry) save((x) => { delete x.cut[d]; delete x.base[d]; x.held[d] = 1; });
            else if (!asked['cut:' + d]) {   // once per load: a full device would otherwise reload for ever
                asked['cut:' + d] = 1;
                try { await restore(d, entry, nav); } catch (_) { say(d + ': a restore did not finish. Free some space on this device, then open the game again.'); }
            }
            return;
        }
        let local = have;
        try { if (!local) local = await capture(d); }
        catch (e) { once('read:' + d, d + (e.code === 'too_large' ? ': this save is too big to back up (over 5 MB).' : ': this save could not be read, so it is not backed up.')); return; }
        if (!entry) {
            if (s.base[d]) save((x) => { delete x.base[d]; x.held[d] = 1; });   // deleted from somewhere else: not sent again by itself
            else if (local && upload && !s.held[d]) { if (isOn(site(d), s)) await push(d, local, ''); else consider(d, local); }
        } else if (!local) {
            const snap = await download(d, entry);
            if (await clash(snap)) { if (ask) question(d, entry); return; }
            await restore(d, entry, nav);
        } else if (local.hash === entry.hash) save((x) => { x.base[d] = entry.hash; });
        else if (s.base[d] === entry.hash) { if (upload && !s.held[d]) await push(d, local, entry.hash); }
        else if (ask) question(d, entry);
    }
    // Who is signed in is asked again before anything is sent: another tab may have changed account since the last poll.
    async function fresh() {
        const r = await fetch('/_lb/me', { cache: 'no-store', credentials: 'same-origin' });
        if (!r.ok) return false;
        const m = await r.json();
        return !!(m.cloudSaves && m.cloudSaves.allowed === true && m.number != null && m.number === state().who);
    }
    const onGame = () => env.visiblePage() && group(hostOf(env.url())).length > 0;
    // Nothing is requested unless the device's data differs from what was last sent or received.
    const tick = () => queue(async () => {
        if (!allowed || gone) return;
        let listed = false;
        for (const d of eligible()) {
            const s = state();
            if (s.held[d] || s.off[site(d)]) continue;
            let local = null;
            try { local = await capture(d); } catch (_) {}
            if (!local || local.hash === s.base[d] || (!s.yes[site(d)] && local.hash === s.seen[d])) continue;
            if (!listed) { await refresh(); listed = true; }
            await reconcile(d, { ask: group(hostOf(env.url())).includes(d), upload: true, have: local });
        }
    }).catch(() => {});   // offline or the gate is busy: the next tick tries again

    async function member(m) {
        me = m;
        const number = m.number;
        allowed = !!(m.cloudSaves && m.cloudSaves.allowed === true && number != null);
        if (!allowed) return;
        await hostsReady;
        const s = state();
        if (s.who !== number) {
            const held = {};
            // Progress already on this device may be the other account's: it is sent only when this member asks for it.
            if (s.who != null) for (const d of eligible()) if (await capture(d).catch(() => true)) held[d] = 1;
            cloud = {}; dropQuestion(); for (const k of Object.keys(asked)) delete asked[k];
            save((x) => { x.who = number; x.base = {}; x.held = held; x.yes = {}; x.off = {}; x.later = {}; x.seen = {}; x.cut = {}; });
        }
        if (started) return;
        started = true;
        setInterval(() => { if (document.visibilityState === 'visible' && onGame()) idle(tick); }, EVERY);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && (onGame() || lastGame)) tick(); });
        window.addEventListener('pagehide', () => { if (onGame() || lastGame) tick(); });
        idle(() => queue(async () => {
            await refresh();
            // Games the device has nothing for come back before they are opened; a question waits for the game.
            for (const d of Object.keys(cloud)) await reconcile(d, { ask: group(hostOf(env.url())).includes(d), upload: false });
        }).catch(() => {}));
    }

    // go() waits for this before it loads a page, so a game never starts on an empty device while its save is on the way.
    // False: the member went somewhere else in this tab meanwhile, so this load is dropped.
    async function beforeOpen(url, tab) {
        const my = (seq[tab] = (seq[tab] || 0) + 1);
        if (!allowed || gone) return true;
        await hostsReady;
        if (lastGame) setTimeout(() => idle(tick), 2000);   // leaving a game: back it up once the next page is under way
        const host = hostOf(url);
        lastGame = group(host).length > 0;
        if (pending && !pending.first && !lastGame) dropQuestion();
        // Other sites ask at most once a minute, which is how a game first backed up on another device is found.
        if (!lastGame && (!host || Date.now() - refreshed < 60000)) return true;
        const nav = { on: true };
        const job = queue(async () => {
            await refresh();
            lastGame = group(host).length > 0;
            for (const d of group(host)) if (cloud[d]) await reconcile(d, { ask: true, upload: false, nav });
        }).catch(() => {});
        if (lastGame) await Promise.race([job, new Promise((r) => setTimeout(r, 6000))]);
        nav.on = false;
        return seq[tab] === my;
    }

    // A yes for this site: the site menu, the question's "Yes", or the switch on the account page.
    const backup = (host) => queue(async () => {
        await hostsReady;
        const d = domainFor(host), k = site(d);
        save((s) => { s.yes[k] = 1; delete s.off[k]; delete s.later[k]; for (const x of Object.keys(s.held)) if (site(x) === k) delete s.held[x]; delete s.held[d]; });
        delete asked[d]; delete asked['first:' + k];
        await refresh();
        for (const x of group(host)) await reconcile(x, { ask: true, upload: true });
        if (pending) return;
        if (cloud[d] && state().base[d] === cloud[d][0].hash) say(d + ': progress is backed up.');
        else if (!(await capture(d).catch(() => true))) say(d + ': nothing to back up yet. It will be backed up as you play.');
    }).catch(() => say('Could not back up right now. It will try again.'));

    // ----- the account page tile -----
    function tile(m) {
        const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
        const btn = (label, fn) => { const b = el('button', 'lb-ac-btn', label); b.type = 'button'; b.onclick = fn; return b; };
        const t = el('section', 'lb-ac-tile'); t.id = 'lbAcSaves'; t.setAttribute('aria-label', 'Game saves');
        const msg = el('p', 'lb-ac-msg'); msg.setAttribute('role', 'status');
        const list = el('ul', 'lb-ac-list'), foot = el('div', 'lb-ac-row');
        t.append(el('h2', '', 'Game saves'), list, foot, msg);
        const confirm = (row, question, label, fn) => {
            const old = Array.from(row.childNodes), yes = btn(label, async () => { yes.disabled = true; await fn(); });
            yes.classList.add('lb-save-yes');
            row.replaceChildren(el('span', '', question), yes, btn('Cancel', () => row.replaceChildren(...old)));
            yes.focus();
        };
        // Deleting also turns the site off here: nothing comes back by itself.
        const sites = () => [...new Set([...Object.keys({ ...state().yes, ...state().off }), ...Object.keys(cloud).map(site)])].sort();
        const remove = (k) => queue(async () => {
            try {
                await hostsReady;
                const doomed = k ? Object.keys(cloud).filter((d) => site(d) === k) : Object.keys(cloud);
                const off = k ? [k] : sites();
                if (k) for (const d of doomed) await api('DELETE', '', { 'x-save-domain': d });
                else await api('DELETE', '');
                const local = [];
                for (const x of eligible()) if (off.includes(site(x)) && (cloud[x] || await capture(x).catch(() => true))) local.push(x);
                save((s) => { for (const x of local) { delete s.base[x]; delete s.cut[x]; s.held[x] = 1; } for (const x of off) { delete s.yes[x]; s.off[x] = 1; } });
                for (const d of doomed) delete cloud[d];
                msg.textContent = k ? 'Deleted. This game is no longer backed up.' : 'All your saves were deleted.';
                draw();
            } catch (_) { msg.textContent = 'Could not delete right now. Try again later.'; }
        });
        const roll = (d, entry) => queue(async () => {
            try {
                await restore(d, entry);
                msg.textContent = 'Restored on this device.';
                await refresh(); draw();
            } catch (_) { msg.textContent = 'Could not restore that save.'; }
        });
        function draw() {
            list.replaceChildren(); foot.replaceChildren();
            const all = sites();
            if (!all.length) list.appendChild(el('li', 'lb-ac-note', 'No saves yet. Open a game, then use "Back up this game\'s progress" in the site menu.'));
            for (const k of all) {
                const name = siteName(k), domains = Object.keys(cloud).filter((d) => site(d) === k).sort(), on = isOn(k) && !domains.some((d) => state().held[d]);
                const last = Math.max(0, ...domains.map((d) => cloud[d][0].createdAt));
                const head = el('li'); head.append(el('b', '', name), el('span', '', last ? 'Last backup ' + new Date(last).toLocaleString() : 'Not backed up'));
                const sw = btn(on ? 'Backup: on' : 'Backup: off', async () => {
                    sw.disabled = true;
                    if (on) await queue(() => save((s) => { s.off[k] = 1; delete s.yes[k]; }));
                    else await backup(name);
                    draw();
                });
                sw.classList.add('lb-save-switch'); sw.setAttribute('aria-pressed', String(on)); sw.setAttribute('aria-label', 'Back up ' + name + ' on this device');
                head.appendChild(sw);
                if (domains.length) {
                    const del = btn('Delete', () => confirm(head, 'Delete every save of ' + name + '?', 'Delete', () => remove(k)));
                    del.setAttribute('aria-label', 'Delete saves of ' + name); head.appendChild(del);
                }
                list.appendChild(head);
                for (const d of domains) for (const e of cloud[d]) {
                    const li = el('li'); li.append(el('span', '', (d === name ? '' : d + ', ') + when(e) + ', ' + Math.max(1, Math.round((e.size || 0) / 1024)) + ' KB'));
                    const b = btn('Restore', () => confirm(li, "Replace this device's progress with this save?", 'Restore', () => roll(d, e)));
                    b.setAttribute('aria-label', 'Restore ' + d + ' from ' + when(e)); li.appendChild(b); list.appendChild(li);
                }
            }
            if (Object.keys(cloud).length) foot.appendChild(btn('Delete all my saves', () => confirm(foot, 'Delete all your saves from the server?', 'Delete', () => remove())));
        }
        if (m.cloudSaves.allowed === true) queue(async () => { await hostsReady; await refresh(); draw(); }).catch(() => { list.replaceChildren(el('li', 'lb-ac-note', 'Your saves could not be loaded.')); });
        else {   // a lapsed member can still remove them
            list.appendChild(el('li', 'lb-ac-note', 'Game saves start at Cardinal. Saves from an earlier plan are deleted 30 days after it ends.'));
            foot.append(btn('See the plans', () => env.go('limitless://plans')), btn('Delete all my saves', () => confirm(foot, 'Delete all your saves from the server?', 'Delete', () => remove())));
        }
        return t;
    }

    return { member, beforeOpen, backup, tile, tick };
};
