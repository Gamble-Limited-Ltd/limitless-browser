# Membership early: progress

Status: session 2 (design round) done 2026-12-13; session 1 (S1 + S2, gate side) built 2026-12-14, not merged, not deployed.
Current position: session 3 (S3 Lighthouse Sales, S4 Plans page, S5 account page) can start. Gate work is on limitless-gate branch `item/membership-s1s2` (a23c221).

## Done
- 2026-12-13: plan written (5 question rounds), decisions N51 to N63.
- 2026-12-13: design round, picks N66 (Executive invite only), N67 (Plans A, Request A, Sales B).
- 2026-12-14: S1 catalog terms ($20/$40/$80, 27 months at 2x), perk ladder fields, `max_years` 3, `priceToBring` on requests and the queue (gate, test `plans-s1.test.ts`).
- 2026-12-14: S2 codes (plan, trial, data), preview, redeem, stacking, plan queue, gifts and send to a username; admin setting `codes` off (gate, test `codes.test.ts`). Lead fix: plan codes follow the grant number rules (Prime needs a prime, Executive a block number).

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
