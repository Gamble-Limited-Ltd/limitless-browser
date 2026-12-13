// SP-2 prep job: walks the SP-1 popular list, lists each home page's public assets, puts big rewritten scripts into rwcache.
// Public files only (rules in docs/2.0/specs/11-speed-2.md section 0): no cookies, no Set-Cookie, not private/no-store, Vary only Accept-Encoding.
// No URLs or domains are logged: counters only. Also imported by deploy/packs (SP-3) for the lister and the public fetch.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const MIN_BIG = 64 * 1024, MAX_ASSET = 4 * 1024 * 1024;
const DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i; // names only: no IP literals, no single labels
const sha256hex = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function prepConfigFromEnv(env = process.env) {
  return {
    on: env.PREP_ON === '1', maxDomains: +(env.PREP_MAX_DOMAINS || 200), top: 50, everyMs: +(env.PREP_EVERY_MS || 60000),
    popularDir: env.PREP_POPULAR_DIR || '/popular', // SP-1 writes <YYYY-MM-DD>.json = [{domain, count}] here
    warmFile: env.PREP_WARM_FILE || '/popular/warm.json', // SP-4 hook: JSON array of domains, read when a batch starts, appended after the popular list
    pubBase: env.PREP_PUB_BASE || '', pubTokenFile: env.PREP_PUB_TOKEN_FILE || '', // optional /p/ warm: GET <pubBase>/<token>/<url>; empty = skipped
    cpuMax: +(env.PREP_CPU_MAX || 0.5),
  };
}

// ---- asset lister: scripts (src), styles (stylesheet), fonts (preload as=font, url() of font files in inline <style>)
const attrs = (tag) => { const o = {}; for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) o[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4]; return o; };
export function listAssets(html, baseUrl) {
  const out = { scripts: new Set(), styles: new Set(), fonts: new Set() };
  const add = (set, ref) => { try { const u = new URL(ref.replaceAll('&amp;', '&'), baseUrl); if (/^https?:$/.test(u.protocol)) { u.hash = ''; set.add(u.href); } } catch {} };
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) { const a = attrs(m[0]); if (a.src && !/json|template/i.test(a.type || '')) add(out.scripts, a.src); }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]), rel = (a.rel || '').toLowerCase();
    if (!a.href) continue;
    if (/\bstylesheet\b/.test(rel)) add(out.styles, a.href);
    else if (/\bmodulepreload\b/.test(rel)) add(out.scripts, a.href);
    else if (/\bpreload\b/.test(rel)) add({ script: out.scripts, style: out.styles, font: out.fonts }[(a.as || '').toLowerCase()] || new Set(), a.href);
  }
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi))
    for (const u of m[1].matchAll(/url\(\s*["']?([^"')]+\.(?:woff2?|ttf|otf)(?:\?[^"')]*)?)["']?\s*\)/gi)) add(out.fonts, u[1]);
  return { scripts: [...out.scripts], styles: [...out.styles], fonts: [...out.fonts] };
}

// ---- public fetch: null when the file is not public (rule 1) or too big. Redirects are followed; the final response is checked.
export async function fetchPublic(url, fetchFn = fetch, { text = false } = {}) {
  let r;
  try { r = await fetchFn(url, { redirect: 'follow', credentials: 'omit', headers: { 'user-agent': 'Mozilla/5.0 (X11; CrOS x86_64) LimitlessPrep', accept: '*/*' }, signal: AbortSignal.timeout(20000) }); } catch { return { skip: 'net' }; }
  if (r.status === 403 || r.status === 429 || r.status === 503 || r.headers.get('cf-mitigated')) { r.body?.cancel?.(); return { skip: 'check' }; }
  const cc = r.headers.get('cache-control') || '', vary = (r.headers.get('vary') || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (r.status !== 200 || r.headers.get('set-cookie') || /\b(private|no-store)\b/i.test(cc) || vary.some((v) => v !== 'accept-encoding')) { r.body?.cancel?.(); return { skip: 'notpublic' }; }
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_ASSET) return { skip: 'big' };
  return { buf, finalUrl: r.url || url };
}

