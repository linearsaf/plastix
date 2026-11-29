# M9 · Admin, Antrean Produksi & Operasional — Rencana Implementasi

> Eksekusi bertahap di branch `m9/admin-operasional`, TDD, `pnpm fix && pnpm check` hijau sebelum tiap commit (satu commit per task). Mengikuti PRD §6 (kalibrasi, override), §8 (status, refund, hapus data), §9 (panel admin), §10 (retensi, funnel), §12 (model data), `DESIGN.md`, dan keputusan Saf 29 Nov 2026 di bawah.

**Goal:** Pesanan lunas menjadi antrean cetak yang Saf kendalikan sendiri lewat Bambu Studio di PC: tidak ada yang otomatis masuk printer. Admin mengatur review manual (override harga), printer, material & stok, parameter harga berversi, pengaturan operasional, laporan (penjualan/operasional, kalibrasi, pencarian nihil, funnel), dan refund manual, semuanya tercatat di audit log. Worker menghapus upload tak dipesan setelah 30 hari. Pelanggan bisa menghapus data sendiri dan memakai "Pesan lagi".

## Keputusan Saf (grilling 29 Nov 2026)

| # | Keputusan |
|---|---|
| M9-Q1 | **Status hibrida, Saf tetap pegang kendali.** Otomatis: Dibayar → Antre saat job produksi dibuat (webhook). Semua langkah ke printer manual: job menunggu di Antre sampai Saf menekan "Mulai cetak". Antre → Dicetak saat job pertama dimulai; Dicetak → QC & finishing saat semua job pesanan selesai. Manual: QC → Dikemas → Dikirim (resi J&T wajib) → Selesai. Gagal cetak = job baru (`attempt + 1`); pesanan kembali ke Antre bila tidak ada job lain yang sedang dicetak. |
| M9-Q2 | **Kartu job "unduh + catat".** Unduh `.gcode.3mf` hasil server dan model asli. Saf membuka file di Bambu Studio PC, boleh slice ulang atau mengubah pengaturan, mengirim ke P1S sendiri, lalu menekan "Mulai cetak". Bila slice ulang di PC: centang "slice ulang di PC" dan isi estimasi berat & waktu dari Bambu Studio. Laporan kalibrasi lalu membandingkan aktual dengan estimasi PC. Kirim job langsung ke printer tetap Fase 3. |
| M9-Q3 | **Stok: reservasi + potong.** Saat Dibayar: `reserved_grams += estimasi berat` per filamen (per slot AMS). Saat job selesai/gagal: berat aktual wajib diisi, `stock_grams −= aktual`, reservasi job dilepas. Warna disembunyikan dari pelanggan bila `stock − reserved ≤ 0`. Stok di bawah `min_threshold_grams` muncul sebagai peringatan stok kritis di `/admin`. |
| M9-Q4 | **Review manual = slice manual.** Approve: harga satuan override + estimasi berat & waktu (untuk ETA, reservasi stok, kalibrasi) + catatan; berlaku selama `quoteValidityDays` sejak disetujui. Job produksinya tanpa G-code server, jadi Saf mengunduh model asli dan slice di Bambu Studio. Reject: alasan wajib. Pelanggan berakun mendapat email dua bahasa (disetujui/ditolak). Pelanggan anonim melihat statusnya di keranjang. |
| M9-Q5 | **Hapus data = anonimkan.** Di `/akun` ada dua tombol: (1) hapus semua file model saya, (2) hapus akun. Keduanya ditolak selama ada pesanan aktif (Dibayar sampai Dikirim). Hapus akun dikonfirmasi lewat link email (token sekali pakai, berlaku 1 jam). Yang dihapus: file, alamat, sesi, akun login, dan keranjang. Nama & email dianonimkan. Pesanan dan invoice disimpan sebagai arsip keuangan, dengan snapshot alamat dipangkas ke kota/provinsi. |
| M9-Q6 | **Faktor koreksi waktu diterapkan owner.** `/admin/reports` menampilkan faktor saran (median aktual ÷ estimasi per printer, dari `calibrationReport`) + jumlah cetak pendukung. Owner menekan "Terapkan ke printer" (tercatat di audit log). |
| M9-Q7 | **Funnel 6 tahap.** Enum `funnel_event` ditambah `visit` (beacon first-party sekali per sesi browser, bot difilter dari User-Agent, tanpa cookie pihak ketiga) dan `upload_created` (dicatat di `/api/uploads`). Laporan menghitung sesi unik per tahap dalam rentang tanggal (bukan kohort). |
| M9-Q8 | **Scope:** "Pesan lagi" ikut M9. Retensi G-code 30 hari setelah Selesai, E2E #4 operasional, dan cek resi RajaOngkir ditunda ke backlog M10. |

