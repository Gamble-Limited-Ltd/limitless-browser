// BF-10: writes <out>/fixes/fixes.json = { v, entries, gameHosts, sites } from fixes/*.json, game-hosts.json and the BC-9 list.
// Usage: node scripts/build-fixes.mjs <out-dir> [src-dir]. Fails the build on an entry the app would ignore.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build as siteStatus } from './build-site-status.mjs';

export function loadFixes(src) {
  const c = { window: {}, location: { protocol: 'https:' }, module: undefined };
  vm.runInNewContext(fs.readFileSync(path.join(src, 'app/fixes.js'), 'utf8'), c);
  return c.window.LB_fixes;
}

export function build(src) {
  const fx = loadFixes(src), dir = path.join(src, 'fixes'), entries = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const e of Array.isArray(j) ? j : [j]) {
      if (!e || typeof e.host !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e.host)) throw new Error(f + ': bad host');
      if (fx.clean(e).unknown) throw new Error(f + ': entry for ' + e.host + ' has css, a flag or a scriptlet the app would ignore');
      entries.push(e);
    }
  }
  let gameHosts = [], md = '';
  try { gameHosts = JSON.parse(fs.readFileSync(path.join(src, 'game-hosts.json'), 'utf8')).hosts || []; } catch (_) { /* none */ }
  try { md = fs.readFileSync(path.join(src, 'docs/1.3/BOTCHECK-SITES.md'), 'utf8'); } catch (_) { /* seeds only */ }
  return { v: 1, entries, gameHosts, sites: siteStatus(md) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2], src = process.argv[3] || path.resolve(path.dirname(process.argv[1]), '..');
  if (!out) { console.error('usage: build-fixes.mjs <out-dir> [src-dir]'); process.exit(2); }
  const p = build(src);
  fs.mkdirSync(path.join(out, 'fixes'), { recursive: true });
  fs.writeFileSync(path.join(out, 'fixes/fixes.json'), JSON.stringify(p) + '\n');
  console.log('build-fixes: ' + p.entries.length + ' entries, ' + p.gameHosts.length + ' game hosts, ' + p.sites.length + ' sites');
}
