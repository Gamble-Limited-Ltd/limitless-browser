# 1.15.0: turning on workspaces and cloud game saves

Both ship switched off. Nothing below is approved yet.

## Boss approves before cloud game saves
1. The HALL privacy lines below, published first.
2. Who gets it: Cardinal and up, 50 / 100 / 250 MB per member (lead numbers in the gate's plan table).
3. "Backup on/off" on the account page is per device. A second device with a cloud save carries on backing up unless it is
   turned off there too. Deleting a site's saves stops the other devices.
4. A look on a real device with two or three real listed games: their save format has not been checked (spec 14, step 1),
   including whether the question appears at a sensible moment.

## Boss approves before workspaces
1. The workspaces privacy line below, published first.
2. Saved workspace limits: free 1, Cardinal 5, Prime 10, Executive unlimited.
3. Memory and feel of switching on the Chromebook (estimate: not measured).

## HALL privacy lines (draft)
- Workspaces in Sync: "If you turn on Sync and also tick 'Sync workspaces', we store your workspace names and the titles and
  addresses of the tabs in them, open tabs included, on our server so they appear on your other devices. They are stored
  encrypted with a key our server holds. 'Delete my synced data' in Settings removes them at once; otherwise they are
  deleted 30 days after a paid plan ends."
- Cloud game saves: "If you say yes for a site, we store that site's saved game data from your browser on our server so you
  can continue on another device. We leave out cookies and anything that looks like a sign-in. The save itself is stored
  encrypted with a key our server holds. The site's name, the time, the size and the type of device are stored unencrypted.
  We keep up to 3 saves per site. Delete them any time from your account page; they are deleted 30 days after a paid plan
  ends. Copies in our backups last until those backups expire, as our Privacy Policy states."

Backups checked 2026-12-23: home keeps the newest 14 copies of the gate database; offsite copies follow the general policy (up to about seven months, `privacy.md`). No number in the line, so it stays true.
The sign-in filter goes by names and value shapes, so it is not a guarantee: do not promise more than "looks like".

## Settings and order
1. Publish the privacy lines on HALL.
2. Confirm `gate.sqlite` is in the daily backup (spec 14 rule 6).
3. Deploy the gate (home and VPS relay, `CLAUDE.md` "Relay in step"): it carries the save routes and the slot rule.
4. Deploy the app with both switches off.
5. Workspaces: build with `LB_FEATURE_WORKSPACES=true`. No gate setting (the live gate already accepts the `workspaces` key).
6. Saves: build with `LB_FEATURE_CLOUDSAVES=true`, then turn on the gate's `cloudSaves` admin setting (`cloud_saves_on`).
   The site menu entry also needs `screens2` (on since 1.13.0).
- Off again: gate setting `cloudSaves` off (data kept), or rebuild with the switch false.

## For page isolation (branch item/116-isolation), not built
When site storage moves to another origin, these read or write it directly in `app/saves.js` and must go through the page
runtime instead:
- `capture()`: `Object.keys(localStorage)` / `getItem` for `_s_<origin>_` keys; `indexedDB.databases()` and `readDb()`.
- `write()` / `writeDb()`: `localStorage.setItem/removeItem`, `indexedDB.open/deleteDatabase` for `_s_<origin>_<name>`.
- `clash()`: `indexedDB.databases()` and `openDb()`.
- The framed-page mirror (`env.pageLS` / `env.writePageLS`, key `limitless:pagels:v1`) is the app's own storage; check where
  isolation leaves it.
The `_s_` key format is in the capture filter, `write()` and `clash()`. The app's own state (`limitless:cloudsaves:v1`) stays.
