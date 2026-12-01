// Prints the rewriter version (rwVer): SHA-256 hex of app/rewriter.js + acorn + meriyah + app/tokrw.js text + WRAPPER.
// build-static.sh stamps it into version.json; scripts/rw-node.mjs and the server build reuse rwVerOf().
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WRAPPER = '1';   // must equal LBRewriter.WRAPPER in app/rewriter.js
export const RW_FILES = ['app/rewriter.js', 'vendor/acorn/8.14.0/acorn.min.js', 'vendor/meriyah/7.4.2/meriyah.umd.min.js', 'app/tokrw.js'];

export function rwVerOf(root) {
  const h = createHash('sha256');
  for (const f of RW_FILES) h.update(readFileSync(join(root, f)));
  return h.update(WRAPPER).digest('hex');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(rwVerOf(resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..'))));
}
