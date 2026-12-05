# Public-file lane sizing: share of requests/bytes that are public static

Legend: MEASURED = taken from our existing run data; WEB = cited public data; EST = my estimate (judgement, no per-request host/cookie data exists).

## 1. Finding on our own data (important)
No per-request or per-host data exists in the repos or reports. Checked: ~/gll-planning/reports/limitless-speed/*/sites-*.json (per-site load/shown timings, failures, challenge flags only), ~/Browser/test-results/*, docs/1.0 (BASELINE, LOADING-REVIEW), docs/1.3/research. No HAR, no host split, no cookie/Set-Cookie flag, no cacheability. What exists: per-page totals (requests, MB) and, for some pages, MB by type (img/js/media/font), in:
- ~/Browser/docs/1.1/audit/SITES-GAMES.md (table: requests, MB; line 16 header)
- ~/Browser/docs/1.1/audit/SITES-MEDIA.md (MB with img/js/media/font split)
- ~/Browser/docs/1.1/audit/PROFILE-RESULTS.md (Steam/Kahoot/Discord detail) and docs/1.1/SPEED-AUDIT.md
Caveat: "MB" is decoded bytes counted by the app's libcurl layer; type splits do not sum to the total (rest = CSS, HTML, XHR/JSON, other; some figures look off, e.g. gemini "js 67.0"). Dated 2026-11-16..17, pre-fixes (Kahoot/Gimkit font inlining since changed).
Host class (CDN vs first-party) and cookie status are NOT recorded anywhere: every host-class number below is EST.

## 2. Per official site (MEASURED requests/MB; type split where it exists; share EST)
| Site | Requests | MB | Type split (measured) | Public-lane share EST (bytes / requests) |
|---|---|---|---|---|
| Steam app/730 | 306 | 21.9 | images 16.4 (75%), scripts 3.8 (17%) | 85-95% / 70-85% (steamstatic CDN images+JS public; HTML, API, widget calls first-party) |
| Steam home | 186 | n/a (HTML 0.99 MB, 167 img, 10 ext scripts, main.js 385 KB wire / 1.87 MB decoded; 4.27 MB for 79 images) | images dominant | 85-95% / 75-90% |
| Kahoot join | 282 | 12.5 | fonts 2.9-3.3 (base run), 12 scripts 9.1 MB (profile run) | 80-90% / 60-80% (JS+fonts public; game API/websocket not) |
| Kahoot create | 1351 | 17.4 | base: fonts 15.5 MB of 16.2, ~1000 font requests; after skipping subsets 439 req / 7.9 MB | 90%+ / 85%+ before the font fix, ~65-80% after (EST) |
| Discord | 715 | 7.6 (profile run: 48 MB, 313 images 25.5 MB + 101 other; runs disagree) | img 0.5, js 0.7, font 3.3 | 70-85% / 70-85% (assets public on discord CDN; API/gateway/CDN avatars partly signed) |
| Quizlet home / set | 132 / 244 | 8.1 / 9.6 | 48 fonts 0.85 MB | 70-85% / 55-75% (Cloudflare; many third-party ad/tracker calls, which a lane could also carry if public) |
| Desmos | 16 | 5.9 | one 5.3 MB script (90%) | 85-95% / 60-75% |
| Gimkit join | 76 | 19.4 | fonts 18.9 MB (97%) before fix; 2.6 MB / 50 req after | 90%+ before fix; ~60-75% after |
| Google Classroom (landing only) | 207 | 12.2 | none | 70-85% / 50-70% (gstatic public; heavy XHR/batchexecute with cookies) |
| Reddit r/pics | n/a total | n/a | 79 images in feed (redditmedia/preview public); 5.8 s median per image | 75-90% / 60-80% |
| Coolmath | not in any table (50 image reqs seen in profile notes, 125 `<img>`) | n/a | n/a | 70-85% / 70-85% (ads/third party heavy) |
Other measured context: Twitch 715 req = 251 scripts, 325 CSS, 88 images, 7.6 MB; Steam image fetch ignores Accept (JPEG always).

## 3. Web-wide (WEB): HTTP Archive Web Almanac 2025 (published 2026-01-15)
Page weight, https://almanac.httparchive.org/en/2025/page-weight :
- Median home page 2,862 KB desktop, 2,559 KB mobile.
- Desktop median by type: images 1,059 KB (37%), JS 697 (24%), fonts 139 (5%), CSS 82 (3%), HTML 22 (<1%); remaining ~860 KB (30%, derived) is video/JSON/other.
- Requests: median 77 desktop / 72 mobile (type table: 73 total desktop: 23 JS, 14 images, 8 CSS, 4 fonts, 3 HTML; ~21 other, derived).
- So images+JS+CSS+fonts = ~70% of bytes and ~70% of requests (derived), before any cookie or CDN test.
Third parties, https://almanac.httparchive.org/en/2025/third-parties : 90-92% of pages use at least one third party; request counts per page rising yearly (+5 median). The chapter text I indexed did not give a share-of-requests or share-of-bytes figure (charts only): not found.
CDN, https://almanac.httparchive.org/en/2025/cdn : mobile requests served from a CDN: third-party 71%, subdomain 52%, HTML 35% (Fig 15.1). Implication: first-party main-domain static is the least CDN'd, but static assets on subdomains and third parties mostly are.
Cacheability and cookies on static resources: NOT found. The 2025 caching chapter URL returned 404 (no standalone chapter in 2024/2025 editions). Rely on EST below.

## 4. Best estimate: heavy page, cookie-less public lane (EST)
Reasoning: bytes and requests that are scripts, CSS, fonts, images on static/CDN paths are public (typically served cookie-less on CDN hosts, with long max-age on hashed names). Non-lane: HTML documents, XHR/JSON/API, websockets, signed or authenticated media, anything with Vary:Cookie, no-store, tracking pixels and ads (could be fetched publicly but low value and risky).
- Bytes: 70% (range 55-85%) of a heavy page's bytes. Heavy app pages dominated by fonts/JS/images (Steam, Kahoot, Gimkit, Desmos) sit at the top, 85-95%; API-heavy apps (Classroom, Discord after load) sit lower.
- Requests: 60% (range 45-80%). Request share is lower than byte share because many small XHR/telemetry/pixel calls are first-party or cookie-bearing.
- Not all of that is cache-hit gain: a first load by one member still pays one VPS fetch; gain comes from the second and later members and from native Chrome loading (no rewrite, parallel H2). The Steam case also allows server-side recompression (-72% measured on 4.27 MB of capsules).
- Biggest wins by bytes (EST): Steam images, Gimkit/Kahoot fonts, Desmos single 5.3 MB bundle, Kahoot 9 MB scripts.
- Risks to the share (EST): scripts that need our rewrite (location refs, CSP/SRI, module specifiers: Steam main.js 139 edits) cannot go through a native lane unchanged; counting only rewrite-free files could cut the JS share by half. Signed/expiring CDN URLs (Discord, some Reddit media) and Referer-checked images reduce the lane.

## 5. What would turn EST into MEASURED (not done: rules forbid measuring)
Add a per-request log to the site-suite (url host, resource type, status, bytes, cache-control, request cookie present, Set-Cookie present) on the rehearsal stack; one run per site would give exact host class, cookie share and cacheability.
