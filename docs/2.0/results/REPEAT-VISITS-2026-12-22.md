# Repeat visits (1.14.0 item "repeat"), 2026-12-22

Rehearsal stack, `chromebook` project (4x CPU, 10/5 Mbit/s, 40 ms), build with our relay on (`OWNRELAY`, 6 sockets), live switches otherwise. Public sites, shared 16-core VM: timings are noisy, counts are reliable. "Warm" = same session, same address again. "New start" = app reloaded, then the address again. Temporary harness (not committed): copy of `tests/stack/profile.spec.js` hooks around `curl.fetch`, `LB_rewrite.stats()`, long tasks.

## Kahoot and Coolmath, before (A) and after (B), 3 loads each (median, spread)

| Site, load | Requests to network | Scripts rewritten in the Worker | Read from rewrite cache | Shown ms | Load ms |
|---|---|---|---|---|---|
| Kahoot cold (1 load) | 412 | 7 | 0 | A 23612, B 17424 | A 30979, B 25181 |
| Kahoot warm | 3 / 3 | 0 / 0 | 0 (memory) | A 4853 (4611-4926), B 5150 (4873-5752) | A 11480, B 12177 |
| Kahoot new start | 3 / 3 | **4 / 0** | **3 / 7** | A 4894 (4855-4903), B 4904 (4786-12109) | A 12661, B 11725 |
| Coolmath warm | 23-53 / 21-39 | 0-1 / 0-2 | 0 | A 7455-20076, B 4114-30734 | noise |
| Coolmath new start (2 loads, third timed out in both) | 6-9 / 8-13 | **7 / 0** | **0 / 7** | A 35865-45633, B 57074-65106 | noise |

No timing gain is shown: all differences are inside the noise. The gain is work not done (4 to 7 script rewrites per start, off the main thread on big scripts).

## Cause fixed

The rewrite cache database (`LimitlessRewrite`) was opened when idle only if the page cache was on. The page cache is off, so after every start the first scripts found it closed, skipped it and were rewritten again. Now opened 2.5 s after start whenever the rewrite cache is on. Test: `tests/e2e/s3.spec.js` "page cache off" (failed before: 0 cache hits, passes now). The old test opened the database itself and hid this.

## What else went to the network on repeat visits

- Kahoot: only the page (`no-store`) and one API call (`private`, 578 KB, asked twice in different forms). Correct.
- Coolmath: the page, logo and one SVG (`no-store`, 660 KB), new ad and tracker versions and query strings. Correct.
- Stored before reload: 360 of 361 (Kahoot) and 104 of 106 (Coolmath) storable addresses were in the device cache. Nothing to fix there.
- No script or stylesheet was fetched twice within one load on Kahoot. Coolmath: one tracker iframe.

## Steam and Discord (not fully measured)

- Steam (one cold, warm and new start, plus one cold CPU profile): the cold load does not finish before the next navigation on this VM (load mark about 88 s, one task of 66 to 74 s), so warm request counts are not comparable and are not reported. No repeat-visit cache fault seen: videos are cancelled or ranged, the page is `no-cache` without validator.
- Discord: cold load fine (shown 1.3 s, load 32 s, one 10.8 s task); the warm load did not finish within 170 s. Not analysed.
- No "after" numbers for either: the fix only changes the first rewrites after a start.

## Left

1. **Steam's long task, for the page runtime owner.** In the cold CPU profile (72 s task) the self time is: functions named `set` 50 s (our `innerHTML` override calls the native setter from a `set(v)`), `_sanitizeMediaHTML` 14 s. Another run of the same page showed native `innerHTML` set 46 s and get 11 s. `_sanitizeMediaHTML` (app/main.js) parses into a template, serialises and parses again for any markup with media. How much is Steam's own cost was not separated. Worth a fixture that times `innerHTML` with and without it (not touched here: page runtime).
2. Kahoot warm: one 5 to 6 s task with nothing fetched and nothing rewritten. Earlier work (`docs/1.3/LONGTASKS-2026-12.md`) found this to be site code.
3. Coolmath repeat loads sometimes take 30 to 60 s on this VM while the previous page is still busy (ads). Seen in both builds, not explained.

## Steam: cause found and fixed (same day)

Plain Chromium, 4x CPU: 209 `innerHTML` writes, 63 ms. Through the app: 4,510 writes, 142 MB of markup, 30 s. `_sanitizeMediaHTML` wrote its template through the overridden setter, which calls it again, until the stack was full (3,384 parses for one small write in the test). Live since 1.12.0: before `rwGaps` the pattern never matched. Fix: the native setter. Test: `tests/e2e/sites114.spec.js` "parsed twice".
