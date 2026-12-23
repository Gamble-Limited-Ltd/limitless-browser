# Plans copy, proposed final text (DRAFT, 2026-12-23, nothing published)

Sources: gate `DEFAULT_PLANS`, the claims table in `research/2026-12-23/pricing-and-advertising.md`, decisions N96 to N100.
[LOAD TEST] = the sentence holds a number Boss still has to confirm from the load test (N100).
`<date>` = the last day of the launch price. Paid plans stay closed.

## 1. App Plans page

**Headline:** More room, on our own relay.

**Under it, closed:** Typical limits for each plan. They may change with notice. Paid plans are not open for sale yet.
**Under it, open:** Typical limits for each plan. They may change with notice. Paid in cash to James. Your plan turns on when he gets it.

### Ordinal: free
- 4 open tabs, about 4 hours a day
- Public relays run by other people
- Speed limited to 3 Mbit/s in the app
- Downloads up to 10 MB per file, 10 a day
- Video up to 480p
- Blocks many ads and cookie banners

### Cardinal: $20 a year
During launch: $15 the first year, then $20. Ends <date>.
2 years + 3 months: $40. During launch: $35 the first 2 years + 3 months, then $40.
- Our own relay, up to 20 Mbit/s [LOAD TEST]
- 10 GB a week [LOAD TEST]
- No daily time limit
- 15 open tabs, 2 devices
- Downloads up to 100 MB per file
- Video up to 720p
- Sync your bookmarks and settings
- Faster pictures
- Ask us to look at 1 site a month

### Prime: $40 a year
During launch: $30 the first year, then $40. Ends <date>.
2 years + 3 months: $80. During launch: $70 the first 2 years + 3 months, then $80.
Everything in Cardinal, plus:
- Our own relay, up to 40 Mbit/s [LOAD TEST]
- 20 GB a week [LOAD TEST]
- 25 open tabs, 3 devices
- Downloads up to 1 GB per file
- Video up to 1080p
- Ask us to look at 3 sites a month
- A saved copy of a favourite opens at once
- Try new features early

Prime seats, if Boss wants them advertised: "There are 10 Prime places." [LOAD TEST] Do not print it until the server refuses the 11th.

## 2. HALL pricing page (branch `item/limitless-plans-2`, `apps/hall/client/src/limitless.tsx`)

| Says today | Change to |
|---|---|
| "Paid plans add our own relay for faster, steadier loading." (home band) | "Paid plans add our own relay and more room." |
| "Faster loading on our own relay." (lead) | "More room, on our own relay." |
| "Paid plans are not open for sale yet. Prices come when they open, and every number is a typical limit that may change with notice." | keep |
| "Ask for a plan inside Limitless; pay James in cash." | keep, add: "Pay once. Nothing renews by itself." |
| Speed row: "Up to 3 Mbit/s", "Up to 20 Mbit/s", "Up to 40 Mbit/s" | "3 Mbit/s limit in the app", "Up to 20 Mbit/s" [LOAD TEST], "Up to 40 Mbit/s" [LOAD TEST] |
| Speed-ups row: "Faster images and faster first visits" (twice) | "Faster pictures" (twice). Faster first visits is switched off |
| Data row: "10 GB a week", "20 GB a week" | keep [LOAD TEST] |
| Card lines "Our own relay, 10 GB a week" and "Our own relay, 20 GB a week" | keep [LOAD TEST] |
| "or $40 for 2 years + 3 months" (shown once open) | keep. During launch: "$15 the first year, then $20" and the Prime and 2 year forms. No crossed-out price |
| "Everything in Ordinal, plus" list | add "No daily time limit" |

Not on the page today, add when open: the "What it cannot do" list and the FAQ below.
The number comment says DEFAULT_PLANS was checked 2026-12-14: recheck on the day it ships.

## 3. What it cannot do
- YouTube does not work, on any plan.
- Some sites do not load, ask you to prove you are human, or will not let you sign in. Google sign-in is one.
- It does not make you anonymous. A relay, and the network you are on, can still see some things.
- No promised speed or uptime.
- Sync does not carry passwords, sign-ins or game saves.
- Your school or family rules still apply to you.

## 4. FAQ

**How do I pay?** Ask for a plan inside Limitless. James emails you to set up where to meet. Cash only.

**Does it renew?** No. When it ends you are back on the free plan and keep your settings.

**I am under 18.** A parent or guardian needs to agree before you ask.

**Can I get my money back?** Ask for a full refund within 3 days of your plan switching on. After that there is no refund, unless we shut the service down: then you get back the unused months.

**What if I use all my data?** Pages load through the public relays until the next week.

**Bring a friend?** Name who told you about Limitless when you ask for your first plan. If they are a Limitless member, you get a free month. They get one too if they are on a paid plan. If you recommend us, tell your friend you may get a free month.

**I found a bug.** A paid member who is first to report a real bug gets 14 extra days, at most 60 days a year. James approves each one.

**Why does Prime ask me to pick a new member number?** Prime members carry a prime number.

## Check before publishing
- HALL legal Paid Plan rules must state the same friend rule as above (member gets you the month, friend needs a paid plan).
- The bug reward and the friend month both need the 1.14.1 gate live.
