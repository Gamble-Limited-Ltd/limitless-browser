# Direct-load table (TL-5)

Rows from `scripts/direct-loads.mjs`. 2026-12-10: TL-2 last families are merged (1.4.2, `rwGaps` off). This table needs a rerun with lockdown and `rwGaps` on before lockdown can be switched on. "needed" = blocked host not on the blocklist; "-" = not measured in that run.

| site | blocked needed | blocked junk | direct | fallback | date |
|---|---|---|---|---|---|
| amazon | - | - | 0 | - | 2026-12-05 |
| canvas-login | - | - | 0 | - | 2026-12-05 |
| desmos | 2 | 0 | 0 | - | 2026-12-05 |
| duolingo | 8 | 0 | 6 | - | 2026-12-05 |
| ebay | 1 | 0 | 1 | - | 2026-12-05 |
| etsy | - | - | 0 | - | 2026-12-05 |
| github | 83 | 0 | 81 | - | 2026-12-05 |
| google-classroom | 2 | 0 | 102 | - | 2026-12-05 |
| google-docs | - | - | 0 | - | 2026-12-05 |
| google-drive | 11 | 0 | 10 | - | 2026-12-05 |
| google-signin | - | - | 0 | - | 2026-12-05 |
| imdb | - | - | 0 | - | 2026-12-05 |
| kahoot | 3 | 0 | 1 | - | 2026-12-05 |
| khanacademy | - | - | 0 | - | 2026-12-05 |
| mdn | 26 | 0 | 4 | - | 2026-12-05 |
| microsoft-signin | 2 | 0 | 0 | - | 2026-12-05 |
| pinterest | 8 | 0 | 6 | - | 2026-12-05 |
| python-docs | 1 | 0 | 0 | - | 2026-12-05 |
| quizlet | 3 | 0 | 2 | - | 2026-12-05 |
| spotify | 61 | 0 | 29 | - | 2026-12-05 |
| stackoverflow | - | - | 0 | - | 2026-12-05 |
| tumblr | 46 | 0 | 43 | - | 2026-12-05 |
| w3schools | 11 | 0 | 7 | - | 2026-12-05 |
| walmart | - | - | 0 | - | 2026-12-05 |
| github | 52 | 0 | 50 | - | 2026-12-07 |
| google-drive | 2 | 0 | 1 | - | 2026-12-07 |
| mdn | 32 | 0 | 4 | - | 2026-12-07 |
| spotify | 61 | 0 | 29 | - | 2026-12-07 |
| tumblr | 46 | 0 | 43 | - | 2026-12-07 |
| w3schools | 11 | 0 | 7 | - | 2026-12-07 |
| github | 10 | 0 | 10 | - | 2026-12-07 (TL-2 families, `abd1877`) |
| google-drive | 0 | 0 | 2 | - | 2026-12-07 (TL-2 families) |
| mdn | 0 | 0 | 0 | - | 2026-12-07 (TL-2 families) |
| spotify | 0 | 0 | 5 | - | 2026-12-07 (TL-2 families) |
| tumblr | 7 | 0 | 4 | - | 2026-12-07 (TL-2 families; Tumblr does not load in the suite on 1.4.0 either) |
| w3schools | 1 | 0 | 1 | - | 2026-12-07 (TL-2 families) |

Left after TL-2 families (2026-12-07): GitHub 10 = React module scripts from `github.githubassets.com` (module loader or import map, a new family);
Tumblr 7 = 3 manifest icons (`favicon`, `apple-touch-icon` from markup the favicon rule did not see) and 4 `.pnj` avatar images; W3Schools 1 =
one `.webp` image set from script. Spotify 0 in this run (the reCAPTCHA frame did not appear).
