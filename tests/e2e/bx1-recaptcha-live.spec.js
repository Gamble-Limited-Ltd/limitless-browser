const { test, expect } = require('@playwright/test');
const { boot } = require('./helpers');

// BX-1 reCAPTCHA cause 4, real widget: the app's libcurl is replaced by a Node fetch (real network), so Google's own scripts and frames run through
// the proxy. Needs outbound internet: LB_RECAPTCHA_LIVE=1 only (not part of the default run).
test.skip(process.env.LB_RECAPTCHA_LIVE !== '1', 'LB_RECAPTCHA_LIVE=1 only');
test.setTimeout(120000);

const O = 'https://rc.test';
const PAGE = '<html><head><title>rc</title></head><body><p id="result">waiting</p><div class="g-recaptcha" data-sitekey="6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI" data-callback="done" data-error-callback="bad"></div>' +
  '<script>function done(t){document.getElementById("result").textContent="token:"+t.length}function bad(){document.getElementById("result").textContent="error"}</script>' +
  '<script src="https://www.google.com/recaptcha/api.js" async defer></script></body></html>';

test('reCAPTCHA v2 test key returns a token with solvableChecks on', async ({ page }) => {
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR ' + String(e.message).slice(0, 300)));
  page.on('console', (m) => { if (/error|warn/i.test(m.type()) || /^MSG/.test(m.text())) logs.push(m.text().slice(0, 300)); });
  if (process.env.LB_RC_TRACE) await page.addInitScript(() => {
    const nm = () => { try { return (window.name || (location.href || '').slice(0, 40)); } catch (e) { return '?'; } };
    const sh = (d) => { try { return JSON.stringify(d).slice(0, 80); } catch (e) { return String(d).slice(0, 40); } };
    const op = Window.prototype.postMessage; Window.prototype.postMessage = function(m, o, x) { console.log('MSG postMessage from=' + nm() + ' ' + sh(m) + ' ports=' + ((Array.isArray(o) ? o : x) || []).length); return op.apply(this, arguments); };
    addEventListener('message', (e) => console.log('MSG recv in=' + nm() + ' ' + sh(e.data) + ' ports=' + e.ports.length + ' origin=' + e.origin + ' src=' + (e.source === window ? 'self' : e.source === window.parent ? 'parent' : e.source === window.top ? 'top' : (() => { for (let i = 0; i < window.parent.length; i++) if (window.parent[i] === e.source) return 'sib' + i; return 'other'; })()) + ' me=' + (() => { for (let i = 0; i < window.parent.length; i++) if (window.parent[i] === window) return 'idx' + i; return '-'; })()), true);
  });
  await page.exposeFunction('__nodeFetch', async (url, method, headers, body) => {
    if (method === 'POST') {
      const fs = require('fs'), os = require('os'), cp = require('child_process');
      const f = os.tmpdir() + '/rc-body-' + Math.random().toString(36).slice(2);
      fs.writeFileSync(f, Buffer.from(body || '', 'base64'));
      const args = ['-s', '-i', '-m', '20', '-X', 'POST', '--data-binary', '@' + f];
      for (const [k, v] of Object.entries(headers)) if (!/^(content-length|host)$/i.test(k)) args.push('-H', k + ': ' + v);
      const out = cp.spawnSync('curl', args.concat([url]), { maxBuffer: 20e6 }).stdout;
      fs.unlinkSync(f);
      const i = out.indexOf('\r\n\r\n'); const head = out.slice(0, i).toString().split('\r\n'); const status = +head[0].split(' ')[1];
      const h = {}; head.slice(1).forEach((l) => { const j = l.indexOf(':'); if (j > 0) h[l.slice(0, j).toLowerCase()] = l.slice(j + 1).trim(); });
      delete h['content-encoding']; delete h['content-length']; delete h['transfer-encoding'];
      return { status, headers: h, body: out.slice(i + 4).toString('base64') };
    }
    try {
      const r = await fetch(url, { method, headers, body: body ? Buffer.from(body, 'base64') : undefined, redirect: 'follow' });
      const buf = Buffer.from(await r.arrayBuffer());
      const h = {}; r.headers.forEach((v, k) => { if (!/^content-(encoding|length)$/i.test(k)) h[k] = v; });
      return { status: r.status, headers: h, body: buf.toString('base64') };
    } catch (e) { return { status: 502, headers: {}, body: '' }; }
  });
  if (process.env.LB_FIX_ORIGIN) await page.addInitScript(() => { window.__fixOrigin = true; });
  await boot(page, { features: { ownRelay: true, ownSockets: 4, pageCache: false, warm: false, reqHygiene: true, solvableChecks: true } });
  await page.evaluate(([o, pg]) => {
    window.__reqs = []; const process_fix = !!window.__fixOrigin;
    window.LB_net.curl = {
      active_requests: 0, close() {}, set_connections() {},
      async fetch(url, o2) {
        window.__reqs.push((o2.method || 'GET') + ' ' + url.slice(0, 120) + (o2.method === 'POST' && o2.body ? ' BODY ' + (typeof o2.body === 'string' ? o2.body : new TextDecoder().decode(o2.body)).replace(/[A-Za-z0-9_-]{60,}/g, '<T>').slice(0, 900) : ''));
        if (url === o + '/') return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => new TextEncoder().encode(pg).buffer };
        let body = null;
        if (o2.body) { const b = typeof o2.body === 'string' ? new TextEncoder().encode(o2.body) : new Uint8Array(o2.body); let s = ''; b.forEach((c) => { s += String.fromCharCode(c); }); body = btoa(s); }
        const hh = Object.assign({}, o2.headers || {}); if (process_fix && /google\.com\/recaptcha/.test(url)) { hh.Origin = 'https://www.google.com'; hh.Referer = 'https://www.google.com/'; }
        hh['User-Agent'] = navigator.userAgent; hh['sec-ch-ua-platform'] = '"Linux"';   // harness: header UA must agree with the UA the widget reports
        const r = await window.__nodeFetch(url, o2.method || 'GET', hh, body);
        if (/api2\/(reload|userverify)/.test(url)) window.__reqs.push('HDR ' + JSON.stringify(o2.headers) + ' bodyType ' + Object.prototype.toString.call(o2.body) + ' len ' + (o2.body && (o2.body.length || o2.body.byteLength)));
        if (/api2\/(reload|userverify)/.test(url)) window.__reqs.push('RESP ' + r.status + ' ' + r.body.length + ' ' + atob(r.body).replace(/<[^>]*>/g, ' ').slice(0, 400).replace(/[^ -~]/g, '.'));
        const bin = atob(r.body); const by = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) by[i] = bin.charCodeAt(i);
        return { status: r.status, headers: new Headers(r.headers), arrayBuffer: async () => by.buffer };
      },
    };
  }, [O, PAGE]);
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => window.LB_go(u), O + '/');
  const fr = await (await page.locator('#frame').elementHandle()).contentFrame();
  await fr.waitForSelector('.g-recaptcha iframe', { timeout: 30000 });
  await page.waitForTimeout(3000);
  // click the checkbox: the anchor iframe sits at the left of the widget
  const box = await fr.locator('.g-recaptcha iframe').first().boundingBox();
  await page.mouse.click(box.x + 28, box.y + 35);
  await page.waitForTimeout(25000);
  const res = await fr.evaluate(() => document.getElementById('result').textContent);
  console.log('RESULT', res, '\nLOGS', logs.join('\n'), '\nREQS', (await page.evaluate(() => window.__reqs)).join('\n'));
  expect(res).toMatch(/^token:/);
});
