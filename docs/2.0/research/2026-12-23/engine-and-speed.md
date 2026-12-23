# Engine, speed and isolation research (2026-12-22, for the 12-23 review)

## Answer
The most important finding is not speed: **a hostile page opened in Limitless today can read the member's logins to every other site
and take over the app** (shown with a throwaway test below). Fix that first, by moving proxied pages to their own host name. That same
move is the only safe base for a service worker engine later, and may give pages their own process (unverified on ChromeOS). For
speed there is no single large jump left that is proven: the honest list is a narrow WebAssembly port of our own scanner (EN-6 port),
a batch of small main-thread fixes, and Chromebook numbers for things already built (`h3Relay`, `WISP_LEAN`, `chromeMatch`). A full
Scramjet-style rework and a server that reads pages are both a "no" today.

## Ranked
Hours are agent build hours (estimate). Gains are marked measured, sourced or estimate.

| # | Idea | What the member notices | Expected gain and why | Hours | Risk | Needs Boss |
|---|---|---|---|---|---|---|
| 1a | Stopgaps for isolation | Nothing | Stops lasting app takeover and admin reads (estimate) | 4-6 | Low | No (gate change ships as usual) |
| 1b | Pages on their own host name | Saved site data may reset once; otherwise nothing | Closes the hole. Possible off-thread page JavaScript (unverified) | 45-70 | High: touches every page | Yes: new host name, ungated static file |
| 2 | Small speed batch (list below) | Fewer freezes on heavy pages and games | 100 ms to seconds of main thread on the worst pages (estimate, from measured long tasks) | 8-12 | Low | No |
| 3 | Turn on `chromeMatch` after Chromebook run | Some Cloudflare sites open | Measured: fortnite.com from the VPS address 0/5 to 5/5 (EN-1 result) | 3 plus Boss's run | Medium: page load +42 ms (measured, VM) | Yes: turn-on |
| 4 | EN-6 port (scanner in WebAssembly) | Heavy first visits a few percent faster | Measured 1.8x first call, 2.7x warm, 4x CPU; 0.6-2.9 s upper bound on Discord, Desmos | 20-30 | Medium: two scanners to keep in step | Yes (spec says oxc) |
| 5 | Field numbers for `h3Relay`, `WISP_LEAN`, `srvRewrite` hit rate | Nothing yet | Decides what to keep. Lean path: CPU per MB -61% (measured, EN-8) | 3-5 | Low | Chromebook run |
| 6 | Service worker engine (same-origin paths) | Fewer broken apps; repeat visits could be slower | Compatibility gain (estimate); our `swDoc` was 0.1-0.4 s slower on repeats (measured) | 150-250 | Very high | Only after 1b |
| 7 | oxc / Scramjet rewriter | Nothing | Measured 1.0-1.4x: fails | - | - | No-go |
| 8 | Server ends TLS (Bare-style) | Faster first load (estimate) | See "What moving to the VPS costs" | 60+ | Privacy | Yes; recommend no |

## Isolation (finding)
### How frames are built
- `index.html:6815-6816`: the one page frame has `sandbox="allow-same-origin allow-scripts ..."`. Split view is the same (`app/main.js:19225-19227`).
- The document is a `blob:` URL made by the app (`app/main.js:12366-12385`, `14890`), so on https it has **the app's origin**. The sandbox
  gives no protection with `allow-same-origin` plus `allow-scripts`.
- Page sandbox attributes are widened to add `allow-same-origin` (`app/main.js:14735-14742`).
- The runtime itself relies on this: `const parent = window.top` (`app/main.js:8587`), `window.top.LB_*` calls, and about 76
  `frame.contentWindow/contentDocument` uses in the app.
- Nested cross-site frames are `data:` URLs with a null origin (`app/main.js:9751`). Those are walled off. Third-party **script tags** (ads,
  trackers) are not: they run in the page frame.

