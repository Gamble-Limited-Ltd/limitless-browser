# Membership early: progress

Status: S1 to S6 and S9 built; S1 to S6 ship dark in Limitless 1.8.0 (gate switches `codes`, `devices`, app switch `accountPage`, all off). S7 built 2026-12-18 (dark); S8 drafted on HALL `item/limitless-legal-s8`. Lighthouse Sales and HALL plans page still on their branches.
Current position: gate `release/lb-1.8.0` (S1, S2, S3, S6), app `release/1.8.0` (S4, S5); Lighthouse `item/limitless-sales`, HALL `item/limitless-plans-2` (all pushed 2026-12-18). Next: S7 site requests and Labs, S8 legal drafts for Boss.
HALL plans page (2026-12-18): `item/limitless-plans-2` merged up to HALL main, checks and e2e pass; held for the plans-open release. 2026-12-21: the sync and split view rows are cut (not built; they come back when they ship), so the page lists only built perks; still behind `PLANS_OPEN`.

## Done
- 2026-12-13: plan written (5 question rounds), decisions N51 to N63.
- 2026-12-13: design round, picks N66 (Executive invite only), N67 (Plans A, Request A, Sales B).
- 2026-12-14: S1 catalog terms ($20/$40/$80, 27 months at 2x), perk ladder fields, `max_years` 3, `priceToBring` on requests and the queue (gate, test `plans-s1.test.ts`).
- 2026-12-14: S2 codes (plan, trial, data), preview, redeem, stacking, plan queue, gifts and send to a username; admin setting `codes` off (gate, test `codes.test.ts`). Lead fix: plan codes follow the grant number rules (Prime needs a prime, Executive a block number).
- 2026-12-14: S3 gate: request meet place and email, change (open only) and cancel, 14-day expiry, contact data cleared 30 days after close; Lighthouse plug sales routes with grant, 10-minute undo, decline, member search, codes (test `sales-s3.test.ts`). (2026-12-22, checked: grant, undo snapshot and request update are one SQLite transaction; `Membership.tx` joins the outer one. Test `opening-day.test.ts`.)
- 2026-12-14: S3 Lighthouse Sales page (Sales B): queue, one-tap grant with undo toast, decline, grant without a request, make a code, logbook row per action. Lead fix: ids, undo time and the cap error now match the gate's real answers.
- 2026-12-14: S4 app Plans page (Plans A, Request A): 2-year switch, one request sheet, request card with change and cancel. Lead fix: Change shows only while the request is open (the gate refuses it after James has seen it); gate error codes shown in plain words.
- 2026-12-14: S9 HALL plans page and home band: numbers checked against the gate catalog (none changed), devices, sync, split view and Labs rows, prices and the 2-year line behind `PLANS_OPEN` (off), Executive never shown.
- 2026-12-18: S5 app account page (`limitless://account`, Overview B, N68) behind `accountPage` (off): member card, Plan, Codes and gifts (needs `me.codes`), Devices (needs `me.devices`), Usage tiles; greyed line for extra data below Cardinal; Membership entry opens it when on; Prime red `#e0464f` in `garnet` and `crplat`. Test `tests/e2e/account-page.spec.js`. Not built yet: speed receipt, site requests, Labs. Lead fix: preview and gifts read the gate's real answers (kind, mode, tier, days, gb, startsAt; `usedBy` list).
- 2026-12-18: S6 gate device limit (admin setting `devices`, off): `__Host-lb_device` cookie, coarse label, 30-day count, `/auth/devices` picker at sign-in, `/_lb/me.devices`, `POST /_lb/devices/signout`, owner override route (test `devices-s6.test.ts`). Known: picking a device closes all of the member's sockets (they reconnect); the pending sign-in lives in memory.
- 2026-12-18: N69/N70 app side (branch `item/launch-price`, gate `item/launch-price`): launch price on the Plans cards (list price crossed out, launch price, end date in Central; 2 years is launch plus list; never Executive), optional "Who told you about Limitless?" field sent as `friend` with plain-words `no_such_user` and `friend_self` errors, request card lines "Launch price" and "Bring a friend". Test: `tests/e2e/plans.spec.js`.

- 2026-12-18: S7 site requests and Labs. Gate (`item/site-requests` in limitless-gate, setting `site_requests` off): member form, monthly count per tier (Chicago month), cancel, notices, Lighthouse plug queue (Executive first) and status change, delete 90 days after close (N74; lead fix, missing from the brief). App (`item/site-requests`): Site requests tile, `limitless://labs` + Labs tile (switch `labs` off, `labs.json` into version.json), speed receipt tile (device only, `limitless:receipt:v1`). Lighthouse (`item/site-requests`): Site requests tab on Sales. Lead fix: Labs treated every built switch as fixed, so a real switch could never be tried; now only a switch on for everyone wins. Tests `site-requests.test.ts`, `account-s7.spec.js`, Lighthouse `salesRoutes.test.ts` + `sales.spec.ts`.
- 2026-12-22: opening-day rehearsal (`tests/stack/opening-day.spec.js`, gate `src/tests/opening-day.test.ts`). Fixed: admin Queue approve gave 1 year for a 2-year request and no friend month; undo wiped a code or friend month added after the grant; undo or void could drop a member whose time came from a code to Ordinal; a running trial blocked buying the plan being tried. Labs row on the Plans table (shows itself).

## Carried over
- Wayfinder backup for the Limitless address (N55): own plan, needs SY-1 sync.

## Decisions logged
N51 to N63 in `docs/2.0/MEMBERSHIP-EARLY.md` section 5.

## Questions open
None (Q-M1 to Q-M3 answered 2026-12-18, N78 to N80).

## Notes for Boss
Buying gets a one-tap Sales page in Lighthouse; members ask for a plan in Limitless and see how much cash to bring. Prices
$20 / $40 / $80 a year, 2 years gets 3 bonus months. Nothing changes for members until you open plans.
