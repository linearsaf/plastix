import { expect, test } from '@playwright/test';
import { cubeStl } from './cube-stl.ts';

// Every phase the result block can show between choosing a file and the price.
const WORKING =
  /^(Mengunggah file|Meminta slicing|Menunggu antrean slicing|Menyiapkan file|Memeriksa mesh dan slicing|Menyimpan hasil)$/;

test('uploads a model, shows slicing progress, then a provisional price', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/id/unggah');

  const choose = page.getByRole('button', { name: 'Pilih file', exact: true });
  await expect(choose).toBeDisabled();
  await page.getByRole('checkbox', { name: /^File ini milik saya/ }).check();
  await expect(choose).toBeEnabled();

  const chooser = page.waitForEvent('filechooser');
  await choose.click();
  // A fresh header per run gives a new SHA-256, so the worker really slices instead of hitting the cache.
  await (await chooser).setFiles({
    name: 'kubus-20mm.stl',
    mimeType: 'model/stl',
    buffer: cubeStl(20, `${Date.now()}`),
  });

  const result = page.getByRole('region', { name: 'Hasil slicing' });
  await expect(result.getByRole('progressbar', { name: WORKING })).toBeVisible();
  await expect(result.getByText('Harga sementara', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(result.getByText(/^Rp\s\d{1,3}(\.\d{3})*$/)).toBeVisible();
});
