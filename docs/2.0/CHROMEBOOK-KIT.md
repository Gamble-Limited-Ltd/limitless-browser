# Chromebook kit

What to run on the Chromebook, and what to paste back. You need to be signed in on the Limitless browser as owner. Use the plain Chromebook, nothing else open, charger plugged in.

Every run ends with one line that starts with `LBK1.`. Press **Copy result code**, paste it into the chat, and Claude reads it. No screenshots needed.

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

A site that fails is marked "error card" and the test moves on. If 3 sites in a row get no answer at all, the test stops by itself and still sends what it has.

## Run 2: Cloudflare check, one click (about 5 minutes)

This is the only run where you click on a page. The bench never clicks for you.

1. On the same page press **Full test**. It does Run 3 and Run 4 first (about 25 minutes), then reaches the check step.
2. When the bar says "If you see a box that says verify you are human, click it once", click that box once. If nothing shows up, press **Skip**.
3. Copy the result code at the end.

If you only want this check, ask Claude for a shorter version first.

## Run 3: Game smoothness (inside the Full test)

No extra steps. The Full test opens a game, measures it with game mode off, then on, and leaves the tab alone for about 20 seconds each. The code carries the frame rates. Just do not touch the machine during that part.

## Run 4: 10-tab memory (inside the Full test)

No extra steps. The Full test opens 10 tabs, waits 30 seconds and reads memory. It is in the same result code.

## Results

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

**Do not count reddit.com and khanacademy.org as fast.** The upload shows 1 to 5 requests for those loads (a real page makes dozens to hundreds), so it was most likely their check page. Khan Academy is known to answer us with a "Client Challenge" page. The bench should flag this itself.
All 6 "not measured" first visits show a second, unfinished load start in the upload, each ended after 0.3 to 0.8 s: the cause below is confirmed.
Longest single freeze: Steam 8.9 s (repeat), Discord 2.3 s (first) and 1.5 s (repeat), Desmos 0.9 s.

1 minute check: example.com 0.6 / 0.8, desmos.com 0.4 / 3.0.
"Not measured": the page fell back from streaming and the bench took the dropped document's load event for the end (fixed in 1.13.0, so compare first visits from 1.13.0 on only).

## Later

- QUIC connect test (EN-7): not built yet.
- A shorter "game only" and "check only" button: not built yet.

## One weekend

Do Run 1 (the 1 minute check) and paste it. Then Run 1b (Quick). If it looks sane, do one Full test (about 30 minutes, covers Runs 2 to 4) and paste that code. Three pastes total.
