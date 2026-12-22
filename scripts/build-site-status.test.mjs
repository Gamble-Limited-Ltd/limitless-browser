import test from 'node:test';
import assert from 'node:assert/strict';
import { build, parseTable, registrable, statusOf } from './build-site-status.mjs';

const MD = `
| site | home | VPS | kind | works after one human action | date |
|---|---|---|---|---|---|
| https://www.example.com/x | blocked | ok | interstitial | yes | 2026-12-01 |
| news.example.co.uk | ok | ok | none | - | 2026-12-01 |
| shop.test | ok | slow | slow | - | 2026-12-01 |
| hard.test | blocked | blocked | captcha | no | 2026-12-01 |
`;
test('registrable domain', () => {
  assert.equal(registrable('https://www.example.com/x'), 'example.com');
  assert.equal(registrable('a.b.example.co.uk'), 'example.co.uk');
  assert.equal(registrable('localhost'), '');
});
test('statusOf', () => {
  assert.equal(statusOf('none'), 'works');
  assert.equal(statusOf('interstitial', 'yes'), 'human-check');
  assert.equal(statusOf('captcha', 'no'), 'cannot-work-here');
});
test('table rows: works omitted, shape fixed', () => {
  const r = parseTable(MD);
  assert.deepEqual(r.map((x) => [x.site, x.status]), [['example.com', 'human-check'], ['shop.test', 'slow'], ['hard.test', 'cannot-work-here']]);
  assert.ok(r.every((x) => Object.keys(x).join() === 'site,status,reason' && !/—/.test(x.reason)));
});
test('missing table still gives the seeds; seeds win', () => {
  assert.deepEqual(build('').map((x) => x.site), ['accounts.google.com', 'youtube.com', 'youtu.be', 'tumblr.com', 'fortnite.com']);
  assert.equal(build('| site | kind |\n|---|---|\n| youtube.com | slow |').filter((x) => x.site === 'youtube.com').length, 1);
});
