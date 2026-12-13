# 01: Measuring (spec, 2026-11-19)

Area code **MS**. Old ids merged here: NATIVE-SPEED-PLAN Phase 0 (0.1 to 0.4) and Phase 1 (1.1 to 1.4), SPEED-NEXT B2, G6 (cache
measurement moves to spec 04 SV-0). Every speed item in the other specs is judged by these numbers. Advert rule unchanged: every
published number is dated, names the device profile and the median and n (SPEED-AUDIT 4b).

## 0. Facts
- The emulated `chromebook` profile (1366x768, 4x CPU via CDP, 10/5 Mbit/s, 40 ms RTT, `tests/lib/profile.js`) cannot slow down Workers
  (CDP refuses: "only supported for pages"), so anything moved into a Worker looks better in the harness than on a device.
- The only real device is a school Chromebook: no installs, short manual runs (Boss, 2026-11-18).
- Real-VPS test traffic: at most 50 GB a month on one prod test member (Boss, 2026-11-18).
- No real paid number exists yet: every "Cardinal" number so far went through a VPS stand-in on this VM (TIER-NUMBERS).
- `lbPerfSample` already sends `page_shown` ms with a device class (no URL, 1 in 5, members only) and the admin panel has a daily p50/p90
  chart (gate `GET perf`, 30 days).

---

## MS-1 Native column in the harness (was 0.1)
- **Status:** planned. **Likely time:** 1.5 h.
- **Rules:**
  1. `profile.spec.js` and `speed.spec.js` accept `LB_NATIVE=1`: the same Chromium, profile and throttle load the site directly (no app,
     no relay), same marks where they exist (`shown` = first contentful paint after navigation start, `load` = load event).
  2. Output `native-<date>-<project>.json` in the same shape; a new `scripts/x-native.mjs <limitless.json> <native.json>` prints the
     ratio per site and phase (Limitless median / native median), and writes the "x native" table.
  3. Native runs never touch fixtures (they are not reachable natively in a meaningful way); only the official sites.
- **Edge cases:** a site that challenges the VM's native load is reported "native blocked", not as a ratio.
- **Tests:** `scripts/x-native.test.mjs` (node --test) on two small JSON files: ratio, missing side, blocked row.

## MS-2 In-app bench for the school Chromebook (was 0.2)
- **Status:** one-press version built on `item/bench-oneshot` (not deployed; gate side `item/bench-upload`). History: built 1.3.2; the first school-Chromebook run (2026-12-06) timed out on every site while hand loads were fine; 1.3.5 fixed the hidden-load bug (60 s + 20 s limits, a miss names its stage) and the real path now passes in the rehearsal stack under the Chromebook profile (`tests/stack/bench-sites.spec.js`). The device cause is still unknown, so every load row now carries diagnostics.
- **Rules:**
  1. `limitless://bench`, owner and Executive only (hidden otherwise, like `limitless://admin`).
  2. One Start press runs everything, about 30 minutes (34 in the rehearsal under the Chromebook profile), no other input except one optional click. Stop and Copy stay (Copy is the fallback).
  3. Speed rows: 8 sites (Steam, Reddit, Classroom, Quizlet, Desmos, Kahoot, Coolmath, Khan), cold (cache cleared for that host) then warm, in two passes: `curlWorker` ON for all sites, then OFF (the libcurl session is swapped between passes). Each row keeps diagnostics: stage reached, all `__lbPerf` marks, whether the bench tab was active, `visibilityState`, `LB_relayStatus()`, curl worker fetch count, elapsed, error.
  4. Memory row: 10 tabs open for about 30 s, then `performance.memory`, `measureUserAgentSpecificMemory()` (if present), `deviceMemory`, awake vs sleeping tabs.
  5. Game row: `coolmathgames.com/0-2048`, frame timing in the top window for 20 s with game mode off and 20 s on (median fps, share of frames over 50 ms, longest frame, whether it engaged).
  6. Human check (last, optional): with `solvableChecks` (and `challengeCards` plus the passable interstitial kind) on for the bench only, a Cloudflare check site opens, a bar says to click the box once or press Skip, up to 90 s. Records seen, passed, normal page after, `cf_clearance` in the jar, whether a reload goes straight through. Never clicks anything itself.
  7. Everything the bench flips is put back in a `finally` (after a run, Stop or an error).
  8. Sends the result itself: a partial after the speed rows and the whole at the end, `POST /_lb/bench` (3 tries with backoff; gate keeps the newest 50, owner reads them at `GET /_lb/admin/api/bench`). Shows "Results sent" or "Could not send, press Copy". Last run kept in localStorage.
- **Tests:** `tests/e2e/ms2-bench.spec.js` (stubbed tab: upload body shape, A/B session order, restore of every flipped switch after a run and after Stop, retry then "Could not send"); stack `tests/stack/bench-sites.spec.js` (real path, `LB_BENCH=1`, needs the gate worktree with `/_lb/bench` via `GATE_CONTEXT`).
- **Exit:** Boss runs it once before each Minor (MS-6).

## MS-3 Steadier speed gate
- Moved to spec 08 TS-2 and TS-4.

