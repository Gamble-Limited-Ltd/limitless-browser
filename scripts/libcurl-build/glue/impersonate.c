// Limitless BX-3 glue: apply a captured Chrome profile (JSON) to one easy handle.
// Keys map 1:1 to the curl-impersonate numbered options, so one wasm serves every Chrome major.
#include <string.h>
#include "cjson/cJSON.h"
#include "curl/curl.h"

struct str_opt { const char* key; CURLoption opt; };
struct long_opt { const char* key; CURLoption opt; };

static const struct str_opt STR_OPTS[] = {
  {"ciphers", CURLOPT_SSL_CIPHER_LIST},
  {"curves", CURLOPT_SSL_EC_CURVES},
  {"sigAlgs", CURLOPT_SSL_SIG_HASH_ALGS},
  {"certCompression", CURLOPT_SSL_CERT_COMPRESSION},
  {"tlsExtensionOrder", CURLOPT_TLS_EXTENSION_ORDER},
  {"delegatedCredentials", CURLOPT_TLS_DELEGATED_CREDENTIALS},
  {"http2Settings", CURLOPT_HTTP2_SETTINGS},
  {"http2PseudoOrder", CURLOPT_HTTP2_PSEUDO_HEADERS_ORDER},
  {"http2Streams", CURLOPT_HTTP2_STREAMS},
  {"headerOrder", CURLOPT_HTTPHEADER_ORDER},
  {"acceptEncoding", CURLOPT_ACCEPT_ENCODING},
  {"ech", CURLOPT_ECH},
  {"trustAnchors", CURLOPT_TLS_TRUST_ANCHORS},
  {NULL, 0}
};
static const struct long_opt LONG_OPTS[] = {
  {"alps", CURLOPT_SSL_ENABLE_ALPS},
  {"alpsNewCodepoint", CURLOPT_TLS_USE_NEW_ALPS_CODEPOINT},
  {"permuteExtensions", CURLOPT_SSL_PERMUTE_EXTENSIONS},
  {"grease", CURLOPT_TLS_GREASE},
  {"greaseSigalgs", CURLOPT_TLS_GREASE_SIGALGS},
  {"recordSizeLimit", CURLOPT_TLS_RECORD_SIZE_LIMIT},
  {"keySharesLimit", CURLOPT_TLS_KEY_SHARES_LIMIT},
  {"sessionTicket", CURLOPT_SSL_ENABLE_TICKET},
  {"signedCertTimestamps", CURLOPT_TLS_SIGNED_CERT_TIMESTAMPS},
  {"statusRequest", CURLOPT_TLS_STATUS_REQUEST},
  {"http2WindowUpdate", CURLOPT_HTTP2_WINDOW_UPDATE},
  {"http2NoPriority", CURLOPT_HTTP2_NO_PRIORITY},
  {"streamWeight", CURLOPT_STREAM_WEIGHT},
  {"streamExclusive", CURLOPT_STREAM_EXCLUSIVE},
  {NULL, 0}
};

// Returns the number of options that curl rejected (0 = all applied).
int http_apply_profile(CURL* h, const char* json) {
  int bad = 0;
  cJSON* root = cJSON_Parse(json);
  if (!root) return -1;
  for (const struct str_opt* o = STR_OPTS; o->key; o++) {
    cJSON* v = cJSON_GetObjectItemCaseSensitive(root, o->key);
    if (cJSON_IsString(v) && curl_easy_setopt(h, o->opt, v->valuestring) != CURLE_OK) bad++;
  }
  for (const struct long_opt* o = LONG_OPTS; o->key; o++) {
    cJSON* v = cJSON_GetObjectItemCaseSensitive(root, o->key);
    if (cJSON_IsNumber(v) && curl_easy_setopt(h, o->opt, (long)v->valuedouble) != CURLE_OK) bad++;
    else if (cJSON_IsBool(v) && curl_easy_setopt(h, o->opt, cJSON_IsTrue(v) ? 1L : 0L) != CURLE_OK) bad++;
  }
  // _noVerify is test-only (smoke against a self-signed local echo); profiles.json never carries it
  cJSON* nv = cJSON_GetObjectItemCaseSensitive(root, "_noVerify");
  if (cJSON_IsTrue(nv)) { curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 0L); curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 0L); }
  cJSON_Delete(root);
  return bad;
}
