#!/usr/bin/env bash
# Run a command as a slow 4 GB device: a systemd user scope with a CPU quota and a memory cap, so the browser's Workers are slowed
# too (CDP CPU throttling cannot slow Workers). Containers the command starts are not limited. Needs no root; the cpu controller
# must be delegated to the user manager (checked below).
#   scripts/slow-device.sh npx playwright test tests/e2e/ms2-bench.spec.js
#   LB_SLOW_CPU=60% LB_SLOW_MEM=3G flock -w 3600 /tmp/limitless-rehearsal.lock scripts/slow-device.sh deploy/rehearsal/run.sh tests/stack/bench-sites.spec.js
set -euo pipefail
[ $# -gt 0 ] || { echo "usage: scripts/slow-device.sh <command...>" >&2; exit 2; }
CPU="${LB_SLOW_CPU:-150%}" MEM="${LB_SLOW_MEM:-4G}"
ctl="/sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers"
grep -qw cpu "$ctl" 2>/dev/null || { echo "slow-device: the cpu controller is not delegated to your user, CPUQuota would do nothing" >&2; exit 1; }
echo "slow-device: CPUQuota=$CPU MemoryMax=$MEM" >&2
exec systemd-run --user --scope --quiet -p "CPUQuota=$CPU" -p "MemoryMax=$MEM" -p MemorySwapMax=0 -- "$@"
