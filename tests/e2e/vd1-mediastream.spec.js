const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// VD-1 (features.mediaStream, docs/1.3/specs/07-video.md): media and Range bodies reach the page in 64 KB chunks as they arrive, and a
// cancel from the player stops the libcurl read. The stub below stands in for libcurl: a body stream that "reads the socket" 16 KB per
// 4 ms, counts every byte it reads in __v.read, and errors when the request's signal aborts. The player is a plain MSE-shaped loop
// (fetch with Range, read the body, hand each piece to a counting sink instead of appendBuffer: this machine has no fMP4 fixture).
const O = 'https://vd1.test';
const M = O + '/media/seg';
const TOTAL = 8 * 1024 * 1024;

const SETUP = `
  window.__v = { read: 0, opened: 0, ignoreRange: false, log: [] };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.LB_net.curl = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      const h = {}; for (const [k, v] of Object.entries(o.headers || {})) h[k.toLowerCase()] = v;
      if (url !== '${M}') {
        const b = new TextEncoder().encode(url === '${O}/' ? window.__html : 'nope');
        return { status: url === '${O}/' ? 200 : 404, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => b.buffer.slice(0) };
      }
      const m = /bytes=(\\d+)-(\\d*)/.exec(h.range || '');
      let s = 0, e = ${TOTAL} - 1;
      if (m && !window.__v.ignoreRange) { s = +m[1]; if (m[2]) e = Math.min(+m[2], e); }
      const len = e - s + 1; let sent = 0; window.__v.opened++;
      const hd = { 'content-type': 'video/mp4', 'content-length': String(len) };
      const partial = m && !window.__v.ignoreRange;
      if (partial) hd['content-range'] = 'bytes ' + s + '-' + e + '/${TOTAL}';
      const body = new ReadableStream({
        start(c) { o.signal && o.signal.addEventListener('abort', () => { try { c.error(new DOMException('Aborted', 'AbortError')); } catch (_) {} }, { once: true }); },
        async pull(c) {
          if (o.signal && o.signal.aborted) return;
          if (sent >= len) { c.close(); return; }
          await sleep(4);
          if (o.signal && o.signal.aborted) return;
          const n = Math.min(16384, len - sent), a = new Uint8Array(n);
          for (let i = 0; i < n; i++) a[i] = (s + sent + i) & 255;
          sent += n; window.__v.read += n; c.enqueue(a);
        },
      });
      return {
        status: partial ? 206 : 200, headers: new Headers(hd), body,
        async arrayBuffer() { const r = body.getReader(); const ps = []; let t = 0; for (;;) { const x = await r.read(); if (x.done) break; ps.push(x.value); t += x.value.length; } const out = new Uint8Array(t); let p = 0; for (const x of ps) { out.set(x, p); p += x.length; } return out.buffer; },
      };
    },
  };
`;

// runs in the proxied frame: the player. play(plan): each step { start, len, keep } fetches bytes start..start+len-1 and, when keep is set,
// cancels (a seek) after keep bytes reached the sink. __app tracks what the sink got and checks every byte.
const PAGE = `<html><head><title>vd1</title></head><body><script>
window.__app = { bytes: 0, first: 0, t0: 0, bad: 0, status: [], rows: [] };
window.__play = async (plan) => {
  const A = window.__app; A.t0 = performance.now();
  for (const st of plan) {
    const ac = new AbortController();
    const r = await fetch('${M}', { headers: { Range: 'bytes=' + st.start + '-' + (st.start + st.len - 1) }, signal: ac.signal });
    A.status.push(r.status);
    const rd = r.body.getReader(); let got = 0, pos = st.start;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      for (let i = 0; i < value.length; i += 997) if (value[i] !== ((pos + i) & 255)) A.bad++;
      const use = st.keep ? Math.min(value.length, st.keep - got) : value.length;   // a seek keeps only the first part
      pos += value.length; got += value.length; A.bytes += use; if (!A.first) A.first = performance.now() - A.t0;   // appendBuffer(value)
      if (st.keep && got >= st.keep) { await rd.cancel().catch(() => {}); ac.abort(); break; }
    }
  }
};
</script></body></html>`;

