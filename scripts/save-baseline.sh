#!/usr/bin/env bash
# TS-8: keep the speed baseline of a release. Usage: scripts/save-baseline.sh <version> [--from <gate report dir>]
# Copies SUMMARY.md and speed-*.json of a gate run into docs/1.3/baseline/<version>/ (default: newest report dir of that version tag).
# gate.sh --tier rc calls it by itself when the gated sha carries a release tag.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ver="${1:?usage: save-baseline.sh <version> [--from <dir>]}"; shift || true
from=""; [ "${1:-}" = "--from" ] && from="${2:?--from needs a dir}"
reports="$HOME/gll-planning/reports/limitless-speed"
[ -n "$from" ] || from="$(ls -1d "$reports"/*-"$ver" "$reports"/*-v"$ver" 2>/dev/null | sort | tail -1 || true)"
[ -f "$from/SUMMARY.md" ] || { echo "save-baseline: no SUMMARY.md in '${from:-$reports/*-$ver}'" >&2; exit 1; }
dest="$HERE/docs/1.3/baseline/$ver"
mkdir -p "$dest"
cp "$from/SUMMARY.md" "$dest/"
cp "$from"/speed-*.json "$dest/" 2>/dev/null || echo "save-baseline: no speed-*.json in $from (speed step skipped?)" >&2
echo "save-baseline: $dest ($(ls "$dest" | wc -l) files, from $from)"
