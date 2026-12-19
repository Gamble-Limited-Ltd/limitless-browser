# Chromebook kit

What to run on the Chromebook, and what to paste back. You need to be signed in on the Limitless browser as owner. Use the plain Chromebook, nothing else open, charger plugged in.

Every run ends with one line that starts with `LBK1.`. Press **Copy result code**, paste it into the chat, and Claude reads it. No screenshots needed.

## Run 1: Quick test (about 5 minutes)

1. Open Limitless, open a new tab, go to `limitless://bench` (the Speed test page).
2. Leave "Quick: no switch under test" selected. Press **Quick test**.
3. Leave the window alone. A bar at the top shows which site it is on.
4. When the bar says "Results sent", press **Copy result code** and paste it back.

If every site still times out, that is a useful result: paste the code anyway.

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

## Later

- QUIC connect test (EN-7): not built yet.
- A shorter "game only" and "check only" button: not built yet.

## One weekend

Do Run 1 first and paste it. If it looks sane, do one Full test (about 30 minutes, covers Runs 2 to 4) and paste that code. Two pastes total.
