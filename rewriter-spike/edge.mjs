// EN-6 spike self-check: hand cases, wasm vs today's AST path. node edge.mjs <wasm>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadRewriter } from '../scripts/rw-node.mjs';
createRequire(import.meta.url)('./glue.cjs');
const R = loadRewriter(new URL('..', import.meta.url).pathname);
const w = globalThis.lbWasm((await WebAssembly.instantiate(fs.readFileSync(process.argv[2]), {})).instance.exports);
const cases = ['location = 1', 'location += "a"', 'location++', '--location', '[location] = a', '({location} = a)', '({a: location} = b)', '({location = 1} = b)', '[location = 1] = b',
  'for (location in x);', 'for (location of x);', 'x = {location}', 'x = {location: 1}', 'x = {a: location}', 'var {location} = a; location.href', 'function f(location) { return location.href }',
  'try {} catch (location) {} a.location', 'class location {} ', 'class A { location() {} location = location }', 'export {location}', 'import {location} from "x"; location.a',
  'a.location', 'a?.location', 'a?.b.location', 'a?.().location', '(a?.b).location', '(a, b).location', 'super.location', 'a["location"]', 'a?.["location"]', 'a.b["location"] = 1',
  'this.location.location', 'a.#x; location.a', 'class A { #location; f() { return this.#location } }', 'import(x)', 'import(location.href)', 'a = import("y").then(location)',
  '(location) = 1', '(a.location) = 2', 'return location', 'with (a) { location.href }', '<!-- c\nlocation.href', 'var a = 010; location.a', 'label: location.a', 'x = /location/.test(location)',
  '`${location.href}`', 'l\\u006fcation.href', '\ufeff#!/bin/x\nlocation', '"é😀"; a.location', 'a.location; "\ud800"', 'yield = 1; location.a', 'await location.a', 'location.a; let x; let x;', 'a.location; f(', 'x = a < b > location.a'];
const bad = [];
for (const c of cases) for (const imp of [false, true]) {
  const want = R.rewrite(c, imp), got = w(c, imp);
  if (got !== null && got !== want) bad.push(['DIFF', imp, c, want, got]);
  else if (got === null && want !== c) bad.push(['FALLBACK (today rewrites)', imp, c, want]);
}
console.log(cases.length * 2, 'compared,', bad.length, 'not equal');
for (const b of bad) console.log(JSON.stringify(b));
