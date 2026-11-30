import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { addresses, cartItems, carts, createDb, orders, shopSettings, user } from '@taktils/db';
import { sign } from '@taktils/duitku';
import { eq } from 'drizzle-orm';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');

export const E2E_BUYER_EMAIL = 'e2e-buyer@taktils.test';
export const E2E_BUYER_PASSWORD = 'TaktilsE2ePassword!1';
export const E2E_BUYER_NAME = 'E2E Pembeli';

const E2E_OPERATOR_EMAIL = 'e2e-operator@taktils.test';
const E2E_OPERATOR_PASSWORD = 'TaktilsE2eOperator!1';
const E2E_OPERATOR_NAME = 'E2E Operator';

/** Loads the repo-root `.env` into `process.env` without overriding values that are already set. */
export function loadRootEnv(): void {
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

function databaseUrl(): string {
  loadRootEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  return url;
}

/** Allowlists the buyer for checkout and wipes its carts, orders and addresses. */
export async function prepareBuyerFixture(): Promise<void> {
  const { db, close } = createDb(databaseUrl());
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

async function markEmailVerified(email: string): Promise<void> {
  const { db, close } = createDb(databaseUrl());
  try {
    await db.update(user).set({ emailVerified: true }).where(eq(user.email, email));
  } finally {
    await close();
  }
}

/** Registers the buyer when missing and verifies the email; leaves the browser context without cookies. */
export async function ensureBuyerAccount(page: Page): Promise<void> {
  await page.request.post('/api/auth/sign-up/email', {
    data: { name: E2E_BUYER_NAME, email: E2E_BUYER_EMAIL, password: E2E_BUYER_PASSWORD },
  });
  await page.context().clearCookies();
  await markEmailVerified(E2E_BUYER_EMAIL);
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/id/masuk');
  // A leftover session redirects away from /masuk; fail here instead of waiting on the field.
  await expect(page.getByLabel('Email')).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Email').fill(email);
  await page.getByRole('textbox', { name: 'Kata sandi' }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.endsWith('/masuk'), { timeout: 15_000 });
}

export const signInAsBuyer = (page: Page) => signIn(page, E2E_BUYER_EMAIL, E2E_BUYER_PASSWORD);

/**
 * Registers the operator when missing (Better Auth sign-up), then makes it a verified `operator`
 * directly in the database. The page's browser context is left without cookies.
 */
export async function prepareOperatorFixture(page: Page): Promise<{ email: string; password: string }> {
  await page.request.post('/api/auth/sign-up/email', {
    data: { name: E2E_OPERATOR_NAME, email: E2E_OPERATOR_EMAIL, password: E2E_OPERATOR_PASSWORD },
  });
  // A fresh sign-up opens a session and /masuk redirects signed-in users. Clear the cookies rather
  // than calling sign-out: the production build rejects a cookie-bearing POST without an Origin
  // header, so an API sign-out silently keeps the session (CI starts from an empty database).
  await page.context().clearCookies();
  const { db, close } = createDb(databaseUrl());
  try {
    const updated = await db
      .update(user)
      .set({ role: 'operator', emailVerified: true })
      .where(eq(user.email, E2E_OPERATOR_EMAIL))
      .returning({ id: user.id });
    if (updated.length === 0) throw new Error('E2E operator account was not created');
  } finally {
    await close();
  }
  return { email: E2E_OPERATOR_EMAIL, password: E2E_OPERATOR_PASSWORD };
}

/**
 * Signed-in buyer: cart -> checkout (J&T EZ + Duitku QRIS) -> signed Duitku webhook. Resolves once
 * the order page shows it in the print queue.
 */
export async function checkoutAndPay(page: Page): Promise<{ orderNumber: string }> {
  await page.goto('/id/library/stand-hp-meja-p1s');
  // On phones the sticky buy bar repeats the CTA; use the one in the configurator.
  await page
    .getByRole('region', { name: 'Konfigurasi cetak' })
    .getByRole('button', { name: 'Tambah ke keranjang' })
    .click();
  await expect(page.getByText('Ditambahkan ke keranjang.')).toBeVisible({ timeout: 15_000 });

  await page.goto('/id/keranjang');
  await expect(page.getByRole('link', { name: 'Stand HP Meja P1S' })).toBeVisible();
  await page.getByRole('link', { name: 'Lanjut ke checkout' }).click();
  await page.waitForURL('**/checkout', { timeout: 15_000 });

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

  await expect(page.getByTestId('payment-qr-svg')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Sisa waktu bayar:/)).toBeVisible();
  await expect(page.getByTestId('order-status-badge')).toHaveText('Menunggu pembayaran');

  const orderRes = await page.request.get(`/api/orders/${encodeURIComponent(orderNumber)}`);
  expect(orderRes.ok()).toBe(true);
  const { order } = (await orderRes.json()) as {
    order: { totalIdr: number; payment: { gatewayRef: string | null } | null };
  };

  const useRealDuitku = Boolean(process.env.DUITKU_API_KEY && process.env.DUITKU_MERCHANT_CODE);
  const merchantCode = useRealDuitku ? (process.env.DUITKU_MERCHANT_CODE as string) : 'DS_DEV_TAKTILS';
  const apiKey = useRealDuitku ? (process.env.DUITKU_API_KEY as string) : 'dev-duitku-sandbox-key-32chars!!';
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

  await page.getByRole('button', { name: 'Cek status pembayaran' }).click();
  await expect(page.getByTestId('order-status-badge')).toHaveText('Masuk antrean cetak', {
    timeout: 15_000,
  });
  return { orderNumber };
}