// ---- one domain: list, fetch, hand big scripts to sink.add. sink = { has(sha) -> bool|Promise, add(sha, text) -> Promise, warm?(url) }
export async function prepDomain(domain, { fetchFn = fetch, sink, stats = {} }) {
  const n = (k, v = 1) => (stats[k] = (stats[k] || 0) + v);
  const home = await fetchPublic(`https://${domain}/`, fetchFn);
  if (!home.buf) { n('home_' + home.skip); return stats; }
  const a = listAssets(home.buf.toString('utf8'), home.finalUrl);
  for (const [kind, urls] of [['scripts', a.scripts], ['styles', a.styles], ['fonts', a.fonts]]) {
    for (const u of urls) {
      const f = await fetchPublic(u, fetchFn);
      if (!f.buf) { n('asset_' + f.skip); continue; }
      n('files');
      if (sink.warm) { try { await sink.warm(u); n('warmed'); } catch { n('warm_fail'); } }
      if (kind !== 'scripts') continue;
      const text = f.buf.toString('utf8');
      if (text.length < MIN_BIG) continue;
      const sha = sha256hex(Buffer.from(text, 'utf8'));
      if (await sink.has(sha)) { n('had'); continue; }
      try { await sink.add(sha, text); n('rewritten'); } catch { n('rewrite_fail'); }
    }
  }
  return stats;
}

// ---- budget rules (rule 3): clock and CPU are injected
export const chicagoHour = (now) => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: '2-digit', hourCycle: 'h23' }).format(now);
export const inPeak = (now) => { const h = chicagoHour(now); return h >= 15 && h < 22; };
export const cpuLoad5 = () => os.loadavg()[1] / os.cpus().length; // 5-minute load per core, a stand-in for CPU percent

export function latestPopular(dir) {
  const f = fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort().pop();
  if (!f) return [];
  return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).sort((x, y) => y.count - x.count).map((x) => x.domain).filter((d) => DOMAIN_RE.test(d));
}
const readWarm = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).filter((d) => DOMAIN_RE.test(d)); } catch { return []; } };

// ---- scheduler (rule 4): a batch is built when rwVer changed (all, up to max) or the day changed (top 50); one domain per tick.
export function createPrep({ cfg, dir, rwVer, has, rewrite, now = () => new Date(), cpu = cpuLoad5, fetchFn = fetch, list = () => latestPopular(cfg.popularDir), warmList = () => readWarm(cfg.warmFile) }) {
  const stateFile = path.join(dir, 'prep-state.json');
  let st = { ver: '', day: '', todo: [] };
  try { st = { ...st, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch {}
  const save = () => { try { fs.writeFileSync(stateFile, JSON.stringify(st)); } catch {} };
  const stats = { ticks: 0, skipped_peak: 0, skipped_cpu: 0, domains: 0 };
  const sink = {
    has: (sha) => has(`${sha}.${rwVer()}.i`),
    add: (sha, text) => rewrite(`${sha}.${rwVer()}.i`, text, true),
    warm: cfg.pubBase && cfg.pubTokenFile ? async (u) => { const t = fs.readFileSync(cfg.pubTokenFile, 'utf8').trim(); const r = await fetchFn(`${cfg.pubBase}/${t}/${u}`); await r.arrayBuffer(); if (!r.ok) throw 0; } : null,
  };
  async function tick() {
    stats.ticks++;
    const d = now();
    if (inPeak(d)) { stats.skipped_peak++; return 'peak'; }
    if (cpu() > cfg.cpuMax) { stats.skipped_cpu++; return 'cpu'; }
    const day = d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    if (!st.todo.length && (st.ver !== rwVer() || st.day !== day)) {
      const all = list().slice(0, cfg.maxDomains), pick = st.ver !== rwVer() ? all : all.slice(0, cfg.top);
      st = { ver: rwVer(), day, todo: [...new Set([...pick, ...warmList()])] }; save();
    }
    const dom = st.todo.shift(); if (!dom) return 'idle';
    save(); stats.domains++;
    await prepDomain(dom, { fetchFn, sink, stats });
    return 'ran';
  }
  return { tick, stats, state: () => st };
}

export function startPrep({ cfg, dir, ...deps }) {
  const p = createPrep({ cfg, dir, ...deps });
  const t = setInterval(() => p.tick().catch(() => {}), cfg.everyMs); t.unref();
  const log = setInterval(() => { console.log(JSON.stringify({ prep: p.stats })); }, 600000); log.unref();
  return { stop: () => { clearInterval(t); clearInterval(log); }, tick: p.tick, stats: p.stats };
}
