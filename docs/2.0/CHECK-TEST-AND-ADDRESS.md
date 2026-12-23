# Check test page (N108) and address correction (N109)

## Test page: `https://checktest.taps-holdings.org`
Cloudflare Worker `check-test`, code in `deploy/checktest`, deployed through the hub 2026-12-23. Says "Not set up yet" until step 2.
Menu names are from memory and may differ a little.

Boss, once, in the Cloudflare dashboard:
1. **Turnstile, Add widget.** Name `Limitless check test`, hostname `checktest.taps-holdings.org`, mode Managed. Create. It shows a site key and a secret key.
2. **Workers & Pages, `check-test`, Settings, Variables and Secrets.** Add two, both type Secret: `SITEKEY` (the site key) and `SECRET` (the secret key). Deploy. Never paste the secret key in chat.
3. **`taps-holdings.org`, Security rules, new custom rule.** Name `check test`. Hostname equals `checktest.taps-holdings.org` AND URI Path equals `/full`. Action: Managed Challenge. Deploy.

Then a person opens both pages, first in plain Chrome, then in Limitless on the same Chromebook. No automated clicks.

| Case | Box page `/` | Full page `/full` |
|---|---|---|
| Plain Chrome | | |
| Limitless, home relay | | |
| Limitless, VPS relay | | |

`/full` only proves something after step 3: before that it says PASSED to everyone.
Undo: delete the rule, the widget, and the Worker.

## Address correction: `107.173.50.59`
Not checked yet: what each database says today (no web access from this session). Look first; skip a form if it already says Buffalo, New York, United States.

| Who | Page |
|---|---|
| IPinfo | https://ipinfo.io/corrections |
| MaxMind | https://www.maxmind.com/en/geoip-data-correction-request |
| Google | Search help, "report IP problems" form (find it from Google Search help) |

Location: Buffalo, New York, United States. Text for a comment box:

> 107.173.50.59 is a server we rent in a data center in Buffalo, New York, United States. Some services place it in another country. Please set its location to Buffalo, New York, United States. It is a hosting address, not a home connection.

Contact email: Boss picks one (not a personal one).
