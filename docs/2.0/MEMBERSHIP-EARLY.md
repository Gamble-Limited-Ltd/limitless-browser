# Membership and buying before plans open (plan, 2026-12-13)

Written 2026-12-13 by Opus 5.5 from 5 question rounds with Boss. Moves the membership half of 2.0 (spec 13) ahead of the
plans opening in January. Specs that still hold: `docs/2.0/specs/13-membership-2.md` (MB-1 to MB-9); where this plan differs,
this plan wins and the spec is fixed in the same commit as the slice. Progress: `docs/2.0/membership-early-progress.md`.

## 0. How sessions run
| Session | Model, effort | Goal | Depends on |
|---|---|---|---|
| 1 | Opus lead, medium; Sonnet builders, medium | S1 catalog and prices, S2 codes and grants in the gate (parallel) | nothing |
| 2 | Opus lead | design round with Boss: Plans page, request card, Lighthouse Sales page (picks before code) | nothing (can run first) |
| 3 | Opus lead + builders | S3 Lighthouse Sales, S4 Plans page and requests, S5 account page | S1, S2, session 2 picks |
| 4 | Opus lead + builders | S6 device limit, S7 site requests and Labs, S8 legal text | S5 |
Start line: "Read `docs/2.0/MEMBERSHIP-EARLY.md` and `docs/2.0/membership-early-progress.md`, then run session N."

## 1. What this is for
Members are friends and classmates on school Chromebooks who pay Boss in cash. Outcomes, in order:
1. Buying is easy for both sides: a member picks a plan in Limitless and asks for it; Boss sees "bring $40", takes the cash and
   taps once in Lighthouse. Nothing else to type.
2. Members can see at a glance what each plan gives and which one fits.
3. The rest of the 2.0 membership (codes, gifts, printed cards, device limit, account page, site requests, Labs) is in place
   before the plans open, so January is only "flip the switch".

## 2. Hard rules
- All money is cash to Boss. Nothing here takes a payment or a card (N51).
- Every grant, undo, code use and refund writes an append-only row (`purchases`, `code_uses`); nothing is deleted.
- Gate code is written fresh in `~/limitless-gate` (proprietary), never copied from this AGPL repo; same for Lighthouse.
- New UI follows a design round with Boss first (admin panel rule, Hallmark for new screens; Limitless keeps its themes).
- Legal text (Paid Plans terms, Addendum) changes only with Boss's OK on the exact text, published through HALL's content lane
  before the feature it describes is switched on.

## 3. Rules for agents
- Read this plan and the progress file before any work.
- The plan is the source of truth; if code disagrees, stop and fix the plan or ask.
- Update plan + progress in the same commit as the code.
- Opus lead plans, reviews, fixes; Sonnet builders (medium) get rules + their slice via `builder-brief`.
- Up to 5 builders in parallel, usually 3 or fewer, only on non-overlapping slices (gate vs app vs Lighthouse).
- Every member-facing part ships behind a switch (off) until its slice passes the item gate (no-break rule).

## 4. Cost discipline
Only the stacking math (S2) and the design round need careful thinking; the rest is builder work from spec 13. Prices and
lengths are catalog data, never constants in code (MB-9 rule).

