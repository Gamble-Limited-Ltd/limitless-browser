#!/bin/bash
# zstd decoder-only static lib for emscripten. Runs inside client/ of libcurl.js.
set -ex
. "$PINS"
PREFIX=$(realpath build/zstd-wasm)
cd build
rm -rf zstd zstd.tgz
wget -q "https://github.com/facebook/zstd/releases/download/v${ZSTD_VERSION}/zstd-${ZSTD_VERSION}.tar.gz" -O zstd.tgz
echo "${ZSTD_SHA256}  zstd.tgz" | sha256sum -c -
mkdir zstd && tar xzf zstd.tgz -C zstd --strip-components=1
cd zstd
emcmake cmake -S build/cmake -B out -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS="-O3" -DZSTD_BUILD_PROGRAMS=OFF \
  -DZSTD_BUILD_SHARED=OFF -DZSTD_BUILD_STATIC=ON -DZSTD_BUILD_TESTS=OFF -DZSTD_MULTITHREAD_SUPPORT=OFF \
  -DZSTD_LEGACY_SUPPORT=OFF -DCMAKE_INSTALL_PREFIX="$PREFIX"
cmake --build out --target install -j"${JOBS:-8}"
cp LICENSE "$PREFIX/LICENSE.zstd"
rm -rf "$PREFIX/bin" "$PREFIX/share" "$PREFIX/lib/pkgconfig" "$PREFIX/lib/cmake"
