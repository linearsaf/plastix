# M3 · Data & Storage — Implementation Plan

> Eksekusi inline (superpowers:executing-plans), tanpa subagent. TDD; `pnpm check` hijau sebelum tiap commit.

**Goal:** skema PostgreSQL 18 + migrasi nyata (bukan `push --force`) + seed idempoten, dan abstraksi storage `fs` / R2 (`s3`), dengan test integrasi Testcontainers.

**Architecture:** `packages/db` (`@plastix/db`, Drizzle ORM 0.45 + `pg`, migrasi `drizzle-kit generate` di `packages/db/drizzle/`, `migrate()` programatik) dan `packages/storage` (`@plastix/storage`). Skema di-port dari `../plastix/packages/db/src/schema` lalu ditambah kebutuhan baru M1–M2. Client DB dibuat dari `loadEnv(databaseEnv)` — tanpa URL default.

**Spec:** PRD §12, master plan (peta port), backlog M3, DESIGN/PRODUCT (material ≠ warna, AMS 4 slot, finish filamen).

## Global Constraints

- Tanpa secret/URL default di kode; `DATABASE_URL` dari `@plastix/env`. Password di `DATABASE_URL` ditolak bila placeholder (backlog M3).
- Uang `integer` rupiah; berat gram `numeric`/`integer`; waktu detik `integer`; ukuran mm `numeric`.
- Enum Postgres untuk status (sesuai `@plastix/core` `ORDER_STATUSES`).
- Test integrasi memakai `@testcontainers/postgresql` (`postgres:18-alpine`) dan dilewati dengan pesan jelas bila Docker tidak ada (CI Linux punya Docker).

## Tasks

1. **`packages/db` skema + migrasi awal** — port 5 file skema; tambahan: `slice_results.orientation` (jsonb rotasi) + `profile_version`; `catalog_items.title_en/description_en`; `filaments.finish` (`matte|silk|metallic`); `order_items.slot_colors` (jsonb, ≤ 4 id filamen); tabel `refunds`, `funnel_events`, `shop_settings` (jam cetak/hari, hari kerja, libur, `dailyOrderCap`, `softLaunch`, allowlist email), `pricing_configs.payment_fee_reserve_pct` + `time_correction_factor` di `printers`; `drizzle-kit generate`. Test integrasi: migrasi berjalan di container kosong, tabel & enum ada.
2. **Seed idempoten** — P1S (256³, margin 6), nozzle 0,2/0,4/0,6/0,8 (aktif 0,4), 4 preset, 5 material (PLA/PETG/ABS/ASA/TPU, multi-warna hanya PLA/PETG), filamen contoh selaras `demo-filaments`, 12 kategori PRD §7, sinonim ID–EN, `pricing_configs` draf (`isConfigured=false`). Test: seed dua kali → jumlah baris sama.
3. **`packages/storage`** — port `fs-driver`/`s3-driver`/`keys` + test; tambah `verifyUploadSize(key, maxBytes)` via `HeadObject`/`stat`; skema `storageEnv` (discriminated `fs|s3`) di `@plastix/env`.
4. **Backlog M3** — placeholder guard password DB; `.env.example` override port; turbo `env`/`passThroughEnv` + task `build`; CI `timeout-minutes` + job integrasi; catatan `POSTGRES_PASSWORD` di CLAUDE.md.

Gerbang M3: migrasi + seed lolos di container, `pnpm check` + CI hijau.
