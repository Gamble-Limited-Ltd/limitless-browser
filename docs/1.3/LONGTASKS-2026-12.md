# Long tasks caused by our code (CL-10 general pass, 2026-12-07)

**Method.** `tests/stack/profile.spec.js` through the rehearsal stack, chromebook project (4x CPU), 2 reps per site, 14 sites: the
11 in the harness list plus Wikipedia (Chromebook article), MDN (JavaScript), GitHub (vscode) and BBC News (added to the list in this
pass). Each long task (longtask observer) was matched to the CDP CPU profile by time (the profile starts at the address-bar Enter, so the
offsets line up) and every sample was attributed to the innermost function of ours (app/main.js, ui.js, rewriter.js, tokrw.js, acorn
under ours) or to "site / native". Samples in `(program)` are browser work (parse, layout, style, GC) and are not ours to slice.
CDP throttling does not slow Workers, so Worker work looks cheaper here than on a device. YouTube home did not produce a profile (harness
result, not part of this pass). Raw before data was lost when a later Playwright run cleaned `test-results/`; the "before" numbers below
are from the first run's printed summaries (same sites, same reps), the "after" run is kept in the scratch dir only.

## What the profile says

Most of the longest tasks are not ours: Kahoot (5.5 to 6.8 s), Twitch (4.6 to 4.8 s), Reddit pics (3.8 to 4.0 s), Coolmath (3.7 s),
Discord (3.5 s), BBC (2.4 s) and the Spotify webpack task (2 s of `u` in a blob bundle) are site JavaScript or browser parse/layout. The
only long tasks over 200 ms that were clearly ours came from the list below.

| Function of ours | Worst task of ours (ms, 4x) | Where | Decision |
|---|---|---|---|
| `__lbRewriteJs` -> `lbRewrite` -> `rewriteLocationRefs` / `tokRewrite` + acorn (the `qjs` handler: script injected at runtime by the page) | 2,500 to 2,750 of a 3.5 to 4.3 s task, plus about 170 ms Base64 `encode` and 100 to 300 ms decode/encode | Old Reddit (7.4 s and 7.9 s into the load, 4.1 s and 3.5 s), Spotify (21 s, 4.0 s and 4.3 s), Reddit pics, Steam home | FIXED (below). Worker rewrite instead of the main thread, sliced decode, encode and base64. Same data: URL. |
| `go` page script stage: `new TextDecoder().decode`, `lbImu`, `new TextEncoder().encode` of a big script after the Worker rewrite (anon at main.js 12130 before the edit) | 282 (Spotify), 70 to 100 on others | Spotify, Steam, Twitch | FIXED: `lbDecodeSliced`, `lbImuAsync`, `lbEncodeSliced` on big scripts. |
| `encode` (Base64, small `qjs` scripts under 400 K) | 168 | Spotify, MDN, Wikipedia | FIXED in the same change: base64 is sliced (96 KB steps, yield between) whenever chunkTasks is on. Not re-profiled after this last edit. |
| `lbEncodeSliced`, `lbReplaceSliced`, `lbRwHashSliced` (existing 1.2.12 and 1.3.5 slices) | 60 to 136 | Spotify, Steam, GitHub | LEAVE: already sliced, each slice under 140 ms at 4x, mostly under 100. |
| `put` (IndexedDB record touch, main.js 10497) and `g.onsuccess` (ProxyCache `store.put(row)`, main.js 3634) | 120 to 353 (touch of a big rewrite record), up to 320 for a large cached resource | Discord, Spotify, GitHub, Steam | LEAVE (already decided): the browser structured-clones the value inside `put`; slicing would change the stored format. Measured again: the 4 MB rewrite record put is the 250 ms left in the new qjs test with the cache on. |
| `go` self time at the end (`doc.documentElement.outerHTML` and Blob build, main.js 12358) | 170 to 270 | Discord (huge page), Reddit pics | LEAVE: one native serialisation of the whole DOM; cannot be sliced without changing the output. Over 100 ms, about at the 200 ms line on the heaviest pages only. |
| inline `<style>` `textContent =` (anon main.js 11884) and `<link>` to `<style>` `replaceWith` (11843) | 336 and 192 | Discord | LEAVE: the cost is the browser parsing a very big stylesheet inside the setter; a split would change the cascade or add flashes. |
| `rewriteCssUrls` | 135 to 148 | Kahoot, Discord | LEAVE: under 150 ms. Revisit if a site shows it above 200. |
| `lbRewrite` (sync path for scripts under 16 KB, `tokRewrite`) | 146 | Old Reddit, Spotify | LEAVE: small scripts, a Worker round trip costs more. |
| `lbSbAcquire`, `lbFontSwap`, `updateTabScrollBtns`, `paint`, `w.onmessage` (Worker result), `lbRwSpawn` | 45 to 85 | all | LEAVE: under 100 ms. |
| Coolmath `_lazyCheck` | n/a | Coolmath | Site code, not ours (already decided). |

