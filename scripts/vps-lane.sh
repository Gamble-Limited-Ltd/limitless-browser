#!/usr/bin/env bash
# MS-4 real-VPS lane. Usage: scripts/vps-lane.sh [cardinal|free] [extra playwright args]
# Runs tests/stack/vps.spec.js against PROD as lbtest (cardinal, default) or lbtest-free (ordinal). Env: LB_VPS_ANYTIME=1 skips the
# 22:00 to 06:00 Chicago window, LB_VPS_TAG=<label> names the output, LB_VPS_PUBLANE=1 turns the public lane on (file name gets -publane), LB_VPS_REPS, LB_VPS_ONLY=a,b, LB_VPS_METER (meter file).
# Credentials come from ~/.config/gll-cloud/lbtest.env and are never printed.
set -euo pipefail
cd "$(dirname "$0")/.."
acct=${1:-cardinal}; shift || true
case "$acct" in
  cardinal) prefix=LBTEST; name=lbtest ;;
  free) prefix=LBTEST_FREE; name=lbtest-free ;;
  *) echo "usage: vps-lane.sh [cardinal|free] [playwright args]" >&2; exit 2 ;;
esac
if [ "${LB_VPS_ANYTIME:-}" != 1 ] && ! node scripts/vps-meter.mjs window; then
  echo "vps-lane: outside 22:00 to 06:00 America/Chicago (LB_VPS_ANYTIME=1 overrides)" >&2; exit 3
fi
# Ordinal uses public relays: no meter. Cardinal: refuse above 45 GB, stop at 50 GB.
budget=Infinity
if [ "$name" = lbtest ]; then
  budget=$(node scripts/vps-meter.mjs check) || { echo "vps-lane: $budget" >&2; exit 4; }
fi
set -a; . "$HOME/.config/gll-cloud/lbtest.env"; set +a
user_var=${prefix}_LOGIN; pass_var=${prefix}_PASSWORD
export LB_VPS=1 LB_VPS_ACCOUNT=$name LB_VPS_USER=${!user_var} LB_VPS_PASS=${!pass_var} LB_VPS_BUDGET=$budget
unset LBTEST_LOGIN LBTEST_PASSWORD LBTEST_FREE_LOGIN LBTEST_FREE_PASSWORD
bytes_file=$(mktemp); export LB_VPS_BYTES_FILE=$bytes_file
trap 'rm -f "$bytes_file"' EXIT
rc=0
npx playwright test -c playwright.stack.vps.config.js "$@" || rc=$?
used=$(cat "$bytes_file" 2>/dev/null || echo 0)
if [ "$name" = lbtest ]; then node scripts/vps-meter.mjs add "${used:-0}"; else echo "vps-lane: ordinal run, ${used:-0} bytes, not metered"; fi
exit $rc
