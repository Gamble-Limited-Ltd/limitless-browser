#!/usr/bin/env node
// TS-11: find the first commit that makes a speed row fail.
//   node scripts/bisect.mjs <good> <bad> --row <speed row> [--dry-run]     (wrapper: scripts/bisect.sh)
// Probes commits between good (exclusive) and bad with `scripts/gate.sh <commit> --base <good> --steps speed --speed`, with
// LB_SPEED_ONLY=<row>; exit 0 = row fine, anything else = bad. Never runs the rehearsal directly.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bisect, maxProbes } from './lib/bisect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = process.argv.slice(2);
const flag = (n) => { const i = a.indexOf(n); if (i < 0) return null; a.splice(i, 1); return true; };
const dry = flag('--dry-run');
const ri = a.indexOf('--row');
const row = ri >= 0 ? a.splice(ri, 2)[1] : null;
const [good, bad] = a;
if (!good || !bad || !row) { console.error('usage: bisect.sh <good> <bad> --row <speed row> [--dry-run]'); process.exit(2); }

const git = (...x) => spawnSync('git', ['-C', ROOT, ...x], { encoding: 'utf8' });
const list = git('rev-list', '--reverse', '--first-parent', `${good}..${bad}`);
if (list.status) { console.error(`bisect: bad refs (${list.stderr.trim()})`); process.exit(2); }
const commits = list.stdout.split('\n').filter(Boolean).map((c) => c.slice(0, 7));
if (!commits.length) { console.error('bisect: no commits between good and bad'); process.exit(2); }

const cmd = (c) => `LB_SPEED_ONLY=${row} scripts/gate.sh ${c} --base ${good} --steps speed --speed`;
console.log(`bisect: ${commits.length} commits (${good}..${bad}), row ${row}, at most ${maxProbes(commits.length)} gate runs`);
if (dry) { console.log(`bisect: dry run; first probe: ${cmd(commits[(commits.length - 1) >> 1])}`); process.exit(0); }

const isBad = (c) => {
  console.log(`bisect: probing ${c}`);
  return spawnSync(path.join(ROOT, 'scripts/gate.sh'), [c, '--base', good, '--steps', 'speed', '--speed'], { stdio: 'inherit', env: { ...process.env, LB_SPEED_ONLY: row } }).status !== 0;
};
const { culprit, probed } = await bisect(commits, isBad);
console.log(`bisect: first slow commit for row ${row}: ${culprit} (probed ${probed.join(', ') || 'none'})`);
console.log(git('log', '-1', '--format=%h %s', culprit).stdout.trim());
