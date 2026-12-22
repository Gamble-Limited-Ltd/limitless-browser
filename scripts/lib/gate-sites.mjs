// TS-6: real-site suite selection and scheduling (used by tests/stack/sites.spec.js).
export const SITE_TAGS = ['images', 'video', 'chat', 'botcheck', 'heavyjs', 'school', 'game', 'google'];

// tags null = every site; else sites whose tags meet `tags`, plus the official list. `only` (names) wins over everything.
export function selectSites(sites, tags, only = null) {
  if (only) return sites.filter((s) => only.includes(s.name));
  if (!tags) return sites;
  return sites.filter((s) => s.official || s.tags.some((t) => tags.includes(t)));
}

// n shards, round robin by index: each site belongs to exactly one shard (one worker), so no two workers hit one host at once.
export const shardSites = (sites, n) => Array.from({ length: n }, (_, k) => sites.filter((_, i) => i % n === k));

// Rep-major order: site 1 rep 1, site 2 rep 1, ... then rep 2, so a host never sees back-to-back loads (with 2 or more sites).
// A site's own error page can satisfy the row selector (Gimkit showed a heading). Script-failure text always counts; prose such
// as "something went wrong" only on a short page, so a news story that says it does not fail the row.
export function errorPage(text) {
  const t = String(text || '');
  const hit = /TypeError: |ChunkLoadError|Loading (CSS )?chunk \S+ failed|Failed to (resolve module|fetch dynamically|load module)/.exec(t)
    || (t.length < 3000 && /something went wrong|unexpected error|an error (has )?occurred|Failed to load/i.exec(t));
  return hit ? hit[0] : null;
}
export const repOrder = (names, reps) => { const o = []; for (let r = 0; r < reps; r++) for (const n of names) o.push([r, n]); return o; };
