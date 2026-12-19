# Limitless engine plan: progress

Plan: `docs/2.0/ENGINE-PLAN.md`. Specs: `docs/2.0/specs/15-engine.md`, `specs/16-reliability.md`. Upstream: `docs/UPSTREAM.md`.

## Status
Planned 2026-12-19 (research plus 4 question rounds with Boss, approved). Built 2026-12-19 by the builder session, all switches off
(as reported by that session; see its commits on origin/main): EN-4 kit, EN-5 ports (`upFixes`), EN-9 first slice (`memTrim`), EN-10
rule 1 (`httpCache2`), EN-11 offline home (`offlineHome`), EN-1 / BX-3 steps 1-2 (pipeline and survey; step 3 running).

## Current position
Next: EN-2 turn-ons (table below) and EN-1 step 3. EN-3 logins parked (QE2: Boss, relayed 2026-12-19, skip logins for now).

## Turn-on table (EN-2)
| Switch | Item | Blocker | Next step | Who | Last checked |
|---|---|---|---|---|---|
| `streamDoc` | LD-3b | fx-grid cold regression | quiet-window rerun of fx-grid and fx-article on `item/ld3b-cold` | Claude | 2026-12-19 |
| `solvableChecks` | BX-1 | real Cloudflare row needs one human click; reCAPTCHA stack fixture rerun | EN-4 weekend run; stack rerun under the gate lock | Boss, Claude | 2026-12-19 |
| `searchPage` | BX-8 | html.duckduckgo.com challenges the VPS | EN-1 (Chrome-grade engine) | Claude | 2026-12-19 |
| `liveBack` | SP-7 | branch `item/sp7-liveback` not merged | merge with switch off, then gate | Claude | 2026-12-19 |
| `instantStart` | SP-9 | branch `item/sp9-instant` not merged | merge with switch off, then gate | Claude | 2026-12-19 |
| `awakeTabs` | SP-10 | branch `item/sp10-bf7`; gate does not send the plan field yet | check main vs branch, merge, gate field | Claude | 2026-12-19 |
| `gameMode` | SP-6 | Chromebook frame-time measurement | EN-4 weekend run | Boss | 2026-12-19 |
| `gameCache` | SP-5 | Q4 game cache disk budget on the VPS | measure free disk, ask Q4 | Claude, Boss | 2026-12-19 |
| `fixPacks` | BF-10 | pack is empty | first entries from CL-11 findings | Claude | 2026-12-19 |
| `dailyLists` | BF-12 | user timer not installed | install timer, then gate | Claude | 2026-12-19 |
| `visibleFirst` | LD-1 | best result -12 percent, not on | re-measure on current main | Claude | 2026-12-19 |
| `swDoc` | TL-3 | SW document lane gaps | re-measure, check TL-3 status | Claude | 2026-12-19 |
| `warmSites` | SP-4 | HALL privacy line not live (QE5) | draft it in the bundled HALL update | Claude | 2026-12-19 |
| `POPULAR_COUNTS` (gate) | SP-1 | HALL privacy line not live (QE5) | draft it in the bundled HALL update | Claude | 2026-12-19 |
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
HALL: Faster images, Faster first visits, Problem reports, Automatic problem reports; not live: popular counts, warm sites, public
file lane, device list.

## Notes for Boss
Plan only, nothing changed for members. First up: switching on the speed features that are already built, a short weekend
Chromebook checklist, and fixing Microsoft sign-in.
