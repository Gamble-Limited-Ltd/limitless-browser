# Site fix packs (BF-10)
Each `*.json` file here is one entry or an array of entries: `{ "host": "example.com", "css": "", "flags": {}, "scriptlets": [{ "name": "removeElement", "args": ["#popup"] }], "note": "why" }`.
Scriptlets come from the fixed list in `app/fixes.js` (`removeElement`, `setConstant`, `abortOnRead`); flags from its allowlist. `scripts/build-fixes.mjs` writes `/fixes/fixes.json` (entries + `game-hosts.json` + the BC-9 site statuses). The app reads it only when `features.fixPacks` is on.
