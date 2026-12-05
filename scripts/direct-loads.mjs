#!/usr/bin/env node
// TL-5 direct-load table (spec 05): per site, what the lockdown CSP blocked (needed = host not on the blocklist, junk = on it),
// direct loads without lockdown, blob fallbacks of the lane (only when the run recorded `blobFallback`).
//   node scripts/direct-loads.mjs <sites-<sha>.json> [--write]   (sites.spec.js merged output; --write appends rows to docs/1.3/DIRECT-LOADS.md)
// sites-merge.mjs also writes the table into test-results/sites-<sha>/SUMMARY.md. Blocklist: newest vendor/blocklist/*/hosts.txt (the app's own).
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');

export function loadBlocklist() {
  const base = path.join(root, 'vendor', 'blocklist');
  const dir = fs.readdirSync(base).filter((d) => /^\d{4}-/.test(d)).sort().pop();
  const set = new Set();
  for (const l of fs.readFileSync(path.join(base, dir, 'hosts.txt'), 'utf8').split('\n')) { const h = l.trim().toLowerCase(); if (h && h[0] !== '#') set.add(h); }
  return set;
}

// shortcut: exact host or a parent domain match; the app hashes hosts the same way, wildcard rules are not in the list.
export function isBlocklisted(host, set) {
  const p = host.toLowerCase().split('.');
  for (let i = 0; i < p.length - 1; i++) if (set.has(p.slice(i).join('.'))) return true;
  return false;
}

export function siteRow(site, rec, blocklist, date) {
  const csp = rec.cspBlocked;
  let needed = null, junk = null;
  if (csp) {
    needed = 0; junk = 0;
    for (const [h, n] of Object.entries(csp)) { if (isBlocklisted(h, blocklist)) junk += n; else needed += n; }
  }
  const ds = (rec.runs || []).map((r) => r.direct && r.direct.n).filter((n) => typeof n === 'number');
  const fb = (rec.runs || []).map((r) => r.blobFallback).filter((n) => typeof n === 'number');
  return { site, needed, junk, direct: ds.length ? Math.max(...ds) : null, fallback: fb.length ? Math.max(...fb) : null, date };
}

export function rowsFor(sitesJson, blocklist, date) {
  return Object.entries(sitesJson.sites).map(([n, rec]) => siteRow(n, rec, blocklist, date));
}

const cell = (v) => (v == null ? '-' : v);
export function toTable(rows, header = true) {
  const out = header ? ['| site | blocked needed | blocked junk | direct | fallback | date |', '|---|---|---|---|---|---|'] : [];
  for (const r of rows) out.push(`| ${r.site} | ${cell(r.needed)} | ${cell(r.junk)} | ${cell(r.direct)} | ${cell(r.fallback)} | ${r.date} |`);
  return out.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [f, flag] = process.argv.slice(2);
  if (!f) { console.error('usage: direct-loads.mjs <sites-<sha>.json> [--write]'); process.exit(2); }
  const rows = rowsFor(JSON.parse(fs.readFileSync(f, 'utf8')), loadBlocklist(), new Date().toISOString().slice(0, 10));
  if (flag === '--write') {
    const doc = path.join(root, 'docs', '1.3', 'DIRECT-LOADS.md');
    const fresh = !fs.existsSync(doc);
    if (fresh) fs.writeFileSync(doc, '# Direct-load table (TL-5)\n\nRows from `scripts/direct-loads.mjs`. "needed" = blocked host not on the blocklist; "-" = not measured in that run.\n\n');
    fs.appendFileSync(doc, toTable(rows, fresh));
    console.log(`appended ${rows.length} rows to ${doc}`);
  } else console.log(toTable(rows));
}
