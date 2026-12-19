// BX-3 capture: opens the local TLS/HTTP2 echo with each Chrome-family browser found here and writes one entry per
// Chrome major to vendor/chromematch/profiles.json. Real captured values only (nothing typed in from another project).
// Usage: node scripts/chromematch-capture.mjs [--port 8710] [--out vendor/chromematch/profiles.json] [--exe <chrome binary>]...
// Finds: every ~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome, plus channel 'chrome' if installed.
// An entry per major: { major, source, capturedAt, ja4, akamai, curl: {...keys of scripts/libcurl-build/glue/impersonate.c} }.
import { chromium } from 'playwright';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEcho, ja4, akamai } from './lib/tls-echo.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(arg('--port', 8710));
const outFile = path.resolve(arg('--out', path.join(root, 'vendor/chromematch/profiles.json')));
const grease = (x) => (x & 0x0f0f) === 0x0a0a && (x >> 8) === (x & 0xff);

// IANA ids to the OpenSSL/BoringSSL names curl's cipher, curve and sigalg lists use (protocol constants).
const CIPHER = { 0x1301: 'TLS_AES_128_GCM_SHA256', 0x1302: 'TLS_AES_256_GCM_SHA384', 0x1303: 'TLS_CHACHA20_POLY1305_SHA256',
  0xc02b: 'ECDHE-ECDSA-AES128-GCM-SHA256', 0xc02f: 'ECDHE-RSA-AES128-GCM-SHA256', 0xc02c: 'ECDHE-ECDSA-AES256-GCM-SHA384',
  0xc030: 'ECDHE-RSA-AES256-GCM-SHA384', 0xcca9: 'ECDHE-ECDSA-CHACHA20-POLY1305', 0xcca8: 'ECDHE-RSA-CHACHA20-POLY1305',
  0xc009: 'ECDHE-ECDSA-AES128-SHA', 0xc00a: 'ECDHE-ECDSA-AES256-SHA', 0xc013: 'ECDHE-RSA-AES128-SHA', 0xc014: 'ECDHE-RSA-AES256-SHA',
  0x009c: 'AES128-GCM-SHA256', 0x009d: 'AES256-GCM-SHA384', 0x002f: 'AES128-SHA', 0x0035: 'AES256-SHA', 0x000a: 'DES-CBC3-SHA' };
const CURVE = { 0x001d: 'X25519', 0x0017: 'P-256', 0x0018: 'P-384', 0x0019: 'P-521', 0x11ec: 'X25519MLKEM768', 0x6399: 'X25519Kyber768Draft00' };
const SIG = { 0x0403: 'ecdsa_secp256r1_sha256', 0x0503: 'ecdsa_secp384r1_sha384', 0x0603: 'ecdsa_secp521r1_sha512', 0x0804: 'rsa_pss_rsae_sha256',
  0x0805: 'rsa_pss_rsae_sha384', 0x0806: 'rsa_pss_rsae_sha512', 0x0401: 'rsa_pkcs1_sha256', 0x0501: 'rsa_pkcs1_sha384', 0x0601: 'rsa_pkcs1_sha512',
  0x0203: 'ecdsa_sha1', 0x0201: 'rsa_pkcs1_sha1', 0x0904: 'mldsa44', 0x0905: 'mldsa65', 0x0906: 'mldsa87' };
const CERTC = { 1: 'zlib', 2: 'brotli', 3: 'zstd' };
const names = (list, map, what) => list.filter((x) => !grease(x)).map((x) => { if (!map[x]) throw new Error(`unknown ${what} 0x${x.toString(16)}: add it to the table`); return map[x]; });

