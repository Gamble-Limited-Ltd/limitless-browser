# 11: Speed, round two (spec, 2026-12-07)

Area code **SP**. Decisions N9 to N17, N40, N47, N48 (`docs/2.0/PLAN.md` section 5). Builds on the 1.3 specs: SV-4 rewrite cache
(`rwcache`, live since 1.3.0: Cardinal+ read, Prime+ write), SV-7 public file lane (built, `pubLane` off: no clear win on 2026-12-06),
SV-5 prewarm (planned), Instant Back (`lbBF`, 3 entries a tab), tab sleeping (`lbSleep`), CL-12 device cache keep, MS-6 "x native" table.

Goal (N14): paid plans about as fast as real Chrome on the same Chromebook on the official sites; every item is judged by the "x native"
table and the A/B gate (no row may regress in every run). Video gets no new work (N9).

## 0. Rules for every item
1. Server helpers handle only **public** files: GET, no cookie sent, no `Set-Cookie`, not `private`/`no-store`, `Vary` only
   `Accept-Encoding` (the `lbRwPub` rule). Member pages, cookies and logins never reach the VPS or the home server.
2. A server helper that pushes the VPS evening peak over 70 percent of 2 vCPU or 1.6 GB RAM (MS-5 sampler) stays off or shrinks.
3. Each item: switch off first, gate, then on (no-break rule).
4. The home server never serves members live (home upload is slow); it only prepares data that the VPS then serves.

## SP-1 Popular sites list (anonymous counts)
- **Status:** built in the gate (branch `item/sp1-popular`, 2026-12-12), `POPULAR_COUNTS` off, not deployed; needs the HALL privacy line first. **Likely time:** 4 to 5 h. **Tiers:** counts come from paid traffic only (free never touches our relay).
- **Why:** N10. SP-2, SP-3 and SP-5 need to know which sites matter.
- **Rules:**
  1. `relaygate` on the VPS counts the registrable domain of every CONNECT it opens (`host` reduced with the same suffix rule as
     `LB_siteReport`), in memory, one counter per domain, no member id, no time of day.
  2. Once a day (04:00 Chicago) it writes the top 200 domains with counts to `/var/lib/limitless-popular/<date>.json` and clears the
     counters. Files older than 7 days are deleted. Domains with fewer than 3 distinct members that day are dropped before writing
     (the gate knows distinct token ids at count time; keep a per-domain set of member ids in memory only until the daily write, then
     discard the sets).
  3. Never logged per request, never sent anywhere but the home server pull (SP-3) and the admin Speed card (top 20).
  4. Privacy line on HALL before it turns on: "Our relay counts which websites are popular across all paid members each day (no record
     of who visited what) to prepare those sites ahead of time."
- **State:** VPS files above; gate setting `popularCounts` (off by default).
- **Tests:** gate unit: counts, top-200 cut, 3-member floor, sets discarded after write, file rotation.
- **Rollback:** setting off; delete the folder.

## SP-2 Server prepares popular pages
- **Status:** built, off (`PREP_ON=0`; /p/ warm waits for a token source, see rwcache README). **Likely time:** 10 to 14 h. **Tiers:** Cardinal+ benefit (Cardinal reads; the prep itself is ours).
- **Why:** N10. A heavy first visit costs script rewriting and many fetches on the Chromebook; for popular sites that work can be done once.
- **Rules:**
  1. A prep job (VPS, `rwcache` container, low CPU share) walks the SP-1 top list and, for each domain's home page, fetches the
     public HTML with no cookies, lists its public scripts, styles and fonts, and for each script of 64 KB or more puts the rewritten
     text into `rwcache` (same key: source SHA-256 + `rwVer`) if missing.
  2. The prep job also warms the public file lane cache (`/cache/pub`) for those files, so when `pubLane` turns on later it starts warm.
  3. Budget: at most 1 domain a minute, stops when the 5-minute CPU average is over 50 percent, never between 3 PM and 10 PM Chicago
     (member peak; adjust after MS-5 data).
  4. It runs again only when `rwVer` changes or once a day for the top 50.
