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
| Split view | works (two isolated frames tested; the Zen menu itself not clicked) |
| Reset everything | also empties what sites stored on the view hosts (tested). "Clear this site's cookies" clears cookies, as before |
| Lite view, tab sleeping, discard and restore, instant Back | works (their tests; typed text keeps a tab awake) |
| Live Back and Forward | works (its tests, bar one that fakes a playing video) |
| Video cap note, video fit, private tabs, crash auto-report | works (their tests) |
| Print | wired; the print window itself cannot be tested here |
| Human-check statistics | **partly**: full-page checks are counted; widgets inside a page are not (the app cannot read the page) |
| Inspector | **off**, says so: the app cannot read the page |
| Image lane, stream display, code cache, lane workers | **off**: each needs a service worker on the view host, which would have to serve more than one static file |

Behaviour that differs from today: cross-origin requests without CORS permission fail (workers too); frames from other
sites start signed out, and are loaded by the page rather than built in advance.

## Not done

**Back speed.** Instant Back sits near its 150 ms limit with the switch on: measured over it in some runs (164 and
210 ms), within it in the last full run. The page now goes through the view shell. Live Back avoids the rebuild where the plan has it. A kept, ready shell frame per view origin is
the likely cure (not measured).

**Old IndexedDB data.** localStorage is copied; IndexedDB is not. Members can lose offline data and game saves, and sites
that keep their sign-in there (common with some app frameworks) ask them to sign in once. The data stays on the app
origin, not deleted, so rollback brings it back. A one-time move would have the app read a site's databases and the view
shell recreate them (stores, keys, indexes, blobs) before the site first opens them: estimate one to two days with
tests, and a half-copied database is worse than an empty one, so it was not built.

## Check on a Chromebook (4 GB)

- Task Manager: memory and process count with 5 to 10 tabs, against today.
- First visit to a new site: each site is a new host name (new name lookup, and the shell fetched again, about 3 KB).
- A school or work network that allows only `limitless.taps-holdings.org` would block the view names: pages stay blank.
- Sign-ins (Microsoft, Discord), a game with saves, video full screen, a PDF, print, Back and Forward, split view,
  Reset everything.

## Real sites to try first

A suggestion, chosen for different behaviour: Google and DuckDuckGo search, Wikipedia, YouTube, Twitch, Reddit,
Discord, a Microsoft sign-in, a news site with many ads, a site behind a Cloudflare check, a browser game that saves.
