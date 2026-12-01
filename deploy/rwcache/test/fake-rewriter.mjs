// Test stand-in for scripts/rw-node.mjs. SLOW sleeps 2000 ms (long enough for the other queued requests to arrive on a busy VM), CRASH kills the worker thread.
export function loadRewriter() {
  return {
    rwVer: 'a'.repeat(64),
    rewrite(src, imp) {
      if (src.includes('CRASH')) process.exit(3);
      if (src.includes('SLOW')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
      return src.replaceAll('location', '__lbLoc') + (imp ? '/*i*/' : '');
    },
  };
}
