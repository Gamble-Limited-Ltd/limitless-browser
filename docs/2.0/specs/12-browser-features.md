# 12: Browser features (spec, 2026-12-07)

Area code **BF**. Decisions N20, N22, N23, N30 to N33, N36, N41, N46 (`docs/2.0/PLAN.md` section 5). Tier numbers come from the gate
catalog (`plan.limits.*` in `/_lb/me`, MB-9) so Boss can change them in the admin panel without a release.

## 0. Rules for every item
1. Code lives in `app/ui.js` (UI) and small hooks in `app/main.js`; new CSS in `theme/ui.css`; all colour from theme tokens (4.5:1).
2. New storage keys are `limitless:<name>:v1` through the per-instance `ls` wrapper unless the item says otherwise; profiles (BF-6)
   change the prefix, so every new key must go through `ls`.
3. Every item works under all 14 themes and with skins off; under an upstream skin, new chrome is hidden unless stated.
4. Visual tests at 1366x768 for anything members see; keyboard and screen reader labels for every new control.

## BF-1 Command bar (Ctrl+K)
- **Status:** planned. **Likely time:** 8 to 10 h. **Tiers:** all (N30). **Switch:** `features.cmdBar`.
- **Rules:**
  1. Ctrl+K (and Cmd+K) or a menu item opens a centred box; Esc closes it; typing filters one list with sections: Open tabs, Bookmarks
     and favourites, History (last 500), Settings (each settings row by its label), Actions.
  2. Actions (first set): New tab, New private tab, Reopen closed tab, Clear cookies for this site, Toggle ad block for this site,
     Game mode on/off, Lite view, Open Downloads, Open Plans, Report this site, Switch workspace (paid), Switch profile.
  3. Matching: case-insensitive, word starts first, then substring; at most 50 rows; arrow keys and Enter; mouse works.
  4. A paid-only action shown to a free member opens the Plans page instead (labelled with the tier).
  5. Ctrl+K inside a proxied page is caught only when the page does not handle it (the runtime forwards the key when
     `defaultPrevented` is false).
- **Tests:** e2e: open, filter, run an action, Esc; key forwarding from the frame; axe check for the dialog.
- **Rollback:** switch off.

## BF-2 Tab groups and vertical tabs
- **Status:** planned. **Likely time:** 12 to 16 h. **Tiers:** all (N30).
- **Rules:**
  1. Vertical tabs already exist as a layout (`limitless:tablayout:v1`); this item adds groups to both layouts.
  2. A group has a name (optional), one of 8 colours, and folds; tabs are added by drag or the tab menu "Add to group"; ungroup and
     close group in the group menu.
  3. Groups persist with the session (`limitless:tabgroups:v1` `{id, name, colour, folded, tabIds}`) and survive reload and discard
     restore.
  4. Folding a group sleeps its tabs (same rules as `lbSleep`).
- **Tests:** e2e: create, rename, fold, reload keeps groups, folded tabs sleep; visual in both layouts.

## BF-3 Split view (paid)
- **Status:** planned. **Likely time:** 12 to 16 h. **Tiers:** Cardinal+ (N29, N30). **Switch:** `features.splitView`.
- **Rules:**
  1. A tab can hold two pages side by side ("Split with..." in the tab menu or the command bar); a draggable divider (30 to 70 percent);
     each side has its own address and history; the focused side shows in the address bar.
  2. Both sides are live frames; on a 4 GB device the other tabs' awake budget (SP-10) drops by one while a split is open.
  3. Closing one side returns to a normal tab. Free members see the menu item with the tier label and the Plans page.
- **Tests:** e2e: open split, navigate each side, divider limits, close a side; visual.
- **Rollback:** switch off (split tabs reopen as two tabs).

## BF-4 Workspaces (paid, one free)
- **Status:** planned. **Likely time:** 8 to 10 h. **Tiers:** saved workspaces free 1, Cardinal 5, Prime 10, Executive unlimited (N46,
  lead numbers, confirm Q5). **Switch:** `features.workspaces`.
