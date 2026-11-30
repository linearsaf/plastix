# M10a · Retensi G-code, Pelacakan Resi & Tindak Lanjut M9 — Rencana Implementasi

> **Untuk agen pelaksana:** WAJIB memakai sub-skill `superpowers:subagent-driven-development` (direkomendasikan) atau `superpowers:executing-plans` untuk menjalankan rencana ini task demi task. Langkah memakai checkbox (`- [ ]`).

> Eksekusi di branch `m10a/retensi-lacak`, TDD, `pnpm fix && pnpm check` hijau sebelum tiap commit (satu commit per task), lalu `gh pr checks` hijau sebelum task terakhir dinyatakan selesai. Mengikuti PRD §8 (status, resi, lacak), §10 (retensi), §12 (model data), `DESIGN.md`, dan keputusan Saf 29 Nov 2026 di bawah.

**Goal:** Pesanan yang Selesai melepas G-code pelanggan setelah 30 hari, pengiriman J&T terlacak otomatis sampai pesanan Selesai sendiri, alur operasional admin terbukti lewat E2E #4 di 390 px, dan 7 temuan review M9 tertutup. M10b (infra, deploy, R2, SMTP produksi, security review, kalibrasi fisik, soft launch) digrill terpisah setelah M10a di-merge.

**Architecture:** Kolom baru di migrasi `0005` (`orders.closed_at`, `slice_results.gcode_purged_at`, kolom pelacakan di `shipments`). Retensi G-code dan pelacakan resi berjalan di worker (`QUEUE_MAINTENANCE`), mengikuti pola `expire-orders.ts`: `transition()` dari `@plastix/core` + insert `audit_logs` langsung + email `@plastix/mail`. Web hanya memicu job maintenance (pola `triggerRetentionNow`), jadi logika auto-Selesai hanya ada di satu tempat. Simulator lacak resi hidup di worker dengan gerbang `devSimulatorsAllowed` yang dipindah ke `@plastix/env`.

**Tech Stack:** Node 26, TypeScript 7, Drizzle 0.45 + PostgreSQL 18, BullMQ 6 + Valkey 9, Next.js 16.4, next-intl 4.14, Vitest 5 + Testcontainers, Playwright.

**Spec:** `PRD-website-toko-3d-print.md` (§8, §10, §12), `docs/plans/backlog.md` (bagian M10), keputusan di bawah.

## Keputusan Saf (grilling 29 Nov 2026)

| # | Keputusan |
|---|---|
| M10-Q1 | **M10 dipecah.** M10a = kode yang bisa selesai tanpa akun/VPS/cetak fisik. M10b = infra & peluncuran, digrill setelah M10a di-merge. Skrip migrasi `fs → R2` ikut M10b. |
| M10-Q2 | **Retensi G-code = hapus file, simpan baris.** Hanya untuk `slice_results` milik `model_files` `UPLOAD` (data pelanggan, UU PDP). G-code dihapus bila slice berumur > 30 hari, tidak dipakai baris keranjang, dan tidak dipakai pesanan yang masih aktif atau yang ditutup (Selesai/Batal) kurang dari 30 hari lalu. Baris tetap ada (berat/waktu untuk kalibrasi dan harga), ditandai `gcode_purged_at`. Digabung ke job `retention-uploads` 03:00. |
| M10-Q3 | **G-code item library sudah ada, pertahankan.** Fakta: `processSlice` mengunggah G-code untuk semua sumber termasuk pre-slice, dan `sliceResultId` item library sudah mengalir keranjang → `order_items` → `production_jobs` sejak M7. Tidak ada slice saat Dibayar. Tambah test regresi dan perbarui ADR 0003 (teks "hanya berat dan waktu yang disimpan" keliru). G-code kurasi library tidak kena retensi. |
| M10-Q4 | **Cetak ulang setelah retensi:** tombol "Slice ulang" di kartu job produksi memicu re-slice dari file model; nonaktif dengan alasan bila file model sudah dihapus. |
| M10-Q5 | **Pelacakan resi = scheduler + tombol.** Worker mengecek shipment Dikirim pukul 07, 11, 15, 19 WIB. Tombol "Perbarui" di detail pesanan admin (throttle 10 menit). `delivered` → pesanan otomatis Selesai (audit aktor `system`). Shipment tanpa perubahan 14 hari diberi tanda di admin. |
| M10-Q6 | **Pelanggan melihat status kurir terakhir** + nomor resi yang bisa disalin + tautan ke situs J&T, tanpa timeline penuh. Timeline penuh hanya di admin. |
| M10-Q7 | **Email Selesai** dua bahasa, dikirim saat Selesai otomatis maupun manual: pesanan diterima, invoice tersedia, ajakan "Pesan lagi". |
| M10-Q8 | **Review harga kedaluwarsa, dua jalan:** pelanggan menekan "Minta review ulang" di keranjang (review kembali ke antrean, harga lama jadi saran); admin memperpanjang langsung dari tab "Kedaluwarsa" di `/admin/reviews`. |
| M10-Q9 | **"Pesan lagi" berulang menambah jumlah** pada baris upload yang sama, tidak membuat baris baru. |
| M10-Q10 | **Perbaikan kecil disetujui:** filter `paid` di `/admin/orders`, durasi cetak di keranjang dikali jumlah, alasan gerbang kalibrasi berupa kode yang diterjemahkan, `original_filename` dianonimkan saat file dihapus (+ backfill). |
| M10-Q11 | **E2E #4 lewat simulator lacak:** status delivered dari simulator memicu auto-Selesai. Simulator hanya aktif bila `devSimulatorsAllowed`. |
| M10-Q12 | **Hardening CI ikut M10a:** action dipin ke commit SHA, `persist-credentials: false`, `cancel-in-progress` hanya untuk PR. |

### Default teknis (tidak ditanyakan, ikut konvensi repo)

