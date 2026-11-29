# Rencana Implementasi — Plastix MVP (`Plastix-v1`)

> Salinan rencana induk yang disetujui Saf. Stack: Node 26 LTS, TypeScript 7.0, Vitest 5, pnpm 12. PRD tetap di root (`PRD-website-toko-3d-print.md`); ADR di `docs/adr/`.

## Context

`Plastix-v1/` baru berisi `PRD-website-toko-3d-print.md` (PRD tetap di root repo; dokumen lain di `docs/`). Dua percobaan sebelumnya (`../plastix` hampir MVP, `../plastix-claude` fondasi kecil yang rapi) ditinggalkan karena **UI/UX tidak memuaskan (identitas visual, tata letak, polish/mobile)** dan Saf ingin **proses yang lebih disiplin**. Tanpa deadline: rilis saat semua gerbang PRD lolos (akurasi fisik berat ≤5%, waktu ≤15%; pesanan nyata lancar end-to-end).

Hasil yang dituju: repo baru yang dibangun milestone demi milestone dengan TDD, review per task, dan identitas visual baru, memakai ulang backend lama yang sudah terbukti lewat port *test-first*.

## Fakta lingkungan

- Windows 11, Docker Desktop 29.9 (WSL2, tanpa distro Ubuntu), Node v25.7 (EOL; dipindah ke Node 26 LTS di M0), git 2.53, **pnpm belum terpasang** (dipasang via npm; corepack tidak ada di Node ≥25). Folder belum repo git saat rencana ini ditulis. MCP GitHub gagal konek → pakai `gh` CLI.
- Unix socket Windows-host ↔ container Linux tidak jalan → transport ganda (Q5).

## Keputusan hasil grilling

| # | Keputusan |
|---|---|
| Q3 | Port backend lama **test-first**; UI, webhook, fungsi harga ditulis ulang |
| Q4/Q11/Q12/Q21 | Identitas Solarpunk PRD §10 dibatalkan. Arah baru diturunkan (bukan klon) dari referensi: **createwithaihub.com** (kertas hangat, tinta gelap, satu aksen, hairline, radius kecil, shadow hanya saat hover, micro-motion taktil), **makerworld.com** (listing), **printables.com/slice** (workspace). Kepribadian: *bengkel kurasi yang presisi*. 2 arah comp → Saf pilih → `DESIGN.md` + token `@theme`. Alur pengguna PRD dipertahankan |
| Q5 | `SlicerTransport`: Unix socket (prod/Linux/CI) + `docker exec` ke sandbox long-running (dev Windows) |
| Q6 | Duitku **API langsung** (inquiry v2, HMAC-SHA256): QR/VA/countdown di halaman Plastix; e-wallet via `paymentUrl` |
| Q7 | Upload/quote/keranjang anonim (Better Auth `anonymous`); **checkout wajib akun**; merge via `onLinkAccount` |
| Q8 | Pre-slice library hanya **kombinasi dikurasi** (default PLA semua preset + PETG Standar); prioritas di bawah upload |
| Q9 | Berat ongkir = `max(berat filamen + kemasan, P×L×T/6000)` |
| Q10 | Harga dibulatkan **ke atas** ke kelipatan `roundingStepIdr` |
| Q13 | Eksekusi **subagent per task** + review dua tahap; checkpoint Saf per milestone |
| Q14 | GitHub privat + Actions; branch per milestone, commit per task |
| Q15 | TDD `packages/core`; integrasi Testcontainers (Postgres/Valkey); pytest sandbox; Playwright 3 alur kritis |
| Q16 | "Estimasi dikirim" (antrean ÷ jam operasional/hari + `dailyOrderCap`) di produk & checkout |
| Q17 | Refund manual, dicatat di admin + email |
| Q18 | Workspace upload ala slicer **tanpa preview toolpath** (toolpath → Fase 2); orientasi masuk cache key |
| Q19 | Library: filter panel kiri / bottom sheet HP, sort segmented, chip kategori, kartu foto nyata, "Muat lebih banyak" tersinkron URL |
| Q20 | Micro-motion (hormati reduced-motion), 3D hanya di viewer, **mode terang saja** (token siap dark) |
| Q22/Q29 | **ID + EN** via `next-intl` (`as-needed`: `/` ID, `/en` EN): UI + kebijakan + email; konten katalog EN opsional dengan fallback ID; hreflang + sitemap |
| Q23 | Parameter `paymentFeeReservePct` (seragam, tidak tampil sebagai biaya) |
| Q24/Q30 | Upload tak dipesan: hapus 30 hari. File model pesanan: **simpan sampai pelanggan minta hapus** (fitur hapus data mandiri). G-code: hapus 30 hari setelah Selesai. Tombol **"Pesan lagi"** = re-quote + re-slice profil terbaru |
| Q25 | `/admin/production` & `/admin/orders` mobile-first; admin lain desktop-first |
| Q26/Q27 | Funnel dari event DB di `/admin/reports`, log pino + uptime check (tanpa tracker pihak ketiga). Image → GHCR → deploy workflow manual via SSH. Flag `softLaunch`: checkout hanya email allowlist |
| Q28 | Invoice/kwitansi PDF per pesanan lunas (lampiran email lunas) |

