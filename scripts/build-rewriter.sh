#!/bin/bash
# Build the wasm token scanner (rewriter/) with a pinned Rust, reproducibly.
# Usage: scripts/build-rewriter.sh          writes vendor/rewriter/<VERSION of app/tokrw.js>/
#        scripts/build-rewriter.sh --check  builds again in a fresh directory and compares with the committed file
# Needs rustc $RUSTC_PIN with the wasm32-unknown-unknown target; no crates, no network.
set -euo pipefail
RUSTC_PIN=1.99.1
ROOT=$(cd "$(dirname "$0")/.." && pwd)
rustc --version | grep -q "^rustc $RUSTC_PIN " || { echo "build-rewriter: needs rustc $RUSTC_PIN, found: $(rustc --version)" >&2; exit 1; }
VER=$(node -p "require('$ROOT/app/tokrw.js').VERSION")
OUT="$ROOT/vendor/rewriter/$VER"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
# no local paths in the output, and nothing inherited from the caller's environment
env -u CARGO_ENCODED_RUSTFLAGS RUSTFLAGS="--remap-path-prefix=$ROOT=. -C link-arg=--max-memory=268435456" CARGO_TARGET_DIR="$T" \
  cargo build -q -j 4 --locked --release --target wasm32-unknown-unknown --manifest-path "$ROOT/rewriter/Cargo.toml"
NEW="$T/wasm32-unknown-unknown/release/lbtokrw.wasm"
if [ "${1:-}" = --check ]; then
  cmp "$NEW" "$OUT/tokrw.wasm" && echo "build-rewriter: vendor/rewriter/$VER/tokrw.wasm reproduces"
  exit
fi
mkdir -p "$OUT"
cp "$NEW" "$OUT/tokrw.wasm"
{ echo "rustc $RUSTC_PIN, target wasm32-unknown-unknown, no crates. Rebuild: scripts/build-rewriter.sh"
  (cd "$ROOT" && sha256sum app/tokrw.js rewriter/Cargo.toml rewriter/Cargo.lock rewriter/src/*.rs scripts/build-rewriter.sh)
  (cd "$OUT" && sha256sum tokrw.wasm); } > "$OUT/BUILDINFO.txt"
ls -l "$OUT"
