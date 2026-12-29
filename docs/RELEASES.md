# Releases: Limitless Browser
Newest first. One block per release. Player-facing text lives in `CHANGELOG.md`; this file is the ops record. Live now: `.last-deploy-hash` and `git tag`. Built from the old CLAUDE.md state notes plus the Claude memory release log (2026-12-16); fields not recorded are left out.
Older detailed records: `docs/releases/`, indexed at the bottom.

## 1.15.0 (Minor)
- **Live:** 2026-12-29 3:32 PM Central home, 3:34 PM VPS, `219ae89`, gate `95d392b`
- **Changed:** `workspaces` and `profiles` on; workspace limits per member (extra ones of all profiles share the plan's number); two devices saving in the same instant merge (gate and app); a profile switch asks before typed text or a download is lost; Add favourite keeps the cursor. Gate also carries the cloud saves service (setting off) and the upgrade credit rule N105 (plans closed). Built and off: `isolate` (now with streaming and image lane), `cloudSaves`, `splitView`. HALL: "Workspaces in Sync" in the Limitless Addendum, live 3:31 PM, before the app. Record `docs/releases/1.15.0.md`.
- **Gate:** item gate `51c9be9` vs `6394ea2` said FAIL on 2 e2e cases (network change on the test machine; the test counted a warm-up request), both explained and rerun clean. Speed 0 fail, 24 of 32 undecided; sites 34 vs 34. Opening day and Sync on the real gate 11 of 11.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 6394ea2` with the gate at `2258fb7`, VPS `deploy-vps.sh 6394ea2`. Database copy `gate-20261229T213110Z.sqlite`. The new gate tables can stay.

## 1.14.4 (Patch)
- **Live:** 2026-12-23 12:28 PM Central home, 12:29 PM VPS, `6394ea2`, gate `2258fb7` (unchanged). 1.14.3 (the server half alone) was not released.
- **Changed:** pages that change their own address (`pushState`): `location`, `document.URL`, short links, the address bar, reload, bookmarks and Back follow (broken since 1.0); forms without a target ("Cannot open"); a frame inside a page can no longer change the address shown. Server: view hosts `v-<12 characters>.taps-holdings.org` answer one public file (for `isolate`, still off), through one rule in Wayfinder's edge (`1d6ab4b`, live 10:11 AM). `deploy.sh` now checks the public addresses.
- **Gate:** item gate `d2a20ac` vs `1e64fc9` said FAIL on 2 timing cases under load, both pass alone; speed 0 fail, 14 of 32 inconclusive, sites 34 loaded vs 33. Full e2e pass, server suite pass. `6394ea2` = `d2a20ac` plus docs and one test file.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 1e64fc9` with the gate at `2258fb7`, VPS `deploy-vps.sh 1e64fc9`. Wayfinder's rule can stay.

## 1.14.2 (Patch)
- **Live:** 2026-12-23 about 9:26 AM Central home, 9:27 AM VPS, `1e64fc9`, gate `2258fb7` (unchanged)
- **Changed:** script-loaded fonts (`FontFace`) go through the relay (they went straight to the site before, showing it the member's address), module workers, `fetch` url and `responseXML`, `document.write` in parts, `WebSocket.send` before open, command bar focus, one reload when a start file is lost to a network change, a menu opened again while closing stays open. Record `docs/releases/1.14.2.md`.
- **Gate:** item gate `03542fe` vs `4adbc01`: speed 0 fail, real sites equal, e2e 2 fails (cl10 timing, 3 of 3 alone; old popup race, also on 1.14.1, fixed). Full e2e on the final `1e64fc9`: 1158 pass, 0 fail.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 4adbc01` with the gate at `2258fb7`, VPS `deploy-vps.sh 4adbc01`

## 1.14.1 (Patch)
- **Live:** 2026-12-23 7:39 AM Central home, 7:41 AM VPS, `4adbc01`, gate `2258fb7`
- **Changed:** page and game fixes, human checks (one relay per checked site, the browser's real identity on all sites, honest card), start files checked against the build, two windows and two devices keep each other's changes, plan speeds and plan rules N96 to N99 (plans closed), VPS `WISP_LEAN "1"`. Off: `plans_open`, `codes`, `devices`, `site_requests`, `visibleFirst`, `chromeMatch`, `secureChecks`. Record `docs/releases/1.14.1.md`.
- **Gate:** item gate vs `3950ed3` said FAIL on one e2e case, speed 0 fail, sites equal; the case was the test setup (container networks cut a page load), full e2e rerun on the same commit 1143 of 1143.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 3950ed3` with the gate at `248c36f`, VPS `deploy-vps.sh 3950ed3`

## 1.14.0 (Minor)
- **Live:** 2026-12-22 9:14 PM Central home, 9:16 PM VPS (`d659a74`, gate `71d6872`, sync off), then 9:22 PM home and 9:23 PM VPS with sync on: `3950ed3`, gate `248c36f`
- **Changed:** `sync` on (bookmarks, favourites, settings; Cardinal and up, opt-in per device), picture markup parsed once instead of thousands of times (Steam freeze, live since 1.12.0), `URL.canParse` and `URL.parse` (GitHub), one download for pages that cannot stream, rewrite cache opened after a start, speed test marks check pages, money rules from the opening-day rehearsal (gate). Includes 1.13.1. Off: `plans_open`, `codes`, `devices`, `site_requests`, `visibleFirst`, `chromeMatch`, `WISP_LEAN`. Record `docs/releases/1.14.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 80772fb` with the gate at `9bbb1d9`, VPS `deploy-vps.sh 80772fb`. Sync alone: admin settings `sync: false`

## 1.13.0 (Minor)
- **Live:** 2026-12-22 11:51 AM Central home, 11:52 AM VPS, `80772fb`, gate `9bbb1d9`
- **Changed:** new screens (`screens2`: Settings, main menu, site menu), Labs (command bar, private window, strict protection), ad space hiding, uploads fix, `frameNet`, automatic health reports; page titles could run code in the app (fixed); "Allow ads on this site" reaches the loading side; load times right for pages that cannot stream. Off: `sync`, `visibleFirst`, `WISP_LEAN`. Record `docs/releases/1.13.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh a8cdb52` with the gate at `6d7d95d`

## 1.12.1 (Patch)
- **Live:** 2026-12-22 6:32 AM Central home, 6:33 AM VPS, `a8cdb52`, gate `6d7d95d`
- **Changed:** CSS text put into a style with `insertBefore` goes through the proxy (Kahoot, styled-components); 16 connections per member instead of 8 (gate); `lockdown` policy allows our image lane but the switch stays off (it hides the reCAPTCHA box). Record `docs/releases/1.12.1.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh a1e71db`

## 1.12.0 (Minor)
- **Live:** 2026-12-22 3:55 AM Central home, 3:58 AM VPS, `a1e71db`, gate `eb36053`
- **Changed:** streamed first visits (`streamDoc`), second try for quiet sites (`stallRescue`), `upFixes2`, `rwGaps` (direct loads 536 to 179 over 47 sites), HTTP/3 relay as a member switch, libcurl close and abort crash, Gimkit, routes that never reached the gate, speed test fixes, plans work (closed), `chromeMatch` for the owner. Record `docs/releases/1.12.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh a890f04` (gate stays)

## 1.11.11 (Patch)
- **Live:** 2026-12-21 7:10 PM Central, `a890f04` (no gate change, gate home and VPS unchanged)
- **Changed:** EN-1 Chrome-matching engine runs in the curl Worker (`chromeMatch`, off); curl-worker router refactor (on path); libcurl.js close double-free fix in the BoringSSL build only. Item gate `637c8ab` vs `b6bc486` with chromeMatch on (2026-12-21 1:03 PM, report `2026-12-21_1303-637c8ab`): speed 0 fail, 17 inconclusive of 32; sites 24/46 vs 19/46, only `connect` swaps. Off-path rerun (6:37 PM, report `2026-12-21_1837-637c8ab`): sites 25/46 vs 19/46, only duolingo (`script`, flaky on older builds). e2e load flakes differ per run (tab cap Escape; chunkTasks timing, chromebook profile), each passes alone; worker, router and start page specs 60 of 60 on merged main. Record `docs/releases/1.11.11.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 8e710f9` (no gate change)

## 1.11.10 (Patch)
- **Live:** 2026-12-21 6:27 PM Central, `8e710f9` (no gate change, gate home and VPS unchanged)
- **Changed:** first fix-pack entry: a `human-check` hint status for tumblr.com (BF-10, site-status seed); seed test updated. Item gate 2026-12-21 4:44 PM (report `2026-12-21_1644-1fb722e`, tags botcheck): speed 0 fail, 16 inconclusive of 32 (daytime); sites 24/46 vs base 19/46, regressed list only `connect` or `script` swaps on sites that also fail on older builds (cnn, duolingo, twitch); e2e 904 passed, 2 load flakes (`en11-offline`, `ld9-discard`), both 45 of 45 on a rerun alone. Record `docs/releases/1.11.10.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh f3c68f7` (no gate change)

## 1.11.9 (Patch)
- **Live:** 2026-12-21 11:53 AM Central, `f3c68f7` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `instantStart` default on (build-static.sh). Item gate 2026-12-21 10:29 AM (report `2026-12-21_1029-main`, with instantStart and warmSites): speed 0 fail, 16 inconclusive of 32 (daytime); e2e and sites pass. Record `docs/releases/1.11.9.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh b6bc486` (no gate change)

## 1.11.8 (Patch)
- **Live:** 2026-12-20 6:59 AM Central, `b6bc486` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `upFixes` default on (build-static.sh). Item gate 2026-12-19 7:59 PM (report `2026-12-19_1959-7b2693c`, with solvableChecks and upFixes): speed 0 fail, sites 24/46 vs 20/46. Record `docs/releases/1.11.8.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 4df4ca3` (no gate change)

## 1.11.7 (Patch)
- **Live:** 2026-12-20 6:57 AM Central, `4df4ca3` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `solvableChecks` default on (build-static.sh). Item gate 2026-12-19 7:59 PM (report `2026-12-19_1959-7b2693c`, with solvableChecks and upFixes): speed 0 fail, sites 24/46 vs 20/46. Record `docs/releases/1.11.7.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 7f01776` (no gate change)

## 1.11.6 (Patch)
- **Live:** 2026-12-20 6:56 AM Central, `7f01776` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `fixPacks` default on (build-static.sh). Item gate 2026-12-19 2:42 PM (report `2026-12-19_1442-7b2693c`, batch with memTrim, httpCache2, offlineHome, dailyLists, fixPacks): speed 0 fail, sites 26/46 vs 20/46. Record `docs/releases/1.11.6.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 26495a4` (no gate change)

## 1.11.5 (Patch)
- **Live:** 2026-12-20 6:54 AM Central, `26495a4` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `dailyLists` default on (build-static.sh). Item gate 2026-12-19 2:42 PM (report `2026-12-19_1442-7b2693c`, batch with memTrim, httpCache2, offlineHome, dailyLists, fixPacks): speed 0 fail, sites 26/46 vs 20/46. Record `docs/releases/1.11.5.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh f8f8af7` (no gate change)

## 1.11.4 (Patch)
- **Live:** 2026-12-20 6:52 AM Central, `f8f8af7` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `offlineHome` default on (build-static.sh). Item gate 2026-12-19 2:42 PM (report `2026-12-19_1442-7b2693c`, batch with memTrim, httpCache2, offlineHome, dailyLists, fixPacks): speed 0 fail, sites 26/46 vs 20/46. Record `docs/releases/1.11.4.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh eeb51d6` (no gate change)

## 1.11.3 (Patch)
- **Live:** 2026-12-20 6:51 AM Central, `eeb51d6` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `httpCache2` default on (build-static.sh). Item gate 2026-12-19 2:42 PM (report `2026-12-19_1442-7b2693c`, batch with memTrim, httpCache2, offlineHome, dailyLists, fixPacks): speed 0 fail, sites 26/46 vs 20/46. Record `docs/releases/1.11.3.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 058764c` (no gate change)

## 1.11.2 (Patch)
- **Live:** 2026-12-20 6:49 AM Central, `058764c` (no gate change, gate home and VPS unchanged)
- **Changed:** turn-on: `memTrim` default on (build-static.sh). Item gate 2026-12-19 2:42 PM (report `2026-12-19_1442-7b2693c`, batch with httpCache2, offlineHome, dailyLists, fixPacks): speed 0 fail, sites 26/46 vs 20/46. Record `docs/releases/1.11.2.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 11a4ab8` (no gate change)

## 1.11.1 (Patch)
- **Live:** 2026-12-20 6:46 AM Central, `11a4ab8` (no gate change, gate `003c9a9` home and VPS)
- **Changed:** turn-on: `gameCache`, `gameMode`, `liveBack` default on (build-static.sh). Item gate 2026-12-19 12:38 PM (report `2026-12-19_1238-main`). Record `docs/releases/1.11.1.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 79caf46` (no gate change)

## 1.11.0 (Minor)
- **Live:** 2026-12-20 6:43 AM Central, `79caf46` (gate `003c9a9`, home and VPS; gate change is a CLAUDE.md line only)
- **Changed:** dark-shipped bundle, all switches off: daily lists, site fix packs, service worker lane gaps, code cache, Chrome match engine and per-site fallback, upstream fixes, memory trim, response cache 2, offline home; Chromebook kit; bisect and baseline tools. Record `docs/releases/1.11.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh b27e9a2`, VPS `deploy/relay-vps/deploy-vps.sh b27e9a2`

## 1.10.0 (Minor)
- **Live:** 2026-12-19 3:44 AM Central, `b27e9a2` (gate `e1b6265`, home and VPS)
- **Changed:** new tabs load once; bench v2 (Quick test, stage line, per-site timeout); site requests, Labs and speed receipt shipped dark (`site_requests`, `labs`, `accountPage` off). Record `docs/releases/1.10.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 200b86c` with the gate at `b0d7c48` (home and VPS)
- **Follow-ups:** LD-3b cold fix not holding (`item/ld3b-cold`, rerun fx-grid and fx-article in the quiet window); Chromebook bench run is Boss's.

## 1.9.0 (Minor)
- **Live:** 2026-12-18 6:14 PM Central, `200b86c` (gate `b0d7c48`, home and VPS)
- **Changed:** launch price ($15 / $30 first year, off until `launch_until` is set) and bring a friend (+30 days each) shipped dark behind plans_open. Record `docs/releases/1.9.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 5c94a84` with the gate at `1324de7` (home and VPS)

## 1.8.0 (Minor)
- **Live:** 2026-12-18 12:16 PM Central, `5c94a84` (gate `1324de7`, home and VPS)
- **Changed:** paid-plan groundwork shipped dark (membership early S1 to S6): new catalog prices and terms, codes, plan requests and Lighthouse sales routes, device limit (`devices` off), account page (`accountPage` off), Prime red. Record `docs/releases/1.8.0.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh 3cc2b6f` with the gate at `e75ab03` (home and VPS)

## 1.7.1 (Patch)
- **Live:** 2026-12-14 8:01 PM Central, `3cc2b6f` (no gate change, VPS gate stays `e75ab03`)
- **Changed:** bench swaps the libcurl session only when `curlWorker` changes and reports log lines plus open worker requests on a stall; tab-bar banner fix; LD-3b warm cache fix (`streamDoc`, off) and BX-1 reCAPTCHA cause 4 built off (`solvableChecks` off). Record `docs/releases/1.7.1.md`.
- **Rollback:** `LB_ALLOW_DIRTY=1 ./deploy.sh c016e5d`
- **Follow-ups:** Chromebook bench stall not reproduced on the VM; waits on Boss's rerun.

## 1.7.0 (Minor)
- **Live:** 2026-12-14 1:37 PM Central, `c016e5d` (gate `e75ab03`, home and VPS; gate branch `release/lb-1.7.0`)
- **Changed:** `curlWorker`, `mediaStream`, `checkRetry` ON; `streamDoc` and the SP/BX-1 items OFF. Record `docs/releases/1.7.0.md`.
- **Result:** The rc gate tier waits for Boss (2026-12-14).
- **Rollback:** `./deploy.sh 4e8a8b8` with the gate at `489a5cd`, VPS `deploy-vps.sh ae1056d`
- **Follow-ups:** VPS `deploy-vps.sh` refuses a dirty `~/Browser`: run it from a clean worktree at the same sha.

## 1.6.0 (Minor)
- **Live:** 2026-12-12 8:43 PM Central, `4e8a8b8`
- **Changed:** BF-12 cookie popup hiding ON (`cookieHide`, slimmed: selectors keyed to ids/classes on the page); CL-8 slice 3 (`curlWorker`, off), LD-3b (`streamDoc`, off, document.write lane with its own tokenizer), VD-1 (`mediaStream`, off) pending real-site and Chromebook runs. Record `docs/releases/1.6.0.md`.
- **Rollback:** `./deploy.sh 2bf98ab`
- **Follow-ups:** Builder test ports must avoid 8590-8592 (rehearsal web/mock/VPS stand-in); a stale `~/.gll-prebuild.pause` over 6 h old makes `gate.sh` refuse.

## 1.5.0 (Minor)
- **Live:** 2026-12-12 5:01 PM Central, `2bf98ab`
- **Changed:** `siteHints`, `awakeTabs`, `autoReports` ON by build default; `cookieHide` OFF (gate: every warm row +200 ms shown / +500 ms load, 15k generic selectors injected per page once the list loads about 1 s after boot; cold rows untouched); `searchPage` OFF. Record `docs/releases/1.5.0.md`.
- **Rollback:** `./deploy.sh ad1437f`
- **Follow-ups:** TS-13 item run took 94 min vs 121. `deploy.sh` now ends with `relay-drift.sh` (VPS gate vs `~/limitless-gate` HEAD). Stray `python http.server` on 8599 from another session: use `LB_E2E_PORT=8597`.

## 1.4.3 (Patch)
- **Live:** 2026-12-12 12:10 PM Central, `ad1437f` (2.0 wave A small items, 4 Sonnet builders; gate `999fcdc`)
- **Changed:** BF-7 install (on), BF-12 shield per-site switch and savings counter (on), `cookieHide` (off), BX-8 `searchPage` (off), SP-10 `awakeTabs` (off), BF-14 `autoReports` (off, needs HALL privacy line). Record `docs/releases/1.4.3.md`.
- **Rollback:** `./deploy.sh 3d3143f`
- **Follow-ups:** `gll ship limitless --build` fails (no `deploy.sh build-only`): deploy with `LB_ALLOW_DIRTY=1 ./deploy.sh <sha>` then `rotate.sh check`. Builders sharing `app/main.js` conflict on the `LB_features` defaults line, the admin override list (about line 810/855) and the `build-static.sh` printf: resolve by unioning keys. `gate.sh` needs `--base <live sha>` or the A/B compares main to itself.

## 1.4.2 (Patch)
- **Live:** 2026-12-10 5:33 PM Central, `3d3143f`
- **Changed:** BX-6 "Report this site" button on the error cards (`siteReport`, on), BX-5 quiet retry (`checkRetry`, off), TL-2 last families (`rwGaps`, off). Record `docs/releases/1.4.2.md`.
- **Rollback:** `./deploy.sh e1e542c`
- **Follow-ups:** Britannica now challenges this VM on every build (gate sites "regressed" is the site, not us). TL-5 rerun with lockdown + `rwGaps`; BX-5 paid path test.

## 1.4.1 (Patch)
- **Live:** 2026-12-07 11:44 AM Central, `e1e542c`
- **Changed:** CL-10 general (injected scripts rewritten in the Worker, sliced decode/encode/base64, `chunkTasks`), TL-6 leak zoo on main, TL-2 meta refresh (`rwGaps`, off). Record `docs/releases/1.4.1.md`.
- **Rollback:** `./deploy.sh b30bf82`
- **Follow-ups:** Gate flake `googlesignin.spec.js` fixed with `expect.poll`.

## 1.4.0 (Minor)
- **Live:** 2026-12-06 9:44 PM Central, `b30bf82` (gate checkout `~/limitless-gate` `5ff8d98`; deployed by another session)
- **Changed:** `lbgate` joins the `gll_lighthouse` network (alias `limitless-plug`, port 3316) with `LIGHTHOUSE_PLUG=on`; ban screen. Record `docs/releases/1.4.0.md`.
- **Rollback:** `./deploy.sh 6c3ebea`

## 1.3.5 (Minor)
- **Live:** 2026-12-06 2:42 PM Central, `6c3ebea`
- **Changed:** VD-2 `videoFit` on, CL-10 IMU/import slicing, MS-2 bench fix (later run hid the finished load; stage text on misses), CL-8 slice 2 + Worker 4429 signal (`curlWorker` still off). Record `docs/releases/1.3.5.md`.
- **Result:** Gate sites failed on Amazon only; like-for-like 1/3 vs 1/3 = the VM address person check, not a regression (Amazon person check flakes on this VM on both builds).
- **Rollback:** `./deploy.sh 5e70749` (1.3.4)
- **Follow-ups:** pubLane 5-rep VPS rerun + relay CPU (2026-12-06 11:16 PM): no clear win (mixed page times, relay CPU under 2% both, more bytes on); `pubLane` stays OFF, HALL line unpublished.

## 1.3.4
- **Live:** 2026-12-06 2:08 AM Central, `5e70749` (VPS gate `d35db4e` imglane with `PUB_LANE=on`; home lbgate `0d55cfe`)
- **Changed:** BC-4 `challengeCards` ON; SV-7 `pubLane` still off. Record `docs/releases/1.3.4.md`.
- **Rollback:** `./deploy.sh d20d881` (1.3.3)
- **Follow-ups:** Real-VPS runs: `scripts/vps-lane.sh cardinal` (22:00-06:00 only), results in `~/.local/state/limitless-tests/results`. A stale `python3 -m http.server 8599` from an old worktree blocks `npm test`: kill it.

## 1.3.3
- **Live:** 2026-12-06 12:07 AM Central, `d20d881`
- **Changed:** no member change; VPS imglane `PUB_LANE=on`, `/p/` route.

## 1.3.2
- **Live:** 2026-12-05 7:48 PM Central, `9ecc357` (home and VPS gate `d43f881`, VPS relay `0cffeb2`, rwcache still `b33c536`)
- **Changed:** SV-3 image resize on, LD-9 discard restore, CL-12 device cache, MS-2 `limitless://bench`, AD-4 admin Speed card. GitHub release v1.3.2 made 2026-12-06. Record `docs/releases/1.3.2.md`.
- **Result:** Lockdown (TL-1 B) stays off: official sites still lose needed requests (`docs/1.3/DIRECT-LOADS.md`; Desmos, Classroom, Kahoot, Quizlet lose needed requests).
- **Rollback:** `./deploy.sh 53c9f82` and `deploy/relay-vps/deploy-vps.sh b33c536`
- **Follow-ups:** The version shown in `version.json` comes from `package.json`: bump it together with `LB_VERSION`. The quick speed A/B is noisier than its threshold on this VM: judge by rows that regress in every run (1.3.0 vs itself flagged 10 rows), and rerun suspects like-for-like (`LB_SPEED_ONLY`) before blaming the code. Master plan on `main`: `docs/1.3/NATIVE-SPEED-PLAN.md` (target: paid plans open in January 2027).

## 1.3.1
- **Live:** 2026-12-05 4:25 PM Central, Browser `53c9f82`, gate `1d1977e`
- **Changed:** 
- **Follow-ups:** `~/Browser` must sit on main: rotation uses its working-tree compose.

## 1.3.0
- **Live:** 2026-12-01 4:06 PM Central, `b33c536` (home and VPS gate `0fc8a05`)
- **Changed:** SV-4 shared rewrite cache: `features.srvRewrite` on, VPS service `rwcache` started with `--profile rwcache` (by hand after `deploy-vps.sh RWCACHE=1`); LD-1 marks only (`visibleFirst` off, best -12%); LD-5 closed.
- **Rollback:** `./deploy.sh 6cad2e5` plus `docker compose -p limitless-relay-vps stop rwcache` on the VPS (the app falls back by itself)
- **Follow-ups:** Deploy from `~/Browser` with `LB_ALLOW_DIRTY=1 ./deploy.sh <sha>` when that checkout holds uncommitted docs (`gll ship limitless` fails: no prebuilt, no `build-only`).

## 1.2.14
- **Live:** 2026-11-30 6:38 AM Central, `6cad2e5` (home + VPS gate `0fc8a05`)
- **Changed:** SV-8 lane cookie (`/i/session` + `/i/c/`), WISP keepalive, SV-12 rest. The 1.2.13 rerun cleared the fx-app hold (noise).
- **Follow-ups:** Real-pair lbtest check of `/i/c/` pending (VPS spec 22:00-06:00 only). Imglane needs a separate `--profile imglane up -d imglane` after `deploy-vps.sh`.

## 1.2.13
- **Live:** 2026-11-29 11:37 AM Central, `79b9c91` (gate `0f273f5`)
- **Changed:** shipped on Boss override of a speed hold (chromium fx-app cold load +14% vs 1.2.11); rerun vs 1.2.12 on 2026-11-30 1:13 AM. SV-12 VPS live 2026-11-28.
- **Result:** Override: speed hold - Boss: ship

## 1.2.12 (Patch)
- **Live:** 2026-11-28 11:52 AM Central, `9a36a90` (gate `b5ab930`, tag v1.2.12)
- **Changed:** TL-7 SW guard, CL-7 `rwPool` on, CL-10 `chunkTasks` on, TL-2 `rwGaps` built off, image lane build switch on (member opt-in).
- **Result:** The rc gate failed only on daytime noise (15 inconclusive, 0 slower; one e2e race that passed 5/5 alone); shipped on the item-gate + release e2e bar.
- **Follow-ups:** The gate's `gh` defaults to upstream nautilus-os/GUST: always pass `-R Gamble-Limited-Ltd/limitless-browser`. Worktrees need `ln -s ~/Browser/node_modules` for e2e.

## 1.2.11
- **Live:** 2026-11-27 1:06 AM Central, `773a35f` (gate `b5ab930`)
- **Changed:** CL-11 Discord fix `cssImgLate` ON (CSS images after shown, Discord 55 s to about 21 s) + `/_lb/me` live usage. CL-7 pool fixed but held (no gain on 4-core).
- **Follow-ups:** Limitless deploys run `./deploy.sh <sha>` from `~/Browser`: `gll ship limitless` cannot build until branch `ship/limitless` lands.

## 1.2.9
- **Live:** 2026-11-25 8:35 AM Central, `ddf9890`
- **Changed:** CL-15 token rewriter (`tokRewrite`) ON.
- **Result:** Override: speed gate - Boss: "Ship now" (last speed A/B left 5 Chromium rows inconclusive, counted as a fail by the gate rule; Chromebook 28/28 pass).
- **Rollback:** `LB_FEATURE_TOKREWRITE=false` or `./deploy.sh 443359b`
- **Follow-ups:** rwbench base file, MS-2 Chromebook measurement, Chromium boot/warm rows in a quiet-window (1-5 AM) A/B. Lesson: speed A/B outside 1-5 AM is noisy; a boot preload of `tokrw.js` made Chromebook slower.

## 1.2.0 (Minor)
- **Live:** not deployed in the old notes (speed land, popup bridge; SW lane, `curlWorker` and image lane built OFF; branch `release/1.2.0`, gate `release/1.2.0` in `~/limitless-gate`; earliest deploy was set to 2026-11-18 07:12 Chicago after the 1.1.0 hold). Record `docs/releases/1.2.0.md`.
- **Changed:** 

## 1.1.0 (Minor)
- **Live:** 2026-11-17 07:12 Chicago, `9bbe004` (deployed by Boss, rotation preflight OK; 24 h hold until 2026-11-18 07:12)
- **Changed:** design pass, plan numbers, Ordinal speed cap, bot checks, re-onboarding. Record `docs/releases/1.1.0.md`, plan `docs/1.1/PLAN.md`.

## 1.0.2 (Hotfix)
- **Live:** 2026-11-16, `cb0f8e0`
- **Changed:** the relay list probes our VPS relay with a token. Record `docs/releases/1.0.2.md`.

## 1.0.1 (Patch)
- **Live:** 2026-11-16, `2f4c181` (deployed by Boss)
- **Changed:** owner ceremony, number reset, theme CSS network first, admin Usage card.

## 1.0.0 (Major)
- **Live:** 2026-11-16, `7457927` (deployed by Boss, rotation preflight OK)
- **Changed:** `release/1.0.0` holds S4 to S9b, the speed and savings slices (PLAN 0.2d) and the version bump. Record `docs/releases/1.0.0.md`. VPS relay ran `5aef5b9` (gate `07aeed1`, `TOTAL_UPLINK_MBPS=300`). Plan and decisions: `docs/1.0/PLAN.md` 0.2b to 0.2d; build cards in section 8.
- **Follow-ups:** Open at the time: real-site run, VPS drills on the real pair after deploy, HALL 0.6.0 deploy, Boss's final plan numbers and prices. `main` was fast-forwarded only in Boss's deploy block.

## 0.3.0 (Minor)
- **Live:** 2026-11-15 09:43 (deployed by Boss, `072c108`, rotation preflight OK; 24 h hold until 2026-11-16 09:43)
- **Changed:** S1, S2a, S2b, S3 and fetch core were built 2026-11-10 to 11-12 and reused (Boss, 2026-11-14); relay off, blocklist, fault fixes, libcurl 0.7.5 and font preload added 2026-11-14/15. Record `docs/releases/0.3.0.md`.
- **Result:** Speed gate fails on the fx-frames fixture only (rows that already failed before 0.3): shipped on Boss's override. HALL legal text had to change first (notes section 6).

## 0.2.3
- **Live:** 2026-11-08, `c88ce5e` (deployed by Boss; legal v2, `LEGAL_VERSION=2026-11-08`)
- **Changed:** the hash in `.last-deploy-hash` was written by hand on 2026-11-09 (see `docs/FEATURES.md` "Deploy details").

## 0.1.0
- **Live:** 2026-10-19, `7067718` (deployed by Boss)
- **Changed:** launch.

## Older records
- `docs/releases/1.7.1.md`
- `docs/releases/1.7.0.md`
- `docs/releases/1.6.0.md`
- `docs/releases/1.5.0.md`
- `docs/releases/1.4.3.md`
- `docs/releases/1.4.2.md`
- `docs/releases/1.4.1.md`
- `docs/releases/1.4.0.md`
- `docs/releases/1.3.5.md`
- `docs/releases/1.3.4.md`
- `docs/releases/1.3.3.md`
- `docs/releases/1.3.2.md`
- `docs/releases/1.3.1.md`
- `docs/releases/1.3.0.md`
- `docs/releases/1.2.14.md`
- `docs/releases/1.2.13.md`
- `docs/releases/1.2.12.md`
- `docs/releases/1.2.11.md`
- `docs/releases/1.2.10.md`
- `docs/releases/1.2.9.md`
- `docs/releases/1.2.8.md`
- `docs/releases/1.2.7.md`
- `docs/releases/1.2.6.md`
- `docs/releases/1.2.5.md`
- `docs/releases/1.2.2.md`
- `docs/releases/1.2.1.md`
- `docs/releases/1.2.0.md`
- `docs/releases/1.1.0.md`
- `docs/releases/1.0.2.md`
- `docs/releases/1.0.1.md`
- `docs/releases/1.0.0.md`
- `docs/releases/0.3.0.md`