Default teknis yang ikut (tidak ditanyakan karena konvensional): verifikasi email wajib sebelum checkout; owner awal dibuat lewat skrip CLI; metode bayar aktif dibaca dari API Duitku `getPaymentMethod`; semua layanan J&T yang dikembalikan RajaOngkir ditampilkan.

## Stack & versi (dipin di M0)

Node 26 LTS (engines + image `node:26-slim`; host Node 25 sudah EOL dan tidak didukung Vitest 5), pnpm 12.23 (dipasang via npm; corepack tidak ada di Node ≥25) + Turborepo 2.11, TypeScript 7.0 strict (fallback 6.0.3 bila ada tool butuh JS compiler API), Biome 2.6, Next.js 16.4 (App Router, `proxy.ts`, `cacheComponents`), React 19.3, Tailwind 4.3, next-intl 4.14, Better Auth 1.7, Drizzle ORM 0.45 + drizzle-kit (migrasi `generate`/`migrate`, **bukan** `push --force`), PostgreSQL 18, BullMQ 6 + Valkey 9, Meilisearch 1.58 (+ meilisearch-js), three 0.187 + R3F 9.8 + drei 10, zod 4, nodemailer (Zoho SMTP), `@aws-sdk/client-s3` + `s3-request-presigner` (R2), Vitest 5, Playwright, Testcontainers, pytest.

```
apps/web            Next.js storefront + admin + API + SSE
apps/worker         BullMQ: slice, preslice, bulk-import, order-expiry, maintenance
packages/core       pricing, shipping weight, order state machine, ETA, calibration, rajaongkir, license gate
packages/duitku     signature, callback verify, IP allowlist, client (inquiry, status, payment methods)
packages/db         Drizzle schema, migrations, seed
packages/storage    driver fs | s3 (R2) + migrate-r2 (SHA-256)
packages/queue      nama antrean, prioritas, skema job slice, cache key (dipakai web + worker)
services/slicer-sandbox  Ubuntu 24.04 + Bambu Studio AppImage + Python mesh checks
infra/              compose prod, nginx, r2/cors.json
docs/               PRD, DESIGN.md, plans/, adr/
```

## Temuan Context7 yang dipakai

