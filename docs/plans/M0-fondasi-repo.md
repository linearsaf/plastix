# M0 · Fondasi Repo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Repo `Plastix-v1` yang terstruktur (monorepo pnpm + Turborepo), dengan satu paket nyata ber-test (`@plastix/env`), infra dev via Docker Compose, dokumen keputusan, dan CI GitHub Actions yang hijau.

**Architecture:** Monorepo pnpm workspace (`apps/*`, `packages/*`) diorkestrasi Turborepo. Paket internal dikonsumsi sebagai sumber TypeScript (`exports` → `./src/index.ts`), tanpa langkah build. Biome untuk lint + format di level root; `tsc --noEmit` dan Vitest per paket lewat Turbo.

**Tech Stack:** Node 26 LTS, pnpm 12.23.0, Turborepo 2.11, TypeScript 7.0, Biome 2.6.9, Vitest 5.1, zod 4.6, Docker Compose (PostgreSQL 18, Valkey 9, Meilisearch 1.58), GitHub Actions.

**Spec:** `docs/plans/00-master-plan.md` (salinan rencana induk yang disetujui; dibuat di Task 4) + `PRD-website-toko-3d-print.md`.

## Global Constraints

- Node `>=26 <27` (Node 26 "Lithium" LTS). Host saat ini Node 25.7 (EOL, tidak didukung Vitest 5: `^22.12 || ^24 || >=26`) → harus diganti sebelum Task 1.
- pnpm `12.23.0` via `"packageManager"`; corepack tidak tersedia di Node ≥25 → pasang `npm i -g pnpm@12.23.0`.
- TypeScript `^7.0.2`. Tanpa `baseUrl`, tanpa `moduleResolution: node10`, tanpa `esModuleInterop: false` (deprecated/hilang di TS 7). Set `"types"` eksplisit. Next.js 16.4 memakai CLI `tsc` sehingga TS 7 didukung (Context7: `experimental.useTypeScriptCli` default). Jika ada tool yang butuh JS compiler API, turun ke `typescript@6.0.3` dan catat di ADR 0005.
- Nama paket ber-scope `@plastix/*`. Kode, identifier, dan pesan commit dalam bahasa Inggris (Conventional Commits). Dokumen di `docs/` dalam Bahasa Indonesia.
- Akhiran baris LF di semua file (dev di Windows, runtime Linux).
- Tidak ada secret default di kode atau compose. `.env` tidak pernah di-commit.
- Port dev hanya di-bind ke `127.0.0.1`.
- Git: commit awal di `main`, lalu semua task berikutnya di branch `m0/fondasi`; PR ke `main` di-merge oleh Saf saat checkpoint milestone.

## Review Focus

1. **CRLF dari Windows** — file ber-CRLF membuat `biome ci` gagal di CI dan skrip shell rusak di container. Diharapkan: `git ls-files --eol` tidak menampilkan `i/crlf`. Dipaku di Task 1 Step 6.
2. **Secret bocor** — `.env` ter-commit atau pesan error env mencetak nilai rahasia. Diharapkan: `git check-ignore .env` sukses; pesan `EnvError` hanya berisi nama kunci. Dipaku di Task 1 Step 6 dan test Task 2 `does not leak secret values in the error message`.
3. **Versi Node salah** — `pnpm install` dengan Node 25 harus gagal jelas, bukan lolos lalu Vitest error aneh. Dipaku di Task 1 Step 5 (`engineStrict`).
4. **Compose jalan dengan password lemah/kosong** — tanpa `.env`, `docker compose config` harus gagal dengan pesan wajib. Dipaku di Task 3 Step 3.
5. **Port terbuka ke jaringan** — port Postgres/Valkey/Meili hanya di `127.0.0.1`. Dipaku di Task 3 Step 3.

---

### Task 0: Prasyarat host (dikerjakan/disetujui Saf, bukan subagent)

- [ ] **Step 1:** Pasang Node 26 LTS (mis. `winget install OpenJS.NodeJS.LTS`, atau fnm/nvm-windows bila ingin tetap punya Node 25 untuk `../plastix`). Verifikasi: `node -v` → `v26.x`.
- [ ] **Step 2:** `npm i -g pnpm@12.23.0`. Verifikasi: `pnpm -v` → `12.23.0`.
- [ ] **Step 3:** Docker Desktop jalan. Verifikasi: `docker version --format '{{.Server.Version}}'` → tercetak versi server.

