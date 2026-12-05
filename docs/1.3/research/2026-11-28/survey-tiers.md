# Limitless paid plans: code vs plan vs public (survey, 2026-11-28, read-only)

Sources. CODE: `~/limitless-gate/src/membership.ts` (`DEFAULT_PLANS` lines 70-141, `DEFAULT_KNOBS` 146-153, `EXEC_SEATS`=4), `selling.ts` (trials, top-ups, Load Now, brake), `relayclaims.ts`.
These are DEFAULTS; admin can edit live rows, and I did not read prod. Prod app = 1.2.11/1.2.12 (`~/Browser/docs/1.3/NATIVE-SPEED-PLAN.md` s3; `package.json` still says 1.2.0).
PLANNED: `docs/1.0/PAID-TIERS-PLAN.md` s2 (OLD draft, 2026-11-14, "Limitless Access" = Executive), `docs/1.0/MEMBERSHIP.md` s5, `docs/1.2/SPEED-NEXT.md` K / K2 / K3 / Tier ladder, `docs/1.3/NATIVE-SPEED-PLAN.md` s2.
plansOpen = false (`plans_open: 'off'`): no trial, no request, no sale works yet (`selling.ts:113`, `memberroutes.ts:179,195`).

## 1. Master table (limits in the gate catalog)

MISMATCH = code differs from latest approved doc (K/K2/K3 beat older drafts).

| Perk / limit | Ordinal | Cardinal | Prime | Executive | PLANNED (latest doc) | Flag |
|---|---|---|---|---|---|---|
| Price per year | free | $15 | $25 | $50 | K3 approved 2026-11-19: $15/$25/$50 | match (PAID-TIERS-PLAN s11 + MEMBERSHIP still say $35 Prime / per-person Exec: stale) |
| Deal price (`dealUsdYear`) | 0 | $10 | $20 | $40 | K3: $10/$20/$40, floors $10/$15/$30 | match; floors not in code (not found) |
| Seats | unlimited | unlimited | `prime_seats` knob = 10 | 4 (`EXEC_SEATS`) | K2: Exec max 4; Prime seats "after measuring" | Prime 10 is a PLACEHOLDER; K2 reference mix is 23 Prime |
| Our relay (`relay`) | no (public relays) | yes | yes | yes | Tier ladder: free traffic stays off VPS | match |
| Speed cap (`speedMbps`) | 3 (enforced in app only) | 15 | 30 | 80 | TIER-NUMBERS/K: C15, P30, E80; native-speed plan sets time ratios, not Mbit/s | match; Ordinal cap bypassable (K2 admits it) |
| Weekly data (`weeklyGb`) | 0 = none of ours | 10 | 20 | 40 | K2 Boss: launch 10/20/40 per week | match. HALL says Cardinal "about 20 GB a week", Prime "about 100 GB a month": MISMATCH (public) |
| Monthly data | 0 | 0 | 0 | 0 | 1.1 had P100/E200 per month; K: all weekly | match (migration 1.3 moved them) |
| After cap | n/a | public-relay fallback ("cap") | same | slow stage 3 Mbit/s (`slow_stage_mbps`), never stops | PAID-TIERS-PLAN: Exec slow stage, others fall back | match; slow stage only for Exec in code (`selling.ts:278-281`) |
| Transfer brake | n/a | stop first | slow/stop | exec served until `execStopFraction` | K3: top-up sales pause at 80% of VPS month; K2 auto pause 80% | brake exists in code; exact thresholds not verified |
| Top-up pack (`topupGb`) | 0 | 50 | 50 | 50 | K3: $5=20 GB, $10=50 GB | PARTIAL: code is one 50 GB number; $5/20 GB pack not seen; no price in code |
| Open tabs | 4 | 15 | 25 | 50 | PAID-TIERS-PLAN: 4/15/25/50 | match |
| Daily time | 240 min (4 h) | none | none | none | plan: about 4 h | match (app-enforced) |
| Download size per file | 10 MB | 100 MB | 1024 MB | 2048 MB | 1.1 CHANGELOG: 100 MB/1 GB/2 GB | match code vs CHANGELOG. HALL says 25 MB / 500 MB: MISMATCH (public) |
| Downloads per day | 10 | no limit | no limit | no limit | plan: Ordinal 10/day | match |
| Download parts (`downloadParts`) | 1 | 2 | 4 | 8 | CHANGELOG 1.0.0: 1/2/4/8 | match |
| Download-class GB per month | 0 | 0 | 20 | 75 | plan: Prime "separate download allowance" | ok placeholder; Cardinal has none |
| Video max (`videoMaxP`) | 480 | 720 | 1080 | none | CHANGELOG 1.0.0 same | match. YouTube blocked for all tiers (K2, `YT_BLOCK`), so the "player held to size" line is moot |
| Fair-share weight | 0 in catalog (relay unused) | 1.5 | 2 | 3 | MEMBERSHIP: 1.5/2/"reserved share" | Exec weight 3, plus `exec_reserve_pct` 20 in knobs; reserve effect on relay not verified; `fairWeight()` gotcha in CLAUDE.md says "shortcut: 1 for every non-owner" is superseded by `claimsFor` |
| Priority lanes when VPS busy | n/a | third | second | first | Tier ladder: Exec > Prime > Cardinal, no hard numbers | not verified as built |
| Load Now (`loadNowPerDay`) | 0 | 0 | 0 | 10 | plan: 10/day Exec only | match |
| Trial | Cardinal 24 h, 1 per 30 days | Prime 24 h | none (`top`) | none | plan: same; rules: signed, standing good, admitted 7+ days, brake ok (`selling.ts:111-129`) | match; dead until plansOpen |
| Plan request in app | form (Plans page) | | | | PLAN 0.2b: in-app form, no HALL form | match; Exec invite-only |
| Certificate | none (member card) | silver, no QR | crimson, corner QR | gold, corner QR | same (MEMBERSHIP s5) | match |
| Membership number rule | not prime | not prime | prime only | block 0010-0099 | MEMBERSHIP s4 | match |
| Moderation immunity | none | none | none | none | same | match |
| Refund/expiry | paid_until lapse -> Ordinal; Exec never expires | | | | PAID-TIERS-PLAN s4 | see risks |

