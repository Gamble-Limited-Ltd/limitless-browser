#!/usr/bin/env bash
# Launch rehearsal: real web + gate + relay against a MOCK GATE, local only (127.0.0.1), then the stack tests.
#   deploy/rehearsal/run.sh                 build, start, test, tear down
#   KEEP=1 deploy/rehearsal/run.sh          leave the stack up afterwards (tear down: see end of output)
#   REHEARSAL_WEB_PORT=8590 REHEARSAL_MOCK_PORT=8591 GATE_CONTEXT=~/limitless-gate  (defaults)
#   Extra args go to playwright, e.g.  deploy/rehearsal/run.sh -g Relay
# Touches only compose project limitless-browser-rehearsal. Secrets are generated per run in a temp dir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
export REHEARSAL_WEB_PORT="${REHEARSAL_WEB_PORT:-8590}"
export REHEARSAL_MOCK_PORT="${REHEARSAL_MOCK_PORT:-8591}"
export REHEARSAL_VPS_PORT="${REHEARSAL_VPS_PORT:-8592}"   # VPS relay stand-in (plain ws, 127.0.0.1)
export GATE_CONTEXT="${GATE_CONTEXT:-$HOME/limitless-gate}"
# The mock GATE seeds an owner user with this id; the gate treats it as OWNER_SUB (admin panel tests).
export REHEARSAL_OWNER_SUB="00000000-0000-4000-8000-0000000000a1"
PROJECT=limitless-browser-rehearsal
# 0.3.0 builds ship with our relay off; the rehearsal keeps a working relay (WISP_RELAY=1 on web) and tests the 1.0 path.
# LB_REHEARSAL_RELAYOFF=1 builds the real 0.3.0 defaults instead (the relay is still reachable there: WISP_RELAY=1 stays on the web container).
if [ "${LB_REHEARSAL_RELAYOFF:-0}" != 1 ]; then export LB_FEATURE_OWNRELAY=true LB_FEATURE_OWNSOCKETS=4 LB_FEATURE_PAGECACHE=true LB_FEATURE_WARM=true; fi
# Speed run (LB_SPEED=1) , fault run (LB_FAULTS=1, tests/stack/failures.spec.js) or challenge run (LB_CHALLENGE=1, tests/stack/challenge.spec.js): start the fixture sites container and give the relay the TEST-ONLY config that allows the fixture subnet
# (prod config.toml keeps allow_non_global = false; tests/e2e/relay-config.spec.js asserts it). Exported before every
# compose call so `down` also removes the fixtures container.
if [ "${LB_SPEED:-0}" = 1 ] || [ "${LB_FAULTS:-0}" = 1 ] || [ "${LB_CHALLENGE:-0}" = 1 ] || [ "${LB_FEATURE_ISOLATE:-}" = true ]; then
  export COMPOSE_PROFILES=fixtures
  RELAY_SRC="$HERE/relay-fixtures.toml"
fi
# features.isolate (asked for here, or in a tree the gate built): the app and its view hosts are names of ONE site, as in prod, so Chrome runs a page and
# the app in one process there and here. 127.0.0.1 with *.localhost are different sites: a new process per page, which prod does not have.
# Chromium resolves *.localhost to loopback. Without isolation the app stays on 127.0.0.1.
APP_DEFAULT="http://127.0.0.1:$REHEARSAL_WEB_PORT"
if [ "${LB_FEATURE_ISOLATE:-}" = true ] || grep -qsE '"isolate": ?true' "${LB_DIST:-/nonexistent}/dist/version.json" "${LB_DIST_B:-/nonexistent}/dist/version.json"; then APP_DEFAULT="http://app.lb.localhost:$REHEARSAL_WEB_PORT"; fi
export LB_APP_ORIGIN="${LB_APP_ORIGIN:-$APP_DEFAULT}"
VIEW_DEFAULT="http://v-{site}.lb.localhost:$REHEARSAL_WEB_PORT"
export LB_VIEW_ORIGIN="${LB_VIEW_ORIGIN:-$VIEW_DEFAULT}"
START=$(date +%s)

for p in "$REHEARSAL_WEB_PORT" "$REHEARSAL_MOCK_PORT" "$REHEARSAL_VPS_PORT"; do
  if ss -ltn | awk '{print $4}' | grep -qE "[:.]$p\$"; then echo "rehearsal: port $p is in use" >&2; exit 1; fi
done
[ -d "$GATE_CONTEXT/test-support/mock-gate" ] || { echo "rehearsal: no mock gate under $GATE_CONTEXT" >&2; exit 1; }

