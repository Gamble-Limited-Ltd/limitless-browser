#!/bin/bash
# BoringSSL (curl-impersonate patched) for emscripten. Runs inside client/ of libcurl.js.
set -ex
. "$PINS"
JOBS=${JOBS:-8}
PREFIX=$(realpath build/boringssl-wasm)
rm -rf "$PREFIX" build/boringssl build/boringssl.zip
mkdir -p "$PREFIX/lib" "$PREFIX/include"
cd build
wget -q "https://github.com/google/boringssl/archive/${BORINGSSL_COMMIT}.zip" -O boringssl.zip
echo "${BORINGSSL_SHA256}  boringssl.zip" | sha256sum -c -
python3 -c "import zipfile;zipfile.ZipFile('boringssl.zip').extractall('.')"
mv "boringssl-${BORINGSSL_COMMIT}" boringssl
cd boringssl
patch -p1 < "$PATCHES/boringssl.patch"
# no asm (wasm), no threads in a single-threaded browser build, no -Werror on a newer clang
emcmake cmake -S . -B out -DCMAKE_BUILD_TYPE=Release -DOPENSSL_NO_ASM=1 -DBUILD_TESTING=OFF \
  -DCMAKE_C_FLAGS="-O3 -Wno-unknown-warning-option -Wno-error -DOPENSSL_NO_THREADS_CORRUPT_MEMORY_AND_LEAK_FOREVER" \
  -DCMAKE_CXX_FLAGS="-O3 -Wno-error -DOPENSSL_NO_THREADS_CORRUPT_MEMORY_AND_LEAK_FOREVER" \
  -DCMAKE_COMPILE_WARNING_AS_ERROR=OFF
cmake --build out --target ssl crypto -j"$JOBS"
cp out/libssl.a out/libcrypto.a "$PREFIX/lib/"
cp -r include/openssl "$PREFIX/include/"
cp LICENSE "$PREFIX/LICENSE.boringssl"
