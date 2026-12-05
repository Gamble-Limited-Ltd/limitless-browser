# Server-side speed survey (read-only, 2026-11-28)

Evidence: ssh `limitless-relay` worked (read-only), repo files under ~/Browser and ~/limitless-gate. Estimates are marked EST.

## 1. What runs on the VPS now
Host (ssh): Xeon E5-2690 v4, 2 vCPU, 1967 MB RAM (616 used, 1245 cache/buff, 1351 available), 1 GB swap (6 MB used), disk 34 G, 4.6 G used. Up 14 days, load 0.01/0.02/0.00. TCP sockets: 24 (2 established). The box is essentially idle right now.

Containers (docker ps / stats, one snapshot):
| name | image | uptime | CPU | mem |
|---|---|---|---|---|
| tls | nginx:1.29-alpine | 26 h | 0.00% | 5 MiB |
| relay | limitless-relay:5aef5b9 (epoxy-server 2.0.0, Rust) | 9 d | 0.00% | 2 MiB (limit 1 GiB, cpus 1.5) |
| relaygate | limitless-gate:f9f7040 (GATE_MODE=relay) | 9 d | 0.45% | 48 MiB (512 MiB) |
| imglane | limitless-gate:b5ab930 (GATE_MODE=img) | 26 h | 0.02% | 70 MiB (512 MiB, cpus 0.75) |
| dns | limitless-dns:5aef5b9 (unbound) | 8 d | 0.00% | 15 MiB |
| certbot | certbot v3.0.1 | 12 d | - | 4 MiB |

Settings (container env, secrets excluded):
- relaygate: `TOTAL_UPLINK_MBPS=300`, `FAIR_SHARE=on`, `PUBLIC_ORIGIN=https://limitless.taps-holdings.org`. The 300 is NOT a measured port speed: RELAY.md line 115 calls it a placeholder (was 150) "replace with the measured number"; I found no recorded iperf/port-speed result anywhere (`ethtool eth0` says Speed: Unknown, virtio). Measured data points that exist: loopback self-test 107 Mbit/s each way for 20 members in-process (S4-HOST-COMMANDS.md:158), and a 2026-11-15 note that a 150 Mbit/s fair share read as 69 when the revoke test halved the run (line 157). Home upload (old path) 21 Mbit/s (BASELINE.md). Real VPS throughput: UNKNOWN, no number in docs. `~/lt.sh`, `~/lt2.sh` on the VPS are the load-test scripts, so a run was done, but results are not in the docs I grepped.
- imglane: `IMG_CACHE_MB=1024`, `IMG_MAX_BYTES=10485760`, `IMG_CONCURRENCY=2`, `IMG_MEMBER_PER_MIN=300`. Lane is RUNNING on the VPS but app side is OFF (SV-1: shipped 1.2.0, off at build, member opt-in and server profile).
- Plan caps (limitless-gate CLAUDE.md line 140, src/membership.ts): Ordinal 3 Mbit/s (app only, never reaches VPS); Cardinal 15 Mbit/s, weight 1.5; Prime 30 Mbit/s, weight 2; Executive 80 Mbit/s, weight 3, then `slow_stage_mbps=3` after 200 GB. Video cap per resolution 2.5/5/10 Mbit/s (`VIDEO_CAP`), YouTube blocked (`YT_BLOCK` on), download class `lbk.dl` weight x0.25.
- Fair share (src/bandwidth.ts): weighted max-min over `TOTAL_UPLINK_MBPS`, recomputed every 250 ms, relay-to-member direction only, kicks in only when total demand exceeds 300. At 300 and caps of 15/30/80 it would almost never bind (about 4 Executives at 80 would fill it), so fair share is effectively idle; the per-member caps are the real limiter.
- Load Now: `POST /_lb/load-now`, Executive only, 10/day, boosts relay weight x2 (cap 10) for 60 s. Meaningless while fair share does not bind.
- Per-member backpressure: ws pause/resume, destination buffer 1 MiB pause / 256 KiB resume; bucket burst `max(256 KiB, rate*0.25 s)`.

