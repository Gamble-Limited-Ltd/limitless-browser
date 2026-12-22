#!/usr/bin/env bash
# Build the HTTP/3 bridge (deploy/h3bridge) as a static binary for local tests: ~/.cache/limitless-gate/h3bridge. The VPS image is built by deploy-vps.sh.
set -euo pipefail
cd "$(dirname "$0")/../deploy/h3bridge"
out="$HOME/.cache/limitless-gate"; mkdir -p "$out"
id="$(docker build -q .)"; c="$(docker create "$id")"; trap 'docker rm "$c" >/dev/null' EXIT
docker cp "$c:/h3bridge" "$out/h3bridge.new" >/dev/null && mv "$out/h3bridge.new" "$out/h3bridge"
echo "built $out/h3bridge"
