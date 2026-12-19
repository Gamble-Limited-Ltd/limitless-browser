#!/usr/bin/env bash
# BF-12 rule 2: build the daily lists from upstream into <outdir> (hosts.bin, cookies.json, lists.json). Reuses build-blocklist.mjs and
# build-cookie-list.mjs. Everything is built in a temp dir first; if any upstream fetch or build fails the previous output stays untouched.
# Usage: scripts/build-lists.sh <outdir>
set -euo pipefail
OUT="${1:?usage: build-lists.sh <outdir>}"
HERE="$(cd "$(dirname "$0")" && pwd)"
HOSTS_URL="${LB_LISTS_HOSTS_URL:-https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/multi-onlydomains.txt}"
COOKIE_URL="${LB_LISTS_COOKIE_URL:-https://secure.fanboy.co.nz/fanboy-cookiemonster.txt}"
mkdir -p "$OUT"
T="$(mktemp -d "$OUT/.tmp.XXXXXX")"; trap 'rm -rf "$T"' EXIT
mkdir "$T/b" "$T/c"
curl -fsS --max-time 120 -o "$T/b/hosts.txt" "$HOSTS_URL"
curl -fsS --max-time 120 -o "$T/c/easylist-cookie.txt" "$COOKIE_URL"
[ "$(grep -vc '^#' "$T/b/hosts.txt")" -gt 1000 ] || { echo "build-lists: hosts list too small, keeping previous" >&2; exit 1; }
node "$HERE/build-blocklist.mjs" "$T/b" >/dev/null
node "$HERE/build-cookie-list.mjs" "$T/c/easylist-cookie.txt" "$T/c" >/dev/null
mv "$T/b/hosts.bin" "$T/hosts.bin"; mv "$T/c/cookies.json" "$T/cookies.json"
node -e '
const fs=require("fs"),c=require("crypto"),d=process.argv[1];
const sha=f=>c.createHash("sha256").update(fs.readFileSync(d+"/"+f)).digest("hex");
fs.writeFileSync(d+"/lists.json",JSON.stringify({date:new Date().toISOString().slice(0,10),sha256:{"hosts.bin":sha("hosts.bin"),"cookies.json":sha("cookies.json")}}));' "$T"
# rename into place, manifest last so a reader never sees a manifest ahead of its files
# .gz beside each file: nginx gzip_static serves it (cookies.json 1 MB to about 0.27 MB; hosts.bin is already compact)
gzip -9 -k "$T/hosts.bin" "$T/cookies.json"
mv "$T/hosts.bin.gz" "$OUT/hosts.bin.gz"; mv "$T/cookies.json.gz" "$OUT/cookies.json.gz"
mv "$T/hosts.bin" "$OUT/hosts.bin"; mv "$T/cookies.json" "$OUT/cookies.json"; mv "$T/lists.json" "$OUT/lists.json"
echo "build-lists: ok -> $OUT"
