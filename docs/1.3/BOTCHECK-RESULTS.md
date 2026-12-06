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
| reCAPTCHA v2 test key (pass) | yes | none | not tested (needs one click) | n/a | 2026-12-06 |
| Real site, Cloudflare managed challenge (VPS, one human click) | not run yet | | | not run yet | |

Run 2026-12-06 1:30 AM Central: rehearsal stack, chromebook profile, `main` after 1.3.3 (fixtures reachable through the test relay config).

Decision after the run: `LB_CHALLENGE_PASSABLE` stays empty. Turnstile, the most common widget, does not even draw inside Limitless,
so the card's "cannot run inside Limitless" is the honest message. hCaptcha and reCAPTCHA draw, but whether they complete needs a human
click and the real-site row (Boss, VPS); revisit the passable list only after that. `challengeCards` can turn on: it only changes the card
text and adds "Open outside", it never solves or retries a check.