- **Komerce lacak resi (Context7 `/websites/komerceapi_readme_io_reference`):** `POST https://rajaongkir.komerce.id/api/v1/track/waybill?awb=<awb>&courier=jnt`, header `key`, tanpa body. Respons `data.delivered` (boolean), `data.summary.status`, `data.delivery_status.{pod_date,pod_time}`, `data.manifest[]` (`manifest_description`, `manifest_date`, `manifest_time`, `city_name`). `last_phone_number` hanya wajib untuk JNE, jadi tidak dipakai.
- **Simulator lacak:** AWB berawalan `SIMDLV` → terkirim. AWB lain → dalam perjalanan. Deterministik dan tanpa state, sehingga E2E dan dev lokal bisa memilih hasilnya lewat nomor resi.
- **Worker gagal start di produksi tanpa `RAJAONGKIR_API_KEY`** (sama seperti web: gagal tertutup), kecuali `devSimulatorsAllowed`.
- **Waktu ditutup (`orders.closed_at`)** diisi oleh setiap transisi ke `completed` atau `cancelled`: `expireUnpaidOrders`, `advanceOrder('complete')`, `cancelOrder`, dan auto-Selesai pelacakan. Backfill: `closed_at = updated_at` untuk baris lama yang sudah tertutup.
- **Tautan J&T untuk pelanggan:** `https://jet.co.id/track` (tanpa parameter AWB; pelanggan menempel resi yang disalin). Cek ulang URL saat implementasi.
- Path admin sama di ID dan EN. Semua teks baru lewat `messages/{id,en}.json`.

## Global constraints

- Context7 sebelum menyentuh API library: Drizzle (`onConflictDoUpdate` dengan `where`, migrasi `generate` + SQL tambahan), BullMQ (`upsertJobScheduler`, `Queue.add` dengan `jobId`), Next.js 16 route handler, next-intl, Playwright (`expect.poll`, viewport).
- TDD. `pnpm fix && pnpm check` hijau sebelum setiap commit. Satu commit per task, Conventional Commits Bahasa Inggris, dokumen Bahasa Indonesia. LF. YAML memakai kutip tunggal.
- Migrasi hanya lewat `pnpm --filter @plastix/db db:generate`, tidak pernah `push`. Seed tetap idempoten.
- Secret hanya dari env, tanpa default. Pembacaan env lazy (`next build` lolos tanpa secret).
- UI: hanya kelas squircle yang ada (`.sq-panel`, `.sq-dialog`, `.sq-group`/`.sq-cta`, `.sq-tile`, `.sq-control`, `.sq-mark`, `.sq-badge`, `.sq-swatch`) dengan `data-squircle` yang cocok, tanpa `.sq-card`. Di atas Glacier pakai `.surface-glacier` + `text-glacier-ink`. Racing Red hanya untuk CTA primer. Dilarang literal hex di `apps/web/src/**/*.{ts,tsx}` (kecuali `.test.` dan `demo-filaments.ts`).
- Tanpa `!` non-null, `dangerouslySetInnerHTML`, atau `<div role="group">` (pakai `<fieldset>`). `strict`, `exactOptionalPropertyTypes`, `erasableSyntaxOnly`, ekstensi `.ts`/`.tsx` di import relatif.
- Komponen server tidak memanggil fungsi dari modul `'use client'` (pakai `<Button>`, bukan `buttonClassName`).
- Mutasi admin: `requireStaffApi(permission)` + `audit()`. Status Dibayar → Antre → Dicetak → QC tetap lewat `syncOrderProgress`. Tidak ada yang otomatis masuk printer.
- Kunci i18n `id.json` ↔ `en.json` 100% sama (`messages.test.ts`). QA browser di 390 px dan 1440 px untuk setiap UI yang berubah.
- Skill: `superpowers:test-driven-development` per task, `impeccable` + `no-ai-design-slop` + `mobile-native` untuk UI, `superpowers:verification-before-completion` sebelum klaim selesai, `code-review` di akhir.

## Review Focus

1. **Dua pelanggan mengunggah file yang sama (sha256 sama).** Key G-code berbasis cache key, jadi dua baris `slice_results` bisa menunjuk objek yang sama. Menghapus G-code satu pelanggan tidak boleh menghapus objek yang masih dipakai baris lain yang belum di-purge. Test di Task 2.
2. **RajaOngkir gagal untuk satu resi** (HTTP 429/5xx, JSON rusak, AWB tidak dikenal). Shipment lain tetap dicek, shipment yang gagal tidak dianggap terkirim, dan run tidak dilempar sebagai gagal. Test di Task 5.
3. **Admin menekan Selesai manual saat scheduler sedang berjalan.** Transisi auto-Selesai dijaga `where status = 'shipped'`, sehingga email Selesai tidak terkirim dua kali dan audit tidak ganda. Test di Task 5.
4. **Profil slicer berubah antara slice asli dan "Slice ulang".** Re-slice menghasilkan baris baru (versi profil berbeda). Job produksi harus ditautkan ulang ke baris baru, bukan tetap menunjuk baris yang sudah di-purge. Test di Task 3.
5. **"Minta review ulang" ditekan dua kali, atau oleh pemilik keranjang anonim.** Permintaan kedua tidak berefek. Pelanggan anonim pemilik keranjang boleh meminta. Keranjang orang lain ditolak 404. Test di Task 7.

---

### Task 1: Skema `0005_retention_tracking` + pengisi `closed_at`

**Files:**
- Modify: `packages/db/src/schema/commerce.ts` (`orders`, `shipments`), `packages/db/src/schema/models.ts` (`sliceResults`)
- Create: `packages/db/drizzle/0005_retention_tracking.sql` (hasil `db:generate` + backfill)
- Modify: `apps/worker/src/orders/expire-orders.ts`, `apps/web/src/lib/server/admin/admin-orders.ts` (`advanceOrder`, `cancelOrder`)
- Test: `packages/db/src/seed.integration.test.ts` (atau test skema yang ada), `apps/worker/src/orders/expire-orders.integration.test.ts`, `apps/web/src/lib/server/admin/admin-orders.integration.test.ts`

