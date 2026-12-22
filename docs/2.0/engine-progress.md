# Limitless engine plan: progress

Plan: `docs/2.0/ENGINE-PLAN.md`. Specs: `docs/2.0/specs/15-engine.md`, `specs/16-reliability.md`. Upstream: `docs/UPSTREAM.md`.

## Status
Planned 2026-12-19 (research plus 4 question rounds with Boss, approved). Built 2026-12-19 by the builder session, all switches off
(as reported by that session; see its commits on origin/main): EN-4 kit, EN-5 ports (`upFixes`), EN-9 first slice (`memTrim`), EN-10
rule 1 (`httpCache2`), EN-11 offline home (`offlineHome`), EN-1 / BX-3 steps 1-2 (pipeline and survey; step 3 running).

## Current position
2026-12-21: 1.11.9 `instantStart` on, 1.11.10 first fix-pack entry (Tumblr hint), 1.11.11 EN-1 worker engine shipped dark (`chromeMatch` off). Earlier: 1.11.0 live (all off), then one Patch per switch 1.11.1 to 1.11.8 (gates in `docs/releases/1.11.0.md`). Next: review and merge `item/cold-regress` (pushed, not merged; based on 1.11.8, doc conflicts expected), turn on `streamDoc` then `swDoc`+`codeCache` in separate Patches, `chromeMatch` waits on Boss (N82). EN-3 logins parked (QE2: Boss, relayed 2026-12-19, skip logins for now).

## Turn-on table (EN-2)
| Switch | Item | Blocker | Next step | Who | Last checked |
|---|---|---|---|---|---|
| `streamDoc` | LD-3b | built on `item/cold-regress` (read-ahead, small docs take the complete path); item gate with it on 2026-12-21 (0c43a91): e2e 0 fail, speed 0 fail, sites only connect/script swaps; cold shown fx-news 1640 to 1001 ms, fx-slow 2841 to 768 ms. Open: cold load B ~116 ms on fx-app/fx-frames looks like a load-metric artifact under streaming, not confirmed | confirm the load metric, merge, turn-on Patch | Claude | 2026-12-21 |
| `solvableChecks` | BX-1 | ON since 1.11.7. Open: real Cloudflare row needs one human click; reCAPTCHA still fails as before | EN-4 weekend run | Boss, Claude | 2026-12-20 |
| `searchPage` | BX-8 | html.duckduckgo.com challenges the VPS | EN-1 (Chrome-grade engine) | Claude | 2026-12-19 |
| `liveBack` | SP-7 | ON since 1.11.1 (idle until membership is on) | none | Claude | 2026-12-20 |
| `swDoc` + `codeCache` | TL-3, CL-6 B | on `item/cold-regress`: first visit registers the worker after load (8d5fc3d, speed-only gate pass); error cards in reps traced to a lane document URL treated as a page navigation, fixed in e7676ea. Full item gate of e7676ea was started 2026-12-21 7:36 PM and cancelled at session end (not run) | full item gate of e7676ea with `--features swDoc=true,codeCache=true` | Claude | 2026-12-21 |
| `chromeMatch` | EN-1 / BX-3 | worker path built and shipped dark in 1.11.11 (item gate pass, `docs/2.0/results/EN-1-spike.md`); Chromebook numbers and a challenged-address A/B missing; build decision is Boss's (N82) | Chromebook run, challenge A/B from the VPS | Boss, Claude | 2026-12-21 |
| `instantStart` | SP-9 | ON since 1.11.9 (Prime and Executive) | none | Claude | 2026-12-21 |
| `awakeTabs` | SP-10 | ON since 1.5.0 (row was stale) | none | Claude | 2026-12-21 |
| `gameMode` | SP-6 | Chromebook frame-time measurement | EN-4 weekend run | Boss | 2026-12-19 |
| `gameCache` | SP-5 | Q4 game cache disk budget on the VPS | measure free disk, ask Q4 | Claude, Boss | 2026-12-19 |
| `fixPacks` | BF-10 | ON since 1.11.6; first entry 1.11.10 (Tumblr human-check hint); Steam is an empty frame after shown, not fonts (CL-11) | log Steam frame navigations, more entries from CL-11 | Claude | 2026-12-21 |
| `dailyLists` | BF-12 | ON since 1.11.5; `limitless-lists.timer` installed and running nightly | none | Claude | 2026-12-21 |
| `visibleFirst` | LD-1 | best result -12 percent, not on | re-measure on current main | Claude | 2026-12-19 |
| `swDoc` | TL-3 | SW document lane gaps | re-measure, check TL-3 status | Claude | 2026-12-19 |
| `warmSites` | SP-4 | privacy line live on HALL since 2026-12-13; the gate's `warm_sites` setting has no admin route, and the switch does nothing until paid members and `PREP_ON` exist | add the setting to the gate admin route (a gate Minor, home and VPS) with the paid-plans work | Claude | 2026-12-21 |
| `POPULAR_COUNTS` (gate) | SP-1 | privacy line live on HALL since 2026-12-13; needs a writable `POPULAR_DIR` and env on the VPS, and only feeds switches that are off | set up with `warmSites` | Claude | 2026-12-21 |
| `PREP_ON` (gate) | SP-2 | /p/ warm waits for a token source | see rwcache README | Claude | 2026-12-19 |
| image lane (member opt-in) | SV-1/SV-2 | privacy line live ("Faster images", QE5); public file lane line not live | gate the turn-on; draft the file lane line | Claude | 2026-12-19 |
Off on purpose (not in the campaign): `lockdown` (breaks Desmos, Classroom, Kahoot, Quizlet), `pubLane` (no win), `pageCache`, `warm`,
`rwGaps` (with lockdown), `accountPage` and `labs` (membership plan).

## Done
- 2026-12-19: plan written (ENGINE-PLAN, specs 15 and 16, UPSTREAM ledger), decisions N81 to N93.

## Carried over
- BX-3 and BX-4 (spec 10) are now built as part of EN-1. BF-9 (spec 12) is now EN-3.

## Questions open
QE3 Bare v3 (recommend no); QE4 UDP 443 on the VPS for EN-7.
Answered (Boss, relayed by the builder session 2026-12-19): QE1 yes, build the offline home; QE2 skip logins for now; QE5 live on
HALL: Faster images, Faster first visits, Problem reports, Automatic problem reports; popular counts and warm sites live
since 2026-12-13 (checked 2026-12-21); not live: public file lane, device list.

## Notes for Boss
Plan only, nothing changed for members. First up: switching on the speed features that are already built, a short weekend
Chromebook checklist, and fixing Microsoft sign-in.
