#!/usr/bin/env node
// EN-1 spike step 5: challenge rate of the matched engine (BoringSSL libcurl.js + Chrome profile) against the old engine (libcurl.js 0.7.5),
// from this machine. scripts/probe-challenges.mjs cannot do this A/B: it shells out to system curl, so neither of the app's engines is in it.
// Plain GETs of site front pages, 1.5 s apart, no cookies kept, no retries, no CAPTCHA solving, no clicks. A local WISP forwarder (tests/e2e/wispserver.js
// with realHosts) stands in for the relay, so the traffic leaves from this machine's address and never touches the VPS.
// --socks=<port>: leave through a SOCKS5 proxy instead, e.g. `ssh -N -D 127.0.0.1:<port> limitless-relay`, to test from the VPS address.
//   node scripts/en1-probe.mjs [--socks=1080] [--reps=5] [--major=156] [--sites=url,url] [--engines=old,matched] [--json]
// Known: a matched session closed in the same tick as its last response crashes the renderer (--closedelay=0); the app closes 500 ms after idle, so the probe waits 100 ms (see docs/2.0/results/EN-1-spike.md).
// Verdict from the app's own detector (LB_botCheck, app/ui.js), same as probe-challenges.mjs.
import { chromium } from 'playwright';
import http from 'node:http';
import net from 'node:net';
import { Duplex } from 'node:stream';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const { startWisp } = require('../tests/e2e/wispserver.js');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const reps = Number(arg('reps', 5)), major = Number(arg('major', 156));
const SITES = arg('sites', 'https://www.google.com/,https://www.google.com/search?q=weather,https://www.cloudflare.com/,https://discord.com/').split(',');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prof = JSON.parse(readFileSync(path.join(root, 'vendor/chromematch/profiles.json'), 'utf8')).majors.find((m) => m.major === major);
if (!prof) throw new Error('no profile for ' + major);
const src = readFileSync(path.join(root, 'app/ui.js'), 'utf8'), a = src.indexOf('window.LB_botCheck = function'), b = src.indexOf('\n    };\n', a) + 7;
const ctx = { window: {}, feat: () => true }; vm.createContext(ctx); vm.runInContext(src.slice(a, b), ctx);
const botCheck = ctx.window.LB_botCheck;