**Interfaces:**
- Produces: `orders.closedAt: timestamp('closed_at')` (nullable), `sliceResults.gcodePurgedAt: timestamp('gcode_purged_at')` (nullable), `shipments.trackingStatus: text('tracking_status')`, `shipments.trackingCheckedAt: timestamp('tracking_checked_at')`, `shipments.trackingChangedAt: timestamp('tracking_changed_at')` (semua nullable). `shipments.trackingHistoryJson` yang sudah ada diberi tipe `$type<TrackingEvent[]>()` (tipe dari Task 4; sementara deklarasikan lokal `Array<{ at: string; description: string; city: string }>`).

- [x] **Step 1: Test integrasi skema gagal:** setelah migrasi, kelima kolom ada dan nullable. Backfill: pesanan `completed` dan `cancelled` mendapat `closed_at = updated_at`, pesanan `shipped` tetap `null`. `model_files` dengan `deleted_at` terisi mendapat `original_filename = 'deleted-<8 karakter id>.<format>'`, yang belum dihapus tidak berubah.
- [x] **Step 2: Tambah kolom di skema, jalankan `pnpm --filter @plastix/db db:generate`, tambahkan dua `UPDATE` backfill di akhir SQL yang dihasilkan** (`--> statement-breakpoint` di antara statement).
- [x] **Step 3: Test gagal untuk penulis `closed_at`:** `expireUnpaidOrders` mengisi `closed_at = now`. `advanceOrder(..., { step: 'complete' })` mengisi `closed_at`. `cancelOrder` mengisi `closed_at`. `qc_pass` dan `ship` tidak mengisinya.
- [x] **Step 4: Isi `closedAt` di ketiga `update(orders).set(...)` tersebut.**
- [x] **Step 5: `pnpm fix && pnpm check` hijau, lalu commit** `feat(db): add order close time, G-code purge marker and shipment tracking columns`.

---

### Task 2: Retensi G-code pesanan + anonimisasi nama file (worker)

**Files:**
- Create: `apps/worker/src/maintenance/gcode-retention.ts`, `apps/worker/src/maintenance/gcode-retention.integration.test.ts`
- Modify: `apps/worker/src/maintenance/retention.ts` (export `stillReferenced`, abaikan baris ter-purge, anonimkan nama file), `apps/worker/src/index.ts` (handler `retention-uploads`), `apps/worker/src/slice/persist.ts`, `apps/worker/src/slice/processor.ts`
- Test: `apps/worker/src/maintenance/retention.integration.test.ts`, `apps/worker/src/slice/processor.integration.test.ts`

**Interfaces:**
- Consumes: kolom Task 1.
- Produces:
  - `purgeOrderGcode(db: Database, storage: StorageDriver, options?: { now?: Date; graceDays?: number; batchSize?: number }): Promise<GcodeRetentionResult>` dengan `GcodeRetentionResult = { slices: number; objects: number; errors: string[] }`. `graceDays` default `30`.
  - `stillReferenced(db, key)` (diekspor dari `retention.ts`) hanya menghitung baris `slice_results` dengan `gcode_purged_at is null`.
  - `findSliceResult` mengembalikan `{ id: string; gcodePurgedAt: Date | null } | undefined`.

Pemilihan baris (satu query, batch, maksimum 50 batch seperti `purgeExpiredUploads`): `slice_results` dengan `gcode_purged_at is null`, ada G-code (`output_storage_key` atau `parts_json` tidak kosong), `model_files.source_type = 'UPLOAD'`, `created_at <= now − graceDays`, tidak dirujuk `cart_items.slice_result_id`, dan tidak dirujuk `order_items.slice_result_id` dari pesanan yang `closed_at is null` (aktif, termasuk `awaiting_payment`) atau `closed_at > now − graceDays`. Per baris dalam satu transaksi: kosongkan `output_storage_key`, set `parts_json[].outputStorageKey` ke `''`, isi `gcode_purged_at = now`, dan null-kan `production_jobs.gcode_storage_key` dari job milik item pesanan yang memakai slice itu (kolom ini selalu null hari ini, tapi tetap dibersihkan). Setelah commit, hapus setiap key yang tidak lagi `stillReferenced`. Kegagalan hapus masuk `errors` tanpa menghentikan run. Satu `audit_logs` `retention.gcode` dengan hitungan saja.

- [x] **Step 1: Test gagal `gcode-retention.integration.test.ts`:**
  - `purges G-code of an upload slice whose order closed 31 days ago`: objek hilang dari storage, `gcode_purged_at` terisi, `filament_weight_g` dan `print_time_seconds` tetap.
  - `keeps G-code while the order closed 29 days ago` dan `keeps G-code of an open order`.
  - `keeps a slice younger than 30 days that no order uses` dan `purges an unordered slice older than 30 days on an ordered file`.
  - `keeps a slice a cart line still points at`.
  - `never touches catalog slices` (`source_type = 'CATALOG'`, pesanan ditutup 90 hari lalu).
  - `keeps a shared object another live slice still uses` (dua `model_files` sha256 sama, key G-code sama; hanya satu yang memenuhi syarat): baris di-purge, objek tetap ada (Review Focus 1).
  - `writes one count-only audit row`.
- [x] **Step 2: Implementasikan `purgeOrderGcode` dan export `stillReferenced` dengan filter `gcode_purged_at is null`.**
- [x] **Step 3: Panggil di handler `retention-uploads` setelah `purgeExpiredUploads`.** Log dan hasil job memuat `gcodeSlices`.
- [x] **Step 4: Test gagal di `processor.integration.test.ts`:** `re-slices when the cached row lost its G-code`. Baris yang sama (id sama) terisi ulang dengan key output baru dan `gcode_purged_at = null`. Hasil job memuat id baris itu, `cacheHit: false`.
- [x] **Step 5: Processor memperlakukan `gcodePurgedAt !== null` sebagai cache miss. `saveSliceResult` memakai `onConflictDoUpdate` (target unik yang sama) yang mengisi `outputStorageKey`, `partsJson`, `gcodePurgedAt: null` dengan `where gcode_purged_at is not null`, lalu mengembalikan id baris yang ada.** Baris yang belum di-purge tetap tidak berubah (perilaku lama).
- [x] **Step 6: Test gagal di `retention.integration.test.ts`:** setelah `purgeExpiredUploads`, `original_filename` file yang dihapus = `deleted-<id8>.<format>`. Tambahkan `originalFilename` ke `set({ deletedAt, previewStorageKey: null, ... })`.
- [x] **Step 7: `pnpm fix && pnpm check` hijau, lalu commit** `feat(worker): purge customer G-code 30 days after an order closes`.

