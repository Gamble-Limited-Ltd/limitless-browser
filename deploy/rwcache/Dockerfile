# Build context = the Browser repo root: docker build -f deploy/rwcache/Dockerfile .
# AGPL: this image carries the app's rewriter (app/rewriter.js) and its parsers, nothing from the gate repo.
FROM node:22-alpine
WORKDIR /app
COPY deploy/rwcache/package.json deploy/rwcache/package-lock.json deploy/rwcache/
RUN cd deploy/rwcache && npm ci --omit=dev --ignore-scripts && mkdir /data && chown node /data
COPY deploy/rwcache/server.mjs deploy/rwcache/worker.mjs deploy/rwcache/prep.mjs deploy/rwcache/
COPY scripts/rw-node.mjs scripts/rw-ver.mjs scripts/
COPY app/rewriter.js app/tokrw.js app/
COPY vendor/acorn/8.14.0 vendor/acorn/8.14.0
COPY vendor/meriyah/7.4.2 vendor/meriyah/7.4.2
USER node
ENV RW_DIR=/data PORT=8080 HOST=0.0.0.0
CMD ["node", "--max-old-space-size=384", "deploy/rwcache/server.mjs"]
