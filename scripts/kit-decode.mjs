#!/usr/bin/env node
// Decodes a Chromebook kit result code (LBK1.<base64url JSON>, made by the bench page) into readable rows.
//   node scripts/kit-decode.mjs <code>
import { pathToFileURL } from 'node:url';

const STAGE = { l: 'load', s: 'shown', d: 'dom', f: 'first bytes only', t: 'started', n: 'none', '?': '?' };
const v = (x) => (x == null ? '-' : x);
const sec = (x) => (typeof x === 'number' ? (x / 1000).toFixed(1) + 's' : '-');

export function decode(code) {
  const m = /^LBK1\.([A-Za-z0-9_-]+)$/.exec(String(code).trim());
  if (!m) throw new Error('not an LBK1 code');
  return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
}

export function rows(o) {
  const out = [`Build ${o.b} v${o.n} | ${o.m === 'q' ? 'quick' : 'full'}${o.x ? ' (stopped)' : ''} | device GB ${v(o.d)} | cores ${v(o.c)}`];
  for (const r of o.r || []) {
    out.push(`${r[0]} | curlWorker ${r[1] ? 'on' : 'off'} | cold ${STAGE[r[2]]} shown ${sec(r[3])} load ${sec(r[4])}` +
      (r.length > 5 ? ` | warm ${STAGE[r[5]]} shown ${sec(r[6])} load ${sec(r[7])} | native first bytes ${v(r[8])} ms` : ''));
  }
  if (o.mem) out.push(`Memory: ${v(o.mem[0])} tabs | heap ${v(o.mem[1])} MB | ua ${v(o.mem[2])} MB | awake ${v(o.mem[3])} sleeping ${v(o.mem[4])}`);
  (o.g || []).forEach((x, i) => { if (x) out.push(`Game mode ${i ? 'on' : 'off'}: fps ${x[0]} | over 50 ms ${x[1]}% | longest ${x[2]} ms | frames ${x[3]} | engaged ${x[4]}`); });
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { console.log(rows(decode(process.argv[2])).join('\n')); } catch (e) { console.error(e.message); process.exit(1); }
}
