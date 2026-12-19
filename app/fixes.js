/* BF-10 site fix packs (features.fixPacks, build LB_FEATURE_FIXPACKS, off by default; docs/2.0/specs/12-browser-features.md).
   /fixes/fixes.json (built by scripts/build-fixes.mjs) is fetched at most once a day, kept in limitless:fixes:v1.
   Entry: { host, css, flags, scriptlets: [{ name, args }], note }. A pack can only pick scriptlets from SCRIPTLETS below (reviewed with the
   release) and flags from FLAGS; nothing else from a pack ever runs. The pack also carries gameHosts (SP-5/6) and sites (BC-9). */
(function () {
    'use strict';
    var KEY = 'limitless:fixes:v1', DAY = 86400000;
    var PATH = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/, BAD = /(^|\.)(__proto__|constructor|prototype)(\.|$)/;

    // The scriptlets run inside the proxied page (stringified into the page runtime), so each uses only its own arguments.
    function removeElement(w, sel) {
        function run() { try { [].forEach.call(w.document.querySelectorAll(sel), function (e) { e.remove(); }); } catch (_) {} }
        run();
        if (w.document.readyState === 'loading') w.document.addEventListener('DOMContentLoaded', run);
        if (w.MutationObserver) { var n = 0; new w.MutationObserver(function () { if (n++ < 200) run(); }).observe(w.document, { childList: true, subtree: true }); }
    }
    // each scriptlet is stringified into the page alone, so the path walk is repeated inside it
    function setConstant(w, path, value) {
        var p = path.split('.'), o = w, i;
        for (i = 0; i < p.length - 1; i++) { if (o[p[i]] == null) o[p[i]] = {}; o = o[p[i]]; }
        Object.defineProperty(o, p[i], { get: function () { return value; }, set: function () {}, configurable: true });
    }
    function abortOnRead(w, path) {
        var p = path.split('.'), o = w, i;
        for (i = 0; i < p.length - 1; i++) { if (o[p[i]] == null) o[p[i]] = {}; o = o[p[i]]; }
        Object.defineProperty(o, p[i], { get: function () { throw new w.ReferenceError(path + ' is not defined'); }, set: function () {}, configurable: true });
    }
    var SCRIPTLETS = { removeElement: removeElement, setConstant: setConstant, abortOnRead: abortOnRead };
    // args check per scriptlet: a CSS selector string / dotted path (+ a plain value)
    var ARGS = {
        removeElement: function (a) { return a.length === 1 && typeof a[0] === 'string' && a[0].length > 0 && a[0].length <= 200; },
        setConstant: function (a) { return a.length === 2 && typeof a[0] === 'string' && PATH.test(a[0]) && !BAD.test(a[0]) && (a[1] === null || /^(string|number|boolean)$/.test(typeof a[1])); },
        abortOnRead: function (a) { return a.length === 1 && typeof a[0] === 'string' && PATH.test(a[0]) && !BAD.test(a[0]); }
    };
    // Per-host switches the page runtime reads (makeProxyScript in app/main.js).
    var FLAGS = ['rwGaps', 'blobScripts', 'mediaStream', 'solvableChecks', 'cssImgLate'];

    function report(host) { try { if (typeof window.LB_autoReport === 'function') window.LB_autoReport('fixpack_unknown', host); } catch (_) {} }
    function on() { try { return window.LB_features.fixPacks === true; } catch (_) { return false; } }
    function ls() { return window.LB_ls || window.localStorage; }

    // One pack entry -> what the page may get. Anything not on the lists is dropped (and reported once per host).
    function clean(e) {
        var out = { css: '', flags: {}, scriptlets: [], unknown: 0 };
        if (typeof e.css === 'string') { if (e.css.length <= 20000 && !/@import|<\/|<!--/i.test(e.css)) out.css = e.css; else out.unknown++; }
        if (e.flags && typeof e.flags === 'object') Object.keys(e.flags).forEach(function (k) { if (FLAGS.indexOf(k) >= 0 && typeof e.flags[k] === 'boolean') out.flags[k] = e.flags[k]; else out.unknown++; });
        (Array.isArray(e.scriptlets) ? e.scriptlets : []).forEach(function (s) {
            var n = s && s.name, a = s && s.args;
            if (typeof n === 'string' && Object.prototype.hasOwnProperty.call(SCRIPTLETS, n) && Array.isArray(a) && ARGS[n](a)) out.scriptlets.push({ name: n, args: a }); else out.unknown++;
        });
        return out;
    }
    function forHost(pack, host) {
        var h = String(host || '').toLowerCase(), r = { css: '', flags: {}, scriptlets: [], unknown: 0 };
        ((pack && Array.isArray(pack.entries)) ? pack.entries : []).forEach(function (e) {
            var d = e && typeof e.host === 'string' ? e.host.toLowerCase() : '';
            if (!d || !(h === d || h.slice(-d.length - 1) === '.' + d)) return;
            var c = clean(e);
            r.css += c.css; r.scriptlets = r.scriptlets.concat(c.scriptlets); r.unknown += c.unknown;
            Object.keys(c.flags).forEach(function (k) { r.flags[k] = c.flags[k]; });
        });
        return r;
    }
    // Runs in the page at document start: CSS in a <style>, then the listed scriptlets (stringified, so no eval and no Function).
    function apply(S, C, w) {
        if (C.css) { var s = w.document.createElement('style'); s.textContent = C.css; (w.document.head || w.document.documentElement).appendChild(s); }
        C.scriptlets.forEach(function (x) { try { S[x.name].apply(null, [w].concat(x.args)); } catch (_) {} });
    }
    var code = '(' + String(apply) + ')({' + Object.keys(SCRIPTLETS).map(function (n) { return n + ':' + String(SCRIPTLETS[n]); }).join(',') + '},';

    var pack = null, pending = null;
    function read() { try { return JSON.parse(ls().getItem(KEY) || 'null'); } catch (_) { return null; } }
    function load() {
        if (!on() || location.protocol === 'file:') return Promise.resolve(null);
        if (pack) return Promise.resolve(pack);
        if (pending) return pending;
        var c = read();
        if (c && c.pack && typeof c.t === 'number') pack = c.pack;
        if (c && Date.now() - c.t < DAY && c.pack) return Promise.resolve(pack);
        pending = fetch('fixes/fixes.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
            if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('bad pack');
            pack = j; try { ls().setItem(KEY, JSON.stringify({ t: Date.now(), pack: j })); } catch (_) {}
            return pack;
        }).catch(function () { return pack; }).then(function (p) { pending = null; return p; });
        return pending;
    }
    window.LB_fixes = {
        SCRIPTLETS: SCRIPTLETS, FLAGS: FLAGS, clean: clean, forHost: forHost, load: load,
        pack: function () { return on() ? pack : null; },
        // per-host switches for makeProxyScript: { rwGaps: true, ... } or {}
        flags: function (host) { return on() ? forHost(pack, host).flags : {}; },
        // code for the page runtime of `baseUrl`, '' when the switch is off or nothing applies
        runtime: function (baseUrl) {
            if (!on() || !pack) return '';
            var h = ''; try { h = new URL(baseUrl).hostname; } catch (_) { return ''; }
            var r = forHost(pack, h);
            if (r.unknown) report(h);
            if (!r.css && !r.scriptlets.length) return '';
            // \u003c: a selector or value holding "</script>" must not end an inline script the runtime may sit in
            return code + JSON.stringify({ css: r.css, scriptlets: r.scriptlets }).replace(/</g, '\\u003c') + ',window);';
        }
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = window.LB_fixes;
    try { if (window.LB_featuresReady) window.LB_featuresReady.then(load); } catch (_) {}
})();