---

### Task 3: "Slice ulang" di antrean produksi + regresi G-code library

**Files:**
- Create: `apps/web/src/lib/server/slice-job-data.ts`, `apps/web/src/lib/server/admin/admin-reslice.ts`, `apps/web/src/lib/server/admin/admin-reslice.integration.test.ts`, `apps/web/src/app/api/admin/production/[jobId]/reslice/route.ts`
- Modify: `apps/web/src/lib/server/reorder.ts` (`startRequote` memakai helper baru), `apps/web/src/lib/server/admin/admin-production.ts` (flag `gcodePurged`), komponen kartu job produksi di `apps/web/src/components/admin/`, `apps/web/messages/{id,en}.json`, `docs/adr/0003-preslice-kombinasi-dikurasi.md`
- Test: `apps/web/src/lib/server/admin/admin-production.integration.test.ts`, test komponen kartu job

> Catatan: segmen `[jobId]/[action]` sudah ada. Pastikan `reslice` sebagai segmen statis tidak bentrok (segmen statis menang di Next.js; konfirmasi lewat Context7). Bila bentrok, tangani `reslice` di dalam `[action]`.

**Interfaces:**
- Produces:
  - `sliceJobDataFor(db: Database, sliceResultId: string): Promise<SliceJobData | 'file_deleted' | null>`. Pemetaan baris slice → `SliceJobData` (`source: 'upload'`) yang sekarang ada di dalam `startRequote`. `null` = kombinasi tidak valid lagi.
  - `startJobReslice(db, actorId: string, jobId: string, deps: { enqueue: (d: SliceJobData) => Promise<string> }): Promise<{ sliceJobId: string }>`. Error `ProductionError` dengan kode `not_found` (404), `gcode_present` (409, G-code masih ada), `model_deleted` (410), `not_resliceable` (422). Menulis `audit()` `production.reslice_started`.
  - `finishJobReslice(db, actorId: string, jobId: string, sliceJobId: string, deps: { jobResult: (id: string) => Promise<RequoteJob> }): Promise<{ state: 'pending' } | { state: 'done' }>`. Bila selesai: `production_jobs.slice_result_id = hasil` (bisa baris baru), `audit()` `production.resliced`. `failed` → `ProductionError('reslice_failed', 422)`. `RequoteJob` dari `reorder.ts`.
  - Item daftar produksi mendapat `gcodePurged: boolean` (slice ada, `gcode_purged_at` terisi). `gcodeKeys()` di `admin-production.ts` melewati key kosong (Task 2 mengosongkan `partsJson[].outputStorageKey`), sehingga job ter-purge punya `gcodeParts: []` dan route unduh mengembalikan 404, bukan objek `''`.
  - Route: `POST /api/admin/production/[jobId]/reslice` (mulai; 202 `{ sliceJobId }`) dan `GET ...?sliceJobId=` (poll), keduanya `requireStaffApi({ production: ['update'] })`.

- [x] **Step 1: Test regresi gagal-dulu-bila-rusak di `admin-production.integration.test.ts`:** `a paid library order gets G-code from the curated slice`. Pesanan library lunas lewat `createProductionJobsForOrder`, job memiliki `sliceResultId` slice kurasi, `gcodeParts.length >= 1`, dan unduhan part 0 mengembalikan key slice tersebut. (Diharapkan langsung lulus. Bila gagal, perbaiki rantainya.)
- [x] **Step 2: Test gagal `admin-reslice.integration.test.ts`:**
  - `rejects when G-code is still present` (409).
  - `rejects when the model file is deleted` (410).
  - `enqueues the job's combination with source upload` (enqueue stub menerima `modelFileId`, kode material/preset, nozzle, skala, rotasi dari baris slice).
  - `relinks the job to a new slice row after a profile change` (Review Focus 4): `jobResult` mengembalikan id baris lain dengan `modelFileId` sama, lalu `production_jobs.slice_result_id` berubah.
  - `rejects a result for another model file` (409 `job_mismatch`).
  - `customer and curator get 403 from the route` (lewat test route atau `requireStaffApi` yang sudah teruji: cukup satu test route).
- [x] **Step 3: Ekstrak `sliceJobDataFor`. `startRequote` memakainya tanpa perubahan perilaku (test reorder yang ada tetap hijau). Implementasikan `admin-reslice.ts` dan route.**
- [x] **Step 4: Test komponen kartu job gagal:** bila `gcodePurged`, tombol unduh G-code diganti teks `adminProduction.gcodePurged` dan tombol "Slice ulang". Status `running`/`failed` mengikuti pola tombol "Hitung ulang" di `cart-view.tsx`. Bila `hasModel === false`, tombol nonaktif dengan alasan `adminProduction.resliceNoModel`.
- [x] **Step 5: Implementasikan UI + kunci i18n (`gcodePurged`, `reslice`, `resliceRunning`, `resliceFailed`, `resliceNoModel`). QA 390/1440 px.**
- [x] **Step 6: Perbarui ADR 0003:** pre-slice kurasi menyimpan G-code penuh (sesuai kode sejak M4/M7), alasan (produksi item library tanpa slice ulang, ukuran kecil di R2), dan G-code kurasi tidak kena retensi 30 hari (M10-Q2).
- [x] **Step 7: `pnpm fix && pnpm check` hijau, lalu commit** `feat(web): re-slice a production job whose G-code was purged`.

---

### Task 4: Klien lacak resi + simulator + env worker

**Files:**
- Modify: `packages/core/src/shipping/rajaongkir.ts`, `packages/core/src/index.ts`
- Create: `packages/core/src/shipping/tracking.ts`, `packages/core/src/shipping/tracking.test.ts`, `packages/env/src/dev-simulators.ts` (pindahan), `apps/worker/src/shipping/tracker.ts`, `apps/worker/src/shipping/tracker.test.ts`
- Modify: `packages/env/src/index.ts`, `apps/web/src/lib/server/{duitku,shipping}.ts`, `apps/web/src/app/api/checkout/methods/route.ts` (import dari `@plastix/env`), `apps/worker/src/env.ts`
- Delete: `apps/web/src/lib/server/dev-simulators.ts` (test-nya dipindah ke `packages/env/src/dev-simulators.test.ts`)
- Test: `packages/core/src/shipping/rajaongkir.test.ts`, test env worker

