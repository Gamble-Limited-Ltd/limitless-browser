# CLAUDE.md: Limitless Browser
## Purpose
Fork of GUST (Nautilus Labs, AGPLv3) rebranded for Gamble Limited Ltd. as **Limitless Browser** (decided 2026-10-17, replaces
"GLL Lens"): a browser-style web proxy in static files, invite-only behind GLL ID (GATE). Own Limitless look plus the GLL
Portfolio Stamp. Copy neutral: "private browsing proxy". Budget: 12 KB. History, feature notes and decisions never go here:
see the Read-when table. Master plan `docs/PLAN.md`, rebrand `docs/REBRAND-PLAN.md`: read both before touching names, credits,
license text or features. After January 2027: `docs/2.0/PLAN.md` (decisions N1 to N50, progress `docs/2.0/limitless-2-progress.md`). Paid plans before January: `docs/2.0/MEMBERSHIP-EARLY.md` (progress `docs/2.0/membership-early-progress.md`).
Remotes: `origin` = Gamble-Limited-Ltd/limitless-browser (renamed from `Browser` 2026-10-18), `upstream` = nautilus-os/GUST.
What is live: `.last-deploy-hash` + `git tag`; history in `docs/RELEASES.md`.

## Run / dev
No build system, lint or CI; `package.json` is only the Playwright harness. Static files: open `index.html` via `file://` or
`python3 -m http.server 8000`. Local test with a stub gate: `deploy/dev-up.sh` (`DEV_ALLOW=1` allows, `DEV_ALLOW=403` shows
invite, default asks sign-in); stop with `docker compose -p limitless-browser down`.
- `index.html` (~0.6 MB): markup, CSS, libcurl.js glue, small head scripts. The ~1.1 MB app script is `app/main.js` (build
  rewrites it to `app/<sha>/main.js`). `patcher.html`: standalone page whose patch definitions match identifiers and storage
  keys in `index.html`; rename code there and update them too. `vendor/` and `fonts/` are self-hosted, each with its license.
  Generated documents (error page, viewers) must use the absolute `LB_FA`, `LB_PDFJS`, `LB_FONTS_CSS` URLs.
- Relays: switch `ownRelay` (build `LB_FEATURE_OWNRELAY`, default true; `LB_FEATURE_OWNSOCKETS` 6). Our relay is the VPS since
  1.0.0 (home relay OFF since 0.3.0). `window.LB_relayStatus()`. Details: `docs/FEATURES.md` "Static shell, vendor assets".
- Boot access check fails closed (`LB_access`: ok, signin, invite, offline, pending): `docs/FEATURES.md` "Boot access check".

## Ports and prod
Compose project `limitless-browser`, web (nginx) `127.0.0.1:8580`, host `limitless.taps-holdings.org` (not rotated). Dev test
server 8599 (Playwright; `LB_E2E_PORT=8597` if a stray one holds it; builder ports avoid 8590-8592). Served ungated: `/legal/`,
`/theme/`, `/favicon.svg`, `/auth/*`; everything else, `/wisp/` and `version.json` included, goes through `auth_request`.
Check service: `~/limitless-gate` (own private repo, internal `lbgate:8080`). VPS relay: ssh alias `limitless-relay`. Hosting and
speed plan: `docs/HOSTING-AND-PERFORMANCE.md`; access design `docs/ACCESS-CONTROL.md`.

## Test / build
- `npm install` once, `npm test` (pinned `@playwright/test` 1.64.0, e2e `fullyParallel`, chromium-1248 in `~/.cache/ms-playwright`; starts `python3 -m http.server 8599`;
  smoke in `tests/e2e`). It does not replace manual checks: load the page, check the console, exercise the touched feature.
