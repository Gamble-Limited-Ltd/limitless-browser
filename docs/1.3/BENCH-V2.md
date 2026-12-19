# Bench v2 (limitless://bench)

Problem: on Boss's school Chromebook (Kompanio 520, 4 GB) every site timed out, every run (2026-12-06, 2026-12-14, 2026-12-18), while the same sites load by hand. Never reproduced on the VM.

## How the old bench differed from a manual load
The old bench already opened a real tab per site and read the app's own `__lbPerf` marks. These are the differences that remained, most likely cause first (none could be tested on the device from here; the first is a proven code difference, the rest are ranked guesses):
1. **Double navigation.** `LB_benchTab.open` called `createTab(url)`, and `createTab` with a URL starts the load twice: `switchToTab` calls `go(tab.url)`, then `createTab` calls `go(url)` again. The second load aborts the first mid-request. A manual load (type the address, or Ctrl+T then type) starts one. On a slow device the aborted first load leaves its libcurl requests open (1.7.1 saw 2 Worker requests never answered, "no first bytes") and the second load can queue behind them.
2. **Cache clear before every cold load** (`LB_cache.forgetHost`, memory plus IndexedDB). A manual load does not do this. On ChromeOS with school-managed storage the IndexedDB delete can be slow or blocked; it had no limit, so a stuck delete stalled the run before the load started. Now capped at 10 s.
3. **libcurl session swaps** (curlWorker on/off passes). Only the bench swaps sessions; a new Worker plus wasm on 4 GB is slow (30 s start timeout in the app). Since 1.7.1 no swap when the flag does not change; Quick mode now defaults to no switch under test, so no swap at all.
4. **Memory pressure**: the bench page stays alive behind the opened tab, plus the tab-sleep logic on a 4 GB device (awake limit) acting on the bench tab. Not different from many tabs, but the bench loads 16 pages in a row with 20 s grace each.
5. **Settle detection**: the bench waits for `shown` then `load` (20 s grace). A site with a late subresource shows early but loads late; this reports a timeout on the load column only, so it cannot explain "every site, shown too".
6. Background throttling or wake lock: not a cause here (the bench runs in the top window and the tab it opens is the active one; `diag.visibility` and `diag.wasActive` record it on every row).

## What changed
- One navigation per load: fixed in `createTab` itself (`_switchLoaded`: `go()` only when `switchToTab` did not already start the load), so every member "open in new tab" loads once too. Test `tests/e2e/newtab-once.spec.js`.
- Stage line on the bar: "Site 3 of 10: quizlet.com first visit, receiving the page, 4.2 s".
- A miss records "timed out at first bytes / document parsed / first paint / load event" and the run moves on (60 s per site as before, `LB_benchLimits.timeout`).
- A partial upload after every site (queued, in order, so a slow server never blocks the next site). The gate keeps the newest 50 uploads; a full run now sends about 20.
- Quick test (about 5 minutes): 10 sites, each cold then warm then native, no switch swaps unless "Quick: test curlWorker on and off" is picked, no memory/game/check steps. Full test: as before.
- Native comparison: each row has `native.firstBytes`, the page's own `fetch(no-cors, no-store)` time to response headers, best of 2. Compare it with Limitless `firstBytes` (the marks in `diag.marks`) and `shown`. It is first-response time only: a cross-origin body is unreadable and a hidden frame is refused by many sites, so there is no native full-load number in the browser. Native full loads stay in the Linux harness (`tests/lib/native.js`).
- Upload format unchanged; fields added: `mode` (quick or full), `switchTested`, row `native`. The old timeout strings (`timeout: ...`) became `timed out at <stage>`.
- No fallback to the old bench was kept (the loop is the same code, only the open call and the reporting changed).