**Interfaces:**
- Produces:
  - `type TrackingEvent = { at: string; description: string; city: string }`. `at` = `'YYYY-MM-DD HH:mm:ss'` waktu lokal kurir, apa adanya.
  - `type WaybillTracking = { delivered: boolean; status: string; deliveredAt: Date | null; events: TrackingEvent[] }`. `deliveredAt` dari `pod_date` + `pod_time` dibaca sebagai `+07:00`.
  - `RajaOngkirClient.trackWaybill(input: { awb: string; courier?: 'jnt' }): Promise<WaybillTracking>`.
  - `TRACKING_STALE_DAYS = 14` dan `isTrackingStale(input: { shippedAt: Date | null; trackingChangedAt: Date | null; now: Date }): boolean` di `tracking.ts` (patokan: `trackingChangedAt ?? shippedAt`; `false` bila keduanya null).
  - `devSimulatorsAllowed(env)` diekspor dari `@plastix/env` (perilaku tidak berubah).
  - Worker: `type Tracker = (awb: string) => Promise<WaybillTracking>`, `simulateWaybill(awb: string, now: Date): WaybillTracking`, `createTracker(env: WorkerEnv, now?: () => Date): Tracker`. `WorkerEnv.rajaongkir: RajaOngkirEnv | undefined`.

- [x] **Step 1: Test gagal di `rajaongkir.test.ts`:**
  - `tracks a waybill with POST and query params`: URL `https://rajaongkir.komerce.id/api/v1/track/waybill?awb=JX1234567890&courier=jnt`, method `POST`, header `key`, tanpa body.
  - `maps a delivered J&T answer`: fixture berbentuk contoh Komerce (`delivered: true`, `pod_date: '2026-12-03'`, `pod_time: '09:26:13'`, 3 manifest) → `deliveredAt` = `2026-12-03T02:26:13.000Z`, 3 event berurutan, `status` dari `summary.status`.
  - `maps an in-transit answer without delivery_status` → `deliveredAt: null`.
  - `throws RajaOngkirError with the API status on 400/404/429`.
- [x] **Step 2: Implementasikan `trackWaybill` dengan zod (field opsional diberi default string kosong) memakai `parse()` yang sudah ada.**
- [x] **Step 3: Test gagal `tracking.test.ts`:** `isTrackingStale` benar pada 14 hari + 1 menit sejak `shippedAt` tanpa perubahan, salah pada 13 hari, memakai `trackingChangedAt` bila ada, salah bila keduanya null. Implementasikan.
- [x] **Step 4: Pindahkan `devSimulatorsAllowed` + test-nya ke `@plastix/env`, perbarui tiga import web.** Test yang ada tetap hijau.
- [x] **Step 5: Test gagal `tracker.test.ts`:**
  - `simulateWaybill('SIMDLV00000001', now)` → delivered, `deliveredAt = now`, 3 event.
  - `simulateWaybill('JX1234567890', now)` → tidak terkirim, 1 event.
  - `loadWorkerEnv` tanpa `RAJAONGKIR_API_KEY` di `NODE_ENV=production` tanpa flag melempar `EnvError`. Dengan `ALLOW_DEV_SIMULATORS=1` + `APP_URL` loopback, atau di luar produksi, `rajaongkir` = `undefined`. Dengan key: terisi.
  - `createTracker` memakai klien nyata bila `env.rajaongkir` ada (fetch stub), dan simulator bila tidak.
- [x] **Step 6: Implementasikan `tracker.ts` dan perluas `loadWorkerEnv`.**
- [x] **Step 7: `pnpm fix && pnpm check` hijau, lalu commit** `feat(core): track J&T waybills through RajaOngkir with a worker simulator`.

---

### Task 5: Scheduler pelacakan + auto-Selesai + email Selesai

**Files:**
- Create: `apps/worker/src/shipping/track-shipments.ts`, `apps/worker/src/shipping/track-shipments.integration.test.ts`
- Modify: `apps/worker/src/index.ts` (scheduler + handler), `packages/mail/src/order-status-emails.ts`, `packages/mail/src/index.ts`, `apps/web/src/lib/server/admin/admin-orders.ts` (email saat `complete` manual)
- Test: `packages/mail/src/order-status-emails.test.ts`, `apps/web/src/lib/server/admin/admin-orders.integration.test.ts`

**Interfaces:**
- Consumes: `Tracker`, `WaybillTracking` (Task 4), kolom Task 1.
- Produces:
  - `trackShipments(db: Database, deps: { tracker: Tracker; mailer?: Mailer | null; appUrl: string; now?: Date }, options?: { orderId?: string }): Promise<TrackShipmentsResult>` dengan `TrackShipmentsResult = { checked: number; changed: number; completedOrderNumbers: string[]; errors: number }`.
  - `orderCompletedEmail(input: Base): MailMessage`. ID: subjek `Pesanan Plastix <no> sudah diterima`, isi menyebut invoice bisa diunduh dan tombol "Pesan lagi" di halaman pesanan, CTA `Lihat pesanan`. EN: subjek `Your Plastix order <no> was delivered`, CTA `View order`.
  - Job maintenance `track-shipments` dengan data `{ orderId?: string }`. Scheduler `{ id: 'track-shipments', pattern: '0 7,11,15,19 * * *', tz: 'Asia/Jakarta' }`.

