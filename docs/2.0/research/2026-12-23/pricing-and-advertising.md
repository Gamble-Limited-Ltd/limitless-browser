# Pricing, offers and what we may advertise (research, 2026-12-23 night)

Read only research. No code changed. "Code" means read in the source tonight, not tested by me. Gate paths are in
`~/limitless-gate/src/`. Dollar and data math is marked estimate.

## A. Discounts and offers

### What the check service can do today

| Tool | Where | Limits |
|---|---|---|
| Any price at grant (James types it) | `selling.ts` `salesGrant` `amountUsd`; `lighthousePlug.ts:301` | 0 to 100000, no rule checks |
| Plan, trial and data codes | `codes.ts:13`, `:242-250`; `lighthousePlug.ts:417-441` | switch `codes` is off; no discount kind (N78) |
| Gift codes (`giftOf`) | `codes.ts:158`, `:187` | same switch |
| Add days to one paid member, or all | `selling.ts` `credit` / `creditAll`; `membershipadmin.ts:417-428` | dated paid plans only, not free or Executive |
| Force a 24 hour trial | `selling.ts` `startTrial`; `membershipadmin.ts:389-395` | 24 hours only |
| Launch price | `selling.ts` `launchOff`, `launchFor` | first paid plan, from Ordinal, window `launch_until` |
| Bring a friend | `selling.ts` `salesGrant` (`friendSub`), `FRIEND_DAYS` 30 | see bugs below |
| Top-up data packs | `selling.ts` `topup` | no price anywhere in the catalog |
| `dealUsdYear` ($10 / $20 / $40) | `membership.ts:61`, `:156`, `:192`, `:228` | dead field: nothing in the gate or app uses it to price anything. Delete it or keep it unused; do not advertise it |

### 12 ideas

| # | Idea | Verdict |
|---|---|---|
| 1 | Bug report credit | keep (best 4) |
| 2 | Sibling deal | keep (best 4) |
| 3 | Comeback or season trial code | keep (best 4) |
| 4 | Loyalty days at renewal | keep (best 4) |
| 5 | Annual to 2 year nudge | free, already exists as 27 months; just show it, no new discount |
| 6 | Group of 3 or more discount | hard to police, heavy users cluster, server cap |
| 7 | Summer or back to school sale | a second sale after the launch price teaches people to wait; breaks "reference price" trust |
| 8 | 7 day trial for everyone | more relay load than the 24 hour trial, and it is already decided |
| 9 | Top-up bundle (two packs for less) | there is no pack price yet, so nothing to discount |
| 10 | Founding member mark (costs nothing) | nice, not built. A low member number already does this job |
| 11 | Win-back at a lower price | rewards letting a plan lapse |
| 12 | Gift a month to a friend for cash | gift codes already allow it; no discount needed |

### Best 4

**1. Bug report credit.** A paid member who is first to report a real bug that gets fixed gets extra days.
- Numbers: 14 days per bug, at most 60 days a year. Free members: nothing (keep it simple).
- Cost: no cash; per 14 days, forgone about $0.77 Cardinal, $1.53 Prime (estimate, list price / 365).
- Abuse: invented or repeat reports. James decides, one credit per bug.
- Today: supported. `membershipadmin.ts:417` credit with `sub` and `days`. The note is fixed to "outage credit" from that route
  (`selling.ts` `credit` default), so the receipt wording is wrong for this use. Small fix: pass a note.

**2. Sibling deal.** The second paid plan in one household costs less.
- Numbers: $5 off Cardinal ($15), $5 off Prime ($35), first year and renewals, one discounted sibling per full price sibling.
  Never on top of the launch price.
- Cost: $5 a year per use.
- Abuse: two friends say they are siblings. James knows them; refusing is enough.
- Today: supported by hand (type the amount at grant). Gap: the app shows list price on the request, so James must say the
  lower figure himself.

