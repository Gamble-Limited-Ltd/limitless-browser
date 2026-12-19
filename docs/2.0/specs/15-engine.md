# 15: Engine big bets (spec, 2026-12-19)

Area code **EN** (shared with spec 16). Decisions N81 to N93 (`docs/2.0/ENGINE-PLAN.md` section 5). Items: EN-1 Chrome-grade network
engine, EN-6 compiled rewriter, EN-7 HTTP/3 relay connection, EN-8 slimmer VPS path. Spike order (N93): EN-8, EN-6, EN-1, EN-7.

## 0. Rules for every item
1. **Spike, then decide (N82).** The spike is capped at its hours, writes `docs/2.0/results/EN-<n>-spike.md` (numbers against the
   pass line, what was learned, a go / no-go recommendation), and Boss hears the numbers before any build starts.
2. Every build ships behind a switch, off; on only after the official sites, the 42-site list and full e2e pass (no-break rule).
3. The old path stays and is the fallback: the 0.7.5 engine (EN-1), the JS rewriter (EN-6), the WebSocket (EN-7), relaygate's
   current guard (EN-8).
4. Licenses: anything new in this repo carries its license file and a note in the vendor folder. Nothing from this repo goes into
   `limitless-gate` (AGPL boundary). Code from a project whose license we have not read is not used.
5. Judge speed on this VM with the Chromebook profile plus Boss's weekend Chromebook run (EN-4) for anything that moves work into
   Workers or WebAssembly (the emulated profile cannot slow Workers down).

## EN-1 Chrome-grade network engine (absorbs BX-3 and BX-4)
- **Status:** planned. **Likely time:** spike 10 to 12 h; build 50 to 70 h (includes BX-3 steps 2 to 5 and BX-4). **Tiers:** all
  (client side, N6). **Switch:** `features.chromeMatch` (build `LB_FEATURE_CHROMEMATCH`), per-site fallback key from BX-4.
