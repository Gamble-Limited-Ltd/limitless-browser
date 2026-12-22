// BC-9: writes sites-status.json ([{site, status, reason}], never `works`) from docs/1.3/BOTCHECK-SITES.md (optional) plus a small seed list.
// Usage: node scripts/build-site-status.mjs <out-dir> [src-dir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REASONS = {
  'human-check': 'This site usually asks you to prove you are a person',
  'slow': 'This site can load slowly in Limitless',
  'cannot-work-here': 'This site does not work in Limitless',
};
// Hand-kept cases. accounts.google.com is the one non-registrable entry: google.com itself works.
export const SEED = [
  { site: 'accounts.google.com', status: 'cannot-work-here', reason: 'Google sign-in does not work in Limitless' },
  { site: 'youtube.com', status: 'cannot-work-here', reason: 'YouTube is not available in Limitless' },
  { site: 'youtu.be', status: 'cannot-work-here', reason: 'YouTube is not available in Limitless' },
  { site: 'tumblr.com', status: 'human-check', reason: 'Tumblr checks our server before it loads and may not open here' },
  { site: 'fortnite.com', status: 'human-check', reason: 'Fortnite checks that you are a person before it loads and may not open here' },
];

// shortcut: registrable domain by a short ccSLD rule, not the public suffix list; upgrade when a listed site sits under an odd suffix.
export function registrable(s) {
  const h = String(s || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#:].*$/, '').replace(/\.$/, '');
  const p = h.split('.').filter(Boolean);
  if (p.length < 2) return '';
  const n = p.length >= 3 && p[p.length - 1].length === 2 && /^(co|com|org|net|gov|ac|edu)$/.test(p[p.length - 2]) ? 3 : 2;
  return p.slice(-n).join('.');
}

export function statusOf(kind, action) {
  const k = String(kind || '').trim().toLowerCase().replace(/[`*]/g, '');
  if (!k || /^(-|none|n\/a|ok|works|pass)$/.test(k)) return 'works';
  if (/slow/.test(k)) return 'slow';
  if (/blocked|refus|cannot|never/.test(k)) return 'cannot-work-here';
  return /^(no|n|false)\b/i.test(String(action || '').trim()) ? 'cannot-work-here' : 'human-check';
}

export function parseTable(md) {
  const out = [];
  let cols = null;
  for (const line of String(md || '').split('\n')) {
    if (!/^\s*\|/.test(line)) { cols = null; continue; }
    const c = line.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
    if (c.every((x) => /^:?-{2,}:?$/.test(x))) continue;
    if (!cols) { cols = c.map((x) => x.toLowerCase()); continue; }
    const ix = (re) => cols.findIndex((x) => re.test(x));
    const iS = ix(/^site/), iK = ix(/^kind/), iA = ix(/human action/);
    if (iS < 0 || iK < 0) continue;
    const site = registrable(c[iS].replace(/[`*]/g, ''));
    const status = statusOf(c[iK], iA >= 0 ? c[iA] : '');
    if (site && status !== 'works') out.push({ site, status, reason: REASONS[status] });
  }
  return out;
}

export function build(md) {
  const seen = new Set(SEED.map((x) => x.site)), rows = SEED.slice();
  for (const r of parseTable(md)) if (!seen.has(r.site)) { seen.add(r.site); rows.push(r); }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2], src = process.argv[3] || path.resolve(path.dirname(process.argv[1]), '..');
  if (!out) { console.error('usage: build-site-status.mjs <out-dir> [src-dir]'); process.exit(2); }
  let md = '';
  try { md = fs.readFileSync(path.join(src, 'docs/1.3/BOTCHECK-SITES.md'), 'utf8'); } catch (_) { /* no table yet: seeds only */ }
  const rows = build(md);
  fs.writeFileSync(path.join(out, 'sites-status.json'), JSON.stringify(rows) + '\n');
  console.log('build-site-status: ' + rows.length + ' sites');
}
