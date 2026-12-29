#!/usr/bin/env bash
# Build the static tree that the web image serves.
#   scripts/build-static.sh <sha> [source-dir]
# source-dir defaults to the repo root; deploy.sh passes a `git archive` export of <sha>.
# Output (both gitignored):
#   deploy/web/dist/     raw files + .gz for compressible types (served via gzip_static)
#   deploy/web/dist-br/  same names, compressible types brotli-compressed (nginx picks this root for br clients)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
SHA="${1:?usage: build-static.sh <sha> [source-dir]}"
SRC="${2:-$REPO}"
OUT="$REPO/deploy/web/dist"
OUTBR="$REPO/deploy/web/dist-br"

rm -rf "$OUT" "$OUTBR"
mkdir -p "$OUT" "$OUTBR"

# What the web tier serves. Optional entries are skipped with a notice while other work lands.
REQUIRED=(index.html patcher.html sw.js legal theme favicon.svg icon-192.png icon-512.png manifest.webmanifest CHANGELOG.md game-hosts.json)
# N1: hosts.txt -> hosts.bin (sorted 64-bit hashes; the file is also committed so the dev/e2e tree works, this keeps it in step)
[ -f "$SRC/scripts/build-blocklist.mjs" ] && [ -d "$SRC/vendor/blocklist" ] && node "$SRC/scripts/build-blocklist.mjs"
OPTIONAL=(vendor fonts)
for p in "${REQUIRED[@]}"; do
  [ -e "$SRC/$p" ] || { echo "build-static: missing required $p in $SRC" >&2; exit 1; }
  cp -a "$SRC/$p" "$OUT/"
done
for p in "${OPTIONAL[@]}"; do
  if [ -e "$SRC/$p" ]; then cp -a "$SRC/$p" "$OUT/"; else echo "build-static: note, $p/ not present yet, skipped"; fi
done
# Lazy subsystems (SPEED.md 3.4): source app/*.js is served from app/<sha>/ so every build has its own immutable URLs.
if [ -d "$SRC/app" ]; then mkdir -p "$OUT/app/$SHA" && cp -a "$SRC/app/." "$OUT/app/$SHA/"; fi

# Stamp the build's own sha into the dist copy of the app script (never the source) so the app can tell when
# version.json names a newer build. The marker line in app/main.js is `... || 'dev'; // @LB_BUILD_SHA@`.
if [[ ! "$SHA" =~ ^[0-9A-Za-z._-]+$ ]]; then echo "build-static: unsafe sha '$SHA'" >&2; exit 1; fi
# S3: the application script lives in app/main.js (source) and is served from app/<sha>/main.js; the marker line is in that file.
sed -i "s#<script src=\"app/curlproxy.js\"></script>#<script src=\"app/$SHA/curlproxy.js\"></script>#" "$OUT/index.html"
grep -q "<script src=\"app/$SHA/curlproxy.js\"></script>" "$OUT/index.html" || { echo "build-static: could not point index.html at app/$SHA/curlproxy.js" >&2; exit 1; }
sed -i "s#<script src=\"app/rewriter.js\"></script>#<script src=\"app/$SHA/rewriter.js\"></script>#" "$OUT/index.html"
grep -q "<script src=\"app/$SHA/rewriter.js\"></script>" "$OUT/index.html" || { echo "build-static: could not point index.html at app/$SHA/rewriter.js" >&2; exit 1; }
sed -i "s#<script src=\"app/main.js\"></script>#<script src=\"app/$SHA/main.js\"></script>#" "$OUT/index.html"
sed -i "s#<script src=\"app/swlane.js\"></script>#<script src=\"app/$SHA/swlane.js\"></script>#" "$OUT/index.html"
grep -q "<script src=\"app/$SHA/swlane.js\"></script>" "$OUT/index.html" || { echo "build-static: could not point index.html at app/$SHA/swlane.js" >&2; exit 1; }
sed -i "s#<script src=\"app/fixes.js\"></script>#<script src=\"app/$SHA/fixes.js\"></script>#" "$OUT/index.html"
grep -q "<script src=\"app/$SHA/fixes.js\"></script>" "$OUT/index.html" || { echo "build-static: could not point index.html at app/$SHA/fixes.js" >&2; exit 1; }
sed -i "s#<script src=\"app/ui.js\"></script>#<script src=\"app/$SHA/ui.js\"></script>#" "$OUT/index.html"
grep -q "<script src=\"app/$SHA/ui.js\"></script>" "$OUT/index.html" || { echo "build-static: could not point index.html at app/$SHA/ui.js" >&2; exit 1; }
grep -q "<script src=\"app/$SHA/main.js\"></script>" "$OUT/index.html" || { echo "build-static: could not point index.html at app/$SHA/main.js" >&2; exit 1; }
sed -i "/@LB_BUILD_SHA@/ s/|| 'dev';/|| '$SHA';/" "$OUT/app/$SHA/main.js"
grep -q "|| '$SHA'; // @LB_BUILD_SHA@" "$OUT/app/$SHA/main.js" || { echo "build-static: could not stamp the build sha into app/main.js" >&2; exit 1; }
# Lazy loaders in index.html read the sha from the same constant; the service worker gets it plus its precache list
# (shell files a first visit needs; no other HTML: the worker refuses it and the whole install fails. index, acorn, the WASM, font css, Latin faces, theme css, app/<sha>). Skins CSS and PDF.js are cached on use.
sed -i "/@LB_BUILD_SHA@/ s/const SHA = 'dev';/const SHA = '$SHA';/" "$OUT/sw.js"
PRE="$(cd "$OUT" && { echo index.html; find vendor/acorn vendor/libcurl vendor/iso-639-1 vendor/fontawesome/6.7.2/css vendor/fontawesome/6.7.2/webfonts fonts theme app -type f \
  ! -path 'vendor/libcurl/*-bssl*' ! -name '*.gz' ! -name '*.html' ! -name 'LICENSE*' ! -name '*.txt' ! -name 'skins.css' ! -name '*.md' ! -name '*.ttf' \
  ! -regex '.*-\(latin-ext\|cyrillic-ext\|cyrillic\|greek\|vietnamese\)\.woff2' 2>/dev/null || true; } | sort | node -e 'const l=require("fs").readFileSync(0,"utf8").split("\n").filter(Boolean).map(x=>"/"+x);process.stdout.write(JSON.stringify(l))')"
