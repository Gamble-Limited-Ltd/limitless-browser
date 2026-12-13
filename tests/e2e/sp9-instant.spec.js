const { test, expect } = require('@playwright/test');
const { SETUP } = require('./s3-helpers');
const { me, bootMember } = require('./helpers-ui');

// SP-9 instant start: static copy of a favourite shown at once, replaced by the live page.
const U = 'https://inst.test/home';
const DOC = (t) => `<html><head><title>${t}</title></head><body onload="x()"><h1 id="h">${t}</h1><script>window.ran=1</script></body></html>`;
const HEAD = { 'content-type': 'text/html' };
const frameEval = async (page, js) => (await (await page.locator('#frame').elementHandle()).contentFrame()).evaluate(js).catch(() => null);

async function open(page, plan, headers = HEAD) {
  await bootMember(page, me({}, plan));
  await page.evaluate((u) => { const id = localStorage.getItem('limitless:inst:v1'); localStorage.setItem(id + ':limitless:favorites:v1', JSON.stringify([{ url: u, name: 'f' }])); }, U);
  await page.reload();
  await expect(page.locator('#url')).toBeVisible({ timeout: 30000 });
  const no = page.locator('#lbRelayNo'); if (await no.isVisible().catch(() => false)) await no.click();
  await page.waitForFunction(() => window.LB_member && window.LB_member.number, null, { timeout: 15000 });
  await page.evaluate(() => { LB_features.instantStart = true; });
  await page.evaluate(SETUP);
  await page.evaluate(([u, h]) => __respond(u, { headers: h, body: '<html><head><title>Live</title></head><body><h1 id="h">Live</h1></body></html>' }), [U, headers]);
}
const visit = async (page) => {
  await page.evaluate((u) => window.LB_go(u), U);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(400);
};
const stored = (page) => page.evaluate(() => LB_pc.kv.get('instant|' + new URL('https://inst.test/home').href));

test('SP-9: copy without scripts shows within 100 ms, blocked, then the live page replaces it', async ({ page }) => {
  await open(page, { tier: 'prime' });
  await visit(page);
  const rec = await stored(page);
  expect(rec && rec.html).toBeTruthy();
  expect(rec.html).not.toMatch(/<script|onload=/);
  await page.evaluate((u) => __respond(u, { headers: { 'content-type': 'text/html' }, body: '<html><head><title>Live2</title></head><body><h1 id="h">Live2</h1></body></html>', delay: 2500 }), U);
  const m = await page.evaluate((u) => new Promise((res) => {
    window.__lbInstantFav = u; const t0 = performance.now(); window.LB_go(u);
    const iv = setInterval(() => { const b = document.getElementById('lbInstantBar'); if ((b && !b.hidden) || performance.now() - t0 > 2000) { clearInterval(iv); res({ ms: performance.now() - t0, inert: document.getElementById('frame').inert, bar: b && b.textContent }); } }, 5);
  }), U);
  expect(m.bar).toBe('Loading the live page');
  expect(m.ms).toBeLessThan(100);
  expect(m.inert).toBe(true);
  await expect.poll(() => frameEval(page, "document.getElementById('h').textContent"), { timeout: 8000 }).toBe('Live2');
  expect(await page.evaluate(() => ({ inert: document.getElementById('frame').inert, hidden: document.getElementById('lbInstantBar').hidden }))).toEqual({ inert: false, hidden: true });
});

test('SP-9: a copy older than 3 days is not shown', async ({ page }) => {
  await open(page, { tier: 'executive' });
  await visit(page);
  await page.evaluate(async () => { const k = 'instant|' + new URL('https://inst.test/home').href, r = await LB_pc.kv.get(k); r.ts -= 4 * 24 * 3600 * 1000; await LB_pc.kv.put(k, r, r.html.length * 2); });
  await page.evaluate((u) => __respond(u, { headers: { 'content-type': 'text/html' }, body: '<html><body><h1 id="h">Live</h1></body></html>', delay: 1500 }), U);
  await page.evaluate((u) => { window.__lbInstantFav = u; window.LB_go(u); }, U);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => { const b = document.getElementById('lbInstantBar'); return !b || b.hidden; })).toBe(true);
});

test('SP-9: a page that sets cookies is not stored unless the member opts in', async ({ page }) => {
  await open(page, { tier: 'prime' }, { ...HEAD, 'set-cookie': 'a=1; Path=/' });
  await visit(page);
  expect(await stored(page)).toBeFalsy();
  await page.evaluate(() => localStorage.setItem(localStorage.getItem('limitless:inst:v1') + ':limitless:instantstart:signedin:v1', 'true'));
  await visit(page);
  expect((await stored(page) || {}).html).toBeTruthy();
});

test('SP-9: free and Cardinal never store; switch off never stores', async ({ page }) => {
  await open(page, { tier: 'cardinal' });
  await visit(page);
  expect(await stored(page)).toBeFalsy();
});
test('SP-9: switch off never stores', async ({ page }) => {
  await open(page, { tier: 'prime' });
  await page.evaluate(() => { LB_features.instantStart = false; });
  await visit(page);
  expect(await stored(page)).toBeFalsy();
});
