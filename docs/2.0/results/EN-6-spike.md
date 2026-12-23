# EN-6 spike: compiled page rewriter (2026-12-21)
**Verdict:** the spec's oxc design **fails**. A Rust port of today's token scanner (`app/tokrw.js`) **passes, narrowly**. Page-load gain is
small. Recommendation: no-go on oxc; the port is worth building only as a small item, after one Chromebook number.
## Method
- Corpus: 111 third-party bundles, 53.8 MB (`~/.cache/limitless-fixtures/bundles/`); 81 (51.8 MB) reach the rewriter. `imp` on.
- Today = `tokRewrite` with the AST path behind it (on by default since 1.2.9). Prototype in `rewriter-spike/` (Rust 1.99.1, oxc 0.164.0 MIT).
  Two builds: **oxc** (rules of `app/rewriter.js`) and **port** (`src/tok.rs`, tokrw line for line).
- One process, median of 3 timed calls, VM shared with other work (load 5 to 11). Chromium: page thread, 4x CPU throttle.
## Node, warmed up, ms per MB (wall / CPU), range over repeat runs
| scripts | AST (meriyah) | today (tok) | oxc | port |
|---|---|---|---|---|
| small <100 KB (35) | 322-385 / 542-598 | 44-66 / 72-138 | 45-52 / 50-78 | 17-18 / 17-23 |
| mid 0.1-1 MB (37) | 497-545 / 875-925 | 47-55 / 58-82 | 68-75 / 77-88 | 26-28 / 33-36 |
| big >1 MB (9, 39.5 MB) | 509-522 / 786-801 | 46-56 / 63-73 | 44-48 / 45-48 | 21-22 / 21-22 |

oxc parse alone (no rules) is 34-36 ms/MB on big files, so no oxc-based rewriter can reach 2x. Copy in plus copy out: 9% of oxc time, 23% of port time.
## First call vs warm (ms; Node, fresh process, median of 5, min-max)
| script | build | load | first call | warm |
|---|---|---|---|---|
| bbc require (small) | tok | 2 | 10.6 (9-20) | 5.3 |
| | port | 4 | 5.6 (5-7) | 0.8 |
| | oxc | 14 | 25 (21-34) | 2.0 |
| desmos 5.2 MB | tok | 3 | 452 (418-519) | 185 |
| | port | 4 | 179 (158-244) | 102 |
| | oxc | 13 | 281 (254-307) | 168 |
## Chromium, 4x CPU
| | today | port | oxc |
|---|---|---|---|
| six biggest bundles, first call, sum ms | 10147 | 5617 (1.8x) | 10876 (0.9x) |
| six biggest bundles, warm, sum ms | 9759 | 3563 (2.7x) | 7223 (1.4x) |
| start (load + instantiate), median (min-max) ms | 30 (21-43) | 53 (49-72) | 163 (143-224) |
## Pass line (spec 15, EN-6)
| test | oxc | port |
|---|---|---|
| 2x faster on large bundles | **fail**: 1.0-1.1x Node, 0.9-1.4x Chromium | pass warm: 2.2x Node (CPU 2.9x), 2.7x Chromium; **first call 1.8x** |
| identical output | 222/222 corpus; hand cases equal | 400,330 comparisons with tokrw (corpus, hand, random), 0 different |
| wasm at most 1 MB | **fail** at -O3: 1.18 MB (gz 377 KB). 0.86 MB at -Os, same speed | pass: 60 KB (gz 23 KB); -Oz 45 KB |
| cold start at most 50 ms | **fail**: 163 ms | 4 ms Node; **53 ms at 4x, 3 ms over** |

Known difference: a raw lone surrogate cannot cross as UTF-8, so the glue falls back to today's path. Not run: panic test, e2e, the existing
rewriter tests (identity is shown by the parity runs only).

## What a member would gain (first visit, 4x CPU, all of the site's corpus bundles, median of 3)
| site | today ms | port ms | saved | share of shown time (survey 2026-11-28, prod 1.2.12, `docs/1.3/research/2026-11-28/survey-time.md`) |
|---|---|---|---|---|
| Discord | 5202 | 2349 | 2.9 s | at most 12% of 22.7 s |
| Desmos | 3648 (1420-4071) | 830 | 2.8 s (noisy, could be 0.6) | at most 22% of 12.8 s |
| Kahoot | 1771 | 608 | 1.2 s | at most 4% of 26-33 s |
| Spotify | 2371 | 1078 | 1.3 s | no shown number |
| Steam / Coolmath / Gimkit | 379 / 551 / 283 | 94 / 254 / 109 | 0.2-0.3 s | 1-6% |

These are **upper bounds**: they assume every script is rewritten one after another on the path to "shown". Really they run in Workers, beside
downloads. Expect a few percent on heavy first visits, about nothing elsewhere, nothing on repeat visits. Only the Chromebook can tell (rule 5).

## Recommendation and remaining work
- **No-go: oxc** (slower to start, no real speed gain, and it would be a third set of rewrite rules).
- **Port: conditional.** Spec rule 1 names oxc, so building the port needs a spec change. Cost that does not go away: two copies of a dense
  460-line scanner that must stay in step (parity fuzz in CI, both change together). First get one Chromebook Quick run of port vs tok.
- Production work: Worker and page wiring (async preload, the sync path for small scripts); `features.wasmRewrite`; `rwVer` includes the wasm
  hash; `scripts/build-rewriter.sh` and `vendor/rewriter/<ver>/` with license notices; panic-to-fallback (with `panic=abort` the instance must
  be rebuilt); **memory cap**: after the 12.9 MB script wasm memory is 222 MiB and never shrinks (per Worker, 4 GB device), so fall back above
  a few MB or recycle the instance; parity tests and e2e under the switch.

## Reproduce
`cd rewriter-spike`; `cargo build --release --target wasm32-unknown-unknown` (both; add `--features port-only` for the port module), then
`node bench.mjs <both> diff|all`, `node edge.mjs <both>`, `node tokpar.mjs <either>`, `node chrome.cjs <port> <both>`, `node site.cjs <port>`.

Code: branch `item/112-en6-spike` (f0de2ac), not merged. Build decision: Boss, after the Chromebook run.

## Port built and measured, 2026-12-22 (branch `item/116-en6`, parked, not merged)
Full port with byte-for-byte parity (fixtures, vendored files, 36,000 fuzz snippets). 4x throttle, 9 pairs, median ms, JS to WebAssembly:
| Script | First | Warm |
|---|---|---|
| 48 KB | 84 to 45 | 25 to 10 |
| 297 KB | 238 to 165 | 160 to 55 |
| 733 KB | 401 to 262 | 218 to 125 |
| 4.5 MB | 1552 to 1071 | 1277 to 759 |

First visit of a page: Discord-like (19.6 MB) 10425 to 10492, Kahoot + Spotify + Desmos (15.3 MB) 9941 to 9795: no gain that shows (CDP throttling does not
slow Workers, so a slow Chromebook may differ). Memory 47 MiB for a 6 MB script, up to 171 MiB in the renderer until Chromium collects.
**Decision (lead): parked.** 56 KB more code and a second scanner to keep in step for nothing a member would notice. Take it up again only if a
Chromebook profile shows the rewrite Worker as the thing pages wait for.
