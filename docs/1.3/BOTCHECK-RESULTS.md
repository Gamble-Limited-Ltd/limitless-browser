# BC-4 challenge experiment results

Step 1 of BC-4 (`docs/1.3/specs/06-bot-checks.md`). Test sitekeys only, one load per case, no automated clicks. Fixture rows come from
`LB_CHALLENGE=1 ... tests/stack/challenge.spec.js` (written to `test-results/challenge-<sha>.json`). The real-site Cloudflare row needs one
human click by Boss and is not part of the fixture run.

| Case | Renders | Error | Completes (token) | Clearance kept | Date |
|---|---|---|---|---|---|
| Turnstile always-pass | no (widget iframe never appears) | none shown | no (this key passes with no click, so it should have) | n/a | 2026-12-06 |
| Turnstile always-fail | no | none shown | no | n/a | 2026-12-06 |
| Turnstile interactive | no | none shown | no | n/a | 2026-12-06 |
| hCaptcha test key (pass) | yes | none | not tested (the test key needs one click; the run clicks nothing) | n/a | 2026-12-06 |
| reCAPTCHA v2 test key | draws, postMessage origin errors | draws; `c is not a function`, `Timed out.` and the storage-access error are gone; still `reCAPTCHA Timeout` before any click, no token (cause 4 open, below) | 2026-12-13 |
| Real site, Cloudflare managed challenge (VPS, one human click) | not run yet | | | not run yet | |

Run 2026-12-06 1:30 AM Central: rehearsal stack, chromebook profile, `main` after 1.3.3 (fixtures reachable through the test relay config).

Decision after the run: `LB_CHALLENGE_PASSABLE` stays empty. Turnstile, the most common widget, does not even draw inside Limitless,
so the card's "cannot run inside Limitless" is the honest message. hCaptcha and reCAPTCHA draw, but whether they complete needs a human
click and the real-site row (Boss, VPS); revisit the passable list only after that. `challengeCards` can turn on: it only changes the card
text and adds "Open outside", it never solves or retries a check.

## BX-1 diagnosis

Run 2026-12-13 (rehearsal stack, chromebook profile, `item/bx1-solvable`; `LB_CHALLENGE=1 LB_CHALLENGE_CLICK=1 tests/stack/challenge.spec.js`, test sitekeys only; the harness clicks the widget once, like a member, and records iframes, vendor requests and console errors). Switch `features.solvableChecks` off = the 2026-12-06 behaviour.

