const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { boot, LEGACY_FEATURES } = require('./helpers');

// BF-8: what reaches the network layer (method, Content-Type, exact bytes) for every upload path.
// Plain broken cases are fixed for everyone; changes to paths that worked sit behind features.uploadFix.
const O = 'https://bf8.test';
const PAGE = fs.readFileSync(path.join(__dirname, '../fixtures/sites/upload/index.html'), 'utf8');

// The stub builds the body and Content-Type with libcurl.js's own create_options, so the bytes are the ones it would send.
const STUB = (html) => {
  const Real = libcurl.HTTPSession;
  const net = window.__net = { log: [], script: {} };
  const session = {
    active_requests: 0, close() {}, set_connections() {},
    async fetch(url, o) {
      const e = { url, method: o.method || 'GET', aborted: false, signal: o.signal };
      net.log.push(e);
      if (o.signal) o.signal.addEventListener('abort', () => { e.aborted = true; });
      const p = { ...o, headers: { ...(o.headers || {}) } };
      delete p.signal;
      e.body = (await Real.create_options(p)) || new Uint8Array(0);
      e.headers = Object.fromEntries(Object.entries(p.headers).map(([k, v]) => [k.toLowerCase(), v]));
      const r = net.script[new URL(url).pathname] || (url.endsWith('.test/') ? { headers: { 'content-type': 'text/html' }, body: html } : { headers: { 'content-type': 'text/html' }, body: '<html><body><div id="done">done</div></body></html>' });
      if (r.fail) { const n = r.fail; delete r.fail; throw new TypeError(n); }
      if (r.delay) await new Promise((ok) => setTimeout(ok, r.delay));
      const bytes = new TextEncoder().encode(r.body || 'ok');
      return { status: r.status || 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => bytes.buffer.slice(0) };
    },
  };
  window.LB_net.curl = session;
  libcurl.HTTPSession = function () { return session; };
  window.__sent = async (p) => {
    const all = net.log.filter((x) => new URL(x.url).pathname === p && x.body);
    const e = all[0];
    if (!e) return { count: 0 };
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', e.body))).map((b) => b.toString(16).padStart(2, '0')).join('');
    return { count: all.length, method: e.method, type: e.headers['content-type'] || '', len: e.body.length, sha, text: e.body.length < 20000 ? new TextDecoder().decode(e.body) : '', aborted: e.aborted };
  };
};

async function load(page, extra = {}) {
  await boot(page, { features: { ...LEGACY_FEATURES, ...extra } });
  await page.evaluate(STUB, PAGE);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  await page.waitForFunction(() => window.__net.log.length > 0);
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('#ok', { state: 'attached' });
  await fr.evaluate(() => {
    window.xhr = (p, body, setup) => new Promise((ok) => {
      const x = new XMLHttpRequest(); x.open('POST', p); if (setup) setup(x);
      x.onload = () => ok('load'); x.onerror = () => ok('error'); x.send(body);
    });
    window.file = (s = 'héllo', n = 'a é.txt', t = 'text/plain') => new File([s], n, { type: t });
  });
  return fr;
}
const sent = async (page, p) => {
  await expect.poll(() => page.evaluate((q) => window.__sent(q).then((s) => s.count), p)).toBeGreaterThan(0);
  return page.evaluate((q) => window.__sent(q), p);
};
const file = (name, s, filename, type) => `Content-Disposition: form-data; name="${name}"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n${s}`;
const field = (name, s) => `Content-Disposition: form-data; name="${name}"\r\n\r\n${s}`;
function expectMultipart(s, parts) {
  const m = /^multipart\/form-data; boundary=(.+)$/.exec(s.type);
  expect(m, s.type).not.toBeNull();
  expect(s.text).toBe(parts.map((p) => `--${m[1]}\r\n${p}\r\n`).join('') + `--${m[1]}--\r\n`);
}
const URLENC = /^application\/x-www-form-urlencoded/;
const payload = { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('héllo') };
const png = { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from('PNGDATA') };

// ── file inputs, drop, paste: the page gets the files ──
test('file inputs: single, multiple, accept and directory reach the page and upload', async ({ page }, info) => {
  const fr = await load(page);
  const dir = info.outputPath('folder');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'x.txt'), 'xx');
  await fr.locator('#one').setInputFiles(payload);
  await fr.locator('#many').setInputFiles([payload, png]);
  await fr.locator('#img').setInputFiles(png);
  await fr.locator('#dir').setInputFiles(dir);
  const seen = await fr.evaluate(() => ({
    one: one.files[0].name, many: many.files.length, accept: img.accept,
    dir: dir.files[0].webkitRelativePath,
  }));
  expect(seen).toEqual({ one: 'a.txt', many: 2, accept: 'image/*,.pdf', dir: 'folder/x.txt' });
  await fr.evaluate(() => { const fd = new FormData(); for (const f of many.files) fd.append('m', f); return fetch('/up', { method: 'POST', body: fd }); });
  const s = await sent(page, '/up');
  expect(s.method).toBe('POST');
  expectMultipart(s, [file('m', 'héllo', 'a.txt', 'text/plain'), file('m', 'PNGDATA', 'p.png', 'image/png')]);
});