### Reachable (measured: real app, stubbed network, headless Chromium, 2026-12-22)
A script on a hostile page did all of these:
- Listed and read the app's `localStorage` through `window.parent`.
- Read the whole cookie jar `limitless:cookies:v1` (`app/main.js:3309`), **including cookies marked HttpOnly**.
- `fetch('https://bank.test/me')` returned the body, sent with the member's `sid` cookie for that site. The app has no
  `access-control-allow-origin` check anywhere in `app/main.js`.
- Listed the app's IndexedDB databases (`ProxyCache`, `LimitlessRewrite`, `gust_extensions`).
- Ran code in the app (`top.eval`), touched the app DOM, read `LB_relayTok`.
- Called `/_lb/me` with the member's session.
- Wrote a fake `app/main.js` entry into Cache Storage.

### Follows from code (not run)
- **Lasting takeover:** `sw.js:68-72` serves `/app/`, `/vendor/` cache first. A poisoned `lb-shell-<sha>` entry would run as the app on every
  start until the next release. A record written to `gust_extensions` would run on every proxied page.
- Passwords typed later on any site can be captured, and `pageLS` of every site (`app/main.js:3343`) read or changed.
- If the **owner** browses a hostile page: admin GET routes (member data) need only the owner session (`limitless-gate/src/admin.ts:90-108`).
  Admin writes also need the password step-up, so they are safe outside that window (but the page can draw a fake password box).

### Not reachable
- The session cookie value (`HttpOnly`, `__Host-`, `limitless-gate/src/cookies.ts:19`). It can be used, not copied.
- Other GLL apps' storage (other origins). Cross-site POSTs to them from a same-site page: not checked.
- The member's real Chrome data, the VPS, the server databases (beyond what the member's own session may call).

### Options
| Option | Verdict |
|---|---|
| Hide or freeze globals, rewrite `parent`/`top` | No. Same origin cannot be secured from inside. |
| `Origin-Agent-Cluster` | No security value: a process hint (MDN, web.dev). |
| Drop `allow-same-origin` (opaque origin) | Real wall, no DNS. But IndexedDB, Cache and cookies throw: game saves, Firebase and Discord logins need an in-memory or bridged IndexedDB. The `file://` path already shims `localStorage`. Fallback plan only. |
| **Second first-level host** (for example `limitless-view.taps-holdings.org`) | **Recommended.** Separate origin, real IndexedDB, free certificate. A second level such as `f.limitless...` is not covered by Cloudflare Universal SSL and needs a paid add-on (sourced). |
| Storage behind the check service | Does not help alone: the page can call the service as the member. Useful later for HttpOnly cookies, but the server would then hold member logins. No. |

### Design (second host)
1. **Stopgaps now (4-6 h).** (a) `sw.js` checks each cached app file against a SHA-256 list stamped at build before serving it. The worker
   script cannot be changed by a page, so this stops the lasting takeover. (b) Gate: require step-up for admin GETs too. (c) Until 1b ships,
   do not browse untrusted sites with the owner account. These do not protect cookies; nothing on the client can while origins are shared.
2. **View shell (6-8 h).** One static `frame.html` on the view host: accepts messages only from the app origin, has
   `frame-ancestors https://limitless.taps-holdings.org`, holds no data, makes the `blob:` itself from HTML sent by `postMessage` (the app's
   blob cannot be loaded cross-origin), and relays messages. The session cookie is host-only, so this file cannot use the current gate:
   serving it ungated needs Boss's OK (repo rule), or a second small cookie.
3. **Replace direct access (20-30 h).** Every `window.top.LB_*` becomes config pushed at frame build or a message; every
   `frame.contentWindow/Document` use (scroll, find, print, Lite view, themes) becomes a request to the runtime. Do this first, on the single
   origin, behind a switch: it is testable without any DNS.
4. **Treat every page message as hostile (8-12 h).** The app keeps `window -> site origin` and ignores `d.origin` for `cookieSet`, `lsSet`
   (`app/main.js:11663-11670`). `q`, `stream`, `ws` apply the site's CORS rules and send cookies only as Chrome would. Without this step
   isolation is half done: any page can still read logged-in pages of other sites.
