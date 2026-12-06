const { test, expect } = require('@playwright/test');
const { SETUP } = require('./s3-helpers');
const { me, bootMember } = require('./helpers-ui');

// VD-2 (features.videoFit): a multi-source <video> starts on the largest source not above the shown height times DPR,
// under the plan cap, and at 480 on a device with 4 GB or less. Off: the old cap-only choice.
const O = 'https://vd2.test';
const SRCS = [1080, 720, 480, 360, 240].map((p) => `<source src="https://v.test/a_${p}p.mp4" res="${p}">`).join('') + '<source src="https://v.test/nohint.mp4">';
const page_ = (h) => `<html><head><title>T</title></head><body style="margin:0"><video id="v" controls style="display:block;width:300px;height:${h}px">${SRCS}</video></body></html>`;

async function pick(page, { h, cap = 0, fit = true, mem }) {
  if (mem !== undefined) await page.addInitScript((n) => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => n, configurable: true }), mem);
  await bootMember(page, me({ tier: 'cardinal' }, { tier: 'cardinal', limits: { relay: true, weeklyGb: 12, videoMaxP: cap } }));
  await page.evaluate(SETUP);
  await page.evaluate((f) => { window.LB_features.videoFit = f; }, fit);
  await page.evaluate(([u, b]) => { __respond(u, { headers: { 'content-type': 'text/html' }, body: b }); window.LB_go(u); }, [O + '/', page_(h)]);
  await page.waitForFunction(() => { const c = window.__lbPerf.cur; return c && c.marks.load != null; }, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const f = await (await page.locator('#frame').elementHandle()).contentFrame();
  return f.locator('#v source').first().getAttribute('res');
}

test('small player picks a small source', async ({ page }) => { expect(await pick(page, { h: 360 })).toBe('360'); });
test('large player keeps the biggest source', async ({ page }) => { expect(await pick(page, { h: 1200 })).toBe('1080'); });
test('4 GB device starts at 480', async ({ page }) => { expect(await pick(page, { h: 1200, mem: 4 })).toBe('480'); });
test('deviceMemory 8 is not small', async ({ page }) => { expect(await pick(page, { h: 1200, mem: 8 })).toBe('1080'); });
test('cap still wins over a big player', async ({ page }) => { expect(await pick(page, { h: 1200, cap: 720 })).toBe('720'); });
test('player not laid out falls back to the cap', async ({ page }) => { expect(await pick(page, { h: 0, cap: 720 })).toBe('720'); });
test('switch off keeps the old behaviour', async ({ page }) => {
  expect(await pick(page, { h: 360, fit: false, mem: 4 })).toBe('1080');
});
