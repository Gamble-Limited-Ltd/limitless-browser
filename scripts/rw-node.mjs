// Node host for the shared rewriter (app/rewriter.js): the same code the page and the rewrite Worker run.
// Loads acorn, meriyah and rewriter.js as classic scripts into one vm context (like the Worker does), no require.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import { rwVerOf, WRAPPER } from './rw-ver.mjs';

export function loadRewriter(rootDir) {
  const root = resolve(rootDir);
  const ctx = vm.createContext({});
  vm.runInContext('var self = globalThis;', ctx);
  for (const f of ['vendor/acorn/8.14.0/acorn.min.js', 'vendor/meriyah/7.4.2/meriyah.umd.min.js', 'app/rewriter.js', 'app/tokrw.js'])
    vm.runInContext(readFileSync(join(root, f), 'utf8'), ctx, { filename: f });
  const R = vm.runInContext('self.LBRewriter', ctx);
  const tok = vm.runInContext('self.LB_tokRewrite', ctx);
  if (R.WRAPPER !== WRAPPER) throw new Error('rw-node: WRAPPER in app/rewriter.js and scripts/rw-ver.mjs differ');
  // rewrite: the AST path only. rewriteTok: what the device runs with features.tokRewrite on (token scanner, null = AST path);
  // the shared server cache uses rewriteTok, so the app asks it only while tokRewrite is on.
  const rewriteTok = (src, imp) => { try { const o = tok(src, imp); if (typeof o === 'string') return o; } catch (_) {} return R.rewrite(src, imp); };
  return { rewrite: (src, imp) => R.rewrite(src, imp), rewriteTok, tokVersion: vm.runInContext('self.LB_TOKRW_VERSION', ctx), rwVer: rwVerOf(root) };
}
