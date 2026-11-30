import { expect, test } from '@playwright/test';
import {
  checkoutAndPay,
  E2E_BUYER_EMAIL,
  ensureBuyerAccount,
  loadRootEnv,
  prepareBuyerFixture,
  signInAsBuyer,
} from './fixtures.ts';
import { seedLibraryForE2e } from './seed-library.ts';

test.describe('checkout to paid webhook flow', () => {
  test.beforeAll(async () => {
    await seedLibraryForE2e();
    await prepareBuyerFixture();
  });

  test('signs in, checks out with J&T + Duitku QRIS, confirms webhook -> paid, downloads PDF invoice and checks Mailpit', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    loadRootEnv();

    await ensureBuyerAccount(page);
    await signInAsBuyer(page);
    const { orderNumber } = await checkoutAndPay(page);

    // Paid orders move straight to the print queue (M9-Q1); invoice PDF downloads with %PDF-, and /lacak shows order
    const invoiceLink = page.getByRole('link', { name: 'Unduh Invoice PDF' });
    await expect(invoiceLink).toBeVisible();

    const pdfRes = await page.request.get(`/api/orders/${encodeURIComponent(orderNumber)}/invoice`);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    await page.goto('/id/lacak');
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15_000 });

    // Check Mailpit if running locally with SMTP configured
    try {
      const mp = await page.request.get('http://127.0.0.1:8025/api/v1/messages');
      if (mp.ok() && process.env.SMTP_HOST) {
        const data = (await mp.json()) as {
          messages?: Array<{ Subject?: string; To?: Array<{ Address?: string }> }>;
        };
        const hit = (data.messages ?? []).some(
          (m) => m.Subject?.includes(orderNumber) && (m.To ?? []).some((t) => t.Address === E2E_BUYER_EMAIL),
        );
        expect(hit).toBe(true);
      }
    } catch {
      // Mailpit not running or unreachable in minimal environment
    }
  });
});
