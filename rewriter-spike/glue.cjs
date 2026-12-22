// EN-6 spike: JS side of the wasm prototype. Same early return as today's rewriter; strings cross as UTF-8.
(function (g) {
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { ignoreBOM: true });
  g.lbWasm = function (x) {
    let ip = 0, cap = 0;
    const load = (n) => { if (n > cap) { if (cap) x.dealloc(ip, cap); cap = n; ip = x.alloc(cap); } };
    return function (src, imp, mode = 0, t) {
      if (src && src.isWellFormed && !src.isWellFormed()) return mode && mode !== 3 ? -2 : null;   // UTF-8 cannot carry a lone surrogate: today's path
      if ((!mode || mode === 3) && (!src || (src.indexOf('location') === -1 && !(imp && /\bimport\s*\(/.test(src))))) return src;
      const t0 = performance.now();
      load(src.length * 3 + 1);
      const len = enc.encodeInto(src, new Uint8Array(x.memory.buffer, ip, cap)).written;
      const t1 = performance.now();
      const n = x.rewrite(ip, len, imp ? 1 : 0, mode);
      const t2 = performance.now();
      const out = mode && mode !== 3 ? n : n === -2 ? null : n === -1 ? src : dec.decode(new Uint8Array(x.memory.buffer, x.out_ptr(), n));
      if (t) { t.in += t1 - t0; t.call += t2 - t1; t.out += performance.now() - t2; }
      return out;
    };
  };
})(globalThis);