const web = http.createServer((req, res) => {   // blank page + the vendored engines
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));   // /vendor/...: the old glue ignores load_wasm's argument and resolves against the page
  if (req.url.startsWith('/vendor/') && f.startsWith(path.join(root, 'vendor')) && existsSync(f) && statSync(f).isFile()) { res.writeHead(200, { 'content-type': f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' }); res.end(readFileSync(f)); }
  else { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html>'); }
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + web.address().port;
const socksPort = Number(arg('socks', 0));
function viaSocks(port, host) {   // SOCKS5 CONNECT by name, no login; bytes written before the tunnel is up are held
  const s = net.connect(socksPort, '127.0.0.1'), held = [];
  let step = 0, buf = Buffer.alloc(0);
  const out = new Duplex({ read() {}, write(d, _, cb) { if (step === 2) s.write(d, cb); else { held.push(d); cb(); } }, destroy(e, cb) { s.destroy(); cb(e); } });
  s.on('connect', () => s.write(Buffer.from([5, 1, 0])));
  s.on('error', (e) => out.destroy(e)); s.on('close', () => out.destroy());
  s.on('data', (d) => {
    if (step === 2) return out.push(d);
    buf = Buffer.concat([buf, d]);
    if (step === 0 && buf.length >= 2) { buf = buf.subarray(2); step = 1; const h = Buffer.from(host); s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([port >> 8, port & 255])])); }
    if (step === 1 && buf.length >= 10) {   // OpenSSH always answers with an IPv4 bound address (10 bytes)
      if (buf[1] !== 0) return out.destroy(new Error('socks ' + buf[1]));
      step = 2; if (buf.length > 10) out.push(buf.subarray(10)); for (const x of held) s.write(x);
    }
  });
  return out;
}
const wisp = await startWisp({ realHosts: true, ...(socksPort ? { connect: viaSocks } : {}) });
const browser = await chromium.launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
const hdr = { 'sec-ch-ua': `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not.A/Brand";v="99"`, 'sec-ch-ua-mobile': '?0', 'sec-ch-ua-platform': '"Chrome OS"', 'upgrade-insecure-requests': '1',
  'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-user': '?1', 'sec-fetch-dest': 'document', 'accept-language': 'en-US,en;q=0.9' };
const res = {};
if (arg('ae', '')) prof.curl.acceptEncoding = arg('ae', '');   // bisecting aid
const only = arg('engines', 'old,matched').split(',');
for (const [name, dir, wasm, profile] of [['old', '0.7.5', 'libcurl.wasm', null], ['matched', '0.7.5-bssl1', 'libcurl.wasm', prof.curl]].filter((e) => only.includes(e[0]))) {
  const page = await (await browser.newContext()).newPage(); await page.goto(origin + '/#' + arg('closedelay', '100')); page.on('crash', () => console.error('page crashed:', name)); if (process.env.V) { page.on('console', (m) => console.error('console:', m.text().slice(0, 200))); page.on('pageerror', (e) => console.error('pageerror:', String(e).slice(0, 200))); }
  const js = name === 'old' ? readFileSync(path.join(root, 'vendor/libcurl/0.7.5/libcurl-glue.js'), 'utf8') : readFileSync(path.join(root, 'vendor/libcurl/0.7.5-bssl1/libcurl.js'), 'utf8');
  await page.evaluate(async ([js, w, ws, p, h, KEEP, REUSE]) => {
    window.__lib = new Function(js.replace(/^[\s\S]*?(?=const libcurl = )/, '') + '\n;return libcurl;')();   // 0.7.5 glue starts with a few lines of prelude
    window.__cd = Number(location.hash.slice(1)) || 0; await __lib.load_wasm(w); __lib.set_websocket(ws);
    window.__fetch = async (u) => {
      const s = REUSE ? (window.__s ||= new __lib.HTTPSession()) : new __lib.HTTPSession(); if (p && !REUSE) s.set_profile(p); if (p && REUSE && !window.__sp) { window.__sp = 1; s.set_profile(p); }
      try { const r = await s.fetch(u, { headers: h, redirect: 'manual' }); const body = await r.text(); return { st: r.status, body, h: Object.fromEntries(r.headers) }; }
      catch (e) { return { err: String(e.message || e).slice(0, 120) }; } finally { if (!KEEP) { if (window.__cd) await new Promise((r) => setTimeout(r, window.__cd)); try { s.close(); } catch (e) { console.log('close threw ' + e); } if (window.__cd) await new Promise((r) => setTimeout(r, 1500)); } }
    };
  }, [js, origin + '/vendor/libcurl/' + dir + '/' + wasm, wisp.url, profile, hdr, process.argv.includes('--keep'), process.argv.includes('--reuse')]);
  res[name] = { sites: {} };
  for (const url of SITES) for (let i = 0; i < reps; i++) {
    const r = await page.evaluate((u) => __fetch(u), url);
    const v = r.err ? 'error' : botCheck(r.st, r.body, r.h) ? 'challenge' : r.st >= 400 ? 'blocked' : r.st >= 300 ? 'redirect' : 'ok';
    (res[name].sites[url] ||= []).push(v + (r.err ? '(' + r.err.slice(0, 40) + ')' : '/' + r.st + (r.h.location ? '>' + r.h.location.split('?')[0].slice(0, 60) : ''))); await sleep(1500);
  }
}
await browser.close(); await wisp.close(); web.close();
console.log(process.argv.includes('--json') ? JSON.stringify(res, null, 1) : Object.entries(res).map(([k, r]) => `${k}\n` + Object.entries(r.sites).map(([s, v]) => `  ${s.padEnd(44)} ${v.join(' ')}`).join('\n')).join('\n'));
