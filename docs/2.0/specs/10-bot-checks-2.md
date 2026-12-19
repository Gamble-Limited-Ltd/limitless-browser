# 10: Bot checks, round two (spec, 2026-12-07)

Area code **BX**. Decisions N1 to N8, N50 (`docs/2.0/PLAN.md` section 5). Builds on spec 06 (`docs/1.3/specs/06-bot-checks.md`):
BC-4 cards (live, `challengeCards` on since 1.3.4), BC-5 keep the pass (proved by `tests/e2e/bc5-keeppass.spec.js`, no switch needed),
BC-6 reverse DNS (done), BC-7 weekly table and BC-9 hints (planned, still owned by spec 06). BC-8 (SearXNG) is replaced by BX-8.

## 0. Rules for every item
1. The member clicks; Limitless never clicks a check, never sends a check to a solving service, never shares a pass between members.
2. Chrome matching copies only the Chrome version the member's own browser reports (N2). A non-Chromium browser (Firefox, Safari)
   keeps today's behaviour: its real UA and today's connection, no matching.
3. Google sign-in stays on the Google card (`features.googleSignin`); no item here works around it.
4. Every item has a switch, ships off, turns on only after the official sites, the 42-site list and full e2e pass (no-break rule).
5. Tiers (N6): everything in this spec runs on every plan, because it runs on the member's device. Nothing here costs VPS CPU.

## 1. What we know (2026-12-07)
- Fixture run 2026-12-06 (`docs/1.3/BOTCHECK-RESULTS.md`): Turnstile never draws inside Limitless (no iframe, no error); hCaptcha and
  reCAPTCHA test widgets draw; completion not tested. The real-site Cloudflare row is still open.
- Why a pass may loop even when it completes: the page runs in real Chrome on the Chromebook, but the HTTPS connection is libcurl.js
  0.7.5 (its own TLS stack inside WASM). The UA says Chrome (request hygiene sends the real UA since 1.1) while the TLS ClientHello and
  HTTP/2 settings say "not Chrome". Third-party reports say `cf_clearance` is tied to IP, UA and TLS fingerprint; Cloudflare's own docs
  say "tied to the visitor and device" only. BX-1 measures which of these matters before BX-3 is sized for good.
- Google search answers the VPS address with "unusual traffic"; `lite.duckduckgo.com` did too (1.3.1), `html.duckduckgo.com` does not.

