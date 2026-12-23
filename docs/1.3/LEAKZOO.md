# Leak zoo (TL-6, spec 05)

`tests/e2e/leakzoo.spec.js` (cases in `tests/e2e/leakzoo-cases.js`): 65 pages, one way each of loading something outside Limitless. Every
URL is on `leak.fixture`. The stub libcurl answers what comes through the proxy path; `context.route` and `routeWebSocket` see only what
reaches the real network, so any hit is a direct load. Run: `LB_E2E_PORT=8641 npx playwright test tests/e2e/leakzoo.spec.js --project=chromium`
(about 100 s, also part of `npm test`). Each test attaches a `leak` annotation `direct=<urls|none> proxied=<n>` (see the JSON reporter).

**Baseline rule:** a leaking case is listed in `KNOWN_LEAKS` with the item that closes it and runs as `test.fail()`. A case that leaks and is
not listed fails the suite (new leak). A listed case that stops leaking fails the suite until its line is deleted. Set
`LB_LEAKZOO_FEATURES='{"lockdown":true,"rwGaps":true}'` to run with switches on (no expected-fail then: failures are leaks that remain).

## Result, main 1.2.5 (`cec4d6f`), switches off: 34 of 65 leak
- Since 1.14.2 `fontface` no longer leaks with the switches off (script-made FontFace goes through the proxy).
- TL-1B (closed by lockdown and rwGaps): img-srcset-attr, audio-new, script-setattr-src, css-setproperty, css-style-prop, css-style-textnode,
  css-style-textcontent, css-style-import-js, css-static-style, css-static-import, css-style-attr, css-link-href-before-rel, fontface,
  static-input-image, body-background, svg-image-href, svg-image-xlink, object-data, embed-src, document-write.
- TL-2 (rewriter gaps): link-preload-imagesrcset, innerhtml-img, innerhtml-img-srcset, insertadjacenthtml, contextual-fragment,
  template-content, domparser-adopt, css-insertrule, css-replacesync.
- TL-3 (frames, workers, navigation): iframe-srcdoc-img, worker-importscripts, worker-fetch, sharedworker-importscripts, meta-refresh.

## Result, main 1.4.0 (2026-12-07, branch item/tl2-general)
- Switches off: 34 of 65 leak, the same 34 as on 1.2.5 (all listed in `KNOWN_LEAKS`, run as `test.fail()`; the suite is green). TL-7 and the
  TL-2 items 1-3 sit behind `rwGaps`, so nothing changes with it off.
- `lockdown` + `rwGaps` on (`LB_LEAKZOO_FEATURES='{"lockdown":true,"rwGaps":true}'`): 65 of 65 clean. `meta-refresh` closed in this branch
  (TL-2: a `<meta http-equiv=refresh>` made by script is parked by the runtime and followed through the proxy, `rwgaps.spec.js`).
  The worker cases (worker-importscripts, worker-fetch, sharedworker-importscripts) are clean only because lockdown blocks them (counted in
  `cspBlocked`, the worker still cannot load them): routing them is TL-3. `innerhtml-img` flaked once in a parallel run, green alone and on rerun.
- Tags in `KNOWN_LEAKS`: TL-1B closed by lockdown plus rwGaps, TL-2 closed by rwGaps (link-preload-imagesrcset, innerhtml-img, innerhtml-img-srcset,
  insertadjacenthtml, contextual-fragment, template-content, domparser-adopt, css-insertrule, css-replacesync, meta-refresh), TL-3 workers and iframe-srcdoc-img.

### Added 2026-12-07 (branch item/tl2-families, from the TL-5 real-site blocks)
Four zoo cases (69 total, 38 leak with switches off, all clean with both on): css-customprop-attr (url() in a style attribute custom property),
dsd-style (style inside a declarative shadow root `<template>`), document-write-script, link-icon-static (inconclusive: no request in the stub).
The zoo counts a blocked load as clean, so the routing itself is checked in `rwgaps.spec.js`. Fixes (all behind `rwGaps`): inline `<style>` and
`style=""` images and `<template>` content are rewritten in the static pass, extensionless CSS urls (font kits) and avif are routed, frame icon
links are dropped, `document.write` of script tags loads through the proxy. Own marker: `about:blank#lbci=` (CL-11) was counted as blocked
under lockdown (25 on MDN); `img-src` now allows `about:`.

### Added 2026-12-10 (branch item/tl2-last, the 18 loads left on GitHub, Tumblr, W3Schools)
32 cases (101 total): runtime module scripts (module-script-src, -setattr, -type-late, -innerhtml), import maps (importmap-static, importmap-runtime),
worker-module-url, icon and manifest links (link-shortcut-icon-js, link-apple-touch-js, link-manifest-js, link-manifest-static, link-apple-startup-static,
link-icon-innerhtml), `.pnj` images by every path (img-pnj-*, picture-pnj-static), and image setters (img-upper-*, img-assign-srcset, img-setattributenode,
-ns, img-attrs-setnameditem, img-proto-setter, img-clone-lazy, picture-source-setattr-js, css-bg-webp-*). The `.pnj` extension is not special anywhere;
the real cause is style assignment from script (Chrome 156 has no prototype accessors, so `style.background = url()` was never rewritten).
The zoo now also reads the lockdown CSP block count for `leak.fixture` (a blocked load is a needed load lost on a real site): with
`lockdown: true` a case fails when blocked, unless it is in `LOCK_BLOCKED` (old unrelated cases plus the three below). With `{"lockdown":true,"rwGaps":true}`
all pass; with only lockdown 16 of the new cases fail (failing first). Switches off: 16 new cases leak, listed in `KNOWN_LEAKS`.
Not closed (no safe hook, lockdown blocks them): module-script-inline-import (runtime inline module with static imports), importmap-runtime,
img-attrs-setnameditem.

## Clean today (31): they reach the proxy or are dropped
Routed through the proxy: img-new, img-setattr, img-srcset-prop, picture-source-srcset, audio-src, video-src, video-source-child,
video-poster-attr, video-poster-js, track-src, static-img, css-cssText, css-link-stylesheet, script-src-js, dynamic-import, fetch, xhr,
sendbeacon, eventsource, iframe-src, form-post, location-assign, window-open (23).
Inconclusive, the browser made no request at all, so they prove nothing about routing (8): link-preload-js, link-preload-static,
link-modulepreload, link-prefetch (the runtime drops them, 1.2 direct-loads note), link-dns-prefetch, link-icon-js, anchor-ping, websocket
(WebSocket goes through the wisp path, not the stub).

Not covered by the zoo: the cases in `OUT-OF-SCOPE.md` (TL-4) and anything needing a real network peer (real WebSocket server, real SSE).
