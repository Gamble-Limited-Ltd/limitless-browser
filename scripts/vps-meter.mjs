#!/usr/bin/env node
// MS-4 meter and time window for the real-VPS lane (scripts/vps-lane.sh). Pure functions take an injected clock and file path.
//   node scripts/vps-meter.mjs window|check|add <bytes>   (file: LB_VPS_METER or ~/.local/state/limitless-tests/vps-gb.json)
// File shape: { month: "2026-12", bytes: n } (America/Chicago calendar month; a new month starts at 0).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const START_LIMIT = 45e9; // refuse to start above this
export const STOP_LIMIT = 50e9; // the run stops itself here
export const DEFAULT_FILE = path.join(os.homedir(), '.local/state/limitless-tests/vps-gb.json');
const TZ = 'America/Chicago';

const parts = (now) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((p) => [p.type, p.value]));
export const monthKey = (now) => { const p = parts(now); return `${p.year}-${p.month}`; };
/** True from 22:00 to 05:59 Chicago. */
export const inWindow = (now) => { const h = Number(parts(now).hour); return h >= 22 || h < 6; };

export function readMeter(file, now = new Date()) {
  let m = null;
  try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
  const key = monthKey(now);
  return m && m.month === key && Number.isFinite(m.bytes) ? m : { month: key, bytes: 0 };
}

export function addBytes(file, bytes, now = new Date()) {
  const m = readMeter(file, now);
  m.bytes += Math.max(0, Math.round(bytes));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(m));
  return m;
}

/** { ok, used, remaining } where remaining = bytes the run may still use before STOP_LIMIT. */
export function canStart(file, now = new Date()) {
  const { bytes } = readMeter(file, now);
  return { ok: bytes < START_LIMIT, used: bytes, remaining: Math.max(0, STOP_LIMIT - bytes) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.env.LB_VPS_METER || DEFAULT_FILE;
  const [cmd, arg] = process.argv.slice(2);
  const gb = (b) => (b / 1e9).toFixed(2);
  if (cmd === 'window') process.exit(inWindow(new Date()) ? 0 : 1);
  else if (cmd === 'check') {
    const c = canStart(file);
    console.log(c.ok ? String(c.remaining) : `meter: ${gb(c.used)} GB used this month (limit to start ${gb(START_LIMIT)} GB)`);
    process.exit(c.ok ? 0 : 1);
  } else if (cmd === 'add') { const m = addBytes(file, Number(arg) || 0); console.log(`meter: ${gb(m.bytes)} GB used in ${m.month}`); }
  else { console.error('usage: vps-meter.mjs window|check|add <bytes>'); process.exit(2); }
}
