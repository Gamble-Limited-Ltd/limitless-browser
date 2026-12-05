# Limitless: where load time goes (survey, 2026-11-28, prod 1.2.12 `9a36a90`)

Read-only survey. Sources are named inline. "Chromebook profile" = Playwright 1366x768, 4x CPU, 10/5 Mbit/s, 40 ms RTT; it does NOT slow Workers
(specs/01 line 8). Reports dir: `~/gll-planning/reports/limitless-speed/` (call it R). Release gate dir: `R/2026-11-28_0646-release_1.2.12/` (call it G).

## 1. x-native per official site: DATA IS MISSING

The only x-native table that exists is `R/x-native-2026-11-26.md` (MS-6). It covers 8 PUBLIC rows, NOT the official list: example, wikipedia, mdn,
npr-text, hacker-news, sqlite-docs, khanacademy, python-docs. Profiles cb-low and cb-mid, n=3, medians, native 2026-11-26 07:50 and Limitless
(cardinal) 2026-11-26 07:51 / 11:10, i.e. before 1.2.10 to 1.2.12. Rule from NATIVE-SPEED-PLAN section 1: the official list is Steam, Reddit, Discord,
Google Classroom, Quizlet, Desmos, Khan, Kahoot, Gimkit, Coolmath. Native numbers exist for none of those except Khan (cb-low only).

| official site | x native (cold/warm) | what exists instead |
|---|---|---|
| Steam, Reddit, Discord, Google Classroom, Quizlet, Desmos, Kahoot, Gimkit, Coolmath | none | Limitless-only gate numbers below, no native column |
| Khan Academy | cb-low cold shown 2.46x (1012 vs 412 ms), cold load 3.68x; warm 0.13x/0.10x = native warm 1000/2674 ms is a native-side anomaly (bad native sample). cb-mid: no native number | gate sites run: Khan fails on every run (Fastly check from VPS address) |

Limitless-only numbers for the official sites (all from `sites-*.json`, "shown"/"load" medians in ms, n=3 reps, cold only, no warm, no native):

| site | `sites-n8n7n4` 2026-11-19 (quiet, 76% success) | `sites-773a35f` 2026-11-28 base (G, daytime load, 24% success) | `sites-9a36a90` 2026-11-28 (G, 27% success) |
|---|---|---|---|
| Steam | not in the 12-site subset | 14848 / 24859 (2 of 3 loaded) | 13298 / 22309 (2/3) |
| Reddit | 2142 / 12140 (3/3) | 5375 / none (1/3) | 4356 / 25844 (1/3) |
| Discord | 0/3 timeout | 0/3 | 41298 / 55913 (1/3) |
| Google Classroom | 8782 / 17596 (3/3) | 21629 / 35959 (1/3) | 22561 / 44448 (1/3) |
| Quizlet | 8694 / 14193 (3/3) | 15257 / 26315 (1/3) | 0/3 ("human check" card) |
| Desmos | 8178 / 15663 (3/3) | 15569 / 29065 (1/3) | 12765 / 24441 (2/3) |
| Khan | 0/3 (render) | 0/3 | 0/3 ("Client Challenge") |
| Kahoot | 23557 / 31157 (3/3) | 0/3 | 0/3 (timeout 45 s) |
| Gimkit | not in list | 12498 / 14369 (2/3) | 16859 / 20314 (1/3) |
| Coolmath | not in list | 9159 / 15082 (2/3) | 5135 / 11415 (2/3) |

Caveats (important): the 2026-11-28 gate sites runs were daytime, concurrent with the speed step (R/G/SUMMARY.md: "both low from daytime harness load");
vantage `rehearsal-home` (home VM, not the Buffalo VPS and not a Chromebook); most failures are `harness` (the app shell `#url` did not appear in 90 s),
so the 11-19 column is the cleaner one but is 9 days and 3 releases old. Newer profile-harness numbers (G/profile.log, chromebook, 2 reps, busy VM):
Kahoot shown 26.1 to 33.4 s, Discord 22.7 to 23.2 s, Reddit pics 2.9 to 4.7 s, Wikipedia 3.8 to 3.9 s, Coolmath 5.2 s (1 of 2 reps failed in harness).
No real-VPS (`lbtest`, MS-4) or school-Chromebook (MS-2) numbers exist; MS-8 field samples shipped in 1.2.10 but no field summary is in the reports or docs.

