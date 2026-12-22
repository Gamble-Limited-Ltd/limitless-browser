// Every opt-in switch the app reads from version.json must be written by scripts/build-static.sh, or the server can never turn it on
// (cookieHide and awakeTabs shipped in 1.4.3 without it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../../app/main.js', import.meta.url), 'utf8');
const build = fs.readFileSync(new URL('../../scripts/build-static.sh', import.meta.url), 'utf8');

test('opt-in switches read by the app are written into version.json', () => {
  const m = /for \(const k of \[([^\]]+)\]\) if \(k in f\) window\.LB_features\[k\] = f\[k\] === true;/.exec(main);
  assert.ok(m, 'opt-in switch list not found in app/main.js');
  const keys = m[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
  const printf = build.split('\n').find((l) => l.startsWith("printf '{\"version\""));
  const missing = keys.filter((k) => !printf.includes(`"${k}":%s`));
  assert.deepEqual(missing, []);
});

// One argument per %s, or every value after the gap shifts and version.json stops being JSON.
test('the version.json printf has one argument per placeholder', () => {
  const l = build.split('\n');
  const i = l.findIndex((x) => x.startsWith("printf '{\"version\""));
  let call = l[i];
  for (let j = i; l[j].endsWith('\\'); j++) call = call.slice(0, -1) + l[j + 1];
  const [, format, rest] = /^printf '([^']*)'(.*)$/.exec(call.replace(/\s>\s"[^"]*"/, ''));
  assert.equal(rest.match(/"\$(\([^)]*\)|[^"])*"/g).length, format.split('%s').length - 1);
});
