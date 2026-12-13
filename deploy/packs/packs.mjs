// SP-3 nightly site packs (home server). Pulls the SP-1 list from the VPS, does the SP-2 work here (public files fetched from the home line,
// rewritten with this repo's rewriter, same rwVer as the VPS), and PUTs the finished text to rwcache /rw/pack with the owner token.
// Usage: node deploy/packs/packs.mjs [--dry-run] [--max N]. Env file ~/.config/limitless/packs.env: PACKS_TOKEN, PACKS_URL (relay https origin), PACKS_SSH (limitless-relay).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepDomain } from '../rwcache/prep.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REMOTE_CMD = 'd=/var/lib/limitless-popular; cat "$d/$(ls "$d" | grep -E "^[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json$" | sort | tail -1)"';

export const pauseReason = ({ home = os.homedir(), locked = () => { try { execFileSync('flock', ['-n', '/tmp/limitless-rehearsal.lock', 'true'], { stdio: 'ignore' }); return false; } catch (e) { return e.status === 1; } } } = {}) =>
  fs.existsSync(path.join(home, '.gll-prebuild.pause')) ? 'prebuild.pause' : locked() ? 'rehearsal.lock' : null;

export const pullPopular = (ssh) => JSON.parse(execFileSync('ssh', ['-o', 'BatchMode=yes', ssh, REMOTE_CMD], { encoding: 'utf8', maxBuffer: 1 << 20 }));

export async function runPacks({ env, rw, dry = false, max = 200, fetchFn = fetch, pull = () => pullPopular(env.PACKS_SSH || 'limitless-relay'), pause = () => pauseReason(), log = console.log }) {
  const stats = { domains: 0 }, base = (env.PACKS_URL || '').replace(/\/$/, ''), auth = { Authorization: `Bearer ${env.PACKS_TOKEN || ''}` };
  if (!dry && (!base || !env.PACKS_TOKEN)) { log('packs: PACKS_URL or PACKS_TOKEN missing'); return { ...stats, aborted: 'config' }; }
  const ver = dry && !base ? rw.rwVer : (await (await fetchFn(`${base}/rw/ver`)).json()).rwVer;
  if (ver !== rw.rwVer) { log('packs: rwVer differs from the server, stopping (deploy the same build)'); return { ...stats, aborted: 'ver' }; }
  const list = pull().sort((a, b) => b.count - a.count).map((x) => x.domain).slice(0, max);
  const q = (sha) => `${base}/rw/pack?sha=${sha}&ver=${ver}&imp=1`;
  const sink = {
    has: async (sha) => !dry && (await fetchFn(q(sha), { headers: auth })).status === 204,
    add: async (sha, text) => {
      if (dry) { stats.would_rewrite = (stats.would_rewrite || 0) + 1; return; }
      const out = rw.rewriteTok(text, true);
      const r = await fetchFn(q(sha), { method: 'PUT', headers: { ...auth, 'Content-Encoding': 'gzip' }, body: zlib.gzipSync(out) });
      if (r.status !== 204) throw new Error('put ' + r.status);
    },
  };
  for (const d of list) {
    const why = pause(); if (why) { log(`packs: paused (${why}) after ${stats.domains} domains`); stats.aborted = why; break; }
    await prepDomain(d, { fetchFn, sink, stats }); stats.domains++;
  }
  log(JSON.stringify({ packs: stats }));
  return stats;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), env = { ...process.env };
  const envFile = path.join(os.homedir(), '.config/limitless/packs.env');
  if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split('\n')) { const m = /^\s*([A-Z_]+)=(.*)$/.exec(l); if (m) env[m[1]] ??= m[2].replace(/^["']|["']$/g, ''); }
  const { loadRewriter } = await import(pathToFileURL(path.resolve(HERE, '../../scripts/rw-node.mjs')).href);
  const mi = argv.indexOf('--max');
  const s = await runPacks({ env, rw: loadRewriter(path.resolve(HERE, '../..')), dry: argv.includes('--dry-run'), max: mi >= 0 ? +argv[mi + 1] : 200 });
  process.exit(s.aborted === 'config' || s.aborted === 'ver' ? 1 : 0);
}
