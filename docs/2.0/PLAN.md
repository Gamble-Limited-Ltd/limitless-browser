# Limitless 2.0 and beyond: master plan

Written 2026-12-07 by Opus 5.5 from 16 question rounds with Boss (6 on the first pass, 10 on bigger changes). Model:
`~/meridian/FABLE-PLAN-PASS.md` and the 1.3 spec template (`docs/1.3/NATIVE-SPEED-PLAN.md` section 4).

This plan starts **after** the January 2027 work (paid plans open to buy, `docs/1.3/NATIVE-SPEED-PLAN.md` and the open 1.3 specs).
Nothing here is built unless its status says so. Progress: `docs/2.0/limitless-2-progress.md`.

## 0. How sessions run
| Session | Model, effort | Goal | Depends on |
|---|---|---|---|
| any | Opus lead, medium; Sonnet builders, medium | one wave item or a few small items, picked by size (N42) | the January list shipped or parked |
| BX-3 sessions | Opus lead, medium | the Chrome-matching network engine (largest single item) | BX-1 result, CL-19 survey |
| design round | Opus lead | refresh key screens (BF-13): picks with Boss before code | nothing |

Start line: "Read `docs/2.0/PLAN.md` and `docs/2.0/limitless-2-progress.md`, then take the next item." One item per release as it is
ready (no-break rule, section 2). A cut-off session restarts from the progress file.

## 1. What this is for
Members are friends and classmates on school Chromebooks (4 GB, 4 cores). Boss's outcomes, in order of weight:
1. **More sites just work**, starting with Google, then bot checks in general (spec 10).
2. **Browsing feels fast**: everyday feel (back/forward, search results), heavy first visits, web games load and play smoothly (spec 11).
   The paid goal stays "about as fast as real Chrome on the same Chromebook" (N14).
3. **Paid plans are worth buying**: sync, cloud saves, redeem codes and gifts, profiles, device limits, site requests, Labs, power
   features (specs 12 to 14). These make up **2.0** (N28), the moment prices go up (N27).

Done: 2.0.0 is live with the perks bundle and new prices; bot-check and speed items keep shipping in 2.x as each is ready.

## 2. Hard rules (never bend without a new Boss decision)
- **Spending:** no new servers, domains, subscriptions or bigger VPS. No second relay (N38). Oracle is not used for Limitless (N39).
- **AGPL:** this repo is AGPL. Never copy its code into `limitless-gate`, `~/lighthouse` or any proprietary repo; gate and Lighthouse
  code is written fresh there. New third-party code or lists in this repo carry their license file (`docs/SHARDS.md` for GLL assets).
- **Bot checks, the honest line (N1, N2, N4, N5):** allowed: making challenges render and complete for the member's own clicks,
  keeping the member's own pass, and making our connections match **the member's own real Chrome version**. Never: CAPTCHA-solving
  services or automated clicks on checks, rotating or residential addresses, sharing one member's pass with another member, and
  never working around Google sign-in's block (Google blocks proxies on purpose against phishing).
- **Privacy:** the relay never reads members' private pages. The only exceptions are the ones Boss decided, each with its HALL
  privacy line live **before** the feature turns on: login sync (N18, the server can read synced logins), anonymous popular-site
  counts (N10), automatic problem reports (N41, site name and error type only), device list (N24), cloud saves (N19), sync (N18).
- **No-break rule:** every item ships with its switch OFF and turns on only when the official sites, the 42-site list and the full
  e2e suite pass with it on. Rollback is a build flag or an admin setting.
- **Release rules:** global `~/.claude/docs/release-procedure.md` (Claude deploys after Boss's "ship"; hotfixes without asking; 24 h
  advisory hold after a Minor). Gate runs on this VM only. Commit only when Boss asks (repo rule).
- **Repo rules:** `CLAUDE.md` (localStorage keys `limitless:*:v1` are user data, `lb` prefixes, no em dashes, `index.html` and
  `app/main.js` are huge: grep then read small ranges).

## 3. Rules for agents
- Read this plan and the progress file before any work.
- The plan is the source of truth; if code disagrees, stop and fix the plan or ask Boss (AskUserQuestion).
- Update the plan, the spec and the progress file in the same commit as the code.
- Opus lead plans, reviews, fixes; Sonnet builders (medium) get section 2 and 3 plus their item via skill `builder-brief`.
- Up to 5 builders in parallel, usually 3 or fewer, only on items that touch different files (worktrees under `~/gll-worktrees/`).
- Every fix starts with a failing test. Gate runs only through `scripts/gate.sh`.

