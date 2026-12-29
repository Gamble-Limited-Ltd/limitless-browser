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
- A miss records "timed out at first bytes / document parsed / first paint / load event" and the run moves on (per-load limits and the error card: "Slow device fixes" below).
- Partial uploads while it runs, in order, so a slow server never blocks the next site (how often and how many are kept: "Slow device fixes" below).
- Quick test (about 5 minutes): 10 sites, each cold then warm then native, no switch swaps unless "Quick: test curlWorker on and off" is picked, no memory/game/check steps. Full test: curlWorker on and off back to back per site, order turned round on every other site and on the next run (`docs/2.0/CHROMEBOOK-KIT.md`).
- Native comparison: each row has `native.firstBytes`, the page's own `fetch(no-cors, no-store)` time to response headers, best of 2. Compare it with Limitless `firstBytes` (the marks in `diag.marks`) and `shown`. It is first-response time only: a cross-origin body is unreadable and a hidden frame is refused by many sites, so there is no native full-load number in the browser. Native full loads stay in the Linux harness (`tests/lib/native.js`).
- Upload format unchanged; fields added: `mode` (quick or full), `switchTested`, row `native`. The old timeout strings (`timeout: ...`) became `timed out at <stage>`.
- No fallback to the old bench was kept (the loop is the same code, only the open call and the reporting changed).

## Slow device fixes (item 112, 2026-12-21)
The 1.7.0 device run waited 60 s per load while the app's own 10 s first byte deadline had almost certainly put an error card on screen.
- **Error card:** the card carries `data-lb-card` (its code) and `data-lb-at`; `LB_benchTab.card()` (also `info().card`) reads it from the shown page. A load that ends on one is recorded at once as `error card: <title>` (`diag.stage: 'error'`, `diag.card`, `diag.log`) after `cardGrace` 1.5 s, in which an automatic retry may replace it. A slow load without a card keeps its full time.
- **Limits:** per load 30 s Quick, 25 s the 1 minute check, 60 s Full; after "shown", the full load gets 20 s more (10 s in the check); native first bytes 5 s Quick, 3 s check.
- **Early stop (Quick):** 3 sites in a row with no first bytes on any load sets `earlyStop`, ends the speed rows and uploads.
- **1 minute check** (mode `check`): `example.com` and `desmos.com/calculator`, cold only, after `selfcheck`: one app fetch through the relay (10 s cap), relay status, libcurl worker counts, IndexedDB open and one write/read (3 s caps), storage estimate, device memory, cores.
- **Uploads:** a partial after every second site (the final always). The gate allows 60 per hour and replaces a run's earlier partial.
- **Result code:** `m` can be `c`, `e: 1` early stop, `s` the self-check, stage `e` is an error card with its code in the shown slot.
- **Slow device rig:** `scripts/slow-device.sh <command>` runs it under a CPU quota and memory cap (Workers included, which CDP throttling cannot slow). Wrap the rehearsal run in `flock -w 3600 /tmp/limitless-rehearsal.lock`.

Rig run (2026-12-21, `CPUQuota=100%` plus the 4x CDP profile, real sites): no load jammed, with Quick, a filled cache, and the 1 minute check finishing. The curlWorker on/off pass ran out of the test's 9 minutes at site 8 of 10, still moving. Under that starvation, Steam (second visit) and Reddit (first visit) sometimes ended on "not answering" after the app's 10 s first byte deadline, and the log once showed the libcurl worker marked down for the rest of the run. Neither cause is proven.

**Switch under test (1.12.0):** the Quick test can also compare `h3` (HTTP/3 relay connection, `LB_h3.set`) and `chromeMatch` (only for an account the gate names in `preview`). First pass on, second pass off, rows carry `sw`, the old value is put back at the end or on Stop. The short code carries the name as `w`.