What the 8-row public table says (use as the only measured ratio): cold shown 1.8x to 3.8x native (median about 2.5x), cold load 1.7x to 6.9x (median about 3.5x),
warm load 2.1x to 5.1x (warm is relatively worse: native warm is 40 to 300 ms, ours is 190 to 1550 ms). Targets: Cardinal 2.0x shown, Prime 1.5x.
Gate fixtures: chromebook cold boot (`speed-9a36a90-chromebook.json`, 9 runs) splash 3937 ms median, repeat 2460 ms (G/bootsize.log n=7: 3948 / 2300; chromium 1094 / 568).

## 2. Time budget, typical cold load, Chromebook-class (ms; M = measured, E = estimate)

Typical page = Wikipedia/MDN class, cold, cb-low (shown 1.9 to 2.0 s vs native 0.75 to 0.95 s). Heavy pages (Steam, Discord, Kahoot) are queue and CPU bound.

| stage | cost | basis |
|---|---|---|
| App shell boot (HTML+1 MB main.js parse/compile at 4x CPU, libcurl WASM init, token, socket open), first visit | about 3900 (M: splash/interactive 3937, 9 runs, G speed json; 3948 bootsize n=7; chromium 1094) | BASELINE.md: "~1.2 s of it parsing the 1 MB main script under 4x CPU"; an external script for V8 code cache cut 1360 to 1040 ms in an experiment (CL-6 step B, not built). Split of boot into shell parse / WASM compile / token / socket is NOT measured (CL-17, CL-13 are "measure first") |
| App shell boot, repeat visit | about 2460 (M: 2300 to 2460) | SW + HTTP cache; still 2x native-ish shell because main.js compile+run is CPU bound |
| First byte of a page, cold vs warm | 1035 / 411 ms (M, BASELINE, fx-news, chromebook) vs 252 / 118 chromium | first request pays WISP stream + TLS inside WASM; 1044 ms again in the 2026-11-28 fx-news run (G speed json) |
| Per new connection (WISP stream + TLS handshake in libcurl WASM + RTT) | about 1500 to 2000 (M, SPEED-AUDIT 2c, PROFILE-RESULTS cause 4: Wikipedia 7 images show a 1.5 to 2.4 s floor each; libcurl WASM is 1.5 to 5.6 s of main thread per page) | the TLS handshake CPU in WASM at 4x is most of it; wire RTT is smaller: Buffalo VPS is 46 ms from the Gamble VM, 40 ms emulated. Raw TCP connect to Cloudflare from the VM was 30 ms, empty-download TTFB with TLS 154 ms (BASELINE). No separate numbers for WISP-open vs TLS vs RTT exist: gap |
| Queue wait | 0 on small pages; Steam home avg 3.6 to 4.1 s (138 queued), Steam app 6.7 s (140-213 queued), Discord 20 to 94 s (361 deep), Kahoot 289 s (1373 deep) (M, PROFILE-RESULTS 2026-11-17, before qPrio and CSS blob fixes); Steam 2026-11-27: 148 queued, 9.7 s avg wait (M, SPEED-NEXT CL-11 row) | 24 slots (`LB_CONN_DEFAULT`), per host 6 (`LB_HOST_CONN`, `set_connections(n,n,6)` main.js 2922 to 2929), priorities html 0 css 1 js 2 font 3 image 4 other 5 (main.js 2938) |
| JS rewrite (parse + edit) | Steam 1.9 MB bundle: acorn 1277 to 1630 ms 1x, about 9.8 s at 4x; meriyah 622 to 1026; token scanner 19x faster than acorn (CL-15, live 1.2.9) so now about 0.5 s at 4x (E). Worker pool sized by cores in 1.2.12 (CL-7), no gain on 4 cores or fewer | SPEED-AUDIT 1.2; CL15-PROTOTYPE; CL-7 row |
| Blocklist | 0.6 to 0.9 s long task after the first page (M, 2026-11-17); compact blocklist (CL-4) shipped 1.2.0 so now smaller (E) | SPEED-AUDIT 0a item 5 |
| CSS and image work | Discord: waited for about 265 images named in CSS, 55 s (M); 21 to 22 s after CL-11, rest = 58 fonts + about 18 scripts. Image per request on Reddit: median 5.8 s, p90 8.0 s dispatch to body, empty queue (latency bound, M). Base64/blob inlining and FileReader bucket under 130 ms CPU on Steam (the cost is waiting) | PROFILE-RESULTS; CL-11 |
| Frame render | Steam: one 22 to 26 s native ParseHTML task from a 2.6 MB data: URL, fixed by blob: modules (shown 16.6 to 9.5 s). Native Steam longest task 2.4 s same throttle. Page-owned long tasks after shown: 2 to 4 s on Coolmath, Reddit, Wikipedia (E, own code) | SPEED-AUDIT 0a |
| Our remaining long tasks | `transformModuleSource` 192, `lbImu` 152, cache put 134 ms; Kahoot worst task 1.4 s to 0.7 s (CL-10 on) | SPEED-NEXT CL-10 |

