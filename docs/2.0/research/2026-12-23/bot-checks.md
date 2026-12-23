# Bot checks: what else we can honestly do (research, 2026-12-22)

No code changed. "Measured" says where, "sourced" has a link in section 4, everything else is marked estimate or unconfirmed.
Hours are agent hours and are estimates.

## 1. Answer

The best two finds are our own bugs, not the address. First, every embedded check widget loads as a `data:` frame, which Chrome treats as insecure: no `crypto.subtle`, no `navigator.userAgentData`, no IndexedDB, and the same in its workers (measured, Playwright Chromium 156, 2026-12-22). The same frame loaded as a sandboxed `blob:` URL is secure, has both, and stays just as isolated from us. Second, free members change public relay on each page by default, so a pass earned on one address is shown from another, which Cloudflare says causes challenge loops. After those: honest wording on the card, one real-key test page of our own so we can measure, and Boss's `chromeMatch` decision. Nothing officially offered to "verified" operators fits a proxy that a person drives, and the VPS address itself (blocked by Reddit, placed in Hong Kong by Google) stays a limit that only correction requests can soften.

## 2. Ideas, ranked

### 1. Run check widgets in a secure frame
- **Member notices:** Turnstile, hCaptcha or reCAPTCHA boxes (and the box inside a "Just a moment" page) finish on sites where they now fail or loop.
- **Why it should work:** measured in our setup: `data:` child of a `blob:` page has `isSecureContext` false, `crypto.subtle` missing, `userAgentData` missing. `blob:` with `sandbox="allow-scripts"` (no `allow-same-origin`): secure true, both present, origin still `null`, cannot read `top`. Web Crypto is secure-context only (sourced, S1). Real Chrome never gives a vendor widget less than this.
- **Not proven:** that any vendor fails real sitekeys *because* of this. Test keys pass even in `data:` frames (`docs/1.3/BOTCHECK-RESULTS.md`).
- **How:** `proxyIframe` (`app/main.js` about 9728 to 9755) builds a Blob and sets a sandbox without `allow-same-origin`, challenge hosts only, behind a switch. Keep the `#fragment`. Cover nested frames. Do **not** use an unsandboxed blob: that would give the vendor our origin and storage.
- **Size:** 4 to 8 h. **Risk:** the sandbox attribute can change popups or forms; a widget that needs real storage still gets only the shim.
- **Measure:** stack fixture asserts secure and `crypto.subtle` inside the widget and tokens still return; then idea 3.
- **Small, build now** (switch off).

### 2. One exit address per site for free members
- **Member notices (free plan):** asked once, not on every page of the same site.
- **Why:** pool mode is on by default and calls `pickPoolWisp` on each navigation (`app/main.js` 13545 to 13556), a weighted round robin. Cloudflare: solving from a different IP than the one that issued the challenge is not valid and may loop (sourced, S2). The "spread" multi-relay option also changes relay per connection.
- **How:** when a site has challenged or holds a clearance cookie, remember its relay and use it for that site and for the check vendor's hosts. Skip BX-5's relay switch when a clearance cookie exists. This reduces address changes, it adds none.
- **Size:** 3 to 5 h. **Risk:** a pinned relay dies (drop the pin, ask again once). A public relay may itself use several addresses (unconfirmed).
- **Measure:** e2e with two stub relays: same relay for site and vendor across three loads.
- **Small, build now.**

### 3. Our own real-key test page
- **Member notices:** nothing; it tells us whether fixes work before members find out.
- **Why:** test sitekeys always answer as scripted. A free Turnstile widget with a real key, plus a managed-challenge rule on one test path of a zone we already have, gives the missing "real site" row without touching anyone else's site. No new domain or spending.
- **Size:** 2 to 3 h plus one human click per case (no automated clicks). **Risk:** low; it is a Cloudflare dashboard change on a production zone. One site is not every site.
- **Measure:** table of token yes/no, loop yes/no, error code, with each switch on and off, from home and from the VPS.
- **Needs Boss** (dashboard change and the click).

