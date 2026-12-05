import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlocklisted, siteRow, toTable } from './direct-loads.mjs';

const bl = new Set(['ads.example.net', 'tracker.io']);

test('blocklist matches the host and its parent domains only', () => {
  assert.ok(isBlocklisted('ads.example.net', bl));
  assert.ok(isBlocklisted('x.y.tracker.io', bl));
  assert.ok(!isBlocklisted('example.net', bl));
  assert.ok(!isBlocklisted('cdn.site.com', bl));
});

test('needed vs junk split of cspBlocked, direct is the worst run', () => {
  const r = siteRow('s', { cspBlocked: { 'cdn.site.com': 2, 'tracker.io': 5 }, runs: [{ direct: { n: 3 } }, { direct: { n: 7 } }, {}] }, bl, '2026-12-05');
  assert.deepEqual(r, { site: 's', needed: 2, junk: 5, direct: 7, fallback: null, date: '2026-12-05' });
});

test('no lockdown data stays unknown, not zero', () => {
  const r = siteRow('s', { runs: [{ direct: { n: 0 } }] }, bl, 'd');
  assert.equal(r.needed, null); assert.equal(r.junk, null); assert.equal(r.direct, 0);
});

test('table rows', () => {
  const t = toTable([{ site: 's', needed: 2, junk: 5, direct: 7, fallback: null, date: 'd' }, { site: 't', needed: null, junk: null, direct: null, fallback: 1, date: 'd' }]);
  assert.match(t, /\| s \| 2 \| 5 \| 7 \| - \| d \|/);
  assert.match(t, /\| t \| - \| - \| - \| 1 \| d \|/);
});
