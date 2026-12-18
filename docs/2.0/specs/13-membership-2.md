# 13: Membership 2.0 (spec, 2026-12-07)

Area code **MB**. Decisions N21, N24 to N29, N33, N34, N43, N44 (`docs/2.0/PLAN.md` section 5). Gate work is in `~/limitless-gate`
(proprietary: written fresh there, never copied from this repo); Lighthouse work is in `~/lighthouse` (read its `CLAUDE.md` first; its
plug contract lives in the gate's `src/lighthousePlug.ts`, `/lighthouse/v1/`). This spec defines behaviour and contracts; each repo's
own tests prove it.

What exists (read 2026-12-07): `Membership.grant` (renewal stacking, 2-year cap, numbers by tier), `purchases` rows with plan snapshots,
receipts (AD-1), trials (built, off until plans open), `plans_open` setting, catalog via `GET membership/plans`, member data in
`/_lb/me` (`plan.limits.*`, `plan.catalog`), report intake `POST /_lb/report`, the Lighthouse plug (on since 1.4.0).

## 0. Rules for every item
1. All money is cash to Boss; codes never carry card data and never take payment.
2. Every code use and every grant writes an append-only `purchases` or `code_uses` row; nothing is deleted.
3. Codes are secrets: shown in full only to Boss in Lighthouse and to the member who holds a gift; logged everywhere else as the last 4
   characters.
4. Every tier number is a catalog field (MB-9), never a constant in the app.
5. All of this ships in 2.0.0 (N28) behind `plans_open` and per-item admin settings.

## MB-1 Codes in the gate
- **Status:** planned. **Likely time:** 8 to 10 h.
- **Rules:**
  1. Format: `LMTS-XXXX-XXXX-XXXX`, 12 random characters in Crockford base32 (no I, L, O, U), 60 bits, from `crypto.randomBytes`.
     Input is case-insensitive and ignores spaces and dashes.
  2. Kinds: `plan` (tier + days), `trial` (tier + days, does not lower a higher plan, ignores the once-a-month trial lock), `discount`
     (USD off the next purchase, or percent), `data` (GB added to the member's extra-data balance, kept until the plan's expiry as
     decided 2026-11-13).
  3. Each code: `max_uses` (default 1), `expires_at` (default 90 days after creation, Boss can set none), `note` (private), `batch_id`,
     `gift_of` (member sub, for MB-4), `created_by`, `status` (`active`, `used_up`, `void`, `expired`).
  4. Stored encrypted at rest with the gate's existing field encryption (so Lighthouse can show and reprint them) plus a SHA-256 lookup
     hash for redeem.
  5. Redeem limits: 5 tries a minute and 20 a day per account, 30 a minute per IP; a wrong code says only "That code did not work".
- **State:** tables `codes (id, hash, enc_code, kind, tier, days, usd_off, pct_off, gb, max_uses, uses, expires_at, note_enc, batch_id,
  gift_of, created_by, created_at, status)` and `code_uses (code_id, sub, at, result_json)`.
- **Tests (vitest, failing first):** format and normalisation; each kind's effect; max uses; expiry; void; rate limits; logs show only
  the last 4.

## MB-2 Lighthouse Codes tab and printable cards
- **Status:** planned. **Likely time:** 8 to 10 h (gate plug routes + Lighthouse UI). Design pick with Boss first (global rule for the
  admin panel).
- **Rules:**
  1. Plug routes (gate, `/lighthouse/v1/codes`): list with filters (kind, status, batch, gift), create one or a batch (up to 50), void,
     show full code, usage history. Lighthouse auth as the plug already does.
  2. Lighthouse Codes tab: a form (kind, tier, length or GB or discount, uses, expiry, note, "gift for member" picker), a list, and a
     "Print cards" view: a printable page of cards (8 to a letter page), each with the Limitless mark, the tier name, what it gives, the
     code in mono, a QR code of the redeem link (MB-3 rule 2) and the expiry date. QR built in Lighthouse (an MIT/ISC QR library added
     there, license recorded in that repo).
  3. Voiding a code that was already used does not undo the plan (grants are reversed only through the existing void/refund path).
- **Tests:** gate plug tests (auth, batch size, void); Lighthouse e2e for the form and the print view.

## MB-3 Redeeming and smart stacking
- **Status:** planned. **Likely time:** 8 to 10 h.
- **Rules:**
  1. Places (N25): account page box (MB-6); a link `https://limitless.taps-holdings.org/redeem?c=<code>` (gated: a signed-out member
     signs in and comes back; the code is never put in a log line by nginx: `access_log` off for `/redeem`); the welcome ceremony gets a
     "Have a code?" step before the reveal for new members.
  2. The redeem screen always shows what will happen before the member confirms ("Cardinal for 1 year. Your plan will run until
     12 March 2028.").
  3. Smart stacking (N25), with `P(t)` the member's yearly price for tier `t` (their price lock if they have one for that tier, else the
     catalog `priceUsdYear`; free = 0):
     - Same tier: `paidUntil = max(now, paidUntil) + days`.
     - Higher tier: `leftUsd = max(0, paidUntil - now) in days * P(old) / 365`; new `paidUntil = now + days + round(leftUsd / P(new) *
       365)` days; tier becomes the new one.
     - Lower tier: queued in `plan_queue (sub, tier, days, from_code, created_at)`; it starts when the current plan ends.
     - Cap: `paidUntil` at most 3 years ahead (setting `codes_max_years`); a code that would pass it is refused with the date it
       would reach, and is not used up.
     - Trial codes never shorten or lower a plan; on a higher current plan they are refused ("You already have more than this code gives").
  4. A plan code writes a `purchases` row with `kind: 'code'`, `amount` 0 (the cash was handled when Boss sold the code; the code's
     note says so) and the code's last 4.
  5. Discount codes are stored as `pending_discount` on the account; the Grant tab (AD-3) shows it and uses it up on the next grant.
  6. Data codes add to the extra-data balance at once.
- **Tests:** unit for every stacking branch with fixed dates (including leap years and a member with a price lock); e2e for the three
  redeem places (mocked gate); stack test for the link round trip through sign-in.

## MB-4 Gifts
- **Status:** planned. **Likely time:** 4 to 6 h.
- **Rules (N25):**
  1. The member pays Boss; Boss makes a plan code with "gift for member" set (MB-2). It appears on that member's account page under
     "Gifts to give" with Copy code, Copy link and "Send to a username".
  2. "Send to a username" redeems the code onto that GLL ID account directly (same rules as MB-3; the receiver sees a notice "No. 0047
     gave you Cardinal for a year" with the giver's number, never their email); if the receiver's account would be refused (cap,
     higher plan), the gift stays with the giver.
  3. A gift code redeemed by anyone shows the same notice. The giver sees "Used by No. 0112 on <date>".
- **Tests:** gate unit for send-to-username and refusal paths; e2e for the account page list.

## MB-5 Device limit
- **Status:** planned. **Likely time:** 8 to 10 h. **Numbers:** free 1, Cardinal 2, Prime 3, Executive 5 (N24, catalog `devices`).
- **Rules:**
  1. A device is a gate session (`__Host-lb_session`) plus a device id cookie set at sign-in (`__Host-lb_device`, random, 1 year). The
     sessions table gets `device_id`, `label` (from the UA: "Chromebook", "Windows Chrome", ...), `last_seen`.
  2. Signed-in devices = sessions not signed out and seen in the last 30 days, counted per device id.
  3. A sign-in that would pass the limit shows a page listing the other devices (label, last seen) with "Sign out this one"; the
     member picks one, that session ends at once (its sockets close through the existing kill path), and the new sign-in continues.
  4. Owner and Lighthouse can raise one member's limit (`limit_overrides.devices`).
  5. Plan changes apply on the next sign-in; a lapse to free does not sign anyone out, it only applies at the next sign-in.
- **Edge cases:** cleared cookies make a new device (the old one ages out in 30 days or can be signed out from the account page);
  rotating GATE hosts do not matter (the cookie is on the Limitless host).
- **Tests:** gate unit: count, pick-and-sign-out, override, 30-day age-out; stack: a third sign-in on Cardinal shows the picker.
- **Privacy line:** "We keep a list of your signed-in devices (type of device and when it was last used) so you can manage them."

## MB-6 Account page
- **Status:** planned, design picked (N68, 2026-12-14: Overview layout, member card, usage line, greyed locked parts, Prime red `#e0464f`). **Likely time:** 12 to 16 h. Design from BF-13. Replaces the Membership panel's flat list with sections (N44):
  1. **Plan:** card, tier, paid-until, queued plans, price lock line ("You keep $15 a year when you renew").
  2. **Codes and gifts:** redeem box, "Gifts to give", redeemed history, pending discount.
  3. **Devices:** list with Sign out (MB-5), this device marked.
  4. **Usage:** this week's or month's data as a small chart (from the gate's usage counters), extra-data balance, days left.
  5. **Speed receipt:** PL-2 ("This week: 312 pages, typical open 2.1 s"), device-only data.
  6. **Site requests:** list with status (MB-7) and the request form.
  7. **Labs** link (MB-8) for Prime+.
- **Tests:** e2e per section with mocked `/_lb/me`; visual for 4 tiers.

## MB-7 Site requests
- **Status:** planned. **Likely time:** 6 to 8 h. **Numbers:** Cardinal 1 a month, Prime 3, Executive unlimited and first in line (N33,
  N43; catalog `siteRequestsPerMonth`, -1 = unlimited).
- **Rules:**
  1. Form: site (registrable domain), what is wrong (choices: does not load, bot check, sign-in fails, slow, looks broken, other) and a
     note (500 characters). Count resets on the 1st of the month (Chicago).
  2. Status: `queued`, `working`, `fixed`, `cannot_fix` (with a short reason). The member gets a notice on each change.
  3. Lighthouse plug: queue list sorted Executive first, then by date; status change with reason. Fixes usually ship as a fix pack
     (BF-10); the request links to the pack entry.
- **State:** `site_requests (id, sub, tier, domain, kind, note_enc, status, reason, created_at, updated_at)`.
- **Tests:** gate unit: monthly count per tier, Executive sort; e2e: form, count reached message, status shown.

## MB-8 Labs (early access)
- **Status:** planned. **Likely time:** 4 to 5 h. **Tiers:** Prime+, Executive first (N21, N43).
- **Rules:**
  1. `version.json` gets `labs: {<featureKey>: {name, text, minTier, execOnlyUntil}}`. A feature listed there is off for everyone
     except members who switch it on in `limitless://labs` and whose tier is at least `minTier`; before `execOnlyUntil` only Executive
     sees it.
  2. Labs choices are device keys (`limitless:labs:v1`); turning a feature fully on later removes it from `labs`.
  3. A Labs feature still passed the item gate (no-break rule); Labs is for "finished but new", never for broken code.
- **Tests:** e2e: tier rules, Executive window, switch on/off changes `LB_features` for that device only.

## MB-9 Perk ladder in the catalog
- **Status:** planned. **Likely time:** 4 h.
- **Rules:** catalog fields per tier (gate `plans` table), defaults from N15, N23, N24, N29, N33, N46 to N48:

| field | Ordinal | Cardinal | Prime | Executive |
|---|---|---|---|---|
| `devices` | 1 | 2 | 3 | 5 |
| `profiles` | 1 | 3 | 5 | -1 |
| `workspaces` | 1 | 5 | 10 | -1 |
| `awakeTabs` | 3 | 6 | 10 | 15 |
| `backPages` | 1 | 2 | 3 | 5 |
| `warmSites` | 0 | 5 | 10 | 20 |
| `siteRequestsPerMonth` | 0 | 1 | 3 | -1 |
| `sync` | false | true | true | true |
| `loginSync` | false | false | true | true |
| `cloudSaves` | false | true | true | true |
| `cloudSaveMb` | 0 | 50 | 100 | 250 |
| `splitView` | false | true | true | true |
| `instantStart` | false | false | true | true |
| `labs` | false | false | true | true |
| `firstInLine` | false | false | false | true |

  `cloudSaveMb` values are lead numbers (Q5 confirms). The same migration pattern as AD-0 (move a stored value only while it equals the
  old default; marker setting) adds them. `/_lb/me` returns them under `plan.limits`.
- **Tests:** gate migration test (fresh store, admin-edited value kept); app reads limits and hides paid controls for lower tiers.

## MB-10 Prices at 2.0 and price lock
- **Status:** planned. **Likely time:** 3 h. **Numbers:** about $20 / $30 / $60 a year (N27); exact numbers and deal prices are Q1, asked
  before the 2.0 release record.
- **Rules:**
  1. `members.price_lock_usd` per tier held: written at every paid grant (the amount of a full year at the price they bought at).
  2. At the 2.0 deploy, a one-time migration writes the lock for every member who holds a paid plan or bought one before (from
     `purchases`).
  3. Renewal grants (AD-3) default to the member's lock for the same tier; an upgrade uses the new catalog price for the new tier.
  4. The Plans page shows the new prices; a member with a lock sees "Your price: $15".
- **Tests:** migration test (members with and without purchases); Grant tab default price; Plans page line.

## Decisions for Boss
Q1 (exact prices), Q2 (discounts), Q3 (extra-data sizes and prices), Q5 (cloudSaveMb and the lead numbers).

Last verified: 2026-12-07