- **State:** `deploy/rwcache/prep.mjs` (AGPL, this repo), config `PREP_ON`, `PREP_MAX_DOMAINS`.
- **Edge cases:** a home page that redirects to a login (only the public assets of the final page are prepared); a site that answers
  the VPS with a check (skip, count in the admin card); cache full (LRU already handles it).
- **Tests:** unit for the asset lister on saved home pages; stack: after a prep run, the first device visit of a fixture site shows
  `srvHit` for its big scripts.
- **Measured by:** MS-6 table first-visit rows for Cardinal on the official sites; `LB_rewrite.stats().srvHit` share in the A/B run.
- **Rollback:** `PREP_ON=0`.

## SP-3 Nightly site packs (home server)
- **Status:** built, not installed (unit files in `deploy/packs/`; route `PUT /rw/pack` needs `RW_OWNER_TOKEN`). **Likely time:** 8 to 10 h. **Tiers:** paid (through the rwcache reads).
- **Why:** N11. The home VM has more CPU than the VPS; rewriting big bundles there at night keeps the VPS light.
- **Rules:**
  1. 02:00 Chicago, a user systemd timer on the home VM (`limitless-packs.timer`) pulls the latest SP-1 file from the VPS (ssh alias
     `limitless-relay`), does the SP-2 work for the top 200 (fetching public files from home, which is fine: not member traffic), and
     PUTs the rewritten scripts to `rwcache` with an admin token (new rwcache route `PUT /rw/pack`, owner token only).
  2. When the home run finished, the VPS prep job (SP-2) only fills gaps.
  3. Pauses itself while `~/.gll-prebuild.pause` or a gate run holds `/tmp/limitless-rehearsal.lock`; at most 2 cores.
- **State:** `deploy/packs/` (script + unit file), token in `~/.config/limitless/packs.env` (gitignored); log
  `~/.local/state/limitless-packs/`. Add the timer to the global automation map and the Service Inventory when it turns on.
- **Tests:** `node --test` for the pull and the PUT client against a local rwcache; dry-run flag.
- **Rollback:** disable the timer.

## SP-4 Keep my sites warm (paid)
- **Status:** built (gate `POST/DELETE /_lb/warm`, setting `warm_sites` off; app `features.warmSites` off, `tests/e2e/sp4-warm.spec.js`, 2026-12-12), not deployed; needs the HALL privacy line first. The prep job reading `warmDomains()` is SP-2. **Likely time:** 6 h. **Tiers:** Cardinal 5 sites, Prime 10, Executive 20 (N47, admin settings).
- **Why:** N11. Members' own favourite sites should open like second visits.
- **Rules:**
  1. Opt-in in Settings > Speed ("Keep my top sites ready"). The app sends the registrable domains of the member's top N sites (from
     favourites first, then `LB_siteReport` last 7 days) to `POST /_lb/warm` once a day.
  2. The gate stores the list per member (domains only) and the prep job (SP-2) treats them like popular domains, in tier order
     (Executive first).
  3. Turning it off deletes the stored list at once.
- **State:** gate table `warm_sites (sub, domain, tier, updated_at)`; device key `limitless:warmsites:v1`.
- **Tests:** gate: list capped per tier, deleted on opt-out; e2e: opt-in posts domains only.
- **Rollback:** setting off; table emptied.

