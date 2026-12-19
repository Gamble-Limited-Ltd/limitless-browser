# BX-3 step 1: survey of TLS paths for Chrome-matching connections (2026-12-19)

Scope (Boss decisions N1/N2): make OUR connections match the member's OWN Chrome major. Nothing else.
Sources are clones of the repos below plus their READMEs (read 2026-12-19).

## How libcurl.js 0.7.5 is built today
Source: https://github.com/ading2210/libcurl.js (commit 2b6cff8, `client/build.sh`, `client/tools/*.sh`).
- Emscripten from the distro package (README: `apt install emscripten`), no pinned version. `-Oz -flto`, `-sALLOW_MEMORY_GROWTH`.
- C glue `client/libcurl/*.c` links: curl 8.23.0 (fork https://github.com/ading2210/curl branch `8.23.0-patched`, a 6-hunk patch:
  `CURLOPT_IGNORE_ONION`, no pipe2 probe, typecheck off on emscripten), **mbedTLS 3.6.7**, nghttp2 1.70.0, zlib 1.3.2, brotli 1.2.0, cJSON 1.7.19.
- Network goes through a WebSocket "wisp" client (https://github.com/MercuryWorkshop/wisp-client-js), TLS runs inside the wasm.
- Our vendored `vendor/libcurl/0.7.5/libcurl.wasm` is 1,407,988 bytes.

## Candidates
| | License | ClientHello control | wasm feasibility | Size (est.) | H2 control |
|---|---|---|---|---|---|
| (a) BoringSSL + curl-impersonate patches | BoringSSL: Apache-2.0 (ISC/OpenSSL-style parts); curl-impersonate (lexiforest fork): MIT; curl: curl licence | Full: cipher list, curves, sig algs, ALPS (old and new codepoint), cert compression, record_size_limit, GREASE, extension order and permute, key share limit, delegated creds, ECH | Builds with emscripten (proved below): asm off, cmake, `ssl` and `crypto` targets | see "Result" | `CURLOPT_HTTP2_SETTINGS`, `HTTP2_WINDOW_UPDATE`, `HTTP2_PSEUDO_HEADERS_ORDER`, `HTTP2_NO_PRIORITY`, `HTTP2_STREAMS`, `HTTPHEADER_ORDER` in the curl patch, using stock nghttp2 public API |
| (b) mbedTLS 3.6.7 (today) | Apache-2.0 or GPL-2.0+ | Cipher suite order: yes (`mbedtls_ssl_conf_ciphersuites`). Groups, sig algs: yes. Extension order: fixed in code. GREASE: none. ALPS, cert compression: not implemented. record_size_limit: TLS 1.3 only (header comment). Cannot reach Chrome's JA3/JA4 | already builds | smallest (today) | only what stock curl exposes: no SETTINGS order, no pseudo-header order |
| (c) wolfSSL | GPL-2.0-or-later or paid | some extension toggles, no GREASE/ALPS; curl-impersonate carries a wolfssl.c hunk but no maintained Chrome profile | untested | mid | same as (b) |
| (c2) curl-impersonate original (lwthiker) | MIT | Chrome up to ~116 only, last commit 2024-03 | no | n/a | partial |
| (c3) own BoringSSL patches | n/a | same as (a) | n/a | n/a | n/a (months of work, drift every Chrome release) |

Maintenance matters: https://github.com/lexiforest/curl-impersonate is active (commit a30b3d8, 2026-12-13, curl 8.23.0, same curl version as libcurl.js, Chrome profiles up to 154, README), the original lwthiker repo is stale.

## What the patches change (lexiforest patches/, 17.8k lines, mostly curl)
- `boringssl.patch` (1.6k lines): `ssl/extensions.cc`, `handshake_client.cc`, `ssl_cipher.cc`, `ssl_lib.cc`, `ssl_privkey.cc`, `tls1.h`, `ssl.h`: record_size_limit, ALPS codepoint choice, cert compression list, extension order, GREASE switches, key share limit, delegated credentials, legacy cipher suites BoringSSL removed.
- `curl.patch`: new options (`CURLOPT_SSL_ENABLE_ALPS`, `SSL_CERT_COMPRESSION`, `TLS_EXTENSION_ORDER`, `TLS_GREASE`, `TLS_RECORD_SIZE_LIMIT`, `SSL_SIG_HASH_ALGS`, `SSL_EC_CURVES`, `SSL_PERMUTE_EXTENSIONS`, `HTTP2_*`, `HTTPHEADER_ORDER`, `CURLOPT_IMPERSONATE`), `lib/impersonate.c` (profile table in C), `lib/http2.c` (SETTINGS, WINDOW_UPDATE, pseudo order), `lib/vtls/openssl.c`.
  The numbered options let `profiles.json` drive everything from JS without recompiling per Chrome release; `CURLOPT_IMPERSONATE` named targets stay unused.
- Applies cleanly to upstream curl-8_23_0. It does NOT apply on top of ading2210's curl fork (conflicts in `curl.h`, `easyoptions.c`), so our script patches upstream curl and re-adds the three-line `IGNORE_ONION` option itself (`scripts/libcurl-build/ignore-onion.patch`; option id 1999 because ading's 329 now collides with upstream HTTPSIG_ALGORITHM).

