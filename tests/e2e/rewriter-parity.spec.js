const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { boot } = require('./helpers');

// SV-4 G4-1: the page, the rewrite Worker and Node (scripts/rw-node.mjs) run the same app/rewriter.js; output must be byte-identical.

const ROOT = path.join(__dirname, '..', '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function corpus() {
  const c = [];
  for (const f of ['app/main.js', 'app/ui.js', 'sw.js']) c.push([f, rd(f)]);
  const walk = (p) => fs.existsSync(path.join(ROOT, p)) ? fs.readdirSync(path.join(ROOT, p), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(p + '/' + e.name) : /\.m?js$/.test(e.name) ? [p + '/' + e.name] : []) : [];
  for (const f of walk('vendor/pdfjs')) if (fs.statSync(path.join(ROOT, f)).size < 4e6) c.push([f, rd(f)]);
  const pad = '/*' + 'x'.repeat(17000) + '*/\n';   // 16 KB or more, so the Worker path is used
  const snips = {
    member: 'var a = window.location.href; var b = document.location; var c = self["location"]; location = "x"; a?.b.location.x; (a,b).location;',
    shadowed: 'function f(location){ return window.location.href + location; } var z = location.search;',
    shadowedImp: 'const location = 1; import("./x.js"); window.location.href;',
    dynImport: 'async function g(n){ const m = await import(n); return import("./a.js").then(x => x.location); }',
    esm: 'import x from "./a.js"; export const y = location.hash; export default class A { location() { return window.location; } }',
    esmTop: 'import { a } from "./a.js"; await a(); export { a }; location.reload();',
    acornRescue: '#!/usr/bin/env node\nvar q = 1; function f(){ return location.href } export var e = 1; return 5;',
    strings: 'var s = "location.href"; /* location */ var r = /location/; var t = `${location.hash} location`;',
    broken: 'function ( { location.href',
  };
  for (const [k, v] of Object.entries(snips)) { c.push(['snip:' + k, v]); c.push(['snip+pad:' + k, pad + v]); }
  return c;
}

test('page, Worker and Node rewrite identically; rwVer matches scripts/rw-ver.mjs', async ({ page }) => {
  test.setTimeout(240000);
  const errors = await boot(page);
  const { loadRewriter } = await import('../../scripts/rw-node.mjs');
  const node = loadRewriter(ROOT);
  expect(node.rwVer).toBe(execFileSync('node', [path.join(ROOT, 'scripts/rw-ver.mjs')], { encoding: 'utf8' }).trim());
  expect(node.rwVer).toMatch(/^[0-9a-f]{64}$/);
  let changed = 0, big = 0;
  for (const [name, src] of corpus()) {
    for (const imp of [false, true]) {
      const got = await page.evaluate(async ([s, i]) => {
        LB_rewrite.dropMemo(); LB_features.importHelper = i;
        return { sync: LB_rewrite.sync(s, i), worker: await LB_rewrite.async(s) };
      }, [src, imp]);
      const n = node.rewrite(src, imp);
      expect(got.sync === n, `${name} imp=${imp}: page vs node`).toBe(true);
      // the async path swaps the import marker for the script URL only in callers; LB_rewrite.async itself returns the raw rewriter output
      expect(got.worker === n, `${name} imp=${imp}: worker vs node`).toBe(true);
      if (n !== src) changed++;
      if (src.length >= 16 * 1024 && src.indexOf('location') !== -1) big++;
    }
  }
  expect(changed).toBeGreaterThan(10);
  const st = await page.evaluate(() => LB_rewrite.stats());
  expect(st.disabled).toBe(false);
  expect(st.worker).toBeGreaterThan(big / 2);
  expect(errors).toEqual([]);
});
