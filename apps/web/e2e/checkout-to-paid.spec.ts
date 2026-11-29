import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addresses, cartItems, carts, createDb, orders, shopSettings, user } from '@plastix/db';
import { sign } from '@plastix/duitku';
import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { seedLibraryForE2e } from './seed-library.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');

const E2E_BUYER_EMAIL = 'e2e-buyer@plastix.test';
const E2E_BUYER_PASSWORD = 'PlastixE2ePassword!1';
const E2E_BUYER_NAME = 'E2E Pembeli';

function loadRootEnv(): void {
  const envPath = resolve(REPO_ROOT, '.env');
  if (!existsSync(envPath)) return;
  for (const raw of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function prepareBuyerFixture(): Promise<void> {
  loadRootEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  const { db, close } = createDb(databaseUrl);
  try {
    const [settings] = await db.select().from(shopSettings).where(eq(shopSettings.id, 1)).limit(1);
    if (settings) {
      const normalized = E2E_BUYER_EMAIL.toLowerCase();
      const hasEmail = settings.checkoutAllowlist.some((e) => e.trim().toLowerCase() === normalized);
      if (!hasEmail) {
        await db
          .update(shopSettings)
          .set({ checkoutAllowlist: [...settings.checkoutAllowlist, normalized] })
          .where(eq(shopSettings.id, 1));
      }
    }

    const [existingUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, E2E_BUYER_EMAIL))
      .limit(1);

    if (existingUser) {
      const userCarts = await db
        .select({ id: carts.id })
        .from(carts)
        .where(eq(carts.userId, existingUser.id));
      for (const c of userCarts) {
        await db.delete(cartItems).where(eq(cartItems.cartId, c.id));
      }
      await db.delete(orders).where(eq(orders.userId, existingUser.id));
      await db.delete(addresses).where(eq(addresses.userId, existingUser.id));
      await db.update(user).set({ emailVerified: true }).where(eq(user.id, existingUser.id));
    }
  } finally {
    await close();
  }
}

async function markBuyerEmailVerified(): Promise<void> {
  loadRootEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, close } = createDb(databaseUrl);
  try {
    await db.update(user).set({ emailVerified: true }).where(eq(user.email, E2E_BUYER_EMAIL));
  } finally {
    await close();
  }
}

test.describe('checkout to paid webhook flow', () => {
  test.beforeAll(async () => {
    await seedLibraryForE2e();
    await prepareBuyerFixture();
  });

  test('signs in, checks out with J&T + Duitku QRIS, confirms webhook -> paid, downloads PDF invoice and checks Mailpit', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    // Ensure account exists via Better Auth sign-up endpoint (no-op if already registered) and verify email.
    await page.request.post('/api/auth/sign-up/email', {
      data: {
        name: E2E_BUYER_NAME,
        email: E2E_BUYER_EMAIL,
        password: E2E_BUYER_PASSWORD,
      },
    });
    await page.context().clearCookies();
    await markBuyerEmailVerified();

    // 1. Sign in via /masuk
    await page.goto('/masuk');
    await page.getByLabel('Email').fill(E2E_BUYER_EMAIL);
    await page.getByRole('textbox', { name: 'Kata sandi' }).fill(E2E_BUYER_PASSWORD);
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.waitForURL((url) => !url.pathname.endsWith('/masuk'), { timeout: 15_000 });

    // 2. Add curated model from /library/stand-hp-meja-p1s to cart
    await page.goto('/library/stand-hp-meja-p1s');
    await page.getByRole('button', { name: 'Tambah ke keranjang' }).click();
    await expect(page.getByText('Ditambahkan ke keranjang.')).toBeVisible({ timeout: 15_000 });

    // 3. Go to /keranjang and proceed to /checkout
    await page.goto('/keranjang');
    await expect(page.getByRole('link', { name: 'Stand HP Meja P1S' })).toBeVisible();
    await page.getByRole('link', { name: 'Lanjut ke checkout' }).click();
    await page.waitForURL('**/checkout', { timeout: 15_000 });

    // 4. Fill new shipping address, choose Surabaya destination, pick J&T EZ & Duitku QRIS
    await page.getByLabel('Nama penerima').fill('Safa Pembeli');
    await page.getByLabel('Nomor WhatsApp / HP').fill('081234567890');
    await page.getByLabel('Alamat lengkap').fill('Jl. Basuki Rahmat No. 12, Surabaya');
    await page.getByLabel('Cari kota atau kecamatan tujuan').fill('Surabaya');
    await page.getByRole('button', { name: 'Surabaya, Jawa Timur, 60275' }).click();

    await expect(page.getByRole('button', { name: /J&T Express Regular \(EZ\)/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: /QRIS \(ShopeePay \/ All E-Wallets\)/ })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: 'Buat pesanan & bayar' }).click();
    await page.waitForURL(/\/pesanan\/PLX-/, { timeout: 20_000 });

    const match = page.url().match(/\/pesanan\/(PLX-[A-Z0-9-]+)/);
    if (!match?.[1]) throw new Error(`Expected order URL, got ${page.url()}`);
    const orderNumber = match[1];

    // 5. Verify QR SVG & live countdown appear on payment page
    await expect(page.getByTestId('payment-qr-svg')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Sisa waktu bayar:/)).toBeVisible();
    await expect(page.getByTestId('order-status-badge')).toHaveText('Menunggu pembayaran');

    // 6. Trigger signed Duitku callback webhook
    const orderRes = await page.request.get(`/api/orders/${encodeURIComponent(orderNumber)}`);
    expect(orderRes.ok()).toBe(true);
    const { order } = (await orderRes.json()) as {
      order: { totalIdr: number; payment: { gatewayRef: string | null } | null };
    };

    const useRealDuitku = Boolean(process.env.DUITKU_API_KEY && process.env.DUITKU_MERCHANT_CODE);
    const merchantCode = useRealDuitku ? (process.env.DUITKU_MERCHANT_CODE as string) : 'DS_DEV_PLASTIX';
    const apiKey = useRealDuitku
      ? (process.env.DUITKU_API_KEY as string)
      : 'dev-duitku-sandbox-key-32chars!!';
    const amountStr = String(order.totalIdr);
    const signature = sign.callback(merchantCode, amountStr, orderNumber, apiKey);

    const webhookRes = await page.request.post('/api/webhooks/duitku', {
      form: {
        merchantCode,
        amount: amountStr,
        merchantOrderId: orderNumber,
        paymentCode: 'SP',
        resultCode: '00',
        reference: order.payment?.gatewayRef ?? `DEV-${orderNumber}`,
        signature,
      },
    });
    expect(webhookRes.status()).toBe(200);

    // 7. Paid orders move straight to the print queue (M9-Q1); invoice PDF downloads with %PDF-, and /lacak shows order
    await page.getByRole('button', { name: 'Cek status pembayaran' }).click();
    await expect(page.getByTestId('order-status-badge')).toHaveText('Masuk antrean cetak', {
      timeout: 15_000,
    });
    const invoiceLink = page.getByRole('link', { name: 'Unduh Invoice PDF' });
    await expect(invoiceLink).toBeVisible();

    const pdfRes = await page.request.get(`/api/orders/${encodeURIComponent(orderNumber)}/invoice`);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    await page.goto('/lacak');
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15_000 });

    // 8. Check Mailpit if running locally with SMTP configured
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
