# For approval: the biggest things for Limitless (2026-12-23)

Times are Claude's working time and are estimates. Everything marked "built" is switched off and waits for a yes.

## Built, needs a yes to turn on

| # | What | What members get | Left before it can be on | Recommendation |
|---|---|---|---|---|
| 1 | Pages on their own addresses | Nothing to see. Today a hostile page opened in Limitless can read what the member has open and act as them; this puts a wall there | Address setup is live (1.14.4). Then real sites and a Chromebook memory check. Members may have to sign in again on some sites. Old offline game data moves over by itself (up to 50 MB a site); a framed game that is not on our list starts empty once | **Yes, before paid plans open**, one address per site (Boss agreed 2026-12-23). Sheet: `ISOLATION-TURN-ON.md` on `batch/116` |
| 2 | Workspaces | Named sets of tabs (School, Games), on other devices if they tick it | Privacy line on HALL, Chromebook feel | Yes, 1.15.0 |
| 3 | Cloud game saves (paid) | Carry game progress to another device; asked once per game | Privacy lines on HALL, 2 or 3 real games on a real device | Yes, but after the real-game check |
| 4 | Profiles | Two accounts on one site; separate sign-ins, history, favourites on one device. Free 1, more by plan | Boss's picks below | Yes, 1.15.0 |
| 5 | Chrome match | Some "checking your browser" walls stop appearing: fortnite.com went from 0 of 5 loads to 5 of 5 | Chromebook capture (in the 15 minute test); recapture with each new Chrome version | Yes, after the capture |

**#1 has a speed cost (measured 2026-12-29 and in the night of 2026-12-30).** Page streaming and faster images now work with the fix on. What is
left, on the test bench: pages finish loading about 0.3 s later, on first and on repeat visits, on nearly every test page. Back takes about 0.13 s
instead of 0.06 s, and 8 of 18 tries went over our 0.15 s limit. Our speed gate counts both as a fail. The machine was busy that night too, but
quiet and busy pairs agree. Not measured on a real Chromebook. Suggestion: keep it off, look for the cause of the 0.3 s first, then the Chromebook
check, then turn it on before paid plans open. Workspaces and profiles do not need #1; cloud saves and split view do.

## Not built, biggest first

| # | What | What members get | Work | Risk | Recommendation |
|---|---|---|---|---|---|
| 6 | Split view | Two live pages side by side, Cardinal and up | **Built**, off | Only after #1 is on, or the two pages can reach each other | Yes, right after #1 |
| 7 | New page engine on real addresses | More complicated sites and games work; repeat visits may get slower | the largest job on this list, several blocks like this one | Very high: replaces the core | Not now. Decide after #1 is live and the game sites list is shorter |
| 8 | Faster code scanner (built and parked) | 1.4 to 2.9 times faster at one step, no page felt faster in tests | done | Two scanners to keep equal | Leave parked |
| 9 | Second relay server | No single point of failure, room for more than 25 Cardinal | 3 to 5 h plus a monthly bill | Costs money | Only when seats fill up |
| 10 | Our own human-check test page | Nothing directly: proves whether check fixes work on a real check | 2 to 3 h, plus a few clicks from Boss | Low | Yes |
| 11 | Correct what address databases say about our server | Fewer sites in the wrong language or blocked as "hosting" (not proven) | 1 to 2 h, weeks to take effect | May be refused | Yes, needs Boss's OK to send forms |

No: moving encryption to our server (faster first loads, but the server would then see every password and page).

## Final numbers (N100)
- Total: about 300 Mbit/s, our own cap. 10 members at full speed got 28 to 35 each, 5 got about 60 each, 1 got 100. The relay was at a bit over half its power.
- 10 Prime seats: safe. Cardinal: open with 25, look after a month, then 50.
- Keep 10 / 20 / 40 GB a week and "up to" 20 / 40 / 80 Mbit/s.
- The lighter relay mode went live with 1.14.1.
- Each test ran 10 to 20 seconds with test traffic. Evening use, long runs and more than 20 members were not measured.

## Offers
| Offer | Cost to us | Recommendation |
|---|---|---|
| Bug report reward (approved, N98) | about $0.77 (Cardinal) or $1.53 (Prime) per reward in days given | Run it |
| 2 years = 27 months | already in the price | Show it more clearly |
| Second plan in one household $5 off | $5 a year each | Yes, by hand |
| Renew early, get a month | $1.64 / $3.29 | Yes, start at the first renewals |
| 7 day Prime trial code, members without a plan | up to 20 GB each | Later, not at opening |
Not recommended: group discounts, seasonal sales, cheaper prices for people who let a plan lapse.

## What we may say
Say: our own relay, up to the plan's speed and data, more tabs, bigger downloads, blocks many ads.
Do not say: fast or faster, unlimited, private or anonymous, unblocks, passes human checks, HD video.
Must say: YouTube and Google sign-in do not work.

## Boss's picks
**Answered 2026-12-23: yes to every recommendation (N102 to N109 in `WORK-2026-12-23.md`).** Still open: turning on page addresses, and the HALL text in 5.

1. Page addresses: answered 2026-12-23, one per site. Next question, after the Chromebook check: turn it on?
2. Profiles: theme, tab position and the daily download count are shared by all profiles, and only the first one syncs. OK?
3. "Best for most" on a plan is not proven. Use "Most data" instead?
4. Upgrading credits the list price, so someone who paid the launch price gets about $10 too much. Credit what was really paid instead?
5. HALL text for workspaces and saves (exact text in 115-TURN-ON).
6. HALL still says "faster" in places. Remove?
7. Offers above: which ones?
8. Test page (10) and address correction (11): yes or no?

Before plans open: the Opus review has to run first.