- Full-stack rehearsal `npm run test:stack` (`deploy/rehearsal/run.sh`); anything that starts it uses `flock /tmp/limitless-rehearsal.lock ...`.
- Tiers (`docs/1.0/TESTING.md` 6): `npm test`; `npm run test:speed:quick`; `npm run test:sites:smoke`; release gate `npm run test:speed` +
  `npm run test:sites`; unit `npm run test:unit`. A stale `python3 -m http.server 8599` blocks `npm test`: kill it.
- **Gate runs: `scripts/gate.sh <ref> [--base <ref>] [--tier item|rc] [--tags a,b] [--features K=V,...] [--dry-run]` is the only entry point**
  (holds `/tmp/limitless-rehearsal.lock`, `LB_GATE_LOCK_WAIT=<s>` waits; pauses `gll-prebuild` and the Hub's iCloud upload; writes
  `~/gll-planning/reports/limitless-speed/<date>-<ref>/SUMMARY.md`). Always pass `--base <live sha>`. rc tier counts inconclusive as a
  fail. Full mechanics in `docs/FEATURES.md` "Gate runs". `scripts/speed-nightly.sh` is `gate.sh main --tier rc`.
- Quick speed A/B is noisier than its threshold on the VM (best window 1-5 AM): judge by rows that regress in every run, rerun
  suspects with `LB_SPEED_ONLY`. rc gate runs: ask Boss before each one (last run 2026-12-19, record in `docs/releases/1.10.0.md`).
- Static tree: `scripts/build-static.sh <sha>` (stamps `<sha>` into dist `index.html` and `sw.js`). Theme CSS is generated: edit
  `scripts/gen-themes.py`, rerun. Fonts: `scripts/fetch-fonts.py`. Not offloaded to buildpc (no `.nvmrc`).

## Deploy / release
- `LB_ALLOW_DIRTY=1 ./deploy.sh [sha]` from `~/Browser` on `main` (rotation uses its working-tree compose). Claude deploys after Boss
  says ship (global rules). Clean tree, builds from `git archive`, writes `.last-deploy-hash` as soon as containers are up, smoke
  with 30 s retries; failure prints the rollback command. Then `~/gll-planning/rotation/rotate.sh check` must say `preflight OK`.
  Needs `~/limitless-gate` and gitignored `deploy/gate.env`. Follow `~/.claude/docs/release-procedure.md`.
- Rollback: `./deploy.sh <previous sha>` (a pre-`sw.js` commit gets `scripts/inject-sw-stub.sh`). `gll ship limitless` does not work
  (no `build-only`). Bump `package.json` together with `LB_VERSION` (`version.json` reads it).
- **Relay in step (Boss, 2026-12-12):** every gate change ships to BOTH home and the VPS
  (`BOX_SSH=limitless-relay deploy/relay-vps/deploy-vps.sh <sha>`, from a clean worktree). A WARNING from `scripts/relay-drift.sh`
  at the end of `./deploy.sh` means the release is not done. VPS gate rollback uses `GATE_CONTEXT`: see `docs/FEATURES.md` "Deploy details".
- Hash history, per-release rollback targets and VPS/gate shas: `docs/RELEASES.md`. `gh` needs `-R Gamble-Limited-Ltd/limitless-browser`.

## Rules unique to this repo
- `index.html` is huge. Never Read it whole; Grep with line numbers, then Read small ranges. Targeted Edit, no rewrites.
- AGPLv3 stays (`LICENSE` unmodified). Never remove upstream credits, the libcurl.js LGPL notice or `copyright_notice` in
  `index.html`; add GLL notices, do not replace theirs. Never copy this repo's code into proprietary GLL repos (gll-shared, gll-id,
  limitless-gate); copying GLL brand assets in is fine with a `docs/SHARDS.md` log.
- localStorage keys `limitless:*:v1` (renamed from `gust:*:v1`) are user data (most stored as `gi_<id>:limitless:...`; id stable per origin via `limitless:inst:v1`, per tab on `file://`; test `tests/e2e/persistence.spec.js`).
  The first script in `index.html` migrates old `gust:*` and `gi_<id>:gust:*` keys once; `gust_ai_ctx` (removed AI assistant) is deleted on load (`limitless:migrated:v1`, test `tests/e2e/migration.spec.js`).
  IndexedDB `gust_extensions` keeps its name on purpose. Do not rename a key again without a migration.