sed -i "s|^const PRECACHE = \[\]; // @LB_PRECACHE@|const PRECACHE = $PRE; // @LB_PRECACHE@|" "$OUT/sw.js"
grep -q "const SHA = '$SHA';" "$OUT/sw.js" && grep -q '@LB_PRECACHE@' "$OUT/sw.js" && ! grep -q 'PRECACHE = \[\]' "$OUT/sw.js" || { echo "build-static: could not stamp sw.js" >&2; exit 1; }

VERSION=0.1.0
if [ -f "$SRC/package.json" ]; then
  VERSION="$(node -e 'try{console.log(require(process.argv[1]).version||"0.1.0")}catch(e){console.log("0.1.0")}' "$SRC/package.json")"
fi
# Kill switches the app reads at boot (features in version.json, see CLAUDE.md "Feature switches"). Defaults are on except pageCache and warm.
# To turn one off for a release, export it for the build, e.g. LB_FEATURE_WORKER=false ./deploy.sh
# 1.0.0: our VPS relay is on (LB_FEATURE_OWNRELAY=false LB_FEATURE_OWNSOCKETS=0 is the 0.3.0 public-relays-only build).
FEAT_OWNRELAY="${LB_FEATURE_OWNRELAY:-true}"
FEAT_SOCKETS="${LB_FEATURE_OWNSOCKETS:-6}"
FEAT_WORKER="${LB_FEATURE_WORKER:-true}"
FEAT_CACHE="${LB_FEATURE_RESPCACHE:-true}"
FEAT_SW="${LB_FEATURE_SW:-true}"
FEAT_PIPELINE="${LB_FEATURE_PIPELINE:-true}"
FEAT_LAZYIMG="${LB_FEATURE_LAZYIMG:-true}"
FEAT_TABSLEEP="${LB_FEATURE_TABSLEEP:-true}"
FEAT_REWRITECACHE="${LB_FEATURE_REWRITECACHE:-true}"
# pageCache and warm moved to 1.1 (PLAN 0.3 item 4): code stays, off by default.
FEAT_PAGECACHE="${LB_FEATURE_PAGECACHE:-false}"
FEAT_WARM="${LB_FEATURE_WARM:-false}"
FEAT_INSTANTBACK="${LB_FEATURE_INSTANTBACK:-true}"
FEAT_NODIRECT="${LB_FEATURE_NODIRECT:-true}"
FEAT_BLOBSCRIPTS="${LB_FEATURE_BLOBSCRIPTS:-true}"
FEAT_ERRCLASS="${LB_FEATURE_ERRCLASS:-true}"
FEAT_DEADLINES="${LB_FEATURE_DEADLINES:-true}"
FEAT_TRANSFER="${LB_FEATURE_TRANSFER:-true}"
FEAT_DOWNLOADS="${LB_FEATURE_DOWNLOADS:-true}"
FEAT_PERF="${LB_FEATURE_PERF:-true}"
FEAT_COMPRESS="${LB_FEATURE_COMPRESS:-true}"
FEAT_IMGACCEPT="${LB_FEATURE_IMGACCEPT:-true}"
FEAT_LAZYPREFETCH="${LB_FEATURE_LAZYPREFETCH:-true}"
FEAT_NOPREFETCH="${LB_FEATURE_NOPREFETCH:-true}"
FEAT_DLSPLIT="${LB_FEATURE_DLSPLIT:-true}"
FEAT_DLCLASS="${LB_FEATURE_DLCLASS:-true}"
FEAT_PAGESFIRST="${LB_FEATURE_PAGESFIRST:-true}"
FEAT_VIDEOCAP="${LB_FEATURE_VIDEOCAP:-true}"
FEAT_ONEVIDEO="${LB_FEATURE_ONEVIDEO:-true}"
FEAT_SPEEDCAP="${LB_FEATURE_SPEEDCAP:-true}"
FEAT_CSSBLOBS="${LB_FEATURE_CSSBLOBS:-true}"
FEAT_BLOCKLISTYIELD="${LB_FEATURE_BLOCKLISTYIELD:-true}"
FEAT_COMPACTBLOCKLIST="${LB_FEATURE_COMPACTBLOCKLIST:-true}"
FEAT_MEMBUDGET="${LB_FEATURE_MEMBUDGET:-true}"
FEAT_IMPORTHELPER="${LB_FEATURE_IMPORTHELPER:-true}"
FEAT_QPRIO="${LB_FEATURE_QPRIO:-true}"
FEAT_ERRCARD="${LB_FEATURE_ERRCARD:-true}"
FEAT_YTBLOCK="${LB_FEATURE_YTBLOCK:-true}"   # K2: YouTube blocked for every tier; rollback is LB_FEATURE_YTBLOCK=false
FEAT_SCRIPTDEDUP="${LB_FEATURE_SCRIPTDEDUP:-true}"
# 1.2 (docs/1.2/SWCURL-DESIGN.md): off by default until measured on a real Chromebook.
FEAT_CURLWORKER="${LB_FEATURE_CURLWORKER:-true}"   # CL-8: on since 1.7.0 (Boss 2026-12-12)
FEAT_SWDOC="${LB_FEATURE_SWDOC:-false}"
FEAT_CODECACHE="${LB_FEATURE_CODECACHE:-false}"   # CL-6 B: only takes effect with swDoc
FEAT_AUTOSAVER="${LB_FEATURE_AUTOSAVER:-true}"
FEAT_DATAMETER="${LB_FEATURE_DATAMETER:-true}"
FEAT_SITEREPORT="${LB_FEATURE_SITEREPORT:-true}"
FEAT_SLOWREPORT="${LB_FEATURE_SLOWREPORT:-true}"
FEAT_DISCARDRESTORE="${LB_FEATURE_DISCARDRESTORE:-true}"   # LD-9: fast restore after ChromeOS discards the tab, rollback LB_FEATURE_DISCARDRESTORE=false
FEAT_CACHEKEEP="${LB_FEATURE_CACHEKEEP:-true}"   # CL-12: bigger device cache, persist(), shells evicted last, rollback LB_FEATURE_CACHEKEEP=false
FEAT_CHECKRETRY="${LB_FEATURE_CHECKRETRY:-true}"   # BX-5: one quiet retry before a challenge card; on since 1.7.0 (Boss 2026-12-12)
FEAT_SEARCHPAGE="${LB_FEATURE_SEARCHPAGE:-false}"   # BX-8: Limitless search page over html.duckduckgo.com; opt-in
FEAT_DAILYLISTS="${LB_FEATURE_DAILYLISTS:-true}"   # BF-12 rule 2: fetch the home-server daily lists; on since 1.11.5
FEAT_COOKIEHIDE="${LB_FEATURE_COOKIEHIDE:-true}"   # BF-12: hide cookie banners by CSS; on since 1.6.0 (only selectors keyed to ids/classes on the page, ~175 instead of ~15k)
FEAT_AWAKETABS="${LB_FEATURE_AWAKETABS:-true}"   # SP-10: awake tab count by plan; on since 1.5.0
FEAT_UPFIXES="${LB_FEATURE_UPFIXES:-true}"   # EN-5: small GUST ports (sendBeacon body and type, early postMessage to proxied iframes); on since 1.11.8
FEAT_H3RELAY="${LB_FEATURE_H3RELAY:-true}"   # EN-7: the HTTP/3 connection card in Settings; the member switch itself is off by default
FEAT_UPFIXES2="${LB_FEATURE_UPFIXES2:-true}"   # second GUST batch (13d8cd1): late type=module, ESM imports after redirects, widget top loop
FEAT_ADHIDE="${LB_FEATURE_ADHIDE:-true}"   # BF-12: hide empty ad boxes with our own selector list (a member's own filters always apply)
FEAT_FRAMENET="${LB_FEATURE_FRAMENET:-true}"   # workers and nested frames load through the proxy; lockdown needs it on
FEAT_UPLOADFIX="${LB_FEATURE_UPLOADFIX:-true}"   # BF-8: upload bodies and Content-Type as Chrome sends them (URLSearchParams, text-only FormData, form enctypes)
FEAT_MEDIASTREAM="${LB_FEATURE_MEDIASTREAM:-true}"   # VD-1: media and Range bodies stream to the page in 64 KB chunks; on since 1.7.0 (Boss 2026-12-12)
FEAT_STREAMDOC="${LB_FEATURE_STREAMDOC:-true}"   # LD-3b: stream the page document into the frame while it arrives; off in 1.7.0: warm revisit of fx-news-fresh 218 -> 590 ms (A/B 2026-12-14), cold shown 2875 -> 975 ms
FEAT_INSTANTSTART="${LB_FEATURE_INSTANTSTART:-true}"   # SP-9: static copy of a start page favourite shown at once (Prime+); on since 1.11.9
FEAT_LIVEBACK="${LB_FEATURE_LIVEBACK:-true}"   # SP-7: instant back/forward keeps the previous pages alive by plan; on since 1.11.1
FEAT_GAMECACHE="${LB_FEATURE_GAMECACHE:-true}"   # SP-5: game files weigh 5 in the device cache and game hosts use the public lane; on since 1.11.1
FEAT_GAMEMODE="${LB_FEATURE_GAMEMODE:-true}"   # SP-6: game mode (other tabs sleep, one rewrite worker, background polls pause); on since 1.11.1
FEAT_WARMSITES="${LB_FEATURE_WARMSITES:-false}"   # SP-4: paid members may send their top site domains daily so the server can prepare them; off
FEAT_SECURECHECKS="${LB_FEATURE_SECURECHECKS:-false}"   # bot-check widgets in sandboxed blob: frames (secure context, still no same origin); off
FEAT_SOLVABLECHECKS="${LB_FEATURE_SOLVABLECHECKS:-true}"   # BX-1: bot-check widgets draw and complete inside the frame; on since 1.11.7
FEAT_CHROMEMATCH="${LB_FEATURE_CHROMEMATCH:-false}"   # BX-3/BX-4: Chrome-matching connections and per-site fallback; off
FEAT_MEMTRIM="${LB_FEATURE_MEMTRIM:-true}"   # EN-9: stale blob URLs revoked; on since 1.11.2
FEAT_HTTPCACHE2="${LB_FEATURE_HTTPCACHE2:-true}"   # EN-10 rule 1: RFC 9111 gaps in the response cache (stale-while-revalidate, Vary, invalidation, batched writes); on since 1.11.3
FEAT_STALLRESCUE="${LB_FEATURE_STALLRESCUE:-true}"   # second try for a stalled page, wedged-Worker restart, reconnect cap; on since 1.12.0
FEAT_OFFLINEHOME="${LB_FEATURE_OFFLINEHOME:-true}"   # EN-11: local home (bookmarks, history, Retry) when the boot check cannot reach us; on since 1.11.4
FEAT_FIXPACKS="${LB_FEATURE_FIXPACKS:-true}"   # BF-10: site fix packs (/fixes/fixes.json); on since 1.11.6
FEAT_ACCOUNTPAGE="${LB_FEATURE_ACCOUNTPAGE:-true}"   # MB-6 (S5): limitless://account member page; on since 1.13.0
FEAT_SYNC="${LB_FEATURE_SYNC:-true}"   # SY-1: Settings > Sync (bookmarks and settings, paid, opt-in; also needs the gate setting sync_on); on since 1.14.0
FEAT_PRIVATETABS="${LB_FEATURE_PRIVATETABS:-false}"   # BF-5: private tabs; off
FEAT_SCREENS2="${LB_FEATURE_SCREENS2:-true}"   # Boss's screen picks 2026-12-22: Settings A, Main menu A, Site menu B
FEAT_SPLITVIEW="${LB_FEATURE_SPLITVIEW:-false}"   # BF-3 split view; not before per-site isolation (docs/FEATURES.md)
FEAT_ISOLATE="${LB_FEATURE_ISOLATE:-false}"   # proxied pages run on the view origin (view/frame.html); off until that host exists
VIEWORIGIN="${LB_VIEW_ORIGIN:-https://limitless-view.taps-holdings.org}"
ORIGIN_RE='^https?://[A-Za-z0-9.-]+(:[0-9]+)?$'; VIEW_HOST="${VIEWORIGIN/'{site}'/x}"   # one {site} in the view host = a host per site
[[ "$VIEW_HOST" =~ $ORIGIN_RE && "${LB_APP_ORIGIN:-https://limitless.taps-holdings.org}" =~ $ORIGIN_RE ]] || { echo "build-static: LB_VIEW_ORIGIN and LB_APP_ORIGIN must be plain origins" >&2; exit 1; }
FEAT_LABS="${LB_FEATURE_LABS:-true}"   # MB-8 (S7): limitless://labs, features a member may try; on since 1.13.0
FEAT_CMDBAR="${LB_FEATURE_CMDBAR:-false}"   # BF-1: command bar (Ctrl+K); off
FEAT_WORKSPACES="${LB_FEATURE_WORKSPACES:-true}"   # BF-4: workspaces; on since 1.15.0
FEAT_PROFILES="${LB_FEATURE_PROFILES:-true}"   # BF-6: profiles (plan limit); on since 1.15.0
FEAT_CLOUDSAVES="${LB_FEATURE_CLOUDSAVES:-false}"   # SY-3: cloud game saves (paid); off
FEAT_SITEHINTS="${LB_FEATURE_SITEHINTS:-true}"   # BC-9: quiet site status line under the address bar and on the cards; on since 1.5.0
FEAT_AUTOREPORTS="${LB_FEATURE_AUTOREPORTS:-true}"   # BF-14: automatic problem reports (also needs the member switch limitless:autoreports:v1)
FEAT_HEALTHREPORTS="${LB_FEATURE_HEALTHREPORTS:-true}"   # bot check outcomes and load-time buckets through the BF-14 queue and member switch; off (gate change ships first)
FEAT_VIDEOSOCK="${LB_FEATURE_VIDEOSOCK:-true}"
FEAT_BOTCARD="${LB_FEATURE_BOTCARD:-true}"
FEAT_REQHYGIENE="${LB_FEATURE_REQHYGIENE:-true}"
FEAT_IMGLANE="${LB_FEATURE_IMGLANE:-true}"   # 1.2 native image lane: build on since 1.2.12 (Boss 2026-11-27); members still opt in (Settings, off by default), rollback LB_FEATURE_IMGLANE=false (docs/1.2/IMGLANE.md)
FEAT_LANECOOKIE="${LB_FEATURE_LANECOOKIE:-true}"   # HALL section 9 cookie line live 2026-11-29 (952fdd3); SV-8 stable image-lane URLs via a relay cookie; needs the gate /i/session; rollback LB_FEATURE_LANECOOKIE=false
FEAT_PUBLANE="${LB_FEATURE_PUBLANE:-false}"   # SV-7 public file lane (/p/): off until the privacy line (D6) and the HALL legal change are live; opt-in switch
FEAT_POPUPBRIDGE="${LB_FEATURE_POPUPBRIDGE:-true}"
FEAT_VISIBLEFIRST="${LB_FEATURE_VISIBLEFIRST:-false}"   # 1.2 G1: opt-in until measured on a real site
FEAT_GOOGLESIGNIN="${LB_FEATURE_GOOGLESIGNIN:-true}"   # J5: on from 1.2.2 (Boss 2026-11-19); rollback LB_FEATURE_GOOGLESIGNIN=false
FEAT_CHALLENGECARDS="${LB_FEATURE_CHALLENGECARDS:-true}"   # BC-4 per-kind human-check cards: on since 1.3.4 (fixture run 2026-12-06, docs/1.3/BOTCHECK-RESULTS.md)
FEAT_RWGAPS="${LB_FEATURE_RWGAPS:-true}"   # rwGaps
FEAT_LOCKDOWN="${LB_FEATURE_LOCKDOWN:-false}"   # strict protection: a page cannot load anything past the proxy; needs frameNet; members turn it on in Labs (labs.json)
FEAT_MERIYAH="${LB_FEATURE_MERIYAH:-true}"   # 1.2 N4
FEAT_TOKREWRITE="${LB_FEATURE_TOKREWRITE:-true}"   # CL-15 token rewriter: on since 1.2.9, rollback LB_FEATURE_TOKREWRITE=false
FEAT_SRVREWRITE="${LB_FEATURE_SRVREWRITE:-true}"   # SV-4 shared script cache client, on from 1.3.0 (HALL line live); rollback = false
FEAT_IMGRESIZE="${LB_FEATURE_IMGRESIZE:-true}"   # SV-3 image lane resize to the shown width (bucket in the lane URL); on since 1.3.2 (VPS cost run 2026-12-05); the gate accepts a bucket regardless
FEAT_RWPOOL="${LB_FEATURE_RWPOOL:-true}"   # CL-7: rewrite Worker pool from the device, rollback LB_FEATURE_RWPOOL=false
FEAT_BLOBREUSE="${LB_FEATURE_BLOBREUSE:-true}"   # CL-6 step A: one script blob URL per content hash, rollback LB_FEATURE_BLOBREUSE=false
FEAT_CSSIMGLATE="${LB_FEATURE_CSSIMGLATE:-true}"   # CL-11: CSS background images load after the page is shown (Discord); on since 1.2.11, rollback LB_FEATURE_CSSIMGLATE=false
FEAT_VIDEOFIT="${LB_FEATURE_VIDEOFIT:-true}"   # VD-2: video source picked by shown size and 480p start on 4 GB devices; rollback LB_FEATURE_VIDEOFIT=false
FEAT_CHUNKTASKS="${LB_FEATURE_CHUNKTASKS:-true}"   # CL-10: long tasks of ours (big-script hashing, module encoding) run in slices; on since 1.2.12, rollback LB_FEATURE_CHUNKTASKS=false
FEAT_FONTSWAP="${LB_FEATURE_FONTSWAP:-true}"   # LD-13: font-display swap on every @font-face; on from 1.2.7, rollback LB_FEATURE_FONTSWAP=false
FEAT_LAZYFRAMES="${LB_FEATURE_LAZYFRAMES:-true}"   # LD-14: cross-origin iframes load near the viewport; on from 1.2.7, rollback LB_FEATURE_LAZYFRAMES=false
FEAT_LITEVIEW="${LB_FEATURE_LITEVIEW:-true}"   # LD-8: Lite view (reader mode) button and slow-load offer, rollback LB_FEATURE_LITEVIEW=false
FEAT_HOVERPREFETCH="${LB_FEATURE_HOVERPREFETCH:-true}"   # LD-2 (N7): hover prefetch, on from 1.2.7, rollback LB_FEATURE_HOVERPREFETCH=false
[[ "$FEAT_SOCKETS" =~ ^[0-6]$ ]] || { echo "build-static: LB_FEATURE_OWNSOCKETS must be 0 to 6" >&2; exit 1; }
for v in "$FEAT_SPLITVIEW" "$FEAT_ISOLATE" "$FEAT_SECURECHECKS" "$FEAT_CLOUDSAVES" "$FEAT_HEALTHREPORTS" "$FEAT_OWNRELAY" "$FEAT_WORKER" "$FEAT_CACHE" "$FEAT_SW" "$FEAT_PIPELINE" "$FEAT_LAZYIMG" "$FEAT_TABSLEEP" "$FEAT_REWRITECACHE" "$FEAT_PAGECACHE" "$FEAT_WARM" "$FEAT_INSTANTBACK" "$FEAT_NODIRECT" "$FEAT_BLOBSCRIPTS" "$FEAT_ERRCLASS" "$FEAT_DEADLINES" "$FEAT_TRANSFER" "$FEAT_DOWNLOADS" "$FEAT_PERF" "$FEAT_COMPRESS" "$FEAT_IMGACCEPT" "$FEAT_LAZYPREFETCH" "$FEAT_NOPREFETCH" "$FEAT_DLSPLIT" "$FEAT_DLCLASS" "$FEAT_PAGESFIRST" "$FEAT_VIDEOCAP" "$FEAT_ONEVIDEO" "$FEAT_AUTOSAVER" "$FEAT_DATAMETER" "$FEAT_SITEREPORT" "$FEAT_VIDEOSOCK" "$FEAT_BOTCARD" "$FEAT_REQHYGIENE" "$FEAT_SPEEDCAP" "$FEAT_CSSBLOBS" "$FEAT_BLOCKLISTYIELD" "$FEAT_COMPACTBLOCKLIST" "$FEAT_MEMBUDGET" "$FEAT_IMPORTHELPER" "$FEAT_QPRIO" "$FEAT_ERRCARD" "$FEAT_YTBLOCK" "$FEAT_SCRIPTDEDUP" "$FEAT_CURLWORKER" "$FEAT_SWDOC" "$FEAT_IMGLANE" "$FEAT_LANECOOKIE" "$FEAT_PUBLANE" "$FEAT_CHALLENGECARDS" "$FEAT_POPUPBRIDGE" "$FEAT_VISIBLEFIRST" "$FEAT_GOOGLESIGNIN" "$FEAT_RWGAPS" "$FEAT_LOCKDOWN" "$FEAT_MERIYAH" "$FEAT_TOKREWRITE" "$FEAT_BLOBREUSE" "$FEAT_CODECACHE" "$FEAT_CSSIMGLATE" "$FEAT_RWPOOL" "$FEAT_CHUNKTASKS" "$FEAT_VIDEOFIT" "$FEAT_FONTSWAP" "$FEAT_LAZYFRAMES" "$FEAT_HOVERPREFETCH" "$FEAT_LITEVIEW" "$FEAT_SRVREWRITE" "$FEAT_SLOWREPORT" "$FEAT_IMGRESIZE" "$FEAT_DISCARDRESTORE" "$FEAT_CACHEKEEP" "$FEAT_CHECKRETRY" "$FEAT_SEARCHPAGE" "$FEAT_AUTOREPORTS" "$FEAT_COOKIEHIDE" "$FEAT_DAILYLISTS" "$FEAT_AWAKETABS" "$FEAT_SITEHINTS" "$FEAT_MEDIASTREAM" "$FEAT_STREAMDOC" "$FEAT_INSTANTSTART" "$FEAT_LIVEBACK" "$FEAT_GAMECACHE" "$FEAT_GAMEMODE" "$FEAT_WARMSITES" "$FEAT_SOLVABLECHECKS" "$FEAT_ACCOUNTPAGE" "$FEAT_FIXPACKS" "$FEAT_CHROMEMATCH" "$FEAT_UPFIXES" "$FEAT_H3RELAY" "$FEAT_UPFIXES2" "$FEAT_UPLOADFIX" "$FEAT_MEMTRIM" "$FEAT_OFFLINEHOME" "$FEAT_HTTPCACHE2" "$FEAT_STALLRESCUE" "$FEAT_CMDBAR" "$FEAT_ADHIDE" "$FEAT_FRAMENET" "$FEAT_LABS" "$FEAT_SYNC" "$FEAT_PRIVATETABS" "$FEAT_SCREENS2" "$FEAT_WORKSPACES" "$FEAT_PROFILES"; do
  [[ "$v" =~ ^(true|false)$ ]] || { echo "build-static: every LB_FEATURE_* switch must be true or false (got: $v)" >&2; exit 1; }
