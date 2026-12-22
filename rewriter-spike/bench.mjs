// EN-6 spike bench. node bench.mjs <wasm> [all|first <impl> <file>|diff]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadRewriter } from '../scripts/rw-node.mjs';
const require = createRequire(import.meta.url);
require('./glue.cjs');
const root = path.resolve(import.meta.dirname, '..');
const DIR = path.join(os.homedir(), '.cache/limitless-fixtures/bundles');
const [wasmPath, cmd = 'all', arg1, arg2] = process.argv.slice(2);
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).sort();
const mkWasm = async () => globalThis.lbWasm((await WebAssembly.instantiate(fs.readFileSync(wasmPath), {})).instance.exports);
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const one = (fn) => { const c = process.cpuUsage(), s = performance.now(); fn(); const u = process.cpuUsage(c); return [performance.now() - s, (u.user + u.system) / 1000]; };

if (cmd === 'first') {
  const src = read(arg2);
  let f; const t0 = performance.now();
  if (arg1 === 'wasm') f = await mkWasm();
  else if (arg1 === 'tok') f = require(path.join(root, 'app/tokrw.js')).tokRewrite;
  else f = loadRewriter(root).rewrite;
  const load = performance.now() - t0;
  const runs = []; for (let i = 0; i < 8; i++) runs.push(one(() => f(src, true))[0]);
  console.log(JSON.stringify({ load, first: runs[0], warm: med(runs.slice(3)) }));
  process.exit(0);
}
const R = loadRewriter(root);
const { tokRewrite } = require(path.join(root, 'app/tokrw.js'));
// JS tokenizer floor: tokrw.js cut right after its scan loop
const cut = fs.readFileSync(path.join(root, 'app/tokrw.js'), 'utf8').replace("if (stk.length) return bail(stats, 'unbalanced', n);", 'return nt + cand.length;');
const jm = { exports: {} }; new Function('module', cut)(jm); const jsLex = jm.exports.tokRewrite;
const wasm = await mkWasm();

if (cmd === 'diff') {
  const res = { total: 0, same: 0, diff: [], err: [], tokNull: 0, illFormed: 0 };
  for (const f of files) {
    const src = read(f);
    if (!src.isWellFormed()) res.illFormed++;
    for (const imp of [false, true]) {
      res.total++;
      const want = R.rewrite(src, imp), got = wasm(src, imp);
      if (tokRewrite(src, imp) === null) res.tokNull++;
      if (got === null) res.err.push(`${f} imp=${imp} (today changes it: ${want !== src})`);
      else if (got === want) res.same++;
      else { let i = 0; while (got[i] === want[i]) i++; res.diff.push(`${f} imp=${imp} @${i} want ${JSON.stringify(want.slice(i - 60, i + 40))} got ${JSON.stringify(got.slice(i - 60, i + 40))}`); }
    }
  }
  console.log(JSON.stringify({ ...res, diff: res.diff.length, err: res.err.length }));
  console.log(res.diff.slice(0, 8).join('\n')); console.log(res.err.slice(0, 8).join('\n'));
  process.exit(0);
}
// warmed up: per bundle one warm call, then 3 timed calls per impl, order rotating; median
const xfer = { in: 0, call: 0, out: 0 };
const impls = {
  tok: (s) => tokRewrite(s, true) ?? R.rewrite(s, true),
  wasm: (s) => wasm(s, true) ?? R.rewrite(s, true),
  wasmTok: (s) => wasm(s, true, 3) ?? R.rewrite(s, true),
  wasmParse: (s) => wasm(s, true, 1),
  jsLex: (s) => jsLex(s, true),
  wasmLex: (s) => wasm(s, true, 2),
  ast: (s) => R.rewrite(s, true),
};
if (process.env.ONLY) for (const k of Object.keys(impls)) if (!process.env.ONLY.split(",").includes(k)) delete impls[k];
// only scripts the rewriter does not skip
const work = files.map((f) => [f, read(f)]).filter(([, s]) => s.indexOf('location') !== -1 || /\bimport\s*\(/.test(s));
const size = (s) => Buffer.byteLength(s);
const bucket = (s) => size(s) < 1e5 ? 'small <100K' : size(s) < 1e6 ? 'mid 0.1-1M' : 'big >1M';
const rows = {};
for (const [f, src] of work) {
  const b = bucket(src), t = {}, names = Object.keys(impls);
  for (const n of names) { impls[n](src); t[n] = []; }
  for (let r = 0; r < 3; r++) for (let k = 0; k < names.length; k++) { const n = names[(k + r) % names.length]; t[n].push(one(() => impls[n](src))); }
  wasm(src, true, 3, xfer);
  for (const k of [b, 'all']) { const row = rows[k] ||= { n: 0, mb: 0 }; row.n++; row.mb += size(src) / 1e6; for (const n of names) { row[n] ||= [0, 0]; row[n][0] += med(t[n].map((x) => x[0])); row[n][1] += med(t[n].map((x) => x[1])); } }
}
console.log('corpus', files.length, 'rewritten-path', work.length);
for (const [k, r] of Object.entries(rows)) console.log(k.padEnd(12), r.n, r.mb.toFixed(1) + 'MB', Object.keys(impls).map((n) => `${n} ${(r[n][0] / r.mb).toFixed(1)}/${(r[n][1] / r.mb).toFixed(1)}`).join('  '));
console.log('wasm split, share of its time: copy in', xfer.in.toFixed(0), 'call', xfer.call.toFixed(0), 'copy out', xfer.out.toFixed(0), 'ms');
