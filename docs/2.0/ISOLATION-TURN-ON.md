# Turning on isolation (`features.isolate`)

Built on branch `item/116-isolation`. The switch is off and no view host exists yet. Nothing here has run against
production, nginx, Cloudflare or a Chromebook: everything "tested" below means the local browser tests.

## What it protects, in plain words

**Before (today):** a site you open in Limitless runs on Limitless's own address. A hostile site could read your other
sites' saved data and cookies, reach the app itself, and use your Limitless sign-in.

**After:** sites run on a separate address. They cannot touch the app, and what a page asks the app to do is checked
against the site the app knows it is, with the same cross-site rules Chrome uses.

## The choice Boss approves

| | One view host | A host per site (recommended) |
|---|---|---|
| Address | `limitless-view.taps-holdings.org` | `v-<12 random characters>.taps-holdings.org` |
| Setup | one DNS name, one tunnel hostname | wildcard DNS and wildcard tunnel hostname |
| App protected from sites | yes | yes |
| Sites protected from each other | **no**: a site can reach another open in split view or a popup, read it and act as it; storage is shared | yes (tested: frames, storage, IndexedDB, BroadcastChannel, window names) |
| Frames from another site inside a page | walled off | walled off |

With one host, sites are not protected from each other, so it is not worth turning on for members that way.

**Per-site names.** The label is random, made on the member's device and kept there (`limitless:isolabels:v1`), so a
log line does not say which site it was. The cost: that list is the only record of which host holds
which site's storage. If it is lost, a site starts with an empty host and the old storage is orphaned until the browser
clears it. The list itself names visited sites on the device; "Reset everything" removes it, clearing history does not.
Sites of one domain (`a.example.com`, `example.com`) share a host, using a short suffix list, not the full public one.

## What it still does not protect

Both choices keep the view hosts under `taps-holdings.org`, so a browser treats them as the **same site** as our apps.
A hostile page can therefore:

- set cookies for `.taps-holdings.org`, which every company app then receives (enough of them can break those apps);
- read any company cookie that is set for the whole domain and is not HttpOnly (searched our apps' code on 2026-12-23: none
  sets one);
- send requests to company apps that carry their `SameSite=Lax` cookies. The Limitless session cookie is `__Host-`
  (it cannot be overwritten) and its sign-in routes check `Origin`. **Check every other app on the domain checks
  `Origin` on anything that changes data.**

This is already true today, and today is worse. Only a separate domain for the view hosts closes it (new spending or a
new domain: not part of this).

Separate hosts are walls made by the browser, not separate processes: Chrome is expected to run `taps-holdings.org`
names in one process, so this does not defend against processor-level (Spectre) attacks.

## Host setup (Boss said yes to the setup on 2026-12-23; the switch itself still waits for Boss)

1. **DNS and tunnel: nothing to do.** `*.taps-holdings.org` already exists and leads to Wayfinder's edge (kept last by
   `gll-wayfinder-wildcard.timer`). Never add a second wildcard: it would take over personal and game links.
2. **Wayfinder edge** (`~/wayfinder/src/routes/edge.mjs`, `viewHost`): names of exactly `v-` plus 12 characters `[a-z2-7]`
   go to the Limitless web container, one path only, without cookies or sign-in headers. Live since 2026-12-23 10:11 AM.
3. **nginx** (`deploy/web/nginx.conf`), a second server block (release 1.14.3; `deploy.sh` checks it inside and from the public address):

```nginx
server {
  listen 80;
  # per site; for one host use: server_name limitless-view.taps-holdings.org;
  server_name "~^v-[a-z2-7]{12}\.taps-holdings\.org$";
  server_tokens off;
  access_log off;
  root /usr/share/nginx/html;

  location = /view/frame.html {
    types { }
    default_type "text/html; charset=utf-8";
    add_header Content-Security-Policy "frame-ancestors https://limitless.taps-holdings.org" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Cache-Control "public, max-age=3600" always;
    add_header Referrer-Policy "no-referrer" always;
  }
  location / { return 404; }
}
```

