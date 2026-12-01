// Test stand-in for scripts/rw-node.mjs. SLOW sleeps 600 ms, CRASH kills the worker thread.
export function loadRewriter() {
  return {
    rwVer: 'a'.repeat(64),
    rewrite(src, imp) {
      if (src.includes('CRASH')) process.exit(3);
      if (src.includes('SLOW')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
      return src.replaceAll('location', '__lbLoc') + (imp ? '/*i*/' : '');
    },
  };
}