- **Why:** N1, N2, N83, N84. Today's engine (`vendor/libcurl/0.7.5`: Mbed TLS, nghttp2, brotli) has three clear "not Chrome" tells
  besides the ClientHello shape BX-3 targets: no X25519MLKEM768 key share (Chrome default since 124), no `zstd` in Accept-Encoding,
  and nghttp2's own HTTP/2 SETTINGS and pseudo-header order. Cloudflare's clearance is tied to the TLS fingerprint, so passes loop.
  Google search (DuckDuckGo's HTML endpoint also challenges the VPS, which keeps `searchPage` off) is the first target.
- **Rules:**
  1. All of BX-3 rules 1 to 6 (`specs/10-bot-checks-2.md`) and BX-4 rules hold; this item adds to them.
  2. Engine build: our own reproducible build of libcurl.js (`scripts/build-libcurl.sh`, every upstream version pinned) with
     BoringSSL (Chrome's own TLS library), nghttp2, brotli and zstd. curl-impersonate's patches (MIT) may be applied where they fit;
     the patch list and notices live in `vendor/libcurl/<ver>/`.
  3. The profile covers: TLS 1.3 ClientHello with X25519MLKEM768 and X25519 key shares, GREASE, certificate compression (brotli),
     ALPS, ECH GREASE, extension set as Chrome; HTTP/2 SETTINGS, WINDOW_UPDATE, priority and pseudo-header order; header order per
     request kind; Accept-Encoding `gzip, deflate, br, zstd`. All captured from real Chrome (BX-3 rule 3), never typed in.
  4. zstd responses decode in the engine; a decode error is a normal network error on that request, never a blank page.
  5. Compression Dictionary Transport (RFC 9842) is a later step, not part of this item; note results only.
  6. When `chromeMatch` is off, the engine behaves like 0.7.5 (same UA rules, same Accept-Encoding as today).
- **How (spike):** (1) build libcurl.js with BoringSSL under Emscripten in a container on this VM (not the build PC); (2) TLS echo
  fixture in the rehearsal stack prints JA4 and the HTTP/2 fingerprint; capture Playwright Chromium's values; (3) compare; (4)
  measure wasm size, boot cost and handshake CPU on the Chromebook profile, main thread and `curlWorker`; (5) one probe run of
  `scripts/probe-challenges.mjs` on the BC-7 Google and Cloudflare rows from home, on vs off.
- **How (build):** BX-3 steps 2 to 5, then BX-4 fallback, then the BC-7 column "Chrome match on".
- **State:** `vendor/libcurl/<new ver>/`, `vendor/chromematch/profiles.json`, `scripts/build-libcurl.sh`,
  `scripts/chromematch-capture.mjs`, device key `limitless:chromematch:fallback:v1` (BX-4).
- **Edge cases:** HTTP/1.1-only and TLS 1.2-only sites must still connect; BoringSSL without assembly is slower: check handshake CPU
  on the Chromebook; the wasm grows the boot (boot size gate); main thread and Worker use the same profile; custom UA in Settings
  gets matching only for a supported Chromium major; a member on a Chrome major newer than our newest profile uses the newest.
- **Tests (failing first):** stack spec against the echo fixture (JA4 and HTTP/2 fingerprint equal captured Chrome per profile);
  zstd fixture page decodes; unit tests for profile choice (BX-3 list); speed A/B shows no row regressing in every run.
- **Pass line (spike):** fingerprints equal captured Chrome; wasm at most 2.5 MB (today 1.4 MB); boot at most +150 ms on the
  Chromebook profile; handshake CPU at most 1.5x today in the Worker. **Exit (build):** BC-7 challenge rate lower on the Google and
  Cloudflare rows with the switch on; sites suite at least as green; no speed row regressing in every run.
- **Rollback:** `LB_FEATURE_CHROMEMATCH=false`; 0.7.5 stays vendored until two releases after turn-on.

## EN-6 Compiled page rewriter
- **Status:** planned. **Likely time:** spike 6 to 8 h; build 30 to 45 h. **Tiers:** all. **Switch:** `features.wasmRewrite`
  (build `LB_FEATURE_WASMREWRITE`).
- **Why:** N82. Heavy first visits spend their time in our JavaScript rewriter on a 4-core ARM Chromebook; school Wi-Fi is fast
  (N87), so CPU is the limit. A Rust rewriter on oxc (MIT), compiled to WebAssembly, is how the newest proxy projects do it.
- **Rules:**
  1. Written fresh in this repo on oxc (MIT). Scramjet's code is not copied unless its license is read and recorded as compatible.
  2. Same output contract as today's rewriter: every rewriter unit and e2e test passes unchanged against both rewriters.
  3. Runs inside the existing Worker pool and writes the same rewrite cache entries (cache key gains the rewriter id so the two
     never mix; `rwVer` bumps when the switch flips).
  4. Any parse error or panic falls back to today's rewriter for that script, counted in the field numbers.
- **How (spike):** build a minimal oxc rewriter for the hottest rule set (identifier and property rewrites CL-15 already handles);
  run `scripts/rw-bench.mjs` on the official sites' largest bundles both ways in Node and in Chromium with the Chromebook profile.
- **State:** `rewriter/` (Rust crate), `vendor/rewriter/<ver>/` (built wasm, license notices), build script `scripts/build-rewriter.sh`.
- **Edge cases:** huge bundles over the wasm memory budget (fall back); scripts the JS rewriter handles by special case (keep a list,
  test each); source maps; inline event handlers; `eval` and `new Function` paths.
- **Tests (failing first):** the rewriter test corpus runs against both rewriters with identical output (or a documented equivalent
  form); a panic test proves the fallback; speed A/B.
- **Pass line (spike):** at least 2x faster on large bundles; identical test results on the corpus covered; wasm at most 1 MB; cold
  start at most 50 ms. **Exit (build):** official sites' cold shown time down on the Chromebook profile and the weekend run.
- **Rollback:** `LB_FEATURE_WASMREWRITE=false` (the JS rewriter is never removed while the switch exists).

## EN-7 New relay connection (HTTP/3 WebTransport)
- **Status:** planned. **Likely time:** spike 8 to 10 h (includes one school-day connect test by Boss); build 25 to 35 h.
  **Tiers:** paid first (our relay; free stays on public relays, N37). **Switch:** `features.h3Relay`, gate env `H3_RELAY` (0 = off).
- **Why:** N82, N87. One WebSocket carries all of a member's streams, so one slow or lost packet stalls every stream behind it, and
  a Wi-Fi access point change kills the socket. WebTransport gives each site connection its own QUIC stream and recovers faster.
- **Rules:**
  1. Pages stay encrypted end to end: TLS to the site stays in the member's browser (libcurl), exactly as today. The relay carries
     the same Wisp streams; only the pipe to the VPS changes.
  2. WebSocket stays the default and the fallback: try WebTransport, fall back to WebSocket on any failure, remember a failure per
     network for a day (key `limitless:h3relay:v1`). Nothing tries to get around a network that blocks QUIC (N87, no evasion).
  3. Second fallback option, also encrypted end to end: Wisp over an HTTP/2 streaming `fetch` (for networks that cut WebSockets but
     allow HTTPS). Built only if the spike shows WebSocket drops are common at school.
  4. Every gate rule applies unchanged on the new pipe: access token, caps, fair share, kill switch (2 s), metering, WISP ping.
  5. Server side is a small WebTransport front on the VPS feeding epoxy. Candidate: holyWisp (C, Wisp v1/v2 + WebTransport): use
     only after its license is read; else our own small bridge. nginx stays the TLS front for WebSocket. UDP 443 opens on the VPS
     firewall only after Boss's OK (QE4).
- **How (spike):** step 1 go / no-go: a tiny test page (behind the gate) that tries a WebTransport connect to a test endpoint on the
  VPS and reports success, time to connect and drops; Boss opens it at school and at home (EN-4 kit). If QUIC is blocked at school,
  the spike stops and only rule 3 is looked at. Step 2: route one test member's Wisp over WebTransport on the rehearsal stack and
  compare page shown times and the cost of a forced drop.
- **State:** `deploy/relay-vps/` (new service, profile `h3relay`, off by default), gate env `H3_RELAY`, device key above.
- **Edge cases:** QUIC blocked or throttled (FortiGuard often blocks UDP 443); network change mid-page; the VPS CPU cost of QUIC
  (2 vCPU; SV-0 budget, 70 percent evening peak rule); members on non-Chromium browsers (no WebTransport: WebSocket only).
- **Tests (failing first):** stack spec that blocks UDP and proves the fallback within 2 s; gate tests that kill, cap and meter on
  the new pipe; speed A/B on the rehearsal stack.
- **Pass line (spike):** connects on at least 90 percent of school tries; and either page shown time improves 10 percent on 3
  official sites or the cost of a dropped connection halves. **Exit (build):** field drops per hour down for paid members.
- **Rollback:** `H3_RELAY=0` and `features.h3Relay=false`; the WebSocket path is untouched.

## EN-8 Slimmer VPS path
- **Status:** planned. **Likely time:** spike 3 to 4 h; build 10 to 20 h. **Tiers:** paid (our relay). **Switch:** gate env
  `WISP_LEAN` (0 = today's guard) for option A; option B gets its own switch if chosen.
- **Why:** N82. Every byte crosses two WebSocket hops on a 2 vCPU box: relaygate (Node `ws`, parses each Wisp frame in
  `limitless-gate/src/wisp.ts` for metering, caps and the kill switch) and epoxy-server. Less work per MB means more room for
  members and server helpers at the evening peak.
- **Rules:**
  1. Measure first: added round trip and CPU per MB for the relaygate hop vs a direct epoxy socket, using the `relay-loadtest`
     service in `deploy/relay-vps/docker-compose.yml` and the MS-5 sampler.
  2. Option A (gate code only): after a stream's CONNECT is checked, DATA frames are counted from the frame header length and passed
     on without a full parse; caps, fair share and the kill switch keep working.
  3. Option B (bigger): the access check moves to a token check at the relay, the gate only mints tokens and meters. epoxy-server is
     AGPL: our change to it is published as AGPL with this repo's relay folder; the gate stays proprietary and never contains epoxy
     code (AGPL boundary). Option B needs Boss's yes after the spike numbers.
  4. Pick A or B by the numbers; nothing ships that loosens the kill switch (2 s) or metering.
- **State:** `limitless-gate/src/wisp.ts`, `src/frames.ts` (A); `deploy/relay/` (B).
- **Edge cases:** frames split across WebSocket messages; a revoked member mid-stream; bandwidth backpressure (`pause()`/`resume()`).
- **Tests (failing first):** gate Vitest: a lean-path stream is still killed within 2 s, metered to the byte and capped; loadtest
  before / after.
- **Pass line (spike):** a build is worth it if CPU per MB can drop at least 30 percent or the added round trip at least 5 ms.
  **Exit (build):** the same numbers in the real-VPS lane (22:00 to 06:00, inside 50 GB).
- **Rollback:** `WISP_LEAN=0` (A); redeploy the previous relay image (B).

## D. Sources (web, 2026-12-19; "unverified" = primary source not read)
- libcurl.js changelog (0.7.5 is the newest release): https://cdn.jsdelivr.net/npm/libcurl.js@0.7.5/CHANGELOG.md
- Post-quantum key share as a bot signal (third party): https://scrapfly.io/blog/posts/post-quantum-tls-bot-detection
- JA4 at Cloudflare: https://developers.cloudflare.com/bots/additional-configurations/ja3-ja4-fingerprint/ and https://blog.cloudflare.com/ja4-signals/
- JA4 bot detection study: https://arxiv.org/html/2602.09606
- Cloudflare challenge troubleshooting: https://developers.cloudflare.com/cloudflare-challenges/troubleshooting/
- HTTP/2 fingerprint format (Akamai): https://www.blackhat.com/docs/eu-17/materials/eu-17-Shuster-Passive-Fingerprinting-Of-HTTP2-Clients.pdf
- curl_cffi impersonation targets: https://curl-cffi.readthedocs.io/en/v0.11.4/impersonate.html
- BoringSSL Emscripten support: https://boringssl.googlesource.com/boringssl.git/+/356a9a0895bbda5e78f5627dd546d4f09c380166
- Scramjet WASM rewriter on oxc (docs mirror, license unverified): https://www.mintlify.com/mercuryworkshop/scramjet/advanced/wasm
- oxc (MIT): https://github.com/oxc-project/oxc
- holyWisp (Wisp v1/v2 + WebTransport, license unverified): https://github.com/Fracital/holyWisp/wiki
- WebTransport over HTTP/3 draft: https://datatracker.ietf.org/doc/html/draft-ietf-webtrans-http3-17
- Wisp v2 extensions (wisp-mux): https://docs.rs/wisp-mux/5.0.0/src/wisp_mux/extensions/mod.rs.html
- zstd in Chrome / shared dictionaries: https://developer.chrome.com/blog/shared-dictionary-compression and RFC 9842 https://datatracker.ietf.org/doc/rfc9842/

Last verified: 2026-12-19
