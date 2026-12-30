# Limitless paid plans: what is left before a member can buy one (checked 2026-12-29, 1.14.4 live)

Plans are closed (`plans_open` off, HALL `PLANS_OPEN` false). CLAUDE = Claude can do it. BOSS = needs Boss.

## Live and closed, nothing left to build
Prices and terms, requests, codes, gifts, device limit, site requests, launch price, bring a friend, Paid Plan rules tick, admin settings for
every switch, Sales page, alert when a request arrives (Lighthouse 1.2.1), daily backup with a nightly restore check, HALL page and terms (hidden).

## Before opening
- BOSS: Chromebook: Quick and Full test done (2026-12-22 and 23). Left: Check only, and one game that saves.
- CLAUDE then BOSS: page isolation (the safety wall) on before plans open. Streaming and faster images work with it since 2026-12-29; its speed cost went from about 0.35 to about 0.1 s a page on 2026-12-30 (bench, `ISOLATION-TURN-ON.md`); Back beyond the kept pages is still about twice as slow. Left: a Chromebook check, then Boss's yes.
- CLAUDE: the gate on `main` carries the upgrade credit fix (N105): live since 1.15.0 (2026-12-29).
- BOSS: read Addendum section 13, and pick the legal effective date (a new `LEGAL_VERSION` means everyone accepts again).
- DONE (1.13.0): Labs holds the command bar, private tabs and strict protection. At opening: set `execOnlyUntil` in `labs.json` and add the Labs row to the Plans page.
- DONE (1.14.1): the lighter VPS path.
- BOSS: keep a copy of the member data key off the server.
- DONE: full release test of 2026-12-23 (its fixes went into 1.14.1); account page on since 1.13.0.
- CLAUDE: strict protection (`lockdown`): route workers and nested reCAPTCHA frames first (FEATURES.md). Not a blocker unless we promise that nothing loads directly.
- Then the Opus review of everything (Boss's rule), last before the switches.

## Opening day, in this order
Rehearsed on a local copy 2026-12-22 (`tests/stack/opening-day.spec.js`); HALL (step 1) was not part of it. The gate and app fixes from
that run must be live first. Gate switches are on the Limitless admin page, "Plans and knobs". Run the steps in one sitting.

| Step | Do | Check | Go back |
|---|---|---|---|
| 0 | Confirm a gate backup from today exists. Confirm plans show off. | Plans page button says "Not open yet" | none needed |
| 1 | HALL release with `PLANS_OPEN = true` | HALL plans page shows $20 / $40 and the 2-year line, no Executive | release HALL with it off |
| 2 | App: nothing to do, the account page is on since 1.13.0 | `limitless://account` opens with the member card | `LB_FEATURE_ACCOUNTPAGE=false` release |
| 3 | Switch on codes, device limit, site requests | account page shows Codes and gifts, Devices, Site requests; Lighthouse Sales queue loads | switch off; codes and device lists are kept |
| 4a | "Plans open for sale": Turn on | Plans page offers "Pick Cardinal" / "Pick Prime"; send a test request, see it in Lighthouse Sales, cancel it | Turn off: members who bought keep tier and end date |
| 4b | Launch price last day = opening day + 30 | cards show $15 / $30 with $20 / $40 crossed out and "Ends <date>" | "End it now" |
| 5 | Labs: in `labs.json` add `"execOnlyUntil": "<opening day + 7>T00:00:00-06:00"` to `cmdBar`, `privateTabs` and `lockdown`; release the app | Prime does not see them in `limitless://labs` for a week, then does, and the Plans table gains a "Labs" row | remove the field, release |

Turning plans off does not cancel open requests: James still sees them and can grant or decline, but members cannot cancel while off.
A Prime sale to a member whose number is not prime is refused on the Sales page: approve it on the Limitless admin Queue with the new
number (same term, friend month and undo).

## By hand while selling
Members get no email on grant or decline. Requests expire after 14 days, the app promises an answer in 3. Outage credit days and refunds are applied by hand.
