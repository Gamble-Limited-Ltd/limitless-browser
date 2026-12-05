# Web survey: speed levers for an in-browser WISP/libcurl.js proxy (2026-11-28)

Method: web search plus page fetches. "Unverified" marks claims I could not confirm from a primary source. No benchmark numbers are invented; where none exist the report says so.

## 1. libcurl.js and epoxy-tls

### 1.1 libcurl.js changelog after 0.7.0 (this version line is what Limitless pins)
Source for all rows: https://cdn.jsdelivr.net/npm/libcurl.js@0.7.5/CHANGELOG.md
- 0.7.5 (10/21/26): newest curl, cJSON, nghttp2; CA bundle update; fix for compromised CA certs. Newest release seen, nothing speed related.
- 0.7.4 (12/1/25): `libcurl.wasm` exported in npm package; `.onion` allowed; newer curl and brotli.
- 0.7.3 (10/28/25): new API option to control the HTTP protocol version (README section "Changing the HTTP Version": https://cdn.jsdelivr.net/npm/libcurl.js@0.7.5/README.md).
- 0.7.1 (5/2/25): Mbed TLS and curl built with `-O3`; "better performance", bundle slightly larger.
- 0.7.0 (1/24/25): TLS backend switched WolfSSL to Mbed TLS; WASM 1.4 MB to 1.2 MB.
- 0.6.22 (1/10/25): Emscripten 64-socket cap removed.
- 0.6.19 / 0.6.18 (11/1/24, 10/29/24): "improve download speeds even more by reducing memory copies"; earlier "increasing libcurl's internal buffer size and listening directly for websocket messages". No numbers published.
- 0.6.17 (10/24/24): per-host connection limit, default 6 (same as browsers).
- Not found in the changelog: zstd response decoding (README only lists Brotli and gzip), HTTP/3, a "connect-only" API. README does offer raw TLS sockets (`CurlSocket`-style API under "Using TLS Sockets") for custom protocols.
- README feature claims (https://cdn.jsdelivr.net/npm/libcurl.js@0.7.5/README.md): HTTP/2 proxying, "low latency via multiplexing and reusing open connections", TLS 1.3, works in workers without COOP/COEP headers, 552 KB compressed, Brotli and gzip. `libcurl.transport = "wisp"` is described as "the default and the fastest option". Claims are the author's; no benchmark.
- Fit: HTTP/2 over one TLS connection per host is already available via the 0.7.3 version option; the useful speed gain from libcurl.js itself is small and incremental (built -O3, fewer copies). Verdict: stay on latest 0.7.x, no wait-for-new-release lever.

### 1.2 epoxy-tls (Rust to WASM TLS client + Rust Wisp server)
- What: "encrypted proxy for browser javascript"; TLS inside WASM over Wisp; also a Rust Wisp library and "performant Wisp server". https://raw.githubusercontent.com/MercuryWorkshop/epoxy-tls/multiplexed/README.md
- Size claim: about 200 KB vs 552 KB for libcurl.js in a third-party comparison table (methodology unknown). https://github.com/KTibow/copilot-vibe-coding-http-test/pull/1/files
- No head-to-head epoxy vs libcurl.js benchmark exists that I could find (searched; only docs). Scramjet docs say the epoxy transport "uses WebTransport for improved performance" and needs Chromium, falling back to bare: vendor claim, unmeasured. https://www.mintlify.com/mercuryworkshop/scramjet/advanced/transport-integration
- Fit: switching client TLS stack is a rewrite of the network layer with no published win. Verdict: do not switch on speculation; if tried, run our own A/B on a Chromebook.

## 2. WISP protocol and servers

### 2.1 Protocol facts
Source: https://raw.githubusercontent.com/MercuryWorkshop/wisp-protocol/v2/protocol.md (v2.1) and /main/protocol.md (v1.2).
- Framing: 1 byte type + 4 byte stream ID (little-endian) + payload = 5 bytes per packet. CONNECT carries stream type, port, hostname.
- Latency trick already in spec: client may send DATA right after CONNECT without waiting for the server (no round trip before first byte).
- Flow control: server sends CONTINUE with a buffer size counted in packets; client decrements per DATA packet and stops at zero until the next CONTINUE. Server send buffer is "predetermined and the same for every stream". Consequence: per-stream throughput is capped by (buffer packets x packet size) / RTT. Larger WebSocket messages or a larger server buffer raise the ceiling (my inference from the spec; not a published number).
- v2 adds a handshake on stream ID 0 with extensions: 0x01 UDP, 0x02 password auth (plaintext; crate docs warn of that), 0x03 key auth (inferred from "password and key authentication" text), 0x04 server MOTD. UDP is optional in v2 (mandatory in v1.2). https://docs.rs/wisp-mux/5.0.0/src/wisp_mux/extensions/password.rs.html , https://github.com/MercuryWorkshop/wisp-protocol (major versions summary)
- Fit: v2 adds no speed features (no compression, no priority). Verdict: protocol is not the bottleneck; framing overhead is 5 bytes per packet, negligible. Per-stream window is the knob to check.

### 2.2 Server throughput (wispmark, community benchmark by the protocol authors)
Source: https://github.com/MercuryWorkshop/wispmark (current results, Ryzen 9 5950X, 20 s, localhost: loopback, so CPU-bound, not network-bound).
- wisp-server-node 1131 MiB/s; wisp-js 1288; wisp-server-python 1229 (single client) up to 4676 (5x10, mux client); epoxy-server single thread 1653; epoxy-server multithread 1514 to 4142; go-wisp 1589 to 3396.
- Older run on 4-core EPYC 7763: node about 440-540 MiB/s, python 487-720, epoxy 545-782 (Sept 2024 table). Same page, "Old Results".
- Takeaway: every server does hundreds of MiB/s on one core on loopback. A 2 vCPU VPS is limited by its NIC and the TCP path, not the Wisp server. wisp-server-node is deprecated by its own README ("security and stability issues, use wisp-js/server"): https://cdn.jsdelivr.net/npm/wisp-server-node@1.1.8/README.md
- Fit: no server swap needed for speed; pick by safety and CPU headroom. Verdict: server choice is a non-lever.

## 3. How other browser proxies handle speed

| Project | Where rewriting happens | Interception | Published speed numbers |
|---|---|---|---|
| Ultraviolet | client, in service worker (uv.sw.js) plus client hooks; rewriter covers HTML/JS/CSS | service worker, bare or bare-mux transport | none (README says "high speed", no figures); project says unmaintained, superseded by Scramjet. https://github.com/titaniumnetwork-dev/Ultraviolet/ |
| Scramjet | client in SW; JS rewriter is Rust/WASM (OXC parser), WASM instances pooled; HTML via htmlparser2 | service worker | none; has a `rewriterLogs` flag to time rewrites; docs note URL rewriting of big documents "can be expensive". https://www.mintlify.com/mercuryworkshop/scramjet/advanced/rewriters , https://mintlify.com/mercuryworkshop/scramjet/concepts/service-worker |
| Rammerhead | server-side, using testcafe-hammerhead, with server sessions | server proxy | none; changelog notes a huge server slowdown fixed by lowering the Brotli compression level, and memory spikes fixed by replacing localStorage handling. https://cdn.jsdelivr.net/npm/rammerhead@1.2.64/CHANGELOG.md |
| Corrosion | not found in search; skipped | - | - |

- Transports: bare-server (server makes the request, so TLS ends at the server), wisp, epoxy, libcurl, via bare-mux. https://github.com/MercuryWorkshop/bare-mux (marked deprecated in favour of proxy-transports per one README). No transport-vs-transport benchmark found.
- What none of them publish: cache hit rates, rewrite cost per KB. Scramjet's move to a Rust/WASM JS rewriter is the clearest signal that JS rewriting CPU is the cost the community optimizes (claim from their docs, not measured).
- Fit: our token-level rewriter in workers is the same class of fix. Server-side rewriting (Rammerhead style) moves CPU to a 2 vCPU VPS: a poor trade at many users. Verdict: keep client-side; borrow "pool rewriter instances" and "time rewrites per resource" ideas.

## 4. Browser platform features (Chrome stable / ChromeOS)

### 4.1 Compression Dictionary Transport (RFC 9842)
- What: server marks a response `Use-As-Dictionary`; later responses are compressed against it (shared Brotli or Zstd), negotiated via `Available-Dictionary`. Shipped in Chrome 130 (late 2024), Edge too; Firefox preview; Safari no. https://developer.chrome.com/blog/search-compression-dictionaries , https://www.rfc-editor.org/rfc/rfc9842.html , https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Compression_dictionary_transport
- Effect: Google Search saw average HTML payload 23% smaller than plain Brotli across Chrome users (single first-party figure). https://developer.chrome.com/blog/search-compression-dictionaries
- Catch for a proxy: it only helps hops the browser itself negotiates. Our browser talks to the origin through libcurl.js inside WASM, so the browser feature does not apply to origin responses. It could apply to the hop browser to our own static host/relay (our own assets, or rewritten-asset cache served from our origin), and on the proxy side we could implement dictionaries ourselves between relay and client (needs custom code in WASM/JS, not a browser feature).
- Fit: Verdict: low for origin pages; medium only for our own bundles (the rewriter, WASM, app JS) across releases.

### 4.2 WebTransport vs WebSocket; HTTP/3 on the relay hop
- WebTransport: Chrome since 97; now Baseline 2026 per MDN/web.dev (Safari 26.4 reported); lacks the mature server ecosystem. https://developer.mozilla.org/docs/Web/API/WebTransport_API , https://web.dev/blog/baseline-digest-mar-2026 , https://caniuse.com/mdn-api_webtransport
- Effect: removes TCP head-of-line blocking and has a faster QUIC handshake (Chrome docs, claim). One hobby benchmark found almost no difference on a reliable network and WebSocket degrading under 15% loss. https://github.com/Sh3b0/realtime-web , https://developer.chrome.com/docs/capabilities/web-apis/webtransport
- School Wi-Fi often drops UDP/QUIC; no data from sources either way (not researched further, performance only).
- WebSockets over HTTP/3 (RFC 9220): a 2023 Google engineer said Chromium could not safely use it on H3 then; current status unverified. https://lists.w3.org/Archives/Public/ietf-http-wg/2023JanMar/0021.html
- WebSocketStream (backpressure for sends, Chrome only; shipping status unclear): https://developer.chrome.com/docs/capabilities/web-apis/websocketstream.md.txt
- Fit: Verdict: not now. Gain appears only on lossy links and needs a new relay protocol path; Wisp has no WebTransport mapping in the spec I read.

### 4.3 V8 code cache: SW/Cache Storage vs blob: URLs
- Chrome has an in-memory Isolate cache (80% hit rate in the wild) and an on-disk code cache attached to HTTP-cache entries, filled on the second/third load ("cold, warm, hot"). https://v8.dev/blog/code-caching-for-devs
- Changing a script (200 instead of 304) resets its cache; V8 advises few deploys. Same source.
- Service worker cache has "slightly different heuristics" (own section in that post; detail not captured by my fetch, read it before relying on it). Chromium history: code cache from SW worked only when the Response came from Cache Storage, not for synthetic `new Response()` bodies (a commit extending to pass-through responses was reverted). https://chromium.googlesource.com/chromium/src.git/+/fcdae8ac98ca623b2f0d6b13376defa2888a1b17
- blob: URLs: I found no source on whether they get on-disk code cache. Unverified. The Isolate cache is keyed by source text so identical text reused in the same process can hit it.
- Because rewritten JS is generated, a cache only helps if rewritten output for the same input is byte-identical and served with a stable URL via Cache Storage (SW lane) or HTTP cache. Rewritten third-party libraries (jQuery, React, CDNs) repeat across sites.
- Fit: Verdict: medium-high potential, but only through the SW lane; measure compile time share first.

### 4.4 Speculation Rules and prerender in iframes
- Chrome defers cross-origin iframes in prerendered pages until activation; opt-in via the `Supports-Loading-Mode: prerender-cross-origin-frames` header; origin trial around M147-148, shipping status unclear. https://developer.chrome.com/blog/prerender-pages , blink-dev: https://groups.google.com/a/chromium.org/g/blink-dev/c/CyGHPL8Z6IY
- Fit: prerender works on URLs in the parent app, but proxied pages are generated in-tab (blob/iframe), so no. Verdict: irrelevant unless proxy pages become real URLs; our own pre-fetch of linked pages through the proxy is the equivalent and is already ours to build.

### 4.5 Early Hints (103)
- Chrome 103+. Shopify: LCP 500 ms+ faster at p50; Cloudflare: 6% p50 and 16% p75 LCP on desktop, 30% in early beta; Shopify warns over-hinting hurt mobile. https://performance.shopify.com/blogs/blog/early-hints-at-shopify , https://blog.cloudflare.com/early-hints-performance/ , https://developer.chrome.com/docs/web-platform/early-hints
- Fit: needs the browser to receive 103 from a real HTTP response; our responses are generated by script. Verdict: no. The in-app analog is: start fetching subresources the moment the HTML head streams in.

### 4.6 fetchLater, scheduler.yield / postTask
- fetchLater shipped Chrome 135 (2025-04-01); beacon only, response ignored; 128 KiB quota. https://caniuse.com/mdn-api_window_fetchlater , https://developer.mozilla.org/en-US/docs/Web/API/Window/fetchLater
- scheduler.yield: Chrome 129, Firefox 142, no Safari; part of the Prioritized Task Scheduling API with postTask. https://developer.chrome.com/blog/use-scheduler-yield
- Fit: fetchLater: no (we need responses). scheduler.yield: yes for the rewriter/main thread to keep input responsive; improves responsiveness (INP), not load time. Verdict: cheap win for jank, no speed gain claimed.

### 4.7 OPFS for caches
- Only measured number found: one blog, 100 MB write 90 ms (OPFS sync handle, workers only) vs 850 ms IndexedDB. https://dev.to/helloashish99/opfs-the-browsers-built-in-filesystem-explained-o5i . A product team moved large project files from Cache API to OPFS for arbitrary-offset reads: https://barndoors.lumafield.com/3x-faster-project-loads-with-the-origin-private-file-system/
- Chrome's own guidance: Cache API for Request/Response pairs, OPFS for file-like data. https://developer.chrome.com/docs/ai/cache-models
- Caveat: Cache API bodies are the only place that interacts with V8 code cache (see 4.3). Fit: OPFS good for big payloads (downloads, WASM, media chunks); Cache API for scripts. Verdict: use OPFS for large blobs, not for scripts.

### 4.8 WASM threads / SIMD (cross-origin isolation)
- Threads need SharedArrayBuffer, so cross-origin isolation (COOP: same-origin + COEP require-corp or credentialless). https://web.dev/articles/coop-coep , https://developer.chrome.com/blog/enabling-shared-array-buffer
- Important cost: COEP means every cross-origin subresource needs CORP/CORS or credentialless. A proxy page iframe would need the same, and rewritten sites would break. libcurl.js says it works "in web workers without needing special permissions or headers" (README). Source for SIMD requirement not fetched; SIMD itself needs no isolation (my knowledge, unverified here).
- Fit: Verdict: no for threads. SIMD-built rewriter/crypto is possible without isolation but gains unmeasured.

### 4.9 Memory on 4 GB Chromebooks
- ChromeOS discards background tabs under pressure; victims ordered by recency buckets and memory; foreground last. https://www.chromium.org/chromium-os/chromiumos-design-docs/out-of-memory-handling , https://chromium.org/chromium-os/chromiumos-design-docs/tab-discarding-and-reloading
- Secondary article (unverified): ChromeOS idles near 1 GB, 10 tabs near 1.4 GB, moderate-pressure discards on RAM at or under 8 GB. https://www.starryhope.com/chromebooks/4gb-chromebook-trap-2026/
- Fit: our WASM (1.2 MB) is small; the cost is per-tab renderer memory. Verdict: cap workers and cached blobs; do not hold big parsed ASTs.

## 5. Server-side helpers on a small VPS

### 5.1 Image transcoding (libvips / sharp)
- One author's tests (1080p): WebP about 90 ms, ~20% CPU, ~200 MB RAM; AVIF (libaom default) 1-4 s, ~400% CPU, 4000px peak about 2.5 GB RAM. https://dev.to/serhii_kalyna_730b636889c/avif-encoding-speed-the-numbers-nobody-talks-about-a2h
- Other sources: AVIF default speed about 47x slower than WebP at same image, over 500x at slowest; CMS test WebP 0.33 s, AVIF 1.43 s, AVIF fast 0.39 s (file 2.8-3.9 MB vs 0.98 MB, mismatched quality); another puts AVIF at about 7x slower on libvips with 50 real images. https://www.phoca.cz/magazine/1483-avif-vs-webp-in-a-cms-why-webp-is-the-better-choice , https://dev.to/serhii_kalyna_730b636889c/i-benchmarked-17-image-conversions-on-my-production-server-some-results-were-not-what-i-expected-1j4f
- Chrome decodes both. Fit: on 2 vCPU/2 GB, AVIF at default effort is a CPU and RAM hazard under concurrency (2.5 GB peak > box). WebP is about 20x cheaper. Verdict: WebP (effort low) only, with caching of results and a queue; AVIF only with fast speed settings and size caps, or pre-seeded offline.

### 5.2 TCP tuning
- Cloudflare: BBR + fq + `tcp_notsent_lowat` 16 KB (Linux 4.9+) for HTTP/2 prioritization; also a post on `tcp_rmem` limiting throughput on high-RTT paths. https://blog.cloudflare.com/http-2-prioritization-with-nginx/ , https://blog.cloudflare.com:2096/optimizing-tcp-for-high-throughput-and-low-latency
- Nothing found measuring this for WebSocket streams specifically. Mechanism (my reasoning): BBR helps on lossy/long-RTT paths; `tcp_notsent_lowat` keeps the send queue short so a multiplexed socket's small, urgent frames are not stuck behind bulk data: useful for Wisp since all streams share one TCP connection.
- BBRv3 drafted: https://datatracker.ietf.org/doc/draft-ietf-ccwg-bbr/
- Fit: Verdict: cheap to try (sysctl). Needs an A/B with page-load plus a bulk download on one socket.

### 5.3 Cloudflare in front of WebSockets
- WebSockets are supported; idle connections are closed, and only Enterprise can change the timeout; a forum post says 100 s (unofficial); keepalive pings fix drops. https://developers.cloudflare.com/network/websockets , https://community.cloudflare.com/t/cloudflare-websocket-timeout/5865
- No latency figure found. Extra hop adds Cloudflare edge TLS termination and one more proxy buffer (my inference).
- Terms: the old Section 2.8 was removed May 2023; a CDN-specific term remains: outside Enterprise, serving video and other large files through the CDN needs Cloudflare's own paid services (Stream, Images, R2), with action possible for "a disproportionate percentage" of such content. https://blog.cloudflare.com/updated-tos/ , https://www.cloudflare.com/service-specific-terms-application-services , https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/index.md
- A localized copy of the Self-Serve Subscription Agreement lists, among prohibited uses, "use the Services to provide a virtual private network or other similar proxy services". Snippet only; read the English text before deciding. https://www.cloudflare.com/sv-se/terms
- Fit: Verdict: red flag. A relay that carries bulk proxy traffic matches both clauses (proxy service, large non-HTML data). Keep heavy traffic off Cloudflare's proxied path (grey-cloud or direct IP), use Cloudflare only for static assets.

## Priority guess (performance only, for Limitless)
1. Cache rewritten third-party scripts byte-stably in Cache Storage via the SW lane (4.3): biggest repeat-visit win, needs measurement of compile cost first.
2. Check per-stream flow-control window and WebSocket message size (2.1); BBR/fq/notsent_lowat A/B on the VPS (5.2).
3. WebP-only transcoding with caching; avoid AVIF default effort on 2 vCPU (5.1).
4. scheduler.yield in rewrite loops for responsiveness (4.6).
5. Keep large proxy traffic off Cloudflare's proxy (5.3).
Skip: WebTransport, Early Hints, prerender, wasm threads, switching to epoxy without an A/B.

## Gaps I could not close
- libcurl.js numbers on HTTP/2 reuse, epoxy vs libcurl.js benchmark, Corrosion architecture, V8 code-cache behavior for blob: URLs, exact SW-cache heuristic text, WebSocket-over-H3 current Chrome status, Cloudflare's WebSocket latency effect and the English proxy/VPN clause.