### Default teknis (tidak ditanyakan, ikut konvensi repo)

- **Hapus akun tidak memakai `deleteUser` Better Auth.** Fungsi itu menghapus baris `user`, sedangkan `orders.user_id` = `restrict` dan Q5 meminta anonimisasi. Gantinya alur sendiri: token di-hash SHA-256 di tabel baru, email lewat `@plastix/mail`, konfirmasi menjalankan anonimisasi dalam satu transaksi, lalu file dihapus dari storage. Hasil Context7 (Better Auth `user.deleteUser`, `sendDeleteAccountVerification`, `beforeDelete`) dicatat di ADR 0007.
- **RBAC** memakai `can()` dari `@plastix/auth/roles`: `operator` = pesanan, produksi, review, baca laporan; `owner` = semua, termasuk printer, material, harga, pengaturan, refund, terapkan faktor kalibrasi. Halaman memanggil `requireSession('/admin/…', { staff: true, permission })`; API memakai helper `requireStaffApi(permission)` yang mengembalikan 401/403. Statement baru di `roles.ts`: `refund: ['write']`, `settings: ['write']`, `stock: ['write']` (operator boleh `stock` untuk koreksi stok saat ganti spool).
- **Audit log** untuk setiap aksi admin yang mengubah data (`audit_logs`: aktor, aksi, entitas, payload sebelum→sesudah).
- **Harga berversi:** setiap simpan di `/admin/pricing` meng-insert baris `pricing_configs` baru (`effective_from = now()`); riwayat tampil read-only. `isConfigured` hanya bisa diaktifkan owner dan ditampilkan sebagai peringatan jelas selama `false`.
- **Retensi upload** jalan harian 03:00 `Asia/Jakarta` (`upsertJobScheduler` di `QUEUE_MAINTENANCE`, PRD §10). File yang ikut pesanan lunas ditandai `expires_at = null` saat webhook lunas. Query retensi tetap menjaga file yang dirujuk `order_items` dari pesanan yang belum batal.
- **Mobile-first** untuk `/admin/orders` dan `/admin/production` (target sentuh 44 px, kartu, aksi utama di bawah jempol); modul lain desktop-first (tabel). QA visual di 390 px & 1440 px.
- Path admin sama di ID dan EN (`/admin/…`, seperti `/admin/catalog`); semua teks lewat `messages/{id,en}.json` (parity dijaga `messages.test.ts`).

## Global constraints

- Context7 sebelum menyentuh API library (Drizzle `pgEnum` migration/`ALTER TYPE`, BullMQ `upsertJobScheduler`/`getJobCounts`, Better Auth sessions/accounts, Next.js 16 route handlers & `revalidateTag`, next-intl).
- Squircle hanya kelas yang ada di `globals.css` (`.sq-panel`, `.sq-dialog`, `.sq-group`/`.sq-cta`, `.sq-tile`, `.sq-control`, `.sq-mark`, `.sq-badge`, `.sq-swatch`) dengan `data-squircle` yang cocok. Di atas Glacier pakai `.surface-glacier` + `text-glacier-ink`. Racing Red hanya untuk CTA primer dan penanda aksen. Tidak ada literal hex di `apps/web/src/**/*.{ts,tsx}` (dijaga `tokens.test.ts`). Warna filamen di admin berasal dari `filaments.color_hex` (data).
- Tanpa `!` non-null, `dangerouslySetInnerHTML`, atau `<div role="group">` (pakai `<fieldset>`). Ekstensi `.ts`/`.tsx` di import relatif, `exactOptionalPropertyTypes` ditangani lokal.
- Env dibaca lazy agar `next build` lolos tanpa secret.
- Migrasi dengan `db:generate`, tidak pernah `push`. Seed tetap idempoten.
- Skill: `superpowers:test-driven-development` per task, `impeccable` + `no-ai-design-slop` + `mobile-native` untuk UI admin, `dataviz` untuk laporan, `superpowers:verification-before-completion` sebelum klaim selesai, `code-review` di akhir.