Rough cold budget for a mid page at cb-low (shown 1.9 s, E from the above): about 0.9 to 1.2 s first connect+TLS+first byte, 0.3 to 0.5 s subresource waves
(each new host costs another 1.5 s handshake; 6 per host), 0.2 to 0.4 s rewrite + CSS, 0.1 to 0.2 s render. Boot (3.9 s) is OUTSIDE "shown" for a
repeat navigation and inside it only for a first open; the x-native marks start at navigation, so boot is excluded from the ratios above (E: the table
marks begin when the page is requested; confirm in spec 01 MS-1).

## 3. Top 10 bottlenecks (ms cost on official sites, most to least)

| # | bottleneck | evidence | ledger item | status | uncovered? |
|---|---|---|---|---|---|
| 1 | Request queue starvation on image/font-heavy pages (24 slots, 6 per host, FIFO waves): Steam 6.7 to 9.7 s avg wait, Discord 20 to 94 s, Kahoot 289 s | PROFILE-RESULTS cause 2; CL-11 row (Steam 148 queued, 9.7 s) | qPrio (2c, shipped 1.2.x), SV-2 image lane (images leave the queue), LD-1 visible-first | qPrio live; image lane build on 1.2.12 but member opt-in off, lbtest check pending; LD-1 off (failed gate, no cold gain) | Partly. Nothing raises per-host 6 or measures the wave effect ("Not measured: the wave effect", PROFILE-RESULTS). Steam's and Kahoot's own queue after 1.2.12 not re-measured |
| 2 | Per-connection setup (WISP + TLS in WASM at 4x CPU) about 1.5 to 2 s each; first byte 1035 vs 252 ms native | BASELINE first-byte; PROFILE-RESULTS cause 4 | LD-4 warm connections, LD-6/LD-7 connect early, CL-8 libcurl Worker, CL-14 transport bench, SV-7/SV-8 native fetch lane | LD-4/6/7 PARKED (libcurl.js 0.7.5 has no connect-only call); CL-8 slice 1 only, off; CL-14 planned (research) | Gap: no split of WISP open vs TLS vs RTT; no item reduces handshake CPU (session resumption, fewer origins). CL-14 is the only measure and is not done |
| 3 | App shell boot 3.9 s cold / 2.5 s repeat at 4x CPU (1 MB main.js compile and run) | speed json boot; bootsize.log; BASELINE | CL-6 step B code cache (external script), CL-13 lighter shell, CL-17 WASM compile check | all planned / measure first | YES for a boot breakdown (shell parse vs WASM compile vs token vs socket): CL-13/17 say "measure first" and no measurement exists |
| 4 | Heavy-JS pages: our rewrite of multi-MB bundles on a Chromebook CPU (Steam 1.9 MB, Kahoot 5.5 MB) | SPEED-AUDIT 1.2; CL15 | CL-1 meriyah, CL-15 tokens (both live), CL-7 pool, CL-10 chunking (live 1.2.12), SV-4 server rewrite | live; remaining our-tasks 192/152/134 ms | Remaining: SV-4 (planned), cache put 134 ms, `transformModuleSource` 192 ms (CL-10 "next") |
| 5 | Discord/Kahoot full load 22 to 33 s on chromebook profile (fonts 58, scripts 18, 1373 queued on Kahoot earlier) | G/profile.log; CL-11 row | CL-11 (Discord live 1.2.11; Kahoot, Steam, Tumblr planned), SV-2 | Kahoot still planned, never re-measured after meriyah/token/blob fixes except profile 26 to 33 s | Kahoot cause not re-profiled; its 1,016 font requests fix "re-run pending" (2026-11-17) |
| 6 | Warm/repeat visits relatively worst: warm load 2.1x to 5.1x native (190 to 1550 ms vs 40 to 300) | x-native table | LD-5 (page cache), LD-9, CL-12 | LD-5 FAILED, proposal to close; CL-12 planned | YES: nothing improves warm shown/load on content pages (response cache + Instant Back already exist); an untried cause is the app-shell repeat cost (2.4 s) and revalidation round trips on each warm nav |
| 7 | Images: JPEG from CDNs ignore Accept, 72% smaller with WebP; per-image 5.8 s median on Reddit, latency bound | SPEED-AUDIT 1.3; PROFILE-RESULTS cause 4 | SV-2/SV-3 image lane, VD-3 | build switch on in 1.2.12, opt-in default off; SV-3 resize planned; SV-7/8 stable lane URLs planned | Default-off opt-in means no member gains until they flip it (hint, not a data gap) |
| 8 | Post-shown second task (2 to 4 s on Coolmath, Reddit, Wikipedia) incl. blocklist 0.6 to 0.9 s | SPEED-AUDIT 0a item 5 | CL-4 compact blocklist, CL-10 | shipped | Site's own code (Coolmath `_lazyCheck` 554 ms) is not ours |
| 9 | Boot-time first connection: boot -> first request waits for token + socket (not split) | BASELINE first byte | LD-6 connect at boot | parked (no connect-only API) | See #2 and #3 |
| 10 | Bot checks: Khan (Fastly), Quizlet ("human check"), Kahoot/Discord from data-centre address | G sites summary; SPEED-NEXT CL-11 | BC-4/5/7 | planned; home egress dropped | Khan has no code fix; it can never be an x-native row from the VPS |

