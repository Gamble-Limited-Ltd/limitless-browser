# 14: Sync and cloud game saves (spec, 2026-12-07)

Area code **SY**. Decisions N18, N19, N49 (`docs/2.0/PLAN.md` section 5). Server side lives in the home gate (`~/limitless-gate`,
SQLite `DATA_DIR/gate.sqlite`, written fresh there); the VPS is not involved. All three items are part of 2.0 (N28).

## 0. Rules for every item
1. Paid only, by the ladder (MB-9): `sync` (Cardinal+), `loginSync` (Prime+), `cloudSaves` + `cloudSaveMb` (Cardinal+).
2. Data is kept per member and per profile (BF-6). Nothing is shared between members.
3. Everything is encrypted at rest with the gate's field encryption key. For bookmarks, settings and saves this keeps backups unreadable
   to anyone with only the disk; for login sync Boss chose GLL ID-keyed storage (N18), so the gate itself can decrypt it: say so in the
   privacy text, never log any of it, never show it in Lighthouse or the admin panel.
4. A plan lapse stops syncing at once; stored data is kept 30 days, then deleted (job at 03:45 Chicago). A member can delete all of it
   at any time from the account page ("Delete my synced data").
5. HALL privacy lines go live before each item turns on (drafts at the end).
6. Make sure the gate's SQLite file is in a daily backup before turn-on (check `~/homelab-ops` and the Service Inventory; add it if not).

## SY-1 Sync: bookmarks and settings
- **Status:** planned. **Likely time:** 10 to 12 h. **Tiers:** Cardinal+.
- **Rules:**
  1. What syncs: favourites (start page), bookmarks, search engine, theme choice, tab layout, workspaces (BF-4), ad block allowlist and
     custom filters, Settings switches that are not device-specific. Never: caches, history, open tabs, cookies (SY-2 is separate),
     device keys (`limitless:inst:v1`, sockets, relay choice, Data saver, game mode per host).
  2. Model: one record per key `(sub, profile, key, value_enc, updated_at, device_id)`; last writer wins per key by `updated_at` (the
     gate's clock stamps it on write; the device sends its own time only as a hint for conflicts inside one push).
  3. Push: on change, debounced 5 s, `PUT /_lb/sync` with the changed keys. Pull: at boot and every 10 minutes, `GET /_lb/sync?since=`.
  4. Limits: 1 MB per member per profile, 200 keys; over the limit the push is refused with a message on the account page.
  5. First sync on a new device: if the device has local values, ask once "Use this device's settings or your synced ones?".
- **State:** gate table `sync_items`; device key `limitless:sync:v1` `{on, lastPull}`; Settings > Sync section (on/off, last synced,
  delete my synced data).
- **Edge cases:** two devices change the same key within a second (gate time decides, the loser gets the winner on next pull); the
  member signs into a different GLL ID on the same device (sync state is per sub; local data is not pushed into the other account
  without the first-sync question).
- **Tests:** gate unit: last-writer-wins, size limit, lapse stop, 30-day delete; e2e with two browser contexts sharing a mocked gate:
  favourite added on one appears on the other after a pull.
- **Rollback:** admin setting `sync_on` off (stops reads and writes; data kept).

## SY-2 Login sync (site logins)
- **Status:** planned. **Likely time:** 10 to 14 h. **Tiers:** Prime+ (N29).
- **Rules:**
  1. Opt-in per site (N49): the site menu gets "Keep me signed in on my other devices"; the account page lists synced sites with remove.
  2. What syncs for an opted-in site: the cookies in the member's device jar for that registrable domain (from `saveCookieJar`'s store),
     except bot-check passes (`cf_clearance`, `__cf_bm`, `datadome`, `_px*`, `ak_bmsc`, `incap_ses_*`, `reese84`): those are tied to the
     device and connection and would only cause loops.
  3. Push on change of that domain's cookies (debounced 10 s); pull at boot and when the member opens that site on another device.
  4. Expired cookies are never pushed; a cookie's own expiry is kept; session cookies (no expiry) are synced but dropped by the gate
     after 7 days without a push.
  5. Limit: 50 sites, 256 KB per member per profile.
  6. Never readable through any API but the member's own `GET /_lb/sync/logins` on a signed-in session; Lighthouse and the admin panel
     show only the number of synced sites.
- **State:** gate table `sync_logins (sub, profile, domain, jar_enc, updated_at)`; device key `limitless:loginsync:v1` (domains opted in).
- **Edge cases:** a site binds its login to IP or device (it will just ask to sign in again: fine, say so in the help text); the
  member signs out of a site on one device (the cleared cookies sync, so the other devices sign out too: say so); private tabs never
  sync (BF-5).