## 5. Decisions (Boss, 2026-12-13 unless marked "lead")
| ID | Decision |
|---|---|
| N51 | Cash sale: the member asks in the app, Boss takes the cash and grants in Lighthouse; the plan goes on at once. Codes are for buyers with no account yet, gifts and printed cards. |
| N52 | Members hear about a grant inside Limitless only (the "card turns over" dialog, account page). No email. |
| N53 | Sales live in Lighthouse (Sales page). Every grant has a note field. A grant is one tap plus a 10 minute Undo; Cloudflare Access and the trusted device are the only locks (no danger secret, no type-to-confirm). |
| N54 | All four extras go in before plans open: gifts and printed cards, device limit, new account page, site requests and Labs. |
| N55 | Limitless keeps its main address; Wayfinder becomes the backup when a school blocks it, with settings and bookmarks following the account (needs SY-1 sync). Own plan, not part of this one. |
| N56 | Prices per year: Cardinal $20, Prime $40, Executive $80 (all twenties; each tier double the one below). Supersedes N27. |
| N57 | 2-year plan: pay for 2 years, get 27 months (3 bonus months). Cash stays round: $40 / $80 / $160. |
| N58 | Data caps stay 10 / 20 / 40 GB a week; the terms say numbers may change with notice. |
| N59 | The free plan (Ordinal) is unchanged. |
| N60 | Payment is cash only. The grant keeps a free "how paid" box for anything else. |
| N61 | Plans page: simple side-by-side cards in plain words with the differences highlighted, full table folded away. |
| N62 (lead) | No price lock: nobody has bought at the old prices (plans never opened), so MB-10's lock and migration are dropped. |
| N64 | The request asks where to meet for the cash (required): At lunch (which lunch, short text), After school, or Other (short text). The member sees: "James will email you to set up where to meet." No "Boss" wording anywhere members see; the seller is named James. |
| N65 (lead) | The email James writes to is the member's GLL ID email, shown on the request with "Use a different email" (a school address may filter mail). Lighthouse shows it on the Sales card; James sends from his own mail, nothing is sent automatically. |
| N63 (lead) | `paidUntil` may run at most 3 years ahead (was 2), so a 27-month plan can be bought on top of time left. |
| N66 | Executive is invite only: never shown or advertised on the member Plans page (members see Ordinal, Cardinal, Prime). James grants it from the Sales page "Sell without a request" path or by invite code. |
| N67 | Design picks (2026-12-13 canvas "Limitless plans: design round"): Plans = side-by-side cards (3 columns, 1 year / 2 years + 3 months switch, Prime flagged "Best for most"); Request = one sheet (plan summary, required meet choice, email with "Use a different email", confirmation with Change/Cancel); Lighthouse Sales = one list with a detail panel, gold "Got the cash, grant" button and an Undo toast. Limitless screens use the live theme tokens (Luxury dark default, tier colours, Cormorant Garamond headings, pill buttons); Sales uses Lighthouse tokens (Playfair/DM Sans, gold primary, 3px radius). |
| N68 | Account page design (Boss, 2026-12-14, round 1 `docs/2.0/design/account-round1/`): B Overview layout (plan card on top, the other sections as tiles), the member card at the top, usage as a line over the week, parts a plan lacks shown greyed with a short line ("Site requests start at Cardinal"), colours follow the member's plan theme, opens as its own tab `limitless://account` (lead default). Prime's red moves from `#e2526a` to `#e0464f` (less pink; 4.96:1 with its dark text) in `garnet` and `crplat`, done in the MB-6 build. |
| N69 | Launch price (Boss, 2026-12-18): for a set window after plans open (about 30 days), a member's first paid plan costs Cardinal $15, Prime $30 for the first year (2-year term: first year at launch price, second at list, so $35 / $70). Renewals and later plans pay list. Executive has no public launch price (personal prices stay). Shown as the list price crossed out plus "ends <date>". Reverses the 2026-11-13 "no founding discount". |
| N70 | Bring a friend (Boss, 2026-12-18): a member who brings a friend and the friend both get one free month when the friend's first paid plan is granted. Built on the request and grant (lead): the request asks "Who told you about Limitless?" (username, optional); the grant adds 30 days to both. |
| N71 | Legal drafts for S8 are auto-approved (Boss, 2026-12-18): Claude writes and publishes them with the switches. |
| N72 | Chromebook (Boss, 2026-12-18): every site still times out in the bench; parked, and a rethink of how the bench works comes later. It must run before plans open so we have real comparison numbers. |
| N73 | Refund after a limit cut (Boss, 2026-12-18): members have 30 days from the day the change starts to ask. |
| N74 | Site requests (Boss, 2026-12-18): deleted 90 days after the request closes. S7 must build that delete. |
| N75 | Launch window (Boss, 2026-12-18): 30 days from the day plans open (set launch_until then). |
| N76 | Executive price (Boss, 2026-12-18): $80 a year is the general price; James may offer an invited member less, case by case. |
| N77 | Code rules (Boss, 2026-12-18): the plan terms get short lines for discount and data codes (one use, not for sale, misuse cancels). |
| N78 | Q-M1 (Boss, 2026-12-18, lead default): no `discount` code kind; codes stay plan, trial and data. Price cuts come from the launch price and James's per-grant amount. |
| N79 | Q-M2 (Boss, 2026-12-18, lead default): Undo on a grant stays 10 minutes (`sales_undo_minutes`). |
| N80 | Q-M3 (Boss, 2026-12-18, lead default): data from a code joins the top-up balance and outlives the plan, like a bought pack. |

## 6. Design targets
- A sale takes Boss under 15 seconds from opening Lighthouse to "granted".
- A member can tell which plan they want in under a minute without reading the full table.
- Upgrade credit: time left is worth `days_left * P(old) / 365`, turned into days of the new tier (MB-3 rule 3).

## 7. Systems (build-ready additions to spec 13)

### 7.1 Catalog and terms (S1; MB-9 + N56 to N58, N63)
1. `plans.limits_json` gains `terms: [{months: 12, priceUsd}, {months: 27, priceUsd, label: "2 years + 3 months free"}]` per paid
   tier; defaults Cardinal 20/40, Prime 40/80, Executive 80/160. `priceUsdYear` stays (= the 12 month price) for old readers.
2. Perk ladder fields from spec 13 MB-9 table added with those defaults.
3. Grant: `paidUntil` cap setting `max_years` = 3. A grant that would pass it is refused with the date it would reach.
4. Upgrade price to bring = new term price minus credit for time left (rounded down to whole dollars, never below 0); shown to
   the member on the request and to Boss on the queue card.
Tests: catalog defaults, 27-month grant, cap refusal, upgrade credit with fixed dates.