done
RWVER="$(node "$SRC/scripts/rw-ver.mjs" "$SRC")"
[[ "$RWVER" =~ ^[0-9a-f]{64}$ ]] || { echo "build-static: could not compute rwVer" >&2; exit 1; }
LABSJSON="$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(JSON.stringify(j&&typeof j==="object"&&!Array.isArray(j)?j:{}))}catch(e){console.log("{}")}' "$SRC/labs.json")"   # MB-8 Labs list; the app ignores it unless features.labs
printf '{"version":"%s","sha":"%s","date":"%s","rwVer":"%s","security":false,"features":{"ownRelay":%s,"ownSockets":%s,"worker":%s,"respCache":%s,"sw":%s,"pipeline":%s,"lazyImg":%s,"tabSleep":%s,"rewriteCache":%s,"pageCache":%s,"warm":%s,"instantBack":%s,"noDirect":%s,"blobScripts":%s,"errClass":%s,"deadlines":%s,"transfer":%s,"downloads":%s,"perf":%s,"compress":%s,"imgAccept":%s,"lazyPrefetch":%s,"noPrefetch":%s,"dlSplit":%s,"dlClass":%s,"pagesFirst":%s,"videoCap":%s,"oneVideo":%s,"autoSaver":%s,"dataMeter":%s,"siteReport":%s,"videoSock":%s,"botCard":%s,"reqHygiene":%s,"speedCap":%s,"cssBlobs":%s,"blocklistYield":%s,"compactBlocklist":%s,"memBudget":%s,"importHelper":%s,"qPrio":%s,"errCard":%s,"ytBlock":%s,"scriptDedup":%s,"curlWorker":%s,"swDoc":%s,"imgLane":%s,"laneCookie":%s,"pubLane":%s,"challengeCards":%s,"popupBridge":%s,"visibleFirst":%s,"googleSignin":%s,"lockdown":%s,"rwGaps":%s,"meriyah":%s,"tokRewrite":%s,"blobReuse":%s,"codeCache":%s,"cssImgLate":%s,"rwPool":%s,"chunkTasks":%s,"videoFit":%s,"fontSwap":%s,"lazyFrames":%s,"hoverPrefetch":%s,"liteView":%s,"srvRewrite":%s,"slowReport":%s,"imgResize":%s,"discardRestore":%s,"cacheKeep":%s,"checkRetry":%s,"searchPage":%s,"autoReports":%s,"healthReports":%s,"cookieHide":%s,"dailyLists":%s,"awakeTabs":%s,"siteHints":%s,"mediaStream":%s,"streamDoc":%s,"instantStart":%s,"liveBack":%s,"gameCache":%s,"gameMode":%s,"warmSites":%s,"solvableChecks":%s,"accountPage":%s,"sync":%s,"fixPacks":%s,"chromeMatch":%s,"upFixes":%s,"h3Relay":%s,"upFixes2":%s,"uploadFix":%s,"memTrim":%s,"offlineHome":%s,"httpCache2":%s,"stallRescue":%s,"cmdBar":%s,"adHide":%s,"frameNet":%s,"labs":%s,"privateTabs":%s,"screens2":%s,"secureChecks":%s,"cloudSaves":%s,"workspaces":%s,"profiles":%s,"splitView":%s,"isolate":%s},"viewOrigin":"%s","labs":%s}\n' \
  "$VERSION" "$SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$RWVER" "$FEAT_OWNRELAY" "$FEAT_SOCKETS" "$FEAT_WORKER" "$FEAT_CACHE" "$FEAT_SW" "$FEAT_PIPELINE" "$FEAT_LAZYIMG" "$FEAT_TABSLEEP" "$FEAT_REWRITECACHE" "$FEAT_PAGECACHE" "$FEAT_WARM" "$FEAT_INSTANTBACK" "$FEAT_NODIRECT" "$FEAT_BLOBSCRIPTS" "$FEAT_ERRCLASS" "$FEAT_DEADLINES" "$FEAT_TRANSFER" "$FEAT_DOWNLOADS" "$FEAT_PERF" "$FEAT_COMPRESS" "$FEAT_IMGACCEPT" "$FEAT_LAZYPREFETCH" "$FEAT_NOPREFETCH" "$FEAT_DLSPLIT" "$FEAT_DLCLASS" "$FEAT_PAGESFIRST" "$FEAT_VIDEOCAP" "$FEAT_ONEVIDEO" "$FEAT_AUTOSAVER" "$FEAT_DATAMETER" "$FEAT_SITEREPORT" "$FEAT_VIDEOSOCK" "$FEAT_BOTCARD" "$FEAT_REQHYGIENE" "$FEAT_SPEEDCAP" "$FEAT_CSSBLOBS" "$FEAT_BLOCKLISTYIELD" "$FEAT_COMPACTBLOCKLIST" "$FEAT_MEMBUDGET" "$FEAT_IMPORTHELPER" "$FEAT_QPRIO" "$FEAT_ERRCARD" "$FEAT_YTBLOCK" "$FEAT_SCRIPTDEDUP" "$FEAT_CURLWORKER" "$FEAT_SWDOC" "$FEAT_IMGLANE" "$FEAT_LANECOOKIE" "$FEAT_PUBLANE" "$FEAT_CHALLENGECARDS" "$FEAT_POPUPBRIDGE" "$FEAT_VISIBLEFIRST" "$FEAT_GOOGLESIGNIN" > "$OUT/version.json" "$FEAT_LOCKDOWN" "$FEAT_RWGAPS" "$FEAT_MERIYAH" "$FEAT_TOKREWRITE" "$FEAT_BLOBREUSE" "$FEAT_CODECACHE" "$FEAT_CSSIMGLATE" "$FEAT_RWPOOL" "$FEAT_CHUNKTASKS" "$FEAT_VIDEOFIT" "$FEAT_FONTSWAP" "$FEAT_LAZYFRAMES" "$FEAT_HOVERPREFETCH" "$FEAT_LITEVIEW" "$FEAT_SRVREWRITE" "$FEAT_SLOWREPORT" "$FEAT_IMGRESIZE" "$FEAT_DISCARDRESTORE" "$FEAT_CACHEKEEP" "$FEAT_CHECKRETRY" "$FEAT_SEARCHPAGE" "$FEAT_AUTOREPORTS" "$FEAT_HEALTHREPORTS" "$FEAT_COOKIEHIDE" "$FEAT_DAILYLISTS" "$FEAT_AWAKETABS" "$FEAT_SITEHINTS" "$FEAT_MEDIASTREAM" "$FEAT_STREAMDOC" "$FEAT_INSTANTSTART" "$FEAT_LIVEBACK" "$FEAT_GAMECACHE" "$FEAT_GAMEMODE" "$FEAT_WARMSITES" "$FEAT_SOLVABLECHECKS" "$FEAT_ACCOUNTPAGE" "$FEAT_SYNC" "$FEAT_FIXPACKS" "$FEAT_CHROMEMATCH" "$FEAT_UPFIXES" "$FEAT_H3RELAY" "$FEAT_UPFIXES2" "$FEAT_UPLOADFIX" "$FEAT_MEMTRIM" "$FEAT_OFFLINEHOME" "$FEAT_HTTPCACHE2" "$FEAT_STALLRESCUE" "$FEAT_CMDBAR" "$FEAT_ADHIDE" "$FEAT_FRAMENET" "$FEAT_LABS" "$FEAT_PRIVATETABS" "$FEAT_SCREENS2" "$FEAT_SECURECHECKS" "$FEAT_CLOUDSAVES" "$FEAT_WORKSPACES" "$FEAT_PROFILES" "$FEAT_SPLITVIEW" "$FEAT_ISOLATE" "$VIEWORIGIN" "$LABSJSON"