## SP-5 Game file cache
- **Status:** built, off (`features.gameCache`, build `LB_FEATURE_GAMECACHE`, test `tests/e2e/sp56-games.spec.js`): app side (weight 5, game hosts use `/p/` while `pubLane` is off) and gate side (`game` keep class 30 days, `PUB_GAME_HOSTS` env, `PUB_GAME_MB` cap, tests in `src/tests/publane.test.ts`); not deployed; Q4 budget open; no speed rows yet. **Likely time:** 6 to 8 h. **Tiers:** server side paid; device side all.
- **Why:** N9, N11. Web games ship big public files (`.wasm`, Unity `.data`, sprite sheets) that rarely change.
- **Rules:**
  1. Game hosts: a list `game-hosts.json` (official game sites: Coolmath Games, Gimkit, Kahoot, plus SP-1 domains Boss or the lead
     marks as games), shipped with the site fix packs (BF-10).
  2. Server: for game hosts, public files go through the public file lane with a longer keep time (`pub` cache class `game`, kept 30
     days, budget Q4 in the plan) even while `pubLane` is off for other hosts (per-host switch in the app: `pubLaneHosts`).
  3. Device: in `evictOldest` (CL-12) game files of a game played in the last 14 days weigh 5 (scripts 3, rest 1), so they outlive
     ordinary images.
- **Tests:** e2e: a game host file is stored with weight 5 and survives eviction that removes images; stack: the lane serves a game file
  with the long keep class.
- **Measured by:** a games row set in the speed suite (fixture game: 20 MB of wasm and data), cold and warm.
- **Rollback:** `pubLaneHosts` empty; weight back to 1.

## SP-6 Game mode
- **Status:** built, off (`features.gameMode`, build `LB_FEATURE_GAMEMODE`, test `tests/e2e/sp56-games.spec.js`); Chromebook frame-time measurement open. **Likely time:** 8 to 10 h. **Tiers:** all. **Switch:** `features.gameMode`.
- **Why:** N9, N16. Smooth play on a 4-core Chromebook needs Limitless's own work out of the way.
- **Rules:**
  1. On when the tab's host is in `game-hosts.json` or the page enters fullscreen with a canvas over half the screen; toolbar button
     (gamepad icon) forces on or off for that tab; the choice is remembered per host (`limitless:gamemode:v1`).
  2. While on: other tabs sleep at once (no 10-minute wait, unless playing audio); update polls, the pool benchmark, hover prefetch,
     warm and blocklist loading pause; rewrite Workers run at most 1; the fetch queue gives the game host priority; the `/_lb/me`
     poll goes to every 10 minutes.
  3. Off restores everything; nothing about the page itself changes.
  4. A small "Game mode" chip shows while on.
- **Tests:** e2e: entering fullscreen with a big canvas turns it on, other tabs sleep, `LB_rewrite` pool size 1; button overrides.
- **Measured by:** frame time on the fixture game in the Chromebook profile (long tasks over 50 ms while playing, before vs after).
- **Rollback:** switch off.

## SP-7 Instant back and forward by plan
- **Status:** built on `item/sp7-liveback`, not merged, not deployed; switch `features.liveBack` OFF (`lbLive` in `app/main.js`; gate field `plan.limits.liveBack` overrides the tier count, 0 = off; test `tests/e2e/sp7-liveback.spec.js`; the gate does not send the field yet). Not measured on the Chromebook. **Likely time:** 8 to 12 h. **Tiers:** free 1, Cardinal 2, Prime 3, Executive 5 pages per tab (N15).
  **Switch:** `features.liveBack`.
