// BC-5: a clearance cookie (cf_clearance and friends) is an ordinary cookie in the member's own jar:
// sent on later loads, gone at its own expiry, never visible to another browser context.
const { test, expect } = require('@playwright/test');
const http = require('http');
const net = require('net');
const { boot } = require('./helpers');

function wispMock(page) {
  return page.routeWebSocket(/\/wispmock/, (ws) => {
    const st = new Map();
    const send = (t, id, p) => { const b = Buffer.alloc(5 + p.length); b[0] = t; b.writeUInt32LE(id, 1); p.copy(b, 5); ws.send(b); };
    const cont = Buffer.alloc(4); cont.writeUInt32LE(1000); send(3, 0, cont);
    ws.onMessage((m) => {
      m = Buffer.from(m); const t = m[0], id = m.readUInt32LE(1), p = m.subarray(5);
      if (t === 1) { const c = net.connect(p.readUInt16LE(1), '127.0.0.1'); st.set(id, c); c.on('data', (d) => send(2, id, d)); c.on('close', () => send(4, id, Buffer.from([2]))); c.on('error', () => {}); }
      else if (t === 2) { const c = st.get(id); if (c) c.write(p); } else if (t === 4) { const c = st.get(id); if (c) c.destroy(); }
    });
  });
}

async function ready(page) {
  await wispMock(page);
  await boot(page, { features: { ownRelay: true, ownSockets: 4 } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate(async () => { libcurl.set_websocket('ws://127.0.0.1/wispmock'); await libcurl.load_wasm(); });
}
const load = (page, port) => page.evaluate((p) => window.LB_queueFetch('http://127.0.0.1:' + p + '/', { __nav: true }).then((r) => r.status), port);

test('BC-5: cf_clearance is kept until its own expiry and never leaks to another context', async ({ page, browser }) => {
  const seen = [];
  let n = 0;
  const web = http.createServer((req, res) => {
    seen.push(req.headers.cookie || '');
    if (++n === 2) res.setHeader('set-cookie', 'cf_clearance=pass1; Max-Age=1800; Path=/; HttpOnly');
    res.end('ok');
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const port = web.address().port;
  try {
    await ready(page);
    await load(page, port);
    await load(page, port);
    await load(page, port);
    expect(seen[0]).toBe('');
    expect(seen[1]).toBe('');
    expect(seen[2]).toContain('cf_clearance=pass1');

    // a second browser context has its own jar
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await ready(p2);
    await load(p2, port);
    expect(seen[3]).not.toContain('cf_clearance');
    await other.close();

    // 31 minutes later the member's own pass has expired
    await page.evaluate(() => { const d = Date.now.bind(Date); Date.now = () => d() + 31 * 60 * 1000; });
    await load(page, port);
    expect(seen[4]).not.toContain('cf_clearance');
  } finally {
    await new Promise((r) => web.close(r));
  }
});
