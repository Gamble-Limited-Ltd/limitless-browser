#!/usr/bin/env node
// "x native" table (spec 01 MS-1, MS-6): Limitless median / native median per site, phase and metric.
//   node scripts/x-native.mjs <limitless.json> <native.json>   (speed.spec.js outputs; native = LB_NATIVE=1 run)
// Fixture sites are skipped. A native entry with `blocked: true` (the site challenged the native load) has no ratio.
import fs from 'node:fs';

export function xNative(lim, nat) {
  const rows = [];
  for (const [site, L] of Object.entries(lim.sites || {})) {
    if (L.fixture) continue;
    const N = nat.sites?.[site];
    for (const phase of ['cold', 'warm']) for (const metric of ['shown', 'load']) {
      const a = L[phase]?.[metric]?.median ?? null;
      const b = N?.[phase]?.[metric]?.median ?? null;
      let note = '', ratio = null;
      if (!N) note = 'no native run';
      else if (N.blocked) note = 'native blocked';
      else if (typeof a !== 'number' || typeof b !== 'number' || b === 0) note = 'n/a';
      else ratio = a / b;
      rows.push({ site, phase, metric, lim: a, nat: b, ratio, note });
    }
  }
  return rows;
}

export function toMarkdown(rows) {
  const out = ['| site | phase | metric | Limitless ms | native ms | x native |', '|---|---|---|---|---|---|'];
  for (const r of rows) out.push(`| ${r.site} | ${r.phase} | ${r.metric} | ${r.lim ?? '-'} | ${r.nat ?? '-'} | ${r.ratio != null ? r.ratio.toFixed(2) + 'x' : r.note} |`);
  return out.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [lp, np] = process.argv.slice(2);
  if (!lp || !np) { console.error('usage: x-native.mjs <limitless.json> <native.json>'); process.exit(2); }
  const rows = xNative(JSON.parse(fs.readFileSync(lp, 'utf8')), JSON.parse(fs.readFileSync(np, 'utf8')));
  const md = toMarkdown(rows);
  const out = np.replace(/\.json$/, '') + '-x-native.md';
  fs.writeFileSync(out, md);
  console.log(md + `written ${out}`);
}
