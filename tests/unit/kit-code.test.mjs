import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decode, rows } from '../../scripts/kit-decode.mjs';

// the encoder lives inline in index.html (bench page); pull it out between its markers
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const src = html.split('// LBK1 begin')[1].replace(/^.*\n/, '').split('// LBK1 end')[0];
const lbkEncode = new Function(src + '; return lbkEncode;')();

const row = (i) => ({ site: 'https://www.some-long-site-name-' + i + '.example.com/path', curlWorker: 'on', cold: { shown: 4123 + i, load: 'timed out at load event', diag: { stage: 'shown' } }, warm: { shown: 900, load: 1500, diag: { stage: 'load' } }, native: { firstBytes: 210 } });
const result = (n) => ({ mode: 'quick', stopped: false, header: { build: 'abcdef1234', version: '1.10.0', deviceMemory: 4, cores: 4, ua: 'x'.repeat(200) },
  rows: Array.from({ length: n }, (_, i) => row(i)),
  memory: { tabsOpened: 10, jsHeap: { used: 52428800 }, uaMemory: { bytes: 314572800 }, awake: 4, sleeping: 6 },
  game: { off: { medianFps: 30, pctOver50: 12, longestMs: 180, frames: 600, engaged: false }, on: { medianFps: 48, pctOver50: 3, longestMs: 90, frames: 900, engaged: true } } });

test('round trip keeps stages and numbers', () => {
  const o = decode(lbkEncode(result(3)));
  assert.equal(o.b, 'abcdef1'); assert.equal(o.d, 4);
  assert.deepEqual(o.r[0].slice(0, 5), ['some-long-site-name-0.example.com', 1, 's', 4123, null]);
  assert.equal(o.mem[1], 50); assert.equal(o.g[1][0], 48);
  assert.match(rows(o).join('\n'), /some-long-site-name-1\.example\.com \| curlWorker on \| cold shown shown 4\.1s load -/);
});

test('16 sites stay under 1500 chars and keep every stage', () => {
  const code = lbkEncode(result(16));
  assert.ok(code.length <= 1500, 'length ' + code.length);
  const o = decode(code);
  assert.equal(o.r.length, 16);
  assert.ok(o.r.every((r) => r[2] === 's'));
});

test('bad code is refused', () => assert.throws(() => decode('hello')));