test('drag-drop: DataTransfer files and items, then upload', async ({ page }) => {
  const fr = await load(page);
  const seen = await fr.evaluate(async () => {
    const dt = new DataTransfer(); dt.items.add(file('dropped', 'd.txt'));
    drop.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    drop.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await fetch('/up', { method: 'PUT', body: got.drop.items[0].file });
    return { files: got.drop.files.map((f) => f.name), items: got.drop.items.map((i) => i.kind + ':' + i.type) };
  });
  expect(seen).toEqual({ files: ['d.txt'], items: ['file:text/plain'] });
  expect(await sent(page, '/up')).toMatchObject({ method: 'PUT', type: 'text/plain', text: 'dropped' });
});

test('paste an image, then upload', async ({ page }) => {
  const fr = await load(page);
  await fr.evaluate(async () => {
    const dt = new DataTransfer(); dt.items.add(file('PNGDATA', 'p.png', 'image/png'));
    document.getElementById('paste').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
    await fetch('/up', { method: 'POST', body: got.paste });
  });
  expect(await sent(page, '/up')).toMatchObject({ type: 'image/png', text: 'PNGDATA' });
});

// ── fetch and XHR bodies that must pass with the switch off and on ──
const BINARY = [
  ['File', 'file("héllo","a.txt","text/x-a")', 'text/x-a', 'héllo'],
  ['Blob', 'new Blob(["blob!"],{type:"application/x-b"})', 'application/x-b', 'blob!'],
  ['ArrayBuffer', 'new TextEncoder().encode("buffer").buffer', '', 'buffer'],
  ['typed array view', 'new TextEncoder().encode("xxviewxx").subarray(2,6)', '', 'view'],
  ['string', '"plain"', 'text/plain;charset=UTF-8', 'plain'],
];
for (const on of [false, true]) {
  test(`fetch and XHR binary and string bodies, uploadFix ${on}`, async ({ page }) => {
    const fr = await load(page, { uploadFix: on });
    for (const [i, [name, expr, type, text]] of BINARY.entries()) {
      await fr.evaluate(([e, n]) => fetch('/f' + n, { method: 'POST', body: eval(e) }), [expr, i]);
      await fr.evaluate(([e, n]) => xhr('/x' + n, eval(e)), [expr, i]);
      for (const p of ['/f' + i, '/x' + i]) expect(await sent(page, p), name + ' ' + p).toMatchObject({ count: 1, method: 'POST', type, text });
    }
  });
}

// ── FormData with files and blobs: plainly broken before, fixed for everyone ──
const FD = 'const fd=new FormData(); fd.append("t","v"); fd.append("b",new Blob(["bb"],{type:"a/b"})); fd.append("f",file("héllo","n.txt"));';
const FD_PARTS = [field('t', 'v'), file('b', 'bb', 'blob', 'a/b'), file('f', 'héllo', 'n.txt', 'text/plain')];
for (const via of ['fetch', 'xhr', 'Request']) {
  test(`FormData with Blob and File keeps bytes, names and types (${via})`, async ({ page }) => {
    const fr = await load(page);
    await fr.evaluate(([code, v]) => {
      const fd = new Function(code + 'return fd;')();
      if (v === 'xhr') return xhr('/up', fd);
      return v === 'Request' ? fetch(new Request('/up', { method: 'POST', body: fd })) : fetch('/up', { method: 'POST', body: fd });
    }, [FD, via]);
    const s = await sent(page, '/up');
    expect(s.count).toBe(1);
    expectMultipart(s, FD_PARTS);
  });
}

test('Request object with a Blob body and headers', async ({ page }) => {
  const fr = await load(page);
  await fr.evaluate(() => fetch(new Request('/up', { method: 'PATCH', body: new Blob(['req'], { type: 'a/r' }) })));
  expect(await sent(page, '/up')).toMatchObject({ method: 'PATCH', type: 'a/r', text: 'req' });
});

test('Request object with a binary body arrives byte for byte', async ({ page }) => {
  const fr = await load(page);
  await fr.evaluate(() => fetch(new Request('/up', { method: 'POST', body: new Uint8Array(256).map((_, i) => i) })));
  await sent(page, '/up');
  expect(await page.evaluate(() => Array.from(window.__net.log.find((x) => x.url.endsWith('/up')).body))).toEqual(Array.from({ length: 256 }, (_, i) => i));
});

