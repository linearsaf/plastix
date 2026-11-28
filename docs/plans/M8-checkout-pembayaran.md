# M8 · Keranjang, Checkout, Pembayaran & Pengiriman — Implementation Plan

> Eksekusi bertahap, TDD (`pnpm check` hijau sebelum tiap commit). Mengikuti `PRD-website-toko-3d-print.md` §8, ADR 0002 (Duitku API langsung HMAC-SHA256), ADR 0004 (berat kirim volumetrik), dan Clean Industrial-Tech design system.

**Goal:** Menghadirkan alur belanja lengkap end-to-end: keranjang campuran (Upload + Library) dengan penahanan review/kedaluwarsa, checkout dengan alamat & pencarian tujuan RajaOngkir Komerce v1 + ongkir J&T + ETA, pembayaran langsung Duitku (QRIS SVG, VA salin, e-wallet, countdown 24 jam), webhook `/api/webhooks/duitku` yang memicu antrean job produksi + invoice PDF + email dwibahasa, serta scheduler kadaluarsa 24 jam di worker.

## Tasks

1. **[x] Task 1 — Package Foundations (`packages/env`, `packages/duitku`, `packages/mail`, `packages/auth`, `packages/core`, `apps/web`)**
   - Tambah `duitkuEnv` & `rajaongkirEnv` di `@plastix/env` dan dokumentasikan di `.env.example`.
   - Tambah `qrString` di `InquiryResponse` (`@plastix/duitku`).
   - Tambah dukungan attachment + template email pesanan dwibahasa (`awaiting_payment`, `paid` + PDF, `expired`) di `@plastix/mail`.
   - Deduplikasi item identik saat merge keranjang anonim di `@plastix/auth` (`mergeAnonymousData`).
   - Tambah generator `generateInvoicePdf` berbasis `pdf-lib` di `@plastix/core` + dependency `qrcode` di `apps/web`.

2. **[x] Task 2 — Mixed Cart (`UPLOAD_PRINT` + `LIBRARY_PRINT`), Hold State & `/unggah` CTA**
   - Kembalikan `modelFileId`, `sliceResultId`, `assessmentId` pada `QuoteResult`.
   - Dukung item `UPLOAD_PRINT` & penandaan `needsReview` / `quoteExpired` di `cart.ts` + `/api/cart`.
   - Tambah tombol "Tambah ke keranjang" di `/unggah` (`ResultPanel`) dan penahan checkout + tombol lanjut ke `/checkout` di `/keranjang`.

3. **[x] Task 3 — Shipping Service (RajaOngkir J&T + Volumetrik), Address Book & Payment Methods API**
   - Layanan pengiriman di `apps/web/src/lib/server/shipping.ts` (`billableWeightGrams`, cache pencarian tujuan, tarif J&T, CRUD alamat).
   - Runtime Duitku lazy di `apps/web/src/lib/server/duitku.ts` (API nyata saat kredensial tersedia, simulator lokal deterministik non-produksi saat belum diset).
   - Route `/api/shipping/destinations`, `/api/shipping/rates`, `/api/addresses`, `/api/addresses/[id]`, dan `/api/checkout/methods`.

4. **[x] Task 4 — Checkout Order Creation, Duitku Webhook, Production Jobs & Invoice PDF**
   - `apps/web/src/lib/server/orders.ts` (`createCheckoutOrder` dengan cek `emailVerified` + `softLaunch` allowlist + lock harga, `processDuitkuWebhook` dengan IP allowlist + HMAC + idempoten + nominal + `checkStatus` + enqueue `productionJobs` + PDF + email).
   - Route `/api/checkout`, `/api/orders`, `/api/orders/[orderNumber]`, `/api/orders/[orderNumber]/invoice`, `/api/webhooks/duitku`.

5. **[x] Task 5 — Worker Unpaid-Order Expiry Scheduler (`packages/queue`, `apps/worker`)**
   - Export `QUEUE_MAINTENANCE` di `@plastix/queue`.
   - `expireUnpaidOrders` di `@plastix/worker` + BullMQ `upsertJobScheduler` setiap 5 menit (`tz: 'Asia/Jakarta'`) + email pembatalan otomatis.

6. **[x] Task 6 — Checkout UI (`/checkout`), Order/Payment (`/pesanan/[orderNumber]`), `/lacak` & `/akun`**
   - Route i18n (`/checkout`, `/pesanan/[orderNumber]` / `/en/orders/[orderNumber]`), proteksi `proxy.ts`, pesan `id`/`en`.
   - Halaman checkout, halaman bayar Duitku (QR SVG, salin VA, e-wallet, countdown 24 jam, polling status, unduh PDF), serta `/lacak`.

7. **[x] Task 7 — E2E #3 (`checkout -> callback sandbox -> Dibayar`), Full Verification & Visual QA**
   - `apps/web/e2e/checkout-to-paid.spec.ts` (sampai verifikasi invoice PDF & email Mailpit).
   - Verifikasi `pnpm check`, `pnpm --filter @plastix/web build`, `pnpm e2e` (semua 3 E2E), dan QA visual `390px` & `1440px`.
