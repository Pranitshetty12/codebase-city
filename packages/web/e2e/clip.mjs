// Records the README clip frame by frame with a controlled clock, then joins the frames as an animated WebP.
// node e2e/clip.mjs <out.webp> [frames folder]
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const [out = 'clip.webp', folder = 'screens/clip', limit = '100000'] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:4500';
const hero = '/i/checkout-null-crash';
const FRAME = 1000 / 30;
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch(process.env.CI ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : { channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, colorScheme: 'dark' });
let n = 0;
const shoot = async () => {
  if (n >= Number(limit)) return;
  await page.evaluate((ms) => window.city?.step(ms), FRAME);
  await page.screenshot({ path: join(folder, `${String(n++).padStart(4, '0')}.png`), animations: 'allow' });
};
const hold = async (frames) => {
  for (let i = 0; i < frames; i++) await shoot();
};
const open = async (path) => {
  await page.goto(`${base}${path}${path.includes('?') ? '&' : '?'}measure`);
  await page.waitForFunction(() => window.city?.data);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2500);
};
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const scrollTo = async (to, frames) => {
  const from = await page.evaluate(() => scrollY);
  for (let i = 1; i <= frames; i++) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), from + (to - from) * ease(i / frames));
    await shoot();
  }
};

// The fire starts.
await open('/');
await page.getByRole('button', { name: 'Before', exact: true }).click();
await page.waitForTimeout(900);
await hold(24);
await page.getByRole('button', { name: 'Play the incident' }).click();
await hold(210);
// The finding.
await open(hero);
await hold(50);
const top = await page.evaluate(() => document.querySelector('.stage').getBoundingClientRect().top + scrollY - 230);
await scrollTo(top, 36);
await hold(12);
await page.getByRole('button', { name: 'Everything', exact: true }).click();
await hold(45);
// The city with everything on.
await open(`${hero}/city`);
await page.getByRole('button', { name: 'Everything', exact: true }).click();
const since = (await (await page.request.get(`${base}/api/reports/checkout-null-crash`)).json()).findings[0].since;
await page.getByRole('slider', { name: 'Time in the recording' }).fill(String(since - 7000));
await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
await page.waitForTimeout(400);
await hold(24);
await page.getByRole('button', { name: 'Play the requests' }).dispatchEvent('click');
await hold(130);
await browser.close();

const frames = readdirSync(folder).filter((name) => name.endsWith('.png')).sort().map((name) => join(folder, name));
const small = await Promise.all(frames.map((file) => sharp(file).resize(1000).png({ compressionLevel: 1 }).toBuffer()));
// Delays are whole milliseconds, so they alternate to keep 30 frames a second.
await sharp(small, { join: { animated: true } }).webp({ quality: 62, effort: 4, loop: 0, delay: frames.map((_, i) => Math.round((i + 1) * FRAME) - Math.round(i * FRAME)), minSize: true }).toFile(out);
console.log(frames.length, 'frames', out);
