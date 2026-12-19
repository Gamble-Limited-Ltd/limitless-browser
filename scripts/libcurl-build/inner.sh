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
cp "$PATCHES/boringssl.sh" "$PATCHES/curl.sh" "$PATCHES/zstd.sh" libcurl.js/client/tools/
cd libcurl.js/client
chmod +x tools/*.sh
# zstd: build it, link it, copy it next to the other prefixes (idempotent)
grep -q zstd tools/all_deps.sh || python3 - <<'PY'
p='tools/all_deps.sh'; s=open(p).read()
s=s.replace('if [ ! -d $CURL_PREFIX ]; then','if [ ! -d build/zstd-wasm ]; then\n  tools/zstd.sh\nfi\nif [ ! -d $CURL_PREFIX ]; then',1)
s=s.rstrip('\n')+'\ncp -r build/zstd-wasm/* $CURL_PREFIX\n'
open(p,'w').write(s)
PY
grep -q lzstd build.sh || sed -i 's/-lnghttp2 /-lnghttp2 -lzstd /' build.sh
[ -f build/curl-wasm/.zstd ] || { rm -rf build/curl-wasm; mkdir -p build; }
bash "$PATCHES/glue/apply.sh"
# the stock nghttp2/zlib/brotli/cjson tools; our boringssl.sh and curl.sh replace mbedtls and curl
nice -n 10 ./build.sh release
rm -rf /out/*
cp out/libcurl.js out/libcurl.wasm /out/
cp build/boringssl-wasm/LICENSE.boringssl build/zstd-wasm/LICENSE.zstd /out/