## Recommendation
**Path (a)**: upstream curl 8.23.0 + lexiforest MIT patches + BoringSSL pinned at lexiforest's commit, inside libcurl.js's C glue, emscripten 4.0.10 image.
Reasons: only path with every ClientHello and HTTP/2 knob Chrome uses; same curl version as today; options are runtime settable so one wasm serves every Chrome major (profiles.json carries the strings); active upstream; licences all compatible with AGPL (MIT, Apache-2.0, curl licence, LGPL for libcurl.js glue). Record BoringSSL Apache-2.0 notice next to the new wasm (`LICENSE.boringssl`, copied by the build).
Risks: wasm grows (see Result); BoringSSL needs an asm-less build (slower AES/SHA/curve ops on Chromebook, to measure in step 3 against the speed gate); each Chrome release needs a capture and possibly a patch rebase (lexiforest tracks this); HTTP/1.1 only and old-TLS sites must still connect (BoringSSL dropped RSA key exchange and 3DES; BX-4 fallback to the 0.7.5 path covers them).

## Step 2 result: pipeline proof (2026-12-19)
`scripts/build-libcurl.sh <out> [work]` builds in `emscripten/emsdk:3.1.69` (4.0.10 builds the wasm but its output breaks libcurl.js's JS fragments: `load_later` fails and the glue throws at load; 3.1.69 matches the Debian package upstream uses). Pins are in `scripts/libcurl-build/pins.env` (libcurl.js 2b6cff8, wisp-client 455b918, BoringSSL 156c7b7 sha256-checked, curl-8_23_0 sha256-checked, lexiforest patches a30b3d8 copied verbatim into `scripts/libcurl-build/`). A cold build takes about 25 min with 8 jobs (cmake's try-compiles under emscripten are the slow part); output is libcurl.js (165 KB), libcurl.wasm, LICENSE.boringssl.
- **wasm size: 1,950,498 bytes vs 1,407,988 today (+38.5%, +0.54 MB).** Check against the boot size gate in step 3 (brotli on the wire will be roughly a third of that).
- Smoke (`scripts/libcurl-build/smoke/smoke.mjs <dir> <port>`, Playwright Chromium + local wsproxy + a local ClientHello capture; no relay, no internet): both builds load, version string 0.7.5, request reaches the capture port.
  - old (mbedTLS): 109 cipher suites offered, no GREASE, extensions `0,16,43,51,45,10,13,11,22,23`.
  - new (BoringSSL, no profile set yet): 27 cipher suites, extensions `23,65281,10,11,35,16,13,51,45,43,21` (BoringSSL's own default hello; GREASE not on because no option is set).
- **Not done:** (1) no Chrome option is set from JS yet, because libcurl.js's C glue (`http.c`) exposes no generic setopt; step 3 adds an exported `http_set_impersonate(json)` that applies the profile with the new `CURLOPT_*`; (2) JA4 and HTTP/2 SETTINGS comparison to real Chrome needs the capture echo (`chromematch-capture.mjs`) and an HTTP/2 server; (3) speed on the Chromebook profile (asm-less BoringSSL) is unmeasured; (4) four of libcurl.js's JS patch fragments print "regex did not match" on 3.1.69 (`exceptfds`, `asm=createWasm`, `websocketArgs`, `getsockname`); I did not build stock mbedTLS 0.7.5 to see whether it prints the same, so check socket-limit and wsproxy behaviour in step 3 tests; (5) an `ignore-onion` option id was moved to 1999.