No sign-in, no cookies. `Content-Security-Policy` must hold **only** `frame-ancestors`: every proxied page inherits it.
No `Permissions-Policy`, no `Cross-Origin-Embedder-Policy` or `-Opener-Policy`.

4. **Build:** `LB_FEATURE_ISOLATE=true` and
   `LB_VIEW_ORIGIN='https://v-{site}.taps-holdings.org'` (or the single host; that is the default).
   `LB_APP_ORIGIN` must be the address members use, or the view page ignores the app and every page stays blank.

## Order

1. Choice made: a host per site (Boss approved the catch-all setup on 2026-12-23).
2. Host setup 1 to 3, switch still off. Check `https://<a view name>/view/frame.html` answers with those headers and any
   other path is 404.
3. Build with the switch on, on a test address first if there is one; try the Chromebook list below.
4. Release. Watch `window.LB_refused` (refusals by kind, also printed in the console) in the sites suite.

**Rollback:** build with `LB_FEATURE_ISOLATE=false` and deploy; the hosts can stay. Sites see the data they had before
the switch; what they saved while it was on is not shown to them, and stays on the view hosts until the browser's own
site data is cleared.

## With the switch on: what works

| Feature | State |
|---|---|
| Pages, scripts, sign-in popups, downloads, save page | works (tested) |
| PDF and file viewers | works (tested: PDF draws, icons load) |
| Find in page, tab mute, audio icon | works (find and mute tested; icon not) |
| Split view | works (Zen preview and BF-3 `splitView`, tested; the Zen menu itself not clicked). Do not turn `splitView` on before a host per site |
| Reset everything | also empties what sites stored on the view hosts (tested). "Clear this site's cookies" clears cookies, as before |
| Lite view, tab sleeping, discard and restore, instant Back | works (their tests; typed text keeps a tab awake) |
| Live Back and Forward | works (its tests, bar one that fakes a playing video) |
| Video cap note, video fit, private tabs, crash auto-report | works (their tests) |
| Print | wired; the print window itself cannot be tested here |
| Human-check statistics | **partly**: full-page checks are counted; widgets inside a page are not (the app cannot read the page) |
| Inspector | **off**, says so: the app cannot read the page |
| Page streaming, faster images (image lane, cookie form) | works since 2026-12-29 (tested locally: `isolate-stream.spec.js`, `imglane.spec.js`). Not tried yet: the real relay cookie from a real `v-` host |
| Code cache, service worker documents (`swDoc`), lane workers | **off**: each needs a service worker on the view host, which would have to serve more than one static file. The first two are off for members today anyway |

Behaviour that differs from today: cross-origin requests without CORS permission fail (workers too); frames from other
sites start signed out, keep their own localStorage per surrounding site (as Chrome does), and are loaded by the page rather
than built in advance. Games on `game-hosts.json` keep one store wherever they are framed, with the progress they had; a framed
game that is not listed starts empty once.

## Not done

**First-visit cost (measured 2026-12-29).** Same build, switch off against on, two bench pages, 7 to 9 pairs, busy machine by day. Median `load` in ms:

| Page | Before the early shell | Early shell | Early shell, page request first |
|---|---|---|---|
| News, first visit | 2745 to 3013 | 2751 to 3247 | 2755 to 3357 |
| News, repeat | 1452 to 1786 | 1494 to 1610 | 1483 to 1508 |
| Article, first visit | 1218 to 1642 | 1310 to 1660 | 1263 to 1608 |
| Article, repeat | 1005 to 1151 | 928 to 1012 | 978 to 1149 |