## 4. Cost discipline
- The expensive thinking is BX-3 (engine build), BX-1 (why challenges do not draw), SP-7 (back cache memory) and the code math in
  MB-3. Everything else is builder work from the spec.
- Numbers that need measuring (cache sizes, memory, challenge rates) come from scripts and the existing gate (`scripts/gate.sh`,
  MS-5 sampler, BC-7 table), never from guessing.

## 5. Decisions and questions
- Decide alone: code structure, switch names, test shape, order inside a wave, numbers marked "lead" below (logged, Boss can change).
- Ask Boss: anything in section 2, prices, discounts, legal text, which tier gets a perk, turning on anything with a privacy line.
- Log: one row per decision below; a changed decision gets a new id, the old row says "superseded by N..", and specs drop the old text.

### Decision log (Boss, 2026-12-07 unless marked "lead")
| id | Decision | Spec |
|---|---|---|
| N1 | Bot checks: make challenges solvable inside Limitless AND make connections look like real Chrome, built together. Supersedes BC-D1's "matching Chrome's TLS is spoofing, not an option" and the dead-end entry. | 10 |
| N2 | Copy the member's own Chrome version (from their browser), keep a few recent versions ready. | 10 BX-3 |
| N3 | If Chrome matching breaks a site: automatic per-site fallback to the old way, auto-reported. | 10 BX-4 |
| N4 | Option 3 (a real Chrome on the VPS for check pages) is not planned. | 10 |
| N5 | Google first. Own search page with DuckDuckGo results, Google one click away. Google sign-in is not worked around (lead's line, Boss informed). | 10 BX-8 |
| N6 | Basics free, server help paid. Client-side fixes (fix packs, Chrome matching) for everyone. | 10, 12 |
| N7 | When a site still fails: site status hints, Report this site button, smarter quiet retry, keep Open outside. | 10 |
| N8 | Bot-check goal: best effort, no target. Strictest vendors: try, then an honest "cannot work here". | 10 |
| N9 | Speed focus: everyday feel (back/forward, search results), heavy first visits, web games (load time, smooth play). Video works but gets no new work. | 11 |
| N10 | Server prepares popular pages; popular list from anonymous counts on the relay (site names only, top 200, rest dropped daily). | 11 SP-1, SP-2 |
| N11 | Paid server helpers: nightly site packs (home server), keep my sites warm, game file cache. | 11 |
| N12 | Page in its own process: maybe, normal priority, no new domain: spike free routes only. | 11 SP-11 |
| N13 | New engine core: a later idea, not planned. | - |
| N14 | Speed goal stays "about native" for paid plans on the official sites. | 11 |
| N15 | Back cache by plan (free 1, Cardinal 2, Prime 3, Executive 5 pages per tab), fewer when memory is low. Tab memory smart by plan. | 11 SP-7, SP-10 |
| N16 | Game mode turns on by itself on known game sites and fullscreen games, plus a toolbar button. | 11 SP-6 |
| N17 | Instant start (last copy of a favourite shown while the live page loads): paid; Prime and up by the ladder (N29). | 11 SP-9 |
| N18 | Sync: bookmarks and settings (Cardinal+); site logins keyed to the GLL ID only (Prime+), so the server can read them: at-rest encryption, opt-in, privacy line. | 14 |
| N19 | Cloud game saves: paid perk (Cardinal+). | 14 SY-3 |
| N20 | Existing ad blocker improved for everyone: cookie popups, daily list updates from our server, per-site switch, savings counter. | 12 BF-12 |
| N21 | Early access: a Labs page of beta switches (Prime+, Executive first). | 13 MB-8 |
| N22 | Private tabs only (wiped when that tab closes); no whole-session private mode. | 12 BF-5 |
| N23 | Profiles: free 1, Cardinal 3, Prime 5, Executive unlimited (admin settings). | 12 BF-6 |
| N24 | Device limit (signed-in devices at once): free 1, Cardinal 2, Prime 3, Executive 5 (admin settings). | 13 MB-5 |
| N25 | Paying by redeem codes: plan time, gift, trial/promo, extra data. Boss makes them in a Lighthouse Codes tab with printable QR cards; members redeem in the account page, by link/QR, or at sign-up; smart stacking; gifts: member pays Boss, the code appears in their "Gifts to give". | 13 MB-1 to MB-4 |
| N26 | Discounts: undecided (Boss decides later). Short passes (week/month): not now. Half-year and friend deal stay no (2026-11-28). | 13 |
| N27 | Prices rise at 2.0 to about $20 / $30 / $60 a year; members who bought before keep their price when they renew. Exact numbers: open. | 13 MB-10 |
| N28 | 2.0 = the perks bundle: sync, cloud saves, codes and gifts, account page with devices, site requests, Labs (plus device and profile limits). Speed and bot-check work ships in 1.x/2.x when ready. | 8 |
| N29 | Perk ladder: Cardinal = sync bookmarks and settings, cloud saves, split view, workspaces, 1 site request a month. Prime adds login sync, instant start, Labs, 3 requests. Executive = everything, first in line, max numbers. | 13 MB-9 |
| N30 | Command bar and tab groups / vertical tabs for everyone; split view and workspaces paid; free keeps 1 saved workspace to try. | 12 |
| N31 | Refresh key screens (settings, account page, menus), not a full redesign. Design picks with Boss first. | 12 BF-13 |
| N32 | Offer "Install Limitless" as an app (own window). | 12 BF-7 |
| N33 | Site fix packs for everyone; site requests by tier: Cardinal 1 a month, Prime 3, Executive unlimited and first in line. | 12 BF-10, 13 MB-7 |
| N34 | Account sharing stopped by the device limit (N24), not by watching. | 13 MB-5 |
| N35 | No rewards or achievements for now (possible later). | - |
| N36 | Must work properly: uploads, paste, drag-drop; other sign-ins (Microsoft, Discord, Apple). Calls and site notifications: not planned. | 12 BF-8, BF-9 |
| N37 | Free plan stays on public relays. | - |
| N38 | Second relay: not planned. | - |
| N39 | Oracle: not used for Limitless (Boss asked separately for the A1 VM retry loop, `~/.local/bin/oci-a1-retry.sh`). | - |
| N40 | Walling sites off from Limitless's own data: normal priority, with SP-11. | 11 SP-11 |
| N41 | Automatic problem reports on for everyone (site name and error type only, off switch in Settings, privacy line). | 12 BF-14 |
| N42 | No fixed date: ship by size, small first, no fixed area order, after the January list. | 8 |
| N43 | Executive extras: first in line (site requests, Labs) and max everything. No custom theme, no direct line. | 13 |
| N44 | Account page shows devices, usage, plan + codes + gifts + requests, speed receipt. | 13 MB-6 |
| N45 | Not chosen (do not plan without a new ask): phones/tablet layout, games hub, share with friends, dark mode everywhere, add-ons store, Lite view upgrade, real Chrome on the VPS, cleaner addresses, rewards. | - |
| N46 (lead) | Workspaces saved: free 1, Cardinal 5, Prime 10, Executive unlimited (admin settings). | 12 BF-4 |
| N47 (lead) | Warm sites per member: Cardinal 5, Prime 10, Executive 20 (admin settings). | 11 SP-4 |
| N48 (lead) | Awake tabs before sleeping: free 3, Cardinal 6, Prime 10, Executive 15, always lowered by memory pressure. | 11 SP-10 |
| N49 (lead) | Login sync is opt-in per site and never syncs bot-check passes (`cf_clearance` and similar are device-bound). | 14 SY-2 |
| N50 (lead) | Smarter retry may use another public relay for free members (they already pick among relays); paid members retry on a fresh connection to our one relay. | 10 BX-5 |
| N81 to N93 | Engine, bot checks and reliability plan (Boss, 2026-12-19): logged in `docs/2.0/ENGINE-PLAN.md` section 5. BX-3 and BX-4 are built as EN-1 (N83); BF-9 moves up as EN-3 (N85). | 15, 16 |

### Open questions (ask by AskUserQuestion when the item is next)
- Q1 Exact 2.0 prices (about $20 / $30 / $60) and the deal prices, at the 2.0 release.
- Q2 Discounts (launch price, renewal discount, group buy, earn free days): Boss decides later.
- Q3 Extra-data code sizes and prices (still "after measuring", 2026-11-13).
- Q4 Game cache disk budget on the VPS (after SP-5 measures free disk).
- Q5 Confirm the lead numbers N46 to N48 when their items are next.

## 6. Design targets
- Speed: "x native" ratio per official site, Chromebook profile, n=5, per Minor (MS-6). Paid about 1.0x; no item may regress a row in
  every run (A/B gate TS-4).
- Bot checks: the BC-7 weekly table (site, home, VPS, kind, works after one human action) gains a column "Chrome match on". Best effort.
- Memory: the Chromebook profile keeps Limitless under 1.2 GB with 10 tabs (SP-7, SP-10 measure it; lead target, check before turning on).
- VPS: CPU budget from SV-0; any server helper that pushes the evening peak over 70 percent of 2 vCPU stays off.

## 7. Build-ready standard
Each spec item uses the 1.3 template: **id**, **status**, **why** (decision ids), **rules** (numbered, testable), **how**, **state**
(files, storage keys, tables, env), **edge cases**, **tests** (failing first), **measured by / exit**, **rollback**, **likely time**.

| File | Area | Items | Likely agent hours |
|---|---|---|---|
| `specs/10-bot-checks-2.md` | BX: checks that render and complete, Chrome-matching engine, fallback, retry, report, search page | BX-1 to BX-9 | 75 to 100 |
| `specs/11-speed-2.md` | SP: popular counts, server prep, nightly packs, warm sites, game cache, game mode, back cache, search, instant start, tab memory, own process | SP-1 to SP-11 | 80 to 105 |
| `specs/12-browser-features.md` | BF: command bar, tab groups, split view, workspaces, private tabs, profiles, install, uploads, sign-ins, fix packs, ad blocker, screens, reports | BF-1 to BF-14 | 140 to 185 |
| `specs/13-membership-2.md` | MB: codes, Lighthouse tab, redeem and stacking, gifts, device limit, account page, site requests, Labs, ladder, prices | MB-1 to MB-10 | 70 to 90 |
| `specs/14-sync-and-saves.md` | SY: sync service, login sync, cloud game saves | SY-1 to SY-3 | 35 to 45 |
| `specs/15-engine.md`, `specs/16-reliability.md` | EN: engine big bets, turn-ons, logins, memory, offline, upstream (own plan `docs/2.0/ENGINE-PLAN.md`, 2026-12-19) | EN-1 to EN-12 | see that plan |

Total about 400 to 525 agent hours. At one or two items in flight that is months, not weeks; that is fine (N42).

## 8. Release strategy
- **1.x and 2.x as ready (N42):** bot-check, speed and browser-feature items ship one per release, switch off, then on after the gate.
  Lanes: client-only item = Patch when small, Minor when it changes what members see; any gate or VPS change = Minor.
- **2.0.0 (Major, N28):** MB-1 to MB-9, SY-1 to SY-3, BF-6 profiles (counts are part of the ladder), MB-10 new prices. Ships when all
  of them pass the rc gate together. Before it: the HALL privacy and terms changes (sync, login sync, cloud saves, devices, codes and
  gifts, new prices) are live, and Boss says ship. Migrations: gate tables are `CREATE IF NOT EXISTS`; price lock rows are written for
  every member who holds a paid plan at the 2.0 deploy.
- **Kill switches:** each app item `features.<name>` in `version.json`; each gate item an admin setting; 2.0 perks also check
  `plans_open`.
- **Rollout order inside 2.0:** gate first (deployed dark: routes on, app switches off), then the app with switches on for Boss's
  account (`lbtest` accounts), then everyone.

## 9. Work order (by size, N42)
| Wave | Items | Why this order |
|---|---|---|
| A, small and free | BX-5 retry, BX-6 report button, BF-14 auto reports, BX-8/SP-8 search page, SP-10 tab memory, BF-7 install, BF-12 ad blocker parts | hours each; reports feed everything after |
| B, member-visible | BX-1 checks that complete, BF-1 command bar, BF-5 private tabs, SP-6 game mode, SP-7 back cache, BF-8 uploads, BF-9 sign-ins | medium items, all tiers |
| C, 2.0 perks | MB-1 to MB-10, SY-1 to SY-3, BF-6 profiles, BF-13 refresh screens (account page) | one Major |
| D, big | BX-3 Chrome engine (+BX-4), SP-1 to SP-5 server helpers, SP-9 instant start, BF-2 tab groups, BF-3 split view, BF-4 workspaces, BF-10 fix packs | largest items |
| E, spike | SP-11 own process (free routes) | normal priority |
BX-3 may move up into wave B if BX-1 shows passes loop because of the connection mismatch (likely).

## 10. Progress file
`docs/2.0/limitless-2-progress.md`: Status, Current position, Done (one line each with release), Carried over, Decisions logged,
Questions open, Notes for Boss (plain English).

## 11. Closing a session
Tests green, plan + spec + progress updated, commit when Boss asked (repo rule), vault handoff, next item named in the progress file.

Last verified: 2026-12-07
