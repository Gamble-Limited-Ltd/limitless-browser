#!/bin/bash
# Build libcurl.js (BoringSSL, curl-impersonate patches) in a pinned emscripten container.
# Usage: scripts/build-libcurl.sh <out-dir> [work-dir]   (work-dir caches clones and objects, default <out-dir>/../libcurl-work)
# Output: libcurl.js, libcurl.wasm, LICENSE.boringssl. Needs docker. Uses at most 8 jobs.
set -euo pipefail
OUT=$(realpath -m "${1:?usage: build-libcurl.sh <out-dir> [work-dir]}")
WORK=$(realpath -m "${2:-$OUT/../libcurl-work}")
HERE=$(cd "$(dirname "$0")/libcurl-build" && pwd)
. "$HERE/pins.env"
mkdir -p "$OUT" "$WORK"
docker run --rm -e JOBS=8 -v "$HERE":/src:ro -v "$WORK":/work -v "$OUT":/out "$EMSDK_IMAGE" bash /src/inner.sh
ls -l "$OUT"
