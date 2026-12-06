# BC-4 challenge experiment results

Step 1 of BC-4 (`docs/1.3/specs/06-bot-checks.md`). Test sitekeys only, one load per case, no automated clicks. Fixture rows come from
`LB_CHALLENGE=1 ... tests/stack/challenge.spec.js` (written to `test-results/challenge-<sha>.json`). The real-site Cloudflare row needs one
human click by Boss and is not part of the fixture run.

| Case | Renders | Error | Completes (token) | Clearance kept | Date |
|---|---|---|---|---|---|
| Turnstile always-pass | not run yet | | | n/a | |
| Turnstile always-fail | not run yet | | | n/a | |
| Turnstile interactive | not run yet | | | n/a | |
| hCaptcha test key (pass) | not run yet | | | n/a | |
| reCAPTCHA v2 test key (pass) | not run yet | | | n/a | |
| Real site, Cloudflare managed challenge (VPS, one human click) | not run yet | | | not run yet | |

Decision after the run: which interstitial kinds go into `LB_CHALLENGE_PASSABLE` (empty today).
