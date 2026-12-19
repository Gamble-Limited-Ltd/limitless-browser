# 16: Turn-ons, logins, memory, offline and upstream (spec, 2026-12-19)

Area code **EN** (shared with spec 15). Decisions N81 to N93 (`docs/2.0/ENGINE-PLAN.md` section 5). Items: EN-2 turn-on campaign,
EN-3 logins that work, EN-4 weekend Chromebook kit, EN-5 upstream quick ports, EN-9 memory on 4 GB, EN-10 bigger upstream ports,
EN-11 opens with no network, EN-12 upstream watch. Part 1 (before January): EN-2, EN-3, EN-4, EN-5, EN-11. The rest after.

## 0. Rules for every item
1. Every code change ships behind a switch, off; on only after the official sites, the 42-site list and full e2e pass.
2. One item (or one EN-2 switch) per release.
3. Upstream ports follow `docs/UPSTREAM.md`: compare with our code first, port by hand, keep the credit, failing test first.
4. No filter-evasion features, no server reading pages without a Boss decision (ENGINE-PLAN section 2).

## EN-2 Turn-on campaign
- **Status:** planned. **Likely time:** 10 to 16 h over several sessions. **Tiers:** as each switch's own spec says.
- **Why:** N90. About 12 finished speed and bot-check items are off, each stuck on one blocker. Turning them on is the cheapest speed.
- **Rules:**
  1. The turn-on table in `docs/2.0/engine-progress.md` lists every off switch with: blocker, next step, who acts (Claude or Boss),
     last checked. A row is never deleted: it ends as "on in <version>" or "off on purpose: <reason>".
  2. Each turn-on uses `scripts/gate.sh <ref> --base <live sha> --tier item`, quiet window 1 to 5 AM for speed rows, `LB_SPEED_ONLY`
     reruns for suspects. Rows that regress in every run block; inconclusive rows get a quiet-window rerun.
  3. Switches waiting on a HALL privacy line (`POPULAR_COUNTS`, `warmSites`, image lane, `PREP_ON`) are checked against what is live
     on HALL (QE5); missing lines are drafted together as one HALL update (privacy lines pre-approved, D6; legal drafts auto-approved, N71).
  4. Branch-only items (`liveBack` on `item/sp7-liveback`, `instantStart` on `item/sp9-instant`, `awakeTabs` on `item/sp10-bf7`) are
     merged to main first, switch off, with their tests.
- **How:** work down the table, cheapest blocker first. Seed blockers (2026-12-19): `streamDoc` fx-grid cold regression
  (`item/ld3b-cold`); `solvableChecks` Cloudflare row with one Boss click (EN-4); `searchPage` waits on EN-1; `gameMode` Chromebook
  frame times (EN-4); `gameCache` Q4 disk budget; `fixPacks` first real entries from CL-11 findings; `dailyLists` timer not installed;
  `visibleFirst` and `swDoc` re-measure.
- **Measured by / exit:** every row is on or names its exact blocker.
- **Rollback:** each switch's own rollback (build flag or admin setting).

## EN-3 Logins that work (absorbs BF-9)
- **Status:** planned. **Likely time:** spike 6 to 8 h; fixes 8 to 12 h. **Tiers:** all (N36). **Switch:** `features.loginFix`
  (build `LB_FEATURE_LOGINFIX`) for the frame and popup hooks; the report kind needs no switch beyond `autoReports`.
- **Why:** N85, N86. Members say logins fail: Microsoft / school email, game and video sites.
- **Rules:**
  1. Order: Microsoft (`login.microsoftonline.com`, `login.live.com`), then game and video sites (Roblox, Steam, TikTok), then
     Discord, Apple, GitHub (BF-9 rule 1). Google sign-in stays on its card (N5).
  2. Testing uses a personal Microsoft test account from Boss (QE2), never a school account and never a member's account.
  3. No new code touches passwords or tokens beyond what a proxied form already carries (BF-9 rule 3). Nothing logs credentials.
  4. Passkey / WebAuthn prompts cannot work on a proxied origin: show a plain card ("use a password or code for this site").
  5. Auto reports (BF-14) gain the kind `login_failed` (site name and error type only, the N41 privacy line).
  6. What cannot work goes on the site hints list (BC-9) with a plain reason.