- **Next.js 16.4**: `proxy.ts` (cek sesi optimistik saja, otorisasi tetap di server); SSE via Route Handler `ReadableStream` + `request.signal`; katalog `'use cache'` + `cacheTag` → `revalidateTag` saat publish.
- **next-intl 4.14**: `defineRouting({ localePrefix: 'as-needed' })`, `createMiddleware(routing)` disusun di dalam `proxy.ts` bersama cek auth.
- **Better Auth 1.7**: plugin `anonymous({ onLinkAccount })`, `admin({ ac, roles })` dengan `createAccessControl` untuk `owner/operator/curator`, Google via `signIn.social`.
- **BullMQ 6.5**: `upsertJobScheduler(..., { pattern, tz: 'Asia/Jakarta' })` untuk retensi 03:00; `job.updateProgress` → `QueueEvents.on('progress')` → SSE; prioritas job (upload > preslice).
- **Meilisearch**: `updateSynonyms`, `updateTypoTolerance`, `updateFilterableAttributes`, `updateSortableAttributes`, faceting.
- **R3F 9.8**: `useLoader(STLLoader)` → `BufferGeometry`; `<Canvas fallback>` + error boundary → fallback 2D.
- **Duitku**: HMAC-SHA256 (MD5 obsolete). Request `merchantCode+merchantOrderId+paymentAmount`; callback `merchantCode+amount+merchantOrderId`, body `x-www-form-urlencoded`; whitelist IP produksi/sandbox Duitku; `expiryPeriod` menit (1440).
- **RajaOngkir Komerce v1**: `GET /destination/domestic-destination?search=` (debounce + cache), `POST /calculate/domestic-cost` (`origin`, `destination`, `weight` gram, `courier=jnt`) — tanpa dimensi → Q9.
- **R2**: presigned PUT `region:'auto'`, `ContentType` ikut ditandatangani, CORS bucket wajib; presigned PUT tidak membatasi ukuran → `HeadObject` cek `ContentLength ≤ 100 MB` sebelum job dibuat.
- **Tailwind v4**: token di `@theme`, kosongkan namespace default yang tidak dipakai (`--color-*: initial`).

## Peta port dari repo lama

| Sumber | Tujuan | Ubah saat port |
|---|---|---|
| `../plastix/services/slicer-sandbox/` (`Dockerfile`, `runner.py`, `mesh_analyzer.py`, `bambu_runner.py`, `tests/`) | `services/slicer-sandbox/` | Benar-benar jalankan Xvfb atau buktikan tak perlu; input orientasi; versi profil di output; profil kustom Saf di `/profiles` |
| `../plastix/packages/storage/src/{fs-driver,s3-driver}.ts` + skrip migrate | `packages/storage/` | Verifikasi ukuran via `HeadObject`; tanpa secret default |
| `../plastix-claude/packages/duitku/src/{signature,callback,ip-allowlist,client}.ts` + test | `packages/duitku/` | Tambah inquiry v2 + `getPaymentMethod` |
| `../plastix-claude/packages/core/src/calibration/report.ts` + test | `packages/core/src/calibration/` | Gerbang **gagal** jika tidak ada data cetak nyata |
| `../plastix-claude/.../pricing/price.ts` + faktor waktu dari `../plastix/packages/core/src/pricing.ts` | `packages/core/src/pricing/` | `ceil`, `paymentFeeReservePct`, `P_min` |
| `../plastix/packages/db` (skema) | `packages/db/` | Migrasi nyata; tambah: orientasi & versi profil di `SliceResult`, field EN katalog, `Refund`, retensi, jam operasional, allowlist soft launch, tabel event funnel |
| `../plastix/apps/worker/src/` (processors) | `apps/worker/` | Pakai `SlicerTransport`; prioritas antrean |
| `../plastix/packages/core` (RajaOngkir, berat kirim, license gate, bulk CSV) | `packages/core/` | Test dulu, lalu port |
| `../plastix/infra/{nginx,r2}`, compose files | `infra/`, root | Tambah allowlist IP Duitku di Nginx |

**Tidak di-port:** semua komponen UI, adapter Duitku MD5, route webhook lama, logika "LOLOS" palsu di spike kalibrasi.

## Milestone

