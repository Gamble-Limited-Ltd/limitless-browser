# EN-1 spike result: Chrome-matching TLS engine (2026-12-21)

Switch `features.chromeMatch` stays OFF everywhere. Spec: `docs/2.0/specs/15-engine.md` EN-1. Survey and steps 1 to 3: `docs/2.0/research/BX3-SURVEY.md`.

## What was built
- Steps 1 to 3 (earlier, on main): reproducible BoringSSL + zstd + curl-impersonate build of libcurl.js (`vendor/libcurl/0.7.5-bssl1/`), `vendor/chromematch/profiles.json` (Chrome 153 and 156), main-thread session `LB_chromeMatch.swap`, BX-4 per-site fallback.
- Step 4 and the Worker path (this branch, `item/en1-worker`): with `curlWorker` on, `LB_chromeMatch.swap(url, lbWorkerSession)` asks `app/curl-worker.js` for a matched session. The Worker fetches the engine source itself, runs it with `window` hidden for the Emscripten load, boots its own wasm instance and its own router, and applies the profile the page picked (`profileFor()`, the same one the main thread uses). If the Worker is down or fails the matched start, the page boots the main-thread engine; if that fails, the old path (BX-4). No second glue file was needed: the engine source is loaded the same way the main thread already does (`new Function`), so `scripts/extract-libcurl-glue.mjs` is untouched. With the switch off nothing new loads (`tests/e2e/bx3-off-loads-nothing.spec.js`, now also with `curlWorker` on).
- Tests (failing first, the Worker test failed with `viaWorker 0` before the change): `tests/e2e/en1-worker-chromematch.spec.js` (JA4 and Akamai HTTP/2 string through the Worker equal the captured Chrome 156; zstd body decodes; HTTP/1.1-only plus TLS 1.2-only server connects), `bx3-off-loads-nothing.spec.js` (Worker, switch off), existing `bx4-fallback`, `curlworker` specs green. Measure harness `tests/e2e/en1-measure.spec.js` (needs `LB_EN1_MEASURE=1`), probe `scripts/en1-probe.mjs`.

## Numbers against the pass lines
Run on this VM (Playwright Chromium, loopback WISP relay). CDP cannot throttle Workers, so Worker numbers are 1x and the ratio is what counts; page-thread numbers use the 4x CPU profile. Real Chromebook numbers are Boss's weekend run: not measured.

| Pass line (EN-1) | Result | Verdict |
|---|---|---|
| Fingerprints equal captured Chrome | JA4 `t13i1516h2_8daaf6152771_cb7bf5808d99` and Akamai `1:65536;2:0;4:6291456;6:262144\|15663105\|0\|m,a,s,p` equal the capture for 153 and 156, now also through the Worker | pass |
| wasm at most 2.5 MB | 2,016,764 bytes (old 1,407,988); loads only with the switch on, not in the precache | pass |
| Boot at most +150 ms on the Chromebook profile | page load +42 ms median at 4x CPU, +44 ms at 1x (10 boots per cell, Worker path, matched session ready within the 3 s after load). Main-thread long tasks +75 ms at 4x (noisy: +177 at 1x). Cold start of the engine inside the Worker 413 ms at 1x, off the main thread. | pass on this VM; a real Chromebook Worker is slower, not measured |
| Handshake CPU at most 1.5x today in the Worker | time to the certificate verdict on a fresh connection, 15 reps: EC cert matched 22.6 ms vs old 28.0 ms (0.81x); RSA-2048 cert 32.0 vs 40.9 ms (0.78x); main-thread engine 0.85x EC, 0.70x RSA. Full handshake plus GET matched: 18.9 ms (EC), 26.2 ms (RSA). Matched is not slower than mbedTLS here. | pass on this VM; asm-less BoringSSL on an ARM Chromebook not measured |
| zstd decodes; HTTP/1.1-only and TLS 1.2-only connect | 5,000-byte zstd body decodes through the Worker; the fixture speaks HTTP/1.1 over TLS 1.2 only | pass |
| BC-7 challenge rate lower on Google and Cloudflare rows | see probe below: 0 of 20 challenged with the old engine and 0 of 20 with the matched engine from this machine | not decidable from here |
| Sites suite at least as green, no speed row regressing in every run | item gate `--features chromeMatch=true` (2026-12-21 1:03 PM, report `2026-12-21_1303-637c8ab`): speed 0 fail, 17 inconclusive of 32 (daytime); sites 24/46 vs base 19/46, regressed only `connect` swaps (duolingo, mdn, twitch). Off-path rerun (6:37 PM, report `2026-12-21_1837-637c8ab`): sites 25/46 vs 19/46, only duolingo (`script`, also fails on older builds). e2e: 1 then 4 different load flakes (tab cap Escape; chunkTasks timing, chromebook profile), each passes alone (8 of 8, 15 of 15) | pass (same judgment as the 1.11.0 turn-ons) |

