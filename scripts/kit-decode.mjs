#!/usr/bin/env node
// Decodes a Chromebook kit result code (LBK1.<base64url JSON>, made by the bench page) into readable rows.
//   node scripts/kit-decode.mjs <code>
import { pathToFileURL } from 'node:url';

const STAGE = { l: 'load', s: 'shown', d: 'dom', f: 'first bytes only', t: 'started', n: 'none', e: 'error card', c: 'check page', q: 'check page?', '?': '?' };
const v = (x) => (x == null ? '-' : x);
const sec = (x) => (typeof x === 'number' ? (x / 1000).toFixed(1) + 's' : '-');
const MODE = { q: 'quick', c: '1 minute check', g: 'games only', h: 'check only' };
const load = (stage, shown, done) => (stage === 'c' || stage === 'q' ? `${STAGE[stage]}, not timed` : stage === 'e' ? `error card ${v(shown)}` : `${STAGE[stage]} shown ${sec(shown)} load ${sec(done)}`);

export function decode(code) {
  const m = /^LBK1\.([A-Za-z0-9_-]+)$/.exec(String(code).trim());
  if (!m) throw new Error('not an LBK1 code');
  return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
}

export function rows(o) {
  const out = [`Build ${o.b} v${o.n} | ${MODE[o.m] || 'full'}${o.x ? ' (stopped)' : ''}${o.e ? ' (stopped early: no first bytes)' : ''} | device GB ${v(o.d)} | cores ${v(o.c)}`];
  if (o.s) out.push(`Self-check: fetch ${v(o.s[0])} ms | ${o.s[1] ? 'own relay' : 'not our relay'} | curl fetches ${v(o.s[2])} open ${v(o.s[3])} | IndexedDB open ${v(o.s[4])} ms write/read ${v(o.s[5])} ms | storage ${v(o.s[6])} of ${v(o.s[7])} MB`);
  for (const [i, r] of (o.r || []).entries()) {
    const turn = { 1: ' 1st', 2: ' 2nd' }[o.t?.[i]] || '';
    out.push(`${r[0]} | ${o.w || 'curlWorker'} ${r[1] ? 'on' : 'off'}${turn} | cold ${load(r[2], r[3], r[4])}` +
      (r.length > 5 ? ` | warm ${load(r[5], r[6], r[7])} | native first bytes ${v(r[8])} ms` : ''));
  }
  if (o.mem) out.push(`Memory: ${v(o.mem[0])} tabs | heap ${v(o.mem[1])} MB | ua ${v(o.mem[2])} MB | awake ${v(o.mem[3])} sleeping ${v(o.mem[4])}`);
  (o.g || []).forEach((x, i) => { if (x) out.push(`Game mode ${i ? 'on' : 'off'}: fps ${x[0]} | over 50 ms ${x[1]}% | longest ${x[2]} ms | frames ${x[3]} | engaged ${x[4]}`); });
  if (o.h) {
    const [tried, skipped, host, passed, normal, clearance, reload] = o.h;
    const yn = (x) => (x == null ? '-' : x ? 'yes' : 'no');
    out.push(host == null ? `Human check: none shown on ${tried} site(s)${skipped ? ' (skipped)' : ''}`
      : `Human check ${host}: seen | passed ${yn(passed)} | normal page after ${yn(normal)} | cf_clearance ${yn(clearance)} | reload straight through ${yn(reload)}`);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { console.log(rows(decode(process.argv[2])).join('\n')); } catch (e) { console.error(e.message); process.exit(1); }
}