# BC-9: sites-status.json (seeds + docs/1.3/BOTCHECK-SITES.md when present); read by the app only when features.siteHints is on
node "$SRC/scripts/build-site-status.mjs" "$OUT" "$SRC"
# BF-10: fixes/fixes.json (entries + game-hosts + site statuses); read by the app only when features.fixPacks is on
node "$SRC/scripts/build-fixes.mjs" "$OUT" "$SRC"

# sw.js serves a cached file only when it matches this list (a proxied page can write to our Cache Storage). Last step: files are final.
node -e '
const fs=require("fs"),{createHash}=require("crypto"),out=process.argv[1],h={};
const walk=(d)=>{for(const f of fs.readdirSync(out+d,{withFileTypes:true})){const p=d+"/"+f.name;if(f.isDirectory())walk(p);else if(!p.endsWith(".gz"))add(p)}};
const add=(p)=>{h[p]=createHash("sha256").update(fs.readFileSync(out+p)).digest("hex")};
add("/index.html");for(const d of ["/app","/vendor","/fonts","/theme"])if(fs.existsSync(out+d))walk(d);
const sw=out+"/sw.js",s=fs.readFileSync(sw,"utf8"),n=s.replace(/^const HASHES = null; \/\/ @LB_HASHES@.*$/m,()=>"const HASHES = "+JSON.stringify(h)+"; // @LB_HASHES@");
if(n===s){console.error("build-static: could not stamp sw.js hashes");process.exit(1)}
fs.writeFileSync(sw,n)' "$OUT"

