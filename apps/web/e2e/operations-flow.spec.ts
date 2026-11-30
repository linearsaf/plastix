import { randomInt } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  checkoutAndPay,
  ensureBuyerAccount,
  loadRootEnv,
  prepareBuyerFixture,
  prepareOperatorFixture,
  signIn,
  signInAsBuyer,
} from './fixtures.ts';
import { seedLibraryForE2e } from './seed-library.ts';

const VIEWPORT = { width: 390, height: 844 };
const MAILPIT = 'http://127.0.0.1:8025';

test.use({ viewport: VIEWPORT });

test.describe('operations flow: paid -> production -> QC -> shipped -> auto-completed', () => {
  test.beforeAll(async () => {
    loadRootEnv();
    await seedLibraryForE2e();
    await prepareBuyerFixture();
  });

  test('operator prints, packs and ships with a simulator AWB; tracking refresh completes the order', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);

    // 1. Buyer pays: the order lands in the print queue.
    await ensureBuyerAccount(page);
    await signInAsBuyer(page);
    const { orderNumber } = await checkoutAndPay(page);

    // The operator gets a separate browser context so both sessions stay signed in.
    const operatorContext = await browser.newContext({
      baseURL: 'http://localhost:3000',
      locale: 'id-ID',
      viewport: VIEWPORT,
    });
    try {
      const operator = await operatorContext.newPage();
      const credentials = await prepareOperatorFixture(operator);
      await signIn(operator, credentials.email, credentials.password);

      // 2. Production: start the print, then finish it with the actual weight and time.
      await operator.goto('/id/admin/production');
      const card = operator.getByRole('listitem').filter({ has: operator.getByText(orderNumber) });
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.getByRole('button', { name: 'Mulai cetak' }).click();
      await operator.getByRole('button', { name: 'Catat mulai cetak' }).click();

      await expect(card.getByRole('button', { name: 'Selesai', exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await card.getByRole('button', { name: 'Selesai', exact: true }).click();
      await operator.getByLabel('Berat aktual').fill('42,5');
      await operator.locator('#time-hours').fill('1');
      await operator.locator('#time-minutes').fill('20');
      await operator.getByRole('button', { name: 'Simpan & potong stok' }).click();
      await expect(card).toHaveCount(0, { timeout: 15_000 });

      // 3. Order detail: QC passes (Dikemas), then ship with a simulator AWB that the tracker reports delivered.
      await operator.goto(`/id/admin/orders/${orderNumber}`);
      const header = operator.locator('header');
      await expect(header.getByText('Pemeriksaan kualitas', { exact: true })).toBeVisible();
      await operator.getByRole('button', { name: 'Lolos QC, tandai Dikemas' }).click();
      await expect(header.getByText('Dikemas', { exact: true })).toBeVisible({ timeout: 15_000 });

      const awb = `SIMDLV${randomInt(10_000_000, 100_000_000)}`;
      await operator.getByLabel('Nomor resi J&T').fill(awb);
      await operator.getByRole('button', { name: 'Tandai dikirim' }).click();
      await expect(header.getByText('Dikirim J&T', { exact: true })).toBeVisible({ timeout: 15_000 });

      // 4. Refresh tracking; the worker's simulator reports delivery and completes the order.
      await operator.getByRole('button', { name: 'Perbarui' }).click();
      await expect(operator.getByText(/Permintaan cek dikirim ke J&T/)).toBeVisible({ timeout: 10_000 });
      await expect
        .poll(
          async () => {
            try {
              await operator.reload();
              return await header.getByText('Selesai', { exact: true }).isVisible();
            } catch {
              return false; // transient navigation failure: poll again
            }
          },
          { timeout: 30_000, intervals: [2_000, 3_000] },
        )
        .toBe(true);

      // 5. Mailpit holds the "received" email for the buyer. Mandatory: CI publishes the Mailpit
      // HTTP API on 127.0.0.1:8025 (ci.yml); a transient network error only retries the poll.
      const query = `to:e2e-buyer@plastix.test subject:"${orderNumber} sudah diterima"`;
      await expect
        .poll(
          async () => {
            try {
              const res = await page.request.get(
                `${MAILPIT}/api/v1/search?query=${encodeURIComponent(query)}`,
              );
              if (!res.ok()) return 0;
              const data = (await res.json()) as { messages_count?: number; total?: number };
              return data.messages_count ?? data.total ?? 0;
            } catch {
              return 0;
            }
          },
          { timeout: 30_000, intervals: [1_000, 2_000] },
        )
        .toBeGreaterThan(0);

      // 6. Buyer sees the completed order, the courier status and the copy-AWB button.
      await page.goto(`/id/pesanan/${orderNumber}`);
      await expect(page.getByTestId('order-status-badge')).toHaveText('Selesai', { timeout: 15_000 });
      await expect(page.getByText('Status kurir terakhir')).toBeVisible();
      await expect(page.getByText(awb)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Salin resi' })).toBeVisible();
    } finally {
      await operatorContext.close();
    }
  });
});
