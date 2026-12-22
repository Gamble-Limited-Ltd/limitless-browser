#!/bin/bash
# Run in libcurl.js/client (idempotent): add impersonate.c and export it, let HTTPSession carry a profile
# (session.set_profile(obj|null)), and carry the Limitless edits of the 0.7.5 glue (relay hook, status 0, 304 body).
set -e
cp "$PATCHES/glue/impersonate.c" libcurl/
grep -qx http_apply_profile exported_funcs.txt || sed -i 's/^http_set_cookie_jar$/http_set_cookie_jar\nhttp_apply_profile/' exported_funcs.txt
python3 - <<'PY'
def sub(p, a, b):
    s = open(p).read()
    if b in s: return
    assert s.count(a) == 1, (p, a)
    open(p, 'w').write(s.replace(a, b))
H = 'javascript/http.js'
A = "      c_func(_http_set_options, [http_handle, params_json, body_ptr, body_length]);\n"
sub(H, A, A + "      if (this.profile_json) c_func(_http_apply_profile, [http_handle, this.profile_json]);\n")
sub(H, "  import_cookies() {", "  set_profile(profile) {\n    this.profile_json = profile ? JSON.stringify(profile) : null;\n  }\n\n  import_cookies() {")
sub('wisp_client/wisp.js', 'this.ws = new WebSocket(this.wisp_url);',
    'this.ws = (typeof window.LB_openRelaySocket === "function") ? window.LB_openRelaySocket(this.wisp_url) : new WebSocket(this.wisp_url);   // Limitless: our relay hook')
sub(H, 'response_info.status === 204 || response_info.status === 205)', 'response_info.status === 204 || response_info.status === 205 || response_info.status === 304)')
sub(H, 'let response = this.constructor.create_response(stream, JSON.parse(response_json));',
    'let response; try { response = this.constructor.create_response(stream, JSON.parse(response_json)); } catch (e) { reject(e); return; }   // Limitless: e.g. status 0')
# Upstream closes a session while a request's deferred cleanup is still queued: _request_cleanup ran twice and the renderer crashed (EN-1 spike, closing right after a response)
sub('javascript/session.js', "  remove_request_now(request_ptr) {\n    if (this.session_ptr) {", "  remove_request_now(request_ptr) {\n    if (this.requests_list.indexOf(request_ptr) === -1) return;   // Limitless: already cleaned up\n    if (this.session_ptr) {")
# Same close and abort fixes as the 0.7.5 glue in index.html (tests/e2e/libcurl-close.spec.js)
sub('javascript/session.js', "      this.requests_list.splice(request_index, 1);\n    }\n",
    "      this.requests_list.splice(request_index, 1);\n    }\n    this.active_requests = Math.min(this.active_requests, this.requests_list.length);   // Limitless: an aborted request never reaches end_callback\n")
sub('javascript/session.js', "  remove_request(request_ptr) {\n    this.assert_ready();\n",
    "  remove_request(request_ptr) {\n    if (!this.session_ptr) return;   // Limitless: abort after close()\n")
sub('javascript/session.js', "  close_now() {\n    for (let request_ptr of this.requests_list) {\n",
    "  close_now() {\n    if (!this.session_ptr) return;   // Limitless: closed twice\n    clearInterval(this.event_loop);   // Limitless: or it polls the freed session\n    this.event_loop = null;\n    for (let request_ptr of [...this.requests_list]) {   // Limitless: a copy, remove_request_now changes the list\n")
PY