**3. Comeback and exam-break trial code.** A short Prime trial code, handed out by James.
- Numbers: 7 days Prime, one per member per year, only for members with no plan for 30 days or more, expires in 30 days.
- Cost: no cash; at most 20 GB of relay data per use (the weekly cap), about 40 GB on the metered 5000 GB (estimate).
- Abuse: passing the code on. One use per code and once per member per code (`codes.ts` `code_uses` check, `:237`). A trial
  never lowers a higher plan (`codes.ts:246-248`).
- Today: supported (`kind: 'trial'`, any `days`). Needs the `codes` switch on. "No plan for 30 days" is James's check.

**4. Loyalty at renewal.** Renew before your plan ends and get an extra month.
- Numbers: +30 days on the second and every later consecutive year. Not on the first purchase (launch price covers that).
- Cost: about $1.64 (Cardinal) or $3.29 (Prime) forgone per renewal (estimate).
- Abuse: little; it needs a paid renewal first. Void of the renewal does not remove a separate credit row automatically, so
  remove it by hand if refunded.
- Today: supported by hand with the credit route. Not automatic. Do not advertise it until someone commits to doing it, or
  build it next to `friendSub` in `salesGrant`.

Also worth showing, not a discount: "2 years gets 3 extra months: 27 months for $40 / $80" (about $1.48 / $2.96 a month
against $1.67 / $3.33; estimate).

### Money logic

Nothing can go below zero: `upgradePriceUsd` floors at 0 (`selling.ts:14`), and the launch discount only applies from Ordinal,
where the term price is at least $20. These are the surprises:

| # | Finding | Effect |
|---|---|---|
| M1 | Upgrade credit uses the list price per year times days left (`selling.ts` `priceToBring`), not what was paid | 27 month Cardinal ($40) is credited about $45 (822 days). Cardinal 27 months then Prime 27 months costs $74, not $80. After a launch price ($35) the credit is $10 more than paid |
| M2 | The same credit counts free days: gift or promo codes, friend month, outage days | a free 1 year Cardinal code is worth $20 off Prime. Do not hand out free plan codes unless that is fine |
| M3 | Credit above the new price is lost, not carried | Cardinal with 27 months left to 1 year Prime: $0 to pay, about $5 of credit vanishes. Say so on the request |
| M4 | Friend month for the buyer is added even when the named friend is not on a paid plan, is free, or has never used Limitless (any GLL ID username resolves, `memberroutes.ts:487-502`); the friend gets theirs only if paid (`friendPaid`) | at opening nobody is paid, so every first buyer can name anyone and get 13 months. N70 says both get one; Terms section 6 reads as if the friend must be paid. Pick one rule and match code and text |
| M5 | No limit on how many friend months one popular member collects | small: each needs a real new sale |
| M6 | Buy, name a friend, take the 3 day refund: the void leaves the friend's credit row in place; a voided sale also restores "first paid plan" | friend keeps 30 days per loop. Manual, so James would see it |
| M7 | A gift or plan code before the first purchase blocks the launch price while the code runs (not Ordinal) | can surprise a member who was gifted a plan during the launch window |
| M8 | `prime_seats` 10 is only shown in admin (`membershipadmin.ts:336`); I found no refusal in the sale or code paths | the server limit is not enforced for Prime sales. Executive 4 is enforced on codes (`codes.ts:263`) |

Worst legal stack of offers: launch 2 year Cardinal ($35) plus friend month is 28 months, $1.25 a month (estimate). Still
above zero cost per member, since the VPS is flat rate and the limit is data.

Capacity (estimate): a Prime member at the full 20 GB a week is about 87 GB a month, counted twice on the meter (about 174 GB).
About 28 such members fill 5000 GB; the brake warns at 70% (about 20 members).

## B. What we advertise

