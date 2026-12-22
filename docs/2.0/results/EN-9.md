# EN-9: memory with 10 tabs on 4 GB (features.memTrim2, 2026-12-21)

Probe: `LB_EN9_PROBE=1 npx playwright test en9-memtrim2.spec.js -g probe --workers=1`. 10 tabs of local pages (about
400 KB HTML, 4 scripts, 8 images each), real libcurl Worker and local WISP relay, `deviceMemory` 4, memTrim on, read 40 s
after the last load. Headless Chromium on the VM (not a Chromebook), other builds running at the same time.
The probe shortens the Workers' 60 s idle time to 10 s.

| After 10 tabs, idle (run 1 / run 2) | memTrim2 off | memTrim2 on |
|---|---|---|
| Renderer private memory | 197 / 182 MB | 181 / 176 MB (16 and 6 MB less: 8% and 3%) |
| Rewrite Workers alive | 2 | 0 |
| JS heap after GC (page) | 12.5 / 12.7 MB | 12.9 / 12.7 MB |
| Array buffer storage | 22.9 / 22.7 MB | 22.7 / 22.7 MB |
| Live blob URLs, bytes | 58, 14.6 MB | 58, 14.6 MB |

The gain is small and noisy. Before the renderer settles (3 s after the load) closing the 2 Workers was worth 58 MB.

In: idle rewrite Workers close on 4 GB or less; a navigation starts one again while the page is fetched.

## Left out (under about 3 percent, or nothing to gain)
Measured one at a time on the same 10 tabs, a few seconds after the load (renderer about 290 MB at that point):
- libcurl Worker recycle: its wasm memory stayed at the starting 16 MB, also after 12 transfers of 8 MB at once.
- Rewrite cache sized smaller: dropping the whole memo freed 5 MB (under 2%), though that is 5 of 13 MB of JS heap.
- Response memory cache: dropping it changed nothing.
- Dropping Instant Back entries: 1 MB.
- Rewritten HTML strings after load: the only one kept is Lite view's copy of the last page (under 1 MB).
- backdrop-filter removed: 2 MB. CSS contain: not tried, no number pointed at layout.

## Not measured
- A real Chromebook (GPU memory for blur layers does not show in headless).
- The delay of a script a page adds after 60 s of quiet: it waits for a Worker to start.
- Tab document blobs (about 15 MB, held by the browser process) are unchanged: freeing them sooner would reload tabs.

**Lead decision (2026-12-21):** not merged. The gain is inside the noise of the probe and one more start delay is not worth it; the code stays on branch `item/112-mem` (fedbcdd). Reopen if the Chromebook run shows memory as the bottleneck.