- **Rules:**
  1. A workspace is a named set of tabs and groups (School, Games, Chill). Switching saves the current set and restores the other one
     (tabs come back asleep except the active tab).
  2. Switcher in the tab strip and the command bar. Limits from `plan.limits.workspaces`; over the limit the "New workspace" button
     opens the Plans page.
  3. Stored on the device (`limitless:workspaces:v1`); with sync (SY-1) workspaces sync as part of settings for paid members.
  4. On a plan lapse, extra workspaces are kept read-only (can be opened, not changed) until the member deletes some.
- **Tests:** e2e: create two, switch keeps tabs, limit opens Plans, lapse makes extras read-only.

## BF-5 Private tabs
- **Status:** planned. **Likely time:** 6 to 8 h. **Tiers:** all (N22). **Switch:** `features.privateTabs`.
- **Rules:**
  1. "New private tab" (menu, Ctrl+Shift+N, command bar). The tab has a dark marked tab and a "Private" chip.
  2. A private tab uses its own in-memory cookie jar, writes nothing to history, recent sites, the response cache (`ProxyCache`), the
     page cache, the rewrite cache on the device (memo in memory only), `LB_siteReport`, downloads list, or session restore.
  3. Closing the tab drops its jar and memory; a reload of Limitless closes all private tabs (they are not restored).
  4. Several private tabs share one private jar while any is open (like Chrome's private window); the jar is wiped when the last closes.
  5. Server side nothing changes (the relay already does not log pages); the help text says so plainly and also says the school or
     network can still see traffic to Limitless.
- **Tests:** e2e: cookie set in a private tab is not visible in a normal tab and gone after close; no history entry; no cache write
  (spy on `LB_cache.put`); not restored after reload.
- **Rollback:** switch off (menu item hidden).

## BF-6 Profiles
- **Status:** planned (part of 2.0, N28). **Likely time:** 12 to 16 h. **Tiers:** free 1, Cardinal 3, Prime 5, Executive unlimited (N23).
  **Switch:** `features.profiles`.
- **Rules:**
  1. A profile is a separate set of cookies, history, favourites, settings, extensions and caches on this device (for example School
     and Personal), so two accounts on one site can be signed in at once.
  2. Storage: the instance prefix `gi_<id>:` becomes `gi_<id>.<profile>:` for profiles after the first (the first profile keeps today's
     keys, so no migration of existing data); IndexedDB stores get a `-p<profile>` suffix; the cookie jar key follows the prefix.
  3. Profile switcher in the menu header (name, colour); switching reloads the app shell into the other profile.
  4. Limits from `plan.limits.profiles`; on lapse, extra profiles stay on the device, locked, until the plan returns or the member
     deletes them (deleting asks twice; it wipes that profile's data).
  5. Sync (SY-1) syncs each profile separately.
- **Edge cases:** the theme key is un-prefixed on purpose (auth pages read it): it stays shared; extensions in `gust_extensions` get a
  per-profile store; private tabs belong to the profile they were opened in.
- **Tests:** e2e: two profiles keep separate cookies and favourites; limit honoured; lapse locks extras; first profile reads old keys.
- **Rollback:** switch off (only the first profile shows; others stay stored).

## BF-7 Install as an app
- **Status:** built on `item/sp10-bf7`, not merged, not deployed (`manifest.webmanifest`, `LB_install` in `app/main.js`, menu item `install`, nginx exact location; icon is `favicon.svg` with sizes any, no PNGs; test `tests/e2e/sp10-bf7.spec.js`). **Likely time:** 3 to 4 h. **Tiers:** all (N32).
- **Rules:**
  1. `manifest.webmanifest` (name Limitless, icons from the Orbit mark, `display: standalone`, `start_url: /`, theme colour from
     Luxury); served gated like the app (fetched with credentials: `<link rel=manifest crossorigin=use-credentials>`).
  2. "Install Limitless" in the menu and a one-time start page line when `beforeinstallprompt` fires; hidden when installed or when the
     prompt never fires (managed Chromebooks that block installs see nothing).
  3. The existing service worker already gives the offline shell; access stays at nginx (the worker never answers `/`).
- **Tests:** e2e: manifest served and valid; install line appears on a synthetic `beforeinstallprompt` and hides after use.

## BF-8 Uploads, paste and drag-drop
- **Status:** planned. **Likely time:** 8 to 12 h. **Tiers:** all (N36).
- **Rules:**
  1. Audit first: a fixture page set (`tests/fixtures/sites/upload/`) with file input (single, multiple, accept filters), drag-drop
     zone, paste-an-image handler, `FormData` with Blob, `fetch` with a `File` body, multipart over 10 MB, and XHR upload progress.
  2. Each case that fails inside Limitless gets a fix in the runtime or `doFetch` (one hook per case) and a passing test.
  3. Real-site rows: Google Classroom file attach (if reachable), Discord image paste, Quizlet image upload (manual, Boss's account
     only if needed).
- **Tests:** one e2e per fixture case.

## BF-9 Other sign-ins
- **Status:** planned, moved up as EN-3 (`docs/2.0/specs/16-reliability.md`, N85, 2026-12-19: Microsoft first). **Likely time:** 8 to 12 h. **Tiers:** all (N36).
- **Rules:**
  1. Targets: "Sign in with Microsoft" (login.microsoftonline.com), Discord OAuth, Apple (appleid.apple.com), GitHub. Google stays on
     its card.
  2. Each flow is tried on a site that offers it; failures are fixed in the popup bridge, redirect handling or cookie partitioning;
     what cannot work goes on the hints list (BC-9) with a plain reason.
  3. Never stores or sees passwords beyond what any proxied form already carries (no new code touches credentials).
- **Tests:** stack tests with a local OAuth mock (redirect and popup variants); real-site rows by hand.

## BF-10 Site fix packs
- **Status:** built 2026-12-19 on `item/bf10-fixpacks` (`app/fixes.js`, `scripts/build-fixes.mjs`, `fixes/`, switch `features.fixPacks` off; tests `tests/unit/fixes.test.mjs`, `tests/e2e/bf10-fixpacks.spec.js`); on since 1.11.6; first entry 2026-12-21: a Tumblr hint status (pack rules still empty, no fix found that a rule can carry yet). **Likely time:** 10 to 12 h. **Tiers:** all (N33). **Switch:** `features.fixPacks`.
- **Rules:**
  1. A JSON pack `fixes.json`, fetched daily from our origin (gated, `no-cache`, ETag), never from a third party. Each entry: `host`
     (registrable domain), `css` (string), `flags` (known switches that may be set per host: `rwGaps`, `lazyFrames`, `fontSwap`,
     `pubLane`, `chromeMatch`, `gameMode`, ...), `scriptlets` (names from a fixed list in `app/fixes.js` with arguments, for example
     `removeElement(selector)`, `setConstant(path, value)`, `abortOnRead(path)`), and `note`.
  2. No free-form JavaScript in packs: only scriptlets that exist in the shipped app code (so a pack can never run code we did not
     review in a release).
  3. Packs are written by the lead from reports (BF-14), site requests (MB-7) and BC-7; each entry gets a fixture test when possible.
  4. The pack also carries `game-hosts.json` (SP-5, SP-6) and the hint statuses (BC-9) so all site knowledge ships one way.
- **State:** `/fixes/fixes.json` built from `fixes/` in this repo by `scripts/build-fixes.mjs`; device cache `limitless:fixes:v1`.
  Updating a pack is a small deploy of the static file (no app version bump).
- **Tests:** unit for each scriptlet; e2e: a pack entry changes a fixture page; unknown scriptlet names are ignored and reported.
- **Rollback:** switch off or an empty pack.

## BF-11 (moved) Site requests are MB-7 in spec 13.

## BF-12 Ad blocker upgrade
- **Status:** client parts built 2026-12-12 on `item/bf12-adblock` (rules 1 without the BF-10 reject scriptlets, 3, 4, 5; test `tests/e2e/bf12-adblock.spec.js`); rule 2 (daily lists from the home server, `limitless-lists.timer`) built 2026-12-19 on `item/bf12-lists` behind `features.dailyLists` (default off; units and nginx location added, timer not installed; test `tests/e2e/bf12-lists.spec.js`); not deployed. **Likely time:** 10 to 12 h. **Tiers:** all (N20). Today: `LB_blocklist` with HaGeZi Multi NORMAL (compact
  `.bin`), custom filters, an allowlist (`limitless:adblock:allowlist:v1`) and the ad block modal.
- **Rules:**
  1. **Cookie popups:** add a cookie-banner list (candidates: EasyList Cookie List, "I still don't care about cookies"; pick by license
     fit and size, record in `vendor/blocklist/` `SOURCE.md`), applied as element-hiding CSS plus the scriptlets from BF-10 that click
     "reject"/"close" only where the list says so. Own switch `limitless:adblock:cookies:v1` (default on).
  2. **Daily lists:** the home server builds the compact `.bin` and the cookie CSS daily from the upstream lists
     (`limitless-lists.timer`) and publishes them with the fix packs; the app fetches the new list at the same idle moment as today. The
     vendored list stays as the fallback when the fetch fails.
  3. **Per-site switch:** the existing allowlist gets a one-click control in the site menu (address bar shield icon: "Ad block on this
     site: on/off"), shown for every page.
  4. **Savings counter:** count blocked requests per day and estimate bytes saved (median size of that request type from the response
     cache stats) and time saved (bytes over the member's measured speed); show "Blocked 1,240 ads and trackers, saved about 3 min this
     week" in the shield popover and the account page (MB-6). Device only, never sent.
  5. Challenge hosts are never blocked (test from BX-1).
- **Tests:** e2e: cookie banner fixture hidden; shield toggles the allowlist; counter counts a blocked fixture request; failed list
  fetch keeps the vendored list.

## BF-13 Refresh key screens
- **Status:** planned. **Likely time:** 16 to 24 h. **Tiers:** all (N31). Design picks with Boss first (AskUserQuestion with previews),
  keeping Limitless's current look and themes (not a full redesign, not a new design system).
- **Screens:** Settings (six groups), the account page (MB-6, new), the Limitless menu, the site menu (shield, game mode, Lite view,
  report), the Plans page (prices at 2.0).
- **Rules:** same tokens and themes; visual baselines refreshed; every screen has empty, loading and error states.

## BF-14 Automatic problem reports
- **Status:** built, switch OFF (builder branch `item/bf14-autoreports`, not merged or deployed; the HALL privacy line must go live before the switch turns on; `page_crash` has no emitter yet, only the allowed code and `LB_autoReport`). **Likely time:** 6 to 8 h. **Tiers:** all (N41). **Switch:** `features.autoReports` plus the member's off switch
  `limitless:autoreports:v1` (Settings > Privacy, default on).
- **Rules:**
  1. Sends only: registrable domain, an event code from a fixed list (`error_card:<class>`, `challenge:<kind>`, `rewrite_fail`,
     `page_crash`, `chromematch_fallback`, `search_parse`, `fixpack_unknown`), the build sha, the plan tier and the device class
     (`deviceMemory`). Never the URL path, page content, typed text, cookies or the member id (the gate drops the sub before storing).
  2. Batched: at most one POST per 10 minutes (`POST /_lb/autoreport`), at most 50 events a day per device, same event and domain once
     a day.
  3. Gate: a daily aggregate table `(day, domain, code, tier, device, count)`; raw posts are not stored. Admin Problem reports card gets
     a "Most broken sites" list (last 7 days).
  4. HALL privacy line before it turns on: "Limitless sends which websites failed to load and how (no addresses beyond the site name,
     no page content), so we can fix them. You can turn this off in Settings."
- **Tests:** e2e: events batched, deduplicated, nothing sent with the switch off; gate unit: sub never stored, aggregates add up.
- **Rollback:** switch off.

## Decisions for Boss
Q5 (confirm N46 workspace counts). Decided: N20, N22, N23, N30 to N33, N36, N41.

Last verified: 2026-12-07
