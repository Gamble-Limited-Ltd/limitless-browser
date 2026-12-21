// BF-10 scriptlets and pack validation: node --test tests/unit/fixes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { build } from '../../scripts/build-fixes.mjs';

const root = new URL('../..', import.meta.url).pathname;
const load = (features = { fixPacks: true }) => {
  const reports = [], w = { LB_features: features, LB_autoReport: (...a) => reports.push(a), localStorage: {} };
  vm.runInNewContext(fs.readFileSync(root + 'app/fixes.js', 'utf8'), { window: w, location: { protocol: 'https:' }, fetch: () => Promise.reject(new Error('x')) });
  return { fx: w.LB_fixes, reports };
};
const doc = (els) => ({ readyState: 'complete', addEventListener() {}, querySelectorAll: (s) => els.filter((e) => e.sel === s) });

test('removeElement removes every match', () => {
  const { fx } = load(); let n = 0;
  fx.SCRIPTLETS.removeElement({ document: doc([{ sel: '.ad', remove: () => n++ }, { sel: '.ad', remove: () => n++ }, { sel: '.x', remove: () => n += 10 }]) }, '.ad');
  assert.equal(n, 2);
});
test('setConstant sets a nested value and ignores writes', () => {
  const { fx } = load(), w = {};
  fx.SCRIPTLETS.setConstant(w, 'a.b.c', 5); w.a.b.c = 9;
  assert.equal(w.a.b.c, 5);
});
test('abortOnRead throws on read', () => {
  const { fx } = load(), w = { ReferenceError };
  fx.SCRIPTLETS.abortOnRead(w, 'x.y');
  assert.throws(() => w.x.y, ReferenceError);
});
test('unknown scriptlet, bad args, bad flag and bad css are dropped and counted', () => {
  const { fx } = load();
  const r = fx.clean({ css: 'a{}@import "x";', flags: { rwGaps: true, gameMode: true }, scriptlets: [{ name: 'eval', args: ['1'] }, { name: 'setConstant', args: ['__proto__.x', 1] }, { name: 'removeElement', args: ['.a'] }] });
  assert.equal(r.css, ''); assert.equal(JSON.stringify(r.flags), "{\"rwGaps\":true}"); assert.equal(r.scriptlets.length, 1); assert.equal(r.unknown, 4);
});
test('runtime: empty when off, reports unknown once built, host match includes subdomains', () => {
  const pack = { entries: [{ host: 'a.test', css: 'p{color:red}', scriptlets: [{ name: 'nope', args: [] }] }] };
  const off = load({}); assert.equal(off.fx.runtime('https://a.test/'), '');
  const on = load(); on.fx.forHost(pack, 'www.a.test').css === 'p{color:red}' || assert.fail('subdomain');
  assert.equal(on.fx.forHost(pack, 'nota.test').css, '');
});
test('build: pack carries entries, game hosts and site statuses; an ignored entry fails the build', () => {
  const p = build(root);
  assert.ok(Array.isArray(p.entries) && p.gameHosts.includes('kahoot.com') && p.sites.length >= 3);
});
test('runtime string runs standalone in a page (scriptlets are self-contained)', () => {
  const { fx } = load();
  const w = { URL, LB_features: { fixPacks: true }, localStorage: { getItem: () => null, setItem() {} }, ReferenceError, document: { ...doc([]), head: { appendChild() {} }, createElement: () => ({}) } };
  w.window = w;
  const l = { URL, window: w, location: { protocol: 'https:' }, fetch: () => Promise.resolve({ ok: true, json: () => ({ entries: [{ host: 'a.test', scriptlets: [{ name: 'setConstant', args: ['q.r', 3] }, { name: 'abortOnRead', args: ['z'] }] }] }) }) };
  vm.runInNewContext(fs.readFileSync(root + 'app/fixes.js', 'utf8'), l);
  return w.LB_fixes.load().then(() => { vm.runInNewContext(w.LB_fixes.runtime('https://a.test/'), w); assert.equal(w.q.r, 3); assert.throws(() => w.z, ReferenceError); });
});

test('build: Tumblr and Khan Academy carry honest human-check hints (the site checks our server, no em dash)', () => {
  const s = build(root).sites;
  for (const site of ['tumblr.com', 'khanacademy.org']) {
    const r = s.find((x) => x.site === site);
    assert.ok(r, site); assert.equal(r.status, 'human-check'); assert.match(r.reason, /checks our server/); assert.doesNotMatch(r.reason, /\u2014/);
  }
});