Perilaku `trackShipments`: ambil shipment dengan `awb_number` terisi milik pesanan berstatus `shipped` (filter `orderId` bila ada). Per shipment, `tracker(awb)` di dalam `try`. Bila gagal: `errors += 1`, isi `tracking_checked_at`, lanjut ke shipment berikutnya. Bila berhasil: `tracking_checked_at = now`. Bila `status` atau jumlah event berbeda dari yang tersimpan: tulis `tracking_history_json`, `tracking_status`, `tracking_changed_at = now`, `changed += 1`. Bila `delivered`, satu transaksi: `update orders set status = 'completed', closed_at = now where id = … and status = 'shipped' returning`. Hanya bila baris kembali: `shipments.status = 'DELIVERED'`, `delivered_at = deliveredAt ?? now`, `audit_logs` (`actorId: null`, `order.auto_completed`, payload `{ awb, from: 'shipped', to: 'completed' }`), lalu email setelah commit (gagal email hanya di-log).

- [x] **Step 1: Test gagal `order-status-emails.test.ts`:** subjek/CTA ID dan EN persis seperti di atas, `orderUrl` ada di teks dan HTML, nama pelanggan di-escape.
- [x] **Step 2: Implementasikan `orderCompletedEmail` dengan `compose()` dan ekspor.**
- [x] **Step 3: Test gagal `track-shipments.integration.test.ts`:**
  - `stores events and status for an in-transit waybill` (`changed: 1`, pesanan tetap `shipped`).
  - `does not count an unchanged answer as a change`.
  - `completes the order when delivered`: status `completed`, `closed_at`, `shipments.status = 'DELIVERED'`, `delivered_at` = `deliveredAt`, satu audit `order.auto_completed` aktor null, satu email Selesai di mailer stub.
  - `keeps going when one waybill fails` (Review Focus 2): tracker melempar untuk resi A, resi B tetap diproses, `errors: 1`, A tidak Selesai.
  - `skips an order completed by staff meanwhile` (Review Focus 3): pesanan diubah ke `completed` sebelum transaksi, sehingga tidak ada audit maupun email kedua.
  - `limits the run to one order when orderId is given`.
- [x] **Step 4: Implementasikan `trackShipments`, daftarkan scheduler, dan tambah handler `track-shipments` di worker** (`createTracker(env)` dibuat sekali saat start).
- [x] **Step 5: Test gagal di `admin-orders.integration.test.ts`:** `advanceOrder` `complete` mengirim `orderCompletedEmail` ke pelanggan. Implementasikan lewat `sendSafely` yang sudah ada.
- [x] **Step 6: `pnpm fix && pnpm check` hijau, lalu commit** `feat(worker): poll J&T tracking and complete delivered orders`.

---

### Task 6: Tombol "Perbarui" admin, tanda resi macet, status kurir untuk pelanggan

**Files:**
- Modify: `apps/web/src/lib/server/queue.ts`, `apps/web/src/lib/server/admin/admin-orders.ts`, `apps/web/src/lib/server/orders.ts` (data pesanan pelanggan), `apps/web/src/components/admin/admin-order-panel.tsx`, kartu daftar di `apps/web/src/app/[locale]/admin/orders/page.tsx`, `apps/web/src/components/orders/order-payment-view.tsx`, `apps/web/messages/{id,en}.json`
- Create: `apps/web/src/app/api/admin/orders/[orderNumber]/tracking/route.ts`
- Test: `apps/web/src/lib/server/admin/admin-orders.integration.test.ts`, `apps/web/src/components/admin/admin-order-panel.test.tsx`, `apps/web/src/components/orders/order-payment-view.test.tsx`

**Interfaces:**
- Consumes: `isTrackingStale` (Task 4), job `track-shipments` (Task 5).
- Produces:
  - `triggerTrackingNow(orderId: string): Promise<void>` di `queue.ts`: `add('track-shipments', { orderId }, { jobId: 'track-' + orderId, removeOnComplete: 100, removeOnFail: 100 })`.
  - `refreshTracking(db, actorId: string, orderNumber: string, deps: { trigger: (orderId: string) => Promise<void>; now?: Date }): Promise<void>`. `AdminOrderError('not_shipped', 409)` bila status bukan `shipped` atau tanpa resi. `AdminOrderError('tracking_throttled', 429)` bila `tracking_checked_at > now − 10 menit`. Mengisi `tracking_checked_at = now` sebelum memicu (klik ganda ikut ter-throttle). `audit()` `order.tracking_refresh`.
  - `POST /api/admin/orders/[orderNumber]/tracking` → 202, `requireStaffApi({ order: ['update'] })`.
  - Detail admin memuat `shipment.trackingStatus`, `trackingHistory: TrackingEvent[]`, `trackingCheckedAt`, `trackingStale: boolean`. Item daftar admin memuat `trackingStale`. Pesanan pelanggan memuat `shipment.trackingStatus` saja.

- [x] **Step 1: Test gagal integrasi:** `refreshTracking` menolak pesanan `packed` (409), menolak klik kedua dalam 10 menit (429), memanggil `trigger(orderId)` sekali, dan menulis audit. Daftar admin menandai `trackingStale` untuk shipment yang dikirim 15 hari lalu tanpa perubahan.
- [x] **Step 2: Implementasikan layanan, `triggerTrackingNow`, dan route.**
- [x] **Step 3: Test komponen gagal:**
  - Panel admin pesanan `shipped` menampilkan status kurir terakhir, daftar event (terbaru di atas), waktu cek terakhir, dan tombol "Perbarui". Setelah 202, panel menampilkan `adminOrders.trackingQueued` dan memuat ulang data (`router.refresh()`) setelah 3 detik. Badge `adminOrders.trackingStale` (`.sq-badge`) bila macet.
  - `order-payment-view` menampilkan `tracking.lastStatus` bila ada, tombol salin resi (`navigator.clipboard.writeText`, umpan balik `shipping.awbCopied`), dan tautan `https://jet.co.id/track` (`target="_blank" rel="noopener noreferrer"`) berlabel `shipping.trackOnJnt`.
- [x] **Step 4: Implementasikan UI + kunci i18n di kedua bahasa. QA 390/1440 px.**
- [x] **Step 5: `pnpm fix && pnpm check` hijau, lalu commit** `feat(web): refresh tracking from admin and show courier status to customers`.

---

### Task 7: Review harga kedaluwarsa (pelanggan minta ulang, admin perpanjang)

