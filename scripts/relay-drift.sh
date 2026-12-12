#!/usr/bin/env bash
# Relay drift check (Boss, 2026-12-12: "so forgetting to does not happen again"). The VPS gate (relay and image lane) must run the
# same gate commit the home gate was built from. Prints OK or a loud warning with the fix; exit 0 = in step, 1 = not in step, 2 = not checked.
#   scripts/relay-drift.sh            (GATE_CONTEXT default ~/limitless-gate, BOX_SSH default limitless-relay)
set -uo pipefail
GATE_CONTEXT="${GATE_CONTEXT:-$HOME/limitless-gate}"
want="$(git -C "$GATE_CONTEXT" rev-parse --short HEAD)" || { echo "relay-drift: cannot read the gate repo at $GATE_CONTEXT" >&2; exit 2; }
have="$(ssh -o BatchMode=yes -o ConnectTimeout=10 "${BOX_SSH:-limitless-relay}" \
  "docker ps --filter label=com.docker.compose.project=limitless-relay-vps --format '{{.Names}} {{.Image}}'" 2>/dev/null | awk '$2 ~ /^limitless-gate:/')" \
  || { echo "relay-drift: WARNING could not reach the VPS; check by hand that it runs gate $want" >&2; exit 2; }
behind="$(awk -v w="limitless-gate:$want" '$2 != w' <<<"$have")"
if [ -z "$have" ]; then echo "relay-drift: WARNING no gate containers on the VPS" >&2; exit 2; fi
if [ -n "$behind" ]; then
  echo "relay-drift: WARNING the VPS gate is not in step with home (home gate $want):" >&2
  sed 's/^/  /' <<<"$behind" >&2
  echo "  Update it: BOX_SSH=limitless-relay deploy/relay-vps/deploy-vps.sh <this deploy's sha> (also recreates the image lane)" >&2
  exit 1
fi
echo "relay-drift: OK, VPS gate in step with home ($want)"
