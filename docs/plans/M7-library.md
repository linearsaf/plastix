# M7 · Library — Implementation Plan

> Eksekusi bertahap, TDD (`pnpm check` hijau sebelum tiap commit). Mengikuti `PRD-website-toko-3d-print.md` §7, ADR 0003 (`CURATED_PRESLICE`), dan Clean Industrial-Tech design system (60-30-10 + Apple Squircles).

**Goal:** Menghadirkan katalog model siap cetak di `/library` (pencarian full-text Meilisearch toleran typo & sinonim ID↔EN, filter/sort/paginasi tersinkron URL, log pencarian nihil), halaman detail `/library/[slug]` (galeri foto + viewer 3D GLB ringan, konfigurator kombinasi dikurasi dengan harga instan & ETA, atribusi CC BY), halaman `/keranjang` awal + badge header real-time, serta manajemen katalog admin (`/admin/catalog` CRUD + bulk import ZIP+CSV + pre-slice).

## Tasks

1. **[ ] Task 1 — Core Bulk CSV Parser & `@plastix/search` (`packages/core`, `packages/search`)**
   - Port & perluas parser CSV bulk import ke `packages/core/src/catalog/bulk-csv.ts` (+ unit tests).
   - Buat paket internal `@plastix/search` untuk Meilisearch v1.58 (`ensureCatalogIndex`, sinonim ID↔EN dari DB, filter/sort/facet `searchCatalog`, `syncCatalogItem`, `reindexCatalog`) dengan unit test & integration test Testcontainers.

2. **[ ] Task 2 — Cart Foundation API, ETA Helper & Live Header Badge (`apps/web`)**
   - `apps/web/src/lib/server/eta.ts` + `apps/web/src/lib/server/cart.ts` (`getCartSnapshot`, `addLibraryItemToCart`, `updateCartItem`, `deleteCartItem`) dengan penggabungan item duplikat dan funnel event `cart_added`.
   - Route `/api/cart` (`GET`, `POST`) dan `/api/cart/items/[id]` (`PATCH`, `DELETE`) serta sinkronisasi badge keranjang di `SiteHeader`.

3. **[ ] Task 3 — Public Library Query Service, Search Miss Logging, Cache Tags & Media Route (`apps/web`)**
   - Lazy Meilisearch client (`src/lib/server/search.ts`) + layanan `src/lib/server/library.ts` (Meilisearch + SQL fallback, `listCategoriesTree` via `unstable_cache`, `logSearchMiss`, `getPublishedCatalogItem`, `revalidateCatalog` via `revalidateTag`).
   - Route `/api/library`, `/api/library/suggest`, dan `/api/catalog/media` (hanya `catalog/` dan `previews/`).

4. **[ ] Task 4 — Preview GLB Generation & Worker Preslice + Meilisearch Sync (`services/slicer-sandbox`, `apps/worker`)**
   - `export_preview_glb` + IPC action `make_preview` di `services/slicer-sandbox` (rebuild container & `pytest`).
   - `makePreview` di worker transport, `enqueueCatalogPreslice`, dan hook sinkronisasi Meilisearch saat job `preslice` selesai.

5. **[ ] Task 5 — Admin Catalog CRUD, Bulk Import ZIP+CSV & `/admin/catalog` (`apps/web`)**
   - `src/lib/server/admin-catalog.ts` (role `catalog: ['read' | 'write']`, gerbang publikasi `checkLicense` + `ipCleared` + `noFoodSafeClaim` + minimal 1 curated slice, audit log, bulk ZIP+CSV import via `fflate`).
   - API `/api/admin/catalog/**` dan UI `/admin/catalog` + tautan dari `/admin`.

6. **[ ] Task 6 — Public Library Listing (`/library`) & Ctrl+K Catalog Integration (`apps/web`)**
   - Tambah terjemahan `library.*`, `cart.*`, `adminCatalog.*` di `messages/{id,en}.json`.
   - SSR `/library`, filter sidebar + bottom sheet mobile, kontrol sort segmented, kartu `.sq-tile`, tombol "Muat lebih banyak" tersinkron URL, dan live suggest Meilisearch di `CommandDialog` (Ctrl+K).

7. **[ ] Task 7 — Product Detail (`/library/[slug]`), 3D GLB Viewer, Curated Configurator & `/keranjang` (`apps/web`)**
   - Viewer 3D GLB ringan (`GLTFLoader` + R3F di `.sq-stage`), halaman `/library/[slug]` (galeri, konfigurator `.sq-panel .surface-glacier` dengan harga instan + ETA + multi-warna AMS bila mendukung, atribusi CC BY), serta halaman `/keranjang` fungsional.

8. **[ ] Task 8 — E2E #2 (`library -> keranjang`), CI Meilisearch Setup & Visual QA**
   - Helper fixture idempoten `e2e/seed-library.ts`, skenario Playwright `e2e/library-to-cart.spec.ts`, konfigurasi Meilisearch di `.github/workflows/ci.yml`, verifikasi `pnpm check`, `next build`, `pnpm e2e`, dan pemeriksaan screenshot 390px & 1440px.
