import test from 'node:test';
import assert from 'node:assert/strict';
import { toMarkdown } from './botcheck-table.mjs';

const run = (challenge, extra = {}) => ({ loaded: !challenge || challenge === 'none', challenge, ...extra });
const home = { sites: { a: { runs: [run('none'), run('none')] }, b: { runs: [run('card'), run('none'), run('card', { skipped: true })] }, c: { runs: [run('vendor')] } } };
const vps = { sites: { a: { runs: [run('card')] } } };
const md = toMarkdown({ home, vps, after: { a: 'yes' }, date: '2026-12-12' });

test('rows: counts, kind, after-action column', () => {
  assert.match(md, /\| a \| none \| card \(1 of 1\) \| card \| yes \| 2026-12-12 \|/);
  assert.match(md, /\| b \| card \(1 of 2\) \| not run \| card \| not measured \|/);
});
test('missing vantage reads not run', () => assert.match(md, /\| c \| vendor \(1 of 1\) \| not run \|/));
test('challenges per 100 loads, skipped reps ignored', () => {
  assert.match(md, /Home \(rehearsal\): challenges per 100 loads: 40 \(2 of 5\)/);
  assert.match(md, /VPS: challenges per 100 loads: 100 \(1 of 1\)/);
});
test('no VPS data at all', () => assert.match(toMarkdown({ home, date: 'd' }), /VPS: challenges per 100 loads: not run/));
test('no em dashes', () => assert.ok(!md.includes('—')));

test('BC-9 reads the table by web address, not by suite name', async () => {
  const { toMarkdown } = await import('./botcheck-table.mjs');
  const { parseTable } = await import('./build-site-status.mjs');
  const home = { sites: { bbc: { url: 'https://www.bbc.com/news', runs: [{ challenge: 'card', loaded: false }] } } };
  const rows = parseTable(toMarkdown({ home, date: '2026-12-12' }));
  assert.deepEqual(rows.map((r) => r.site), ['bbc.com']);
});