Ketergantungan: M0 → (M1 ∥ M2 → M3 → M4) → M5 → M6 → M7 → M8 → M9 → M10. M1 (desain) berjalan paralel dengan backend, tapi **wajib selesai sebelum M5**.

**M0 · Fondasi repo.** `git init`, repo GitHub privat (`gh`), pnpm 12 via npm, Turborepo, TS strict, Biome, Vitest workspace, CI Actions (lint, typecheck, test), `docker-compose.yml` dev (postgres, valkey, meilisearch, slicer-sandbox), skema env zod (gagal start tanpa secret), PRD diperbarui sesuai tabel keputusan, ADR untuk keputusan Q5/Q6/Q8/Q9. *Selesai bila:* CI hijau di repo kosong-berstruktur.

**M1 · Arah desain.** 2 arah comp (beranda, listing library, workspace upload; 390 & 1440 px) → Saf memilih → `DESIGN.md`, token `@theme`, tipografi, primitif UI (Button, Input, Chip, Segmented, Sheet, Dialog, Toast, Card, angka mono `tabular-nums`), primitif motion (reveal, sweep, lift) dengan reduced-motion. *Selesai bila:* Saf menyetujui arah + halaman contoh primitif.

**M2 · Domain core (TDD).** Pricing, berat kirim, state machine pesanan (8 status + cabang review/gagal/batal-refund), masa berlaku quote, kalkulator ETA, port `duitku` + kalibrasi, klien RajaOngkir, license gate. *Selesai bila:* unit test hijau, rumus cocok dengan contoh hitung manual.

**M3 · Data & storage.** Skema Drizzle + migrasi + seed (P1S, 4 nozzle, 4 preset, 5 material, 12 kategori, sinonim ID–EN), port `storage`, test integrasi Testcontainers.

**M4 · Pipeline slicing.** Port sandbox, `SlicerTransport` (socket + docker exec), antrean slice/preslice berprioritas, cache key `sha256 + material + preset + nozzle + skala + orientasi + versi profil`, progres → SSE, pytest + test integrasi jalur socket di compose. *Selesai bila:* sampel model ter-slice, file ≤20 MB ≤60 detik.

**M5 · Auth, i18n, kerangka app.** Better Auth (email+verifikasi, Google, anonymous merge, roles), `proxy.ts` (next-intl + auth optimistik), layout, navigasi, pencarian Ctrl+K, pesan `id`/`en`.

**M6 · Workspace upload.** Preview klien (STL/3MF/OBJ), build plate P1S di R3F, auto-orient + letakkan di sisi/putar 90°/skala + prompt satuan, panel pengaturan + mode lanjut, panel hasil tanpa layout shift, 6 pemeriksaan, status perlu review, split 3MF multi-objek, centang pernyataan hak, rate limit, `AbortController`. *Selesai bila:* E2E #1 (upload → harga) hijau.

**M7 · Library.** SSR katalog + cache tag, indeks Meilisearch, panel filter / bottom sheet, sort segmented, chip, kartu, "Muat lebih banyak", halaman produk (foto, viewer GLB ringan, konfigurator kombinasi dikurasi, atribusi CC BY, ETA), log pencarian nihil; admin katalog CRUD + bulk import ZIP+CSV + antrean preslice. *Selesai bila:* E2E #2 (library → keranjang) hijau.

**M8 · Keranjang, checkout, bayar, kirim.** Keranjang campuran, penahanan review/quote kedaluwarsa, alamat + pencarian tujuan, ongkir J&T (Q9), ETA, inquiry Duitku + halaman bayar (QR, VA salin, redirect e-wallet, countdown 24 jam), webhook (HMAC, allowlist IP, idempoten, cek nominal, `checkStatus`), job kedaluwarsa, email Zoho dua bahasa, invoice PDF, allowlist soft launch. *Selesai bila:* E2E #3 (checkout → callback sandbox → Dibayar) hijau.

