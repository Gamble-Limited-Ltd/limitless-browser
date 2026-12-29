# Chromebook kit

What to run on the Chromebook, and what to paste back. You need to be signed in on the Limitless browser as owner. Use the plain Chromebook, nothing else open, charger plugged in.

Every run ends with one line that starts with `LBK1.`. Press **Copy result code**, paste it into the chat, and Claude reads it. No screenshots needed.

## 15 minutes (after 1 PM, 2026-12-23)
Charger in, nothing else open, signed in to Limitless as owner. Reload once first: the new tab page should say v1.14.4.
1. (5 min) New tab, `limitless://bench`, leave "Quick: no switch under test" selected, press **Quick test**, hands off. At "Results sent" press **Copy result code**, paste it here.
2. (5 min) Same page, **Check only**. Click a "verify you are human" box once if one shows, otherwise **Skip**. Copy the code, paste it here.
3. (2 min) Same page, **Games only**, hands off, copy, paste.
4. (3 min) Open one game you like that saves progress. Tell me: did it load, did sound and keys work, was it smooth.

## Run 1: 1 minute check

Do this first.

1. Open Limitless, open a new tab, go to `limitless://bench` (the Speed test page).
2. Press **1 minute check**. Leave the window alone.
3. When the bar says "Results sent", press **Copy result code** and paste it back.

It tries two sites once and checks the connection and the device's storage. If something fails, that is still a useful result: paste the code.

## Run 1b: Quick test (about 5 minutes)

1. On the same page, leave "Quick: no switch under test" selected. Press **Quick test**.
2. Leave the window alone. A bar at the top shows which site it is on.
3. When the bar says "Results sent", press **Copy result code** and paste it back.

A site that fails is marked "error card" and the test moves on. A load that ended on a check page is marked "check page" (or "check page?" when it only looks too small to be the real site) and gets no time. If 3 sites in a row get no answer at all, the test stops by itself and still sends what it has.

## Run 2: Cloudflare check, one click (about 5 minutes)

This is the only run where you click on a page. The bench never clicks for you.

1. On the same page press **Check only**.
2. When the bar says "If you see a box that says verify you are human, click it once", click that box once. If nothing shows up, press **Skip**.
3. When the bar says "Results sent", press **Copy result code** and paste it back.

## Run 3: Game smoothness (about 2 minutes)

1. On the same page press **Games only**. It opens a game and measures it with game mode off, then on, about 20 seconds each.
2. Do not touch the machine until the bar says "Results sent".
3. Press **Copy result code** and paste it back.

The Full test does the same game and check steps, so there is no need to run these after a Full test.

## What the Full test times

Each site is loaded with the network worker on and with it off, one right after the other. The order turns round on every other site (site 1: on then off, site 2: off then on), and the next Full test on the same device starts the other way. The table and the copied text say which side went "1st" and "2nd"; so does the result code.

Between the two sides: a new libcurl session, and the device's cache of that site cleared. Not reset: the site's cookies and stored data, and anything our relay or the site itself remembers (name lookups, their caches). That is why the order turns round: compare "on" and "off" over all sites, not one row alone.

## Run 4: 10-tab memory (inside the Full test)

No extra steps. The Full test opens 10 tabs, waits 30 seconds and reads memory. It is in the same result code.

## Results

**2026-12-23, 1:54 PM Central, 1.14.4 (`6394ea2`), Full test (bench run 20).** One load per cell, seconds, shown / loaded.

| Site | First, worker on | Repeat, worker on | First, worker off | Repeat, worker off |
|---|---|---|---|---|
| store.steampowered.com | 3.1 / 10.1 | 0.7 / 5.8 | 2.6 / 4.6 | 1.0 / 3.4 |
| classroom.google.com | 2.2 / 4.9 | 1.0 / 2.4 | 1.9 / 3.4 | 0.8 / 2.1 |
| desmos.com | 0.5 / 3.1 | 0.4 / 2.1 | 1.7 / 3.4 | 0.4 / 2.1 |
| kahoot.com | 1.9 / 4.4 | 0.4 / 4.8 | 1.6 / 3.0 | 0.3 / 2.6 |
| coolmathgames.com | 1.1 / 4.1 | 0.3 / 3.9 | 1.0 / 4.0 | 0.3 / 3.0 |

reddit.com and khanacademy.org: check page. quizlet.com: our check card. Longest freeze 1.0 s (Desmos); Steam 0.6 s (8.9 s on 1.12.1).
Game (2048): 59.9 frames a second in both; longest pause 83 ms with game mode, 150 ms without. 10 tabs opened, 7 asleep, 170 MB script memory. Human check: seen, not passed, skipped.
**Worker off finished sooner on 4 of 5 first visits and 4 of 5 repeats.** Not proof: one run, and "on" always ran first, so "off" may profit from what was already looked up. Repeat with the order turned round before touching `curlWorker` (it is on for everyone; it keeps the page smooth while loading).

**2026-12-22, about 11:30 AM Central, 1.12.1 (`a8cdb52`), 4 GB, 8 cores.** One load per cell, seconds, shown / loaded.

| Site | First | Repeat |
|---|---|---|
| store.steampowered.com | not measured | 2.0 / 17.3 |
| reddit.com | 0.3 / 0.4 | 0.1 / 0.3 |
| classroom.google.com | not measured | 1.2 / 4.0 |
| quizlet.com | bot check | bot check |
| desmos.com | 1.4 / 2.9 | 0.4 / 2.0 |
| kahoot.com | not measured | 0.9 / 3.9 |
| coolmathgames.com | not measured | 0.9 / 5.0 |
| khanacademy.org | not measured | 0.3 / 0.4 |
| discord.com | 0.3 / 9.3 | 0.9 / 11.7 |
| gimkit.com | not measured | 1.1 / 1.3 |

**Do not count reddit.com and khanacademy.org as fast.** The upload shows 1 to 5 requests for those loads (a real page makes dozens to hundreds), so it was most likely their check page. Khan Academy is known to answer us with a "Client Challenge" page. The bench flags this itself from 1.14.0 on ("check page" or "check page?").
All 6 "not measured" first visits show a second, unfinished load start in the upload, each ended after 0.3 to 0.8 s: the cause below is confirmed.
Longest single freeze: Steam 8.9 s (repeat), Discord 2.3 s (first) and 1.5 s (repeat), Desmos 0.9 s.

1 minute check: example.com 0.6 / 0.8, desmos.com 0.4 / 3.0.
"Not measured": the page fell back from streaming and the bench took the dropped document's load event for the end (fixed in 1.13.0, so compare first visits from 1.13.0 on only).

## Later

- QUIC connect test (EN-7): not built yet.

## One weekend

Do Run 1 (the 1 minute check) and paste it. Then Run 1b (Quick). If it looks sane, do one Full test (about 30 minutes, covers Runs 2 to 4) and paste that code. Three pastes total.
