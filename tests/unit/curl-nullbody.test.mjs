// libcurl glue create_response: a 304 (or other null-body status) must not throw. It threw "Response with null body status cannot have body",
// uncaught in the curlWorker, which killed the worker so every later session fell back to the main thread.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../vendor/libcurl/0.7.5/libcurl-glue.js', import.meta.url), 'utf8');
const start = src.indexOf('static create_response(');
let i = src.indexOf('{', start), depth = 0, end = i;
for (; end < src.length; end++) { if (src[end] === '{') depth++; else if (src[end] === '}' && --depth === 0) break; }
const body = src.slice(i + 1, end);
const createResponse = new Function('status_messages', 'response_data', 'response_info', body).bind(null, {});

for (const status of [204, 205, 304]) {
  test(`null-body status ${status} gives an empty Response`, async () => {
    const r = createResponse(new Uint8Array([1, 2]), { status, headers: [['etag', 'x']] });
    assert.equal(r.status, status);
    assert.equal(await r.text(), '');
    assert.equal(r.headers.get('etag'), 'x');
  });
}

test('a 200 keeps its body', async () => {
  const r = createResponse(new Uint8Array([104, 105]), { status: 200, headers: [] });
  assert.equal(await r.text(), 'hi');
});