## 2. Relay-side service ladder (what the paid plans actually add)

| Feature | Cardinal | Prime | Executive | Planned (Tier ladder) | Flag |
|---|---|---|---|---|---|
| Shared cache + image shrink | image lane (opt-in, off by default) | same | same | Cardinal = cache + shrink | built but OFF by default (`features.imgLane` default false, member opt-in `limitless:imglane:v1`); build switch on in 1.2.12 |
| Server rewrite + prefetch | no | planned | planned | Prime adds them | NOT BUILT as a per-tier perk (spec 04 SV-7/SV-8 "paid", 1.3 not shipped) |
| Media help | no | no | planned | Exec adds media help | NOT BUILT as a tier perk |
| Favourites prewarm | no | no | planned | native plan s2: Exec "favourites prewarmed" | not built (spec 04 prewarm) |
| WebP/resize | | planned | | native plan s2 Prime | not built |

## 3. Client-side gates found in the app (`~/Browser/app/main.js`, `ui.js`)

| Gate | Where | Behaviour |
|---|---|---|
| Own sockets cap | `main.js:1007` `lbOwnSocketsCap` | 6 for cardinal/prime/executive with membership on, else 4. Same for all three paid tiers (no Exec bonus). Settings > Connection stepper max follows it |
| Speed cap | `main.js:5971-5975` `LB_speedCap` | only `tier === 'ordinal'`, build `LB_FEATURE_SPEEDCAP` default true, paces response bodies to `speedMbps` (3) |
| Hover prefetch | `main.js:10302` | off when speedCap > 0, so effectively PAID-only (CLAUDE.md calls it a 1.2 N7 feature for all; Ordinal loses it as a side effect). Not documented as a tier perk anywhere |
| Image lane | `main.js:352,1114` | Cardinal+ only, needs live relay token, feature flag, member opt-in; card hidden for Ordinal |
| Lite view (LD-8) | NATIVE-SPEED-PLAN s3 "live switch" | spec says all tiers; I found no tier gate; not mentioned on the Plans page or CHANGELOG |
| Tab cap | `ui.js:552-562` | Ordinal 5th tab opens Plans card; Prime gets "Why are you using so many tabs!?"; Cardinal/Exec "That is all your tabs" |
| Daily time | `ui.js:577-578` | Ordinal only; "Day finished" pauses search until midnight |
| Data saver | CHANGELOG 1.0.0 | auto-on at 90% of allowance; MEMBERSHIP s5 said "cannot turn off" for Ord/Card: not seen in app, treat as dropped |
| Themes | `main.js:4259`, CHANGELOG 1.0.0/1.1.0 | Ordinal free themes; Cardinal + Ink blue, Silver, Vault; Prime + Garnet, Crimson and platinum; Exec + Gilt, Onyx. Plans table row says Prime gets "Garnet and Crimson and platinum" but omits Vault/Executive themes |
| Executive hidden | `main.js:4204` `LB_TIERS` | Plans page renders only 3 tiers; Executive card/column never shown to non-owners (by design) |
| Fallback banner | `main.js:4463-4471` | paid members told when allowance/brake sends them to public relays |
| Load Now button | `ui.js:396`, `main.js:4337` | Executive only |
| Member data | `ui.js:419` | Trial button: Ordinal->Cardinal, Cardinal->Prime |