## MS-4 Real-VPS test lane (was 0.4, 1.1, B2)
- **Status:** accounts made 2026-11-19 by Claude on Boss's request (direct prod writes, no email or Terms step: bot accounts). GLL ID `lbtest` and `lbtest-free` (verified, legal version current, `@lbtest.invalid` addresses); gate members No. 0111 (Cardinal, $0, note "test account", paid a year) and No. 0112 (Ordinal), both signed and past the ceremony. Credentials `~/.config/gll-cloud/lbtest.env` (mode 600). Gate DB copy taken first (`/data/gate-before-lbtest-*.sqlite` in the lbgate volume). Lane built (not yet run): `scripts/vps-lane.sh`, `tests/stack/vps.spec.js`. **Likely time:** 3 h. **Decision:** MS-D2.
- **Rules:**
  1. Boss creates a prod GLL ID account `lbtest` and grants it Cardinal with amount 0 and the note "test account" (with the new Grant tab,
     spec 09). Its credentials live in `~/.config/gll-cloud/lbtest.env` (gitignored, never printed, never on the build PC).
  2. `tests/stack/vps.spec.js` signs in to prod Limitless as `lbtest` and runs MS-1's site list through the real VPS (Buffalo), chromebook
     profile, 3 reps.
  3. A meter `~/.local/state/limitless-tests/vps-gb.json` adds the bytes each run used (from the gate's per-member usage before and
     after); a run refuses to start above 45 GB in the calendar month and stops itself at 50 GB.
  4. Runs only between 22:00 and 06:00 Chicago (not at school hours, not during the 06:00 rotation).
  5. Ordinal is measured with a second account `lbtest-free` that never gets a plan (changing `lbtest`'s tier per run would be a prod
     write each time). Ordinal traffic uses public relays, so it does not count toward the 50 GB VPS meter.
- **Edge cases:** the gate's abuse throttle (sustained top speed) must not fire on test runs: runs are short; if it fires, the run stops
  and says so.
- **Exit:** a dated "x native" table for the official sites with native, Ordinal and Cardinal through the real VPS.

## MS-5 VPS capacity checks (was 1.3, 1.4)
- **Status:** live. Sampler on the VPS since 2026-11-20 (`deploy/relay-vps/SAMPLER.md`); hourly transfer push to Kuma monitor
  "Limitless: VPS transfer" from the Gamble VM cron (`# limitless-vps-meter`, log `~/.local/log/vps-meter.log`) since 2026-12-07.
- **Rules:**
  1. A sampler on the VPS (`deploy/relay-vps/sample.sh`, cron every minute for one week) writes CPU per container, RAM, disk and uplink
     to a local file; no hostnames, no member ids.
  2. Kuma alerts at 70 and 90 percent of the month's transfer, counted as both directions (Boss, 2026-11-19: no RackNerd ticket; plan
     with the safe reading, about 2.5 TB a month for members).
  3. Output feeds spec 04 SV-0 (the CPU budget).

## MS-6 The "x native" table per Minor (was Phase 0 exit)
- **Rules:** every Minor release record has one table: official sites x (native, Ordinal, Cardinal, Prime) x (cold, warm) shown ms
  and the ratio, from MS-1 and MS-4, plus one school-Chromebook run from MS-2. Prime and Executive differ from Cardinal only in server
  limits until spec 04 ships; until then they are "same as Cardinal, not measured".
- **Targets (unchanged, master plan section 2):** Cardinal 2.0x native or better, Prime 1.5x, Executive 1.3x (faster than native on
  Steam, Discord, Kahoot); longest task caused by us under 200 ms (Ordinal, Cardinal) or 100 ms (Prime, Executive).

## MS-7 Field numbers from members
- **Status:** exists (S9b). **Likely time:** 1 h.
- **Rules:** each release record adds the admin chart's p50 and p90 `page_shown` per device class for the 7 days before and after the
  release. Only aggregate numbers; no change to what is collected.

## MS-8 Field breakdown samples (new, brainstorm G1)
- **Status:** built 2026-11-25 (app + gate branch); speed and sites pass, needs one clean e2e. **Likely time:** 3 h (app + gate). **Tiers:** members (same rules as S9b samples).
- **Rules:**
  1. The existing sample (`lbPerfSample`, 1 in 5, at most one per 10 s, members only, off with Data saver or `features.perf=false`) adds:
     `docMs` (document fetch to last byte), `rwMs` (total rewrite wait), `rwN` (scripts rewritten), `scriptMs` (script stage), `longMs`
     (longest task during the load), `kb` (bytes received), `relay` (`ours|public|lane-share` in tenths), `hit` (response cache hit
     share in tenths). Numbers only, rounded.
  2. Never a URL, host, site, member id or time of day (the gate stores day only, as today).
  3. Gate `POST /_lb/perf` accepts the new fields (validated, bounded) and `GET perf` returns daily p50 and p90 per field and device class.
- **Tests:** e2e: the body has exactly the allowed keys; gate unit: bounds, unknown keys dropped.

## MS-9 "This page was slow" report (new, brainstorm G2)
- **Status:** planned. **Likely time:** 2 h.
- **Rules:** a menu item after any load that took over 5 s to show: "Tell us this page was slow". It sends that load's MS-8 breakdown plus
  the site's registrable domain, only on the member's click, through the existing report path (`POST /_lb/report`, category `slow`).
  The admin Reports card shows it like other reports.
- **Tests:** e2e: nothing is sent without the click; the body holds the domain, not the URL.

## Decisions for Boss (also in the master plan)
- **MS-D1 (answered 2026-11-19: Khan Academy) Official list without YouTube:** YouTube is blocked on every tier since 1.2.2, so it cannot be a speed row. Recommended: replace
  it with **Khan Academy** (school tool, heavy script, fails today with page script errors, so it shows real progress). Other options:
  Wikipedia (light, easy), Twitch (video, allowed), Canvas.
- **MS-D2 (answered 2026-11-19: yes, both) Test accounts:** create `lbtest` (Cardinal, $0) and `lbtest-free` (no plan) in prod; 50 GB a month already approved.

Last verified: 2026-11-19