The speed gate says FAIL in all three runs (1, 2 and 3 rows). Judge by `load`: `shown` is marked early on the isolated side for pages that
are not streamed. The early shell (opening the site's shell while the page is still being fetched) was TAKEN OUT the same day: no gain on first visits, a small one on the news
repeat only, and it broke five tests that pass without it (page read as loaded before it was in, a form after an address change, the saves question
while a game has the keyboard). Kept on branch `item/116-shell`. So the first number column is what the batch does now. Cause found 2026-12-30, see below.

**Night run, 2026-12-30 1:00 to 2:54 AM (1.15.0 against itself, switch off against on, seven bench pages, one at a time).** Median `load` in ms:

| Page | Pairs | First visit | Repeat visit |
|---|---|---|---|
| News | 7 | 2806 to 3596 | 1421 to 1718 |
| News, fresh | 9 | 2790 to 3355 | 1308 to 1588 |
| App | 9 | 3205 to 3774 | 1244 to 1749 |
| Slow site | 4 | 3315 to 3227 | 942 to 1214 |
| Article | 9 | 1308 to 1648 | 1013 to 1128 |
| Grid | 4 | 1449 to 1898 | 920 to 1211 |
| Frames | 7 | 3114 to 3368 | 2465 to 2709 |

The gate says FAIL: 12 pass, 7 fail, 13 undecided of 32 rows. All 7 fails are `load` rows. Start of the app: first start passes, a repeat start is undecided (3241 to 3472 ms).
The machine was NOT quiet: load averaged 19 on 16 cores (another session's film render), 32 of 55 pairs were flagged noisy. The two sides of a pair
run back to back, so the comparison holds: 43 of 49 pairs were slower with the switch on, on first and on repeat visits. Split by machine load at the
start of the pair (matched up afterwards from the queue order), the middle difference is:

| Machine load | Pairs | First visit | Repeat visit |
|---|---|---|---|
| Up to 16 | 26 | +322 ms (12%) | +281 ms (24%) |
| Over 16 | 23 | +386 ms (24%) | +356 ms (27%) |
| Under 8 (part of the first row) | 7 | +356 ms (13%) | +236 ms (19%) |

So the cost is real, about 0.3 s a page, and not caused by the busy machine. Exact ms per page are rough.

**Back speed.** Instant Back is about twice as slow with the switch on and often over its 150 ms limit. Night run 2026-12-30, 18 runs each, machine
load 6 to 16: off 45 to 76 ms (middle 63), 0 over the limit; on 103 to 204 ms (middle 133), 8 of 18 over. By day 2026-12-29: 4 of 8 over (153 to 203).
The page goes through the view shell. Live Back avoids the rebuild where the plan has it. A kept, ready shell was tried 2026-12-29 and taken out
(see above). The Back test fails its limit with the switch on: fix the speed before the turn-on, or Boss accepts a higher limit.

**Cause and fix, 2026-12-30 (branch `item/117-wall`).** The app did three things one after another before a page could load on its host: collect the page's parts
one by one, read the finished page again to learn which site it is, and only then open the site's host. Now the parts are collected together, the
site is known when the page is made, and the host opens at once while the parts are collected (not for a site whose old IndexedDB data still has to
move). Day run after the fix, same seven pages, same way of counting (middle of the pair by pair differences in `load`):

| | Pairs | First visit | Repeat visit | Pairs slower with the switch on (first, repeat) |
|---|---|---|---|---|
| Before (night run) | 49 | +356 ms | +342 ms | 43, 43 |
| After | 55 | +126 ms | +88 ms | 33, 33 |

Per page after the fix, first and repeat: News +495, -74; News fresh +205, -207; App -113, +298; Slow site -127, +139; Article +202, +104; Grid +99, +90;
Frames +92, -236. The gate still says FAIL, for one row (App, repeat visit: 9 of 9 pairs slower); 17 pass, 14 undecided. Load averaged 22 on 16 cores, so
single pages are rough. **Two things changed between the runs:** the fix, and the bench now gives app and view hosts one site (`app.lb.localhost`,
`v-*.lb.localhost`), as in prod. On the new addresses alone, article page, 3 runs: 787 to 686 ms first, 701 to 582 ms repeat from page ready to loaded, so
the fix does part of it by itself. The browser started no extra renderer processes for either address pair.

**Back is not fixed.** Same day, new addresses, with the fix: about 190 ms against 78 with the switch off, on a 4x slowed processor about 640 against 318.
What is left is opening the host's shell and writing the page into it. Live Back keeps the last pages (Ordinal 1, Cardinal 2, Prime 3), so this is for
steps further back than that. For Boss to accept or not at the turn-on.

**Full tests with the switch on, `6e7a9dd` + docs:** 1172 passed, 79 failed, 12 skipped. All 79 are on the lists below; nothing new.
**With the switch off** (what members have), same code: 1253 passed, 0 failed, 10 skipped.

## Old IndexedDB data

Copied, once per site and profile, before the site's first document is shown on its view host
(localStorage is copied too). Stores, keys, indexes, autoIncrement and records (files, dates, typed arrays, maps) go with
it. The old data on the app origin is never changed or deleted, so rollback brings it back.
- All or nothing per site: on an error the copies made in that try are removed, the site opens empty, and the next visit
  tries again (3 tries). **A site that has made a database of the same name meanwhile keeps its own**: the old one of that
  name is then not copied, because an existing database is never overwritten.
- Over 50 MB or 5 seconds for one site: skipped for good, the site starts empty.
- Not copied: a database a page's worker opened without the page prefix (only where there is one profile), since it cannot
  be told which site it was. A frame from another site than its page gets none of its own site's storage under isolation, so a
  game inside such a frame still starts empty (read from the code, not tried).
- The autoIncrement counter continues after the highest key copied, not after deleted higher ones.
- A record that cannot be structured-cloned across origins fails its whole database, and so the site's try.
- "Success" is remembered in `limitless:idbmoved:v1` (per view host and site).

## Check on a Chromebook (4 GB)

- Task Manager: memory and process count with 5 to 10 tabs, against today.
- First visit to a new site: each site is a new host name (new name lookup, and the shell fetched again, about 3 KB).
- A school or work network that allows only `limitless.taps-holdings.org` would block the view names: pages stay blank.
- Sign-ins (Microsoft, Discord), a game with saves, video full screen, a PDF, print, Back and Forward, split view,
  Reset everything.

## Real sites to try first

A suggestion, chosen for different behaviour: Google and DuckDuckGo search, Wikipedia, YouTube, Twitch, Reddit,
Discord, a Microsoft sign-in, a news site with many ads, a site behind a Cloudflare check, a browser game that saves.

## Full test with the switch on (2026-12-23, `e0c8e13`, host per site)

1158 passed, 77 failed, 12 skipped. By cause, read from the failing line and the app code, not each fixed and rerun:
- **Off by design:** streamDoc (19), swDoc (14), image lane (10), codeCache (3), most of directloads. streamDoc and the image lane were off then; both work behind the wall since 2026-12-29, and their old specs still fail with the switch forced on because they read the page through `contentDocument` or expect the token form.
- **Cross-origin without CORS is refused, as in Chrome:** framenet (3), pagegaps1142 (1): the stubs send no CORS header.
- **The test reads the page through `contentDocument`, looks for a `blob:` frame, or fakes state the page now reports itself:** adblock-allow-site, cl11 (2), fetchcore (2), savings, swguard, two-windows (2), s3-sleep and sp10-bf7 (value set by script, not typed), sp7-liveback (faked video), ui-video, bf6-profiles (2), bx1-solvable (2), cl6a, sy3-saves:307.
- **Real, small:** widget checks are not counted (health-reports, 2; listed above); the speed test cannot tell a check page from a site (ms2-bench-real), so its times are wrong for those.
- **Timing under load:** cl10-chunktasks.
- **Not proven with the switch on:** a cloud restore cut off half way (sy3-saves:307 breaks the app's own store, which is not where the data goes now).

## Full test again (2026-12-29)

- **Switch off** (what members have; run on `91ac595`): 1252 passed, 1 failed, 10 skipped. The one was the Add favourite window pulling the cursor out of the name
  box; fixed. Since then `app/main.js` changed only by that fix, the early shell coming out and the Back fix; their own tests rerun, not the whole suite.
- **Switch on** (`c9b93f3`): 1167 passed, 82 failed, 12 skipped. Same causes as the list above, plus:
  - image lane 12 (10 before): old specs that expect the token form or read `contentDocument`.
  - compat (159, 184), s3-css (9, 131): read the page right at `shown`, which comes a moment early here. Repeated 4 times each: 15 of 16 passed.
- **Found and fixed:** Back could return to the top when the member scrolled and left in the same instant (the position comes by message, after it was
  saved). Test in `isolate-stream.spec.js`.
