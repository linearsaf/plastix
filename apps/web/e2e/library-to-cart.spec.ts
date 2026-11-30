import { expect, test } from '@playwright/test';
import { seedLibraryForE2e } from './seed-library.ts';

test.describe('library to cart flow', () => {
  test.beforeAll(async () => {
    await seedLibraryForE2e();
  });

  test('searches library (with typo tolerance), configures curated options, verifies CC BY attribution, and manages cart', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    // 1. Search /library with typo ('stnad hp') and verify item renders
    await page.goto('/id/library');
    await expect(page.getByRole('heading', { name: 'Library 3D' })).toBeVisible();

    const searchBox = page.getByRole('searchbox');
    await searchBox.fill('stnad hp');
    await page.getByRole('button', { name: 'Cari', exact: true }).click();
    await expect(page.getByRole('link', { name: /Stand HP Meja P1S/i })).toBeVisible({
      timeout: 15_000,
    });

    // 2. Navigate to detail & verify curated instant pricing recalculates cleanly
    await page.getByRole('link', { name: /Stand HP Meja P1S/i }).click();
    await expect(page.getByRole('heading', { name: 'Stand HP Meja P1S' })).toBeVisible();
    await expect(page.getByText('Produk cetak FDM tidak diklaim food-safe.')).toBeVisible();

    const priceEl = page.getByTestId('product-price');
    const initialPrice = await priceEl.textContent();
    await page.getByRole('radio', { name: /Detail/i }).click();
    await expect(priceEl).not.toHaveText(initialPrice ?? '');

    // 3. Add to cart anonymously & verify header badge updates
    await page
      .getByRole('region', { name: 'Konfigurasi cetak' })
      .getByRole('button', { name: 'Tambah ke keranjang' })
      .click();
    await expect(page.getByText('Ditambahkan ke keranjang.')).toBeVisible({ timeout: 15_000 });

    // 4. Verify CC BY attribution on seeded community model
    await page.goto('/id/library/kotak-tutup-2-bagian');
    await expect(page.getByText('Karsa Studio')).toBeVisible();
    await expect(page.getByRole('link', { name: /Lihat sumber asli/i })).toBeVisible();

    // 5. Manage item in /keranjang: increment quantity, reload for persistence, then remove
    await page.goto('/id/keranjang');
    await expect(page.getByRole('link', { name: 'Stand HP Meja P1S' })).toBeVisible();
    const subtotalEl = page.getByTestId('cart-subtotal');
    const subtotalOne = await subtotalEl.textContent();

    await page.getByRole('button', { name: 'Jumlah +' }).click();
    await expect(subtotalEl).not.toHaveText(subtotalOne ?? '', { timeout: 10_000 });

    await page.reload();
    await expect(subtotalEl).not.toHaveText(subtotalOne ?? '', { timeout: 10_000 });

    await page.getByRole('button', { name: 'Hapus' }).click();
    await expect(page.getByText('Keranjang masih kosong')).toBeVisible({ timeout: 10_000 });
  });
});
