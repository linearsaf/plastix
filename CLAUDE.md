# Taktils

Toko jasa cetak 3D (FDM) di `taktils.com`: upload file atau pilih dari library, harga dari hasil slicing nyata, bayar, produksi, kirim J&T. Monorepo pnpm + Turborepo, dibangun per milestone (M0–M10).

## Sumber kebenaran

- `PRD-website-toko-3d-print.md`: spesifikasi yang mengikat (tetap di root).
- `docs/plans/00-master-plan.md`: keputusan Q1–Q30, stack, peta port, milestone. Rencana tiap milestone ada di `docs/plans/M<n>-*.md`.
- `docs/adr/`: alasan keputusan teknis. Baca sebelum mengubah transport slicer (0001), Duitku (0002), pre-slice (0003), berat kirim (0004), toolchain (0005), runtime sandbox slicer (0006), hapus akun dengan anonimisasi (0007).
- `DESIGN.md` (root): identitas visual, dibuat di M1. Tidak ada keputusan visual sebelum file ini ada.

## Perintah

- `pnpm check`: `biome ci .` + `turbo run typecheck` + `turbo run test`. Hijau sebelum commit.
- `pnpm fix`: `biome check --write .` memperbaiki format dan lint/organizeImports otomatis (yang ditegakkan `pnpm lint`). `pnpm format` hanya memformat. Markdown tidak diformat Biome.
- `pnpm infra:up` / `pnpm infra:down`: Docker Compose (project `taktils`: postgres 18, valkey 9, meilisearch 1.58). Secret wajib ada di `.env`; tidak ada default. Port host bisa diganti lewat `PG_PORT`, `VALKEY_PORT`, `MEILI_PORT`, dan URL di `.env` harus mengikuti. `POSTGRES_PASSWORD` hanya berlaku saat volume pertama kali dibuat; menggantinya butuh `docker compose down -v`.
- `pnpm --filter @taktils/db db:generate | db:migrate | db:seed`: migrasi Drizzle dibuat dengan `generate` (tidak pernah `push`); script dijalankan Node langsung dengan `--env-file-if-exists=../../.env`. Seed idempoten dan tidak menimpa data yang sudah ada.
- Sandbox slicer: `docker build -t taktils-slicer-sandbox services/slicer-sandbox` lalu `docker run --rm --network none --read-only --tmpfs /tmp --cap-drop ALL taktils-slicer-sandbox pytest -q` (di Git Bash Windows awali dengan `MSYS_NO_PATHCONV=1`). Gerbang waktu: `node --env-file-if-exists=../../.env src/scripts/slice-sample.ts` di `apps/worker`. Worker: `pnpm --filter @taktils/worker start`.
- Owner pertama: `pnpm --filter @taktils/auth create-owner -- --email … --name …` (email atur ulang kata sandi dikirim; tidak ada kata sandi yang dicetak).
- Admin M9: halaman `/admin/{orders,production,reviews,printers,materials,pricing,reports}`; layanan di `apps/web/src/lib/server/admin/` (route API memakai `requireStaffApi(permission)`, setiap perubahan menulis `audit()`). Status pesanan Dibayar → Antre → Dicetak → QC diturunkan dari job lewat `syncOrderProgress`; tidak ada yang otomatis masuk printer (M9-Q1/Q2).
- Worker `QUEUE_MAINTENANCE`: `expire-unpaid-orders` tiap 5 menit; `retention-uploads` pukul 03:00 `Asia/Jakarta` (`purgeExpiredUploads` + `purgeOrderGcode` + `JobsDir.pruneStale`); `track-shipments` pukul 07, 11, 15, 19 `Asia/Jakarta` (dan sesuai permintaan dari tombol "Perbarui" admin). `retention-uploads` juga membuang G-code kustom 30 hari setelah pesanan ditutup (G-code pustaka kurasi dikecualikan, lihat ADR 0003). Hapus data mandiri (`/akun`, `/hapus-akun`) menandai file lalu memicu job retensi; alasan desainnya di ADR 0007.
- Web: halaman privat memanggil `requireSession('/path', { verified?, staff?, permission? })` di server; `proxy.ts` hanya redirect optimistik. Path internal = path Bahasa Indonesia (`/masuk`, `/akun`); link memakai `AppHref`. Locale default `en`: URL tanpa prefix berbahasa Inggris (`/sign-in`), Bahasa Indonesia di `/id/...` (hanya lewat pilihan manual; tidak ada deteksi bahasa). URL di server/email dibangun dengan `getPathname`. Alur upload/quote M6 berada di `/unggah` (`/api/uploads`, `/api/storage/{upload,download}`, `/api/quotes` + SSE `/events`, `ensureAnonymousSession`).
- Tracker resi: tanpa `RAJAONGKIR_API_KEY` dan bila `devSimulatorsAllowed`, worker memakai simulator (AWB berawalan `SIMDLV` = terkirim, AWB lain = dalam perjalanan). Worker produksi wajib berjalan dengan `NODE_ENV=production`, kalau tidak bisa jatuh ke simulator; log startup menyebut tracker aktif.
- `pnpm e2e`: menjalankan 4 spec Playwright E2E di `apps/web` (`upload-to-price`, `library-to-cart`, `checkout-to-paid`, `operations-flow`); butuh worker yang berjalan dengan kode terbaru dan stack lokal aktif (`pnpm infra:up`, `db:migrate`, `db:seed`, `pnpm --filter @taktils/worker start`; memakai dev server lokal port 3000 bila sudah jalan atau menyalakan sendiri).
- Test integrasi (Testcontainers, `*.integration.test.ts`) butuh Docker: dilewati dengan peringatan bila daemon mati, gagal bila `REQUIRE_DOCKER=1` (CI). Setelah run dengan Docker mati, jalankan ulang dengan `REQUIRE_DOCKER=1` (kini ikut hash turbo, jadi hasil skip tidak diputar ulang dari cache).

