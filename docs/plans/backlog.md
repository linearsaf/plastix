# Backlog temuan tertunda

Temuan review yang sengaja ditunda ke milestone tertentu. Saat menulis rencana milestone (`superpowers:writing-plans`), masukkan butir milestone itu ke Global Constraints atau task yang relevan, lalu hapus dari sini.

Sumber: review per task + review akhir M0 (PR #1).

## M1 — saat `apps/web` pertama kali dibuat

- Pastikan Turbopack me-resolve import `./x.ts` dari paket workspace (`transpilePackages: ['@plastix/env', …]` di `next.config.ts`).
- Buktikan `next build` lolos typecheck dengan TypeScript 7 (CLI `tsc`), lalu tambahkan sumber + versi di ADR 0005 (Context7: Next.js v16.4.5, `experimental.useTypeScriptCli`).
- `docs/plans/00-master-plan.md`: pohon folder masih menaruh PRD di `docs/` — PRD ada di root.

## M2 — domain core

- ADR 0004: tetapkan pembulatan berat volumetrik ke gram bulat sebelum dikirim ke RajaOngkir (usulan: `ceil`).
- PRD §6: `ceil_step` dijalankan sebelum `max(P_min, …)`; tetapkan `P_min` wajib kelipatan `roundingStepIdr`, atau bulatkan seluruh ekspresi.
- Hapus `minimumReleaseAgeExclude: ['@types/node@26.6.11']` di `pnpm-workspace.yaml` setelah versi itu lolos gerbang umur rilis; pastikan `--frozen-lockfile` tetap lolos di CI.

## M3 — data & storage

- Validasi password DB: `POSTGRES_PASSWORD` dan password di `DATABASE_URL` belum dicek placeholder (`.env.example` yang disalin apa adanya akan menjalankan Postgres dengan `replace_with_postgres_password`).
- `.env.example`: tambahkan contoh override `PG_PORT` / `VALKEY_PORT` / `MEILI_PORT` (dikomentari) + catatan bahwa URL harus ikut berubah.
- Tetapkan di mana `.env` dimuat untuk aplikasi (Next.js memuat dari `apps/web`, tsx tidak memuat apa pun): `--env-file=../../.env`, `@next/env` `loadEnvConfig(repoRoot)`, atau `.env` per app.
- `turbo.json`: deklarasikan `env` / `passThroughEnv` (strict env mode default di Turbo 2.x — `DATABASE_URL`, `DOCKER_HOST` untuk Testcontainers bisa terbuang) dan task `build` dengan output `.next/**`.
- CI: `timeout-minutes` saat job Testcontainers ditambahkan.
- `@plastix/env` kosmetik: baris ganda di `EnvError` saat `min` dan placeholder sama-sama gagal; belum ada assertion format pesan persis / fallback `(root)`; belum ada kasus negatif `valkeyEnv` / `meilisearchEnv`.
- Catatan dokumen: `POSTGRES_PASSWORD` hanya diterapkan saat volume pertama kali diinisialisasi; mengganti di `.env` belakangan butuh `docker compose down -v`.
- `exactOptionalPropertyTypes` bisa bergesekan dengan Drizzle / Better Auth / R3F — tangani lokal, jangan dimatikan global tanpa catatan ADR.

## M4 — pipeline slicing

- CI guard compose (bersama penambahan `slicer-sandbox`): `docker compose config` harus gagal tanpa env dengan pesan `isi … di .env`, dan dengan env dummy setiap port ter-publish ber-`host_ip: 127.0.0.1`.
- Healthcheck Meilisearch belum punya `start_period` (bisa juga di M10).

## M10 — hardening

- `cancel-in-progress` CI juga membatalkan run `push` ke `main`; batasi ke PR (`${{ github.event_name == 'pull_request' }}`) saat deploy jalan dari `main`.
- Pin action ke commit SHA + `persist-credentials: false` di checkout.

## Edit PRD berikutnya

- §8 menyebut batas bayar 24 jam dua kali; sisakan satu.

## Catatan host Saf

- `.env` lokal memakai port 5433 / 6380 / 7701 karena container `../plastix` memegang port default. Setelah stack lama dimatikan, hapus override dan kembalikan URL ke port default.
- PATH user: `nvm\.nodejs` (proxy nvm-windows) ada sebelum `%AppData%\npm`, sehingga `pnpm` di shell baru jatuh ke proxy rusak. Perbaikan permanen: pindahkan `%AppData%\npm` ke depan entri nvm di PATH user (atau hapus nvm-windows bila tidak dipakai).

## M6 — workspace upload (dari review M1)

- Parse model di Web Worker (STL/3MF/OBJ hingga 100 MB) supaya UI tidak membeku; di M1 parsing masih di main thread dengan satu yield sebelum parse.
- Verifikasi konvensi pembelahan segitiga painting (sisi khusus & urutan anak) dengan 3MF nyata yang memakai kuas lingkaran; tambahkan batas kumulatif ukuran entri zip.
