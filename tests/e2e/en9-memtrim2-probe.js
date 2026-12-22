// EN-9 memory probe: 10 tabs of heavy local pages through the real libcurl Worker and a local WISP relay.
// Numbers: JS heap after GC (CDP), live blob URLs and their bytes, renderer private memory (/proc).
const fs = require('fs');
const http = require('http');
const { boot } = require('./helpers');
const { startWisp } = require('./wispserver');

const fill = (n) => 'x'.repeat(n);
// ~600 KB of HTML, 4 unique scripts of ~150 KB, 8 images of ~100 KB, one window variable that shows the page is alive
function page(i) {
  const rows = Array.from({ length: 2500 }, (_, r) => `<div class="row"><span>tab ${i} row ${r}</span> <a href="/p${i}?r=${r}">${fill(150)}</a></div>`).join('');
  const s = Array.from({ length: 4 }, (_, k) => `<script src="/s${i}_${k}.js"></script>`).join('');
  const im = Array.from({ length: 8 }, (_, k) => `<img src="/i${i}_${k}.bmp" width="40" height="40">`).join('');
  return `<!DOCTYPE html><html><head><title>t${i}</title>${s}</head><body><input id="in">${im}${rows}</body></html>`;
}
const script = (name) => Array.from({ length: 1100 }, (_, i) => `function f_${name}_${i}(){ var a = window.location.href; var b = document.location; return "${name}-${i}" + a + b; }`).join('\n');
function bmp(seed) {   // 24-bit BMP, ~100 KB
  const w = 185, h = 180, row = (w * 3 + 3) & ~3, b = Buffer.alloc(54 + row * h, seed & 255);
  b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(0, 6); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22);
  b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.fill(0, 30, 54);
  return b;
}

async function serve() {
  const wisp = await startWisp();
  const web = http.createServer((req, res) => {
    let m;
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=600', 'content-length': Buffer.byteLength(body) }); res.end(body); };
    if ((m = /^\/p(\d+)/.exec(req.url))) send('text/html', page(+m[1]));
    else if ((m = /^\/s(\d+_\d+)\.js/.exec(req.url))) send('application/javascript', script(m[1]));
    else if ((m = /^\/i(\d+)_(\d+)\.bmp/.exec(req.url))) send('image/bmp', bmp(+m[1] * 8 + +m[2]));
    else if (req.url === '/slow') { res.writeHead(200, { 'content-length': 10 }); res.write('abc'); }
    else send('text/plain', 'hello ' + req.url);
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  return { wisp, base: 'http://127.0.0.1:' + web.address().port, async close() { web.closeAllConnections(); await new Promise((r) => web.close(r)); await wisp.close(); } };
}

// runs in every frame: count live blob URLs and their bytes; deviceMemory 4
const INIT = (mem) => {
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => mem });
  const live = window.__blobs = new Map();
  const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b) => { const u = c(b); live.set(u, (b && b.size) || 0); return u; };
  URL.revokeObjectURL = (u) => { live.delete(u); r(u); };
};

async function open(page, srv, features, { deviceMemory = 4 } = {}) {
  const errors = await boot(page, { init: INIT, arg: deviceMemory, features: { ownRelay: true, ownSockets: 4, curlWorker: true, memTrim: true, ...features } });
  await page.evaluate(() => window.LB_featuresReady);
  await page.evaluate((u) => { const swap = window.LB_swapSession; window.LB_swapSession = () => swap(u); return swap(u); }, srv.wisp.url);
  return errors;
}

async function load(page, url) {
  await page.evaluate((u) => window.LB_go(u), url);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 30000 });
}

async function tenTabs(page, srv) {
  for (let i = 0; i < 10; i++) {
    if (i) await page.locator('#newTab').click();
    await load(page, srv.base + '/p' + i);
  }
  await page.waitForTimeout(6000);   // past the revoke delays
}

function privateMB(pid) {
  try { const t = fs.readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'); return [...t.matchAll(/^Private_(?:Clean|Dirty):\s+(\d+)/gm)].reduce((a, m) => a + +m[1], 0) / 1024; } catch (_) { return 0; }
}

async function measure(page, browser) {
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const heap = await cdp.send('Runtime.getHeapUsage');
  await cdp.detach();
  const sum = () => { const m = window.__blobs || new Map(); return [m.size, [...m.values()].reduce((a, b) => a + b, 0)]; };
  const top = await page.evaluate(sum);
  const frame = await page.frames().filter((f) => f !== page.mainFrame()).reduce(async (acc, f) => { const a = await acc; const [n, b] = await f.evaluate(sum).catch(() => [0, 0]); return [a[0] + n, a[1] + b]; }, Promise.resolve([0, 0]));
  const bcdp = await browser.newBrowserCDPSession();
  const { processInfo } = await bcdp.send('SystemInfo.getProcessInfo');
  await bcdp.detach();
  const mb = (n) => Math.round(n / 1048576 * 10) / 10;
  return {
    heapMB: mb(heap.usedSize), backingMB: mb(heap.backingStorageSize || 0),
    blobs: top[0] + frame[0], blobMB: mb(top[1] + frame[1]),
    rendererMB: Math.round(processInfo.filter((p) => p.type === 'renderer').reduce((a, p) => a + privateMB(p.id), 0)),
  };
}

module.exports = { serve, open, load, tenTabs, measure };