## BX-1 Checks that render and complete
- **Status:** steps 1 and 2 built 2026-12-13 on `item/bx1-solvable` (switch off, not deployed): Turnstile and hCaptcha test keys now draw and return a token after one click behind the switch (hCaptcha cause: its frames read their id and host from `location.hash`, a `data:` URL needs the fragment kept); reCAPTCHA v2: four causes fixed 2026-12-14 on `item/bx1-recaptcha` (the fourth: a widget's requests carried the page's Origin/Referer/Sec-Fetch-Site and Google's `reload` answered 403), token in the live-widget harness, stack fixture re-run open; step 3 (real site) open, needs Boss; `LB_CHALLENGE_PASSABLE` still empty. Results in `docs/1.3/BOTCHECK-RESULTS.md` "BX-1 diagnosis". **Likely time:** 12 to 18 h. **Tiers:** all. **Switch:** `features.solvableChecks` (build `LB_FEATURE_SOLVABLECHECKS`).
- **Why:** N1. Today the honest card is the only outcome; the most common widget cannot even draw.
- **Rules:**
  1. Step 1 (diagnose, no product change): with the Turnstile always-pass test sitekey fixture, find why the widget never inserts its
     iframe. Candidates to check in order: the `challenges.cloudflare.com` script rewritten in a way that breaks its own origin checks;
     its iframe going through `proxyIframe` with a `blob:`/lane origin it refuses; `postMessage` origin checks between the widget
     iframe and the page (the runtime wraps `postMessage`); `window.top`/`parent` access; a CSP or Trusted Types meta. Write the cause
     in `docs/1.3/BOTCHECK-RESULTS.md` (new section "BX-1 diagnosis").
  2. Step 2 (fix): make the test-key widgets of Turnstile, hCaptcha and reCAPTCHA draw and return a token with one human click (the
     interactive keys) inside Limitless, by fixing the runtime gap found in step 1 (one hook per cause, like `rwGaps`).
  3. Step 3 (interstitial): the Cloudflare managed challenge page ("Just a moment") runs inside the frame and, after it finishes, the
     next navigation carries `cf_clearance`. Real-site row: one load from `lbtest`, one human click by Boss at most.
  4. When the experiment shows a kind completes, add it to `LB_CHALLENGE_PASSABLE`; the card then becomes the slim bar ("This site is
     checking that you are a person. Complete it below.") as BC-4 step 2 already describes.
  5. If a pass completes but the next load is challenged again (loop), record it as "loops" in the results table: that is the input
     that moves BX-3 into wave B.
- **State:** `LB_CHALLENGE_PASSABLE` contents; results file; no new storage.
- **Edge cases:** a widget inside a nested iframe; a site that renders the widget only after a user gesture; a challenge in a popup
  (popup bridge); Data saver on (must not block the widget's script); the ad blocker must never list challenge hosts
  (`challenges.cloudflare.com`, `hcaptcha.com`, `recaptcha.net`, `google.com/recaptcha`): add a test that fails if the blocklist matches them.
- **Tests (failing first):** `tests/stack/challenge.spec.js` cases flip from "renders: no" to "renders: yes, token after click" for the
  interactive keys (Playwright clicks the test widget: test keys only); e2e `botcheck.spec.js` for the bar vs card choice.
- **Measured by:** BC-7 table column "works after one human action".
- **Rollback:** switch off, `LB_CHALLENGE_PASSABLE` emptied.

## BX-2 Keep the pass
Done by BC-5 (clearance cookies are ordinary jar cookies, no switch). BX-3 adds one rule: when the Chrome profile in use for a host
changes (member updated Chrome, or BX-4 fell back), the clearance cookies for that host are dropped, because they were issued to the
old fingerprint and would only cause a loop.

## BX-3 Connections that match the member's own Chrome
- **Status:** steps 1 to 3 done 2026-12-19, switch off (survey and results `docs/2.0/research/BX3-SURVEY.md`; build `scripts/build-libcurl.sh`; engine `vendor/libcurl/0.7.5-bssl1`, profiles for Chromium 153 and 156 captured, JA4 and HTTP/2 fingerprint equal Chromium); Worker path, Chromebook capture and speed measure, real-site rows (step 5) open. Built as part of EN-1 (`docs/2.0/specs/15-engine.md`, N83: BoringSSL, zstd and the post-quantum key share added). **Likely time:** 40 to 55 h (includes the CL-19 build steps it needs). **Tiers:** all (client side, N6).
  **Switch:** `features.chromeMatch` (build `LB_FEATURE_CHROMEMATCH`), plus a per-site fallback (BX-4).
- **Why:** N1, N2. Removes the UA vs connection mismatch, the main reason checks appear and passes loop.
- **Rules:**
  1. Profiles: a table `vendor/chromematch/profiles.json`, one entry per Chrome major version we support (the current stable and the
     two before it, plus the ChromeOS LTS major if different): TLS ClientHello (cipher list and order, extensions and order, supported
     groups, signature algorithms, ALPN, GREASE use, record size limit, certificate compression), HTTP/2 SETTINGS values and order,
     WINDOW_UPDATE, pseudo-header order, priority frames, and the header order for navigations, scripts, images and XHR.
  2. The profile is chosen from the member's own `navigator.userAgentData` (major version) or the UA string; no exact match uses the
     nearest older supported major; non-Chromium = no matching (rule 0.2).
  3. Profiles are captured from real Chrome, not copied from another project: a capture script (`scripts/chromematch-capture.mjs`)
     opens a local TLS echo server (fixtures container) with Playwright's Chromium and the Chromebook's Chrome (Boss's Chromebook, one
     manual visit to a capture page when a new major lands), and writes the profile JSON. Checked against JA4 and the HTTP/2 fingerprint
     printed by the echo server.
  4. Engine: a custom build of the libcurl.js WASM (CL-19 path: own build of libcurl.js with a TLS library that can be configured to
     emit these ClientHellos; BoringSSL as in Chrome is the reference). The survey step picks the library and checks licenses (MIT/BSD/
     ISC/Apache/LGPL are fine in this AGPL repo; record in `vendor/libcurl/<ver>/` with its notices). Existing LGPL notice for libcurl.js
     stays.
  5. Updating: when Chrome stable moves to a new major, the capture runs within 7 days and the new profile ships as a Patch; a missing
     profile is never an error (nearest older one is used).
  6. No other spoofing: screen, fonts, canvas and every in-page signal are the member's real Chrome already, untouched.
- **How:** step 1 survey (which TLS library builds to WASM with full ClientHello control; size of the new `.wasm`; startup cost on the
  Chromebook profile); step 2 build pipeline (`scripts/build-libcurl.sh`, pinned versions, reproducible); step 3 profile plumbing
  (`LB_chromeMatch.profileFor(ua)` passes the profile to the session at `LB_swapSession`, both main thread and `curlWorker`); step 4
  HTTP/2 settings and header order; step 5 gate run and real-site rows.
- **State:** `vendor/libcurl/<new ver>/`, `vendor/chromematch/profiles.json`, device key `limitless:chromematch:fallback:v1`
  (BX-4), `rwVer` unaffected.
- **Edge cases:** HTTP/1.1-only sites; sites behind old TLS (1.2 only, RSA key exchange): must still connect; the WASM size grows the
  boot (must stay inside the boot size gate); the Worker path and main thread must use the same profile; a member who changes UA in
  Settings (custom UA) gets matching only if the custom UA is a Chromium UA of a supported major, else none.
- **Tests (failing first):** stack spec against the TLS echo fixture: the JA4 and HTTP/2 fingerprint seen for each profile equal the
  captured Chrome values; e2e: the profile choice from UA strings (Chrome 131 to profile 131, Chrome 129 when only 130/131 exist to
  nearest older, Firefox to none); speed A/B shows no row regressing in every run; full sites suite at least as green as before.
- **Measured by:** BC-7 table with a new column "Chrome match on" (challenge rate on vs off per site, weekly).
- **Rollback:** `LB_FEATURE_CHROMEMATCH=false` (old libcurl 0.7.5 path stays vendored until two releases after turn-on).

## BX-4 Automatic per-site fallback
- **Status:** built 2026-12-19 with the switch OFF (`features.chromeMatch`, `LB_FEATURE_CHROMEMATCH`); waits on the BX-3 engine (matched session is a null stub, `vendor/chromematch/profiles.json` is `{majors: []}`, so every host uses the old path). **Likely time:** 3 to 4 h. **Tiers:** all.
- **Why:** N3.
- **Rules:**
  1. A host is put on the device fallback list when, with chromeMatch on, the document load fails with a TLS error class (`tls`,
     `cert`) or a connect reset on the handshake, twice in 10 minutes, and the same load succeeds once with the old path (one automatic
     retry with the old path is allowed for this purpose).
  2. Fallback entries expire after 7 days or when the build sha changes (a fix may have shipped), whichever is first.
  3. Each new entry sends an automatic report (BF-14 channel): site and `chromematch_fallback`, nothing else.
- **State:** `limitless:chromematch:fallback:v1` `{host: {at, sha}}`.
- **Tests:** e2e with a stub curl that fails the matched path for one host: second load uses the old path, entry stored, report sent,
  entry gone after a sha change.
- **Rollback:** part of BX-3's switch.

## BX-5 Smarter quiet retry
- **Status:** built 2026-12-10, live in 1.4.2 with the switch off. Not tested yet: the paid path and the real pool pin and restore. **Likely time:** 2 to 3 h. **Tiers:** all. **Switch:** `features.checkRetry`.
- **Why:** N7, N50.
- **Rules:**
  1. When `LB_botKind` flags a document (any kind) on a GET navigation that is not already a retry, `go()` retries once before the card:
     paid members on a fresh session to our relay (`lbReconnect`), free members on the next-best public relay by `rankPoolCandidates`.
  2. Clearance and session cookies stay; nothing else about the request changes.
  3. At most one retry per host per 10 minutes; the card shows if the retry is flagged too.
  4. Never on POST, never inside a popup flow, never for `hard` kind more than once a day per host.
- **Tests:** e2e stub: first answer a challenge, second a page: page shown, no card; both challenges: card after exactly one retry.
- **Rollback:** switch off.

## BX-6 Report this site
- **Status:** built 2026-12-10 (`item/bx6-report`). The gate has no `site_broken` category, so it posts `broken` with the note `site_broken kind: <kind>`. **Likely time:** 2 h. **Tiers:** all. **Switch:** none (it is a button).
- **Why:** N7.
- **Rules:** a "Report this site" button on the challenge card, the Site Refused card and the error card posts to the existing
  `POST /_lb/report` (category `site_broken`, `site` = registrable domain, `includeSite: true`, kind from `LB_botKind` or the error
  class). One report per host per day per device. The button turns into "Reported, thanks". Paid members also see "Ask us to fix it"
  that opens the site request form (MB-7).
- **Tests:** e2e: button posts the right body once; second click in the same day does nothing.

## BX-7 Hints and the "cannot work here" list
Owned by spec 06 BC-7 and BC-9. Addition: BX-1 and BX-3 results feed `sites-status.json`; a site that fails with both on after two
weekly BC-7 runs gets `cannot-work-here` with the plain reason (N8: try, then be honest). Strictest vendors (DataDome, PerimeterX,
Akamai, Imperva) get the same fair try and no standing work item.

## BX-8 Limitless search page (DuckDuckGo)
- **Status:** built 2026-12-12 (`item/bx8-search`), switch off, not deployed; the top-result hover prefetch is built (`item/small-fixes`: `LB_pf.hover(url, true)` skips the same-site rule for the first result link only, other LD-2 limits apply). **Likely time:** 6 to 8 h. **Tiers:** all. **Switch:** `features.searchPage` (build `LB_FEATURE_SEARCHPAGE`). Also covers SP-8 (faster results).
- **Why:** N5. Google search shows "unusual traffic" on our addresses; DuckDuckGo's html endpoint works through the VPS today.
- **Rules:**
  1. Address bar and start page searches with the default engine go to `limitless://search?q=` which fetches
     `https://html.duckduckgo.com/html/?q=` through the normal fetch path (cookies off for it) and renders the results in Limitless's own
     page (title, URL, snippet; no ads block; links call `go()`).
  2. A "Search Google instead" link sits at the top of every results page and opens the Google results page in the tab (it may show
     the check card; that is honest).
  3. Next page of results uses DuckDuckGo's own form fields (`s`, `dc`, `vqd` as the html page gives them).
  4. The member's chosen engine in Settings still wins: the page is used only for `ddg` and `ddglite` (`ddglite` becomes an alias of
     the page).
  5. Speed (SP-8): on address bar focus, a HEAD to `html.duckduckgo.com` warms the connection (once per 5 minutes); the top result
     gets the existing hover prefetch rules.
  6. Rendering is DOM-built with `textContent`, http(s) links only.
- **State:** none new (engine key `limitless:engine:v1` unchanged).
- **Edge cases:** DuckDuckGo changes its html markup: parse failure shows the raw html page as today (fallback, auto report
  `search_parse`); DuckDuckGo shows its own check: card plus the Google link.
- **Tests:** e2e with a saved results fixture (parse, links, next page, Google link); parse-failure fallback; speed A/B on a search row
  added to the fixtures.
- **Rollback:** switch off (old engine URLs).

## BX-9 Google search tracking
- **Status:** home row built 2026-12-13 (`google-search` in `tests/stack/real-sites.json`, so the BC-7 table has it); VPS row and the chromeMatch column wait for BX-3 and the VPS run. **Likely time:** 1 h plus weekly runs. Adds `google.com/search?q=test` from home and VPS to the BC-7 table with
  and without chromeMatch, so Boss can see when Google search starts working. No Google-specific workaround is built (rule 0.3).

## Decisions for Boss
None open. Decided: N1 to N8, N50.

Last verified: 2026-12-07
