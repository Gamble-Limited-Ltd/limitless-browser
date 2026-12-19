#!/usr/bin/env bash
# TS-11 wrapper: see scripts/bisect.mjs
exec node "$(dirname "$0")/bisect.mjs" "$@"
