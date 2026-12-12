#!/usr/bin/env node
// BC-7: docs/1.3/BOTCHECK-SITES.md from sites runs (scripts/sites-merge.mjs output, runs carry `challenge` and `vantage`; TS-7).
// Usage: node scripts/botcheck-table.mjs home=sites-<sha>.json [vps=sites-<sha>.json] [after=challenge-<sha>.json] [date=YYYY-MM-DD] > docs/1.3/BOTCHECK-SITES.md
// `after` (optional) is {"<site>": "yes"|"no"} from BC-4; without it the column says "not measured".
import fs from 'fs';

const cell = (runs) => {
  if (!runs) return 'not run';
  const c = runs.filter((r) => !r.skipped && r.challenge && r.challenge !== 'none');
  const n = runs.filter((r) => !r.skipped).length;
  if (!c.length) return 'none';
  const kinds = [...new Set(c.map((r) => r.challenge))].join('/');
  return `${kinds} (${c.length} of ${n})`;
};
const rate = (data) => {
  if (!data) return null;
  const all = Object.values(data.sites).flatMap((s) => s.runs.filter((r) => !r.skipped));
  const c = all.filter((r) => r.challenge && r.challenge !== 'none').length;
  return { c, n: all.length, per100: all.length ? +(100 * c / all.length).toFixed(1) : 0 };
};

export function toMarkdown({ home, vps, after = {}, date }) {
  const names = [...new Set([...Object.keys(home?.sites || {}), ...Object.keys(vps?.sites || {})])].sort();
  const out = ['# Bot checks per site and vantage', '',
    `Made by \`scripts/botcheck-table.mjs\` from the sites suite (BC-7). Date ${date}. Detection only: nothing here clicks or solves a check.`, '',
    '| Site | Home | VPS | Kind | Works after one human action | Date |', '|---|---|---|---|---|---|'];
  for (const n of names) {
    const h = home?.sites[n], v = vps?.sites[n];
    const kind = [...new Set([...(h?.runs || []), ...(v?.runs || [])].map((r) => r.challenge).filter((k) => k && k !== 'none'))].join('/') || '-';
    let host = n; try { host = new URL((h || v).url).hostname.replace(/^www\./, ''); } catch (_) {}   // BC-9 matches by web address
    out.push(`| ${host} | ${cell(h?.runs)} | ${cell(v?.runs)} | ${kind} | ${after[n] || 'not measured'} | ${date} |`);
  }
  out.push('');
  for (const [label, d] of [['Home (rehearsal)', home], ['VPS', vps]]) {
    const r = rate(d);
    out.push(r ? `${label}: challenges per 100 loads: ${r.per100} (${r.c} of ${r.n})` : `${label}: challenges per 100 loads: not run`, '');
  }
  return out.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = Object.fromEntries(process.argv.slice(2).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]));
  const j = (f) => (f ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
  process.stdout.write(toMarkdown({ home: j(a.home), vps: j(a.vps), after: j(a.after) || {}, date: a.date || new Date().toISOString().slice(0, 10) }));
}
