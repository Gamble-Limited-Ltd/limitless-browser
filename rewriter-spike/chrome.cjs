// EN-6 spike: same comparison in Chromium, page thread, 4x CPU (the Chromebook profile's throttle). node chrome.cjs <tok-only wasm> <oxc wasm>
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('@playwright/test');
const root = path.resolve(__dirname, '..'), DIR = path.join(os.homedir(), '.cache/limitless-fixtures/bundles');
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).filter((f) => /location|\bimport\s*\(/.test(fs.readFileSync(path.join(DIR, f), 'utf8')));
const bySize = files.map((f) => [fs.statSync(path.join(DIR, f)).size, f]).sort((a, b) => b[0] - a[0]);
const picks = [...bySize.slice(0, 6), bySize[20], bySize[50], bySize[80]].map((x) => x[1]);
(async () => {
  const browser = await chromium.launch();
  const out = { files: {}, start: {} };
  for (const impl of ['tok', 'port', 'oxc']) {
    for (const f of picks) {   // a fresh page per script and side, so "first" is a real first call
      const page = await browser.newPage();
      await page.route('http://b.test/**', (r) => {
        const p = new URL(r.request().url()).pathname.slice(1);
        if (!p) return r.fulfill({ contentType: 'text/html', body: '<meta charset=utf-8>' });
        const file = p === 'w.wasm' ? process.argv[impl === 'port' ? 2 : 3] : p === 's.js' ? path.join(DIR, f) : path.join(root, p);
        return r.fulfill({ contentType: p.endsWith('wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8', body: fs.readFileSync(file) });
      });
      await page.goto('http://b.test/');
      await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const r = await page.evaluate(async (impl) => {
        const src = await (await fetch('s.js')).text();
        const load = async (u) => { const el = document.createElement('script'); el.src = u; await new Promise((ok) => { el.onload = ok; document.head.append(el); }); };
        const t0 = performance.now(); let fn;
        if (impl === 'tok') { await load('app/tokrw.js'); fn = (s) => LB_tokRewrite(s, true); }
        else { await load('rewriter-spike/glue.cjs'); fn = lbWasm((await WebAssembly.instantiateStreaming(fetch('w.wasm'))).instance.exports); }
        const start = performance.now() - t0, runs = [], outs = [];
        for (let i = 0; i < 5; i++) { const s = performance.now(); const o = fn(src, true); runs.push(performance.now() - s); outs.push(o === null ? null : o.length); }
        const warm = runs.slice(2).sort((a, b) => a - b)[1];
        return { kb: Math.round(src.length / 1024), start, first: runs[0], warm, bail: outs[0] === null };
      }, impl);
      (out.files[f] ||= { kb: r.kb })[impl] = { first: Math.round(r.first), warm: Math.round(r.warm), bail: r.bail };
      (out.start[impl] ||= []).push(r.start);
      await page.close();
    }
  }
  await browser.close();
  const sum = { tok: [0, 0], port: [0, 0], oxc: [0, 0] };
  for (const [f, v] of Object.entries(out.files)) { console.log(f.slice(0, 40).padEnd(40), v.kb, 'KB  tok', v.tok.first, '/', v.tok.warm, ' port', v.port.first, '/', v.port.warm, ' oxc', v.oxc.first, '/', v.oxc.warm); for (const k of ['tok', 'port', 'oxc']) { sum[k][0] += v[k].first; sum[k][1] += v[k].warm; } }
  console.log('sum first/warm ms', JSON.stringify(sum));
  for (const [k, a] of Object.entries(out.start)) { a.sort((x, y) => x - y); console.log('start', k, 'min', a[0].toFixed(0), 'median', a[a.length >> 1].toFixed(0), 'max', a.at(-1).toFixed(0), 'ms'); }
})();