**Files:**
- Modify: `apps/web/src/lib/server/cart.ts`, `apps/web/src/lib/server/admin/admin-reviews.ts`, `apps/web/src/components/cart/cart-view.tsx`, halaman `/admin/reviews` + komponennya, `apps/web/messages/{id,en}.json`
- Create: `apps/web/src/app/api/cart/items/[id]/review-request/route.ts`, `apps/web/src/app/api/admin/reviews/[id]/extend/route.ts`
- Test: `apps/web/src/lib/server/cart.integration.test.ts`, `apps/web/src/lib/server/admin/admin-reviews.integration.test.ts`, `apps/web/src/components/cart/cart-view.test.tsx`

**Interfaces:**
- Produces:
  - `requestReReview(db: Database, userId: string, cartItemId: string, deps?: { now?: Date }): Promise<CartSnapshot>`. Hanya untuk baris review milik keranjang `userId` yang sudah disetujui (`reviewed_at` terisi, `override_price_idr` terisi) dan `override_expires_at <= now`. Efek: `assessments.reviewed_at = null`, `override_expires_at = null`. Harga/berat/waktu override disimpan sebagai saran. Baris yang sudah menunggu review = no-op. Baris milik orang lain → `CartNotFoundError` (404). Baris bukan review atau belum kedaluwarsa → `CartInputError` `not_expired_review` (409).
  - Tampilan keranjang: baris review dengan `reviewed_at = null` selalu "menunggu review" (`needsReview: true`), meskipun `override_price_idr` masih terisi.
  - `listExpiredReviews(db: Database, now?: Date)`: assessment `MANUAL_REVIEW` yang `reviewed_at` dan `override_price_idr` terisi, `override_expires_at <= now`, dan masih dirujuk `cart_items`. Bentuk barisnya sama dengan `listReviews` + `overrideExpiresAt`.
  - `extendReview(db, actorId: string, assessmentId: string, deps: ReviewDeps): Promise<{ expiresAt: Date }>`. Masa berlaku baru = `quoteExpiresAt(now, quoteValidityDays)`. `ReviewError('not_expired', 409)` bila belum kedaluwarsa atau belum disetujui. `audit()` `review.extend`. Email `reviewApprovedEmail` ke pelanggan berakun (pola `notify`).
  - `listReviews` mengembalikan `suggestedUnitPriceIdr`, `suggestedWeightG`, `suggestedTimeSeconds` (nilai override lama atau null), dan form approve memakainya sebagai nilai awal.
  - Route: `POST /api/cart/items/[id]/review-request` (sesi pemilik keranjang, termasuk anonim) dan `POST /api/admin/reviews/[id]/extend` (`requireStaffApi({ review: ['decide'] })`).

- [x] **Step 1: Test gagal integrasi keranjang:** permintaan ulang pada baris kedaluwarsa membuat baris kembali menunggu review dan assessment muncul lagi di `listReviews` dengan saran harga lama. Panggilan kedua = no-op (Review Focus 5). Pemilik anonim boleh. Keranjang lain → 404. Baris belum kedaluwarsa → 409.
- [x] **Step 2: Test gagal integrasi admin:** `listExpiredReviews` hanya memuat yang kedaluwarsa dan masih di keranjang. `extendReview` menggeser `override_expires_at`, menulis audit, mengirim email, dan menolak review yang masih berlaku (409).
- [x] **Step 3: Implementasikan layanan + route.**
- [x] **Step 4: Test komponen gagal:** keranjang menampilkan tombol "Minta review ulang" (`cart.requestReview`) hanya untuk baris `priceOverridden && quoteExpired`, dan setelah sukses baris berganti ke status menunggu review. `/admin/reviews` punya segmented `Menunggu | Kedaluwarsa` (`?tab=expired`), dengan baris kedaluwarsa memakai tombol "Perpanjang".
- [x] **Step 5: Implementasikan UI + i18n. QA 390/1440 px.**
- [x] **Step 6: `pnpm fix && pnpm check` hijau, lalu commit** `feat(web): let customers re-request and staff extend expired review prices`.

---

### Task 8: Perbaikan kecil (filter `paid`, durasi × jumlah, kode alasan kalibrasi, dedupe "Pesan lagi")

**Files:**
- Create: `apps/web/src/lib/admin-order-filters.ts`, `apps/web/src/lib/admin-order-filters.test.ts`
- Modify: `apps/web/src/app/[locale]/admin/orders/page.tsx`, `apps/web/src/components/cart/cart-view.tsx`, `packages/core/src/calibration/report.ts`, `apps/web/src/app/[locale]/admin/reports/page.tsx`, `apps/web/src/lib/server/reorder.ts`, `apps/web/src/lib/server/cart.ts` (export `sameSlots`), `apps/web/messages/{id,en}.json`
- Test: `apps/web/src/components/cart/cart-view.test.tsx`, `packages/core/src/calibration/report.test.ts`, `apps/web/src/lib/server/reorder.integration.test.ts`

**Interfaces:**
- Produces:
  - `ADMIN_ORDER_FILTERS = ['active', ...ORDER_STATUSES, 'all'] as const` dan tipe `AdminOrderFilter`.
  - `type CalibrationReason = { code: 'no_runs' } | { code: 'too_few_runs'; runs: number; min: number } | { code: 'weight_over'; pct: number; limit: number } | { code: 'time_over'; pct: number; limit: number } | { code: 'combo_failed'; combo: string }`. `CalibrationReport.reasons: CalibrationReason[]`. `pct` dibulatkan 2 desimal.
  - Kunci `adminReports.gateReasons.{no_runs,too_few_runs,weight_over,time_over,combo_failed}` (ICU dengan `{runs}`, `{min}`, `{pct}`, `{limit}`, `{combo}`).

