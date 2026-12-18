# Membership early: progress

Status: S1, S2, S3, S4 and S9 built 2026-12-14, not merged, not deployed. S5 (account page) waits for its design round with Boss.
Current position: branches (all unpushed): gate `item/membership-s3` (ad1b75a, holds S1+S2+S3), Lighthouse `item/limitless-sales` (40da7b1), app `item/membership-s4` (101c9f1, from release/1.7.0), HALL `item/limitless-plans-2` (f8888f6). Next: S5 design round, then S6 to S8.

## Done
- 2026-12-13: plan written (5 question rounds), decisions N51 to N63.
- 2026-12-13: design round, picks N66 (Executive invite only), N67 (Plans A, Request A, Sales B).
- 2026-12-14: S1 catalog terms ($20/$40/$80, 27 months at 2x), perk ladder fields, `max_years` 3, `priceToBring` on requests and the queue (gate, test `plans-s1.test.ts`).
- 2026-12-14: S2 codes (plan, trial, data), preview, redeem, stacking, plan queue, gifts and send to a username; admin setting `codes` off (gate, test `codes.test.ts`). Lead fix: plan codes follow the grant number rules (Prime needs a prime, Executive a block number).
- 2026-12-14: S3 gate: request meet place and email, change (open only) and cancel, 14-day expiry, contact data cleared 30 days after close; Lighthouse plug sales routes with grant, 10-minute undo, decline, member search, codes (test `sales-s3.test.ts`). Known for the Opus review: grant, undo snapshot and request update are not one transaction.
- 2026-12-14: S3 Lighthouse Sales page (Sales B): queue, one-tap grant with undo toast, decline, grant without a request, make a code, logbook row per action. Lead fix: ids, undo time and the cap error now match the gate's real answers.
- 2026-12-14: S4 app Plans page (Plans A, Request A): 2-year switch, one request sheet, request card with change and cancel. Lead fix: Change shows only while the request is open (the gate refuses it after James has seen it); gate error codes shown in plain words.
- 2026-12-14: S9 HALL plans page and home band: numbers checked against the gate catalog (none changed), devices, sync, split view and Labs rows, prices and the 2-year line behind `PLANS_OPEN` (off), Executive never shown.

## Carried over
- Wayfinder backup for the Limitless address (N55): own plan, needs SY-1 sync.

## Decisions logged
N51 to N63 in `docs/2.0/MEMBERSHIP-EARLY.md` section 5.

## Questions open
Q-M1, Q-M2 (plan section 12).
- Q-M3: data codes add to the existing top-up balance, which outlives plan expiry (like bought packs); spec MB-1 said "kept until the plan's expiry". Keep it like packs, or expire with the plan?

## Notes for Boss
Buying gets a one-tap Sales page in Lighthouse; members ask for a plan in Limitless and see how much cash to bring. Prices
$20 / $40 / $80 a year, 2 years gets 3 bonus months. Nothing changes for members until you open plans.
