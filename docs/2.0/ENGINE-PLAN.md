# Limitless engine, bot checks and reliability: master plan

Written 2026-12-19 by Opus 5.5 from codebase and web research plus 4 question rounds with Boss (approved the same day). Model:
`docs/2.0/PLAN.md` (house format) and the 1.3 item template. Area code **EN**. Specs: `specs/15-engine.md` (EN-1, EN-6, EN-7,
EN-8) and `specs/16-reliability.md` (EN-2 to EN-5, EN-9 to EN-12). Progress: `docs/2.0/engine-progress.md`. Upstream ledger:
`docs/UPSTREAM.md`.

This plan adds to `docs/2.0/PLAN.md` and `docs/1.3/NATIVE-SPEED-PLAN.md`; it does not replace them. Where an EN item absorbs an
older item it says so (EN-1 absorbs BX-3 and BX-4, EN-3 absorbs BF-9). Nothing here is built unless its status says so.

## 0. How sessions run
| Session | Model, effort | Goal | Depends on |
|---|---|---|---|
| Part 1 (before January) | Opus lead, medium; Sonnet builders, medium | EN-2 turn-ons one per release, EN-3, EN-4, EN-5, EN-11 | nothing (EN-11 needs Boss's OK) |
| Spike sessions (after January) | Opus lead, medium | one spike: EN-8, then EN-6, EN-1, EN-7; results file, numbers to Boss | Part 1 shipped or parked |
| Build sessions | Opus lead, medium; Sonnet builders | the build of a spike that passed and that Boss said yes to | the spike result |

Start line: "Read `docs/2.0/ENGINE-PLAN.md` and `docs/2.0/engine-progress.md`, then take the next item." A cut-off session restarts
from the progress file.

## 1. What this is for
Members are friends and classmates on school Chromebooks (4 GB, 4 cores), mostly on **school Wi-Fi during the school day** (N87).
That Wi-Fi is enterprise grade and fast (about 200 to 400 Mbit/s down, fast up), so bandwidth is not the bottleneck: the
Chromebook's CPU, the rewriter and round trips are. Boss's outcomes, in order:
1. **More sites work:** Google search, Cloudflare sites, games and video (N84), and sign-ins: Microsoft / school email, game and
   video sites (N85).
2. **Faster:** cheapest first (turn on what is built, EN-2), then the four big bets (N82).
3. **Reliable on 4 GB:** fewer reloads and dead tabs (EN-9), opens even when the connection is bad (EN-11).
4. **Keep up with upstream:** use what GUST and our other upstreams ship (EN-5, EN-10, EN-12).

## 2. Hard rules (never bend without a new Boss decision)
- Everything in `docs/2.0/PLAN.md` section 2 holds: no spending, no second relay, Oracle not used for Limitless, AGPL code never in
  `limitless-gate`, `~/lighthouse` or any proprietary repo, the honest bot-check line (N1 to N5), privacy exceptions only with a live
  HALL privacy line, the no-break rule, release rules, repo rules.
- **No filter-evasion features** (repo `CLAUDE.md`, D5). Members use Securly and FortiGuard (N87): EN items handle drops and blocks by
  falling back, never by getting around the filter. Upstream code written to dodge a filter is skipped (`docs/UPSTREAM.md`).
- **Server reads pages: ask per idea (N89).** Any design where our server sees a member's page in plain text goes to Boss as its
  own question with a recommendation. Today the only such idea is Bare v3 (EN-10 note).
- **Spike, then decide (N82):** each big bet (EN-1, EN-6, EN-7, EN-8) starts with a timed spike with a written pass line. The spike
  writes `docs/2.0/results/EN-<n>-spike.md`; Boss hears the numbers; the build starts only on a pass and Boss's yes.
- **Upstream ports:** GUST rewrote its history (no common ancestor with our fork point `08515a7`), so nothing is merged. Each port is
  written by hand from their diff into our files, keeps their credit, gets a failing test first and a `docs/UPSTREAM.md` row.
- rc gate runs need Boss's OK each time (repo `CLAUDE.md`). Item-tier gates and quiet-window reruns are fine.

## 3. Rules for agents
- Read this plan, the spec for your item and the progress file before any work.
- The plan is the source of truth; if code disagrees, stop and fix the plan or ask Boss (AskUserQuestion).
- Update this plan, the spec and the progress file in the same commit as the code. Commit only when Boss asks (repo rule).
- Builders get sections 2 and 3 plus their item via skill `builder-brief`. Up to 3 builders in parallel on different files.
- Every fix starts with a failing test. Gate runs only through `scripts/gate.sh` with `--base <live sha>`.
- Web facts in this plan were found 2026-12-19 and marked "unverified" where a primary source was not read: re-check those first.

## 4. Cost discipline
- Expensive thinking: EN-1 (engine build and profiles), EN-7 (transport design), EN-8 option B (moving the check into the relay).
  Everything else is builder work from the spec.
- Spikes are capped at their hours. A spike that runs over stops, writes what it learned and asks Boss.
- Numbers come from scripts (`scripts/gate.sh`, TS-10 rewriter bench, MS-5 sampler, `relay-loadtest.ts`, the BC-7 table) and
  Boss's weekend Chromebook runs (EN-4), never from guessing.

## 5. Decisions and questions
Decide alone: code structure, switch names, test shape, order inside a part, numbers marked "lead". Ask Boss: anything in section 2,
legal or privacy text, opening a port on the VPS, anything that touches the boot access check.

### Decision log (Boss, 2026-12-19 unless marked "lead")
| id | Decision | Item |
|---|---|---|
| N81 | Range: both, ranked. Before-January quick wins first, long-range bets after, each with its size. | all |
| N82 | All four big bets are in: compiled rewriter, HTTP/3 relay connection, Chrome-matching engine, slimmer VPS path. Each runs as spike, then decide. | EN-1, EN-6, EN-7, EN-8 |
| N83 | Engine: go big. Own libcurl.js build, Chrome-grade (BoringSSL, zstd, post-quantum key share, Chrome's HTTP/2 settings). EN-1 absorbs BX-3 and BX-4. | EN-1 |
| N84 | Bot-check focus: Google search, Cloudflare sites, games and video. | EN-1, EN-2, EN-4 |
| N85 | Logins that fail: Microsoft / school email, game and video sites, possibly others. BF-9 moves up into Part 1 as EN-3. | EN-3 |
| N86 | Where it hurts most is unknown: measure first (field kinds, weekend Chromebook runs). | EN-3, EN-4 |
| N87 | Members are mostly on school Wi-Fi in the school day; it is fast (200 to 400 Mbit/s). Filters: Securly (Chromebook) and Fortinet FortiGuard (network). | all |
| N88 | Chromebook runs: weekends and before big releases, sometimes other times. | EN-4 |
| N89 | Ideas where the server reads pages (for example Bare v3): ask per idea. | EN-7, EN-10 |
| N90 | Extra areas in: turn-on campaign, memory on 4 GB, upstream updates (GUST included: note what we can use, plan to add it). | EN-2, EN-9, EN-5, EN-10, EN-12 |
| N91 | Opens with no network: in the plan. Building it needs Boss's OK (it touches the fail-closed boot check). | EN-11 |
| N92 | Not picked: predict the next page, site doctor, smart relay choice across servers. Do not plan without a new ask. | - |
| N93 (lead) | Spike order after January: EN-8, EN-6, EN-1, EN-7 (cheapest first; EN-8 shows where VPS time goes). | specs 15 |

### Open questions (ask by AskUserQuestion when the item is next)
- QE1 EN-11: OK to build the offline local home (touches the fail-closed boot check)?
- QE2 EN-3: a personal Microsoft test account (never a school account) for the sign-in spike.
- QE3 Bare v3 (server reads pages): yes or no. Recommendation: no, EN-7's HTTP/2 streaming fallback keeps pages encrypted.
- QE4 EN-7: open UDP 443 on the VPS when the spike's step 1 needs it. Answered 2026-12-21 (Boss): yes, as a member switch "so we can see if it helps" (`h3Relay`, off by default, 1.12.0).
- QE5 EN-2: which HALL privacy lines are live (unblocks `POPULAR_COUNTS`, `warmSites`, image lane, `PREP_ON`).

## 6. What the research found (2026-12-19)
Codebase:
- 19 app switches are off by build default (`scripts/build-static.sh`). About 12 are finished speed or bot-check items, each stuck on
  one blocker: `streamDoc`, `solvableChecks`, `searchPage`, `liveBack`, `instantStart`, `gameMode`, `gameCache`, `visibleFirst`,
  `swDoc`, `warmSites`, `fixPacks`, `dailyLists`. Server side: `POPULAR_COUNTS`, `PREP_ON`, the image lane, rewrite prep. The rest
  (`lockdown`, `pubLane`, `pageCache`, `warm`, `rwGaps`, `accountPage`, `labs`) are off on purpose or belong to the membership plan.
- Engine: `vendor/libcurl/0.7.5` (newest libcurl.js release, Oct 2026): Mbed TLS, nghttp2, brotli; **no zstd**; no post-quantum key
  share; wasm 1.4 MB. Real Chrome sends `zstd` in Accept-Encoding and an X25519MLKEM768 key share.
- VPS path per byte: member, nginx (TLS, `deploy/relay-vps/site.conf.template`), relaygate (Node `ws`, `limitless-gate/src/wisp.ts`
  parses every Wisp frame for metering, caps, kill switch), epoxy-server (`deploy/relay/`, Rust, `wisp_v2 = true`, no extensions,
  `tcp_nodelay`), the site. Two WebSocket hops on a 2 vCPU box. VPS TCP tuning (BBR, fq, buffers) is done (SV-9).
- Rewriter: JavaScript (meriyah, CL-15 token rewriter, Worker pool, rewrite cache).
- BX-1 found proxied frames run as `data:` URLs with origin "null" (`docs/1.3/BOTCHECK-RESULTS.md`); login frames and popups
  (Microsoft) very likely hit the same cause. Per-hop Set-Cookie capture on redirects already exists in `app/main.js`.
- `sw.js` already caches the shell; the boot access check (`LB_access`) fails closed to a dead `offline` state.

Web (sources in `specs/15-engine.md` section D):
- Chrome sends X25519MLKEM768 by default since Chrome 124; a missing post-quantum key share is a common bot signal. JA4 sorts
  extensions, so the set matters more than order. Cloudflare binds `cf_clearance` to IP, UA and TLS fingerprint (third-party
  sources), so a mismatch loops.
- Chrome's HTTP/2 fingerprint (SETTINGS, WINDOW_UPDATE, pseudo-header order) differs from nghttp2 defaults; capture it, never copy.
- BoringSSL builds under Emscripten (no assembly: slower crypto); curl-impersonate's patches are MIT; curl, BoringSSL, nghttp2, zstd
  and brotli licenses are all fine in this AGPL repo.
- Scramjet uses a Rust rewriter on oxc (MIT) compiled to WebAssembly with an instance pool; Scramjet's own license is unverified.
- WebTransport (HTTP/3) carries streams without head-of-line blocking. holyWisp (C) speaks Wisp v1/v2 and WebTransport (license
  unverified). Enterprise firewalls like FortiGate often block QUIC (UDP 443), so any HTTP/3 lane needs WebSocket fallback.
- Compression Dictionary Transport (RFC 9842, Chrome 130+) and zstd are live on big sites; both need zstd in our engine.
- GUST upstream shipped a large update (Dec 2026) and rewrote its history; ledger in `docs/UPSTREAM.md`.

## 7. Build-ready standard
Each item uses the 1.3 template: **id**, **status**, **why** (decision ids), **rules** (numbered, testable), **how**, **state**,
**edge cases**, **tests** (failing first), **pass line** (spikes) or **measured by / exit**, **rollback**, **likely time**.

| File | Area | Items | Likely agent hours |
|---|---|---|---|
| `specs/15-engine.md` | Engine big bets: Chrome-grade engine, compiled rewriter, HTTP/3 relay, slimmer VPS path | EN-1, EN-6, EN-7, EN-8 | spikes 27 to 34; builds 115 to 170 |
| `specs/16-reliability.md` | Turn-ons, logins, Chromebook kit, upstream ports, memory, offline home, upstream watch | EN-2 to EN-5, EN-9 to EN-12 | 40 to 70, plus 1 h a month |

## 8. Release strategy
- One item per release (Boss's small-release rule), switch off, then on after the gate. EN-2 turn-ons are one switch per release.
- Lanes: a client-only fix is a Patch; anything members see change is a Minor; any gate or VPS change is a Minor and ships to home
  and the VPS together (relay in step rule, `CLAUDE.md`).
- EN-1 keeps the old 0.7.5 engine vendored until two releases after `chromeMatch` turns on (BX-3 rollback rule).
- EN-7 ships with WebSocket as the default and HTTP/3 as an automatic upgrade; turning it off is a switch, the WebSocket path never goes.

## 9. Work order
| Part | Items | Why this order |
|---|---|---|
| 1, before January | EN-2 turn-ons (rolling), EN-4 weekend kit, EN-3 logins, EN-5 upstream quick ports, EN-11 offline home (after QE1) | cheapest speed and the biggest complaint first |
| 2, spikes | EN-8, EN-6, EN-1, EN-7 (N93) | cheapest spike first; each result decides its build |
| 3, builds | the spikes that passed, in Boss's order; EN-9 memory; EN-10 bigger upstream ports | after numbers |
| always | EN-12 upstream watch (monthly) | keeps UPSTREAM.md current |

## 10. Progress file
`docs/2.0/engine-progress.md`: Status, Current position, Turn-on table (EN-2), Done, Carried over, Questions open, Notes for Boss.

## 11. Closing a session
Tests green, plan + spec + progress updated, commit when Boss asked (repo rule), vault handoff, next item named in the progress file.

Last verified: 2026-12-19
