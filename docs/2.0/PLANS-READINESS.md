# Limitless paid plans: what is left before a member can buy one (checked 2026-12-22, 1.12.1 live)

Plans are closed (`plans_open` off, HALL `PLANS_OPEN` false). CLAUDE = Claude can do it. BOSS = needs Boss.

## Live and closed, nothing left to build
Prices and terms, requests, codes, gifts, device limit, site requests, launch price, bring a friend, Paid Plan rules tick, admin settings for
every switch, Sales page, alert when a request arrives (Lighthouse 1.2.1), daily backup with a nightly restore check, HALL page and terms (hidden).

## Before opening
- BOSS: Chromebook run: 1-minute check and Quick test done 2026-12-22 on 1.12.1 (`CHROMEBOOK-KIT.md`, Results). Left: Quick test again on 1.13.0 for first visits, then the comparisons.
- BOSS: read Addendum section 13, and pick the legal effective date (a new `LEGAL_VERSION` means everyone accepts again).
- DONE (1.13.0): Labs holds the command bar, private tabs and strict protection. At opening: set `execOnlyUntil` in `labs.json` and add the Labs row to the Plans page.
- BOSS: EN-8 lighter VPS path, build before opening or not (Claude: yes; check service CPU per MB down about 60%).
- BOSS: keep a copy of the member data key off the server.
- CLAUDE: rc gate 2026-12-23 1:00 AM (`~/gll-planning/reports/limitless-speed/rc-1.12.0.log`), fix what it finds.
- CLAUDE: account page (`LB_FEATURE_ACCOUNTPAGE`) on after its own item gate: codes, gifts, devices and site requests show there.
- CLAUDE: strict protection (`lockdown`): route workers and nested reCAPTCHA frames first (FEATURES.md). Not a blocker unless we promise that nothing loads directly.
- Then the Opus review of everything (Boss's rule), last before the switches.

## Opening day, in this order
1. HALL release with `PLANS_OPEN = true`. 2. App with the account page on. 3. Gate settings `codes`, `devices`, `siteRequests`.
4. `plans_open`, then `launch_until` = opening day + 30 days.

## By hand while selling
Members get no email on grant or decline. Requests expire after 14 days, the app promises an answer in 3. Outage credit days and refunds are applied by hand.
