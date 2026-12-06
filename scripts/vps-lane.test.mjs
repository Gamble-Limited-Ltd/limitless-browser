import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inWindow, monthKey, readMeter, addBytes, canStart, START_LIMIT, STOP_LIMIT } from './vps-meter.mjs';

// December: Chicago is UTC-6 (CST).
const at = (utc) => new Date(utc);

test('window is 22:00 to 06:00 Chicago', () => {
  assert.equal(inWindow(at('2026-12-06T03:59:00Z')), false); // 21:59
  assert.equal(inWindow(at('2026-12-06T04:00:00Z')), true); // 22:00
  assert.equal(inWindow(at('2026-12-06T11:59:00Z')), true); // 05:59
  assert.equal(inWindow(at('2026-12-06T12:00:00Z')), false); // 06:00
  assert.equal(inWindow(at('2026-12-06T18:00:00Z')), false); // noon
});

test('month key uses Chicago time', () => {
  assert.equal(monthKey(at('2026-12-01T06:00:00Z')), '2026-12');
  assert.equal(monthKey(at('2026-12-01T05:59:00Z')), '2026-11');
  assert.equal(monthKey(at('2026-12-01T00:30:00Z')), '2026-11');
});

test('meter adds, resets on a new month, gates start and stop', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vps-')), 'sub', 'vps-gb.json');
  const dec = at('2026-12-10T05:00:00Z');
  assert.equal(readMeter(f, dec).bytes, 0);
  addBytes(f, 1e9, dec); addBytes(f, 2e9, dec);
  assert.equal(readMeter(f, dec).bytes, 3e9);
  assert.deepEqual(canStart(f, dec), { ok: true, used: 3e9, remaining: STOP_LIMIT - 3e9 });
  addBytes(f, START_LIMIT, dec);
  assert.equal(canStart(f, dec).ok, false);
  assert.equal(readMeter(f, at('2027-01-10T05:00:00Z')).bytes, 0); // new month
  fs.writeFileSync(f, 'not json');
  assert.equal(readMeter(f, dec).bytes, 0);
});