### 7.2 Codes, redeem, gifts (S2; MB-1, MB-3, MB-4 as written, minus price lock)
As spec 13. Redeem places: account page box, the `/redeem?c=` link, the ceremony "Have a code?" step. Gifts: Boss ticks "gift
for member" when the member paid for a friend; the code shows on the giver's account page with "Send to a username".

### 7.3 Requests and the Sales page (S3, S4; N51, N53)
1. Member (Plans page): picks tier and length, then a required "Where can we meet to pay?" choice: At lunch (plus "Which
   lunch?", short text), After school, or Other (short text, 100 characters); and the email to reach them (their GLL ID email
   filled in, "Use a different email" to change it). "Ask for this plan" sends it. The request card then shows: "$40 cash.
   James will email you to set up where to meet.", a short request number (`R-0123`), status (Sent, Paid and active, Not
   accepted), and Change or Cancel while open. One open request per member. Open requests expire after 14 days. Member-facing
   text never says "Boss" (N64).
2. Gate: `plan_requests` gains `term_months`, `price_usd`, `credit_usd`, `meet_kind` (`lunch`, `after_school`, `other`),
   `meet_note_enc`, `contact_email_enc` (field encryption; cleared 30 days after the request closes); routes for change and cancel.
3. Lighthouse Sales page (plug routes `/lighthouse/v1/sales/*`): Queue (open requests, newest first, each card: member number,
   name, tier and length, amount to collect, where to meet, the email with a Copy button and a mailto link), one Grant button per card (note box, how paid defaults to cash, amount editable),
   Decline. After Grant the card shows Undo for 10 minutes (undo writes a reversing `purchases` row and restores the old plan
   and paid-until exactly). Also "Grant without a request" (search a member) and "Make a code" (MB-2 form, print view).
4. Audit: every grant, undo and decline writes the Lighthouse logbook row and the gate's audit row.

### 7.4 Account page (S5; MB-6), device limit (S6; MB-5), site requests and Labs (S7; MB-7, MB-8)
As spec 13. Device limit numbers from the catalog (1 / 2 / 3 / 5). Privacy line for devices goes in S8 before the switch.

### 7.5 Legal (S8)
Drafts for Boss's OK, published through HALL's content lane before plans open:
- Paid Plans terms: the 27-month plan; unused paid time is refunded if Limitless shuts down; limits (data caps, speeds) may
  change with notice; codes and gifts (one use, expiry, no cash value); upgrades with credit.
- Limitless Addendum: the device list line (spec 13 MB-5), site request notes, and the plan request line (where you can meet
  and the email you give are kept until 30 days after the request closes, seen only by James, used only to arrange payment).

## 8. Release strategy
- Gate and app parts ship in normal Limitless releases as each slice passes its item gate, switches off; members see nothing
  until Boss opens plans. Every gate change ships home and VPS together (repo rule).
- Lighthouse Sales ships in a Lighthouse Minor once S3 passes; it works while plans are closed (Boss can grant by hand today).
- Plans open (January, Boss's go): one small release flips `plans_open`, the switches and the new prices. HALL's plans page flips its price flag in the same release (Boss, 2026-12-14: HALL advertises the plans, keep it in step). Before that release Boss runs a full Opus review of everything.
- Recommendation: bundle S1+S2 into the next Limitless Minor after 1.7.0; S4+S5 together (same screens); S6, S7 one each.

## 9. Slices
| Slice | Build | Done when | Touches | Parallel with |
|---|---|---|---|---|
| S1 | catalog terms, prices, perk fields, 3-year cap, upgrade credit | gate tests above pass; `/_lb/me` catalog shows terms | gate | S2 |
| S2 | codes, redeem, stacking, gifts (gate side) | spec 13 MB-1/3/4 tests pass | gate | S1 |
| S3 | Lighthouse Sales page + plug routes, undo | grant + undo round trip on the rehearsal gate; Lighthouse e2e | gate plug, Lighthouse | S4 |
| S4 | Plans page side-by-side + request card | e2e: pick, ask, change, cancel, granted dialog; visual 4 tiers | app | S3 |
| S5 | account page with redeem box and gifts | e2e per section | app | S6 |
| S6 | device limit (gate + picker page) | stack: third sign-in on Cardinal shows picker | gate, app | S5 |
| S7 | site requests + Labs | spec 13 MB-7/8 tests | gate, app, Lighthouse | S6 |
| S8 | legal drafts, Boss OK, publish | live on HALL before the switches | HALL content | any |
| S9 | HALL plans page and home band match the new catalog (Executive never shown); real prices and the 2-year option behind one flag, flipped in the plans-open release | HALL e2e: closed shows no `$`, open shows $20 / $40 and the 2-year line | HALL | any |

## 10. Progress file
`docs/2.0/membership-early-progress.md`: Status, Current position, Done (one line each), Carried over, Decisions logged,
Questions open, Notes for Boss (plain English).

## 11. Closing a session
Tests green, plan + progress updated, commit and push, vault handoff, kickoff for the next session.

## 12. Questions open
- Q-M1, Q-M2, Q-M3: answered 2026-12-18 (N78 to N80).