# features.isolate: the view shell, pinned to the app origin. The view host serves only this file (headers: see its comment).
APP_ORIGIN="${LB_APP_ORIGIN:-https://limitless.taps-holdings.org}"
mkdir -p "$OUT/view"
sed "/@LB_APP_ORIGIN@/ s#var APP = '[^']*';#var APP = '$APP_ORIGIN';#" "$SRC/view/frame.html" > "$OUT/view/frame.html"
grep -qF "var APP = '$APP_ORIGIN';" "$OUT/view/frame.html" || { echo "build-static: could not stamp view/frame.html" >&2; exit 1; }

# Mirror the tree into dist-br/,, then compress compressible types.
cp -a "$OUT/." "$OUTBR/"
EXT='html|js|mjs|css|wasm|svg|json|txt'
brotli_file() { # $1 in, $2 out (brotli CLI if installed, else node's built-in zlib at quality 11)
  if command -v brotli >/dev/null 2>&1; then brotli -q 11 -f -c "$1" > "$2"
  else node -e 'const z=require("zlib"),fs=require("fs");fs.writeFileSync(process.argv[2],z.brotliCompressSync(fs.readFileSync(process.argv[1]),{params:{[z.constants.BROTLI_PARAM_QUALITY]:11}}))' "$1" "$2"
  fi
}
n=0
while IFS= read -r -d '' f; do
  rel="${f#"$OUT"/}"
  gzip -9 -k -n -f "$f"                 # dist/<f>.gz next to the raw file
  brotli_file "$f" "$OUTBR/$rel"        # always a valid brotli stream: nginx adds Content-Encoding: br by extension
  n=$((n+1))
done < <(find "$OUT" -type f -regextype posix-extended -regex ".*\.($EXT)$" -print0)

echo "build-static: $SHA v$VERSION, $n files compressed, tree $(du -sh "$OUT" | cut -f1), br tree $(du -sh "$OUTBR" | cut -f1)"
