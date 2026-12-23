// EN-6 parity: the wasm token scanner (vendor/rewriter) must answer exactly like app/tokrw.js. node --test tests/unit/tokwasm.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const { tokRewrite, VERSION } = require(path.join(root, 'app/tokrw.js'));
const { tokWasm, MAX } = require(path.join(root, 'app/tokwasm.js'));
const dir = `vendor/rewriter/${VERSION}`;
const bytes = fs.readFileSync(path.join(root, process.env.LB_TOKRW_WASM || `${dir}/tokrw.wasm`));
const module_ = new WebAssembly.Module(bytes);
const wasm = tokWasm(module_);
const js = (src, imp) => { try { return tokRewrite(src, imp); } catch (_) { return null; } };   // a throw declines too

let seen = { same: 0, declined: 0, edited: 0 };
const same = (src, imp) => {
  const a = js(src, imp), b = wasm(src, imp);
  if (b === undefined) { assert.ok(!src.isWellFormed() || src.length > MAX, `wasm gave up on ${JSON.stringify(src.slice(0, 200))}`); return a; }
  if (a !== b) assert.fail(`differs (imp=${imp}) for ${JSON.stringify(src.slice(0, 300))}\n js   ${JSON.stringify(a && a.slice(0, 300))}\n wasm ${JSON.stringify(b && b.slice(0, 300))}`);
  seen.same++; if (a === null) seen.declined++; else if (a !== src) seen.edited++;
  return a;
};
const both = (src) => { same(src, false); same(src, true); };

// every string literal of the existing rewriter tests
function literals(file) {
  const acorn = {}; vm.runInNewContext(read('vendor/acorn/8.14.0/acorn.min.js'), Object.assign(acorn, { self: acorn, window: acorn }));
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'Literal' && typeof n.value === 'string') out.push(n.value);
    if (n.type === 'TemplateElement') out.push(n.value.raw);
    for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); }
  };
  walk(acorn.acorn.parse(read(file), { ecmaVersion: 'latest', sourceType: 'module' }));
  return out;
}
const fixtures = ['tests/unit/tokrw.test.mjs', 'tools/cl15/fuzz.cjs', 'tools/cl15/bench.cjs', ...fs.readdirSync(path.join(root, 'tests/e2e')).filter((f) => /rw|rewrit/i.test(f) && f.endsWith('.js')).map((f) => 'tests/e2e/' + f)];

// spots where bytes and UTF-16 units, or the JS regexes, could part ways
const HARD = [
  'a[/* c */"loc\\u0061tion"]', 'a[/* c */"\\1"]; b.location', 'a.location; x["loc\\\u2028ation"]', 'a.location; x["loc\\\u2029ation"]',
  'import(a\u00a0); x', 'import(a\u3000)', 'x = a\u3000location', 'f(\u2003location)', 'a \u3000 /re/; b.location', '(a\u00a0).location', 'a[0]\u2009.location', 'x\u3000++\n;location.a',
  'a.location; f(x)\u00a0', 'locatio\\u{6e.a; location.b', '\\u{110000}a; location.b', 'x["\\u{110000}"]; location.a', 'x["\\u+061"]; location.a', 'locati\\u006Fn.href', 'x["\\x6cocation"]',
  'x["' + 'é'.repeat(40) + '\\x41"]; a.location', 'x["' + '\u{1F600}'.repeat(20) + '\\x41"]', 'x["\\u006c\\u006f\\u0063\\u0061\\u0074\\u0069\\u006f\\u006e"]',
  '#!/usr/bin/env node\nlocation.href', '<!-- a\nlocation.href', 'a\n--> b\nlocation.href', 'x = "</script>"; location.a', 'x = /<\\/script/; location.a', '</script><script>location.a',
  'a = b / location.x / 2', 'if (a) /x/.test(location.href)', '({}) / location.a', '} /x/g; location.a', 'a++ / location.b', 'x.of / location.c', 'await /x/; location.d',
  '`a${`b${`c${location.href}`}`}` + location.hash', '`${location}`', 'a.location; `${', 'var x = "\ud800"; location.a', 'var x = "\udc00\ud800"; location.a', 'var \ud835\udc00 = location.a',
  'é.location; location.é', '\ufefflocation.a', 'var a = 1' + ';a.location'.repeat(20000), 'x="' + 'y'.repeat(2e6) + '";location.a',
];

test('hand cases and the strings of the existing rewriter tests', () => {
  for (const s of HARD) both(s);
  let n = 0;
  for (const f of fixtures) for (const s of literals(f)) { both(s); both(s + '\n;location.a'); n++; }
  assert.ok(n > 100, `only ${n} fixture strings`);
});

