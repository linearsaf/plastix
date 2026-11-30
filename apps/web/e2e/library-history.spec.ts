import { expect, test } from '@playwright/test';
import { seedLibraryForE2e } from './seed-library.ts';

test.describe('library history', () => {
  test.beforeAll(async () => {
    await seedLibraryForE2e();
  });

  test('keeps loaded cards after opening a product and going back', async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto('/library?batas=1');
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();

    await page.getByRole('button', { name: 'Muat lebih banyak' }).click();
    const stand = page.getByRole('link', { name: /Stand HP Meja P1S/i }).first();
    const box = page.getByRole('link', { name: /Kotak Tutup 2 Bagian/i }).first();
    await expect(stand).toBeVisible({ timeout: 15_000 });
    await expect(box).toBeVisible({ timeout: 15_000 });

    await box.click();
    await expect(page).toHaveURL(/\/library\/kotak-tutup-2-bagian/);
    await expect(page.getByRole('heading', { name: 'Kotak Tutup 2 Bagian' })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/library(\?|$)/);
    await expect(stand).toBeVisible({ timeout: 15_000 });
    await expect(box).toBeVisible({ timeout: 15_000 });
  });

  test('going back after a material filter drops the filter and stays on the library', async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();

    await page.getByRole('button', { name: /^PETG/ }).first().click();
    await expect(page).toHaveURL(/material=PETG/);

    const rscRequests: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      const isRsc = req.headers().rsc !== undefined || url.searchParams.has('_rsc');
      if (url.pathname.endsWith('/library') && isRsc) rscRequests.push(req.url());
    });

    await page.goBack();
    await expect(page).toHaveURL(
      (url) => url.pathname.endsWith('/library') && !url.search.includes('material='),
    );
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();
    // Informational: how many RSC requests to /library the Back navigation triggered.
    await page.waitForTimeout(1000);
    console.log(`RSC_REQUESTS_ON_BACK=${rscRequests.length}`);
  });
});