The old-engine handshake cannot skip certificate verification, so the handshake comparison stops at the certificate verdict for both engines (the matched engine's `_noVerify` is smoke-only and never in `profiles.json`).

## Probe (step 5)
`scripts/probe-challenges.mjs` shells out to system curl, so neither of the app's engines is in it and it cannot show on vs off. `scripts/en1-probe.mjs` does the A/B: plain GETs through each engine (old 0.7.5, and 0.7.5-bssl1 with the Chrome 156 profile), same Chrome 156 header set, a local WISP forwarder so the traffic leaves from this machine and not the VPS, no cookies, 1.5 s apart, 5 reps per URL, verdict by the app's own detector. No CAPTCHA solving, no clicks. Rows: `www.google.com/`, `www.google.com/search?q=weather`, `www.cloudflare.com/`, `discord.com/`. Result: all 20 requests per engine came back 200 with no challenge, so this machine's address is not challenged by either row and the test cannot tell the engines apart. The decisive run needs an address that gets challenged today (the VPS or a school network): not run, it needs the relay.

## Open items
1. **Close crash: found and fixed in this branch.** Calling `session.close()` on a matched session in the same tick that its last response finished crashed the headless Chromium renderer ("Target crashed"), on real hosts (Google, Cloudflare) and on loopback; with 50 ms or more between the response and the close it did not. The cause is upstream libcurl.js: a request's deferred `remove_request_now` and the session's `close_now` both ran `_request_cleanup` on the same pointer (double free; the old engine survives it, the BoringSSL build does not). Fix: `remove_request_now` returns when the request is no longer in `requests_list`, added to `scripts/libcurl-build/glue/apply.sh` and to the vendored `vendor/libcurl/0.7.5-bssl1/libcurl.js` (JS only, the wasm is unchanged). Test (failed before, passes now): `en1-worker-chromematch.spec.js` "close() right after a response does not crash the page". The app itself closed 500 ms after idle, so the crash was not seen through the app path.
2. Real Chromebook run: boot, Worker cold start (413 ms here at 1x) and handshake CPU on the ARM device; recapture the profile from the ChromeOS Chrome major.
3. Challenge A/B from a challenged address (VPS or school network), via `scripts/en1-probe.mjs`.
4. The profile's trust-anchors order is not permuted per connection (JA4 and Akamai do not see it).
5. The four "regex did not match" libcurl.js patch fragments (unchanged behaviour so far).

## Recommendation
Build on, switch stays off: fingerprint, size, boot and handshake lines pass on this VM, the Worker path works and the close crash is fixed; get the Chromebook numbers and a challenged-address A/B before any turn-on.

## Challenge A/B from the VPS address (2026-12-21)

`ssh -N -D` tunnel to the relay box, `scripts/en1-probe.mjs --socks=...`, 5 plain GETs per site and engine, 1.5 s apart.

| Site | Old engine | Matched engine |
|---|---|---|
| fortnite.com | bot check 5 of 5 (403) | let through 5 of 5 (302 to its own login page) |
| reddit.com, old.reddit.com | blocked (403) | blocked (403): the address itself, no engine changes that |
| google.com, search | 302 to google.com.hk | same: Google places our address in Hong Kong; not a bot check |
| duckduckgo, cloudflare, discord, roblox, chatgpt, coolmathgames, poki, kahoot | ok 5 of 5 | ok 5 of 5 |

One site better, none worse. Decision (Boss, 2026-12-21): on for the owner's account only, everyone else after the Chromebook numbers.