RUN_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lb-rehearsal.XXXXXX")"
chmod 700 "$RUN_DIR"
rand() { head -c 36 /dev/urandom | base64 | tr -d '/+=\n' | head -c "$1"; }
# The relay's resolver is the dns container at a fixed address; the rehearsal networks are 10.89.x, so the prod
# address is rewritten in a per-run copy of the config (the prod file is untouched).
RELAY_SRC="${RELAY_SRC:-$REPO/deploy/relay/config.toml}"
sed 's/10\.88\.81\.53/10.89.81.53/' "$RELAY_SRC" > "$RUN_DIR/relay.toml"
chmod 644 "$RUN_DIR/relay.toml"
export REHEARSAL_RELAY_CONFIG="$RUN_DIR/relay.toml"
export REHEARSAL_CLIENT_SECRET="$(rand 32)"
export REHEARSAL_GATE_ENV="$RUN_DIR/gate.env"
export REHEARSAL_VPS_ENV="$RUN_DIR/vps.env"
# Fresh Ed25519 pair and sync secret for the VPS stand-in, made by the gate's own script.
[ -f "$GATE_CONTEXT/scripts/relay-keys.ts" ] || { echo "rehearsal: no scripts/relay-keys.ts under $GATE_CONTEXT (gate needs relay mode)" >&2; exit 1; }
KEYS="$(cd "$GATE_CONTEXT" && node scripts/relay-keys.ts)"
key() { printf '%s\n' "$KEYS" | grep "^$1=" | cut -d= -f2-; }
(umask 077; cat > "$REHEARSAL_VPS_ENV" <<ENV
PUBLIC_ORIGIN=$LB_APP_ORIGIN
RELAY_TOKEN_PUBLIC_KEY=$(key RELAY_TOKEN_PUBLIC_KEY)
RELAY_SYNC_SECRET=$(key RELAY_SYNC_SECRET)
TOTAL_UPLINK_MBPS=$([ "${LB_SPEED_LANES:-1}" -gt 1 ] && echo 200 || echo 18)
ENV
)
(umask 077; cat > "$REHEARSAL_GATE_ENV" <<ENV
GATE_ISSUER=http://127.0.0.1:$REHEARSAL_MOCK_PORT
GATE_BACKCHANNEL_URL=http://mock-gate:$REHEARSAL_MOCK_PORT
GATE_CLIENT_ID=limitless-browser
GATE_CLIENT_SECRET=$REHEARSAL_CLIENT_SECRET
PUBLIC_ORIGIN=$LB_APP_ORIGIN
SESSION_SECRET=$(rand 48)
OWNER_SUB=$REHEARSAL_OWNER_SUB
RELAY_PUBLIC_URL=ws://127.0.0.1:$REHEARSAL_VPS_PORT/wisp/
RELAY_TOKEN_PRIVATE_KEY=$(key RELAY_TOKEN_PRIVATE_KEY)
RELAY_SYNC_SECRET=$(key RELAY_SYNC_SECRET)
ENV
)
# LB_REHEARSAL_MEMBERSHIP=1: gate with MEMBERSHIP=on (S5), for tests/stack/00-membership.spec.js. Off by default: the other specs sign in
# fresh accounts, which membership would hold at the welcome ceremony.
if [ "${LB_REHEARSAL_MEMBERSHIP:-0}" = 1 ]; then
  printf 'MEMBERSHIP=on\nMEMBER_DATA_KEY=%s\n' "$(head -c 32 /dev/urandom | base64)" >> "$REHEARSAL_GATE_ENV"
  # The Lighthouse plug, for tests/stack/opening-day.spec.js: the spec serves its own throwaway JWKS inside the gate container.
  printf 'LIGHTHOUSE_PLUG=on\nLIGHTHOUSE_JWKS_URL=http://127.0.0.1:9911/\n' >> "$REHEARSAL_GATE_ENV"
fi

DC=(docker compose -p "$PROJECT" -f "$HERE/docker-compose.rehearsal.yml")
cleanup() {
  rc=$?
  if [ "${KEEP:-0}" = 1 ] && [ $rc -eq 0 ]; then
    echo "rehearsal: stack left up on 127.0.0.1:$REHEARSAL_WEB_PORT (mock on :$REHEARSAL_MOCK_PORT). Tear down:"
    echo "  REHEARSAL_OWNER_SUB=x REHEARSAL_CLIENT_SECRET=x REHEARSAL_GATE_ENV=$REHEARSAL_GATE_ENV REHEARSAL_VPS_ENV=$REHEARSAL_VPS_ENV ${DC[*]} down -v"
  else
    "${DC[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf "$RUN_DIR"
  fi
  echo "rehearsal: done in $(( $(date +%s) - START )) s (exit $rc)"
  exit $rc
}
trap cleanup EXIT INT TERM

# LB_DIST=<dir> (TS-3): serve a tree scripts/gate.mjs already built (<dir>/dist and <dir>/dist-br) instead of building again.
if [ -n "${LB_DIST:-}" ]; then
  [ -d "$LB_DIST/dist" ] && [ -d "$LB_DIST/dist-br" ] || { echo "rehearsal: LB_DIST $LB_DIST has no dist/ and dist-br/" >&2; exit 1; }
  echo "rehearsal: using prebuilt tree $LB_DIST"
  rm -rf "$REPO/deploy/web/dist" "$REPO/deploy/web/dist-br"
  cp -a "$LB_DIST/dist" "$REPO/deploy/web/dist"; cp -a "$LB_DIST/dist-br" "$REPO/deploy/web/dist-br"
else
  echo "rehearsal: building static tree"
  "$REPO/scripts/build-static.sh" "rehearsal-$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo local)"