Network tuning applied (`/etc/sysctl.d/90-limitless*.conf`, 2026-11-16, and live sysctl):
- BBR yes, qdisc fq, `tcp_fastopen=1` (client only), `tcp_slow_start_after_idle=0`, `tcp_notsent_lowat=131072`, `tcp_mtu_probing=1`, rmem/wmem max 16 MiB, tcp_rmem/wmem 4096 131072/65536 16777216, somaxconn 4096, nf_conntrack_max 65536.
- unbound: `prefetch: yes`, `serve-expired: yes`, `serve-expired-ttl: 3600`, msg-cache 8m, rrset-cache 16m. DoT upstream to 1.1.1.1 / 9.9.9.9.
- So SV-9 is DONE on the box although spec 04 still says "planned" (spec is stale, see section 3). Before/after throughput numbers: not found.

Transfer this month vs 5 TB: no vnstat installed. Interface counters since boot (14 days): eth0 TX 3.56 GB, RX 26.9 GB (RX is large because members' downloads come from sites to the VPS; TX to members 3.6 GB). Total about 30.5 GB in 14 days against 5 TB/month = about 0.6 percent. The meter is nowhere near binding (EST: 5 TB is about 15 Mbit/s average per member only if you have 100+ heavy members; today it is not a limiter).

## 2. Request flow
Measured from this VM (Gamble home VM to VPS): `ping 107.173.50.59` 5/5, min/avg/max 44.9/47.2/51.6 ms. `curl https://relay.taps-holdings.org/` (3 runs): connect 43-77 ms, TLS done 110-146 ms, total 153-193 ms. So the TLS handshake costs about 2 RTT on top of connect (TLS 1.3 would be 1; probably nginx default; EST: it is 1.3 plus Chrome-side delays, not verified).
Flow (RELAY.md lines 4-30, deploy/relay-vps/docker-compose.yml, DNS record `relay A 107.173.50.59 DNS only` in S4-HOST-COMMANDS.md:77):
1. Chromebook (libcurl.js WASM in the page) opens a WebSocket directly to `wss://relay.taps-holdings.org/wisp/` with subprotocol `lb.v1`, `lbt.<5 min token>`. NOT through Cloudflare (grey cloud, "no /wisp/ on Cloudflare"). RTT is school-to-Buffalo, EST 20-60 ms; from the home VM it is 47 ms (home is far from Buffalo).
2. nginx `tls` (443, TLS terminate, no access log) proxies to `relaygate` (Node 24 + ws, the gate's own `src/wisp.ts`): token check, plan claim, caps, fair share, parses EVERY WISP frame (usage bytes, stream caps) and re-sends it.
3. gate connects `ws://relay:4000/` (WebSocket over docker bridge) to epoxy-server 2.0.0 (Rust, MercuryWorkshop/epoxy-tls pinned commit, built with `speed-limit` feature, unmodified, AGPL). Config deploy/relay/config.toml: transport websocket, `tcp_nodelay=true`, `max_message_size=65536`, `wisp_v2=true`, `extensions=[]`, no UDP, IPv6 resolve off, `log_level=warn`.
4. epoxy resolves via its own resolver config `dns_servers=["10.88.81.53"]` = unbound container on the VPS (cache, DoT to 1.1.1.1/9.9.9.9), then opens a TCP socket to the target. So DNS resolves on the VPS with a local cache (yes there is one). Chromebook never does DNS for proxied hosts.
5. Target site. TLS to the site is terminated in the Chromebook (libcurl.js does TLS/HTTP2/brotli in WASM); WISP carries raw TCP. The VPS does not decode or reuse origin connections.
WISP: server config says `wisp_v2=true` with NO extensions, so v2 is allowed but no extension (UDP, password/auth, MOTD) is used; the client side (libcurl.js 0.7.5, `vendor/libcurl/0.7.5`) speaks v1/v2 handshake as negotiated, I did not verify which one is chosen live. Auth is by the WebSocket subprotocol, not a WISP extension.
Connection reuse: per-socket (one WISP stream per TCP connection), libcurl.js keeps its own HTTP/2 connection pool on the Chromebook; the VPS keeps no origin pool (each stream = new TCP + the site's TLS handshake carried end to end through the 47 ms+ hop).
Known overhead: three Node/Rust hops on the box (nginx, gate frame parse, epoxy), bridge WS hop between gate and relay, per-member pause/resume backpressure. Idle CPU shows these are cheap now; per-frame JS parse in the gate is the likely first CPU limiter under load (EST: about 1 vCPU per 200-300 Mbit/s aggregate for Node ws + frame parsing, not measured).
Docker bridge networking is used (veth interfaces seen in `ip link`); relay lives in `box_relay` + `box_egress` networks with iptables egress rules (egress-rules.sh); conntrack on (65536 max).

## 3. Spec 04 status (docs/1.3/specs/04-server-help.md, last verified 2026-11-19)
Only SV-1 is in the status table; SV-0, 2..9, 11 are described as "planned" / "specified" in the text. Real state, checked on the VPS:
| item | spec says | actual |
|---|---|---|
| SV-0 budget sampler | planned (needs MS-5 sampler `deploy/relay-vps/sample.sh`) | `sample.sh` does not exist in deploy/relay-vps (ls); not running. Idle numbers above are one snapshot only. |
| SV-1 image lane | shipped 1.2.0 OFF | server side running and healthy (imglane container up 26 h, 70 MiB); app switch off. |
| SV-2 image lane on + coverage | planned | not done. Waits for Boss privacy line + HALL legal change. |
| SV-3 resize buckets | planned | not done. |
| SV-4 rwcache service | design done | not done. No `rwcache` container or profile on the VPS. |
| SV-5 URL mode + prewarm | after SV-4 | not done. |
| SV-6 home cache | parked | parked. |
| SV-7 native public lane | planned | not done. |
| SV-8 stable lane URLs (cookie) | planned | not done. |
| SV-9 network tuning | planned | DONE 2026-11-16: BBR, fq, 16 MiB buffers, notsent_lowat, mtu_probing, unbound prefetch/serve-expired (all present). Spec text is stale. Spec's 8 MB buffer rule was exceeded (16 MiB, harmless). `check.sh` printing the values: not verified. Before/after MS-4 run: not found. |
| SV-11 Cloudflare lane edge | specified, not approved | not done; needs SV-7 and SV-8 first plus Boss DNS step. |
Docs fix needed: update spec 04 status table and SV-9 to "done 2026-11-16".
Tier plan from the spec: Cardinal = shared cache + image shrink; Prime = + rewrite + prefetch; Executive = + media help.

## 4. Ideas NOT in spec 04 (EST = estimate)
Where it matters most: the user-visible cost is RTT (47 ms from here, school RTT unknown) times round trips per page, not the VPS CPU (idle) or the 300 Mbit/s uplink (unknown but the plan caps are 15-80 Mbit/s).
1. **Measure the real port speed and real cap first** (iperf3 to the VPS and a 100 MB download through WISP). Gain: no direct speed, but `TOTAL_UPLINK_MBPS=300` is a guess; if the port is 1 Gbit/s fair share is moot, if 100 Mbit/s it would bind at 4 Executives. Cost: 30 min, zero CPU. Highest value per effort.
2. **Raise per-plan caps / Executive cap when headroom exists.** Caps (15/30/80 Mbit/s) are the real limiter for a single member download, not the box (CPU 0.00-0.45%). EST gain: up to 2-5x for single big downloads on Cardinal/Prime. Cost: config only; trade-off is the 5 TB meter (Prime 100 GB/month, Cardinal 12 GB/week are the quota brakes already).
3. **Pre-warmed origin connection pool for popular hosts** on the VPS (open TCP, maybe TLS tickets, to steam/discord/google static hosts). Not possible for TLS since TLS ends in the browser. Raw TCP pre-connect only saves 1 RTT (VPS to origin, EST 1-20 ms, mostly tiny). EST gain: low (5-20 ms per new origin), cost: high complexity in a Rust relay. Skip.
4. **Relay-side happy-eyeballs/IPv6 or keep `resolve_ipv6=false`:** already off; Buffalo VPS may have no IPv6 anyway. EST gain 0. Skip.
5. **Pre-resolved DNS for top sites:** unbound already caches, prefetch and serve-expired on. EST gain: first-visit lookup 20-60 ms per new hostname (done once per TTL). Add a boot-time warm list of the official sites' hostnames (cheap, `unbound-control load_cache` or a dig loop). EST gain 20-60 ms on first-visit-of-day hostnames, cost 1 h, no CPU. Also consider `cache-min-ttl: 300` and `cache-max-negative-ttl` to cut short-TTL CDN lookups. EST gain small.
6. **Skip the gate-to-relay WebSocket hop by merging them:** the gate (Node) parses each WISP frame and re-sends to epoxy over a second WS. Merge gate logic into epoxy (needs a fork of AGPL code, hard) or let the gate talk to epoxy over a unix socket. EST gain: 5-15 percent CPU, no latency change. Cost: high. Only if CPU becomes the limiter (currently not).
7. **Relay language/runtime:** the relay is already Rust (epoxy-server). The gate hop is Node 24 + ws. Rewriting the gate's frame parser in Rust/native (or ws with `bufferutil` / `utf-8-validate` native addons, check they are installed in the image) is the cheap option. EST gain: 20-40 percent less gate CPU, cost 1-2 h for the addons; a Rust rewrite 2+ days, not worth it at current load.
8. **WISP v2 features:** server allows v2 but `extensions = []`. A v2 extension set could add `MOTD`/`password` (not speed) and, in the epoxy-tls fork, "UDP". Nothing in WISP v2 itself speeds TCP. The main real speed item is the WISP flow control: the continue-buffer size (default buffer window, the number of packets the client may send before waiting for CONTINUE). Check the epoxy `buffer_size` equivalent and libcurl.js's window; small windows throttle a high-RTT single stream to window/RTT. EST: if window is 128 packets of 64 KB max_message_size that is plenty (8 MB), so probably not the limiter; verify with a single-stream download test. Cost: 1 h test.
9. **Raise `max_message_size` (65536)** only if frames are fragmenting big reads; EST gain low (fewer frames, 2-5 percent CPU), risk: head-of-line and memory per stream.
10. **Socket keepalive / idle:** nginx `proxy_read_timeout` on `/wisp/` (check `site.conf.template`) and TCP keepalive to detect dead school Wi-Fi sockets; WS ping from the gate every 20-30 s keeps NAT/Wi-Fi states and detects half-open sockets sooner. EST gain: fewer stalls after Wi-Fi roam (user-visible "page hangs" cases), cost 1-2 h, tiny CPU.
11. **Compression of the WISP stream (permessage-deflate / brotli on the WS):** the payload is mostly TLS ciphertext (incompressible) because TLS ends in the browser. No gain; high CPU cost. Do NOT do this. Only plain-HTTP sites would compress, almost none left.
12. **HTTP/2 or HTTP/3 on the WebSocket hop:** WebSocket over HTTP/2 (RFC 8441) would let the browser reuse one TLS connection for the app host and the relay; here relay is a separate host (grey cloud), so reuse does not apply. QUIC/WebTransport would avoid TCP head-of-line blocking on lossy Wi-Fi (school), the biggest real-world win for lossy links, but WISP over WebTransport needs custom work in both libcurl.js and the relay. EST gain: noticeable only on lossy links (10-30 percent fewer stalls), cost: days, not in 2 GB box budget. Park.
13. **Turn on TLS 1.3 early data / session resumption / OCSP stapling at the nginx `tls` container** so a reconnecting member (token renewal every 5 min, Wi-Fi roam) pays 0-1 RTT instead of 2: connect 43-77 ms vs appconnect 110-146 ms in my curl test shows 2 RTT to ready (EST: ssl_session_tickets + `ssl_early_data` could save about 1 RTT, 45 ms from here). Cost: 30 min, config in `site.conf.template`; keep ssl_early_data off for non-idempotent paths (WS upgrade only is safe-ish; test first). Also check HTTP/2 vs 1.1 there (WS upgrade uses 1.1, fine).
14. **Avoid docker bridge + conntrack overhead for relay egress:** use `network_mode: host` or `--sysctl nf_conntrack` tuning for the relay (raises max, shortens timeouts) and `iptables -t raw NOTRACK` is not possible with NAT egress. EST gain 3-8 percent CPU, small latency gain; conntrack max 65536 is fine for now (24 sockets). Skip until load shows it.
15. **CPU pinning/priority:** relay `cpus: 1.5` is a quota (CFS throttle can add latency spikes under bursts, 100 ms periods). Using `cpu_shares` with no hard `cpus` cap for the relay (helpers lower shares) removes throttle stalls; the spec already says helpers should have lower shares. EST gain: removes p99 latency spikes at peak (not measured), cost 10 min config. Relay already has `pids_limit 512`, `mem_limit 1g`.
16. **Per-origin keep-alive pool inside the relay for plain-HTTP only** not applicable; TLS ends at browser. Skip.
17. **Anycast/second POP** (e.g. a second region VPS or Oracle free tier Chicago `oracle-cloud` skill region us-chicago-1, free ARM A1). EST gain: RTT home to Chicago is probably 15-25 ms vs 47 ms to Buffalo (EST, depends where the school is; MS-2 would show). Cost: free tier but a second relay to run, token routing, and Boss's no-spending rule is not violated (Always Free). This is the biggest RTT lever and is listed in memory as "relay on Oracle" context; it needs the app to choose the nearest relay (`lbPublicRoots` logic exists for public relays). High value if the school is in the Midwest; do a latency probe from the school device first.
18. **Server-side prefetch of the page's subresources** (SV-4/5/7 cover scripts, images, fonts; not covered: HTML subresource preload hints for the next navigation, DNS prefetch hint list sent to the VPS resolver). EST gain: 50-200 ms per navigation on cache-miss; cost 4+ h and privacy line needed. Low priority until SV-7 ships.
19. **Swap/RAM:** 1.2 GB buff/cache and 1.3 GB available, so RAM is not a limiter; image lane + rewrite stay under the budget. 14 days uptime, swap 6 MB. No action.

## Bottom line (EST)
Limiters in rough order: (1) round trips (47 ms RTT from here times TLS+WISP+origin handshakes, the VPS is far from home; location matters more than any tuning), (2) per-plan caps 15/30/80 Mbit/s, (3) libcurl.js WASM TLS on the Chromebook (not server side), (4) unknown real port speed. CPU, RAM and the 5 TB are not limiting (0.45% CPU, 1.3 GB free, 0.6% of the meter in 14 days). Best cheap server-side wins: measure port speed (1), TLS resumption/early data on the nginx tls container (13), WS ping keepalive (10), CPU shares instead of a hard 1.5 cap (15), a DNS warm list (5), a nearer second relay (17, biggest but biggest effort). SV items already done: SV-9 only; SV-1 server-side lane exists but is switched off client-side.

Not verified: live WISP version negotiated; nginx TLS version/ALPN; `check.sh` output; real iperf port speed; peak CPU (idle snapshot only).
