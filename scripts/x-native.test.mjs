import test from 'node:test';
import assert from 'node:assert/strict';
import { xNative, toMarkdown } from './x-native.mjs';

const site = (cs, cl, ws, wl, extra = {}) => ({ cold: { shown: { median: cs }, load: { median: cl } }, warm: { shown: { median: ws }, load: { median: wl } }, ...extra });
const lim = { sites: { a: site(2000, 4000, 1000, 2000), b: site(900, 1000, 500, 600), c: site(100, 100, 100, 100), fx: site(1, 1, 1, 1, { fixture: true }) } };
const nat = { sites: { a: site(1000, 2000, 500, 1000), b: { blocked: true }, fx: site(1, 1, 1, 1) } };

test('ratio is limitless median over native median', () => {
  const r = xNative(lim, nat).find((x) => x.site === 'a' && x.phase === 'cold' && x.metric === 'shown');
  assert.equal(r.ratio, 2);
});
test('blocked native row has no ratio', () => {
  const r = xNative(lim, nat).filter((x) => x.site === 'b');
  assert.ok(r.length && r.every((x) => x.ratio == null && x.note === 'native blocked'));
});
test('site missing on the native side, fixtures skipped', () => {
  const rows = xNative(lim, nat);
  assert.ok(rows.filter((x) => x.site === 'c').every((x) => x.ratio == null && x.note === 'no native run'));
  assert.equal(rows.filter((x) => x.site === 'fx').length, 0);
});
test('markdown table', () => {
  const md = toMarkdown(xNative(lim, nat));
  assert.match(md, /\| a \| cold \| shown \| 2000 \| 1000 \| 2\.00x \|/);
  assert.match(md, /native blocked/);
});
