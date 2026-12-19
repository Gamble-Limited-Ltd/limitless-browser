// TS-11: commit picking for scripts/bisect.mjs. Run: node --test tests/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { bisect, maxProbes } from '../../scripts/lib/bisect.mjs';

const commits = Array.from({ length: 11 }, (_, i) => `c${i}`);
for (const planted of [0, 4, 10]) {
  test(`finds planted commit c${planted}`, async () => {
    const r = await bisect(commits, (c) => Number(c.slice(1)) >= planted);
    assert.equal(r.culprit, `c${planted}`);
    assert.ok(r.probed.length <= maxProbes(commits.length));
  });
}
test('single commit needs no probe', async () => {
  const r = await bisect(['x'], () => { throw new Error('probed'); });
  assert.deepEqual(r, { culprit: 'x', probed: [] });
});