- **Why:** N9, N15. Today Instant Back keeps the rendered blob (scripts run again on back); real Chrome keeps the live page.
- **Rules:**
  1. Leaving a page by a link keeps its frame alive but hidden (`hidden`, `inert`, media paused, removed from the tab order) instead of
     replacing it, up to the plan's count per tab; Back shows the kept frame at once with its scroll and state.
  2. Memory: when `LB_memBudget().low` or `performance.memory` (when present) shows the tab over its share, the oldest kept frame is
     dropped (falls back to today's blob `lbBF`); at most 2 kept frames across all tabs on a 4 GB device for free, scaled by plan.
  3. Not kept: pages with any open WebSocket (go() closes every socket on navigation, so even own-host sockets would be dead), pages playing media, POST results, pages with
     `Cache-Control: no-store`.
  4. A kept frame that receives no focus for 10 minutes is dropped.
- **Tests:** e2e: a fixture page with a counter keeps its count after back; plan counts honoured; low-memory drop path; no-store not kept.
- **Measured by:** back navigation `shown` time (target under 100 ms when kept); memory on the Chromebook profile with 10 tabs
  (plan section 6 target).
- **Rollback:** switch off (today's `lbBF`).

## SP-8 Faster search results
Built inside BX-8 (spec 10): own results page, connection warm on focus, top-result prefetch.

## SP-9 Instant start (paid)
- **Status:** built on `item/sp9-instant`, not merged, not deployed; switch `features.instantStart` OFF (`lbInstant` in `app/main.js`; test `tests/e2e/sp9-instant.spec.js`). **Likely time:** 8 to 10 h. **Tiers:** Prime+ (N17, N29). **Switch:** `features.instantStart`.
- **Why:** N17. Clicking a favourite should show something at once.
- **Rules:**
  1. For start page favourites only: after each successful visit, store a static copy of the shown page (the final HTML with scripts
     removed and images as already-cached URLs) in `LimitlessPages` (existing store), keyed by favourite URL.
  2. On click, the copy shows at once under a slim bar "Loading the live page"; pointer and keys are blocked on the copy; the live page
     replaces it at `shown` (same swap as the page cache).
  3. Copies older than 3 days are not shown; pages that sent cookies are stored only when the member opts in ("Also for sites I am
     signed in to", default off), because the copy could show private content to someone else at this device.
- **Tests:** e2e: copy shown within 100 ms, then replaced; old copy not shown; signed-in page not stored by default.
- **Rollback:** switch off.

## SP-10 Tab memory by plan
- **Status:** built on `item/sp10-bf7`, not merged, not deployed; switch `features.awakeTabs` OFF (`lbSleep.trim`, `lbAwakeTabs` in `app/main.js`; gate field `plan.limits.awakeTabs` overrides the tier default, 0 = off; test `tests/e2e/sp10-bf7.spec.js`; the gate does not send the field yet). **Likely time:** 3 to 4 h. **Tiers:** awake tabs free 3, Cardinal 6, Prime 10, Executive 15 (N48, admin settings).
- **Why:** N15 "smart by plan".
- **Rules:** beyond the plan's awake count, the least recently used background tab sleeps at once (same rules as `lbSleep`: never a tab
  playing audio or with typed input). `LB_memBudget().low` lowers every count by a third. The Settings time option stays.
- **Tests:** e2e with plan mocks: the 4th background tab on free sleeps; typed input keeps a tab awake.
- **Rollback:** setting `awakeTabs` 0 = old behaviour.

## SP-11 Page in its own process (spike, no new domain)
- **Status:** spike planned. **Likely time:** 6 to 8 h. **Priority:** normal (N12, N40).
- **Why:** speed (page JS off the app's thread) and safety (a page cannot reach Limitless's storage or relay token).
- **Spike questions:**
  1. Does a subdomain we already own (for example `f.limitless.taps-holdings.org`, same Cloudflare zone, no spending) plus
     `Origin-Agent-Cluster: ?1` get its own renderer process on ChromeOS's current Chrome? Measure with the task manager and
     `performance.measureUserAgentSpecificMemory`, and by timing a busy loop in the app while the frame runs one.
  2. If not, list free hosts on the public suffix list and check their terms for proxy content (Cloudflare's terms already rule out
     its products, P3). Report only; nothing is created without Boss.
  3. Count the `window.top` touch points in the frame runtime and estimate the message rewrite.
- **Output:** a short spike note in `docs/2.0/research/`, and either a build item or "not possible for free".

## Decisions for Boss
Q4 (game cache budget) after SP-5 measures free disk; Q5 confirms N47 and N48. Decided: N9 to N17, N40.

Last verified: 2026-12-07