- Identifiers use the `lb-` / `lb` prefix (CSS classes, `data-lb-*`, `__lbLoc`), internal pages are `limitless://` (`gust://` alias), extension API `LimitlessExt`
  (`window.GustExt` alias), version in one constant `LB_VERSION`. Do not imply affiliation with GUST or Nautilus Labs beyond credit.
- New paid features are built as separate proprietary server programs (like lbgate and the image lane) behind a network boundary,
  not inside this AGPL app (Boss, 2026-12-01, `~/gll-planning/plans/03-ip-protection.md` D6).
- No filter-evasion or detection-evasion feature without Boss's explicit decision (allowed: match the member's own Chrome version,
  BX-3; never CAPTCHA solvers, automated clicks, rotating addresses, a Google sign-in workaround). `docs/DECISIONS.md` D5.
- **Never ship a public, ungated deploy.** Access is enforced at nginx (`auth_request`), not in client JS.
- Docs and UI copy: no em dashes, no invented facts. Docs updated in the same commit as the change.

## Known gotchas
- Check CRLF vs LF before large edits (`file index.html`).
- `app/main.js` shared by parallel builders conflicts on the `LB_features` defaults line, the admin override list and the
  `build-static.sh` printf: union the keys.
- A stale `~/.gll-prebuild.pause` over 6 h old makes `gate.sh` refuse. Worktrees need `ln -s ~/Browser/node_modules` for e2e.
- Gate sites "regressed" on Britannica/Amazon is this VM being challenged, not us. Lockdown (TL-1 B) stays off.

## Where things are
| Area | Path |
|---|---|
| App shell, CSS, glue | `index.html`; app script `app/main.js`; service worker `sw.js`; patcher `patcher.html` |
| Third-party assets | `vendor/` (libcurl, acorn, meriyah, pdfjs, fontawesome, iso-639-1), `fonts/` |
| Theme CSS | `scripts/gen-themes.py` (generated), `theme/` |
| Build and deploy | `scripts/build-static.sh`, `deploy.sh`, `deploy/` (web, rehearsal, relay-vps, `dev-up.sh`), `.last-deploy-hash` |
| Gate runs, speed, tags | `scripts/gate.sh`, `scripts/lib/abstat.mjs`, `tests/tags.json`, `tests/stack`, `tests/e2e` |
| Check service (membership, admin API, lbgate) | `~/limitless-gate` |
| Release and per-feature plans | `docs/1.0`, `docs/1.1`, `docs/1.2`, `docs/1.3`, `docs/2.0` |

## Read when
| When | Read |
|---|---|
| Release history, rollback targets, what shipped when | `docs/RELEASES.md` (older: `docs/releases/`) |
| Why something is the way it is | `docs/DECISIONS.md` |
| Touching a feature, switch or subsystem (theme, start page, faster browsing, speed land, fetch core, startup, membership, UI layer, server path, admin panel, paid tiers, downloads, swcurl, image lane, BF-14, VD-1, BC-9, SP-5/6, relays, gate runs) | `docs/FEATURES.md` |
| Membership or admin API on the gate side | `~/limitless-gate/CLAUDE.md` |
| Current plan work | `docs/2.0/PLAN.md`, `docs/1.3/NATIVE-SPEED-PLAN.md`, `docs/PLAN.md` |
| Engine, bot checks, logins, memory, turn-ons (EN items) | `docs/2.0/ENGINE-PLAN.md`, progress `docs/2.0/engine-progress.md` |
| Porting from GUST or other upstreams | `docs/UPSTREAM.md` (GUST rewrote its history: port by hand) |
| Names, credits, license | `docs/REBRAND-PLAN.md`, `docs/SHARDS.md` |

Last verified: 2026-12-16