## Tasks

1. **[x] Task 1 — Domain produksi & operasional (`packages/core`)**
   - `orders/production-flow.ts`: `deriveOrderProgress(orderStatus, jobs[])` → event state machine berikutnya (`enqueue`, `start_print`, `print_failed`, `print_done`) atau `null`. Aturan M9-Q1: pesanan Dicetak bila ada job `PRINTING`; QC bila semua job aktif (attempt terakhir per item) `COMPLETED`; kembali ke Antre bila job gagal dan tidak ada job lain yang sedang dicetak.
   - `orders/manual-steps.ts`: langkah manual yang diizinkan per status (`qc_pass`, `ship` wajib AWB valid J&T, `complete`, `cancel` → `refundRequired`).
   - `stock/availability.ts`: `availableGrams`, `isFilamentAvailable` (stok − reservasi > 0), `isStockCritical`, `reservationsFor(item)` (per slot AMS dari `slotWeightsJson`, atau berat estimasi override untuk item review).
   - `refunds/validate.ts`: nominal 1 … (total dibayar − refund sebelumnya), alasan wajib, tanggal transfer ≤ hari ini.
   - `calibration/runs.ts`: `toCalibrationRun(job)` memakai estimasi PC bila `reslicedOnPc` (M9-Q2), melewati job tanpa estimasi sama sekali.
   - `reports/funnel.ts`: agregasi tahap → jumlah sesi unik + konversi antar tahap.
   - Unit test dulu untuk semua aturan di atas.

2. **[x] Task 2 — Skema & migrasi `0004_admin_operations` (`packages/db`)**
   - `funnel_event` += `visit`, `upload_created`.
   - `production_jobs` += `resliced_on_pc`, `pc_est_weight_g`, `pc_est_time_seconds`, `reserved_grams_json` (reservasi per filamen yang dilepas saat job selesai/gagal), `wasted_weight_g`, `notes`.
   - `assessments` += `override_weight_g`, `override_time_seconds`, `override_expires_at`, `rejection_reason`.
   - `refunds` += `reason` (alasan; `note` tetap catatan internal), `transfer_reference`.
   - `user` += `anonymized_at` (kolom DB biasa; Better Auth tidak perlu membacanya, karena sesi dan akun login dihapus saat anonimisasi); tabel baru `account_deletion_requests` (`user_id`, `token_hash` unik, `expires_at`, `used_at`).
   - Test integrasi Testcontainers: semua kolom baru nullable atau ber-default (aman untuk baris lama), enum funnel 6 nilai, token hanya disimpan sebagai hash; seed tetap idempoten.

3. **[ ] Task 3 — Layanan admin pesanan, refund & webhook lunas (`apps/web/src/lib/server/admin/`)**
   - `requireStaffApi`, helper `audit()`, `roles.ts` statement baru (+ test `can`).
   - `admin-orders.ts`: daftar per status (filter, cari nomor/email, paginasi), detail (item, slot AMS, pembayaran, pengiriman, job, refund, riwayat dari audit log), langkah manual (QC → Dikemas → Dikirim + AWB → Selesai) dengan email status, batal + refund manual (catat nominal, alasan, tanggal transfer; email dua bahasa; pembayaran `REFUNDED` bila lunas penuh; reservasi stok dilepas).
   - Webhook lunas: setelah job dibuat → `enqueue` (Dibayar → Antre), reservasi stok, `model_files.expires_at = null` untuk file yang dipesan.
   - API `/api/admin/orders/**`. Test integrasi untuk transisi, RBAC (customer/curator ditolak), idempotensi, refund.