## Struktur

- `packages/env` (`@taktils/env`): `loadEnv`, `EnvError`, `secret()`, `isPlaceholder`, skema `baseEnv`, `databaseEnv` (menolak password placeholder), `valkeyEnv`, `meilisearchEnv`, `authEnv`, `storageEnv` (`fs` | `s3`).
- `packages/db` (`@taktils/db`): skema Drizzle, migrasi di `drizzle/`, `createDb`, `runMigrations`, `seed`.
- `packages/queue` (`@taktils/queue`): antrean `slice`, prioritas (upload 1, pre-slice 10), skema job, id job deterministik, cache key.
- `apps/worker` (`@taktils/worker`): `SlicerTransport` (socket | docker exec, `slicerEnv`), `processSlice`, `enqueuePreslice`.
- `services/slicer-sandbox`: Python + Bambu Studio CLI, satu request JSON per koneksi/proses.
- `packages/mail` (`@taktils/mail`): `createMailer(mailEnv)` (nodemailer SMTP). Dev: Mailpit di compose, UI http://localhost:8025.
- `packages/auth` (`@taktils/auth`): Better Auth. Bangun instance hanya lewat `createAuthFromEnv()` (web dan skrip memakai storage yang sama; instance berbeda konfigurasi menolak token satu sama lain). `roles`/`can` untuk peran owner/operator/curator, `policy` untuk aturan kata sandi (aman untuk browser).
- `packages/storage` (`@taktils/storage`): driver `fs` / R2, `createStorage(env)`, `verifyUploadSize` (wajib sebelum file upload dipakai; presigned PUT tidak membatasi ukuran).
- Package internal dikonsumsi sebagai source TS (`exports` → `./src/index.ts`). Import relatif memakai ekstensi `.ts` (`./x.ts`; `allowImportingTsExtensions`). Tanpa enum, namespace, atau parameter property (`erasableSyntaxOnly`), supaya Node dapat menjalankan source TS langsung.
- Peta lengkap `apps/`, `packages/`, `services/` ada di master plan.

## Aturan

- Docs Bahasa Indonesia; kode, identifier, dan pesan commit Bahasa Inggris (Conventional Commits).
- Copy antarmuka dan email berbahasa Inggris memakai ejaan US (`color`, `license`, `canceled`, `catalog`). Nilai data seperti status `cancelled` tidak diubah.
- Ambil dokumentasi library lewat Context7 sebelum menyentuh API library.
- Backend lama di `../plastix` dan `../plastix-claude` hanya referensi. Port modul backend test-first sesuai peta port di master plan.
- Tulis ulang dari nol: komponen UI lama, adapter Duitku MD5, route webhook lama, dan logika "LOLOS" palsu di spike kalibrasi.
- Secret datang dari env saja, tanpa nilai default. Akhir baris LF.
- Satu branch per milestone (`m0/fondasi`, ...), satu commit per task. Saf yang merge PR.
- Toolchain: Node 26 LTS, pnpm 12.23, TypeScript 7.0, Vitest 5, zod 4, Biome 2.6.9. Bila `pnpm` mengembalikan `error: CommandNotFound` di Windows (proxy nvm-windows usang), taruh `%AppData%\npm` di depan PATH untuk sesi itu.
- `exactOptionalPropertyTypes` aktif: tangani gesekan dengan library secara lokal (`?: T | undefined`), jangan dimatikan global tanpa ADR.
- YAML memakai kutip tunggal (pnpm menulis ulang `pnpm-workspace.yaml` dengan gaya itu).
