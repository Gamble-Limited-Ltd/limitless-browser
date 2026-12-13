# rwcache: shared rewrite cache (SV-4 G4-2)

Small service on the VPS that stores rewritten JavaScript by the SHA-256 of the source, so a script rewritten once is served to every member. It lives in this repo because it runs the AGPL rewriter (`scripts/rw-node.mjs` -> `app/rewriter.js`). It is not wired to the app yet.

Endpoints (nginx forwards `/rw/` to it):
- `GET /rw/ver` -> `{"rwVer":"<64 hex>"}`, no token.
- `GET /rw/h/<token>/<sha256>/<rwVer>[/i]`: 200 with the rewritten text (`X-LB-Out-Sha`, brotli when accepted), 404 on a miss or another rwVer. Cardinal, prime and executive may read.
- `PUT` same path, body = gzip of the source: prime and executive only. 204 when stored (answered after the rewrite finished), 422 hash mismatch, 413 size (source 16 KB to 4 MB, gzip body 2 MB), 409 other rwVer, 429 member over 20 per minute (burst 10), 503 queue full (16), worker crash or disk low.

Token: the relay token (EdDSA, typ and audience `lb-relay`, issuer `lb-main`), same public key as the image lane.

Env vars: `RELAY_TOKEN_PUBLIC_KEY` (base64url JWK, required), `RW_DIR` (/data), `RW_MAX_BYTES` (3 GiB), `RW_MIN_FREE_BYTES` (5e9, refuse fills below it), `RW_MAX_QUEUE` (16), `RW_BUCKET_BURST` (10), `RW_BUCKET_PER_MIN` (20), `RW_JOB_TIMEOUT_MS` (30000), `RW_LOG_EVERY_MS` (600000), `PORT` (8080), `HOST`, `RW_LOADER` (path of a module exporting `loadRewriter`, tests only).

- `PUT /rw/pack?sha=<source sha>&ver=<rwVer>&imp=1` (SP-3): gzip of the already rewritten text, header `Authorization: Bearer <RW_OWNER_TOKEN>` (constant-time compare; 401 otherwise, route off when the env var is empty). 204 stored, 409 other rwVer, 415/413/400 body problems. `GET` same URL = presence (204/404). Used only by `deploy/packs/`.

SP-2 prep job (`prep.mjs`, off): `PREP_ON=1` starts it inside this service. `PREP_MAX_DOMAINS` (200), `PREP_POPULAR_DIR` (/popular, newest `<date>.json` of `[{domain,count}]`), `PREP_WARM_FILE` (/popular/warm.json, SP-4 domain list), `PREP_CPU_MAX` (0.5, 5-minute load per core), `PREP_PUB_BASE` + `PREP_PUB_TOKEN_FILE` (optional `/p/` warm). Needs the popular folder mounted read-only (`/var/lib/limitless-popular:/popular:ro`). State in `RW_DIR/prep-state.json`.

Logs: one JSON counters line every 10 minutes, no URLs, hosts, tokens or member ids.

Start (compose profile `rwcache`, never started by a normal `up`):
```
# once on the box: cp rwcache.env.example rwcache.env; chmod 600; put RELAY_TOKEN_PUBLIC_KEY in it
RWCACHE=1 GATE_CONTEXT=$HOME/limitless-gate BOX_SSH=limitless-relay deploy/relay-vps/deploy-vps.sh <SHA>   # builds and ships the image only
ssh limitless-relay 'cd ~/limitless-relay-vps && docker compose --profile rwcache up -d rwcache && docker compose up -d --force-recreate tls'
```
Rollback: `ssh limitless-relay 'cd ~/limitless-relay-vps && docker compose --profile rwcache stop rwcache'` (nginx keeps running; `/rw/` answers 502 and the app falls back to rewriting itself).

Tests: `npm run test:rwcache` (fake rewriter, generated keys).