### Task 1: Bootstrap monorepo + commit awal

**Files:**
- Create: `.gitignore`, `.gitattributes`, `.editorconfig`, `.node-version`, `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `biome.json`, `apps/.gitkeep`, `packages/.gitkeep`

**Interfaces:**
- Produces: root scripts `lint`, `format`, `typecheck`, `test`, `check`; `tsconfig.base.json` yang di-`extends` setiap paket; task Turbo `typecheck` dan `test`.

- [ ] **Step 1: `git init -b main` di root repo.**
- [ ] **Step 2: Tulis file konfigurasi.**
  - `.gitattributes`: `* text=auto eol=lf`, plus `*.png *.jpg *.stl *.3mf *.glb binary`.
  - `.gitignore`: basis `../plastix/.gitignore` (node_modules, .next, dist, .turbo, *.tsbuildinfo, .env*, kecuali `!.env.example`, logs, Python caches, `storage/`, `tmp/`), tanpa entri `.impeccable` lama.
  - `.node-version`: `26`. `.editorconfig`: utf-8, lf, indent 2 spasi.
  - `package.json`: `name: "plastix"`, `private: true`, `type: "module"`, `packageManager: "pnpm@12.23.0"`, `engines.node: ">=26 <27"`, scripts `lint: "biome ci ."`, `format: "biome format --write ."`, `typecheck: "turbo run typecheck"`, `test: "turbo run test"`, `check: "pnpm lint && pnpm typecheck && pnpm test"`; devDependencies `@biomejs/biome: "2.6.9"`, `turbo: "^2.11.13"`, `typescript: "^7.0.2"`, `@types/node: "^26.6.11"`, `vitest: "^5.1.2"`.
  - `pnpm-workspace.yaml`: `packages: [apps/*, packages/*]`, `engineStrict: true`.
  - `turbo.json`: tasks `typecheck` (`dependsOn: ["^typecheck"]`), `test` (`dependsOn: ["^typecheck"]`, `outputs: []`), `dev` (`cache: false`, `persistent: true`).
  - `tsconfig.base.json`: `target ES2024`, `module NodeNext`, `moduleResolution NodeNext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `isolatedModules`, `verbatimModuleSyntax`, `resolveJsonModule`, `skipLibCheck`, `noEmit`, `types: ["node"]`.
  - `biome.json`: formatter spasi 2, lineWidth 110, quote tunggal (dari `../plastix-claude/biome.json`); `files.includes` mencakup seluruh repo kecuali `node_modules`, `.next`, `.turbo`, `dist`, `storage`, `pnpm-lock.yaml`; linter `recommended`.
- [ ] **Step 3: `pnpm install`.** Expected: lockfile `pnpm-lock.yaml` dibuat, tanpa error.
- [ ] **Step 4: `pnpm check`.** Expected: `biome ci` bersih; Turbo `typecheck`/`test` sukses dengan 0 paket (no tasks).
- [ ] **Step 5: Uji engine strict.** Ubah sementara `engines.node` menjadi `">=99"`, jalankan `pnpm install`. Expected: gagal dengan pesan engine yang menyebut `>=99`. Kembalikan ke `">=26 <27"` dan pastikan `pnpm install` sukses lagi.
- [ ] **Step 6: Verifikasi kebersihan.** `git add -A && git ls-files --eol | grep -c "i/crlf"` → `0`; `git check-ignore .env` → mencetak `.env`.
- [ ] **Step 7: Commit di `main`.**

```bash
git commit -m "chore: bootstrap pnpm + turborepo monorepo"
git switch -c m0/fondasi
```

### Task 2: Paket `@plastix/env` (loader env tervalidasi zod)

**Files:**
- Create: `packages/env/package.json`, `packages/env/tsconfig.json`, `packages/env/src/index.ts`, `packages/env/src/load-env.ts`, `packages/env/src/secret.ts`, `packages/env/src/schemas.ts`
- Test: `packages/env/src/load-env.test.ts`, `packages/env/src/secret.test.ts`, `packages/env/src/schemas.test.ts`
- Create: `.env.example`

**Interfaces:**
- Produces (dipakai M3+ oleh `apps/web`, `apps/worker`, `packages/db`):
  - `class EnvError extends Error { readonly issues: ReadonlyArray<{ key: string; message: string }> }`
  - `loadEnv<S extends z.ZodObject>(schema: S, source?: Record<string, string | undefined>): z.output<S>` — default `source = process.env`; mengumpulkan **semua** kunci tidak valid dalam satu `EnvError`.
  - `secret(options?: { minLength?: number }): z.ZodString` — default `minLength: 32`; menolak placeholder.
  - Schema `z.object`: `baseEnv` (`NODE_ENV` enum `development|test|production` default `development`, `APP_URL` url), `databaseEnv` (`DATABASE_URL` protokol `postgres`/`postgresql`), `valkeyEnv` (`VALKEY_URL` protokol `redis`/`rediss`), `meilisearchEnv` (`MEILISEARCH_URL` http/https, `MEILISEARCH_MASTER_KEY: secret({ minLength: 16 })`), `authEnv` (`BETTER_AUTH_SECRET: secret()`, `BETTER_AUTH_URL` url). Schema lain (storage, duitku, rajaongkir, zoho, slicer) ditambah oleh milestone pemakainya.
- `package.json`: `name: "@plastix/env"`, `type: "module"`, `exports: { ".": "./src/index.ts" }`, scripts `typecheck: "tsc -p tsconfig.json"`, `test: "vitest run"`, dependency `zod: "^4.6.7"`.

- [ ] **Step 1: Tulis test yang gagal.**

```ts
// secret.test.ts
it('rejects placeholder values', () => {
  for (const v of ['replace_with_32_byte_random_hex', 'dev_master_key_change_me', 'changeme-changeme-changeme-changeme', 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'])
    expect(secret().safeParse(v).success).toBe(false);
});
it('rejects values shorter than minLength', () => expect(secret({ minLength: 16 }).safeParse('a1b2c3').success).toBe(false));
it('accepts 64-char random hex', () => expect(secret().safeParse('9f'.repeat(32)).success).toBe(true));

// load-env.test.ts
it('lists every invalid key in one EnvError', () => {
  const err = catchErr(() => loadEnv(databaseEnv.extend(authEnv.shape), {}));
  expect(err).toBeInstanceOf(EnvError);
  expect(err.issues.map((i) => i.key).sort()).toEqual(['BETTER_AUTH_SECRET', 'BETTER_AUTH_URL', 'DATABASE_URL']);
});
it('does not leak secret values in the error message', () => {
  const err = catchErr(() => loadEnv(authEnv, { BETTER_AUTH_SECRET: 'replace_with_32_byte_random_hex', BETTER_AUTH_URL: 'http://localhost:3000' }));
  expect(err.message).toContain('BETTER_AUTH_SECRET');
  expect(err.message).not.toContain('replace_with_32_byte_random_hex');
});
it('defaults NODE_ENV to development', () =>
  expect(loadEnv(baseEnv, { APP_URL: 'http://localhost:3000' }).NODE_ENV).toBe('development'));

// schemas.test.ts
it('rejects non-postgres DATABASE_URL', () =>
  expect(databaseEnv.safeParse({ DATABASE_URL: 'mysql://u:p@h/db' }).success).toBe(false));
it('accepts redis and rediss VALKEY_URL', () => { /* both parse */ });
```

`catchErr` adalah helper lokal di file test yang mengembalikan error yang dilempar.

- [ ] **Step 2: `pnpm --filter @plastix/env test`.** Expected: FAIL (modul belum ada).
- [ ] **Step 3: Implementasi** `secret.ts`, `schemas.ts`, `load-env.ts`, `index.ts` (re-export). Placeholder ditolak dengan regex `/replace|change[_-]?me|placeholder|example|^(.)\1+$/i`. Pesan `EnvError`: `Konfigurasi env tidak valid:\n- KEY: pesan` — pesan per kunci diambil dari issue zod, tanpa `input`.
- [ ] **Step 4: `pnpm --filter @plastix/env test && pnpm check`.** Expected: semua PASS, Biome bersih.
- [ ] **Step 5: Tulis `.env.example`** berisi kunci dari schema di atas + `POSTGRES_PASSWORD` (dipakai Task 3), nilai rahasia berupa placeholder yang **ditolak** `secret()`, plus komentar `openssl rand -hex 32`.
- [ ] **Step 6: Commit.** `git commit -m "feat(env): zod env loader that fails fast without real secrets"`

### Task 3: Infra dev — Docker Compose

**Files:**
- Create: `docker-compose.yml`

**Interfaces:**
- Produces: layanan `postgres` (`postgres:18-alpine`, DB/user `plastix`), `valkey` (`valkey/valkey:9-alpine`, `--appendonly yes --maxmemory 200mb --maxmemory-policy noeviction`), `meilisearch` (`getmeili/meilisearch:v1.58`, `MEILI_ENV=development`) — masing-masing dengan healthcheck seperti `../plastix/docker-compose.yml`. `slicer-sandbox` **tidak** termasuk; ditambahkan di M4 bersama port Dockerfile-nya.

- [ ] **Step 1: Tulis `docker-compose.yml`.** Rahasia wajib: `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?isi POSTGRES_PASSWORD di .env}`, `MEILI_MASTER_KEY: ${MEILISEARCH_MASTER_KEY:?isi MEILISEARCH_MASTER_KEY di .env}`. Port: `127.0.0.1:${PG_PORT:-5432}:5432`, `127.0.0.1:${VALKEY_PORT:-6379}:6379`, `127.0.0.1:${MEILI_PORT:-7700}:7700`. Volume Postgres di `/var/lib/postgresql` (layout image PG 18).
- [ ] **Step 2: Tambah root scripts** `infra:up: "docker compose up -d --wait"`, `infra:down: "docker compose down"`.
- [ ] **Step 3: Verifikasi tanpa `.env`** (jalankan sebelum Step 4 membuat `.env`; pastikan `ls .env` → tidak ada). `docker compose config`. Expected: gagal dengan pesan `isi POSTGRES_PASSWORD di .env`. Lalu, setelah `.env` dibuat di Step 4: `docker compose config | grep -c "host_ip: 127.0.0.1"` → `3`.
- [ ] **Step 4: Verifikasi jalan.** Buat `.env` lokal dari `.env.example` dengan nilai acak; `pnpm infra:up`. Expected: ketiga layanan `healthy`. Lalu `pnpm infra:down`.
- [ ] **Step 5: Commit.** `git commit -m "chore(infra): dev compose for postgres 18, valkey 9, meilisearch 1.58"`

### Task 4: Dokumen keputusan — rencana induk, PRD, ADR, CLAUDE.md

**Files:**
- Create: `docs/plans/00-master-plan.md` (salinan rencana induk yang disetujui, dengan baris stack diganti ke Node 26 / TS 7.0 / Vitest 5 / pnpm 12)
- Modify: `PRD-website-toko-3d-print.md`
- Create: `docs/adr/0001-slicer-transport-ganda.md`, `docs/adr/0002-duitku-api-langsung.md`, `docs/adr/0003-preslice-kombinasi-dikurasi.md`, `docs/adr/0004-berat-kirim-volumetrik.md`, `docs/adr/0005-toolchain-node26-ts7.md`
- Create: `CLAUDE.md`

**Interfaces:**
- Consumes: tabel "Keputusan hasil grilling" di rencana induk (Q1–Q30).
- Produces: PRD yang konsisten dengan keputusan; ADR yang dirujuk M4 (transport), M8 (Duitku, ongkir), M7 (preslice).

- [ ] **Step 1: Salin rencana induk** dari `C:\Users\a_sfn\.claude\plans\kamu-adalah-senior-software-elegant-flute-of-c7601f4e-946e-4026-a363-0f6189ca4780.md` ke `docs/plans/00-master-plan.md`; perbarui baris stack (Node 26 LTS, TypeScript 7.0, Vitest 5, pnpm 12) dan catat bahwa PRD tetap di root.
- [ ] **Step 2: Perbarui PRD** — setiap keputusan Q1–Q30 harus tercermin di bagian yang relevan:
  - §1 versi/tanggal + catatan "rebuild di Plastix-v1"; §3 tabel lingkup (workspace slicer tanpa toolpath, ID+EN, ETA, invoice PDF, refund manual, "Pesan lagi", hapus data mandiri, toolpath → Fase 2);
  - §5 alat orientasi/skala di workspace; §6 rumus + `paymentFeeReservePct`, `ceil`, cache key `sha256 + material + preset + nozzle + skala + orientasi + versi profil`, pre-slice dikurasi;
  - §7 pola listing (filter panel/bottom sheet, sort segmented, "Muat lebih banyak"); §8 checkout wajib akun, Duitku API langsung HMAC-SHA256, berat `max(aktual+kemasan, P×L×T/6000)`, refund manual, invoice, `softLaunch` allowlist;
  - §9 admin produksi/pesanan mobile-first, modul refund; §10 identitas visual → "ditetapkan di M1, lihat `docs/DESIGN.md`" (hapus token Solarpunk), retensi (Q24/Q30), i18n, analitik DB funnel;
  - §11 `SlicerTransport`, next-intl, versi toolchain; §12 entitas baru (`Refund`, `FunnelEvent`, jam operasional, allowlist, field EN katalog, orientasi & versi profil di `SliceResult`);
  - §14 tambah baris keputusan; **ubah semua checklist "Status validasi" menjadi belum tercentang** dengan catatan bahwa centang sebelumnya merujuk repo lama.
- [ ] **Step 3: Tulis 5 ADR** (format: Status, Konteks, Keputusan, Alternatif yang ditolak, Konsekuensi), masing-masing ≤ 1 halaman, isi dari Q5, Q6, Q8, Q9, dan pilihan toolchain + fallback TS 6.0.3.
- [ ] **Step 4: Tulis `CLAUDE.md`** (muat skill `mattpocock-skills:writing-for-agents` dulu): perintah (`pnpm check`, `pnpm infra:up`), struktur repo, aturan (Context7 sebelum API library; port dari `../plastix*` hanya test-first; jangan port UI lama atau adapter Duitku MD5; docs Bahasa Indonesia, kode & commit Inggris; tanpa secret default; LF), dan penunjuk ke `docs/plans/00-master-plan.md` + ADR.
- [ ] **Step 5: Verifikasi.** `pnpm lint` bersih; `grep -n "#C4F000\|Solarpunk" PRD-website-toko-3d-print.md` hanya muncul di catatan riwayat, bukan sebagai aturan aktif; reviewer mencocokkan Q1–Q30 dengan PRD satu per satu.
- [ ] **Step 6: Commit.** `git commit -m "docs: master plan, PRD aligned to grilling decisions, ADRs 0001-0005, CLAUDE.md"`

### Task 5: CI GitHub Actions + repo privat

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: job `check` yang wajib hijau untuk setiap PR; milestone berikutnya menambah job (pytest sandbox, Playwright, Testcontainers).

- [ ] **Step 1: Tulis `ci.yml`.** Trigger `pull_request` dan `push` ke `main`; `concurrency` per ref dengan `cancel-in-progress`; `permissions: contents: read`; langkah: `actions/checkout`, `pnpm/action-setup` (membaca `packageManager`), `actions/setup-node` dengan `node-version-file: .node-version` dan `cache: pnpm`, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`. Pakai major versi action terbaru (cek di GitHub Marketplace saat implementasi).
- [ ] **Step 2: Commit.** `git commit -m "ci: lint, typecheck, test on node 26"`
- [ ] **Step 3: Buat repo privat & push.** Pastikan `gh repo view linearsaf/plastix-v1` belum ada; lalu `gh repo create linearsaf/plastix-v1 --private --source . --remote origin`, `git push -u origin main`, `git push -u origin m0/fondasi`.
- [ ] **Step 4: Buka PR** `m0/fondasi` → `main` berjudul `M0 · Fondasi repo`, isi ringkasan task + checklist gerbang, diakhiri baris atribusi dari harness.
- [ ] **Step 5: Verifikasi CI.** `gh pr checks --watch`. Expected: job `check` sukses. Jika gagal: perbaiki di branch, commit, push ulang sampai hijau.

---

## Gerbang M0 (selesai bila)

- PR `M0 · Fondasi repo` hijau di CI, berisi Task 1–5.
- `pnpm check` dan `pnpm infra:up` sukses di host Saf (Node 26).
- PRD + ADR mencerminkan Q1–Q30; tidak ada token Solarpunk yang masih berlaku.
- Checkpoint dengan Saf: review PR, lalu Saf merge ke `main`.
