#!/bin/bash
# Runs inside the emscripten container. /src = scripts/libcurl-build (read only), /work = cache, /out = result.
set -ex
export PINS=/src/pins.env PATCHES=/src
. "$PINS"
export JOBS=${JOBS:-8}
if ! command -v autoreconf >/dev/null || ! command -v jq >/dev/null; then
  apt-get update -qq && apt-get install -y -qq autoconf automake libtool pkg-config wget xxd jq python3 unzip >/dev/null
fi
cd /work
if [ ! -d libcurl.js ]; then
  git clone -q https://github.com/ading2210/libcurl.js
  git -C libcurl.js checkout -q "$LIBCURLJS_COMMIT"
  git clone -q https://github.com/MercuryWorkshop/wisp-client-js libcurl.js/client/wisp_client
  git -C libcurl.js/client/wisp_client checkout -q "$WISP_CLIENT_COMMIT"
  git -C libcurl.js apply "$PATCHES/libcurl-js-boringssl.patch"
  sed -i 's/\$(nproc --all)/${JOBS}/' libcurl.js/client/tools/*.sh
fi
cp "$PATCHES/boringssl.sh" "$PATCHES/curl.sh" libcurl.js/client/tools/
cd libcurl.js/client
# the stock nghttp2/zlib/brotli/cjson tools; our boringssl.sh and curl.sh replace mbedtls and curl
nice -n 10 ./build.sh release
rm -rf /out/*
cp out/libcurl.js out/libcurl.wasm /out/
cp build/boringssl-wasm/LICENSE.boringssl /out/