fi

# TS-4: LB_DIST_B=<dir> (with LB_DIST) serves both prebuilt trees from the ONE web container, so A and B share the origin, cookies,
# gate, relay and fixtures. nginx reads /usr/share/nginx/ab/<a|b>/{dist,dist-br}, picked per browser by the cookie `lbab` (default a), so
# several browsers can test different sides at once. A second web service on another port was rejected: the gate's Origin checks and PUBLIC_ORIGIN
# would refuse it.
VIEW_ROOT=/usr/share/nginx/html
printf 'services:\n  web:\n    volumes:\n' > "$RUN_DIR/web.yml"
cp "$REPO/deploy/web/nginx.conf" "$RUN_DIR/nginx.conf"
if [ -n "${LB_DIST_B:-}" ]; then
  [ -n "${LB_DIST:-}" ] && [ -d "$LB_DIST_B/dist" ] && [ -d "$LB_DIST_B/dist-br" ] || { echo "rehearsal: LB_DIST_B needs LB_DIST and its own dist/ and dist-br/" >&2; exit 1; }
  AB="$RUN_DIR/ab"; mkdir -p "$AB/a" "$AB/b"; chmod 755 "$AB" "$AB/a" "$AB/b"
  cp -a "$LB_DIST/dist" "$LB_DIST/dist-br" "$AB/a/"; cp -a "$LB_DIST_B/dist" "$LB_DIST_B/dist-br" "$AB/b/"
  { printf 'map $cookie_lbab $lb_ab { default a; b b; }\n'
    sed -e 's#\^/usr/share/nginx/br:#^/usr/share/nginx/ab/[ab]/dist-br:#' -e 's#/usr/share/nginx/html#/usr/share/nginx/ab/$lb_ab/dist#g' -e 's#/usr/share/nginx/br#/usr/share/nginx/ab/$lb_ab/dist-br#g' \
      "$REPO/deploy/web/nginx.conf"; } > "$RUN_DIR/nginx.conf"
  printf 'services:\n  web:\n    volumes:\n      - %s:/usr/share/nginx/ab:ro\n' "$AB" > "$RUN_DIR/web.yml"
  # A view host request carries no lbab cookie: serve the shell of the side built for this stack's app origin, the candidate (B) first.
  VIEW_ROOT=/usr/share/nginx/ab/b/dist
  grep -qF "var APP = '$LB_APP_ORIGIN';" "$AB/b/dist/view/frame.html" 2>/dev/null || VIEW_ROOT=/usr/share/nginx/ab/a/dist
  export REHEARSAL_AB_DIR="$AB"
  echo "rehearsal: A/B trees served from $AB (cookie lbab)"
fi
# The prod view block once more for *.localhost, so the headers stay prod's; only the name, the app origin and the root differ.
sed -n '/^# Page isolation:/,$p' "$REPO/deploy/web/nginx.conf" \
  | sed -e 's#^\( *server_name \).*;$#\1"~^v-[a-z2-7]{12}(\\.lb)?\\.localhost$";#' -e "s#frame-ancestors [^\"]*#frame-ancestors $LB_APP_ORIGIN#" -e "s#^\( *root \).*;#\1$VIEW_ROOT;#" >> "$RUN_DIR/nginx.conf"
printf '      - %s:/etc/nginx/conf.d/default.conf:ro\n' "$RUN_DIR/nginx.conf" >> "$RUN_DIR/web.yml"
chmod 644 "$RUN_DIR/nginx.conf" "$RUN_DIR/web.yml"
DC+=(-f "$RUN_DIR/web.yml")

echo "rehearsal: building images (gate from $GATE_CONTEXT)"
"${DC[@]}" build

echo "rehearsal: starting stack"
"${DC[@]}" up -d --force-recreate
for i in $(seq 1 60); do
  if curl -fs -o /dev/null "http://127.0.0.1:$REHEARSAL_WEB_PORT/legal/" \
     && curl -fs -o /dev/null "http://127.0.0.1:$REHEARSAL_MOCK_PORT/healthz" \
     && "${DC[@]}" exec -T lbgate wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1 \
     && curl -fs -o /dev/null "http://127.0.0.1:$REHEARSAL_VPS_PORT/healthz"; then break; fi
  [ "$i" = 60 ] && { "${DC[@]}" logs --tail 40 >&2; echo "rehearsal: stack did not become ready" >&2; exit 1; }
  sleep 1
done

echo "rehearsal: running stack tests"
cd "$REPO"
REHEARSAL_VPS_PORT="$REHEARSAL_VPS_PORT" REHEARSAL_BASE="$LB_APP_ORIGIN" REHEARSAL_MOCK="http://127.0.0.1:$REHEARSAL_MOCK_PORT" \
  REHEARSAL_PROJECT="$PROJECT" REHEARSAL_COMPOSE_FILE="$HERE/docker-compose.rehearsal.yml" REHEARSAL_AB_DIR="${REHEARSAL_AB_DIR:-}" \
  npx playwright test -c playwright.stack.config.js "$@" || { "${DC[@]}" logs --tail 60 lbgate web >&2; exit 1; }