test('XHR with URLSearchParams body is sent, not an error', async ({ page }) => {
  const fr = await load(page);
  expect(await fr.evaluate(() => xhr('/up', new URLSearchParams({ a: '1 2' })))).toBe('load');
  expect(await sent(page, '/up')).toMatchObject({ text: 'a=1+2' });
});

// ── paths that worked today: change only with uploadFix ──
test('uploadFix off: URLSearchParams and text-only FormData are sent as before', async ({ page }) => {
  const fr = await load(page);
  await fr.evaluate(async () => {
    await fetch('/p', { method: 'POST', body: new URLSearchParams({ a: '1 2' }) });
    const fd = new FormData(); fd.append('a', '1');
    await fetch('/d', { method: 'POST', body: fd });
    await xhr('/x', fd);
  });
  for (const p of ['/p', '/d', '/x']) expect(await sent(page, p)).toMatchObject({ type: 'text/plain;charset=UTF-8', text: p === '/p' ? 'a=1+2' : 'a=1' });
});

test('uploadFix on: URLSearchParams and text-only FormData match Chrome', async ({ page }) => {
  const fr = await load(page, { uploadFix: true });
  await fr.evaluate(async () => {
    await fetch('/p', { method: 'POST', body: new URLSearchParams({ a: '1 2' }) });
    await xhr('/xp', new URLSearchParams({ a: '1 2' }));
    const fd = new FormData(); fd.append('a', '1');
    await fetch('/d', { method: 'POST', body: fd });
    await xhr('/x', fd);
  });
  for (const p of ['/p', '/xp']) expect(await sent(page, p)).toMatchObject({ type: 'application/x-www-form-urlencoded;charset=UTF-8', text: 'a=1+2' });
  for (const p of ['/d', '/x']) expectMultipart(await sent(page, p), [field('a', '1')]);
});

// ── plain HTML forms ──
async function submit(page, { on = false, enctype, files = payload, how = 'click' }) {
  const fr = await load(page, { uploadFix: on });
  if (enctype) await fr.evaluate((e) => form.setAttribute('enctype', e), enctype);
  if (files) await fr.locator('#ff').setInputFiles(files);
  if (how === 'click') await fr.locator('#go').click(); else await fr.evaluate(() => form.submit());
  return sent(page, '/submit');
}
const T = 'hi there&é';
for (const how of ['click', 'submit()']) {
  test(`form POST multipart with a file (${how})`, async ({ page }) => {
    const s = await submit(page, { enctype: 'multipart/form-data', how });
    expect(s).toMatchObject({ count: 1, method: 'POST' });
    expectMultipart(s, [field('t', T), file('f', 'héllo', 'a.txt', 'text/plain')]);
  });
}
test('form POST urlencoded sends the file name, not [object File]', async ({ page }) => {
  const s = await submit(page, {});
  expect(s.type).toMatch(URLENC);
  expect(s.text).toBe('t=hi+there%26%C3%A9&f=a.txt');
});
test('form POST multipart without a file: urlencoded as before while off', async ({ page }) => {
  const s = await submit(page, { enctype: 'multipart/form-data', files: null });
  expect(s.type).toMatch(URLENC);
  expect(s.text).toBe('t=hi+there%26%C3%A9&f=');
});
test('form POST multipart without a file, uploadFix on', async ({ page }) => {
  const s = await submit(page, { on: true, enctype: 'multipart/form-data', files: null });
  expectMultipart(s, [field('t', T), file('f', '', '', 'application/octet-stream')]);
});
test('form POST text/plain: urlencoded while off', async ({ page }) => {
  const s = await submit(page, { enctype: 'text/plain' });
  expect(s.type).toMatch(URLENC);
});
test('form POST text/plain, uploadFix on', async ({ page }) => {
  const s = await submit(page, { on: true, enctype: 'text/plain' });
  expect(s).toMatchObject({ type: 'text/plain', text: `t=${T}\r\nf=a.txt\r\n` });
});

