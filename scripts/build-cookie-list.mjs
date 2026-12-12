// BF-12: EasyList Cookie List (ABP text) -> vendor/blocklist/cookies-<date>/cookies.json = { g: [generic selectors], h: { host: [selectors] } }.
// Keeps only plain element-hiding rules (`##sel`, `a.com,b.com##sel`); drops exceptions, extended syntax, ~excluded domains and anything that
// could touch a bot check (captcha, turnstile, challenge). The "click reject" scriptlets are not read (they wait for BF-10).
// The folder is named cookies-<date> (not <date>) so build-blocklist.mjs, which takes the newest ^\d{4}- folder, never picks it.
// Usage: node scripts/build-cookie-list.mjs <easylist-cookie.txt> <out-dir>
import fs from 'node:fs';
import path from 'node:path';
export const CHALLENGE = /captcha|turnstile|challenge|cloudflare|\bcf-|datadome|arkose/i;
const EXT = /:-abp-|:has-text|:xpath|:matches-|:style\(|:remove|:contains|:upward|:not\(:|\$|\{|\}|;/;
export function convert(text) {
  const g = new Set(), h = {};
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    if (!l || l[0] === '!' || l[0] === '[') continue;
    const i = l.indexOf('##');
    if (i < 0 || l.includes('#@#') || l.includes('#?#') || l.includes('#$#')) continue;
    const doms = l.slice(0, i), sel = l.slice(i + 2).trim();
    if (!sel || EXT.test(sel) || CHALLENGE.test(sel) || CHALLENGE.test(doms) || doms.includes('~') || /[/|]/.test(doms)) continue;
    if (!doms) g.add(sel);
    else for (const d of doms.split(',')) (h[d.toLowerCase()] ||= new Set()).add(sel);
  }
  return { g: [...g], h: Object.fromEntries(Object.entries(h).map(([k, v]) => [k, [...v]])) };
}
if (process.argv[2]) {
  const out = convert(fs.readFileSync(process.argv[2], 'utf8'));
  fs.writeFileSync(path.join(process.argv[3], 'cookies.json'), JSON.stringify(out));
  console.log(out.g.length, 'generic,', Object.keys(out.h).length, 'hosts');
}