test('the repo files, the vendored libraries and the local bundle corpus', { timeout: 900000 }, () => {
  let big = 0;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.m?js$/.test(e.name) ? [path.join(d, e.name)] : []);
  const corpus = path.join(process.env.HOME || '', '.cache/limitless-fixtures/bundles');
  for (const f of [...walk(path.join(root, 'app')), ...walk(path.join(root, 'vendor')), ...(fs.existsSync(corpus) ? walk(corpus) : [])]) {
    const s = fs.readFileSync(f, 'utf8');
    if (s.length >= 1 << 20) big++;
    both(s);
    both(s + '\n;window.location.href;import("./x")');
  }
  assert.ok(big >= 1, 'no bundle of 1 MB or more');
});

let seed = 20261222;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const BITS = ['location', 'import', 'a', 'b', 'this', 'new', 'var', 'let', 'const', 'return', 'typeof', 'of', 'await', 'yield', 'function', 'class', 'get', 'if', 'for', 'else', 'do',
  '.', '?.', '...', '(', ')', '[', ']', '{', '}', ',', ';', ':', '=', '=>', '+', '++', '-', '--', '/', '*', '<', '>', '!', '?', '"location"', "'location'", '"x"', "'loc\\x61tion'", '"\\', '"', "'",
  '`', '`t${', '}`', '1', '.5', '1e+2', '0x1f', '// c\n', '/*c*/', '/*', '*/', '//', '\n', '\r\n', ' ', ' ', ' ', 'é', '\u00a0', '\u3000', '\ufeff', '\u2028', '\u2029', '\\u006c', '\\u{6c}', '\\u{', '\\', '<!--', '-->', '#x', '#!',
  '</script', '/re[/]/g', '\ud800', '\udc00', '\ud83d\ude00', 'x'.repeat(300)];
const soup = (len) => { let s = ''; for (let k = 0; k < len; k++) s += BITS[rnd(BITS.length)] + (rnd(2) ? ' ' : ''); return s; };

test('seeded fuzz: token soup and mutated snippets', { timeout: 900000 }, () => {
  for (let i = 0; i < 30000; i++) { const s = soup(1 + rnd(12)); both(rnd(2) ? 'location ' + s : s + ' a.location'); }
  const seeds = [...HARD.filter((s) => s.length < 1000), ...literals('tests/unit/tokrw.test.mjs').filter((s) => s.includes('location'))];
  const lib = read('app/fixes.js') + read('app/rewriter.js') + read('app/curlproxy.js');
  for (let i = 0; i < 6000; i++) {
    let s = rnd(2) ? seeds[rnd(seeds.length)] : lib.substr(rnd(lib.length), 50 + rnd(600));
    for (let m = 1 + rnd(5); m > 0; m--) {
      const at = rnd(s.length + 1), cut = rnd(3) ? 0 : 1 + rnd(8);
      s = s.slice(0, at) + (rnd(4) ? soup(1 + rnd(3)) : s.substr(rnd(s.length + 1), rnd(40))) + s.slice(at + cut);
    }
    both(rnd(3) ? s + ';location.a' : s);
  }
  assert.ok(seen.edited > 1000 && seen.declined > 1000, JSON.stringify(seen));
});

test('failures answer undefined (the JS scanner runs), never a guess', () => {
  const empty = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  assert.equal(tokWasm(empty)('location.a', false), undefined);
  assert.equal(wasm('location.a' + ' '.repeat(MAX), false), undefined);
  assert.equal(wasm('"\ud800";location.a', false), undefined);
  assert.equal(wasm('location.a', false), tokRewrite('location.a', false));
  // memory is capped at 256 MB by the build
  const x = new WebAssembly.Instance(module_, {}).exports;
  assert.throws(() => x.memory.grow(4097), RangeError);
});

test('the committed wasm belongs to these sources', (t) => {
  const info = read(`${dir}/BUILDINFO.txt`);
  const files = [...info.matchAll(/^([0-9a-f]{64})  (\S+)$/gm)];
  assert.ok(files.length >= 7);
  for (const [, sum, f] of files) assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root, f === 'tokrw.wasm' ? `${dir}/${f}` : f))).digest('hex'), sum, `${f} changed: run scripts/build-rewriter.sh`);
  const pin = /^RUSTC_PIN=(\S+)/m.exec(read('scripts/build-rewriter.sh'))[1];
  let have = '';
  try { have = execFileSync('rustc', ['--version']).toString(); } catch (_) {}
  if (!have.startsWith(`rustc ${pin} `)) return t.skip(`rustc ${pin} not here: rebuild not compared`);
  execFileSync(path.join(root, 'scripts/build-rewriter.sh'), ['--check'], { stdio: 'pipe' });
});
