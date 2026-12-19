# Speed, reach and bot checks: status ledger (restructured 2026-11-19)

**Since the 2026-11-19 overhaul this file is the ledger only.** The plan is `docs/1.3/NATIVE-SPEED-PLAN.md`; every item is specified in
`docs/1.3/specs/` (new ids by area: MS measuring, CL client speed, LD loading, SV server help, TL through Limitless, BC bot checks, VD video,
TS test speed, AD admin). The old ids below map to the new ones. Decision records that other files point to (pricing K to K3, the N2 parser
bench, N3/N4/N8 status) are kept verbatim at the end. The idea tables of the 2026-11-17/18 version (sections A, B, C, E, F, G to J, T,
Order) are folded into the specs; read them in git history (`git show ad5b465:docs/1.2/SPEED-NEXT.md`).

When an item changes status, update its row here and its status line in the spec, in the same commit.

## Ledger
Status words: **shipped** (in prod, version), **ready** (in a prepared release), **built** (on a branch, not released), **planned**, **measure first**, **later**, **dropped**, **closed** (nothing to do).

| new id | old ids | item | status | spec |
|---|---|---|---|---|
| CL-1 | N2, N4, 2.2 | meriyah parser, acorn fallback | ready in 1.2.6 (item gate PASS 2026-11-19) | 02 |
| CL-2 | N8, 2.5, R2 | 6 sockets for paid tiers | ready in 1.2.6 (item gate PASS 2026-11-19) | 02 |
| CL-3 | N3 | skip scripts with no `location`/`import(` | closed (exists since 1.0) | 02 |
| CL-4 | N1 | compact blocklist | shipped 1.2.0 | 02 |
| CL-5 | H4 | ad and tracker blocking on | shipped 1.0 | 02 |
| CL-6 | 2.1 | stable script URLs (blob reuse, then code cache via the lane) | step A (blob reuse) SHIPPED ON in 1.2.10 (2026-11-26); step B built 2026-12-19 OFF (`codeCache`, needs `swDoc`), not deployed, device compile-time measure open | 02 |
| CL-7 | 2.3 | rewrite Worker pool from the device | built 2026-11-25 (`item/cl7-pool`); item gate FAIL twice 2026-11-26: sites 32/45 then 29/45 vs base 35/45, Discord and Kahoot time out, Twitch slow; hold; 2026-11-26 fix: pool stays at 2 workers on 4 cores or fewer (hc-1 starved the page thread), hc-2 max 4 above (`ccb49fd`, merged with 1.2.10); item gate 2026-11-26 21:30: sites 35/45 = base, speed 0 fail, e2e 1 throttle-timing flake (5/5 on rerun); held: equal to the old pool on 4 cores or fewer, so no gain shown; needs a >4-core measurement; 2026-11-27 19:30 item gate on 8 cores (cb-high, forced): speed 26 pass, 0 fail, 2 inconclusive, cold loads equal or a little faster; IN 1.2.12 (on) | 02 |
| CL-8 | C1, H5, Phase 3 | libcurl in a Worker, slices 2 to 5, then on | slice 1 shipped 1.2.0 OFF; slice 2 (our relay token in the Worker) built OFF; rest planned | 02 |
| CL-9 | N9, 3.6 | HTML parse in a Worker | measure first | 02 |
| CL-10 | H6, 2.6 (Coolmath) | chunk remaining long tasks | built 2026-11-27 (`item/cl10-longtasks` `4ccd741`, switch `chunkTasks`): our worst Kahoot task 1.4 s to 0.7 s; still over 200 ms: `transformModuleSource` 192 ms, `lbImu` 152 ms, cache put 134 ms, Coolmath `_lazyCheck` 554 ms (site code mostly); item gate 2026-11-27 21:48 FAIL on noise only (2 known load flakes passed alone, Spotify miss passed alone), speed 0 fail; IN 1.2.12 (on); follow-up built 2026-12-06 (`item/cl10-tasks2`, same switch): `transformModuleSource` + `lbImu` now run in yielding slices (3.3 MB module at 4x CPU: longest task 463 ms to 142 ms, text byte-identical, test in `cl10-chunktasks.spec.js`); cache put 134 ms left as is (IndexedDB structured-clones the string inside the browser, cannot be sliced without changing the stored format); not yet released | 02 |
| CL-11 | 2.6 | named-site fixes (Steam app, Discord, Kahoot, Khan, Tumblr) | Discord built 2026-11-26 (`item/cl11-discord` `22b574c`, switch `cssImgLate`, default off): cause was the page waiting for all ~265 images named in its linked CSS (55 s); with it on shown 21 to 22 s, 3 of 3; item gate with it on 2026-11-26 23:10 PASS (sites 37/45 vs 35/45, speed 0 fail); SHIPPED ON in 1.2.11 (`773a35f`, deployed 2026-11-27 1:06 AM Central, rollback `LB_FEATURE_CSSIMGLATE=false` or `./deploy.sh 409dcd7`); the rest of Discord's 21 s is 58 fonts and ~18 scripts. Kahoot, Khan, Steam, Tumblr still planned (2026-12-19 static pass: Tumblr script errors are its own proof-of-work check, no rewrite fault; Steam scripts and font CSS clean, blank text needs one browser run; Kahoot waits on CL-6 / SV-4); 2026-11-27 Khan: Fastly bot check from the data-centre address, outside our control (no code fix); Steam: shown 9.5 s vs 16.6 s, the 22 to 26 s freeze is gone, the rest is queue wait (148 queued, 9.7 s average wait), image lane work helps | 02 |
| CL-12 | G8 | device cache that survives | planned | 02 |
| CL-13 | H7 | lighter app shell | measure first | 02 |
| CL-14 | N10, H3 | transport bench (epoxy-tls vs libcurl.js) | planned (research) | 02 |
| LD-1 | G1 | visible-first images | measured 2026-12-01 with the new `vpImages` mark (shipped in 1.3.0): fx-news cold -6 %, warm -12 %, fx-grid +4 % / -3 %, no layout shift; rule (20 % on 2 of 3) not met, stays OFF | 03 |
| LD-2 | N7, 2.4 | hover prefetch | ready in 1.2.7, on (2026-11-23: the 11-22 sites fail was a stale branch without the YouTube block, plus Quizlet bot-check flake on both sides; speed 0 fail) | 03 |
| LD-3 | H2, 4.3 | streamed documents | measure first (LD-3a) | 03 |
| LD-4 | H1 | warm connections | planned | 03 |
| LD-5 | pageCache, warm | instant repeat visits back on | CLOSED 2026-12-01, no code: the device caches already give instant repeat visits (fx-news-fresh warm shown about 190 ms); pageCache and warm stay off | 03 |
| SV-0 | G6, 1.3 | VPS CPU and RAM budget | first table 2026-12-07 from one week of samples (spec 04); redo after paid load | 04 |
| SV-1 | S1 | image lane (WebP, cache) | shipped 1.2.0, OFF | 04 |
| SV-2 | 5.1, 5.2, G2 | image lane on, coverage | VPS `imglane` service up 2026-11-27 (gate `b5ab930`); HALL privacy "Faster images" line live 2026-11-27; build switch on in 1.2.12 (members opt in, off by default); real-pair lbtest check after deploy, coverage next | 04 |
| SV-3 | N6, G2, 5.3 | resize to shown width, WebP only | planned | 04 |
| SV-4 | S2, G3, G4, 5.4 | shared rewrite cache, server rewrite | LIVE in 1.3.0 2026-12-01 (`srvRewrite` on, VPS `rwcache`, rwVer stamp); gain to read from the rwcache counters | 04 |
| SV-5 | G5, 5.5 | URL mode and overnight prewarm | planned | 04 |
| SV-6 | G7 | home second-layer cache | later (parked) | 04 |
| TL-1 | L1, L3 | lockdown CSP and 3 rewriter gaps | release A shipped in 1.2.5 (`cec4d6f`, 2026-11-19 14:28, switches OFF); release B (on) planned | 05 |
| TL-2 | L3 rest | remaining rewriter gaps | built 2026-11-27 (`item/tl2-gaps` `1fe9035`, inside `rwGaps`; insertRule keeps rule order and index); item gate with it on 2026-11-27 19:55 PASS (sites 29/45 vs 28/45, speed 0 fail); in 1.2.12 with the switch off until lockdown; open: `_sanitizeMediaHTML` `\b` in a template literal | 05 |
| TL-3 | L2, N5, 4.1, 4.2 | SW lane gaps, then lane on | lane shipped 1.2.0 OFF; 5 gaps built 2026-12-19 on `item/tl3-gaps` (uncommitted, switch still off; turn-on gates not run) | 05 |
| TL-4 | L4 | out of scope, documented | documented (`docs/1.3/OUT-OF-SCOPE.md`), wording for Boss | 05 |
| TL-5 | (new) | direct-load table | planned | 05 |
| BC-1 | 1.1 Part A | human-check detector | shipped 1.1.0 | 06 |
| BC-2 | 1.1 Part B, J4 | request hygiene | shipped 1.1.0 | 06 |
| BC-3 | J5, B5, 7.2 | Google sign-in card | ready in 1.2.2 | 06 |
| BC-3b | K2 | YouTube blocked card | ready in 1.2.2 | 06 |
| BC-4 | J1, B1, 7.1 | challenge experiment, then cards per kind | built, off; fixture run pending | 06 |
| BC-5 | J2 | keep the member's own pass | planned (check first) | 06 |
| BC-6 | J3 | relay reputation (rDNS, abuse page, counter) | rDNS done 2026-11-19 (forward-confirmed); no abuse page (Boss); request counter built (gate `src/reqrate.ts`, alert only, 600/min for 5 min, tested; off-switch none, no block) | 06 |
| BC-7 | B2, T3 | challenges per site and vantage | planned | 06 |
| BC-8 | B3, 7.3 | private search page | later (CPU budget) | 06 |
| (none) | B4, 7.4 | home egress | dropped (Boss, 2026-11-19) | 06 |
| VD-1 | I1, M-N5, Phase 6 | stream media bodies | planned | 07 |
| VD-2 | I3 (non-YouTube) | quality at shown size, 480p start on small devices | built on item/vd2-quality, switch `videoFit` (build default true), not deployed | 07 |
| VD-3 | I2 (non-YouTube) | posters through the image lane | planned (in SV-2) | 07 |
| (none) | I3 Executive buffering, YouTube parts of I1 to I3 | | dropped | 07 |
| MS-1 | 0.1 | native column | planned | 01 |
| MS-2 | 0.2 | in-app bench for the school Chromebook | planned | 01 |
| MS-3 | 0.3 | steadier gate | moved to TS-2, TS-4 | 08 |
| MS-4 | 0.4, 1.1, B2 | real-VPS lane (`lbtest`) | accounts made 2026-11-19 (lbtest No. 0111 Cardinal $0, lbtest-free No. 0112 Ordinal; credentials `~/.config/gll-cloud/lbtest.env`); lane built (not yet run), `scripts/vps-lane.sh` | 01 |
| MS-5 | 1.3, 1.4 | VPS sampler, meter alerts | sampler live on the VPS since 2026-11-20 (branch `tools/1.3-measure`, merged to main 2026-12-07); hourly Kuma push "Limitless: VPS transfer" from the Gamble VM cron since 2026-12-07 | 01 |
| MS-6 | Phase 0 exit | "x native" table per Minor | planned | 01 |
| MS-7 | S9b samples | field numbers per release | exists | 01 |
| TS-1 to TS-8 | F, T1, T3 | gate runner, quiet machine, build cache, A/B early stop, tags, baselines | TS-1, 2, 3, 4, 5, 6 built and MERGED TO MAIN 2026-12-06 (was `tools/1.3-test-speed`, in use since 2026-11-19); TS-7 planned; TS-8 built 2026-12-19 (`scripts/save-baseline.sh`, rc gate on a tagged sha calls it; first file at the next release) | 08 |
| AD-0 to AD-3 | K3 gate line | catalog prices, receipt, number suggest, Grant plan tab | ready in 1.2.6 (gate `2b346b0`) | 09 |