- [x] **Step 1: Test gagal:** `ADMIN_ORDER_FILTERS` memuat setiap nilai `ORDER_STATUSES` (termasuk `paid`) serta `active` dan `all`. Halaman memakai konstanta ini, sehingga tile "Dibayar" di `/admin` (`?status=paid`) tidak lagi jatuh ke `active`.
- [x] **Step 2: Test gagal `cart-view.test.tsx`:** baris dengan `printTimeSeconds: 3600, quantity: 3` menampilkan durasi 3 jam (format `cart.duration` yang ada). Ubah ke `splitDuration(item.printTimeSeconds * item.quantity)`.
- [x] **Step 3: Test gagal `report.test.ts`:** `reasons` berisi `{ code: 'too_few_runs', runs: 3, min: 5 }` (menggantikan assertion `'3 < 5'`), `{ code: 'no_runs' }` untuk data kosong, dan `weight_over`/`time_over`/`combo_failed` sesuai skenario yang sudah ada. Implementasikan, lalu halaman laporan menerjemahkan dengan `t(\`gateReasons.${r.code}\`, r)` (gabung `' · '`).
- [x] **Step 4: Test gagal `reorder.integration.test.ts`:** `reordering twice adds quantity to the same upload line` (satu baris, jumlah = 2 × jumlah awal, maksimum `MAX_QUANTITY` dari `price.ts`, `quoteExpiresAt` tetap lampau sehingga "Hitung ulang" masih diminta).
- [x] **Step 5: Di `reorderOrder`, cari baris `UPLOAD_PRINT` di keranjang yang sama dengan `modelFileId`, `sliceResultId`, `filamentId`, `presetId` sama dan `sameSlots` cocok, lalu tambah jumlahnya. Bila tidak ada, insert seperti sekarang.**
- [x] **Step 6: `pnpm fix && pnpm check` hijau, lalu commit** `fix(web): paid filter, cart duration per quantity, translated calibration reasons, reorder dedupe`.

---

### Task 9: E2E #4 alur operasional di 390 px

**Files:**
- Create: `apps/web/e2e/fixtures.ts`, `apps/web/e2e/operations-flow.spec.ts`
- Modify: `apps/web/e2e/checkout-to-paid.spec.ts` (memakai fixture bersama, perilaku tetap)

**Interfaces:**
- Produces (di `fixtures.ts`): `loadRootEnv(): void`, `prepareBuyerFixture(): Promise<void>`, `checkoutAndPay(page: Page): Promise<{ orderNumber: string }>` (langkah checkout + webhook bertanda tangan yang sekarang ada di spec #3), `prepareOperatorFixture(request: APIRequestContext): Promise<{ email: string; password: string }>` (`e2e-operator@plastix.test`: daftar lewat `/api/auth/sign-up/email` bila belum ada, lalu `role = 'operator'` dan `email_verified = true` di DB; kata sandi uji ditulis di file fixture, bukan di chat).

- [x] **Step 1: Ekstrak fixture dari spec #3. Spec #3 tetap hijau lokal (`pnpm e2e -- checkout-to-paid`).**
- [x] **Step 2: Tulis `operations-flow.spec.ts` (viewport 390 × 844):**
  1. Buyer: `checkoutAndPay` → pesanan Antre.
  2. Operator masuk, buka `/admin/production`, lalu "Mulai cetak" → "Selesai" dengan berat dan waktu aktual. Pesanan menjadi QC.
  3. `/admin/orders/<no>`: QC lolos → Dikemas → Kirim dengan resi `SIMDLV` + 8 digit acak.
  4. Tekan "Perbarui" pelacakan, lalu `expect.poll` memuat ulang halaman sampai status `Selesai` (batas 30 detik).
  5. Mailpit memuat email `sudah diterima` untuk buyer.
  6. Buyer membuka `/pesanan/<no>`: status Selesai, status kurir terakhir tampil, tombol salin resi ada.
- [x] **Step 3: Jalankan lokal dengan stack aktif (`pnpm infra:up`, migrate, seed, worker) sampai hijau 3 kali berturut-turut.**
- [x] **Step 4: `pnpm fix && pnpm check` hijau, lalu commit** `test(e2e): operations flow from paid to auto-completed delivery`.

---

### Task 10: Hardening CI

**Files:**
- Modify: `.github/workflows/ci.yml`
- Create: `scripts/check-workflows.mjs` (pola `scripts/check-compose.mjs`)

**Interfaces:**
- Produces: `node scripts/check-workflows.mjs` keluar non-zero bila ada `uses:` tanpa SHA 40 hex, bila ada `actions/checkout` tanpa `persist-credentials: false`, atau bila `cancel-in-progress` bukan `${{ github.event_name == 'pull_request' }}`.

- [x] **Step 1: Tulis skrip guard dan jalankan pada `ci.yml` sekarang. Harus gagal dan menyebut setiap pelanggaran.**
- [x] **Step 2: Pin setiap action ke commit SHA tag yang sekarang dipakai** (resolve dengan `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, dereferensi tag annotated lewat `git/tags/<sha>`), dengan komentar `# vX` di ujung baris. Tambah `with: persist-credentials: false` di setiap checkout, dan `cancel-in-progress: ${{ github.event_name == 'pull_request' }}`.
- [x] **Step 3: Tambah langkah `node scripts/check-workflows.mjs` di job `check`. Skrip lulus lokal.**
- [x] **Step 4: `pnpm fix && pnpm check` hijau, lalu commit** `ci: pin actions to commit SHAs and keep main runs from being cancelled`.

---

### Task 11: Penutup milestone

- [x] **Step 1: Dokumen:**
  - `CLAUDE.md`: scheduler `track-shipments`, simulator `SIMDLV`, daftar spec `pnpm e2e`, retensi G-code.
  - `docs/plans/backlog.md`: hapus bagian "M10a — dipindah ke rencana", lalu catat temuan review yang ditunda.
  - README: fitur pelacakan dan retensi; tandai M10a.
  - Centang task di rencana ini.
- [x] **Step 2: `code-review` pada seluruh branch, perbaiki temuan, dan catat tindak lanjut yang ditunda di backlog.**
- [ ] **Step 3: QA browser 390 px dan 1440 px: keranjang, `/pesanan/<no>`, `/admin/orders/<no>`, `/admin/production`, `/admin/reviews?tab=expired`.**
- [ ] **Step 4: Push, buka PR, lalu `gh pr checks` hijau (check, sandbox, e2e dengan 4 spec). Saf yang merge.**
- [ ] **Step 5: Commit** `docs: close M10a plan and record follow-ups`.