4. **[ ] Task 4 — Layanan antrean produksi (`admin-production.ts`)**
   - Daftar job aktif diurutkan `priority_due_at`, dikelompokkan nozzle × material × filamen (slot AMS ditampilkan).
   - Unduh `.gcode.3mf` (part per part) dan model asli lewat route staff-only `/api/admin/production/[jobId]/files/[kind]` (stream dari `@plastix/storage`, tanpa membuka key ke klien).
   - Aksi: Mulai cetak (opsional: slice ulang di PC + estimasi PC), Selesai (berat & waktu aktual wajib), Gagal (alasan + berat terbuang → job attempt baru di Antre, tanpa biaya pelanggan). Setiap aksi memotong stok/melepas reservasi dan menggerakkan status pesanan lewat `deriveOrderProgress` dalam satu transaksi.
   - Test integrasi alur lengkap: lunas → Antre → Dicetak → gagal → attempt 2 → QC, plus stok.

5. **[ ] Task 5 — UI `/admin/orders` & `/admin/production` (mobile-first)**
   - Daftar pesanan berupa kartu dengan chip status (segmented filter), detail dengan pelacak 8 tahap, aksi berikutnya sebagai satu CTA primer, form resi, dialog batal + refund (`.sq-dialog`).
   - Antrean produksi: grup nozzle×material×filamen, kartu job dengan tombol unduh, "Mulai cetak" / "Selesai" / "Gagal" sebagai bottom sheet berisi input angka mono `tabular-nums`.
   - Route i18n + `AdminSections` mengaktifkan tautan. Test komponen + QA visual 390/1440.

6. **[ ] Task 6 — Review manual (`/admin/reviews`)**
   - Daftar assessment `MANUAL_REVIEW` yang belum diputuskan (laporan 6 pemeriksaan, dimensi, pratinjau, unduh file asli).
   - Approve: harga satuan override + estimasi berat & waktu + catatan → `override_expires_at`. Reject: alasan → status `REJECT`. Email pelanggan berakun (template baru di `@plastix/mail`, dua bahasa).
   - Keranjang: override kedaluwarsa → hold `quote_expired`; reject → item ditandai ditolak dengan alasan. Checkout mengunci harga override (`is_price_overridden`), memakai estimasi override untuk ETA & reservasi, dan job produksinya tanpa G-code.
   - Test integrasi review → keranjang → checkout.

7. **[ ] Task 7 — Printer, material & stok, harga, pengaturan (`/admin/printers`, `/admin/materials`, `/admin/pricing`)**
   - Printer: status aktif/maintenance, aktivasi nozzle 0,2/0,4/0,6/0,8, faktor koreksi (read-only di sini, diubah lewat laporan), kapasitas.
   - Material & filamen: CRUD (merek, warna, `color_hex`, finish, harga/kg, densitas, ambang), koreksi stok (+/− dengan alasan → audit), indikator stok kritis.
   - Storefront menyembunyikan warna habis: `catalog.ts`, `library.ts`, validasi `cart.ts`/checkout (`isFilamentAvailable`), revalidasi cache katalog saat stok berubah.
   - Harga berversi (riwayat, toggle `isConfigured`) + `shop_settings` (jam cetak/hari, hari kerja, libur, `dailyOrderCap`, `softLaunch`, allowlist email dengan validasi).
   - Test integrasi RBAC owner-only + penyembunyian warna.