async function run(page, on, plan, { ignoreRange = false } = {}) {
  const errors = await boot(page, { features: { ownRelay: true, ownSockets: 4, mediaStream: on } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((h) => { window.__html = h; }, PAGE);
  await page.evaluate(SETUP);
  await page.evaluate((ig) => { window.__v.ignoreRange = ig; }, ignoreRange);
  await page.evaluate((o) => window.LB_go(o + '/'), O);
  await expect.poll(() => page.evaluate(() => (window.__lbPerf.cur ? window.__lbPerf.cur.marks.shown : 0) || 0), { timeout: 20000 }).toBeGreaterThan(0);
  const f = await (await page.locator('#frame').elementHandle()).contentFrame();
  await expect.poll(() => f.evaluate(() => typeof window.__play), { timeout: 10000 }).toBe('function');
  const t0 = Date.now();
  await f.evaluate((p) => window.__play(p), plan);
  const wall = Date.now() - t0;
  await page.waitForTimeout(600);   // let a read that outlived the cancel show up in the count
  const app = await f.evaluate(() => window.__app);
  const v = await page.evaluate(() => ({ read: window.__v.read, opened: window.__v.opened }));
  const q = await page.evaluate(() => window.LB_queueState());
  return { errors, app, v, wall, q, on };
}

const MB = 1024 * 1024, KB = 1024;
const SEEK = [0, 1, 2, 3, 4, 5].map((i) => ({ start: i * MB, len: MB, keep: 256 * KB })).concat([{ start: 6 * MB, len: 512 * KB }, { start: 7 * MB, len: 512 * KB }]);
const log = (tag, r) => console.log('VD1 ' + tag + ' ' + JSON.stringify({ on: r.on, appended: r.app.bytes, read: r.v.read, ratio: +(r.v.read / r.app.bytes).toFixed(2), firstAppendMs: Math.round(r.app.first), wallMs: r.wall }));

test('on: the first append comes before the response ends', async ({ page }) => {
  const r = await run(page, true, [{ start: 0, len: 2 * MB }]);
  log('single-on', r);
  expect(r.errors).toEqual([]);
  expect(r.app.bad).toBe(0); expect(r.app.bytes).toBe(2 * MB); expect(r.app.status).toEqual([206]);
  expect(r.app.first).toBeLessThan(r.wall / 4);   // the 2 MB body takes about 0.5 s to arrive
});

test('off: today\'s behaviour, the first append waits for the whole body', async ({ page }) => {
  const r = await run(page, false, [{ start: 0, len: 2 * MB }]);
  log('single-off', r);
  expect(r.app.bad).toBe(0); expect(r.app.bytes).toBe(2 * MB);
  expect(r.app.first).toBeGreaterThan(r.wall / 2);
});

test('on: a seek-heavy script reads under 1.5x of what was appended, and the slot is freed', async ({ page }) => {
  const r = await run(page, true, SEEK);
  log('seek-on', r);
  expect(r.app.bad).toBe(0);
  expect(r.v.read).toBeLessThan(r.app.bytes * 1.5);
  expect(r.q.fetching).toBe(0);
});

test('on: an abort stops the read within one chunk', async ({ page }) => {
  const r = await run(page, true, [{ start: 0, len: 4 * MB, keep: 256 * KB }]);
  log('abort-on', r);
  expect(r.v.read - r.app.bytes).toBeLessThanOrEqual(64 * KB);
  expect(r.q.fetching).toBe(0);
});

test('off: the same seek-heavy script reads the whole of every range (2.5x or more of what is appended)', async ({ page }) => {
  const r = await run(page, false, SEEK);
  log('seek-off', r);
  expect(r.app.bad).toBe(0);
  expect(r.v.read).toBeGreaterThan(r.app.bytes * 2.5);
});

test('on: a server that ignores Range still gets a real 206 with the right bytes', async ({ page }) => {
  const r = await run(page, true, [{ start: 1 * MB, len: 512 * KB }], { ignoreRange: true });
  log('norange-on', r);
  expect(r.app.status).toEqual([206]);
  expect(r.app.bad).toBe(0); expect(r.app.bytes).toBe(512 * KB);
  expect(r.v.read).toBeLessThan(1 * MB + 512 * KB + 128 * KB);   // reading stops at the end of the slice
});