New from the brainstorm (2026-11-19, `docs/1.3/BRAINSTORM-2026-11-19.md`):

| new id | item | status | spec |
|---|---|---|---|
| CL-15 | token-level rewriter with AST fallback | SHIPPED ON in 1.2.9 (`ddf9890`, deployed 2026-11-25 8:35 AM Central, rollback `LB_FEATURE_TOKREWRITE=false` or `./deploy.sh 443359b`): 0 parity differences on the golden corpus and official-site scripts, 8.4x faster than acorn on the 5 biggest bundles; sites rerun PASS; final speed A/B Chromebook 28/28 pass, Chromium 5 inconclusive near zero (shipped on Boss's override); record `docs/releases/1.2.9.md` on `release/1.2.9` | 02 |
| CL-16 | adaptive defaults per device | planned (after MS-8) | 02 |
| CL-17 | libcurl WASM compile check on the device | measure first | 02 |
| LD-6 | connect to the search engine at boot | parked with LD-4 (Boss, 2026-11-20): no connect-only call in libcurl.js 0.7.5 | 03 |
| LD-7 | connect while typing | parked with LD-4 (Boss, 2026-11-20): no connect-only call in libcurl.js 0.7.5 | 03 |
| LD-8 | Lite view (Readability) | ready in 1.2.8 (`release/1.2.8`, item gate 2026-11-23_1817: e2e full pass, speed 0 fail, sites only Discord, which also fails on 1.2.7) | 03 |
| LD-9 | fast restore after tab discard | planned | 03 |
| LD-10 | prerender on strong intent | later | 03 |
| LD-11 | fast search option | ready in 1.2.7 (item gate PASS 2026-11-21) | 03 |
| LD-12 | idle prefetch of likely next pages | later (after LD-2) | 03 |
| LD-13 | text before fonts (`font-display: swap`) | ready in 1.2.7, on (item gate PASS 2026-11-21 with it on) | 03 |
| LD-14 | lazy embeds | ready in 1.2.7, on (item gate PASS 2026-11-21 with it on) | 03 |
| SV-7 | native fetch lane for public files | built, off (app side + nginx `/p/`; `features.pubLane`, build default false; waits on the gate `/p/` route, privacy line D6 and the HALL legal change) | 04 |
| SV-8 | stable lane URLs with a relay cookie | planned | 04 |
| SV-9 | VPS network tuning (BBR, buffers, unbound) | done on the VPS 2026-11-16 (found 2026-11-28; spec said planned) | 04 |
| SV-11 | Cloudflare free edge for lanes | spec written; go given (Boss, 2026-11-23: Claude does the Cloudflare side when it can, else Boss later); waits on SV-7, SV-8 and SV-2 (image lane on) | 04 |
| TL-6 | leak zoo fixture | built on `tools/1.3-leakzoo` (`31bad31`, 65 cases, 34 known leaks), not merged | 05 |
| TL-7 | no real service worker from proxied code (security) | built 2026-11-27 (`item/tl7-swguard` `d0c601d`, no switch); item gate 2026-11-27 23:45 PASS (sites 32/45 vs 28/45, speed 0 fail); IN 1.2.12 | 05 |
| BC-9 | site status hints | planned | 06 |
| MS-8 | field breakdown samples | SHIPPED in 1.2.10 (2026-11-26, combined e2e clean) | 01 |
| MS-9 | "this page was slow" report | planned | 01 |
| TS-9 | real-site recordings as fixtures | planned | 08 |
| TS-10 | rewriter micro-bench per commit | built, merged to main 2026-12-06 (loads `app/rewriter.js` via `scripts/rw-node.mjs`) | 08 |
| TS-11 | automatic bisect | built 2026-12-19: `scripts/bisect.sh <good> <bad> --row <row> [--dry-run]`, unit tested commit picking; no real gate run yet | 08 |
| TS-12 | non-timing suites side by side | planned | 08 |
| AD-4 | admin speed card | planned (after MS-8) | 09 |
| EN-1 | BX-3, BX-4 | Chrome-grade network engine (own libcurl.js build: BoringSSL, zstd, post-quantum key share, Chrome HTTP/2) | planned (spike first) | 2.0/15 |
| EN-2 | - | turn-on campaign for built switches (table in `docs/2.0/engine-progress.md`) | planned | 2.0/16 |
| EN-3 | BF-9 | logins that work (Microsoft first, then game and video sites) | planned | 2.0/16 |
| EN-4 | MS-2 | weekend Chromebook kit | planned | 2.0/16 |
| EN-5 | - | GUST upstream quick ports (`docs/UPSTREAM.md`) | planned | 2.0/16 |
| EN-6 | - | compiled (oxc, WebAssembly) page rewriter | planned (spike first) | 2.0/15 |
| EN-7 | - | HTTP/3 WebTransport relay connection, WebSocket fallback | planned (spike first) | 2.0/15 |
| EN-8 | - | slimmer VPS path (relaygate hop) | planned (spike first) | 2.0/15 |
| EN-9 | SP-10 | memory on 4 GB | measure first | 2.0/16 |
| EN-10 | - | bigger GUST upstream ports (caching, SW emulation, leaks, games) | later | 2.0/16 |
| EN-11 | - | opens with no network (local home) | planned, needs Boss's OK | 2.0/16 |
| EN-12 | - | monthly upstream watch | planned | 2.0/16 |

## Switches still off (checked 2026-11-23, Boss asked for every finished switch on in the next update)
- lockdown + rwGaps (TL-1 B): the only on-run (2026-11-19 job C) lost images on 28 sites; needs TL-5 and TL-2 first.
- curlWorker (CL-8): slices 1 and 2 of 5 built (OFF); slices 3 to 5 and a school-Chromebook run first.
- swDoc (TL-3): TL-7 service worker guard (security) and the 5 lane gaps first.
- imgLane (SV-2): HALL legal line (branch `legal/limitless-imglane-line`, approved), SV-0 VPS budget and an MS-4 run first; its own release.
- visibleFirst (LD-1), pageCache + warm (LD-5): gated 2026-11-23, both stay off in 1.2.7 (see rows LD-1, LD-5 and docs/releases/1.2.7.md on release/1.2.7).

## Release pace (Boss, 2026-11-18)
Speed items ship as each one is ready, in small releases over days and weeks, not saved up into one big release. Each item keeps its feature switch so a rollback is a build flag, and one item per release pins any speed regression to its change. The release rules still apply (24 h hold after a Minor, at most 2 deploys a day, Boss runs every deploy).

## Kept records

### Tier ladder (Boss, 2026-11-18 afternoon)
Free (Ordinal) traffic stays off our VPS. Relay-side work is paid only, as a ladder: **Cardinal** = shared cache + image shrink; **Prime** = plus server rewrite + prefetch; **Executive** = plus media help. When the VPS is busy, priority lanes: Executive, then Prime, then Cardinal (no hard CPU numbers promised).

### K. Tiers, prices, caps, promises
- Today (gate src/membership.ts, placeholders, not public): Ordinal free 3 Mbit/s, 240 min a day; Cardinal $15 a year, 15 Mbit/s, 12 GB a week; Prime $35 a year, 30 Mbit/s, 100 GB a month; Executive per person, 80 Mbit/s, 200 GB a month.
- **Caps go weekly for all tiers** (e.g. Cardinal 12, Prime 25, Executive 50 GB a week; final numbers from cost).
- **Prices from cost + margin** (VPS costs $40 a year, Boss 2026-11-18): VPS cost per member per tier from measured data and CPU, plus margin, checked against a student budget.
- **Plan for up to 25 paid members** on the one VPS; adjust when membership changes. At full caps 2.5 TB fits about 48 Cardinal, 25 Prime or 12 Executive; the cache raises that.
- **Promise = measured examples on our test pages only**, Ordinal against each paid tier, refreshed each release.

### K2. Capacity plan (Boss, 2026-11-18 evening): 50 users, 4 Executives, no YouTube
- **Target: about 50 paid members** on the one VPS (was 25). **Executive limited to 4 seats.**
- **YouTube is not allowed on our relay.** Gate refuses WISP CONNECT to youtube.com, youtu.be, youtube-nocookie.com, googlevideo.com, ytimg.com (gate already sees the hostname per stream: `src/sites.ts` `isVideoHost`, `src/wisp.ts`), and the app shows a plain card instead of a broken page. **Blocked everywhere, all tiers (Boss):** the app refuses those hosts before any request (same place as the hosts blocklist, `LB_blocklist`, not switchable by the member), plus the gate refusal on our relay. Known limit: on public relays only the app enforces it (a modified copy of the open-source app skips it, as with the Ordinal speed cap). Effect: removes the worst data risk (YouTube fetched 43.7 MB to play 2.9 MB); I1 drops in rank, I2/I3 YouTube parts are dropped; other video sites (Twitch, Vimeo) stay under the gate's video cap.
- Budget: 2,500 GB member traffic a month (5 TB both ways), planned at 80 percent = 2,000 GB. Reference mix: 23 Cardinal, 23 Prime, 4 Executive. No cache savings counted.
- Usage scenarios without YouTube (estimates, GB a week C / P / E, then fleet GB a month): worst = everyone at cap (10/20/40: 3,683, over budget; 5/10/20: 1,842, fits); heavy 5/10/25: 1,928; average 2/4/8: 737; light 1/2/4: 368; minimal 0.3/0.6/1.5: 116.
- **Caps decision (Boss): launch with 10/20/40 GB a week plus the auto pause at 80 percent of the month, measure one week of real per-member use, then lower if needed.** Previous note: : 10/20/40 GB a week only fits 50 members if most are not at cap (top-up and cap pause at 80 percent protects the box); 5/10/20 fits even the worst case. Measure one week of real per-member use (the gate already counts) before choosing.
- Past the data budget the limits are uplink (`TOTAL_UPLINK_MBPS=300` set on the relay; check the RackNerd port speed) and 2 CPU cores (server rewrite, image shrink); at 50 members with about 25 online at once, about 12 Mbit/s each.

### K3. Pricing (Claude proposal 2026-11-18; APPROVED by Boss 2026-11-19, not open for sale yet)
- **Status (Boss, 2026-11-19):** the prices below are final. Plans stay closed (`plansOpen` false) until Boss opens them; the gate catalog already carries $15 / $25 / $50 and deals $10 / $20 / $40 (merged with 1.2.7, checked 2026-11-26).
- Cost: VPS $40 a year, about $1.33 per TB of transfer; a full-cap seat costs $0.83 (Cardinal) to $3.47 (Executive) a year (research job E, PLAN-NOTES K). Price is set by what members will pay, not cost; capacity (K2) is the real limit.
- Evidence: beta testers said about $12 a year for Cardinal and $20 to $25 for Prime.
- Proposal, round $5 steps for cash: **Cardinal $15 a year (deal $10), Prime $25 (deal $20), Executive $50 (deal $40), Executive max 4 seats.** Deals $5 each, stackable to a floor ($10 / $15 / $30): early or beta members, bring a friend ($5 off both), pay 2 years at once, seasonal sales.
- **Top-ups**: $5 = 20 GB, $10 = 50 GB, any paid tier, last until used or renewal; sales pause automatically at 80 percent of the VPS month.
- Revenue at 50 members (23 C, 23 P, 4 E): list $1,120 a year, all at deal price $850, against $40 VPS; room for a second VPS ($40) when uplink or CPU runs out.

### N2 result: parser bench (R3, 2026-11-18, Chromium 4x CPU throttle on the page thread, medians of 5, ms)
Method: the app's own `rewriteLocationRefs` (extracted from `app/main.js`, `imp` on) with only the parse call swapped; parse ms is the parse alone, rewrite ms is parse + the `acorn.walk.ancestor` walk + the edit join. Real bundles fetched on 2026-11-18 from this VM (not committed): Steam `store/main.js`, a Discord web app chunk, Kahoot's controller and one app chunk, one Reddit chunk. Bench deps (acorn 8.14.0, meriyah 7.4.2, `@oxc-parser/wasm` 0.60.0) installed only in a scratch directory, not in `package.json`.
**Caveat: CDP cannot throttle Workers** ("Operation is only supported for pages, not workers"), so the 4x run is on the page thread with the same code and the Worker run is at 1x. The ratio between parsers is what counts; a real Chromebook Worker sits between the two columns.

| bundle (size) | acorn 8.14 parse / rewrite, 4x | meriyah 7.4.2 parse / rewrite, 4x | oxc WASM 0.60 parse / rewrite, 4x | Worker 1x: acorn / meriyah / oxc rewrite |
|---|---|---|---|---|
| Reddit chunk (68 KB) | 139 / 138 | 192 / 237 | 308 / 345 | 29 / 48 / 88 |
| Discord app chunk (1.2 MB) | 1420 / 1981 | 1189 / 1635 | 6220 / 6718 | 549 / 505 / 1732 |
| Steam `store/main.js` (1.9 MB) | 1976 / 2445 | 1331 / 1920 | 7323 / 8357 | 514 / 481 / 1835 |
| Kahoot app chunk (2.0 MB) | 2707 / 3456 | 1361 / 2296 | 9510 / 10794 | 877 / 722 / 2477 |
| Kahoot controller (5.5 MB) | 3701 / 4628 | 2194 / 3270 | 13161 / 14804 | 1051 / 1053 / 3511 |

- **Output:** all three parsers gave a byte-identical rewritten script on every bundle (the same edits), so the ESTree shapes `rewriteLocationRefs` reads (`MemberExpression`, `Identifier`, `Property`, `ImportExpression`, `VariablePattern` via acorn-walk) are compatible as used. Nothing failed to parse.
- **Compatibility changes a swap needs:** meriyah: `ranges: true` (for `start`/`end`), `next: true`, `webcompat: true`, `globalReturn: true`; it has no mixed script/module mode, so it needs `parseScript` first and `parseModule` on a SyntaxError (acorn's `allowImportExportEverywhere` does both in one pass); acorn-walk (`acorn.walk.ancestor`) still works on its tree, so the walk stays; no `allowHashBang` / `allowAwaitOutsideFunction` options (webcompat covers hashbang; top-level await only in module mode). oxc: `parseSync(src, {sourceType})` returns the program through serde, `sourceType` must be chosen like meriyah, errors come back in an array, not thrown.
- **Sizes (raw / gzip):** acorn.min.js 122 KB / 36 KB (includes acorn-walk); meriyah.umd.min.js 118 KB / 33 KB (the walker would still come from acorn.min.js, so the total grows, not shrinks, unless acorn-walk alone is vendored, about 8 KB); oxc WASM 737 KB + 15 KB glue / about 260 KB, plus an async WASM init in every Worker.
- **Reading:** meriyah parse is 1.1x to 2.0x faster than acorn on the big bundles (Kahoot app chunk 2.0x, controller 1.7x, Steam 1.5x, Discord 1.2x) but 1.4x slower on a 68 KB file; total rewrite is 1.1x to 1.5x faster (the walk and join are the same cost and now dominate: walk + join is about 0.5 to 1.4 s of the rewrite). The oxc build tested (0.60, the wasm-bindgen web package; the napi WASI build needs threads and cross-origin isolation) is 3x to 5x SLOWER than acorn, because it turns the AST into JS objects through serde; not a candidate in this form.
- **Verdict for N4:** meriyah is a small, real gain (up to about 30 to 40 percent of rewrite time on large bundles, 1.1 s of 4.6 s on the Kahoot controller at 4x) at the cost of a parser option change and the script-then-module retry; it does not remove the first-visit rewrite. Not swapped. Larger wins are elsewhere (S2 shared cache, skipping the walk).
- **Not measured:** Reddit's real feed bundle (this VM's address gets the Reddit bot check, so only a 68 KB chunk was fetchable), Discord's 12.7 MB main bundle, the real Chromebook, memory.

### N4 status (BUILT 2026-11-18, branch worktree-agent-a64ab688fea352956)
Worker parser swap behind `features.meriyah` (build `LB_FEATURE_MERIYAH`, default true): meriyah parseScript, then parseModule, then acorn as last resort (counted in `LB_rewrite.stats().meriyahFallback`); off is exactly the old acorn path and never fetches meriyah. Vendored `vendor/meriyah/7.4.2/` (ISC, verified against the npm tarball integrity). Test `tests/e2e/meriyah.spec.js` (identical output on and off). Not yet measured in the speed gate.

### N3 status (R3, 2026-11-18): the cheap form already exists
`rewriteLocationRefs` begins with `if (!src || (src.indexOf('location') === -1 && !(imp && /\bimport\s*\(/.test(src)))) return src;`, so a script with no `location` substring and (with `importHelper`) no `import(` is never parsed. A token-level scan (word-boundary `location` or the string `'location'`) was tried on the 38 fetched bundles of 16 KB or more (28.6 MB): 27 contain the substring and the same 27 contain the token, so a finer scan skips nothing more here. No `rewriteSkip` switch was built.


### N8 status (2026-11-18): BUILT
6 WISP sockets for paid tiers. Effective sockets = min(setting, features.ownSockets, tier cap); tier cap 6 for cardinal, prime and executive with membership on, 4 otherwise. Caps raised to 6 in app/main.js (feature clamp, router clamp, setting, stepper) and scripts/build-static.sh (0 to 6, default 6). Rollback: build with LB_FEATURE_OWNSOCKETS=4. Checked: the gate (limitless-gate src/wisp.ts, config.ts) refuses a WebSocket upgrade with 429 once a user has 8 open sockets, counted per user across all windows; in-app tabs share one router, so one window peaks at 6 shards + `v/` + `dl/` = 8, exactly the cap (sockets open lazily). Two separate browser windows of one user can exceed 8 (already true at 4: 12), the failed open follows the normal failed-socket path. Tests: tests/e2e/router.spec.js (tier cap, rollback value, 6 shards).

## D. Sources (2026-11-17 web search)
- oxc parser benchmark (Node, NAPI): https://github.com/oxc-project/bench-javascript-parser
- older meriyah vs acorn numbers (Node, 2022): https://github.com/prantlf/ecmascript-parser-benchmark
- Scramjet rewriter uses OXC in Rust/WASM (docs mirror): https://www.mintlify.com/mercuryworkshop/scramjet/advanced/rewriters
- SearXNG limiter (4 non-HTML requests per IP per hour): https://docs.searxng.org/admin/searx.limiter.html
- no head-to-head epoxy-tls vs libcurl.js benchmark was found.

Last verified: 2026-11-19

## Overnight 2026-11-25/26 notes
- rw-bench compares against a saved base, so machine load alone fails it (MS-8 and CL-7 benched the same rewriter as base and still failed with different files each run). FIXED 2026-11-26 on `tools/1.3-test-speed` (merged into `tools/1.3-profiles`): the gate passes the base tree, base and candidate are timed interleaved in one run, an identical rewriter skips the compare; saved base is the fallback only.
- 1.2.9 rc speed rerun (Chromium profile, quiet window): 25 of 28 rows clean, 3 inconclusive (boot cold +41 ms, fx-news cold -105 ms), 0 fail.
- First x-native table (paid tier, real VPS, cb-low and cb-mid, 8 sites, 3 reps): cold shown about 2.5x native (1.8x to 3.5x), warm shown 1x to 1.7x. Table: `~/gll-planning/reports/limitless-speed/x-native-2026-11-26.md`. VPS byte counter read near zero: cause found 2026-11-26, `/_lb/me` read the store copy that is flushed every 30 s, so a short run read before the flush (caps were never affected, they use the live count). Fixed in limitless-gate `b5ab930`, live in 1.2.11 (2026-11-27).
- CI (GitHub Actions, public repo) approved 2026-11-25: unit + e2e run there on push (`.github/workflows/test.yml`); this replaces "gate runs on the VM only" for pass/fail tests. Speed A/B on CI is a trial only.
