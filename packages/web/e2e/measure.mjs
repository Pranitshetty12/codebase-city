// Measures real frame gaps in the installed Chrome. node e2e/measure.mjs
// The buildings come from the engine's model of a large open-source repository. The moving requests in
// this test follow its import links and are a load for the graphics card, not recorded traffic.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.env.BASE ?? 'http://localhost:4500';
const source = process.argv[2];
if (!source || !existsSync(source)) throw new Error('Pass the JSON written by scripts/large-model.mjs');
const large = JSON.parse(readFileSync(source, 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1500,1000', '--ignore-gpu-blocklist'] });
const results = [];
for (const count of [500, 2000, 5000]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route('**/api/reports/checkout-null-crash', async (route) => {
    const report = await (await route.fetch()).json();
    const model = large.sizes[count];
    Object.assign(report, { buildings: model.buildings, blocks: model.blocks, risks: model.risks, tables: [], features: [], routes: [], edges: [], patterns: model.patterns, moves: model.moves, findings: [], code: {} });
    Object.assign(report.traffic, { from: report.from, buildings: model.buildings.map((item, i) => ({ path: item.id, requests: i % 3, failed: 0, share: 0, observed: 0, inferred: 0, state: 'active' })) });
    report.to = report.from + 60_000;
    await route.fulfill({ json: report });
  });
  await page.goto(`${base}/i/checkout-null-crash/city?measure`);
  await page.waitForFunction(() => window.city?.data?.plots.length > 100, null, { timeout: 60_000 });
  await page.waitForTimeout(3000);
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  });
  const box = await page.locator('.stage canvas').boundingBox();
  const record = async (name, action) => {
    await page.evaluate(() => {
      // A separate loop, so the scene cannot flatter itself.
      window.gapList = [];
      window.gapOn = true;
      let last = performance.now();
      const tick = (now) => {
        window.gapList.push(now - last);
        last = now;
        if (window.gapOn) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const before = await page.evaluate(() => window.city.drawn);
    await action();
    const gaps = await page.evaluate(() => { window.gapOn = false; return window.gapList.slice(2); });
    const drawn = (await page.evaluate(() => window.city.drawn)) - before;
    gaps.sort((a, b) => a - b);
    const at = (q) => Math.round((gaps[Math.min(gaps.length - 1, Math.floor(q * gaps.length))] ?? 0) * 10) / 10;
    results.push({ buildings: count, action: name, frames: gaps.length, drawn, median: at(0.5), p95: at(0.95), worst: at(1), over50: gaps.filter((gap) => gap > 50).length });
    console.log(results.at(-1));
  };
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await record('drag', async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 0; i < 120; i++) await page.mouse.move(x + Math.sin(i / 9) * 220, y + Math.cos(i / 11) * 120);
    await page.mouse.up();
    await page.waitForTimeout(500);
  });
  await record('fly', async () => {
    for (let i = 0; i < 4; i++) {
      await page.evaluate((n) => window.city.flyTo(n % 2 ? null : [window.city.data.plots[40 + n * 30].id]), i);
      await page.waitForTimeout(900);
    }
  });
  await record('switch view', async () => {
    for (const name of ['Plan', 'Model', 'Plan', 'Model']) {
      await page.getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(900);
    }
  });
  await page.getByRole('button', { name: 'Play the requests' }).click();
  await page.waitForTimeout(1500);
  const moving = await page.evaluate(() => window.city.movingCount);
  await record(`play, ${moving} moving requests`, async () => page.waitForTimeout(4000));
  results.at(-1).gpu = gpu;
  results.at(-1).calls = await page.evaluate(() => window.city.info.calls);
  await page.close();
}
await browser.close();
writeFileSync(new URL('../../../docs/performance.json', import.meta.url), JSON.stringify(results, null, 1));
