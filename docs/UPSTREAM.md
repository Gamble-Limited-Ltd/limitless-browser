# Upstream ledger

What our upstreams ship and what we do with it. One row per change: **use** (port soon, EN-5), **later** (port when its item is
next, EN-10), **already ours**, or **skip** (with the reason). Reviewed monthly (EN-12, `docs/2.0/specs/16-reliability.md`).

## GUST (nautilus-os/GUST, AGPL-3.0)
- Our fork point: `08515a7` (2026-10-03, in step as of 2026-10-18, `docs/DECISIONS.md`).
- **Upstream rewrote its history:** `gh api repos/nautilus-os/GUST/compare/08515a7...main` answers "no common ancestor". Nothing can
  be merged or cherry-picked. Ports are written by hand from their diff into our files (`index.html`, `app/main.js`), keep their
  credit (README credits, commit line), and get a failing test first.
- Read a commit: `gh api repos/nautilus-os/GUST/commits/<sha>` (their changes are almost all in one `index.html`).
- Upstream commits dated before 2026-10-03 in the new history match work we already have.
- **Last reviewed:** `13d8cd1` (2026-12-20), on 2026-12-21.

| Upstream | Date | Change | Verdict | Where |
|---|---|---|---|---|
| `f56fc10` | 2026-12-14 | ESM import rewriting after block comments and across navigations | already ours (`_esmPatterns` use `[^.\w$]`, checked 2026-12-19) | EN-5 |
| `13d8cd1` | 2026-12-20 | Kahoot (Emotion) `insertBefore` crash; late `type=module`; ESM imports after redirects; bare `top`/`parent` loops; MutationObserver batching; Bare safety, code injector, extension pages, ad domains | late `type=module`, ESM final URL and the widget-frame `top` loop ported by hand 2026-12-21 as `features.upFixes2` (off). Already ours: `insertBefore` (we never replace a style's text node), per-element dedupe (`processedEls`), bare `top`/`parent` (not rewritten). Skipped: `[style]` narrowing (we scan `*`), Bare, injector, extension pages, ad list | EN-5 |
| `8aeba8d` | 2026-12-13 | libcurl moved into a Web Worker with adaptive idle backoff | already ours (CL-8 `curlWorker`); compare the idle backoff | EN-5 note |
| `8aeba8d` | 2026-12-13 | Faster startup and JS rewriting: deferred acorn, LRU rewrite cache (128 entries / 16 MB), bigger rewrite Worker pool, cached CSS `url()` rewrites | mostly ours (CL-1, CL-7, SV-4 cache); compare the CSS `url()` cache | EN-10 |
| `8aeba8d` | 2026-12-13 | iGPU and UI: removed `backdrop-filter` blur layers, CSS `contain`, rAF batched layout, chunked MutationObserver, throttled hidden timers | later | EN-9 |
| `8aeba8d` | 2026-12-13 | Ad-block and DNR matching: domain index, compiled exact-host matching | later (compare with `compactBlocklist`) | EN-10 |
| `8aeba8d` | 2026-12-13 | RFC 9111 caching: stale-while-revalidate, Last-Modified heuristic, ETag 304, Vary, unsafe-method invalidation, batched IndexedDB writes | ETag 304 and Last-Modified heuristic already ours; SWR, Vary keys, batched writes ported by hand 2026-12-19 as `features.httpCache2` (off), write invalidation our own (`tests/e2e/en10-httpcache.spec.js`) | EN-5, EN-10 |
| `8aeba8d` | 2026-12-13 | Service worker emulation (FetchEvent, Cache / CacheStorage shims, `waitUntil`, registrations) | later | EN-10 |
| `8aeba8d` | 2026-12-13 | Iframes: queue early `postMessage` until loaded, harden `contentWindow`; manual redirect chains with per-hop Set-Cookie; `sendBeacon` body and type | early `postMessage` queue and `sendBeacon` body and type ported by hand 2026-12-19 as `features.upFixes` (off; queue needs `solvableChecks`; multipart FormData skipped, `tests/e2e/en5-upfixes.spec.js`); `contentWindow` hardening already ours (BX-1); per-hop Set-Cookie already ours | EN-5 |
| `8aeba8d` | 2026-12-13 | Adaptive AIMD pool scheduler across WISP and Bare servers (EWMA throughput and latency, 429 cooldowns) | later, only inside our 6 own sockets (cross-server choice not picked, N92) | EN-10 |
| `8aeba8d` | 2026-12-13 | Bare server v3: plain HTTPS transport, no WebSockets, hybrid mode | skip unless Boss says yes: the server reads pages (QE3, N89); EN-7 has an encrypted fallback | EN-10 |
| `8aeba8d` | 2026-12-13 | Custom WISP and Bare links managers, self-hosting guide | skip (members use our relay) | - |
| `8aeba8d` | 2026-12-13 | GUST Drop and watch party (MQTT over WebSocket) | skip (third-party server, not speed or reliability) | - |
| `8aeba8d` | 2026-12-13 | Multi-provider AI assistant | skip (AI assistant removed on purpose) | - |
| `8aeba8d` | 2026-12-13 | Spotify playback bridge (resolves tracks through YouTube InnerTube) | skip (YouTube is blocked on every tier) | - |
| `8aeba8d` | 2026-12-13 | Custom skin studio, holiday theme, games corner | skip (not asked) | - |
| `5ec514e` | 2026-12-13 | Contributing, forking and WISP setup guides | skip (docs for their project) | - |
| `043e8ff` | 2026-12-07 | CSP and origin leak fixes; agar.io, Google Sign-In, ESM, audio fixes; dependency updates | later: leaks against TL-6 zoo, ESM and audio review; Google Sign-In stays on its card (N5) | EN-10 |
| `dede40b` | 2026-12-06 | GUST in 33 alternative formats (`alts/`) | skip (we are hosted) | - |
| `939f0a7` | 2026-12-06 | Extension pages, console logging toggle, preferences backup, login and redirect handling | later: login and redirect handling for EN-3 | EN-3 |
| `3cd8afd` | 2026-12-06 | MSE and file:// playback, fetch headers, WISP failover, link navigation | later: review fetch headers and failover | EN-10 |
| `667e982` | 2026-12-03 | In-place update notice and self-updater | skip (we are hosted, `sw.js` updates) | - |
| `3828347`, `3ac3a86`, `0498199` | 2026-12-04 | Drag links into tabs, plain-text link drops | later (BF items, not speed) | spec 12 |
| `fbeac16`, `3d1e8f8`, `2efa5cc` | 2026-12-01 to 04 | Web games and TikTok fixes | later: games and video are a bot-check focus (N84) | EN-10 |
| `dd3ddc9` | 2026-12-03 | "403 handshake" fix | later: read it, may matter for challenge pages | EN-10 |
| `439ddc3` | 2026-12-01 | "Major compat and speed fixes" | later: read in full, split into rows | EN-10 |
| `02a8381`, `1755acd` | 2026-12-02 | Stop-loading fix, hydration error fix | later: check against our tab code | EN-5 |
| `d55126e` | 2026-12-01 | Dev logs optimization | skip unless our logs show cost | - |
| `a1b8821` (old history) | 2026-06-02 | Custom base64 "to skirt Lightspeed detection" | skip: filter evasion (repo rule, D5) | - |

## libcurl.js (ading2210/libcurl.js, LGPL-3.0, `vendor/libcurl/0.7.5/LICENSE.txt`)
- We ship 0.7.5 (newest release, changelog dated Oct 2026: newer curl, cJSON, nghttp2; CA bundle update). EN-1 replaces it with our
  own build; until then, take each new release through a Patch.

## epoxy-tls / epoxy-server (MercuryWorkshop, AGPL-3.0)
- Pinned commit in `deploy/relay/Dockerfile` (`EPOXY_SHA`). Check new commits monthly for Wisp v2 changes and server fixes; any bump is
  a VPS release (relay in step rule).

Last verified: 2026-12-19
