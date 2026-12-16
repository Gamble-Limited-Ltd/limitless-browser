# Decisions: Limitless Browser
Numbered, never renumbered. Replaced decisions get "Superseded by D<n>" instead of being deleted. The master plan decisions live in `docs/PLAN.md`, 1.0 decisions in `docs/1.0/PLAN.md`, 2.0 decisions N1 to N50 in `docs/2.0/PLAN.md`; this file holds the ones recorded in `CLAUDE.md` before 2026-12-16.

## D1 (2026-10-17, Boss): Name and look
Fork of GUST (Nautilus Labs, AGPLv3), rebranded as **Limitless Browser** (replaces "GLL Lens"): own Limitless look plus the GLL Portfolio Stamp, not the full Gilded Ledger chrome. Copy neutral: "private browsing proxy". **Why:** see `docs/PLAN.md` (planning Q&A 2026-10-18) and `docs/REBRAND-PLAN.md`.

## D2 (2026-10-17, Boss): Invite only
Sign-in through GLL ID (GATE) is required and only users Boss approves get in; enforced server-side at nginx (`auth_request`), never in client JS. Never ship a public, ungated deploy. **Why:** access control design in `docs/ACCESS-CONTROL.md`.

## D3 (2026-11-14, Boss): Free tier for every GLL ID
From 1.0 every GLL ID gets the free tier without approval; sign-in stays required and removal is enforced by lbgate (`docs/1.0/MEMBERSHIP.md` 3.5). Supersedes the approval part of D2.

## D4 (2026-11-14, Boss): Reuse S1, S2a, S2b, S3 and fetch core
Built 2026-11-10 to 11-12 and reused for the 1.0 build.

## D5 (2026-12-07, Boss): Evasion features need an explicit decision
No filter-evasion or detection-evasion feature is added or extended without Boss's explicit decision. Allowed so far: matching the member's own Chrome version on the connection (BX-3, `docs/2.0/PLAN.md` N1, N2). Never: CAPTCHA solvers, automated clicks, rotating addresses, a workaround for Google sign-in.

## D6 (2026-12-12, Boss): Relay in step
Every gate change ships to BOTH places: home (`./deploy.sh`) and the VPS (`deploy/relay-vps/deploy-vps.sh <sha>`). **Why:** the VPS ran gate `d35db4e` from 1.3.4 until 2026-12-12 because nothing checked; `scripts/relay-drift.sh` now warns.

## D7 (2026-11-19, lead): One gate entry point
`scripts/gate.sh` is the only way to run gate runs (TS-1); verdict by interleaved A/B (TS-4, default), item tier order from TS-13 (2026-12-12). See `docs/FEATURES.md` "Gate runs".

## D8 (stage 2, 2026-10-19): Remove Discord client, widgets, AI assistant, translate, `svg/`
Upstream fixes are cherry-picked by hand (fork in step with `upstream/main` 08515a7 as of 2026-10-18).