5. **Turn on (6-10 h).** Switch, leak tests that run the script above and expect "blocked", sites suite, Chromebook memory check
   (a second process costs memory on 4 GB). One-time copy of per-site IndexedDB is not possible cheaply: say in notes that game saves stored
   by sites may reset, or copy them through the runtime on first visit (estimate +8 h).
6. Proxied sites still share the view origin with each other (IndexedDB prefixed, not walled). Per-site hosts need wildcard names: later.

## Top 4
### 1. Isolation
Above. The one item here that protects members before paid plans open. Recommend: stopgaps this week, step 3 next, host name when Boss says.

### 2. Small speed batch
All found by reading code. Gain is an estimate unless said otherwise.

| Fix | Where | Gain | Hours |
|---|---|---|---|
| Return the original string when nothing was changed, instead of `tpl.innerHTML` (today: parse, serialise, parse again for any markup with a picture) | `app/main.js:9529-9557` | Saves the serialise on every such write. Steam profile showed `innerHTML` get at 11 s on a bad run (measured, before the recursion fix) | 1-2 |
| Store rewrite cache values as `Blob`, not string, so `put` does not copy megabytes on the main thread | `app/main.js:12497`, `12519`, `12968-12974` | Measured `put` long tasks 120 to 353 ms at 4x CPU (LONGTASKS-2026-12) | 2-3 |
| `pageLS`: one key or IndexedDB row per site, not one JSON of 200 sites rewritten every 400 ms | `app/main.js:3343-3361` | Removes a repeated main-thread stringify during games that save often. Needs migration | 2-3 |
| Cookie jar: same, save only when changed, longer debounce | `app/main.js:3309-3320` | Small; helps cookie-chatty pages | 1-2 |
| `ProxyCache` size bookkeeping: the `get` before `put` clones the old record just to read its size; keep sizes in memory or a small store | `app/main.js:4201-4204` | Avoids reading a large body per write when `lbHC2()` is off (check it is off before building) | 2 |
| rwcache: brotli quality 5 to 9 (compressed once, served many times) | `deploy/rwcache/server.mjs:78` | Roughly 10% smaller cache and downloads (estimate); more CPU once per script; disk holds more | 1 |