- **Tests:** gate unit: pass cookies stripped, per-site opt-in only, limits, sub isolation; e2e two contexts: sign-in cookie for an
  opted-in fixture site appears on the second context, a non-opted site does not.
- **Rollback:** admin setting `login_sync_on` off; table can be wiped by the lapse job logic on demand.

## SY-3 Cloud game saves
- **Status:** built for 1.15.0, switches off. **Likely time:** 14 to 18 h. **Tiers:** Cardinal+; `cloudSaveMb` per member (50 / 100 / 250, lead numbers, Q5).
- **Rules:**
  1. Step 1 (map, no product change): document where a proxied site's `localStorage` and IndexedDB data actually live today (the
     runtime's storage shims, key prefixes, database names) for three fixture games and Coolmath Games; write it in this spec.
  2. Which games: hosts in `game-hosts.json` (SP-5) plus any site the member turns on with "Back up this game's progress" in the site
     menu.
  3. What is saved: that site's localStorage keys and IndexedDB databases as one snapshot (JSON for localStorage, a structured-clone
     export per object store for IndexedDB), gzip, at most 5 MB per game.
  4. When: every 5 minutes while the game tab is visible and something changed (hash of the snapshot), and when the tab is left or
     closed (best effort, `pagehide`).
  5. Restore: opening the game on a device where its local data is empty restores the newest cloud snapshot silently; if both exist and
     differ, ask once: "Use the progress from <device>, <time>, or keep this device's?".
  6. Up to 3 snapshots per game are kept (newest first) so a bad save can be rolled back from the account page.
### Step 1 result: where a proxied site's data lives (mapped 2026-12-22, fixture page in the app, Chromium)

| Where the page runs | localStorage | IndexedDB |
|---|---|---|
| Top page (blob: frame, or `/~lb/doc/` with swDoc): the app's own origin | App origin, key `_s_<site origin>_<key>` | App origin, database `_s_<site origin>_<name>` |
| Framed part of a page (data: frame, opaque origin; how many game hosts embed the game) | App memory `pageLS`, saved as `limitless:pagels:v1` = `{site origin: {key: value}}` (200 origins) | Not available at all (`open` fails), so nothing to back up |
| Private window | Memory only | Memory only |

`limitless:pagels:v1` holds nothing for top pages on https. IndexedDB opened inside a site's Worker is not prefixed and is not backed up.

Listed hosts checked directly as an anonymous visitor (names only): Coolmath `userprofile`, `cmg_lpg*`, `searchClicked`, `_gcl_ls`;
CrazyGames `_czyId`, `web2app_*`, database `firebase-heartbeat-database`; Poki `_gcl_ls`; Kahoot `app_banner`,
`__recurly__.deviceId`, `splitTool`; Gimkit nothing. No game save data appeared without playing, so **the save format of real
games is not yet checked**.

**What is never backed up or overwritten** (`app/saves.js`): localStorage keys, database stores and record keys whose name looks
like sign-in, session, account, cookie, device id or bot-check data (token, auth, session, sid, password, secret, jwt, csrf,
login, signin, userprofile, account, firebase and similar); values holding a JSON web token or a `*_token`, `password` or `jwt`
field; databases named like cache, firebase, workbox, auth, token or session (includes Unity's asset cache); analytics keys
(`_ga`, `_gcl`, `amplitude` and similar), which change on every visit. Cookies are never read. A game that keeps progress under
such a name is not backed up.

- **State:** gate table `cloud_saves (sub, profile, domain, slot, data_enc, size, hash, device_id, created_at)`; device key
  `limitless:cloudsaves:v1` (opted-in games, last hash).
- **Edge cases:** games that save to their own server (nothing to do); saves larger than 5 MB (skip with a notice); IndexedDB versions
  that change between devices (restore only when the schema version matches, else ask); quota full on the device.
- **Tests:** unit for snapshot and restore of localStorage and IndexedDB (fixture with 3 stores); e2e two contexts: progress made in one
  appears in the other; conflict prompt; size limit.
- **Rollback:** admin setting `cloud_saves_on` off.

## Privacy text drafts (for HALL, Boss approves the wording through the legal change)
- Sync: "If you turn on Sync, we store your Limitless bookmarks, favourites and settings on our server so they appear on your other
  devices. They are stored encrypted. Delete them any time from your account page; they are deleted 30 days after a paid plan ends."
- Login sync: "If you turn on 'Keep me signed in' for a site, we store that site's login cookies on our server so you stay signed in on
  your other devices. Our server can read these to deliver them to you; we never use or share them. Remove a site any time."
- Cloud saves: "On a paid plan, we store the saved progress of games on our listed game sites, and of any other site where you choose
  'Back up this game's progress', on our server so it appears on your other devices. It is stored encrypted. Delete it any time from your
  account page; it is deleted 30 days after a paid plan ends."

Last verified: 2026-12-07