Measurement gaps that block ranking by milliseconds: no native column for 9 of 10 official sites, no real-VPS (`lbtest`) or school-Chromebook numbers
(MS-2/MS-4 planned), no breakdown of boot or of connection cost, no post-1.2.10 queue-wait numbers, MS-8 field samples collected but not summarised.

## 4. Dead ends (do not re-propose)

- **LD-5 page cache back on:** gated twice, warm shown unchanged (fx-news-fresh 214 ms off vs 254 ms on), warm load 209 ms worse; close it (SPEED-NEXT).
- **LD-1 visible-first images on:** no cold shown gain on fx-news/fx-slow (rule asks 30%); parked until `vpImages` is measured.
- **CL-7 Worker pool on 4 cores or fewer:** equal to old pool, no gain; hc-1 starved the page thread (gate FAIL twice 2026-11-26). Only more than 4 cores helps.
- **LD-4/LD-6/LD-7 warm connections and connect-while-typing:** blocked, libcurl.js 0.7.5 has no connect-only call (parked by Boss 2026-11-20).
- **`@oxc-parser/wasm`:** 4.3 to 5.5 s on Steam's bundle (boundary cost), slower than acorn; acorn tokenizer alone 213 ms but not enough.
- **AVIF on the VPS:** 5 to 15x the CPU of WebP, RAM risk on 2 GB (SV-3, SPEED-AUDIT 1.3).
- **Home egress, home second-layer cache (SV-6, upload slower than VPS), cloud browser, bigger VPS/GPU, build PC for gates:** rejected (NATIVE-SPEED-PLAN section 6, Boss).
- **Relay-side TLS termination, peer cache over WebRTC, relay switching to dodge checks, on-device overnight prewarm:** rejected in the brainstorm (privacy/complexity).
- **YouTube work:** blocked on every tier; not a speed row.
- **`Accept: image/webp` against Steam's CDN:** ignored by the CDN (78 of 79 returned JPEG); the 1.0 `imgAccept` saving does nothing there.
- **Chrome TLS fingerprint matching, IP rotation, residential proxies, solvers:** excluded (spoofing).
- **Eager base64 of every CSS `url()`** (Discord 1.28 GB heap): replaced by blobs and lazy `cssImgLate`; do not restore.
- **Gate A/B on loaded VM:** the 2026-11-28 daytime rc gate gave 15 inconclusive of 56 and sites 27% success; run speed in 01:00 to 05:00 only.
- **Measuring "shown" with the mark at `frame.src` assignment:** it fires before a possible 22 to 26 s freeze (noted in PROFILE-RESULTS); do not read old Steam "shown" as a usable page.

Last verified: 2026-11-28.
