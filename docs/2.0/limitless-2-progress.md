# Limitless 2.0: progress

Plan: `docs/2.0/PLAN.md`. Specs: `docs/2.0/specs/10` to `14`.

## Status
- 2026-12-19: BX-4 built (branch `item/bx4`, not gated, not deployed), `features.chromeMatch` OFF: profile choice, fallback list `limitless:chromematch:fallback:v1`, clearance-cookie drop, `chromematch_fallback` report; matched session stub waits on BX-3. e2e `bx4-fallback.spec.js`.
Planned 2026-12-07. Wave A started 2026-12-10 (BX-5, BX-6 in 1.4.2). Starts after the January list (paid plans open to buy) ships or is parked.

- 2026-12-19 BX-3 steps 1 and 2 (uncommitted on `item/bx3-chromematch`): survey picked BoringSSL + lexiforest curl-impersonate patches; `scripts/build-libcurl.sh` builds a working wasm (1.95 MB vs 1.41 MB). Switch off, nothing vendored.
- 2026-12-19 BX-3 step 3 (uncommitted, same branch): glue `http_apply_profile` + `HTTPSession.set_profile`, zstd decode, `scripts/chromematch-capture.mjs` (Chrome 153 and 156 captured), `vendor/libcurl/0.7.5-bssl1` (2.02 MB wasm), `LB_chromeMatch.swap` on the main thread, switch still OFF; JA4 and HTTP/2 fingerprint equal Chromium (BX3-SURVEY.md "Step 3 result"). Open: Worker path, Chromebook capture and speed, step 5.

## Current position
1.7.0 live 2026-12-14 1:37 PM Central (`docs/releases/1.7.0.md`): curlWorker, mediaStream, checkRetry ON; streamDoc OFF (warm revisit regression; fix on `item/ld3b-warm`); SP-1 to SP-7, SP-9, BX-1 shipped OFF. BX-1 reCAPTCHA cause 4 solved on `item/bx1-recaptcha` (widget requests carry the widget's own origin). Both fixes merged on `release/1.7.1` (pushed, not deployed). Item gate 2026-12-14 1:40 PM with streamDoc and solvableChecks on (report `2026-12-14_1340-release_1.7.1`): warm revisit of fx-news-fresh now passes (238 vs 269 ms) and cold shown 1655 -> 913 ms, but fx-grid cold shown FAILS (634 -> 865 ms, 6 pairs) and e2e 815/816 (cl10 qjs timing flake, seen before under load); VM network was poor (sites 17 vs 22 of 46). 1.7.1 held: with streamDoc off it changes nothing for users. Next: Boss's Chromebook bench on 1.7.0, a focused fx-grid A/B to see if the cold-load cache store costs time, then ship 1.7.1. The rc gate waits for Boss.

Earlier: 1.7.0 build block 2026-12-12 night (`docs/2.0/WORK-2026-12-12b.md`): Boss order is speed and bot checks first, then paid plans, then the rest; BX-3/BX-4 and SP-11 held (need the Chromebook). On `release/1.7.0`, NOT gated, NOT deployed, waiting for Boss (more work from other sessions may join first): build defaults ON for curlWorker, checkRetry, mediaStream, streamDoc; new items built with switches OFF: SP-1, SP-2, SP-3, SP-4, SP-5, SP-6, SP-7, SP-9, BX-1 steps 1-2, BX-9 row, small fixes; gate side on limitless-gate `release/lb-1.7.0`. Full e2e on the branch: 802/803, the one failure was a real SP-4 double post, fixed. searchPage stays off: html.duckduckgo.com answers the VPS with its own check (2026-12-12).

Earlier: Wave A small items live in 1.4.3 (2026-12-12 12:10 PM Central, `docs/2.0/WORK-2026-12-12.md`), new switches OFF. 1.5.0 live 2026-12-12 5:01 PM Central (`docs/releases/1.5.0.md`): BC-9 hints, BC-7 table, siteHints, awakeTabs and autoReports ON; cookieHide OFF (every warm load slower: ~15k generic selectors per page, slim the rule set first); searchPage OFF (needs BX-1/BX-3). 1.6.0 live 2026-12-12 8:43 PM Central (`docs/releases/1.6.0.md`): cookieHide ON (slimmed); CL-8 s3, LD-3b `streamDoc`, VD-1 `mediaStream` shipped OFF. Next: real-site/Chromebook runs to turn those on, then wave B. BX-5 stays off until the paid path and the real pool pin are tested.

## Done
- 2026-12-14: 1.7.1 live (8:01 PM Central): bench stall mitigation + diagnostics, tab-bar fix; streamDoc and reCAPTCHA stay off.
- 2026-12-14: 1.7.0 live (1:37 PM Central).
- 2026-12-12 night: SP-1 to SP-7, SP-9, small fixes built (switches off) on `release/1.7.0`; BX-1 steps 1-2 merged (Turnstile completes with test keys; hCaptcha and reCAPTCHA open).
- 2026-12-19: BF-12 rule 2 daily lists (`item/bf12-lists`): build script, user timer files, gated /lists/ location, app fetch behind `dailyLists` (off); timer not installed.
- 2026-12-12: BF-14 auto reports (app + gate), BX-8 search page (+SP-8 warm-up), SP-10 awake tabs, BF-7 install, BF-12 client parts merged on main, switches off.
- 2026-12-10: 1.4.2 live (5:33 PM Central): BX-6 report button (on), BX-5 quiet retry (`checkRetry`, off). Record `docs/releases/1.4.2.md`.
- 2026-12-07: plan written (16 question rounds with Boss), decisions N1 to N50.

## Carried over
- From spec 06: BC-7 weekly table and BC-9 hints shipped in 1.5.0; BX-1, BX-3 and BX-7 feed them.
- BC-4 real-site row (one human click by Boss) is still open; BX-1 step 3 covers it.

## Decisions logged
N1 to N50 in PLAN section 5.

## Questions open
Q1 exact 2.0 prices; Q2 discounts; Q3 extra-data sizes and prices; Q4 game cache disk budget; Q5 lead numbers (N46 to N48, cloudSaveMb).

SP-5 game file cache (2026-12-19): app and gate sides built and tested, both switches off (`gameCache`, `PUB_GAME_HOSTS` empty = off); not deployed; Q4 disk budget still open.
BF-10 site fix packs (2026-12-19): built and tested on `item/bf10-fixpacks`, switch `fixPacks` off, pack empty (carries game hosts and hint statuses too); not deployed.

## Notes for Boss
Plans are written and waiting. Nothing changes for members until the first small item ships. Prices go up only with 2.0, and
everyone who bought before keeps their price.
