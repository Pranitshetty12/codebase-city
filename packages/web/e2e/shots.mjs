// Screenshots of every key screen. node e2e/shots.mjs [sizes] [theme] [only]
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const sizes = (process.argv[2] ?? '1440').split(',').map(Number);
const theme = process.argv[3] ?? 'dusk';
const only = process.argv[4];
const hero = 'checkout-null-crash';
const base = process.env.BASE ?? 'http://localhost:4500';
const list = await (await fetch(`${base}/api/reports/${hero}`)).json();
const pages = { landing: '/', findings: `/i/${hero}`, incident: `/i/${hero}/finding/${list.findings[0].id}`, city: `/i/${hero}/city`, all: `/i/${hero}/city?building=src/server/services/pricing.ts`, plan: `/i/${hero}/city?view=plan`, list: `/i/${hero}/city?view=list`, risk: `/i/${hero}/risk`, merge: `/i/${hero}/merge`, requests: `/i/${hero}/requests`, quiet: '/i/traffic-spike', evaluation: '/evaluation', lost: '/nowhere' };
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome', headless: true, args: ['--use-angle=default', '--ignore-gpu-blocklist'] });
mkdirSync('screens', { recursive: true });
for (const width of sizes) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme === 'day' ? 'light' : 'dark' });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('ERROR', error.message));
  page.on('console', (message) => message.type() === 'error' && console.log('CONSOLE', message.text().slice(0, 200)));
  for (const [name, path] of Object.entries(pages)) {
    if (only && !only.split(',').includes(name)) continue;
    await page.goto(base + path);
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `screens/${name}-${width}-${theme}.png`, fullPage: !['city', 'all', 'plan', 'list'].includes(name) });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) console.log('WIDE', name, width, wide);
  }
  await context.close();
}
await browser.close();