export function buildEntry(cap, major, source) {
  const h = cap[0].hello, g = cap[0].h2;
  const orders = cap.map((c) => c.hello.exts.map((x) => (grease(x) ? 'G' : x)).join('-'));
  const permuted = new Set(orders).size > 1;
  const reqs = cap[0].requests; const nav = reqs[reqs.length - 1];   // the second navigation (carries referer and cookie)
  const names2 = [...new Set(nav.filter((n) => n[0] !== ':'))];
  const curl = {
    ciphers: names(h.ciphers, CIPHER, 'cipher').join(':'),
    curves: names(h.groups, CURVE, 'group').join(':'),
    sigAlgs: names(h.sigAlgs, SIG, 'sigalg').join(':'),
    certCompression: h.certCompression.map((x) => CERTC[x]).join(','),
    alps: h.exts.includes(17613) || h.exts.includes(17513) ? 1 : 0,
    alpsNewCodepoint: h.exts.includes(17613) ? 1 : 0,
    permuteExtensions: permuted ? 1 : 0,
    grease: h.exts.some(grease) || h.ciphers.some(grease) ? 1 : 0,
    greaseSigalgs: h.sigAlgs.some(grease) ? 1 : 0,
    keySharesLimit: h.keyShares.filter((x) => !grease(x)).length,
    sessionTicket: h.exts.includes(35) ? 1 : 0,
    signedCertTimestamps: h.exts.includes(18) ? 1 : 0,
    statusRequest: h.exts.includes(5) ? 1 : 0,
    trustAnchors: h.trustAnchors.join(','),
    ech: h.exts.includes(65037) ? 'grease' : '',
    http2Settings: g.settings.map(([k, v]) => `${k}:${v}`).join(';'),
    http2WindowUpdate: g.windowUpdate ?? 0,
    http2PseudoOrder: g.pseudo.map((n) => n[1]).join(''),
    headerOrder: ['host', ...names2.filter((n) => n !== 'host')].join(','),
    acceptEncoding: cap[0].acceptEncoding || '',
  };
  if (h.recordSizeLimit) curl.recordSizeLimit = h.recordSizeLimit;
  if (!permuted) curl.tlsExtensionOrder = h.exts.filter((x) => !grease(x)).join('-');
  if (g.headersPriority) { curl.streamWeight = g.headersPriority.weight; curl.streamExclusive = g.headersPriority.exclusive; } else curl.http2NoPriority = 1;
  for (const k of Object.keys(curl)) if (curl[k] === '' || curl[k] === undefined) delete curl[k];
  return { major, source, capturedAt: new Date().toISOString().slice(0, 10), ja4: ja4(h), akamai: akamai(g), curl };
}

async function visit(launchOpts, echo, port) {
  const before = echo.captures.length;
  const caps = [];
  for (let i = 0; i < 6; i++) {   // fresh browser each time: a new connection and a new extension permutation
    const b = await chromium.launch(launchOpts);
    const ctx = await b.newContext({ ignoreHTTPSErrors: true });
    const p = await ctx.newPage();
    await p.goto(`https://127.0.0.1:${port}/`);
    await p.click('#a');
    await p.waitForLoadState();
    const version = b.version();
    await b.close();
    const mine = echo.captures.slice(before).filter((c) => c.hello && c.requests.length >= 2).pop();
    if (!mine) throw new Error('echo saw no complete visit');
    caps.push({ version, cap: mine });
  }
  return caps;
}

const exes = process.argv.flatMap((a, i) => (a === '--exe' ? [process.argv[i + 1]] : []));
if (!exes.length) {
  const base = path.join(homedir(), '.cache/ms-playwright');
  for (const d of existsSync(base) ? readdirSync(base).filter((n) => /^chromium-\d+$/.test(n)).sort() : []) {
    const e = path.join(base, d, 'chrome-linux64/chrome'); if (existsSync(e)) exes.push(e);
  }
}
const targets = exes.map((e) => ({ launchOpts: { executablePath: e, args: ['--no-sandbox'] }, label: e }));
for (const ch of ['chrome']) { try { const b = await chromium.launch({ channel: ch }); await b.close(); targets.push({ launchOpts: { channel: ch }, label: `channel ${ch}` }); } catch { /* not installed here */ } }

const echo = startEcho(port);
const file = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : { majors: [] };
const have = new Map((file.majors || []).filter((m) => m && typeof m === 'object').map((m) => [m.major, m]));
for (const t of targets) {
  const caps = await visit(t.launchOpts, echo, port);
  const full = caps[0].version;   // e.g. 156.0.8078.4
  const major = parseInt(full, 10);
  const entry = buildEntry(caps.map((c) => c.cap), major, `${/chrome-linux64/.test(t.label) ? 'Chrome for Testing (Playwright)' : t.label} ${full}`);
  // a build with a stable ja4 across the six visits is a good capture: they all must agree
  const ja = new Set(caps.map((c) => ja4(c.cap.hello)));
  if (ja.size !== 1) throw new Error(`ja4 not stable across visits for ${major}: ${[...ja]}`);
  have.set(major, entry);
  console.log(`captured ${major}: ${entry.ja4}  ${entry.akamai}`);
}
echo.close();
file.majors = [...have.values()].sort((a, b) => a.major - b.major);
writeFileSync(outFile, JSON.stringify(file, null, 2) + '\n');
console.log(`wrote ${outFile}: majors ${file.majors.map((m) => m.major).join(', ')}`);
process.exit(0);
