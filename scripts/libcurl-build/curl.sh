#!/bin/bash
# curl 8.23.0 + curl-impersonate patch, against BoringSSL, for emscripten. Runs inside client/ of libcurl.js.
set -ex
. "$PINS"
JOBS=${JOBS:-8}
PREFIX=$(realpath build/curl-wasm)
BSSL=$(realpath build/boringssl-wasm)
ZLIB=$(realpath build/zlib-wasm)
BROTLI=$(realpath build/brotli-wasm)
NGHTTP2=$(realpath build/nghttp2-wasm)
ZSTD=$(realpath build/zstd-wasm)
cd build
rm -rf curl curl.tgz
wget -q "https://github.com/curl/curl/archive/${CURL_TAG}.tar.gz" -O curl.tgz
echo "${CURL_SHA256}  curl.tgz" | sha256sum -c -
mkdir curl && tar xzf curl.tgz -C curl --strip-components=1
cd curl
patch -p1 < "$PATCHES/curl-impersonate.patch"
patch -p1 < "$PATCHES/ignore-onion.patch"
emcmake cmake -S . -B out -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DBUILD_STATIC_LIBS=ON \
  -DBUILD_CURL_EXE=OFF -DBUILD_TESTING=OFF -DBUILD_LIBCURL_DOCS=OFF -DBUILD_MISC_DOCS=OFF -DENABLE_CURL_MANUAL=OFF \
  -DCMAKE_C_FLAGS="-O3 -Wno-error" -DCMAKE_COMPILE_WARNING_AS_ERROR=OFF \
  -DCURL_USE_OPENSSL=ON -DCURL_ENABLE_SSL=ON -DUSE_ECH=ON \
  -DOPENSSL_ROOT_DIR="$BSSL" -DOPENSSL_INCLUDE_DIR="$BSSL/include" \
  -DOPENSSL_SSL_LIBRARY="$BSSL/lib/libssl.a" -DOPENSSL_CRYPTO_LIBRARY="$BSSL/lib/libcrypto.a" \
  -DHAVE_DES_ECB_ENCRYPT=1 -DHAVE_SSL_SET0_WBIO=1 -DHAVE_SSL_SET1_ECH_CONFIG_LIST=1 \
  -DHAVE_SSL_SET_QUIC_USE_LEGACY_CODEPOINT=1 -DHAVE_OPENSSL_SRP=0 \
  -DCURL_BROTLI=ON -DCURL_ZSTD=ON -DZSTD_INCLUDE_DIR="$ZSTD/include" -DZSTD_LIBRARY="$ZSTD/lib/libzstd.a" -DCURL_USE_LIBPSL=OFF -DUSE_LIBRTMP=OFF -DCURL_USE_LIBSSH2=OFF -DCURL_USE_LIBSSH=OFF \
  -DUSE_NGHTTP2=ON -DUSE_NGTCP2=OFF -DUSE_NGHTTP3=OFF -DUSE_APPLE_IDN=OFF -DUSE_LIBIDN2=OFF \
  -DCURL_DISABLE_LDAP=ON -DCURL_DISABLE_LDAPS=ON -DCURL_DISABLE_FTP=ON -DCURL_DISABLE_FILE=ON -DCURL_DISABLE_GOPHER=ON \
  -DCURL_DISABLE_IMAP=ON -DCURL_DISABLE_MQTT=ON -DCURL_DISABLE_POP3=ON -DCURL_DISABLE_RTSP=ON -DCURL_DISABLE_SMB=ON \
  -DCURL_DISABLE_SMTP=ON -DCURL_DISABLE_TELNET=ON -DCURL_DISABLE_DICT=ON -DCURL_DISABLE_TFTP=ON -DCURL_DISABLE_NETRC=ON \
  -DENABLE_IPV6=OFF -DENABLE_THREADED_RESOLVER=OFF -DENABLE_WEBSOCKETS=ON -DCURL_DISABLE_WEBSOCKETS=OFF \
  -DHAVE_PIPE2=0 \
  -DZLIB_INCLUDE_DIR="$ZLIB/include" -DZLIB_LIBRARY="$ZLIB/lib/libz.a" \
  -DBROTLI_INCLUDE_DIR="$BROTLI/include" -DBROTLIDEC_LIBRARY="$BROTLI/lib/libbrotlidec.a" \
  -DBROTLICOMMON_LIBRARY="$BROTLI/lib/libbrotlicommon.a" \
  -DNGHTTP2_INCLUDE_DIR="$NGHTTP2/include" -DNGHTTP2_LIBRARY="$NGHTTP2/lib/libnghttp2.a"
cmake --build out --target libcurl_static -j"$JOBS"
rm -rf "$PREFIX"; mkdir -p "$PREFIX/include" "$PREFIX/lib"
cp -r include/curl "$PREFIX/include"
cp out/lib/libcurl*.a "$PREFIX/lib/libcurl.a"
touch "$PREFIX/.zstd"
