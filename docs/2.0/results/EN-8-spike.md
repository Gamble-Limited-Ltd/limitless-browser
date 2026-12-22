# EN-8 spike: slimmer VPS path (2026-12-21)

**Verdict: PASS on CPU, fail on latency. The line is "either", so option A is worth building.**

## Method
- This VM, loopback, no TLS or nginx. Real epoxy-server (`limitless-relay:rehearsal`, config opened for loopback),
  gate in relay mode in its own process, TCP source/echo origin. Ports 8620 to 8626, all stopped after.
- CPU: gate process CPU time; epoxy from cgroup `cpu.stat`. 5 runs, mode order alternated, median (min to max).
- Modes: direct to epoxy, gate today (`WISP_LEAN=0`), lean (`WISP_LEAN=1`), raw TCP pipe (floor for any Node hop).
- Own harness instead of `relay-loadtest` and the MS-5 sampler: those need the compose stack and sample CPU percent.
- Loads: bulk 400 MB, 1 stream; 32 streams of 200 byte ping-pong; 20 members x 20 MB. Frames from epoxy are 8 KB.

## Gate CPU ms per MB (the hop; direct is 0)
| Load | Today | Lean | TCP floor | Lean vs today |
|---|---|---|---|---|
| Bulk | 12.4 (11.8-13.5) | 4.8 (4.2-5.1) | 4.0 | -61% |
| Small frames | 431 (430-513) | 206 (191-223) | 218 | -52% |
| 20 members | 11.3 (11.1-30.2) | 4.0 (3.7-4.3) | 3.0 | -65% |
| Single 100 byte ping-pong | 2169 (2022-2480) | 2048 (1787-2226) | 1446 | -6% |
| 20 members, 1.4 KB ping-pong | 111 (100-136) | 94 (88-105) | 59 | -15% |

Gate plus epoxy together: bulk 14.5 to 7.8 (-46%), small frames 873 to 556 (-36%), 20 members 13.8 to 6.4 (-54%).

## Added round trip, ms (p50 minus direct p50)
| Load | Direct p50 | Today adds | Lean adds | TCP floor adds |
|---|---|---|---|---|
| 1 stream idle | 0.40 | +0.37 | +0.35 | +0.28 |
| 32 small streams | 2.19 | +2.6 | +0.0 | +0.4 |
| 20 members | 2.38 | +3.0 | +2.2 | +0.6 |

No load gets 5 ms back: today's whole hop adds at most about 3 ms here.

## Option B ceiling (not built)
B can save at most the whole "Today" hop: about 12 CPU ms per MB in bulk, 431 on small frames, 0.4 to 3 ms round trip.
Over lean A, the extra is at most 4.8 (bulk), 206 (small), 4.0 (20 members) ms per MB, and the relay would then
spend some of that on its own token check and metering. Not worth an AGPL epoxy fork on these numbers.

## What the prototype does
`src/lean.ts` sits on the raw socket, finds WebSocket frame edges and writes whole DATA frames of checked streams to
the other socket unchanged (client masking kept). CONNECT, CLOSE, control, fragmented and video-paced frames go
through `ws` and today's code. Skipping only the Wisp parse would have saved nothing: the cost is in `ws`.
Tests (`src/tests/wisp-lean.test.ts`, both switch values): bytes and order, byte metering, frames cut at every byte,
fragmented messages, kill within 2 s mid-stream, daily cap, bandwidth cap, fair share, slow reader backpressure.
The full suite also passed with lean on by default, apart from the first version of the new fair share test (test
timing, failed the same with lean off).

## Recommendation
Build option A behind `WISP_LEAN`, default 0. Skip option B.

## Left for production
- It relies on `ws` internals (`_socket`, its data listener): pin `ws` and add a test that fails if they move.
- Fuzz the frame splitter; review. Known gap: a whole DATA frame sent inside an unfinished fragmented message is
  forwarded (still metered) where `ws` would have closed the socket.
- Repeat on the real VPS (22:00 to 06:00, inside 50 GB) with TLS and nginx, on real traffic frame sizes.
- Set the env in the VPS compose; DECISIONS, FEATURES and repo notes in the same commit.
- Gains are smallest for sparse tiny messages, where socket wake-ups dominate.

Code: limitless-gate branch `item/112-lean-spike` (not merged). Build decision: Boss.
