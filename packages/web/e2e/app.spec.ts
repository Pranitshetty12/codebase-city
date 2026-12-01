import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const hero = '/i/checkout-null-crash';

async function findingPath(page: Page): Promise<string> {
  const report = await (await page.request.get('/api/reports/checkout-null-crash')).json();
  return `${hero}/finding/${report.findings[0].id}`;
}

test.describe('the two minute demo', () => {
  test('the fire starts, is explained, and goes out', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await page.getByRole('button', { name: 'Before', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('none failed');
    await page.getByRole('button', { name: 'Failing', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('is failing, and commit');
    await page.getByRole('button', { name: 'Fixed', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('the fire is out');
    await page.getByRole('link', { name: 'Open this finding' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('is the confirmed cause');
    await page.getByRole('link', { name: 'See the evidence' }).click();
    await expect(page.getByText('5 of 5 times')).toBeVisible();
    await page.getByRole('button', { name: 'Copy the test' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('toBeLessThan(500)');
  });

  test('the timeline can be dragged with the keyboard', async ({ page }) => {
    await page.goto('/');
    const slider = page.getByRole('slider', { name: 'Time in the recording' });
    await slider.focus();
    await page.keyboard.press('Home');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('none failed');
    await page.keyboard.press('End');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('the fire is out');
  });
});

test.describe('findings first', () => {
  test('opens on one sentence, one label and one action', async ({ page }) => {
    await page.goto(hero);
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    await expect(page.getByText('Confirmed', { exact: true })).toBeInViewport();
    for (const name of ['What changed', 'What breaks', 'Who is affected']) await expect(page.getByRole('heading', { name })).toBeInViewport();
  });

  test('never calls silence good news', async ({ page }) => {
    await page.goto('/i/traffic-spike');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('No fire was found');
    await expect(page.getByText('That is not proof that everything works')).toBeVisible();
    for (const path of ['/i/traffic-spike', `${hero}/city?view=list`, `${hero}/requests`]) {
      await page.goto(path);
      await page.waitForTimeout(400);
      expect(await page.locator('main').innerText()).not.toMatch(/\b(healthy|safe|all good)\b/i);
    }
  });

  test('shows how many spans could not be placed', async ({ page }) => {
    await page.goto(hero);
    await expect(page.getByRole('heading', { name: /of spans could not be placed/ })).toBeVisible();
  });
});

test.describe('the city', () => {
  test('starts with only what matters and can show everything', async ({ page }) => {
    await page.goto(`${hero}/city`);
    await expect(page.locator('.city-label.burning')).toContainText('addresses.ts');
    await expect(page.locator('.city-label.step')).not.toHaveCount(0);
    await page.getByRole('button', { name: 'Everything', exact: true }).click();
    await expect(page.locator('.city-label.district').first()).toBeVisible();
  });

  test('holds the same facts in the list', async ({ page }) => {
    await page.goto(`${hero}/city?view=list`);
    await expect(page.getByRole('row', { name: /addresses.ts Burning/ })).toBeVisible();
    await page.getByRole('textbox', { name: 'Find' }).fill('table');
    await expect(page.getByRole('row').nth(1)).toContainText('Table');
  });

  test('shows functions and code of a chosen building, by keyboard', async ({ page }) => {
    await page.goto(`${hero}/city?building=src%2Fdomain%2Fmoney.ts`);
    await page.getByRole('button', { name: /allocate/ }).press('Enter');
    await expect(page.getByRole('region', { name: 'Code of the function' })).toContainText('Math.floor');
    await page.getByRole('application').focus();
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/building=/);
  });

  test('travels through commits without moving a building', async ({ page }) => {
    await page.goto(`${hero}/city?measure`);
    await page.getByRole('button', { name: 'Everything', exact: true }).click();
    await page.getByRole('button', { name: 'All commits' }).click();
    const place = () => page.evaluate(() => (window as never as { city: { data: { plots: { id: string; x: number; z: number }[] } } }).city.data.plots.find((plot) => plot.id === 'src/domain/money.ts')!).then(({ x, z }) => ({ x, z }));
    const before = await place();
    const slider = page.getByRole('slider');
    await slider.focus();
    await page.keyboard.press('Home');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('start the shop');
    expect(await place()).toEqual(before);
  });

  test('draws nothing while nothing moves', async ({ page }) => {
    await page.goto(`${hero}/city?measure`);
    await page.waitForTimeout(2500);
    const frames = () => page.evaluate(() => (window as never as { city: { drawn: number } }).city.drawn);
    const before = await frames();
    await page.waitForTimeout(1500);
    expect(await frames()).toBe(before);
  });
});

test.describe('other screens', () => {
  test('risk shows every part of the score', async ({ page }) => {
    await page.goto(`${hero}/risk`);
    await expect(page.getByRole('list', { name: 'Parts of the score' }).getByRole('listitem')).toHaveCount(5);
  });

  test('the palette finds a file by keyboard', async ({ page }) => {
    await page.goto(hero);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('pricing.ts');
    await expect(page.getByRole('dialog').getByRole('option').first()).toContainText('pricing.ts');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/building=.*pricing\.ts/);
  });

  test('a person can mark a finding', async ({ page }) => {
    await page.goto(await findingPath(page));
    await page.getByRole('button', { name: 'It is real' }).click();
    await expect(page.getByText('Saved on this machine')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'It is real' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'It is real' }).click();
  });

  test('explains missing pages and failed loads', async ({ page }) => {
    await page.goto('/nowhere');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('no page');
    await page.goto('/i/not-a-report');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a hostile report stays text', async ({ page }) => {
    await page.route('**/api/reports/checkout-null-crash', async (route) => {
      const report = await (await route.fetch()).json();
      const evil = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';
      report.findings[0].sentence = evil;
      report.findings[0].causes.suspects[0].subject = evil;
      report.findings[0].cause.message = evil;
      report.buildings[0].path = evil;
      await route.fulfill({ json: report });
    });
    await page.goto(hero);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('<img src=x');
    expect(await page.evaluate(() => (window as never as { hacked?: number }).hacked)).toBeUndefined();
  });
});

test.describe('accessibility', () => {
  for (const scheme of ['dark', 'light'] as const) {
    test(`no axe violations in ${scheme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/', hero, await findingPath(page), `${hero}/city`, `${hero}/city?view=list`, `${hero}/risk`, `${hero}/merge`, `${hero}/requests`, '/evaluation']) {
        await page.goto(path);
        await page.waitForTimeout(900);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((item) => `${path} ${item.id}: ${item.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' | ')}`)).toEqual([]);
      }
    });
  }

  test('nothing is wider than the screen', async ({ page }) => {
    test.setTimeout(180_000);
    for (const width of [390, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/', hero, await findingPath(page), `${hero}/city`, `${hero}/city?view=list`, `${hero}/risk`, `${hero}/merge`, `${hero}/requests`]) {
        await page.goto(path);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });

  test('reduced motion stops moving requests and flights', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${hero}/city?measure`);
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Everything', exact: true }).click();
    await page.waitForTimeout(150);
    const frames = () => page.evaluate(() => (window as never as { city: { drawn: number } }).city.drawn);
    const before = await frames();
    await page.waitForTimeout(600);
    expect(await frames()).toBe(before);
  });
});
