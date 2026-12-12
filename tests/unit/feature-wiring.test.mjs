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