8. **[ ] Task 8 — Laporan & ringkasan (`/admin/reports`, `/admin`)**
   - Beacon `visit` (`/api/events/visit`, sekali per sesi via `sessionStorage`, filter bot) + `upload_created` di `/api/uploads`.
   - Laporan: penjualan (omzet lunas, jumlah pesanan, AOV, refund, per jenis item & material, per hari), operasional (lead time Dibayar → Dikirim, tingkat gagal cetak, job selesai), kalibrasi (`calibrationReport` + gerbang PRD yang **gagal** tanpa data nyata + tombol "Terapkan ke printer"), pencarian nihil, funnel 6 tahap. Rentang tanggal tersinkron URL. Grafik mengikuti skill `dataviz` dengan token `DESIGN.md`.
   - Ringkasan `/admin`: pesanan aktif per status, antrean slicing (`getJobCounts`), status printer, stok kritis, review menunggu.

9. **[ ] Task 9 — Job retensi upload 30 hari (`apps/worker`)**
   - `maintenance/retention.ts`: pilih `model_files` `source_type = UPLOAD`, `expires_at < now`, `deleted_at IS NULL`, tidak dirujuk `order_items` dari pesanan yang belum batal. Hapus objek storage (model, preview, output slice + part), hapus `slice_results` dan `cart_items` terkait, set `deleted_at`, catat ringkasan. Bersihkan direktori scratch yatim di jobs dir yang lebih tua dari 24 jam.
   - Scheduler `retention-uploads` pukul `0 3 * * *` `Asia/Jakarta`. Batch per 200 baris, aman diulang (idempoten).
   - Test integrasi Testcontainers + storage `fs` sementara.

10. **[ ] Task 10 — Hapus data mandiri (`/akun`)**
    - Bagian "Data saya": hapus semua file model (blok bila ada pesanan aktif) dan hapus akun (email konfirmasi → `/akun/hapus/konfirmasi?token=…`).
    - Anonimisasi dalam transaksi: nama → "Pelanggan terhapus", email → `deleted+<id>@invalid.plastix.id`, hapus sesi/akun login/alamat/keranjang, pangkas snapshot alamat pesanan ke kota/provinsi, `anonymized_at`. File dihapus dari storage setelah commit. Audit log tanpa PII.
    - ADR 0007 (alasan tidak memakai `deleteUser`). Test integrasi: blok pesanan aktif, token kedaluwarsa/sekali pakai, data terhapus, invoice tetap bisa dibuat owner.

11. **[ ] Task 11 — "Pesan lagi"**
    - Tombol di `/pesanan/[orderNumber]` berstatus Selesai. Item library masuk keranjang dengan harga dan stok terkini (kombinasi yang sudah tidak ditawarkan dilewati dengan pesan). Item upload masuk dengan quote kedaluwarsa dan memicu re-slice dengan profil terbaru. Tambah tombol "Hitung ulang" di keranjang untuk hold `quote_expired`.
    - File yang sudah dihapus pelanggan → item tidak bisa dipesan lagi (pesan jelas).
    - Test integrasi + komponen.

12. **[ ] Task 12 — Verifikasi menyeluruh & QA visual**
    - `pnpm check`, `pnpm --filter @plastix/web build`, `pnpm e2e` (3 E2E lama tetap hijau), QA visual 390 px & 1440 px semua halaman admin + `/akun`, critique `impeccable`, `code-review` seluruh branch, perbarui `CLAUDE.md`/README roadmap & backlog, buka PR (merge hanya oleh Saf).

## Ditunda ke M10 (masuk `backlog.md`)

- Retensi G-code pesanan 30 hari setelah Selesai (PRD §10).
- E2E #4 operasional (lunas → produksi → resi → Selesai di 390 px).
- Pelacakan resi otomatis RajaOngkir (tombol perbarui / polling, auto-Selesai).

## Selesai bila

Saf bisa memproses pesanan sandbox dari Dibayar sampai Selesai di HP (unduh file, slice di PC, catat aktual, resi), menyetujui item review dengan harga override sampai bisa di-checkout, mengubah stok/harga/pengaturan dengan audit log, melihat laporan kalibrasi yang gagal tanpa data nyata, retensi menghapus upload kedaluwarsa di test integrasi, dan pelanggan bisa menghapus data serta memakai "Pesan lagi". Semua ini dengan `pnpm check`, build, dan 3 E2E hijau.