## Fix (behind `chunkTasks`, rollback `LB_FEATURE_CHUNKTASKS=false`)

- `qjs` handler (`app/main.js`, "Dynamically-injected external script"): with chunkTasks on and a script of 400 K or more, the text goes
  through `rewriteJsAsync` (Worker, memo, rewrite cache) and `lbImuAsync` instead of the synchronous `__lbRewriteJs`; decode, UTF-8
  encode and base64 are sliced with `scheduler.yield()` (fallback `setTimeout(0)`). Off, or under 400 K: the old code path, unchanged
  (base64 is sliced for every size while on, which gives the same string).
- Page script stage: `lbDecodeSliced`, `lbImuAsync` (already existed) and `lbEncodeSliced` for scripts of 400 K or more.
- Tests (`tests/e2e/cl10-chunktasks.spec.js`, 4x CPU): `qjs` same data: URL, longest task 1,500 to 2,050 ms off against 125 to 270 on (the
  270 is the IndexedDB put, so the test turns `rewriteCache` off and reads 73 to 125); page script same bytes, 286 off against 169 on.
- `rewriter-parity` and `tokrw` specs stay green (output untouched).

## Before and after, per site (longest task of any cause / total long-task ms, rep 1 and rep 2)

| Site | Before | After |
|---|---|---|
| old-reddit | 4088 / 10373, 3536 / 10785 | 1395 / 8247, 1457 / 7104 |
| spotify | 4269 / 17015, 4298 / 18249 | 3948 / 13841, 3363 / 13748 |
| reddit-pics | 3999 / 9763, 3779 / 9072 | 3695 / 9525, 3421 / 9026 (site module evaluation) |
| steam-home | 2044 / 10306, 2495 / 10260 | 1515 / 9887, 2777 / 11252 (site code, noisy) |
| twitch | 4834 / 16509, 4607 / 15578 | 3735 / 13641, 4010 / 12949 (site code) |
| kahoot | 5561 / 17831, 6794 / 23787 | 5652 / 19667, 6311 / 17773 (site code) |
| coolmath | 3714 / 25277, 3713 / 23599 | 2953 / 13281, 2941 / 14980 (site code) |
| discord | 3486 / 16503, 3286 / 16432 | 2930 / 24796, 3013 / 20087 (site code, `go` serialise) |
| bbc-news | 2395 / 13199, 2721 / 13241 | 2337 / 13394, 2363 / 13780 |
| github-vscode | 990 / 12231, 1033 / 11930 | 1248 / 12352, 1116 / 14158 |
| mdn-js, wikipedia, wiki-chromebook, steam-app730 | 410 to 1278 | 447 to 1112 (no change beyond noise) |

Time inside long tasks (100 ms or more) attributed to `rewriteLocationRefs`, summed over 28 runs: 10,491 ms before, 79 ms after. The
longest task that is ours (innermost frame in our files) over all sites is now `g.onsuccess` 320 ms (the cache put, left on purpose),
then `go` 269 ms (DOM serialise, left), then the sliced helpers under 140 ms. Whole-site maximums that remain are site JavaScript.
The master target (nothing of ours over 200 ms) is met except for those two native clone/serialise calls on the heaviest pages.

Last verified: 2026-12-07