### 3. `chromeMatch`
Built, on for the owner only. It is allowed (member's own Chrome version). Left: Chromebook boot and handshake numbers, then Boss's yes.
It is the cheapest known compatibility gain. It does not help sites that block the VPS address (Reddit: measured, same on both engines).

### 4. EN-6 port
Measured and written up in `docs/2.0/results/EN-6-spike.md`. Worth it only if the Chromebook confirms about 2x. Cap memory (222 MiB after
a 12.9 MB script, measured) and fall back above a few MB.

## The other questions
### Service worker engine (Scramjet, Ultraviolet)
- **How they work (sourced, from project pages; code not read):** a service worker on the proxy's origin intercepts real URL paths, fetches
  through a transport such as libcurl, rewrites HTML and JS, and streams the response back. Ultraviolet is archived and says Scramjet
  succeeds it (AGPL-3.0). Scramjet's newest tag seen is v3.0.0-alpha.1 (2026-12-12); npm `latest` is still 1.1.0, listed as MIT. The
  license of 2.x/3.x was **not confirmed**: read `LICENSE` at the tag before using any of it.
- **Gain:** real URLs (relative paths, referrer, `import()`, CSS `url()` caught in one place), stable script URLs for Chrome's code cache,
  streaming navigation.
- **Loss:** on our host it is the same isolation hole; a worker that Chrome stops and restarts; a port of fifteen months of page fixes in our
  runtime; `file://` mode.
- **What `swDoc` taught:** with `swDoc` and `codeCache` on, `fx-news-fresh` warm "shown" was 251 to 660 ms against 250 to 280 ms without
  (measured, `docs/releases/1.12.0.md`). **The cause was never established.** Guess (estimate): each navigation writes a new document into
  Cache and then loads it through a worker that may be cold, and each script is hashed and looked up, where `blob:` and memory cost almost
  nothing. Time the three separately before any retry.
- **Verdict:** no rework now. After isolation, the view host can carry its own worker and grow into this one piece at a time.

### Rewriter
Keep the token rewriter. `srvRewrite`/`rwcache` is live and helps only public scripts of 64 KB or more for paid plans; its real hit rate
is not measured here. A streaming server rewriter cannot work on member pages: the server never sees them.

### More work on the VPS (2 vCPU, 2 GB, 5 TB)
The VPS only sees public files. Preconnect or early hints for proxied pages: nothing to hint, TLS is in the browser. Page plus
sub-resources in one reply: needs the VPS to fetch pages (privacy), or a batched `pubLane`, which showed no clear win (2026-12-06).
Compression dictionaries: our engine has no dictionary decoding, Chrome requires same-origin dictionaries, and school Wi-Fi is 200 to
400 Mbit/s: bytes are not the limit. Higher zstd/brotli levels: only the rwcache store (above).

### Transport
HTTP/3 to sites is impossible from a web page (no UDP). `h3Relay` (WebTransport to our VPS, still carrying Wisp) is already built, off by
default: get numbers. Chrome needs a publicly trusted certificate for it (sourced) and school firewalls may block UDP (not confirmed).
**What moving to the VPS costs:** if the VPS ended TLS, it would see every full URL, page, form, password and cookie of that traffic in
plain text, and the site would see the server's TLS, not the member's. Today it sees only host names, timing and sizes.

### Speculation rules, View Transitions, tab keep, memory
- Speculation rules prerender real navigations; our pages are built from `blob:` after a JavaScript fetch, so they would not apply without
  the service worker engine (inference; not confirmed by a source). Our hover prefetch already covers the fetch part.
- View Transitions change the look, not the load time. Skip.
- Tab keep: `liveBack` (SP-7) is built and off. Measure it on the Chromebook before new work. `moveBefore` not researched.
- 4 GB: EN-9 measured only 3 to 8% from trimming; not merged, correct. Isolation adds a process; measure it.

## Dead ends
oxc rewriter (measured fail), server-read pages, compression dictionaries, early hints and speculation rules for proxied pages,
`Origin-Agent-Cluster` as security, EN-8 option B, more memory trimming, a second-level subdomain (paid certificate).

## Method and limits
Throwaway test scripts: `/tmp/claude-1000/s/835657005835/scratchpad/engine/iso.js` and `iso2.js`. Page fetching by WebFetch was blocked
in this session, so web sources are **search result summaries, not pages read**. Not run: the service worker poisoning after restart, admin
reads, anything on a real Chromebook or on production.

## Sources
- Scramjet releases: https://github.com/MercuryWorkshop/scramjet/releases/tag/v3.0.0-alpha.1 ; npm: https://www.npmjs.com/package/@mercuryworkshop/scramjet
- Ultraviolet: https://github.com/titaniumnetwork-dev/Ultraviolet
- Cloudflare Universal SSL limits: https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations
- Origin-Agent-Cluster: https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Origin-Agent-Cluster ; https://web.dev/articles/origin-agent-cluster
- Compression Dictionary Transport: https://www.rfc-editor.org/rfc/rfc9842 ; https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Compression_dictionary_transport
- WebTransport certificates: https://developer.mozilla.org/en-US/docs/Web/API/WebTransport/WebTransport
- Sandboxed iframe process isolation (developer reports only, ChromeOS unverified): https://github.com/265866/agent-browser/issues/2061
- Speculation Rules: https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API
- Our own: `docs/2.0/results/EN-1-spike.md`, `EN-6-spike.md`, `EN-8-spike.md`, `REPEAT-VISITS-2026-12-22.md`, `docs/1.3/LONGTASKS-2026-12.md`,
  `docs/releases/1.12.0.md`
