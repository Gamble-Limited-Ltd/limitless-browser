// EN-6 spike: same comparison in Chromium, page thread, 4x CPU (the Chromebook profile's throttle). node chrome.cjs <tok-only wasm> <oxc wasm>
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('@playwright/test');
const root = path.resolve(__dirname, '..'), DIR = path.join(os.homedir(), '.cache/limitless-fixtures/bundles');
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).filter((f) => /location|\bimport\s*\(/.test(fs.readFileSync(path.join(DIR, f), 'utf8')));
const bySize = files.map((f) => [fs.statSync(path.join(DIR, f)).size, f]).sort((a, b) => b[0] - a[0]);
const picks = [...bySize.slice(0, 6), bySize[20], bySize[50], bySize[80]].map((x) => x[1]);
(async () => {
  const browser = await chromium.launch();
  const sites = { discord: ['discord', 'discordapp'], kahoot: ['kahoot'], 'create.kahoot': ['createkahoot'], desmos: ['desmos'], steam: ['steam'], gimkit: ['gimkit'], coolmath: ['coolmath'], spotify: ['spotify'], github: ['github'] };
  for (const [site, pre] of Object.entries(sites)) {
    const list = files.filter((f) => pre.includes(f.split('-')[0])), res = {};
    for (const impl of ['tok', 'port']) {
      const runs = [];
      for (let rep = 0; rep < 3; rep++) {   // fresh page each rep: a first visit, all of the site's bundles once
        const page = await browser.newPage();
        await page.route('http://b.test/**', (r) => {
          const p = decodeURIComponent(new URL(r.request().url()).pathname.slice(1));
          if (!p) return r.fulfill({ contentType: 'text/html', body: '<meta charset=utf-8>' });
          const file = p === 'w.wasm' ? process.argv[2] : p.startsWith('b/') ? path.join(DIR, p.slice(2)) : path.join(root, p);
          return r.fulfill({ contentType: p.endsWith('wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8', body: fs.readFileSync(file) });
        });
        await page.goto('http://b.test/');
        await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
        runs.push(await page.evaluate(async ([impl, list]) => {
          const srcs = []; for (const f of list) srcs.push(await (await fetch('b/' + encodeURIComponent(f))).text());
          const load = async (u) => { const el = document.createElement('script'); el.src = u; await new Promise((ok) => { el.onload = ok; document.head.append(el); }); };
          let fn;
          if (impl === 'tok') { await load('app/tokrw.js'); fn = (s) => LB_tokRewrite(s, true); }
          else { await load('rewriter-spike/glue.cjs'); fn = lbWasm((await WebAssembly.instantiateStreaming(fetch('w.wasm'))).instance.exports); }
          const t = performance.now(); let bail = 0; for (const s of srcs) if (fn(s, true) === null) bail++;
          return { ms: performance.now() - t, bail, mb: srcs.reduce((a, s) => a + s.length, 0) / 1e6 };
        }, [impl, list]));
        await page.close();
      }
      runs.sort((a, b) => a.ms - b.ms); res[impl] = runs;
    }
    const f = (r) => `${r[1].ms.toFixed(0)} (${r[0].ms.toFixed(0)}-${r[2].ms.toFixed(0)})`;
    console.log(site.padEnd(14), list.length, 'bundles', res.tok[0].mb.toFixed(1), 'MB  tok', f(res.tok), ' port', f(res.port), ' saved', (res.tok[1].ms - res.port[1].ms).toFixed(0), 'bail', res.tok[1].bail);
  }
  await browser.close();
})();