## 4. What is public now

**In-app Plans page** (`main.js:4210-4262`, text built from the gate catalog, so it follows code not HALL):
- Cards: "{n} open tabs", "About 4 hours a day" (Ordinal), "Public relays, no data allowance of ours", "Our own relay, up to about 15/30 Mbit/s", "Speed limited to 3 Mbit/s in the app" (Ordinal), "Downloads up to ... per file", "Video up to 480/720/1080p", flag "First step up" on Cardinal.
- Button "Not open yet" until plansOpen; price shows "Not open for sale yet" for paid.
- Comparison table says unknown values are "Varies, not promised". Trial row: "Try Cardinal for 24 hours".
- Speed claims: Mbit/s CAPS only ("up to about"), no "x faster" claim. No measurement is quoted on the page.

**HALL `/limitless/plans`** (`~/gll-launcher/apps/hall/client/src/limitless.tsx`, in `main`; I did not verify it is deployed, `.last-deploy-hash` cda833d vs HEAD 88be822):
- H1 "Limitless Browser plans"; lead "Faster loading on our own relay."; home band "Paid plans add our own relay for faster, steadier loading."
- "Paid plans are not open for sale yet. Prices come when they open, and every number is a typical limit that may change with notice."
- Table: Ordinal 4 tabs, 10 MB/file 10 a day; Cardinal "About 20 GB a week", "Up to 25 MB per file", 15 tabs; Prime "About 100 GB a month", "Up to 500 MB per file", 25 tabs. Silver / crimson-with-QR keepsakes.
- Free plan text: "Shared public relays can be slow at busy times, we promise no uptime or speed..." Executive not listed; footer "Further plans are granted by invitation."
- Speed claim: qualitative "faster", "faster, steadier". Backed by measurement? Partly: `docs/1.2/TIER-NUMBERS.md` (Cardinal vs Ordinal, 3 reps on 5 public sites, wikipedia cold 4623 vs 6206 ms, warm 2249 vs 5713 ms on 1.1.0; "Cardinal" = VM stand-in for the VPS, not the real RackNerd box; "No real VPS number exists"). Ordinal cap activity was "not measured". The numbers are internal, not on the page.
- HALL numbers are STALE vs code: data (20/wk, 100/mo vs 10/20 per week), file sizes (25/500 MB vs 100 MB / 1 GB), no Prime weekly. Also no prices at all: the $15/$25/$50 are approved but not shown in HALL (price cell reads "Not open for sale yet").

**Legal** (`apps/hall/content/legal/limitless-browser.md`): "Plans have fair-use, speed, data, and video quality limits, which may change with notice"; paid use own relay, free use third-party public relays that "we do not run"; fallback to public relays when relay is down or allowance used; "Plans are paid for by hand, in cash, and refunds are paid out the same way. Each payment and refund is logged in a receipt record."; Faster images paragraph (Cardinal and above, opt-in, 24 h cache, no cookies). Receipts kept 7 years, legal name incl. ages 13-17.

**CHANGELOG.md** (`~/Browser/CHANGELOG.md`): top entry is 1.2.0 ("Kahoot, Discord, YouTube and Spotify load far faster on a Chromebook"); NO entries for 1.2.1 to 1.2.12 (prod is 1.2.11), so players never saw the 6-socket, hover prefetch, Lite view, image lane, token rewriter changes. The 1.2.0 headline "far faster" is a measured-ish claim (fixture medians in TIER-NUMBERS) but it also names YouTube, which is blocked on our relay and not on the Ordinal path (YouTube blocked in app for all tiers per K2: contradiction to check). 1.1.0 line: "the app keeps pages to about 3 Mbit/s" (free) is public and accurate. 1.1.0 plan-limits line is stale (12 GB/wk, 100 GB/mo, 200 GB/mo) vs code now (10/20/40 per week).