**M9 · Admin & operasional.** Ringkasan, pesanan & produksi mobile-first (grup nozzle×material×filamen, unduh G-code, mulai/selesai/gagal, berat & waktu aktual), review manual + override harga, printer, material & stok (warna habis tersembunyi), pricing berversi + `isConfigured`, laporan (penjualan, selisih kalibrasi, pencarian nihil, funnel), refund manual, audit log, job retensi (Q24/Q30), hapus data mandiri, "Pesan lagi".

**M10 · Hardening & soft launch.** Security review (sandbox, webhook, upload, akses file), CWV + uji HP fisik, a11y, `docker-compose.prod.yml` + Nginx + workflow deploy GHCR/SSH, skrip backup & disk, setup R2 + migrasi, **gerbang kalibrasi fisik** (3–5 cetak uji di P1S, data nyata), checklist soft launch. *Dipecah 29 Nov 2026:* **M10a** (retensi G-code, pelacakan resi, E2E #4, tindak lanjut review M9, hardening CI; `docs/plans/M10a-retensi-lacak.md`) lalu **M10b** (sisanya, digrill setelah M10a di-merge).

## Skill yang dipakai

| Kapan | Skill |
|---|---|
| Sesi ini | `mattpocock-skills:grilling` (selesai) |
| Awal tiap milestone | `superpowers:writing-plans` → rencana task kecil di `docs/plans/M<n>-*.md` |
| Eksekusi | `superpowers:subagent-driven-development`, `superpowers:test-driven-development`, `superpowers:verification-before-completion`, `superpowers:systematic-debugging` (saat ada bug) |
| M2 | `mattpocock-skills:domain-modeling` (state machine pesanan, glosarium ID/EN) |
| M1 & tiap halaman UI | `impeccable` (arah, comp, critique, polish), `no-ai-design-slop`, `tailwindcss`, `modern-web-guidance` (wajib untuk HTML/CSS/JS klien), `emil-design-eng` + `animate` + `optimize-web-animations` (micro-motion), `mobile-native` |
| M6–M7 viewer | `threejs`, `3d-orbit-inspect-demo` (pola interaksi orbit/inspect) |
| M9 laporan | `dataviz` |
| Akhir milestone | `superpowers:requesting-code-review` / `code-review`, `run` (jalankan app), `superpowers:finishing-a-development-branch` |
| M8, M10 | `security-review` |
| Sepanjang jalan | Context7 sebelum menyentuh API library (Next.js, next-intl, Better Auth, Drizzle, BullMQ, Meilisearch, R3F, Duitku, RajaOngkir, R2, Testcontainers, generator PDF) |

## Verifikasi

- **CI per PR:** Biome, `tsc`, Vitest (unit + integrasi Testcontainers), pytest di container sandbox, Playwright 3 alur kritis di stack compose, build image.
- **Per milestone:** jalankan `docker compose up` + `pnpm dev`, ikuti gerbang "selesai bila"; screenshot 390 & 1440 px dibandingkan dengan `DESIGN.md` + critique `impeccable`.
- **End-to-end sebelum soft launch:** upload STL sampel → harga ≤60 detik → keranjang + item library → checkout (Duitku sandbox) → callback → Dibayar → antrean produksi → catat aktual → resi J&T → Selesai → invoice PDF + email; lalu "Pesan lagi" dan hapus data mandiri.
- **Gerbang fisik:** laporan kalibrasi dari cetak nyata Saf (berat ≤5%, waktu ≤15%); laporan harus **gagal** jika data tidak ada.

## Ketergantungan dari Saf

Memilih arah desain (M1); ekspor profil Bambu Studio; cetak uji fisik; akun Duitku (Usaha Mikro) + kredensial sandbox; API key RajaOngkir; SMTP Zoho; Google OAuth client; bucket R2; `gh auth login` untuk repo privat; foto produk nyata; tinjauan teks kebijakan dan terjemahan EN.
