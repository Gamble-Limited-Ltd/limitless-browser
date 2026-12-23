// EN-6: the token scanner as WebAssembly (rewriter/, built into vendor/rewriter/). Only the rewrite Worker uses it, with features.rwWasm.
// LB_tokWasm(module) returns fn(src, imp): a string or null exactly as LB_tokRewrite would, or undefined = run LB_tokRewrite instead.
(function (root) {
'use strict';
const MAX = 8e6;      // characters: above this the JS scanner answers, so wasm memory stays far from the 256 MB build cap
const BIG = 1 << 20;  // characters: the instance is dropped after such a script (wasm memory grows and never shrinks)
function tokWasm(module) {
  let x = null;
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { ignoreBOM: true });
  return function (src, imp) {
    if (!src || (src.indexOf('location') === -1 && !(imp && /\bimport\s*\(/.test(src)))) return src;
    // UTF-8 cannot carry a lone surrogate
    if (src.length > MAX || !src.isWellFormed || !src.isWellFormed()) return undefined;
    try {
      if (!x) x = new WebAssembly.Instance(module, {}).exports;
      const b = enc.encode(src), p = x.input(b.length);
      new Uint8Array(x.memory.buffer, p, b.length).set(b);
      const n = x.rewrite(imp ? 1 : 0);
      const out = n === -2 ? null : n === -1 ? src : dec.decode(new Uint8Array(x.memory.buffer, x.out_ptr(), n));
      if (src.length >= BIG) x = null;
      return out;
    } catch (_) { x = null; return undefined; }   // trap or out of memory: the instance is in an unknown state
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { tokWasm, MAX, BIG };
else root.LB_tokWasm = tokWasm;
})(typeof self !== 'undefined' ? self : this);
