// Our own human-check test page (N108): a real Turnstile key and one path behind a managed challenge,
// so check fixes can be proven on a real check. A person clicks; nothing here solves or skips a check.
// SITEKEY and SECRET are set in the Cloudflare dashboard, never in this repo.
const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body, status = 200) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Check test</title><style>body{font:18px/1.5 system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem}</style>
<body>${body}</body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

const box = (key) => `<h1>Check test</h1><p>Click the box if one appears.</p>
<div class="cf-turnstile" data-sitekey="${esc(key)}" data-callback="done" data-error-callback="failed"></div>
<p id="out" role="status">Waiting for the check.</p><p><a href="/full">Test the full page check</a></p>
<script>
const out = document.getElementById('out');
function failed(code) { out.textContent = 'FAILED in the box, code ' + code; }
async function done(token) {
  try {
    const r = await (await fetch('/verify', { method: 'POST', body: new URLSearchParams({ token }) })).json();
    out.textContent = r.success ? 'PASSED' : 'FAILED on the server, code ' + r.codes.join(', ');
  } catch { out.textContent = 'FAILED: the answer did not reach the server'; }
}
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`;

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!env.SITEKEY || !env.SECRET) return page('<h1>Check test</h1><p>Not set up yet.</p>', 503);
    if (pathname === '/verify' && req.method === 'POST') {
      const token = (await req.formData().catch(() => null))?.get('token');
      if (typeof token !== 'string' || !token || token.length > 2048) return Response.json({ success: false, codes: ['no-token'] }, { status: 400 });
      const r = await fetch(VERIFY, { method: 'POST', body: new URLSearchParams({ secret: env.SECRET, response: token }) })
        .then((x) => x.json()).catch(() => ({ success: false, 'error-codes': ['verify-unreachable'] }));
      return Response.json({ success: r.success === true, codes: r['error-codes'] ?? [] });
    }
    if (pathname === '/full') return page('<h1>PASSED</h1><p>You are past the full page check.</p><p><a href="/">Back to the box test</a></p>');
    return pathname === '/' ? page(box(env.SITEKEY)) : page('<h1>Not found</h1>', 404);
  },
};
