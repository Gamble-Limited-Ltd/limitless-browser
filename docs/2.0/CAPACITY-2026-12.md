# What the relay can carry (2026-12-22, for Boss's final numbers, N100)

Sources: load test in `docs/releases/1.14.1.md`, VPS plan (2 vCPU, 2 GB, 5 TB a month counted in + out), member use Nov 23 to Dec 22.
Nothing here is enforced yet: Boss picks, then it is built.

## Measured
| | |
|---|---|
| Total speed, all members together | about 300 Mbit/s: our own cap, the box is at 55% CPU there (72% before `WISP_LEAN`) |
| One member alone | 100 Mbit/s |
| 5 members at full speed | about 60 Mbit/s each |
| 10 members at full speed | 28 to 35 Mbit/s each, evenly shared |
| 20 members at full speed | about 15 Mbit/s each (300 shared; the test site refused part of this run) |
| Memory with 20 members | 1.0 to 1.1 GB of 2 GB still free |
| Data that can be delivered per month | 2,500 GB (5,000 GB counted twice). Slow-down starts at 70% = 1,750 GB |

## Most a plan can use per month
Cardinal 43 GB (10 a week). Prime 107 GB (20 a week + 20 GB downloads). Executive 249 GB.

## What members really use (4 relay users, so a small sample)
Middle day 18 MB, heavy day (9 in 10) 192 MB, worst day (99 in 100) 922 MB. A member with a heavy day every day: 6 GB a month.

## What fits
| Sold | If everyone used every GB | At half | Verdict |
|---|---|---|---|
| 1 Executive, 10 Prime, 9 Cardinal | 1,706 GB | 853 GB | Cannot reach the slow-down, whatever members do |
| 1 Executive, 10 Prime, 25 Cardinal | 2,394 GB | 1,197 GB | Fits the month even then; slow-down only if nearly all max out |
| 1 Executive, 10 Prime, 50 Cardinal | 3,469 GB | 1,735 GB | Fine at real use; too much if all max out |

Speed is not what runs out first: 7 Prime or 15 Cardinal can pull their full advertised speed in the same second, and browsing only does that in short bursts.
Data is: 300 Mbit/s for one hour is 135 GB.

## Recommendation
- Prime seats: **10** is safe. Cardinal: open with **25**, look at real use after a month, then 50.
- Keep the data limits (10, 20, 40 GB a week) and the speeds (20, 40, 80 Mbit/s, always "up to").
- Executive's 80 Mbit/s holds only when about 3 others or fewer are pulling at full speed.
- Say "up to" and never promise a minimum: the box has no second relay behind it.

## Not measured
Long runs (each was 10 to 20 s), evening traffic, video at many members, more than 20 members, the picture and rewrite helpers under load.
