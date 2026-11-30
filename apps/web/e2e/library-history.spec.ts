import { expect, test } from '@playwright/test';
import { seedLibraryForE2e } from './seed-library.ts';

test.describe('library history', () => {
  test.beforeAll(async () => {
    await seedLibraryForE2e();
  });

  test('keeps loaded cards after opening a product and going back', async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto('/id/library?batas=1');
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

  test('returns to the card it opened after load more', async ({ page }) => {
    test.setTimeout(90_000);
    // A short window puts the grid below the fold, so the page has to scroll to reach the card.
    await page.setViewportSize({ width: 1280, height: 420 });

    await page.goto('/id/library?batas=1');
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();
    await page.getByRole('button', { name: 'Muat lebih banyak' }).click();
    const grid = page.getByTestId('library-grid');
    await expect(grid.getByRole('link')).toHaveCount(2, { timeout: 15_000 });

    const lastCard = grid.getByRole('link').last();
    const slug = (await lastCard.getAttribute('href'))?.split('/').pop() ?? '';
    expect(slug).not.toBe('');
    const opened = grid.locator(`a[href$="/${slug}"]`);
    await opened.scrollIntoViewIfNeeded();
    const scrolledTo = await page.evaluate(() => window.scrollY);
    expect(scrolledTo).toBeGreaterThan(0);

    await opened.click();
    await expect(page).toHaveURL(new RegExp(`/library/${slug}`));

    await page.goBack();
    await expect(page).toHaveURL(/\/library(\?|$)/);
    await expect(grid.getByRole('link')).toHaveCount(2, { timeout: 15_000 });
    await expect(opened).toBeInViewport();
  });

  test('going back after a material filter drops the filter and stays on the library', async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto('/id/library');
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();
    const count = page.getByText(/model ditemukan/);
    const unfilteredCount = (await count.textContent()) ?? '';

    const petg = page.getByRole('button', { name: /^PETG/ }).first();
    await petg.click();
    await expect(page).toHaveURL(/material=PETG/);
    await expect(petg).toHaveAttribute('aria-pressed', 'true');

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
    await expect(petg).toHaveAttribute('aria-pressed', 'false');
    await expect(count).toHaveText(unfilteredCount);
    // The restore is client side: Back between our own history entries asks the server for nothing.
    expect(rscRequests).toHaveLength(0);
  });

  test('the header Library link clears a filtered library', async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto('/id/library');
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();
    const count = page.getByText(/model ditemukan/);
    const unfilteredCount = await count.textContent();

    const petg = page.getByRole('button', { name: /^PETG/ }).first();
    await petg.click();
    await expect(page).toHaveURL(/material=PETG/);
    await expect(petg).toHaveAttribute('aria-pressed', 'true');
    await page
      .getByRole('button', { name: /^Organizer/ })
      .first()
      .click();
    await expect(page).toHaveURL(/kategori=/);
    await expect(count).toHaveText('1 model ditemukan');

    await page.getByRole('navigation').getByRole('link', { name: 'Library', exact: true }).click();
    await expect(page).toHaveURL(
      (url) => url.pathname.endsWith('/library') && !url.search.includes('material='),
    );
    await expect(petg).toHaveAttribute('aria-pressed', 'false');
    await expect(count).toHaveText(unfilteredCount ?? '');
  });
});