- **How (spike):** run the Microsoft flow on the rehearsal stack, record every hop (frames, popups, redirects, cookies). Suspects in
  order: login frames and popups as `data:` URLs with origin "null" (the BX-1 cause; try the `LB_SOLV` hooks scoped to login hosts);
  `response_mode=form_post` posting cross-site; cookies with `SameSite=None` or partitioned; the popup bridge and `window.opener`;
  session cookies lost on reload. Then one real site per family.
- **State:** `app/main.js` (frame runtime hooks, popup bridge), `features.loginFix`, report kind in the gate's report categories.
- **Edge cases:** "stay signed in" prompts; MFA codes and push approvals (must work, they are the member's own clicks); tenant
  redirects for school accounts (we cannot test those: hints only); a site that signs in through Google (card).
- **Tests (failing first):** stack tests with a local OAuth mock (redirect, popup, form_post variants, BF-9 tests); e2e that the
  session survives a reload; real-site rows by hand.
- **Measured by / exit:** Microsoft sign-in completes and stays signed in after a reload on the stack and on one real site;
  `login_failed` reports per site fall after turn-on.
- **Rollback:** `LB_FEATURE_LOGINFIX=false`.

## EN-4 Weekend Chromebook kit
- **Status:** planned. **Likely time:** 2 to 3 h, plus Boss's weekend runs (N88). **Tiers:** n/a (tooling).
- **Why:** N86, N88. Real numbers need Boss's Chromebook; the device run gates Worker, engine and memory changes.
- **Rules:**
  1. One short page `docs/2.0/CHROMEBOOK-KIT.md`: what to open, what to press, what to paste back. Under 15 minutes per run.
  2. Each run ends with a short result code (copyable text) that Claude decodes into the results files; no screenshots needed.
  3. Runs: bench v2 Quick test (1.10.0), the Cloudflare one-click row (BX-1 step 3), game frame times for `gameMode`, the EN-7 QUIC
     connect test once it exists, a 10-tab memory reading for EN-9.
  4. If bench v2 still times out, the first run collects its stage line so the bench rethink (N72) has data.
- **Measured by / exit:** one full weekend run recorded in `docs/1.3/BOTCHECK-RESULTS.md` and the bench results.
- **Rollback:** n/a.

## EN-5 Upstream quick ports
- **Status:** planned. **Likely time:** 4 to 8 h. **Tiers:** all. **Switch:** an existing one where it fits, else `features.upFixes`.
- **Why:** N90. Small, clearly useful GUST changes (rows in `docs/UPSTREAM.md`).
- **Rules:**
  1. Candidates: ESM import rewrite after block comments (`f56fc10`); queue early `postMessage` to proxied iframes until they load and
     harden `HTMLIFrameElement.prototype.contentWindow` (helps BX-1 and EN-3); `navigator.sendBeacon` body and Content-Type; ETag-only
     304 revalidation if `respCache` lacks it.
  2. Compare with our code first; skip what we already do and mark the row "already ours".
  3. Each port: failing test first, our own code shape, credit line in the commit and the UPSTREAM row.
- **Measured by / exit:** each port passes e2e; UPSTREAM rows updated.
- **Rollback:** the switch.

## EN-9 Memory on 4 GB
- **Status:** planned. **Likely time:** spike 4 h; items 10 to 15 h. **Tiers:** all. **Switch:** one per item (`features.memTrim`
  and similar).
- **Why:** N90. Members are on 4 GB Chromebooks; dead tabs and reloads feel like breakage. Target from `docs/2.0/PLAN.md` section 6:
  under 1.2 GB with 10 tabs.
- **Rules:**
  1. Measure first: Limitless with 10 tabs of the official sites on the Chromebook profile, plus one EN-4 reading.
  2. Candidates, each its own release: size the rewrite cache by `navigator.deviceMemory`; recycle the libcurl Worker when idle and
     its wasm memory has grown (wasm memory never shrinks); revoke stale blob URLs; drop rewritten HTML strings once a frame has
     loaded; from upstream, remove heavy `backdrop-filter` blur layers, add CSS `contain`, batch layout in `requestAnimationFrame`,
     throttle hidden timers (helps the Chromebook's small GPU).
  3. Works with SP-10 awake tabs and the existing `memBudget`, never against them.
- **Edge cases:** recycling the Worker mid-download or mid-WebSocket (never: only when idle); a tab playing audio or a game.
- **Tests (failing first):** e2e memory probe (heap and blob counts) before and after each item; e2e suite green.
- **Measured by / exit:** 10 tabs under 1.2 GB on the profile; fewer tab reloads in field numbers.
- **Rollback:** each item's switch.

## EN-10 Bigger upstream ports
- **Status:** planned. **Likely time:** 4 to 12 h each. **Tiers:** all. **Switch:** one per port.
- **Why:** N90. Bigger GUST changes that could help speed or site compatibility (rows in `docs/UPSTREAM.md`).
- **Rules:**
  1. RFC 9111 caching (stale-while-revalidate, heuristic freshness from Last-Modified, Vary, invalidation after POST/PUT/DELETE/PATCH,
     batched IndexedDB writes): compare with `respCache`, port the gaps. Expected repeat-visit win.
  2. Service worker emulation for sites' own service workers (FetchEvent, Cache / CacheStorage shims, `waitUntil`, registrations).
  3. CSP and origin leak fixes (`043e8ff`): run against TL-6 leak zoo, port only what our zoo shows missing.
  4. WISP failover, fetch headers, MSE playback (`3cd8afd`); game and TikTok fixes (`439ddc3`, `fbeac16`, `3d1e8f8`, `2efa5cc`,
     `dd3ddc9`); domain-indexed ad-block matching. Review each; port what helps the official sites or games.
  5. Per-socket scheduling inside our 6 own sockets (least loaded instead of round robin), our one relay only (cross-server pool
     choice is not picked, N92).
  6. **Bare v3** is not ported: it needs the server to read pages (QE3, N89).
- **Measured by / exit:** item gate per port; sites suite at least as green.
- **Rollback:** each port's switch.

## EN-11 Opens with no network
- **Status:** planned, build waits on Boss's OK (QE1). **Likely time:** 4 to 6 h. **Tiers:** all. **Switch:** `features.offlineHome`.
- **Why:** N91. When the connection is bad, Limitless shows a dead "offline" state; it should open and show the member's own things.
- **Rules:**
  1. With `LB_access` = `offline`, the cached shell (already in `sw.js`) shows a local-only home: bookmarks, history, Retry.
  2. No browsing, no relay, nothing gated loads until the access check passes again. Access stays enforced at nginx.
  3. Signed-out members never see it: the shell cache and the local home are cleared on sign-out (test it).
  4. Retry re-runs the boot access check; success goes straight to the normal start page.
- **Edge cases:** a member whose membership ended while offline (the next check shows invite or sign-in as today); `file://` dev.
- **Tests (failing first):** e2e with the network cut shows the local home within 1 s; e2e that a signed-out cache shows nothing.
- **Measured by / exit:** fewer "can't open" reports.
- **Rollback:** `features.offlineHome=false`.

## EN-12 Upstream watch
- **Status:** planned. **Likely time:** 1 h a month. **Tiers:** n/a.
- **Rules:** once a month read new commits of GUST (`gh api repos/nautilus-os/GUST/commits`), libcurl.js and epoxy-tls; add one row
  per change to `docs/UPSTREAM.md` (use / port later / skip, with the reason); file ports as EN-5 or EN-10 rows. Update the
  "last reviewed" line.

Last verified: 2026-12-19
