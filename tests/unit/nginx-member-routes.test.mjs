// Every /_lb/ path the app calls needs a location in the prod web tier. Without one nginx answers itself (405) and the
// gate never sees the request: automatic problem reports recorded nothing from 1.5.0.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('every /_lb/ path in the app has an nginx location', () => {
  const locs = [...read('deploy/web/nginx.conf').matchAll(/^\s*location\s+(=|\^~)\s+(\/_lb\/\S*)\s*\{/gm)];
  const src = ['app/main.js', 'app/ui.js', 'app/fixes.js', 'index.html', 'sw.js'].map(read).join('\n');
  const paths = [...new Set(src.match(/(?<=['"`])\/_lb\/[\w./-]*/g))];
  assert.ok(paths.includes('/_lb/autoreport'));
  const missing = paths.filter((p) => !locs.some(([, mod, l]) => (mod === '=' ? p === l : p.startsWith(l))));
  assert.deepEqual(missing, []);
});