## 5. Mismatches, gaps, risks

Mismatches (fix before opening):
1. HALL plans page numbers (20 GB/wk, 100 GB/mo, 25/500 MB files) do not match the gate catalog (10 / 20 GB a week, 100 MB / 1 GB). Players reading HALL would be promised more than the catalog gives (a "typical limit may change" line softens this). Source of truth for HALL is hard-coded, not from gate.
2. CHANGELOG missing 1.2.1-1.2.12; 1.1.0 limits line stale; package.json version 1.2.0.
3. Old docs (PAID-TIERS-PLAN s2/s11, MEMBERSHIP s5: Prime $35, Executive per person, daily 3/8/20 GiB, Data saver "cannot turn off", Ordinal 5 GiB) contradict K/K2/K3. Plan docs lack a "superseded" marker.
4. Native-speed plan s2 promises ratios per tier (Cardinal 2.0x, Prime 1.5x, Exec 1.3x) but the per-tier server work behind Prime and Exec (server rewrite, prefetch, prewarm, media help) is not shipped; today Cardinal, Prime and Executive differ only by caps and downloads. Speed "Mbit/s" differences (15/30/80) matter little on pages that rarely need over 15 Mbit/s.
5. K says "Promise = measured examples on our test pages only", but there is no such published comparison.

Perks promised, not built or not on: server rewrite/prefetch/prewarm/media help per tier; priority CPU lanes; top-up $5/20 GB packs and sale pause at 80% (partly in brake); Exec "reserved floor"/reserve share effect (`exec_reserve_pct` 20, wiring unverified); deal-price floors and "bring a friend" stacking (not seen); data meter shows per-site list (built).
Perks built but on no plan page: Lite view, hover prefetch (accidentally paid-only), 6-socket cap (paid) - Plans page and HALL do not list sockets/prefetch; Executive Load Now is in app but hidden; image lane opt-in; per-tier themes partly listed.

Confusing:
- Ordinal free but capped at 3 Mbit/s by the client only, and "no data allowance of ours". Bypassable by a modified app, so the cap is not a guarantee; it also disables hover prefetch.
- Executive vs Prime: same sockets (6), same features, same image lane. Differences: 80 vs 30 Mbit/s, 40 vs 20 GB/wk, weight 3 vs 2, 50 vs 25 tabs, Load Now, gold theme/certificate, 8 vs 4 parts, slow stage instead of fallback. Exec is invite-only and not shown, so public confusion is low; internally the plan to differentiate by server services is unbuilt.
- Cardinal gets "Prime-like" perks? No, but Prime Download allowance 20 GB/mo while Cardinal downloads count against the weekly cap.
- Ordinal weight 0 in catalog vs claim default `weight: 1` (`relayclaims.ts:25` for membership off); irrelevant while Ordinal never reaches relay.

Legal/terms risks:
- Prices ($15/$25/$50) approved but publicly "Not open for sale yet"; a plans-open flip needs pricing text on HALL plus the terms: "paid by hand, in cash", refund and void rules (PAID-TIERS-PLAN s4, 10c) and the self-review checklist for taking money and minors (s11: "Still Boss's alone: tax and local rules for taking money and minors"). Members aged 13-17 pay and give legal name: flagged by plan, not closed.
- "Faster" on HALL without a published measurement; compare tests used a VM stand-in, not the real VPS. Keep it qualitative or measure on the real pair (MS-6) before any numeric claim. The 1.2.0 CHANGELOG line naming YouTube "far faster" conflicts with the YouTube block (K2).
- Caps stated as "typical limit that may change with notice" on HALL and "fair-use ... may change with notice" in terms: protective, but a paid yearly plan with changing caps needs a refund path (exists in plan s4, not seen on HALL).
- Placeholders in code (`ALL PLACEHOLDERS` comment) now carry real approved prices: make sure comment/CLAUDE.md say approved.
- Capacity: 50 members at 10/20/40 per week worst case 3,683 GB/month vs 2,500 GB budget (K2): the auto pause at 80% is the brake; do not promise "unlimited".

Not verified: prod gate DB values (read-only code only), whether HALL main is deployed, `exec_reserve_pct` wiring, deal floors, `Lite view` UI file location, Data-saver "cannot turn off" removal.
