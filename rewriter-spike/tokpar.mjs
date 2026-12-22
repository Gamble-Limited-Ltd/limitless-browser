// EN-6 spike self-check: wasm port of tokrw (mode 3) vs tokrw.js: corpus, hand cases, random programs. node tokpar.mjs <wasm>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('./glue.cjs');
const { tokRewrite } = require('../app/tokrw.js');
const w = globalThis.lbWasm((await WebAssembly.instantiate(fs.readFileSync(process.argv[2]), {})).instance.exports);
const DIR = path.join(os.homedir(), '.cache/limitless-fixtures/bundles');
let total = 0, same = 0, bails = 0; const bad = [];
const cmp = (src, name) => { for (const imp of [false, true]) { total++; const a = tokRewrite(src, imp), b = w(src, imp, 3); if (a === null) bails++; if (a === b) same++; else bad.push([name, imp, a && a.slice(0, 200), b && b.slice(0, 200)]); } };
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.js'))) cmp(fs.readFileSync(path.join(DIR, f), 'utf8'), f);
const corpus = total;
const hand = fs.readFileSync('edge.mjs', 'utf8').match(/const cases = (\[[\s\S]*?\]);\n/)[1];
for (const c of new Function(`return ${hand}`)()) if (c.isWellFormed()) cmp(c, c);
const bits = ['location', 'import', 'a', 'b', 'this', 'new', 'var', 'let', 'return', 'typeof', 'of', 'await', 'function', 'get', 'if', 'else', '.', '?.', '...', '(', ')', '[', ']', '{', '}', ',', ';', ':', '=', '=>', '+', '++', '-', '/', '*', '<', '!', '?', '"location"', '"x"', "'loc\\x61tion'", '`t${', '}`', '1', '.5', '1e+2', '// c\n', '/*c*/', '\n', ' ', ' ', 'é', '\u00a0', '\u2028', '\\u006c', '<!--', '-->', '#x'];
let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (let i = 0; i < 200000; i++) { let s = 'location '; const len = 1 + rnd(12); for (let k = 0; k < len; k++) s += bits[rnd(bits.length)] + (rnd(2) ? ' ' : ''); if (rnd(2)) s = s.slice(9); cmp(s, s); }
console.log({ corpusComparisons: corpus, total, same, jsBails: bails, different: bad.length });
for (const b of bad.slice(0, 6)) console.log(JSON.stringify(b));