**Cause (Turnstile and the same family).** Every runtime-created iframe is loaded as a `data:` URL (`proxyIframe`), so the widget has the origin "null", and the page frame is a blob of the shell's origin. Messages between a widget and its page then die in both directions: the sender's `targetOrigin` (`https://challenges.cloudflare.com`, the page's origin) never matches the recipient ("does not match the recipient window's origin ('null')"), and where a message does arrive `event.origin` is "null" and Turnstile drops it ("Ignored message from wrong origin: null"). That is why the widget never drew and no error showed. Not the cause: the rewritten `api.js` (it runs), `proxyIframe` itself (the iframe is made), Trusted Types or a CSP meta.

**Second cause (hCaptcha).** The blob XHR path of the runtime XHR shim set `responseType` on a native synchronous XHR; a window may not do that even for '' (InvalidAccessError), so hCaptcha's script died with a page error.

**Hooks (all behind `LB_SOLV` in the frame runtime, one per cause):** (1) `postMessage` on a child window, on `parent` in a widget, on `window.frames` and anything reached through them goes out with targetOrigin `*` (a Proxy per window, one cached wrapper so `event.source === iframe.contentWindow` still holds); (2) `MessageEvent.origin` answers the real origin of a proxied frame (its `data-lb-frame-src`, the page's origin passed down as `window.__lbPO`) where the browser says "null"; (3) sync blob XHR never sets `responseType` (bytes read as text and converted). Also, unconditional: `google.com/recaptcha/*` joins the challenge hosts the ad blocker never blocks (was blockable when the list holds google.com; test in `tests/e2e/bx1-solvable.spec.js`).

| Case | Switch off | Switch on (one click for the interactive keys) | Date |
|---|---|---|---|
| Turnstile always-pass | no iframe seen, no token | token (length 21) | 2026-12-13 |
| Turnstile always-fail | no, no error | `error:600010` (the key's expected answer) | 2026-12-13 |
| Turnstile interactive | no, no token | token (21) after one click | 2026-12-13 |
| hCaptcha test key | draws, `challenge-error` | token (length 36) after one click | 2026-12-13 |
| reCAPTCHA v2 test key | draws, postMessage origin errors | token (length 1870) after one click in the live-widget harness (causes 1 to 4); stack fixture re-run open | 2026-12-14 |
| Real site, Cloudflare managed challenge (step 3, one human click) | not run | not run | open |

**Step 2 causes (2026-12-13, same branch, all behind `LB_SOLV`).** hCaptcha: its checkbox and challenge frames read frame id, host and options from `location.hash`; a `data:` frame has an empty hash, so the frame script started and then did nothing (no errors, no messages, the page's chat timed out with `challenge-error`, "Checkbox iframe failed to initialize"). Hook: `proxyIframe` appends the original URL's fragment to the `data:` URL (a data URL keeps its fragment in `location.hash`). reCAPTCHA, three causes found and fixed: (a) `c is not a function`: the postMessage Proxy bound every function it handed out, which strips `.prototype` and statics from constructors; reCAPTCHA reads `HTMLIFrameElement` off a clean about:blank frame's window, so it got a prototype-less function. Fix: only functions without a `.prototype` are bound. (b) `reCAPTCHA Timeout` after the Worker: the Worker shim ignored `addEventListener` and `postMessage` calls made before its script was fetched; the anchor listens before the worker exists. Fix: both are kept and replayed (transfer lists now pass through). (c) `Timed out.`: the `data:` anchor is an insecure context, so `document.requestStorageAccess()` rejects; in a widget it now resolves. Also: a sibling widget of the same vendor (anchor and bframe) arrives with origin "null"; `MessageEvent.origin` answers the widget's own origin for it. Reference run (plain Chromium, same fixture, same test key) completes with a token, so the page, keys and network are fine.

**reCAPTCHA cause 4 (fixed 2026-12-14, behind `LB_SOLV`).** The earlier reading (the anchor never posts the port to the bframe) was wrong: traced against a plain Chromium run, the `recaptcha-setup` messages and ports match in order. The real cause is the next call: after the click the bframe POSTs `api2/reload` and Google answers `403` (the page then sees `Error in protected function: 2` and the error callback). Replaying the reference run's own request with single headers changed showed the request is refused when `Sec-Fetch-Site: cross-site` goes with `Origin: https://www.google.com` (everything else, body, cookie, Referer, UA, was accepted). Every request a widget made carried the page's Origin, Referer and Sec-Fetch-Site (computed from `pageUrl`), so Google saw a cross-site call it can not have. Fix: the widget runtime adds its own URL (`fu`) to its `q` message, the top window passes it as `opts.__from`, and `doFetch` uses it in place of `pageUrl` for Origin, Referer and the Sec-Fetch-* block (only with the switch on). Result: the real widget, run through the proxy with a Node-backed libcurl stand-in (`tests/e2e/bx1-recaptcha-live.spec.js`, `LB_RECAPTCHA_LIVE=1`, real network), returns a token (length 1870) after one click, `rresp` and `uvresp` both 200. Caveat: that harness has no VPS relay, and its fetch must send a User-Agent equal to the browser's `navigator.userAgent` (reCAPTCHA compares the header with the one in its report; the app does that when `reqHygiene` is on). Not yet re-run through the full stack fixture (`tests/stack/challenge.spec.js`, needs the gate lock), and no real-site row.

Decision: `LB_CHALLENGE_PASSABLE` stays empty. Its kinds are page-level (`interstitial`, `hard`, `widget`), `widget` covers hCaptcha and reCAPTCHA too (not completing), and `interstitial` is the real-site row (open, Boss). Turnstile and hCaptcha completing on the fixture are the first proofs; the bar for `widget` waits for the stack fixture run of reCAPTCHA or for a per-vendor kind. The switch ships off.

Open: step 3 (real Cloudflare interstitial with one human click, then whether the next load carries `cf_clearance`, i.e. loops or not); the stack fixture re-run of reCAPTCHA (cause 4 is fixed in the live-widget harness).
