// @ts-check
// Helpers shared by tests/stack/speed.spec.js and tests/stack/vps.spec.js (moved out of speed.spec.js unchanged).
const median = (a) => {
  const v = a.filter((x) => typeof x === 'number').sort((x, y) => x - y);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 1000) / 1000; // 3 decimals: cls is a fraction
};

// Runs in every frame before any page script. Top frame owns window.__lbm; boot = splash hidden / start page interactive.
function initScript() {
  /* eslint-disable */
  let T = null;
  try { T = window.top === window ? (window.__lbm = { boot: {}, lt: [] }) : window.top.__lbm; } catch (e) { return; }
  if (window.top !== window || !T) return;
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) T.lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  } catch (e) {}
  const check = () => {
    const o = document.getElementById('overlay');
    if (!o) return;
    const now = Math.round(performance.now());
    if (T.boot.splash == null && (o.classList.contains('hidden') || !o.classList.contains('splash'))) T.boot.splash = now;
    if (T.boot.splash != null && T.boot.interactive == null) {
      const s = document.getElementById('ntSearch');
      if (s && s.offsetParent !== null) T.boot.interactive = now;
    }
    if (T.boot.interactive != null) clearInterval(iv);
  };
  const iv = setInterval(check, 20);
}

/** Scroll the proxied page for ~1.5 s and return the long tasks that started meanwhile. */
async function scrollLongTasks(page) {
  const box = await page.locator('#frame').boundingBox();
  if (!box) return { longTaskCount: null, longTaskMs: null };
  const t0 = await page.evaluate(() => Math.round(performance.now()));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 250); await page.waitForTimeout(100); }
  await page.waitForTimeout(200);
  return page.evaluate((t) => {
    const l = window.__lbm.lt.filter(([s]) => s >= t);
    return { longTaskCount: l.length, longTaskMs: l.reduce((a, [, d]) => a + d, 0) };
  }, t0);
}

/** marksOnly: skip the report-only extras (5 s cls wait, scroll) once the load mark is in. Navigate through the address bar; returns marks, bytes and scroll long tasks (null marks when it never finished). */
async function navigate(page, bytes, url, { marksOnly = false } = {}) {
  const before = await page.evaluate(() => window.__lbPerf.runs.length);
  bytes.rx = 0; bytes.tx = 0;
  await page.locator('#url').focus();
  await page.locator('#url').fill(url);
  await page.keyboard.press('Enter');
  try {
    await page.waitForFunction(
      (n) => {
        const f = document.getElementById('frame');
        if (f && f.srcdoc && /Error - Limitless/.test(f.srcdoc)) return true;
        const r = window.__lbPerf.runs; return r.length > n && r[r.length - 1].marks.load != null;
      },
      before,
      { timeout: 60000, polling: 50 },
    );
  } catch (_) { /* record whatever marks exist */ }
  const rxBytes = bytes.rx, txBytes = bytes.tx; // loading only; scrolling can fetch lazy content but is measured separately
  // LD-1: vpImages arrives with the frame's report and cls 5 s after it starts; wait for cls (at most 8 s), record what exists.
  if (!marksOnly) try { await page.waitForFunction(() => { const r = window.__lbPerf.runs[window.__lbPerf.runs.length - 1]; return r && r.cls != null; }, null, { timeout: 8000, polling: 100 }); } catch (_) {}
  const marks = await page.evaluate(() => { const r = window.__lbPerf.runs[window.__lbPerf.runs.length - 1]; return { ...r.marks, cls: r.cls, vpImagesN: r.vpImagesN }; });
  const errText = await page.evaluate(() => { const f = document.getElementById('frame'); return f && f.srcdoc && /Error - Limitless/.test(f.srcdoc) ? f.srcdoc.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 1500) : null; });
  if (errText) { const sw = await page.evaluate(() => window.LB_swDoc ? JSON.stringify({ state: window.LB_swDoc.state, stats: window.LB_swDoc.stats }) : 'no LB_swDoc').catch(() => '?'); const dg = await page.evaluate(async () => {
      const o = {};
      try { const rg = await navigator.serviceWorker.getRegistration(); o.sw = rg ? { active: rg.active && rg.active.state, waiting: !!rg.waiting, installing: !!rg.installing } : null; o.ctl = !!navigator.serviceWorker.controller; } catch (e) { o.swErr = String(e); }
      try { const k = (await (await caches.open('lb-docs')).keys()).map((r) => new URL(r.url).pathname); o.docs = k.length; const f = document.createElement('iframe'); f.style.display = 'none'; document.body.appendChild(f); f.src = k[0] || '/~lb/doc/none.none'; await new Promise((r) => { f.onload = r; setTimeout(r, 4000); }); try { o.probe = 'same-origin: ' + f.contentDocument.body.textContent.slice(0, 80) + ' | ' + f.contentWindow.location.href.slice(-30); } catch (e) { o.probe = 'blocked: ' + String(e).slice(0, 80); } f.remove(); } catch (e) { o.cacheErr = String(e); }
      return JSON.stringify(o);
    }).catch((e) => 'diag failed ' + e);
    throw new Error('error card: ' + errText + ' | swDoc ' + sw + ' | diag ' + dg); }
  return { ...marks, rxBytes, txBytes, ...(marksOnly ? {} : await scrollLongTasks(page)) };
}

/** features.isolate: the proxied page's frame on a view host, or undefined when the page is not isolated. */
const viewFrame = (page) => page.frames().find((f) => /^https?:\/\/v-[a-z2-7]{12}\.[a-z.-]+(:\d+)?\/view\/frame\.html/.test(f.url()));

const summarize = (list, keys) => {
  const o = { runs: list.length };
  for (const m of keys) o[m] = { median: median(list.map((r) => r[m])), values: list.map((r) => r[m] ?? null) };
  return o;
};

module.exports = { median, initScript, scrollLongTasks, navigate, summarize, viewFrame };