### 4. Honest card with the real reason
- **Member notices:** instead of "cannot run inside Limitless", one plain line that fits the case, plus what to do.
- **Why:** Cloudflare publishes causes and asks visitors to send the site the error code and Ray ID (sourced, S3, S4). We have `cf-ray` and the card already has Open outside and Report.
- **Proposed copy:**
  - Address blocked (403): "This site blocks the address Limitless connects from. Trying again will not help. Open it outside Limitless."
  - Check asked: "This site wants to check you are a person. Limitless shares one address between members, so sites ask more often."
  - Loop (same site twice after a pass): "The site did not accept the pass. Open it outside Limitless." plus the Ray ID to copy.
  - Custom browser identity set: "You changed your browser identity in Settings. Checks often fail with that. Use my real one."
- **Size:** 3 to 4 h. **Risk:** wrong reason shown; only claim what the status code proves.
- **Measure:** e2e per case; fewer "Report this site" presses per card shown.
- **Small, build now.**

### 5. Decide `chromeMatch`
- **Member notices:** some "checking your browser" walls disappear (measured 2026-12-21 from the VPS: fortnite.com 0 of 5 to 5 of 5 let through, no site worse, 12 sites, `docs/2.0/results/EN-1-spike.md`).
- **Still needed:** (a) Boss's Chromebook profile capture, since 153 and 156 are Chrome for Testing and ChromeOS header order may differ; (b) Chromebook boot and handshake numbers against the EN-1 lines; (c) the same A/B repeated once on another day, because 5 loads per site is a small sample; (d) a 7-day habit of recapturing each new Chrome major. The `engine-progress.md` table still says the challenged-address A/B is missing; it was run.
- **Size:** 2 to 4 h plus 15 minutes of Boss. **Risk:** bigger WASM, another engine to keep current.
- **Needs Boss.** Stays off until then.

### 6. Real browser identity on checked sites
- **Member notices:** a member who set a custom User-Agent stops looping on checked sites.
- **Why:** Cloudflare says it cannot support extensions that modify the User-Agent (sourced, S2). Our Settings lets members set one (`limitless:ua:page:v1`).
- **How:** for a challenged host and the vendor hosts, ignore the custom value in header and page alike (one button on the card, or automatic).
- **Size:** 1 to 3 h. **Risk:** very low; how many members set one is unknown (estimate: few). Not tested whether header and page values ever disagree.
- **Small, build now.**

