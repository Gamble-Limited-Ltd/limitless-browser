# Limitless research: speed, plans and selling (2026-11-28)

Research only: nothing was built, deployed or measured for this report (Boss: "existing data only"). Lead: Opus (xhigh). Helpers: six
Sonnet surveys at medium effort. Their full reports, with every source, are in `docs/1.3/research/2026-11-28/`:
`survey-time.md` (where load time goes), `survey-server.md` (VPS and relay, read-only checks over ssh), `survey-tiers.md` (plans in
code vs docs vs public), `survey-web.md` (outside research), `survey-public-share.md` (how much of a heavy page is public files),
`survey-libcurl-build.md` (our own network engine build). Prod at the time: 1.2.12 (`9a36a90`).

Status words used below: **M** measured (with source), **E** estimate (reasoning given), **V** verified from a primary source.
All speed gains are estimates for a **4-core Chromebook** (Boss's pick) on decent school Wi-Fi, unless marked otherwise.

---

## 0. The short version (for Boss)

**What's slow and why.** First visits to heavy sites (Steam, Discord, Kahoot, Classroom) are where Limitless loses most. Three causes
add up, and none of them is the VPS: it is nearly idle (0.45% CPU, 0.6% of the month's transfer used in 14 days, M).
1. **The Chromebook's main thread does the network work.** The network engine (encryption, decoding, HTTP/2) runs on the same thread as
   the page itself. The worker prototype cut main-thread time from 1,783 ms to 94 ms for 70 requests (M). Heavy pages make 150 to
   1,350 requests.
2. **Every new website costs a slow handshake on the Chromebook.** About 1.5 to 2 s per new connection on the Chromebook profile (M).
   A likely reason: the network engine re-reads its full list of about 118 trusted certificates for every connection (V, curl docs).
3. **Heavy pages wait in line.** At most 24 requests run at once; Steam had 148 waiting, 9.7 s each on average (M). Paid speed caps
   allow almost no burst (Cardinal's bucket holds under half a megabyte), and the VPS web server talks HTTP/1.1 only, which limits the
   faster-images lane to 6 downloads at a time.

**The best single improvement: the "native lane".** Let the VPS fetch the public files of a page (images, scripts, styles, fonts; about
70% of a heavy page's bytes, 85 to 95% on Steam, Kahoot, Gimkit and Desmos, E) and hand them to Chrome so Chrome loads them with its own
fast code: native encryption, one connection for everything, its own cache, and a cache on the VPS shared by every member. It removes
all three causes at once for the bulk of the page, and it is a server feature, so it is the natural paid perk. Half of it already
exists (the faster-images lane is built and running on the VPS, just switched off for members).

**Estimated result** (paid, heavy sites, first visit, 4-core Chromebook, E):
| Step | What | Heavy-site load time vs today |
|---|---|---|
| A. Quick wins (about 1 to 2 weeks of small releases) | HTTP/2 on the VPS, faster images on by default for paid, page bursts in the speed caps, fix the per-school-address connection limits | 25 to 40% faster on image-heavy sites, 10 to 20% elsewhere |
| B. Native lane + network off the main thread | Public files through the VPS with stable addresses; network engine in a background worker for paid too | 45 to 65% faster than today |
| C. Server-rewritten scripts + prewarm | The VPS prepares big scripts once for everyone; Executive favourites kept warm | 55 to 75% faster than today; repeat visits close to native |

If heavy sites sit at about 3 to 5x native today (E: no native column exists for the official sites yet), step C lands around 1.2 to 2x,
which is the Prime target (1.5x). Executive favourites can beat native on a first visit of the day, because the VPS already holds them.
**None of these numbers can go in an ad until they are measured** (section 11).

**Plans.** Build the ladder on server features (Boss's pick): Cardinal = our relay, faster images and the public file lane; Prime =
plus scripts prepared on the VPS for any site and bigger bursts; Executive = plus prewarmed favourites, a real Load Now and first place
in line. Keep $15 / $25 / $50. Add a half-year option ($10 Cardinal, $15 Prime). Make the friend deal time instead of cash (both get a
free month) because $5 off both costs $10 of a $15 sale.

**Selling.** Lead with measured speed. In the app: a slow-load nudge for free users (rate-limited), trial prompts, and a weekly speed
receipt for members, all worked out on the device. On HALL: a measured table per plan. First fix what is public and stale (HALL's plan
numbers, the What's new page that stops at 1.2.0).

**Problems found along the way** (section 3): the planned Cloudflare edge breaks Cloudflare's terms, the server-rewrite design would put
open-source code inside the closed gate, and the per-address connection limits will refuse members when several classmates use one
school connection.

**What I need from you** is a decision round (section 12.4). I'll run it as questions when you're ready.

---

## 1. What Boss asked, and the answers (four rounds, 2026-11-28)

Ask: research every way to make Limitless faster (small things to total restructures, with estimates and reasons), what each plan should
get, how to advertise; what is on the current list; questions first, then the plan and documentation.

| Round | Question | Boss's answer |
|---|---|---|
| 1 | Goal that decides ties | **Paid speed first** |
| 1 | Where it feels slowest | **First visits and heavy sites**; opening Limitless is not an issue; look at more things too |
| 1 | How big a change | **Anything, ranked** |
| 1 | Spending | **Paid plans can fund it**: $0 now, show "once sales cover it" options with numbers |
| 2 | Buyers | **Friends and classmates** |
| 2 | Ad places | **Inside Limitless, HALL pricing page**, maybe the friend deal (unsure) |
| 2 | Pitch | **Speed, with numbers** |
| 2 | Plan changes | **Everything open**; prices stay within about $5 to $10 and round for cash ($10 or $15, not $12) |
| 3 | Deep dives | **What I believe is the best improvement**, deepest |
| 3 | Device | **4-core Chromebook** |
| 3 | Measuring during research | **No, existing data only** |
| 3 | Tier ladder | **Server features** per tier |
| 4 | In-app ads | **Slow-load nudge (free), trial prompts, speed receipt (members)**; no demo clip |
| 4 | Speed caps | **Rethink how they work**, not just the numbers |
| 4 | Plan length | **Look at a school-term option** |
| 4 | Report | **Repo doc + vault note** |

---

## 2. Where the time goes today

### 2.1 The path of one request
Chromebook tab -> app (main thread: queue, libcurl.js in WASM does TLS, HTTP/2, brotli) -> WebSocket (WISP) to
`relay.taps-holdings.org` in Buffalo NY (DNS only, not through Cloudflare) -> nginx -> relay gate (Node, counts and caps every frame)
-> epoxy-server (Rust) -> the site. TLS ends in the Chromebook, so the VPS carries ciphertext and cannot cache or reuse anything on this
path (survey-server section 2). The proxied page itself runs in a `blob:` iframe of the app's origin, so **the page's own JavaScript runs
on the same main thread as the app and libcurl**.

### 2.2 The numbers that exist (M)
| What | Number | Source |
|---|---|---|
| x native, 8 public pages (not the official list), cb-low/cb-mid, n=3 | cold shown 1.8 to 3.8x (median about 2.5x), cold load about 3.5x, warm load 2.1 to 5.1x | `~/gll-planning/reports/limitless-speed/x-native-2026-11-26.md` |
| Official sites, Limitless only (no native column), 2026-11-19 clean run | Reddit 2.1 s, Desmos 8.2 s, Quizlet 8.7 s, Classroom 8.8 s, Kahoot 23.6 s shown; Discord timed out | survey-time section 1 |
| Later profile runs | Steam 9.5 to 14.8 s, Discord 21 to 41 s, Kahoot 26 to 33 s shown | survey-time section 1, CL-11 row |
| First byte of a page, cold | 1,035 ms vs 252 ms native | `docs/1.0/BASELINE.md` |
| Per new connection on the profile | about 1.5 to 2 s (WISP open + TLS in WASM + RTT, not split) | SPEED-AUDIT 2c, PROFILE-RESULTS cause 4 |
| libcurl on the main thread | 1.5 to 5.6 s of main-thread time per page; worker prototype 1,783 ms -> 94 ms for 70 requests at 4x CPU | PROFILE-RESULTS; `docs/1.2/SWCURL-DESIGN.md` 1 |
| Queue | 24 requests at once, 6 per host; Steam 148 queued, 9.7 s average wait; Kahoot once 1,373 deep | `app/main.js:2922`, `runQueue` 5845; CL-11 row |
| Reddit images | median 5.8 s per image from dispatch to body with an empty queue | PROFILE-RESULTS |
| Page sizes | Steam app/730 306 requests 21.9 MB (75% images); Classroom 207 / 12.2 MB; Quizlet 132 to 244 / 8 to 10 MB; Desmos 16 / 5.9 MB (one 5.3 MB script); Kahoot create 1,351 / 17.4 MB before the font fix | survey-public-share section 2 |
| VPS | idle: load 0.01, relay 0.00% CPU, gate 0.45%, 1.3 GB RAM free; 30 GB moved in 14 days (0.6% of 5 TB) | survey-server section 1 |
| RTT home VM -> VPS | 47 ms (ping), relay TLS ready in 110 to 146 ms | survey-server section 2 |

### 2.3 What that means (E, my reading)
- **Network latency is not the main cost.** A new site through the relay needs about 2 round trips (TLS 1.3 + the request), roughly
  100 to 150 ms of wire time. The measured 1.5 to 2 s per connection is mostly **CPU on the main thread**: TLS in WASM, a CA bundle
  re-parsed per connection (section 8), decoding, plus the page's own scripts competing for the same thread. The Reddit image number
  (5.8 s each with nothing queued) only makes sense if the thread that should read the answer is busy.
- **Heavy pages multiply it.** About 25 ms of main-thread time per request at 4x CPU (1,783 ms / 70) means about 4 to 6 s for Steam's
  150 to 250 requests and far more for Kahoot. Native Chrome does this work in a separate network process.
- **The caps bite on heavy pages.** The relay's speed bucket holds `max(256 KiB, rate x 0.25 s)` (`limitless-gate/src/bandwidth.ts:14-21`):
  469 KB for Cardinal at 15 Mbit/s, 938 KB for Prime, 2.5 MB for Executive. Moving 6 MB takes at least 3.2 s on Cardinal, 1.6 s on Prime,
  0.6 s on Executive; Steam's 21.9 MB app page would take 11.7 s on Cardinal if it all went over the relay.
- **The tests hide the caps.** The Chromebook profile is 10/5 Mbit/s, below every paid cap, and it cannot slow Workers down. So the gate
  never shows the cap effect and overstates Worker gains. A real school Chromebook run (MS-2) and a faster-network profile (MS-11, new)
  are needed before trusting either.
- **Warm visits are relatively the worst** (2.1 to 5.1x on load): native has the HTTP cache and V8's code cache; our scripts come from new
  `blob:` URLs every time, which Chrome most likely does not code-cache (`docs/1.3/research/speed-2026-11-19.md` section 3).

### 2.4 Data gaps (blocking honest numbers)
No native column for 9 of the 10 official sites; no real-VPS run (`lbtest`); no school-Chromebook run; no split of the connection cost; no
per-request log (host, type, bytes, cookies, cacheability); MS-8 field samples collected since 1.2.10 but not summarised; the VPS port speed
is unknown (`TOTAL_UPLINK_MBPS=300` is a placeholder).

---

## 3. Problems found (fix or decide, independent of new work)

| # | Problem | Why it matters | Fix | Size |
|---|---|---|---|---|
| P1 | **VPS nginx is HTTP/1.1 only** (`deploy/relay-vps/site.conf.template:12`, comment says "on purpose: browsers open WebSockets over h1") | Chrome allows 6 connections per host on HTTP/1.1, so the image lane (and any later lane) can fetch only 6 files at a time. The comment's reason does not hold: with `http2 on`, browsers still open WebSockets on their own HTTP/1.1 connection, because nginx never offers WebSockets over HTTP/2 (RFC 8441). | `http2 on;` in the relay server block; test that WISP still upgrades | 1 h with a test (E) |
| P2 | **Per-address connection limits vs school NAT**: `limit_conn perip 64` on `/wisp/`, `32` on `/i/` | Classmates at one school share one public address. Each paid window can hold up to 8 relay sockets (gate cap), so about 8 members at once fill 64 and the next sockets are refused. With HTTP/2 each image request counts as a connection, so 32 would cap the whole school's images. | Raise to about 512 / 256 and keep the per-member limits in the gate as the real limit; keep a per-address rate limit for abuse | 0.5 h (E) |
| P3 | **SV-11 (Cloudflare edge for the lanes) conflicts with Cloudflare's terms.** Self-Serve Subscription Agreement (updated 2025-09-12) 2.2.1(j): you may not "use the Services to provide a virtual private network or other similar proxy services" (V, https://www.cloudflare.com/terms/) | A lane that serves proxied files to members is a proxy service by any plain reading; risk is losing the Cloudflare account that also fronts the other GLL sites | Drop SV-11. Keep all relay and lane traffic DNS-only (grey), as WISP already is | 0 (E) |
| P4 | **SV-4 design puts AGPL code in the proprietary gate.** The design runs the shared `app/rewriter.js` inside the gate image as `GATE_MODE=rw` (`docs/1.3/research/server-rewrite-design-2026-11-18.md` lines 43, 49, 118). `limitless-gate/CLAUDE.md`: "Never copy code from ~/Browser (AGPL)" | Licence breach of our own rule; the gate is closed source | Build `rwcache` as its own small AGPL service from this repo (`deploy/relay-vps/rwcache/`), with its own copy of the token check written fresh or a thin auth call to the gate | design change, no extra hours (E) |
| P5 | **Paid speed bucket holds 0.25 s** of the rate (P1-sized pages pay the full cap) | Slows every heavy first visit on Cardinal and Prime (section 2.3) | Page-burst model, section 7 | 3 to 4 h |
| P6 | **Image lane is opt-in and off by default** (`limitless:imglane:v1`) | Almost no member will find the switch, so almost nobody gets the biggest built-but-unused speed feature. The HALL privacy line is already live (2026-11-27) | On by default for paid, switch to turn it off | 1 h + the planned lbtest check |
| P7 | **CL-8 (libcurl in a Worker) skips our own relay**: slice 1 works only for public relays (`lbWorkerSession` returns null for `LB_OUR_WISP`) | Paid members, the ones the goal is about, get none of it | Slices 2 to 5 (section 6) | 18 h (plan) |
| P8 | **Load Now does nothing in practice**: it doubles the fair-share weight for 60 s, but fair share only acts when total demand passes 300 Mbit/s, which never happens at today's load | Executive's headline exclusive is hollow | Redesign (section 9.3) | 3 to 4 h |
| P9 | **Lane bytes are not counted per member**: the image lane keeps aggregate counters only | With more lanes, weekly caps stop meaning much; also no data for the speed receipt | Count lane bytes per opaque member id (aggregate per day, like relay usage); decide whether VPS cache hits count (G3 said no) | 2 h |
| P10 | **Public copy is stale**: HALL plans page says Cardinal "about 20 GB a week", Prime "about 100 GB a month", files 25 MB / 500 MB (code: 10 / 20 GB a week, 100 MB / 1 GB); `CHANGELOG.md` stops at 1.2.0 (members never saw 1.2.1 to 1.2.12); its 1.2.0 line says YouTube loads "far faster" while YouTube is blocked; `package.json` says 1.2.0 | Members were never told about the speed work; a buyer could be promised more than the plan gives | One What's new catch-up entry, HALL numbers from the gate catalog | 1 to 2 h |
| P11 | **Doc drift**: spec 04 lists SV-9 (BBR, fq, buffers, unbound tuning) as planned, but it is live on the VPS since 2026-11-16 (survey-server 1); master plan section 3 says prod is 1.2.11 with 1.2.12 prepared (1.2.12 is live); old plan docs (`docs/1.0/PAID-TIERS-PLAN.md` s2/s11, `docs/1.0/MEMBERSHIP.md` s5: Prime $35, monthly caps) are not marked superseded | Future sessions plan from stale facts | Status lines and "superseded by SPEED-NEXT K2/K3" markers | 0.5 h |
| P12 | **Oracle Chicago as a second relay** (suggested by the server survey) is not allowed for paid traffic: Oracle's terms here are internal use only (memory, 2026-11-14) | Avoids a wrong turn | Any second relay must be a paid VPS (section 9.2) | 0 |

---

## 4. The current list (what already exists)

From `docs/1.2/SPEED-NEXT.md` (ledger) and the specs, as of 2026-11-28:
- **Live and on:** meriyah parser (CL-1), 6 sockets for paid (CL-2), compact blocklist and ad blocking (CL-4, CL-5), blob reuse (CL-6 A),
  Worker pool sized by cores (CL-7), sliced long tasks (CL-10), Discord CSS images after shown (CL-11), token rewriter (CL-15, 8.4x faster
  than acorn on the big bundles), hover prefetch (LD-2), Lite view (LD-8), DuckDuckGo Lite option (LD-11), text before fonts (LD-13), lazy
  embeds (LD-14), lockdown release A with switches off (TL-1 A), service worker guard (TL-7), field samples (MS-8), human-check cards
  (BC-1 to BC-3b), Grant tab and prices in the gate (AD-0 to AD-3), VPS network tuning (SV-9, live but listed as planned).
- **Built but off:** libcurl Worker slice 1 (CL-8, public relays only), service worker document lane (TL-3), lockdown + rewriter gaps
  (TL-1 B, TL-2), image lane (SV-1/SV-2: server up, members must opt in), visible-first images (LD-1, failed its gate), page cache back on
  (LD-5, no gain, proposal to close).
- **Planned:** code cache through the lane (CL-6 B), CL-8 slices 2 to 5, Kahoot/Steam/Tumblr fixes (CL-11 rest), device cache (CL-12),
  lighter shell and WASM compile check (CL-13, CL-17), transport bench (CL-14), adaptive defaults (CL-16), streamed documents (LD-3),
  warm connections (LD-4, LD-6, LD-7: parked, "no connect-only call"), discard restore (LD-9), VPS budget (SV-0), resize (SV-3), server
  rewrite (SV-4), prewarm (SV-5), public file lane (SV-7), stable lane URLs (SV-8), Cloudflare edge (SV-11, see P3), direct-load table
  (TL-5), bot-check work (BC-4 to BC-9), media streaming (VD-1 to VD-3), measuring (MS-1 to MS-6, MS-9), test speed (TS-7 to TS-12),
  admin speed card (AD-4).
- **Dropped or rejected:** home egress, home second-layer cache, cloud browser, own cloud gaming, AVIF on the VPS, TLS fingerprint
  matching, relay-side TLS termination, peer cache between members, YouTube work (blocked on every tier).

---

## 5. Ranked list of improvements (small to total restructure)

Ranked by paid heavy-site first-visit gain per agent hour, with risk. "Heavy" = Steam, Discord, Kahoot, Classroom, Quizlet class; "light"
= article and docs pages. Gains are E unless marked, 4-core Chromebook, and are **not additive** (section 0 gives the combined steps).
New ids continue the existing scheme; new area **PL** = plans and selling.

| Rank | Item | Id | Gain heavy / light | Agent hours | Risk | Tiers | Why it works |
|---|---|---|---|---|---|---|---|
| 1 | HTTP/2 on the VPS + fix per-address limits + DNS warm list + relay CPU shares instead of a hard cap | **SV-12** (new) | enables 2 and 6; alone small | 1.5 to 2 | low | paid | P1, P2; unbound warm list saves 20 to 60 ms on a first lookup of the day; `cpus: 1.5` quota can add throttle stalls at peaks |
| 2 | Image lane on by default for paid, WebP for Cardinal too | SV-2 (change) | Steam, Reddit, Classroom 15 to 35%; Discord 5 to 15%; light 5 to 15% | 1 to 3 + lbtest check | low (falls back per image) | paid | images are 75% of Steam's bytes and most of its 148 queued requests; they leave libcurl, the main thread and the 24-slot queue; WebP was -72% on Steam capsules (M), 13.5 ms VPS CPU each (M) |
| 3 | Page bursts in the speed caps | **SV-13** (new) | Cardinal heavy 5 to 25%, Prime 3 to 12%, light 0 | 3 to 4 | low | paid | section 7 |
| 4 | Public file lane (scripts, CSS, fonts, JSON through the VPS, fetched natively by Chrome) | SV-7 | 25 to 45% on top of 2 | 6 to 8 | medium | Cardinal+ | section 5.1 deep dive: no per-site TLS on the device, native decode, one HTTP/2 connection, shared VPS cache |
| 5 | Stable lane URLs (relay cookie instead of the token in the path) | SV-8 | repeat visits 30 to 60% for lane files (no request at all from the browser cache) | 4 | low | paid | the 5-minute token in the path makes every URL new, so Chrome's cache never hits |
| 6 | Separate lane request pool (lane fetches do not use the 24 libcurl slots), higher in-flight limit for paid | **CL-18** (new) | queue-bound pages 5 to 20% | 1.5 to 2 | low to medium (memory) | paid | lane requests cost no WASM; HTTP/2 to one host takes 100 streams |
| 7 | Network engine in a Worker for our relay (CL-8 slices 2 to 5) | CL-8 | 15 to 35% on top of 4 (20 to 40% alone); free tier too via slice 1 | 18 | medium to high (router) | all | section 6 |
| 8 | Own network engine build: CA bundle parsed once, -O3 link without assertions, ChaCha20 first, sessions kept across reloads, warm-up by a cheap real request | **CL-19** (new) | per new site 0.1 to 1 s (unknown until profiled); bulk decrypt 2 to 5x faster | 8 to 16 first build, then 1 to 4 per patch; 1 to 2 days for session persistence | medium (upkeep per release) | all | section 8 |
| 9 | Scripts rewritten once on the VPS, served at stable URLs so Chrome code-caches them | SV-4 (as own AGPL service, P4) | JS-heavy first visits 10 to 25%; repeat 15 to 30% | 15 to 20 | medium | Prime+ trigger, Cardinal reads hits | Steam main.js, Desmos 5.3 MB, Kahoot 9 MB of scripts; one rewrite serves every member |
| 10 | Executive favourites prewarm + Load Now redesign | SV-5, **PL-7** | Executive first visit of the day near or below native on favourites | 6 to 8 + 3 to 4 | low | Executive | the VPS cache already holds the files before the member asks |
| 11 | Service worker lane on + code cache from Cache Storage | TL-3, CL-6 B | repeat visits 15 to 30% (all tiers); also ends direct loads | 13 to 17 + 16 to 22 | high | all | stable same-origin URLs from Cache Storage are code-cached; also the privacy fix the lane was built for |
| 12 | Nearer second relay (once sales cover it, about $36 to $40 a year) | **SV-15** (new) | heavy 3 to 10% if users are far from Buffalo; failover for paid | 6 to 10 + cost | low | paid | RTT x 20 to 30 sequential round trips; second box also replaces "fall back to public relays" when the VPS is down |
| 13 | Page in its own process (proxied frame on a second domain, about $10 to $15 a year) | **CL-20** (new, spike) | JS-heavy sites 10 to 25%; big security gain | spike 6 to 8; build 40 to 60 | high | all | section 9.1 |
| 14 | Small wins: WebSocket keepalive pings, TLS session check on the relay host, Kahoot/Steam named fixes (CL-11 rest), measure LD-3 streamed documents | various | small each; fewer stalls after idle | 1 to 3 each | low | all | stalls after Wi-Fi idle look like "page hangs" |

Not worth doing (E): WISP stream compression (the payload is TLS ciphertext), a Rust rewrite of the gate (CPU is not the limit),
WebTransport or HTTP/3 on the relay hop (gain only on lossy links, no WISP mapping), Early Hints, prerender, WASM threads (need
cross-origin isolation, which breaks proxied pages), switching to epoxy-tls before the CL-19 profile (no benchmark anywhere), AVIF.

### 5.1 Deep dive: the native lane (rank 2, 4, 5, 6, 9 together)

**Idea.** Every byte a page needs is today pulled through libcurl.js on the Chromebook's main thread, one TLS handshake per site. For
files that are the same for everyone (public, cookie-less, cacheable), the VPS can fetch them over its own fast connection and give them to
Chrome as ordinary HTTPS files from one host. Chrome then does what it does best: one HTTP/2 connection, decoding in its network process,
its HTTP cache, and (for scripts at stable URLs) its code cache. The VPS keeps one shared cache, so the second member gets Steam's files
from Buffalo instead of from Steam. **That is the only way Limitless can be faster than native**: a fresh device on native Chrome must
fetch from the origin; ours can be served from a warm cache one hop away, already shrunk to WebP.

**How much of a page it covers** (survey-public-share, E from measured page totals and HTTP Archive 2025): about 70% of bytes (55 to 85%)
and 60% of requests (45 to 80%) on a heavy page; Steam, Kahoot, Gimkit and Desmos 85 to 95% of bytes; Classroom and Discord lower
(API-heavy). HTML documents, API calls, anything with cookies, signed or expiring URLs stay on libcurl.

**Three modes, in this order:**
1. **Image mode (exists, SV-1/SV-2):** the frame's `<img>` points straight at `https://relay.../i/<token>/<mode>/<url>`. Native load, no
   app work at all. Needs P1 (HTTP/2), P2 (limits) and P6 (default on).
2. **Fetch mode (SV-7):** the app calls `fetch(laneUrl, {credentials: 'include'})` for public scripts, CSS, fonts, JSON, WASM; the body
   arrives decoded and then follows today's pipeline (rewrite, blob, cache). Removes per-site TLS, WASM decrypt and brotli for those
   files; the device still rewrites scripts and CSS (CL-15 made that cheap). Needs its own request pool (CL-18): sending lane fetches
   through the 24-slot queue would waste the HTTP/2 connection.
3. **URL mode (SV-4 + SV-8):** for big scripts, the VPS also rewrites them once (same token rewriter, run as its own AGPL service, P4)
   and the frame loads `<script src="https://relay.../rw/u/<rwVer>/<url>">` directly. No device rewrite, no blob, and Chrome code-caches
   the stable URL across visits. Fonts can go straight to URL mode too (CSS `url()` pointing at the lane) since they need no rewrite.

**Rules that keep it safe** (most already in SV-7 and SV-8):
- Only GETs with no cookie the jar would send, no Authorization, no custom auth header; the VPS fetches with no cookies, no Referer; the
  answer is used only when shared-cacheable (200, no Set-Cookie, not private/no-store, Vary only Accept-Encoding, a lifetime). Else 409
  and the app remembers that host and path for the session and uses libcurl.
- SSRF guard from `src/img/net.ts` (public addresses only, 80/443, 3 redirects re-checked), content types limited, 8 MB a file.
- Lane answers carry `Cache-Control: private` (no shared cache in between), `ACAO: <app origin>`, `nosniff`.
- The relay cookie is host-only on the relay host, `SameSite=Lax`, `HttpOnly`, so it never reaches any site or the app host.
  App and relay are the same site (`taps-holdings.org`), so third-party cookie rules do not apply (test on the managed Chromebook, MS-2).
- Server rewrite is content-addressed (a member can only fetch a rewrite of a script they hold, and cannot poison it: the VPS re-fetches
  or re-hashes the public source itself).
- Ordinal never uses it (no relay token); a relay outage falls back to libcurl per request with the image lane's breaker.
- Privacy: the VPS sees which public files a member loads (no cookies, no page contents). The lines are approved as drafted (D6) and the
  "Faster images" line is live; the "public files" and "rewrite cache" lines must be live on HALL before each mode turns on.

**VPS budget** (E, from measured idle numbers and SV-0's plan): serving files from disk through nginx is nearly free; origin fetches are
small TLS clients on a Xeon; WebP re-encode 13.5 ms an image (M); server rewrite capped at 0.5 vCPU with a queue and 503 (the device
rewrites itself on 503). Transfer: the same bytes the relay would have carried, minus cache hits on the origin side. Disk: 1 GB image cache
+ 2 GB public files + 3 GB rewrites of 28 GB free. Lane bytes count toward member caps for misses (P9); hits stay free (G3).

**What could go wrong:** a site that serves a different bundle to cookie-less requests (the 409 rule cannot see it; seed the per-host
"own path" list from the sites suite); CORS-mode fetches from the page (forward the origin's `access-control-*` headers, as SV-7 says);
module scripts in URL mode need `import.meta.url` and import specifiers handled on the server (classic scripts first); a VPS outage
means every lane request falls back at once (breaker after 5 failures, 2 minutes).

**How to know it worked:** per-request log in the site suite (MS-10, new) shows the lane share per official site; A/B with the switch
per mode; real-VPS lane (MS-4) on `lbtest`; school Chromebook (MS-2). Exit for each mode: heavy official sites at least 20% faster shown
on cold load, no site breaks in the 42-site list.

---

## 6. Deep dive: network engine off the main thread (CL-8)

- **Today:** slice 1 (Worker + proxy session) is built and off, and only for public relays. Our relay needs the relay token as a WebSocket
  subprotocol, the shard router (`/wisp/N/`), and the `v/` and `dl/` sockets, all on the main thread (SWCURL-DESIGN 2.2).
- **Left:** slice 2 relay opener and token in the Worker; slice 3 the router (riskiest); slice 4 streaming with backpressure and the
  Downloads session; slice 5 page WebSockets bridge, pool probe, and skipping the second WASM load on the main thread.
- **Gain (E):** the prototype moved 95% of the networking main-thread time off the thread (M). On a 4-core Chromebook the Worker runs on
  its own core, so a heavy page gets back about 1.5 to 5 s of main-thread time (150 to 250 requests at 8 to 25 ms each on a real device).
  Wall time improves less than that because some of it overlapped with waiting: 20 to 40% on heavy sites alone, 15 to 35% after the lane
  (the lane already removes most requests from libcurl), 5 to 15% on light pages.
- **Why it still matters with the lane:** HTML, API calls and cookie-bearing files stay on libcurl, and Ordinal has no lane at all, so
  this is the main speed item for the free plan (slice 1 already covers public relays).
- **Measure first:** CDP cannot throttle Workers, so the emulated gate will look better than reality. The plan already requires a school
  Chromebook run before slice 3; keep that.
- **Then:** with networking off the thread, raise the in-flight limit for paid from 24 to about 48 (CL-18) and measure.

---

## 7. Deep dive: rethinking the speed caps (page bursts)

**Today.** One token bucket per member and direction on the relay, refilled at the plan's rate (Cardinal 15, Prime 30, Executive 80
Mbit/s), holding only 0.25 s of that rate (minimum 256 KiB). Fair share over `TOTAL_UPLINK_MBPS=300` only acts when total demand passes
300, which does not happen at today's load. So the flat per-member rate is the real limit, and it limits what members feel most: the
burst of a page load.

**Proposal (SV-13): "pages at full speed, long transfers at the plan rate".** The same token bucket, with a big bucket per plan:
| Plan | Bucket (burst at full speed) | Sustained rate after the bucket is empty | Was |
|---|---|---|---|
| Ordinal (app side, public relays) | 1 MB | 3 Mbit/s | 3 Mbit/s, 0.25 s bucket |
| Cardinal | 24 MB | 20 Mbit/s | 15 Mbit/s, 469 KB |
| Prime | 48 MB | 40 Mbit/s | 30 Mbit/s, 938 KB |
| Executive | 96 MB | 80 Mbit/s | 80 Mbit/s, 2.5 MB |
"Full speed" is whatever fair share and the port give (one more knob, a peak per plan, if needed). A page load (2 to 22 MB) fits inside the
bucket and arrives as fast as the Wi-Fi allows; the bucket refills in about 10 s at the sustained rate. A long download or stream drains it
and then runs at the plan rate, as today. Video keeps its own caps, downloads keep their class (weight 0.25). Weekly GB caps are
unchanged, so **the VPS moves no extra data**: the same bytes arrive sooner.

**Gain (E):** a 6 MB heavy page on good Wi-Fi saves about 2.5 s on Cardinal and 1 s on Prime; 0 on light pages. On lanes the bytes skip the
bucket already (the image lane has a request-rate limit, not a byte rate), so SV-13 matters most for HTML and API traffic and before the
lanes cover a site.

**Risks:** many members bursting at once at a school; fair share is the brake, but `TOTAL_UPLINK_MBPS` must be the measured port speed
first (SV-0, an iperf run, about 30 minutes). Free stays visibly slower on heavy sites: honest, and the upsell.

**Code (E):** `burstFor(rate)` in `limitless-gate/src/bandwidth.ts` takes a per-plan `burstMb` knob from the token claims; the admin
Plans grid gets the column; the app's `LB_speedCap` takes the Ordinal bucket from the catalog. Tests: the existing bandwidth unit tests
plus "6 MB at once passes, then the rate holds".

---

## 8. Deep dive: our own network engine build (CL-19)

From survey-libcurl-build (sources there; V = verified, U = unverified):
- **Likely cause of the slow connections:** with the Mbed TLS backend, curl does not cache the parsed CA store
  (`CURLOPT_CA_CACHE_TIMEOUT` supports GnuTLS, OpenSSL, Schannel and wolfSSL only, V). libcurl.js passes a bundle of about 118 roots
  (about 200 KB PEM) through `CURLOPT_CAINFO_BLOB`, so **every new connection base64-decodes and parses about 118 certificates** in WASM
  on the main thread (V for the mechanism, U for the cost). The crypto itself is only tens of ms per handshake on a fast core.
- **Build facts (V):** LGPL-3.0; curl 8.23 (patched fork), Mbed TLS 3.6.7, nghttp2 1.70, brotli 1.2; deps at -O3 but the final link is
  `-Oz -flto` (size) with `-sASSERTIONS=1` left on; no `-msimd128`; about 35 exported C functions, and `http_set_options` is a short
  option chain, so new options take hours.
- **Patch set, in order:**
  1. Profile one cold load (emcc `--profiling` build or a Chrome trace) to split the connection cost: CA parse, key exchange, certificate
     check, RTT. Decides whether the rest is worth it. (1 to 2 h)
  2. Parse the CA bundle once and reuse it (an SSL config callback or a cached chain), or trim the bundle. If the profile confirms it, this
     could be the single cheapest big win in this report, for **every** plan. (2 to 4 h, E)
  3. Release link at -O3 without assertions; try `-msimd128`. Free CPU, measure. (1 to 2 h)
  4. TLS 1.3 ciphers ChaCha20-Poly1305 first (`CURLOPT_TLS13_CIPHERS` works with Mbed TLS since curl 8.10, V). Software ChaCha20 ran 7x
     faster than AES-GCM on a CPU without AES instructions (1.4 vs 9.6 MiB/s, V); WASM has no AES instructions. Cloudflare honours a client
     that lists ChaCha first (2015 post, V); others U. It changes libcurl's TLS fingerprint (not toward any browser), so run the site suite
     for bot-check changes. (1 to 2 h)
  5. Keep TLS sessions across reloads: `curl_easy_ssls_export/import` exist since 8.12 and support Mbed TLS (V); store them in IndexedDB.
     Today sessions already resume within one session (the cache is per multi handle). Helps the first visits after opening Limitless.
     (1 to 2 days)
  6. Warm-up: `CURLOPT_CONNECT_ONLY` cannot warm the pool (connect-only connections are never reused, V), but **a cheap real request
     through the session does** (stock 0.7.5). That unparks LD-6 (connect to the search engine at boot) and LD-7 (connect while typing) in a
     simple form: a cookie-less HEAD to the typed host. Boss parked them on the missing connect-only call, so this is a decision.
- **Not available:** 0-RTT early data with Mbed TLS (V). zstd decoding.
- **Upkeep:** each libcurl.js release must be re-patched (a few hours each; releases come every few months). LGPL: publish our patches
  with the existing notice (the repo is public AGPL anyway).
- **epoxy-tls** (rustls in WASM, static roots, so no per-connection CA parse) is the fallback only if the profile shows the cost is
  inherent to curl + Mbed TLS in WASM (CL-14 bench).

---

## 9. Bigger bets and restructures

### 9.1 The page in its own process (CL-20, spike first)
- **Today:** the proxied page is a `blob:` frame of the app's origin, so it shares one renderer process and one main thread with the app,
  and it is same-origin with the app (its scripts can in principle reach `window.top`: the app's cookie jar for every site, relay tokens).
- **Idea:** serve the frame from a second registrable domain that we own, so Chrome's site isolation gives it its own process (and, on a
  4-core Chromebook, its own core). All app-frame calls become messages; the frame's own service worker serves the documents (the TL-3
  lane, moved to the frame domain).
- **Gain (E):** JS-heavy sites 10 to 25% on top of CL-8, because page JS no longer competes with the app; plus the strongest security
  improvement on the list (a proxied page can no longer touch the app's storage). Cost: a domain (about $10 to $15 a year, "once sales
  cover it"), memory (one more renderer process, about 50 to 100 MB on a 4 GB device), and a large rewrite of every runtime call that
  reaches `window.top` today. Bot-check widgets that check the embedding origin behave the same as with `blob:` (already a known limit).
- **Recommendation:** a 6 to 8 h spike after CL-8 to count the `window.top` touch points and prototype one site; decide after.

### 9.2 A second relay nearer the members (SV-15, once sales cover it)
- Buffalo is 47 ms from the home VM; RackNerd's Chicago test address was 34 ms (memory, 2026-11-13). A box near the school saves about
  10 to 30 ms per round trip; a heavy page has 20 to 30 dependent round trips, so 0.3 to 0.8 s (3 to 10%), less once the lanes collapse
  the per-site handshakes. The bigger value is **failover**: paid members fall back to public relays today when the VPS is down.
- Cost about $36 to $40 a year (a second RackNerd special). Not Oracle (P12). Measure the school's RTT to the VPS first (MS-2).

### 9.3 Executive: make the exclusives real (PL-7)
- **Load Now** today raises a weight that never binds (P8). Redesign: for 60 s the member's page jumps the device queue, gets the full burst
  bucket refilled (SV-13), first place in the VPS lane and rewrite queues, and hover prefetch for every link on the page. 10 a day, as now.
- **Favourites prewarm** (SV-5): the VPS keeps the public files of each Executive's top 10 sites fresh and rewritten (from an opt-in
  favourites list the member sets, never from browsing history). With 4 seats and the shared cache this costs little.
- **Priority:** first in the image, file and rewrite queues when the VPS is busy (spec 04 already says Executive, Prime, Cardinal).

### 9.4 Considered and rejected again
Server-side page assembly (Rammerhead style: the VPS fetches the HTML with the member's cookies): the VPS would hold logins, breaking
"the relay cannot read your private pages". Cloud browser: one session needs the whole VPS. Relay-side TLS termination: same privacy break.

---

## 10. Plans: what each plan gets (proposal)

### 10.1 Matrix (code now -> proposed)
| | Ordinal (free) | Cardinal | Prime | Executive (invite, 4 seats) |
|---|---|---|---|---|
| Price a year (deal) | free | $15 ($10) | $25 ($20) | $50 ($40) |
| Half year (new, PL-5) | | $10 | $15 | |
| Relay | public relays | ours | ours | ours |
| Page burst (SV-13) | 1 MB | 24 MB | 48 MB | 96 MB |
| Sustained speed | 3 Mbit/s | 15 -> 20 Mbit/s | 30 -> 40 Mbit/s | 80 Mbit/s |
| Faster images (WebP, VPS cache) | | opt-in -> **on**, WebP only with Data saver -> **always** | opt-in -> on | opt-in -> on |
| Public file lane (scripts, styles, fonts via the VPS) | | yes | yes | yes |
| Scripts prepared on the VPS | | reads ready ones (SV-D1) | **any site, on demand** | any site, first in line |
| Favourites kept warm | | | | **yes** (top 10, opt-in list) |
| Load Now | | | | 10 a day, redesigned |
| Hover prefetch | | yes | yes | yes |
| Sockets to our relay | 4 | 6 | 6 | 6 |
| Weekly data | none of ours | 10 GB | 20 GB | 40 GB, then slow stage |
| Tabs / daily time | 4 / 4 h | 15 / none | 25 / none | 50 / none |
| Downloads per file (parts) | 10 MB, 10 a day (1) | 100 MB (2) | 1 GB (4) | 2 GB (8) |
| Video | 480p | 720p | 1080p | no cap |
| Speed claim (only once measured) | none | "about 2x native" target | "about 1.5x" | "about 1.3x, faster on favourites" |

Why this ladder: each step adds a server feature with its own measurable speed effect, so every tier can carry a real number in an ad
(Boss's pick). Cardinal gets the lanes because the lanes are the product; without them Cardinal is "public relays but ours", which
the numbers will not show much. Prime's difference is biggest on script-heavy sites (Steam, Discord, Kahoot, Desmos) and on any site
outside the popular set. Executive's is the first visit of the day and priority under load.

**Tension to decide (D-PL1):** Cardinal reading ready-made server rewrites (SV-D1, Boss said yes) means that on the ten official sites,
which every member visits, Cardinal gets most of Prime's script gain. Recommended: keep it (Cardinal is the volume tier, it costs a disk
read) and pitch Prime as "every site prepared, bigger bursts". The alternative is Prime-only reads, which makes Prime's number bigger.

### 10.2 Prices and length
- **Keep $15 / $25 / $50.** Beta testers said about $12 for Cardinal and $20 to $25 for Prime (K3); cost per full-cap seat is under $4 a
  year (K3). Round cash steps hold.
- **Half year (PL-5):** Cardinal $10, Prime $15, starting the day it is granted (paid-until = grant + 6 months; no school calendar in the
  gate). Yearly stays the better deal ($15 vs $20 for two halves), which keeps most buyers yearly. Executive stays yearly. Deals apply to
  yearly only. Cost: more cash handling for Boss (two payments a year for half-year buyers). Benefit: a $10 first step for classmates
  who will not put $15 down for a year, and a natural renewal moment at the term change.
- **Friend deal (PL-6):** $5 off both is $10 of a $15 sale (67%). Time costs almost nothing (the VPS is idle): "bring a friend who buys a
  year, you both get a month free". The Grant tab needs one field, "referred by No.", and it adds 30 days to both paid-until dates.
  Optional; worth it only if word of mouth needs a push.
- **Trials (built, off until plans open):** free gets 24 h of Cardinal once a month, Cardinal gets 24 h of Prime. The trial is the best
  ad: the member feels the lanes on their own sites.

### 10.3 Capacity check
50 paid members at 10/20/40 GB a week worst case is about 3.7 TB a month against about 2.5 TB (K2); the 80% auto pause is the brake.
Page bursts move no extra data. Lanes move the same bytes and save origin-side bytes on cache hits. Server help fits the CPU budget
in spec 04 (relay 1.5, images 0.75, rewrite 0.5 vCPU, with lower shares for helpers). The first real limit at 50 members is likely
the port speed (unknown) at school peak hours, which SV-0 measures.

---

## 11. Advertising (proposal)

### 11.1 The rule for numbers
Every number is measured, dated, names the device and network, the median and n (existing rule, SPEED-AUDIT 4b), and is rerun before
each use (sites change weekly). Until the measuring items below run, copy says "faster on our own relay" and nothing numeric.
**Never say:** unblock, bypass, get around filters, YouTube, unlimited, "native speed" without a measured table, anything about
competitors. Keep "private browsing proxy" (repo copy rule). Speed is the pitch; nothing in the copy should invite a school to look for it.

### 11.2 What to measure for the ads (from the existing MS items, plus two new)
- MS-1 native column on the official sites, MS-4 real-VPS lane with `lbtest` (Cardinal) and `lbtest-free`, MS-2 school Chromebook bench,
  MS-6 "x native" table per Minor; **MS-10 (new)** per-request log in the site suite (host, type, bytes, cache-control, cookie in/out:
  sizes the lanes); **MS-11 (new)** a fast Wi-Fi profile (about 50 Mbit/s) so plan caps show in tests. A Prime test account would be
  needed for Prime numbers (`lbtest` is Cardinal).
- The table the ads use: per official site, cold first visit, shown time, Ordinal / Cardinal / Prime, school Chromebook, date, n=5.

### 11.3 In the app (Boss's three picks)
- **Slow-load nudge (PL-1, free only):** after a page takes over 8 s and the site is in the measured table: "That took 14 s. Cardinal
  members open this site in about 5 s (our test, December 2026). [Try Cardinal free for a day] [Not now] [Don't show again]". At most once
  a day, never in the first session, never on top of the page, only measured sites (others get "Paid plans use our own faster relay").
- **Trial prompts (PL-3):** start page line, the tab-cap card, the 15-minutes-left notice, and the nudge. One trial a month, so the prompt
  hides while it is used up.
- **Speed receipt (PL-2, members):** weekly, from the device's own `__lbPerf` marks, stored on the device only, never sent: "This week:
  312 pages, typical open 2.1 s. On the free plan the same sites take about 5.4 s (our tests, December 2026)." The free figure comes from
  the measured ratio per site class, labelled as an estimate. Shown on the Membership page and once a week as a small card.

### 11.4 HALL
- Fix the stale numbers now (P10), straight from the gate catalog.
- When plans open: prices, the measured table, the half-year option, the trial, "Further plans are granted by invitation" (Executive).
- Hero line draft: "Limitless, faster on our own relay." Once measured: "On a school Chromebook, Steam opens in X s on Prime, Y s on
  Cardinal and Z s free (December 2026, median of 5)."

### 11.5 What's new (members never heard about the speed work)
One catch-up entry for 1.2.1 to 1.2.12 in plain words (faster scripts, Lite view, text before fonts, faster images switch, Discord
fix), and from now on one line per speed release. Drop the YouTube claim from the 1.2.0 entry. Cheapest marketing in this report.

---

## 12. Proposed roadmap

Boss's rules apply: one item per release as each is ready, switches off until gated on, 24 h hold after a Minor, at most 2 deploys a day,
Claude deploys after Boss says ship. Hours are likely agent hours.

### 12.1 Phase 0: measure and fix the record (tooling and docs, no deploy; about 6 to 9 h)
| Slice | Done when |
|---|---|
| Docs drift (P10 copy, P11 status lines, superseded markers) | HALL numbers equal the catalog; What's new has the catch-up entry; spec 04 SV-9 says done |
| VPS port speed (SV-0 part) | an iperf and one 100 MB WISP download recorded in spec 04; `TOTAL_UPLINK_MBPS` set from it |
| MS-10 per-request log, MS-11 fast Wi-Fi profile | one quiet-window run per official site gives lane share per site |
| CL-19 step 1 profile | the connection cost is split into CA parse, key exchange, certificate check, RTT |
| MS-1 / MS-4 first "x native" table on the official sites | table in `~/gll-planning/reports/limitless-speed/` with native, Cardinal, Ordinal |

### 12.2 Phase 1: quick wins (Patches and a VPS config change; about 8 to 12 h)
| Slice | Kind | Done when |
|---|---|---|
| SV-12: `http2 on`, per-address limits, DNS warm list, relay CPU shares | VPS config | WISP e2e and relay specs pass; 20 parallel lane images on one connection |
| SV-2 change: image lane on by default for paid, WebP for Cardinal | Patch | lbtest real-pair check passes; Steam cold shown 15% faster on the fast profile; 42-site list no new breaks |
| SV-13: page bursts | gate release | unit test: 24 MB passes at once for Cardinal, then the rate holds; heavy page on the fast profile faster |
| CL-19 step 2 (if the profile says so): CA parsed once | Patch | new-connection time down by the profiled share; full e2e |
| PL-1, PL-3 copy ready, switched off until plans open | Patch | e2e for rate limits and dismissal |

### 12.3 Phase 2 and 3: the native lane and the worker (Minors; about 60 to 80 h)
SV-8 stable URLs -> SV-7 public file lane with CL-18 pool -> CL-8 slices 2 to 5 (school Chromebook run before slice 3) -> SV-4 as its own
AGPL service in URL mode -> SV-5 favourites prewarm + PL-7 Load Now -> PL-2 speed receipt -> CL-19 steps 3 to 6 -> TL-3 lane + CL-6 B code
cache. Each Minor: its HALL privacy line live first, the rc gate, one real-VPS run, an updated "x native" table.

### 12.4 Decisions for Boss (to ask as a question round)
| Id | Decision | Recommendation |
|---|---|---|
| D-R1 | Faster images on by default for paid (privacy line already live) | yes |
| D-R2 | Page-burst caps with the numbers in 7 (Cardinal 20, Prime 40 sustained) | yes |
| D-R3 | Drop SV-11 Cloudflare edge (terms 2.2.1(j)) | yes, drop |
| D-R4 | rwcache as its own AGPL service, not a gate mode (P4) | yes |
| D-R5 | Own libcurl.js build (CL-19), starting with the profile | yes |
| D-R6 | Warm-up with a cheap real request (unparks LD-6, LD-7) | yes, after CL-19 step 1 |
| D-R7 | Half-year option, Cardinal $10, Prime $15 | yes |
| D-R8 | Friend deal as a free month for both, not cash | yes, optional |
| D-PL1 | Cardinal keeps reading ready-made rewrites | keep |
| D-R9 | Load Now redesign and favourites prewarm for Executive | yes |
| D-R10 | Once sales cover it: second relay (about $40 a year) first, then a second domain for CL-20 (about $12 a year) | second relay first |
| D-R11 | Measuring runs for the ads (quiet window, inside the 50 GB test budget), plus a Prime test account | yes |

**Boss answers (2026-11-28, question round):** D-R1 yes; D-R2 yes, section 7 numbers; D-R3 drop; D-R4 yes; D-R5 yes; D-R6 yes
(after CL-19 step 1); **D-R7 no, yearly only** (no half-year); **D-R8 no friend deal**; D-PL1 keep (Cardinal reads ready rewrites);
D-R9 yes, both; **D-R10 nothing planned yet** (decide when money comes in); D-R11 yes, plus a Prime test account. Chromebook model
unknown: keep the 4-core assumption and also test a 2-core profile. Section 10.1 half-year row and 10.2 PL-5/PL-6 are dropped.

### 12.5 Open questions
- Which Chromebook model the school uses (estimates assume 4 cores; many school models have 2, which lowers the Worker gains).
- RTT from the school to Buffalo (decides SV-15).
- The real port speed of the VPS (decides SV-13 peaks and capacity).
- How many sites serve different files to cookie-less requests (MS-10 shows it).
- Whether `blob:` scripts get any code cache (U; affects how much URL mode adds).

---

## 13. Dead ends (do not propose again without new facts)
LD-5 page cache back on (no gain twice), LD-1 visible-first images (no cold gain), CL-7 bigger pool on 4 cores or fewer, oxc WASM parser
(3 to 5x slower), AVIF on the VPS, home egress, home second-layer cache, cloud browser, own cloud gaming, Chrome TLS fingerprint matching (reopened by Boss 2026-12-07, `docs/2.0/PLAN.md` N1),
relay-side TLS termination, peer cache, overnight prewarm on the device, WISP compression, WebTransport, Early Hints, prerender, WASM
threads, Cloudflare in front of proxied traffic (P3), Oracle for paid traffic (P12), `Accept: image/webp` against Steam's CDN (ignored),
eager base64 of CSS images (1.28 GB heap on Discord), daytime gate A/B runs (noise).

Last verified: 2026-11-28