### Rules in plain words
- Say only what is true, and have proof before you say it. Express claims such as "faster" need evidence that matches them
  ([FTC advertising and marketing](https://www.ftc.gov/tips-advice/business-center/advertising-and-marketing)).
- "Was $X" is only honest if $X was really offered for a reasonable time
  ([16 CFR 233.1](https://www.law.cornell.edu/cfr/text/16/233.1)). Plans have never been open, so $20 was never a former price.
  Write "$15 first year, $20 after" and not "was $20". My reading; raise the price when the window ends or the claim is false.
- "Free" needs every condition right beside it ([16 CFR 251.1](https://www.law.cornell.edu/cfr/text/16/251.1)).
- A friend who recommends for a reward should say there is a reward
  ([FTC endorsement guides](https://www.ftc.gov/news-events/topics/truth-advertising/advertisement-endorsements)).
- Buyers who are minors: contracts are generally voidable by the minor, and they can usually ask to cancel
  ([overview, textbook source, not authoritative](https://saylordotorg.github.io/text_legal-aspects-of-marketing-and-sales/s13-04-capacity.html)).
  The parent tick box (Terms section 2) helps but may not remove that. Extra care with claims aimed at kids
  ([FTC staff paper](https://www.ftc.gov/system/files/ftc_gov/pdf/p214505kidsadvertisingstaffperspective092023.pdf)).
- Auto-renewal rules do not apply: cash, one time, nothing renews by itself (Terms section 3). Keep it that way and say it.
- Not checked: state law (California and others add price comparison rules), and whether a lawyer agrees.

### Claims

| Claim | Status | Evidence or reason |
|---|---|---|
| "A private browsing proxy" | TRUE NOW | the chosen wording; README. Always with "no promise of privacy or anonymity" (Addendum section 5) |
| "We keep no record of which sites you visit" | TRUE NOW, with care | Addendum section 7. Say "linked to you" and point to it: daily per-site totals, popular site counts, optional problem reports and top-site lists exist |
| "Private", "anonymous", "hidden from your school", "untraceable" | DO NOT SAY | Addendum section 5; the relay and network see hosts |
| "Unblocks", "gets past filters", "works at school" | DO NOT SAY | filter evasion, against the hard limits and likely the school's rules |
| "Fast", "faster than X", "Chrome speed", "as fast as your browser" | DO NOT SAY | only Chromebook run is one load per cell, several not measured (`CHROMEBOOK-KIT.md` Results, 1.12.1); Steam froze 8.9 s. No comparison run exists |
| "Up to 20 / 40 Mbit/s" | DO NOT SAY until fixed | plan `speedMbps` is not applied to paid members. The relay ticket carries a speed only when slowed (`relayclaims.ts:33`, `selling.ts:314-334`); otherwise every paid member gets the server default `BANDWIDTH_MBPS` 50 (`config.ts:45`), unless the production env differs (not read). See finding F1 |
| "Our own relay server" for paid plans | TRUE NOW | Addendum section 6 |
| "Faster pictures" (Cardinal and up) | TRUE NOW as a description, no speed number | `FEAT_IMGLANE` true; Addendum "Faster images" |
| "Faster first visits" | DO NOT SAY | it reads as the public file lane, `FEAT_PUBLANE` false (`build-static.sh:155`; kept off, `RELEASES.md:154`). The HALL plans branch lists it |
| "Blocks many ads and cookie banners", lists update daily | TRUE NOW | CHANGELOG 1.11.5, 1.13.0. All plans; not a paid perk. Never "blocks all ads" or "blocks trackers" without a test |
| "Fewer bot checks", "passes are you human checks" | DO NOT SAY | Quizlet, Khan, Reddit showed checks on the Chromebook; real-site Cloudflare row never run (`BOTCHECK-RESULTS.md`); `chromeMatch` off |
| "Some human checks can be finished inside Limitless" | TRUE NOW, but leave it out | fixtures with test keys only; CHANGELOG 1.11.7 |
| "YouTube does not work, on any plan" | TRUE NOW, must be said | `FEAT_YTBLOCK` true; CHANGELOG |
| "Google sign-in and some sites do not work" | TRUE NOW, say it | Google sign-in card, site hint cards |
| Video "up to 480p / 720p / 1080p" | TRUE NOW as a limit (code, not tested by me) | `FEAT_VIDEOCAP` true, gate claim `videoMaxP`, `VIDEO_CAP` on by default. A ceiling, never a promise of quality |
| "HD video" | DO NOT SAY | not promised, YouTube blocked, no playback test |
| Open tabs 4 / 15 / 25 | TRUE NOW | tab gate `createTab` and `ui.js:1018` |
| Ordinal about 4 hours a day | TRUE NOW (code) | `ui.js:1059` |
| Data 10 / 20 GB a week on our relay, then public relays | TRUE NOW (code) | `selling.ts` `capState`, `relayAllowed` |
| "Unlimited" anything (data, browsing, speed) | DO NOT SAY | weekly caps, transfer brake, fair use |
| "No daily time limit" (paid) | TRUE NOW | `dailyMinutes` 0; say it beside the data limit |
| Downloads 10 MB and 10 a day / 100 MB / 1 GB per file | TRUE NOW (code) | `app/main.js:22441-22457` |
| Downloads split into parts | TRUE NOW, do not sell | `downloadParts` used; no speed measurement |
| Sync bookmarks and settings (Cardinal and up) | TRUE NOW | 1.14.0, `FEAT_SYNC`, gate `sync.ts:56`, `sync_on`. Not passwords, sign-ins or game saves |
| Devices 1 / 2 / 3 | TRUE WHEN PLANS OPEN | switch `devices` off; opening step 3 |
| Codes and gifts | TRUE WHEN PLANS OPEN | switch `codes` off |
| Site requests 1 / 3 a month | TRUE WHEN PLANS OPEN | switch off. Say "ask us to look at it", never "we will fix it" |
| Saved copy of a favourite opens at once (Prime) | TRUE NOW | `FEAT_INSTANTSTART` true, 1.11.9 |
| Awake tabs 6 / 10, instant back 2 / 3 pages (Cardinal / Prime) | TRUE NOW (code) | `FEAT_AWAKETABS`, `FEAT_LIVEBACK`; app uses its own fallback numbers for back pages |
| Game files from our server (Cardinal and up) | TRUE NOW | 1.12.0, short list of game sites |
| Labs early access (Prime) | TRUE NOW for members who are Prime; sell from opening | `labs.json`, `FEAT_LABS` |
| Certificate, extra themes, member card | TRUE NOW / when bought | certificate issued at grant; themes per plan |
| "Uptime", "always on", "99%" | DO NOT SAY | best effort, no figure measured (Terms section 11) |
| "Best for most", "most popular" | DO NOT SAY | nobody has bought. It is on the Prime card now (`app/main.js:5065`) |
| "Safe", "secure", "protects you from viruses" | DO NOT SAY | not tested; strict protection is a Labs feature and off by default |

### Perks in the plan table that are not really there

| Catalog field (Cardinal / Prime) | State |
|---|---|
| `loginSync` (false / true) | not built: no use in app or gate |
| `cloudSaves`, `cloudSaveMb` (true, 50 / 100 MB) | not built |
| `splitView` (true / true) | not built (`labs.json` "soon") |
| `profiles` (3 / 5) | no plan profiles found in the app |
| `workspaces` (5 / 10) | workspaces exist, no plan limit: free gets the same |
| `warmSites` (5 / 10) | built, switched off (`FEAT_WARMSITES` false) |
| `backPages` | field unused; the app uses `liveBack` fallbacks (same numbers) |
| `firstInLine` (Executive) | flag unused, but site requests do sort by tier (`siterequests.ts:207`) |
| `siteRequests` | built, off until opening |
| `downloadParts`, `instantStart`, `sync`, `labs`, `awakeTabs` | built and on |
| `speedMbps` (20 / 40) | shown to buyers, not enforced (F1) |

None of the unbuilt ones shows on the app Plans page or the HALL branch page (good). Check the receipt and certificate text
before opening: `receipt.ts:54-65` prints the speed and tab lines.

### Findings to fix before opening
- F1: plan speed is not enforced. Prime's main selling line over Cardinal would be false. Either apply `speedMbps` (and test
  it) or remove speed from the app Plans page, HALL page, receipt and terms. Check the live setting first.
- F2: HALL plans branch says "Faster images and faster first visits"; drop "and faster first visits".
- F3: app request steps say a request "carries your name and plan, nothing else" (`app/main.js` `lbPlansSteps`). It also
  carries the meet place, an email and the friend name. Change it.
- F4: launch price shows a crossed out price labelled "was $20" (`app/main.js`, `aria-label` "was"). Use "then $20 from <date>".
  Changes N69's look, so Boss decides.
- F5: "Best for most" flag: rename or remove.
- F6: `labs.json` still lists Sync as coming "soon" although 1.14.0 ships it.
- F7: friend month rule (M4).

## Copy (use only after F1 and F2 are settled)

### Headline
**Limitless: a private browsing proxy, in your browser.**
Free to use. Paid plans add our own relay and more room. Pay once, in cash. Nothing renews by itself.

### Cards

**Ordinal: free**
- 4 open tabs, about 4 hours a day
- Public relays run by other people
- Video up to 480p
- Downloads up to 10 MB, 10 a day
- Ad and cookie banner blocking

**Cardinal: $20 a year** (first year $15 if you buy by <date>, then $20)
- Our own relay, 10 GB a week, no daily time limit
- 15 open tabs, 2 devices
- Sync your bookmarks and settings
- Video up to 720p, downloads up to 100 MB
- Ask us to look at 1 site a month
- 2 years + 3 months: $40 ($35 during launch)

**Prime: $40 a year** (first year $30 if you buy by <date>, then $40)
- Our own relay, 20 GB a week
- 25 open tabs, 3 devices
- Video up to 1080p, downloads up to 1 GB
- Ask us to look at 3 sites a month
- Try new features early
- 2 years + 3 months: $80 ($70 during launch)

(Prime also gets everything in Cardinal. Say that above its list.)

### What it cannot do
- YouTube does not work, on any plan.
- Some sites do not load, ask you to prove you are human, or will not let you sign in (Google sign-in is one).
- It does not make you anonymous. A relay, and the network you are on, can still see some things.
- No promised speed or uptime.
- Your school or family rules still apply to you.

### FAQ
**How do I pay?** Ask for a plan inside Limitless. James emails you to set up where to meet. Cash only.
**Does it renew?** No. When it ends you are back on the free plan.
**I am under 18.** A parent or guardian needs to agree before you ask.
**Can I get my money back?** A full refund within 3 days of your plan switching on. After that only in the cases in the plan terms.
**What if I use all my data?** You move to the public relays until the next week.
**Bring a friend?** Name who told you about Limitless when you buy your first plan. Conditions: <final rule from F7>. If you
recommend us, tell your friend you may get a free month.
**Why does Prime ask me to pick a new member number?** Prime members carry a prime number.

## Needs Boss
1. F1: enforce plan speeds, or stop showing them (recommend: stop showing them now, enforce after a test).
2. F7 / M4: does the buyer get the month when the friend is free? Recommend: both only when the friend is on a paid plan, as
   the Terms read; at opening that means nobody, so consider "friend must be a member who has signed the Charter".
3. F4: change the crossed out "was" look.
4. Which of the best 4 offers to run (recommend 1 and 3 first; 2 and 4 after the launch window).
5. M1 to M3: accept the upgrade credit leak (recommend: accept, it is at most about $10, and do not give free plan codes).
6. M8: enforce 10 Prime seats or raise the number on purpose.
7. A written habit for under-18 refund requests (recommend: if a parent asks, refund the unused time).

## Not checked
No tests run, nothing live checked, production env not read, Lighthouse Sales screens not read, FTC and law pages seen only
through search summaries (page fetch was blocked), no lawyer review.