### 7. Fix what databases say about our VPS address
- **Member notices:** Google and others stop showing a wrong country; possibly fewer checks (estimate, not promised).
- **Why:** Google answered the VPS with a redirect to google.com.hk (measured, EN-1 spike). IPinfo and MaxMind take free corrections; IPinfo says it is Cloudflare's location provider (sourced, S5 to S7).
- **How:** check what each says, submit corrections, ask RackNerd whether they publish a geofeed, confirm abuse contact and reverse DNS (BC-6 done). Also look the address up on blocklists monthly. One third-party sample found 24 of 30 RackNerd addresses on at least one list, mostly a minor list (sourced, S8); ours is unchecked.
- **Size:** 1 to 2 h. **Risk:** none technical; weeks to take effect, may be refused.
- **Needs Boss** (outward forms in the company's name).

### 8. Answer client-hint requests like real Chrome
- **Member notices:** possibly fewer repeat checks.
- **Why:** real Chrome sends more `sec-ch-ua-*` detail when a site asks with `Accept-CH` / `Critical-CH`. We send only the three basic ones (measured, `app/main.js` `lbClientHints`; no `accept-ch` handling found). The values would be the member's own, from `navigator.userAgentData`.
- **Unconfirmed:** that any vendor currently asks and penalises silence. Log that first (1 h).
- **Size:** 3 to 5 h. **Risk:** goes past "match the Chrome version".
- **Needs Boss** (D5).

### 9. Write to the sites that block us outright
- **Member notices:** a specific site members want starts working, or we tell them it will not.
- **Why:** Reddit refuses the address with either engine (measured, EN-1 spike). Only the site can change that.
- **Size:** 1 h per site. **Risk:** likely no answer (estimate).
- **Needs Boss** (outward contact).

## Why our pages fail even when the human clicks

| Cause | State |
|---|---|
| Widget frame insecure (`data:`) | open, idea 1 (measured) |
| Workers inside it insecure too | open, same fix (measured) |
| `postMessage` / origin `null` | fixed by BX-1 (`solvableChecks`, on) |
| Widget requests carried the page's Origin | fixed by BX-1; `engine-progress.md` says reCAPTCHA "still fails as before" |
| Storage, cookies, IndexedDB in opaque frames | shimmed or refused; idea 1 does not add real storage |
| Page address is `blob:` and `location.ancestorOrigins` names our host to widgets | measured; the browser does not allow changing it, and we should not fake it |
| Exit address changes between issue and solve | free plan, idea 2 |
| TLS and HTTP/2 not Chrome's | idea 5 |
| Custom User-Agent | idea 6 |
| WASM, timing | no evidence found either way |

## How vendors decide (short)
- All combine address reputation, TLS/HTTP, browser signals and behaviour; a hosting address raises the score but is one input (sourced secondary, S9; no official Akamai, HUMAN or hCaptcha text found).
- DataDome says a human who solves its CAPTCHA continues and the model learns (vendor claim, S10).
- Google says shared networks, VPNs and proxies can trigger "unusual traffic", and one bad device affects everyone on the address (sourced, S11). For us: one abusive member costs all members.
- `cf_clearance` is `SameSite=None; Secure; Partitioned`, 30 minutes by default and set by the site (sourced, S12, S13). "Asked once" can only mean once per site per lifetime.
- Other web proxies: Scramjet and Ultraviolet serve frames as ordinary same-origin URLs, which are secure contexts (from their design, not checked in source). Licences reported: Scramjet AGPL-3.0, Ultraviolet MIT, with conflicting listings (S14). Copy nothing without reading the LICENSE file.

## 3. Dead ends
- **Verified bots / Web Bot Auth / signed agents:** for bots and agents that identify themselves; Cloudflare says its own general browsing layer does not qualify (S15). Signing member traffic would label people as bots, and TLS ends on the member's device, so the relay cannot add a signature.
- **Private Access Tokens / Privacy Pass:** Apple devices in practice; nothing found for ChromeOS (S16).
- **Private State / Verification Tokens, PACT:** trial or proposal stage (S17); tokens are tied to real origins and our pages run under ours (inference).
- **IPv6 exit:** relay is IPv4 only (`resolve_ipv6=false`); RackNerd IPv6 unconfirmed, and using it to get round a block is address shifting. Not recommended.
- **Extending a clearance:** the site sets the lifetime.
- **Not allowed:** solvers, automated clicks, residential or rotating addresses, sharing passes between members, faking fingerprints beyond the Chrome version, any Google sign-in workaround.

## 4. Sources
- S1 https://developer.mozilla.org/en-US/docs/Web/API/Crypto/subtle and https://www.w3.org/TR/secure-contexts/
- S2 https://developers.cloudflare.com/cloudflare-challenges/concepts/how-challenges-work/
- S3 https://developers.cloudflare.com/cloudflare-challenges/troubleshooting/challenge-solve-issues/
- S4 https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/
- S5 https://ipinfo.io/corrections
- S6 https://www.maxmind.com/en/geoip-data-correction-request
- S7 https://community.ipinfo.io/t/ipinfo-is-the-ip-geolocation-data-provider-of-cloudflare/6841
- S8 https://dev.to/mazijuacc/i-sampled-330-ips-from-11-vps-providers-reverse-dns-ranged-from-0-to-100-and-the-blocklist-5cgd
- S9 https://proxyempire.io/datadome-bot-detection/
- S10 https://datadome.co/learning-center/datadome-captcha-results/
- S11 https://docs.cloud.google.com/recaptcha/docs/faq and https://support.google.com/websearch/thread/2596872
- S12 https://developers.cloudflare.com/cloudflare-challenges/concepts/clearance/
- S13 https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/challenge-passage/
- S14 https://docs.crllect.dev/reference/official-docs and https://github.com/MercuryWorkshop/scramjet
- S15 https://developers.cloudflare.com/bots/concepts/bot/verified-bots/ and https://blog.cloudflare.com/signed-agents/
- S16 https://webdecoy.com/blog/private-access-tokens-pat-apple-captcha-killer/
- S17 https://www.ghacks.net/2026/06/23/cloudflare-and-major-browsers-develop-private-access-control-tokens-to-separate-legitimate-traffic-from-bots/

Sources were read as search summaries: the page fetch tool was unavailable in this session. Check a quote against the page before relying on it.