// ── size, progress, abort, beacon ──
test('multipart over 10 MB arrives whole, even when the site answers slowly', async ({ page }) => {
  const fr = await load(page);
  await page.evaluate(() => { window.__net.script['/up'] = { delay: 1500, body: 'ok' }; window.LB_deadlines.connect = 700; });
  const out = await fr.evaluate(async () => {
    const data = new Uint8Array(11 * 1024 * 1024).map((_, i) => i % 251);
    const fd = new FormData(); fd.append('f', new File([data], 'big.bin'));
    const r = await fetch('/up', { method: 'POST', body: fd });
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).map((b) => b.toString(16).padStart(2, '0')).join('');
    return { status: r.status, size: data.length, sha };
  });
  const s = await sent(page, '/up');
  expect(out.status).toBe(200);
  expect(s.count).toBe(1);
  const boundary = s.type.split('boundary=')[1];
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="f"; filename="big.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`;
  expect(s.len).toBe(head.length + out.size + `\r\n--${boundary}--\r\n`.length);
  const inner = await page.evaluate(async ([from, n]) => {
    const e = window.__net.log.find((x) => x.url.endsWith('/up'));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', e.body.slice(from, from + n)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  }, [head.length, out.size]);
  expect(inner).toBe(out.sha);
});

test('XHR upload progress reaches listeners and on* handlers', async ({ page }) => {
  const fr = await load(page);
  const ev = await fr.evaluate(async () => {
    const out = [];
    const fd = new FormData(); fd.append('f', file('x'.repeat(5000)));
    await xhr('/up', fd, (x) => {
      x.upload.onprogress = (e) => out.push('on:' + (e.loaded === e.total && e.total > 5000));
      x.upload.onload = () => out.push('onload');
      x.upload.onloadend = () => out.push('onloadend');
      x.upload.addEventListener('progress', (e) => out.push('l:' + (e.total > 5000)));
    });
    return out;
  });
  expect(ev).toEqual(['on:true', 'l:true', 'onload', 'onloadend']);
});

test('aborting an upload stops it on the network and fires no load', async ({ page }) => {
  const fr = await load(page);
  await page.evaluate(() => { window.__net.script['/a'] = window.__net.script['/b'] = { delay: 3000 }; });
  await fr.evaluate(() => {
    window.ev = [];
    const x = new XMLHttpRequest(); x.open('POST', '/a'); window.x = x;
    x.onload = () => ev.push('load'); x.onabort = () => ev.push('abort'); x.upload.onabort = () => ev.push('uabort');
    x.send(new Blob(['a']));
    window.ac = new AbortController();
    fetch('/b', { method: 'POST', body: new Blob(['b']), signal: ac.signal }).catch((e) => ev.push(e.name));
  });
  await sent(page, '/a'); await sent(page, '/b');
  await fr.evaluate(() => { x.abort(); ac.abort(); });
  await expect.poll(() => page.evaluate(() => window.__net.log.filter((e) => /\/[ab]$/.test(e.url) && e.aborted).length)).toBe(2);
  await page.waitForTimeout(3500);
  expect((await fr.evaluate(() => ev)).sort()).toEqual(['AbortError', 'abort', 'uabort']);
});

test('sendBeacon keeps Blob bytes and sends FormData files', async ({ page }) => {
  const fr = await load(page, { upFixes: true });
  await fr.evaluate(() => {
    navigator.sendBeacon('/b', new Blob(['beacon'], { type: 'a/beacon' }));
    const fd = new FormData(); fd.append('f', file('bb', 'n.txt'));
    navigator.sendBeacon('/d', fd);
  });
  expect(await sent(page, '/b')).toMatchObject({ method: 'POST', type: 'a/beacon', text: 'beacon' });
  expectMultipart(await sent(page, '/d'), [file('f', 'bb', 'n.txt', 'text/plain')]);
});

test('event-stream request with a streamed Request body is not sent as base64', async ({ page }) => {
  const fr = await load(page);
  await fr.evaluate(() => { fetch(new Request('/up', { method: 'POST', body: 'sse', headers: { accept: 'text/event-stream' } })); });
  const s = await sent(page, '/up');
  expect(s.text).toBe('sse');
});

// ── never twice ──
test('a POST answered 404 is not sent again through another relay', async ({ page }) => {
  const fr = await load(page);
  await page.evaluate(() => { const pre = (Object.keys(localStorage).find((k) => k.endsWith(':limitless:wisp:last-working:v1')) || '').split('limitless:')[0]; localStorage.setItem(pre + 'limitless:fallback:wisp', 'wss://other.test/wisp/'); window.__net.script['/up'] = { status: 404 }; });
  expect(await fr.evaluate(() => fetch('/up', { method: 'POST', body: 'once' }).then((r) => r.status))).toBe(404);
  expect((await sent(page, '/up')).count).toBe(1);
});

test('a dropped POST is not replayed with errClass off', async ({ page }) => {
  const fr = await load(page, { errClass: false });
  await page.evaluate(() => { window.__net.script['/up'] = { fail: 'connection reset' }; });
  await fr.evaluate(() => fetch('/up', { method: 'POST', body: 'once' }).catch(() => {}));
  await page.waitForTimeout(1500);
  expect((await sent(page, '/up')).count).toBe(1);
});

test('two PUTs to one URL are both sent', async ({ page }) => {
  const fr = await load(page);
  await page.evaluate(() => { window.__net.script['/up'] = { delay: 400 }; });
  await fr.evaluate(() => Promise.all(['one', 'two'].map((b) => fetch('/up', { method: 'PUT', body: b }))));
  expect(await page.evaluate(() => window.__net.log.filter((x) => x.url.endsWith('/up')).length)).toBe(2);
});
