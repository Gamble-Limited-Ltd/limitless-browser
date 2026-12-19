// BX-3: schema of vendor/chromematch/profiles.json (written by scripts/chromematch-capture.mjs). Run: node --test tests/unit/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const j = JSON.parse(readFileSync(new URL('../../vendor/chromematch/profiles.json', import.meta.url), 'utf8'));
const STR = ['ciphers', 'curves', 'sigAlgs', 'certCompression', 'http2Settings', 'http2PseudoOrder', 'headerOrder', 'acceptEncoding', 'ech', 'tlsExtensionOrder', 'trustAnchors'];
const NUM = ['alps', 'alpsNewCodepoint', 'permuteExtensions', 'grease', 'greaseSigalgs', 'keySharesLimit', 'sessionTicket', 'signedCertTimestamps',
  'statusRequest', 'http2WindowUpdate', 'recordSizeLimit', 'streamWeight', 'streamExclusive', 'http2NoPriority'];

test('profiles.json: majors array, engine dir exists when there are profiles', () => {
  assert.ok(Array.isArray(j.majors));
  if (j.majors.some((m) => typeof m === 'object')) {
    assert.match(j.engine, /^[\w.-]+$/);
    assert.ok(existsSync(new URL(`../../vendor/libcurl/${j.engine}/libcurl.wasm`, import.meta.url)), 'engine wasm vendored');
  }
});

test('each entry: major, source, ja4, akamai, curl options of known type', () => {
  const seen = new Set();
  for (const m of j.majors.filter((x) => typeof x === 'object')) {
    assert.ok(Number.isInteger(m.major) && m.major > 0 && !seen.has(m.major)); seen.add(m.major);
    assert.match(m.source, /\d+\.\d+/);
    assert.match(m.ja4, /^t\d\d[di]\d\d\d\d[a-z0-9]{2}_[0-9a-f]{12}_[0-9a-f]{12}$/);
    assert.match(m.akamai, /^[\d:;]+\|\d+\|[\d:,]+\|[masp,]+$/);
    for (const [k, v] of Object.entries(m.curl)) {
      if (STR.includes(k)) assert.equal(typeof v, 'string', k);
      else if (NUM.includes(k)) assert.equal(typeof v, 'number', k);
      else assert.fail(`unknown option ${k}`);
    }
    for (const k of ['ciphers', 'curves', 'sigAlgs', 'http2Settings', 'http2PseudoOrder', 'headerOrder']) assert.ok(m.curl[k], k);
    assert.ok(!('_noVerify' in m.curl), 'test-only key never ships');
    assert.ok(!/\u2014/.test(JSON.stringify(m)), 'no em dash');
  }
});
