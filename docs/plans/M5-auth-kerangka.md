# M5 · Auth, i18n, Kerangka App — Implementation Plan

> Eksekusi inline (superpowers:executing-plans), tanpa subagent. TDD; `pnpm check` hijau sebelum tiap commit. Langkah memakai checkbox (`- [ ]`).

**Goal:** pelanggan bisa memakai situs secara anonim, mendaftar/masuk (email + kata sandi, Google), memverifikasi email, dan tidak kehilangan file/keranjang anonimnya; tim internal punya peran `owner/operator/curator` dan kerangka admin; semua halaman berbagi header, footer, menu akun, dan Ctrl+K dalam dua bahasa.

**Architecture:** `packages/mail` (`@plastix/mail`, nodemailer + SMTP dari env; Mailpit menangkap email saat dev). `packages/auth` (`@plastix/auth`, factory Better Auth: Drizzle adapter, plugin `anonymous` + `admin` dengan access control, email verifikasi/reset dua bahasa, rate limit di Valkey, penggabungan data anonim). `apps/web` memasang handler `/api/auth/[...all]`, `proxy.ts` (next-intl + cek cookie optimistik), pathname lokal next-intl, halaman auth, `/akun`, kerangka `/admin`, header/footer global, dan Ctrl+K global.

**Tech Stack:** Better Auth 1.7.28, nodemailer 10.6, Next.js 16.4 (`proxy.ts`), next-intl 4.16 (`pathnames`), Drizzle 0.45, ioredis 6, Mailpit (`axllent/mailpit`), Vitest 5 + Testcontainers + Testing Library.

**Spec:** PRD §8 (akun & checkout), §9 (peran admin), §11 (keamanan: rate limit), §4 (alur anonim), master plan Q7, Q22, Q29; DESIGN.md; keputusan Saf 27 Nov: Mailpit dev + SMTP, Google dengan kredensial nyata, halaman auth sendiri dengan URL lokal, Ctrl+K kerangka + navigasi.

## Global Constraints

- Upload, quote, keranjang anonim (sesi anonim Better Auth dibuat **saat dibutuhkan**, bukan tiap kunjungan). Checkout wajib akun **dengan email terverifikasi**; masuk tetap boleh sebelum verifikasi.
- Saat anonim masuk/daftar: `model_files.owner_id` dan keranjang anonim pindah ke akun (`onLinkAccount`); keranjang digabung bila akun sudah punya keranjang.
- Peran: `customer` (default), `owner` (semua), `operator` (pesanan, produksi, review manual), `curator` (katalog, lisensi). Owner pertama lewat skrip CLI, bukan pendaftaran publik.
- URL lokal: `/masuk` ↔ `/en/sign-in`, `/daftar` ↔ `/en/sign-up`, `/lupa-sandi` ↔ `/en/forgot-password`, `/atur-ulang-sandi` ↔ `/en/reset-password`, `/verifikasi-email` ↔ `/en/verify-email`, `/akun` ↔ `/en/account`, `/keranjang` ↔ `/en/cart`, `/library`, `/unggah` ↔ `/en/upload`, `/lacak` ↔ `/en/track`, `/kebijakan` ↔ `/en/policies`, `/admin`.
- Email (verifikasi, reset) dua bahasa mengikuti locale halaman tempat aksi dimulai. Pengirim `MAIL_FROM` dari env. Tanpa default SMTP.
- Google aktif hanya bila `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` keduanya terisi (pasangan; satu saja = error env). Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`.
- Rate limit Better Auth disimpan di Valkey (`secondaryStorage`), sesi tetap di Postgres.
- `proxy.ts` hanya redirect optimistik (cookie); setiap halaman/aksi terlindungi memeriksa sesi di server.
- UI mengikuti DESIGN.md dan primitif M1; form memakai autofill (`autocomplete`), validasi native + pesan bahasa, target sentuh ≥ 44 px. Tanpa hex di komponen.

## Review Focus

1. Anonim yang sudah punya file lalu masuk ke akun **yang sudah ada** (bukan daftar baru) → file pindah, keranjang digabung, user anonim terhapus. → test integrasi Task 2.
2. Tautan verifikasi/reset kedaluwarsa atau dipakai dua kali → pesan jelas, tawarkan kirim ulang; bukan halaman error mentah. → test komponen Task 5.
3. Redirect setelah masuk (`?next=`) tidak boleh ke domain lain (open redirect). → test Task 4.
4. Pelanggan biasa membuka `/admin` dengan cookie sesi valid → 404/403 dari server, bukan hanya disembunyikan proxy. → test Task 6.
5. Email yang sama mendaftar dua kali / Google dengan email yang sudah terdaftar → tidak bocor apakah email terdaftar (pesan netral), akun Google ditautkan bila email terverifikasi di Google. → test Task 2.

---

### Task 1: `@plastix/mail` + Mailpit

**Files:** `packages/mail/{package.json,tsconfig.json,vitest.config.ts}`, `packages/mail/src/{index.ts,mailer.ts,mailer.integration.test.ts}`; `packages/env/src/schemas.ts` (+ test) `mailEnv`; `docker-compose.yml` (service `mailpit`, port 127.0.0.1 1025 + 8025); `.env.example`.

**Interfaces — Produces:** `mailEnv` = `SMTP_HOST`, `SMTP_PORT` (int), `SMTP_SECURE` (`true|false`), `SMTP_USER?` + `SMTP_PASSWORD?` (pasangan), `MAIL_FROM` (`Nama <alamat>`). `createMailer(env) -> { send(msg: { to: string; subject: string; text: string; html: string }): Promise<void> }`. `interface Mailer` untuk disuntik di test.

- [ ] Test env (pasangan user/password, port int, from wajib) dan integrasi: Testcontainers `axllent/mailpit` → `send` → API Mailpit `/api/v1/messages` memuat subjek, penerima, teks.
- [ ] Run → FAIL; implement; run → PASS; `node scripts/check-compose.mjs` tetap ok.
- [ ] Commit `feat(mail): SMTP mailer with Mailpit for development`.

### Task 2: `@plastix/auth` — konfigurasi, peran, gabung data anonim

**Files:** `packages/db/src/schema/auth.ts` (`user.is_anonymous`, `session.impersonated_by`) + `drizzle/0002_auth_plugins.sql`; `packages/auth/src/{index.ts,create-auth.ts,roles.ts,merge-anonymous.ts,emails.ts,valkey-storage.ts}`; tests `roles.test.ts`, `emails.test.ts`, `auth.integration.test.ts`; `packages/env/src/schemas.ts` `authEnv` + pasangan Google.

**Interfaces — Produces:**
- `ROLES = ['customer','owner','operator','curator']`, `ac`, `roles` (Better Auth access control). Statement: `order: [read, update]`, `production: [read, update]`, `review: [read, decide]`, `catalog: [read, write]`, `pricing: [read, write]`, `printer: [write]`, `report: [read]` + `defaultStatements` admin (user/session). `owner` = semua; `operator` = order, production, review, report read; `curator` = catalog; `customer` = tidak ada.
- `can(role: string, permission: Partial<Record<Resource, Action[]>>): boolean`.
- `mergeAnonymousData(db, fromUserId, toUserId): Promise<void>` — pindah `model_files.owner_id`; keranjang: bila tujuan belum punya → pindah `carts.user_id`, bila punya → pindah `cart_items` lalu hapus keranjang anonim.
- `authEmail(kind: 'verify' | 'reset', locale: 'id' | 'en', url: string, name: string) -> { subject, text, html }`; locale dari `callbackURL`/`redirectTo` (`/en/` → `en`).
- `createAuth({ db, mailer, valkeyUrl, env }) -> Auth` (email+password min 10 karakter, `emailVerification.sendOnSignUp`, `autoSignInAfterVerification`, `sendResetPassword`, Google bila dikonfigurasi, `account.accountLinking` untuk Google dengan email terverifikasi, plugin `anonymous({ onLinkAccount })`, `admin({ ac, roles, defaultRole: 'customer', adminRoles: ['owner'] })`, `nextCookies()`, rate limit `secondary-storage`).

- [ ] Context7 Better Auth: `drizzleAdapter` (provider `pg`, map tabel), `accountLinking`, `rateLimit.storage`, `secondaryStorage` (get/set/delete TTL), `nextCookies`.
- [ ] Tests (Postgres + Valkey Testcontainers, mailer palsu): `sign up sends a verification email in the page locale`; `verify link marks the email verified`; `sign in works before verification but the session says emailVerified=false`; `anonymous user with a model and a cart signs up → model owned, cart moved, anon user gone`; `anonymous user signs in to an existing account with its own cart → items merged`; `signing up an existing email gives a neutral error`; `owner can, operator cannot write pricing; customer cannot read orders`; `the 6th failed sign-in in a minute is rate limited`.
- [ ] Run → FAIL; implement; migrasi `drizzle-kit generate --name auth_plugins`; run → PASS.
- [ ] Commit `feat(auth): Better Auth with roles, anonymous merge and bilingual emails`.

### Task 3: Skrip owner pertama

**Files:** `packages/auth/src/scripts/create-owner.ts` (+ test), `packages/auth/package.json` script `create-owner`.

**Interfaces — Produces:** `createOwner(auth, db, { email, name }) -> { userId, created: boolean }`: membuat user `owner` dengan kata sandi acak yang tidak pernah dicetak, `emailVerified=true`, lalu mengirim email atur ulang kata sandi. Jika email sudah ada → naikkan perannya ke `owner` (idempoten). CLI: `pnpm --filter @plastix/auth create-owner -- --email … --name …`.

- [ ] Test: owner baru + email reset terkirim; dijalankan dua kali → satu user, peran owner; kata sandi tidak muncul di stdout.
- [ ] FAIL → implement → PASS → commit `feat(auth): create-owner CLI`.

### Task 4: Wiring web — handler, sesi server, proxy, pathname lokal

**Files:** `apps/web/src/i18n/routing.ts` (`pathnames`), `apps/web/src/lib/auth/{server.ts,client.ts,safe-next.ts}`, `apps/web/src/app/api/auth/[...all]/route.ts`, `apps/web/src/proxy.ts` (+ test), `apps/web/next.config.ts` (`transpilePackages`, `loadEnvConfig` root `.env`), migrasi link yang ada ke pathname baru.

**Interfaces — Produces:** `getAuth()` (singleton server), `getSession()` (server, `headers()`), `requireSession({ verified?: boolean })` → redirect `/masuk?next=…`, `requireRole(permission)` → `notFound()` bila tidak boleh; `authClient` (`createAuthClient` + `anonymousClient` + `adminClient`); `safeNext(raw: string | null, locale) -> string` (hanya path relatif internal, selain itu `/`); `ensureAnonymousSession()` dipakai M6/M8.

- [ ] Tests: `safeNext` menolak `https://evil.com`, `//evil.com`, `/\\evil.com`, `javascript:`; proxy: tanpa cookie `/akun` → `/masuk?next=%2Fakun`, `/en/account` → `/en/sign-in?next=…`, `/admin` sama; dengan cookie lewat; `/` dan `/library` tidak disentuh; locale tetap ditangani next-intl. `next build` lolos.
- [ ] FAIL → implement (Context7 next-intl `pathnames` + `getPathname`) → PASS → commit `feat(web): auth handler, server session helpers and localized routes`.

### Task 5: Halaman auth & akun

**Files:** `apps/web/src/app/[locale]/(auth)/{masuk,daftar,lupa-sandi,atur-ulang-sandi,verifikasi-email}/page.tsx`, `apps/web/src/components/auth/{sign-in-form,sign-up-form,forgot-form,reset-form,google-button,verify-notice}.tsx`, `apps/web/src/app/[locale]/akun/page.tsx` + `components/account/*`, `messages/{id,en}.json`.

**Interfaces — Consumes:** `authClient`, `safeNext`, `requireSession`. **Produces:** form dengan state `idle | submitting | error | done`; error Better Auth dipetakan ke pesan bahasa (`INVALID_EMAIL_OR_PASSWORD`, `USER_ALREADY_EXISTS` → pesan netral, `INVALID_TOKEN` / kedaluwarsa → tawarkan kirim ulang, rate limit → "coba lagi sebentar").

- [ ] Skill: `modern-web-guidance` (form, autofill, validasi) dan `no-ai-design-slop` (polish sesuai DESIGN.md) sebelum menulis UI.
- [ ] Tests (Testing Library, client palsu): tiap form mengirim nilai yang benar dan menampilkan pesan per kode error; `autocomplete` (`email`, `current-password`, `new-password`); tombol Google hanya bila `googleEnabled`; tautan reset kedaluwarsa → tombol kirim ulang; `/akun` menampilkan status verifikasi + kirim ulang, ganti nama, ganti kata sandi, keluar; parity `messages` id/en.
- [ ] FAIL → implement → PASS → commit `feat(web): sign-in, sign-up, password reset, email verification and account pages`.

### Task 6: Kerangka app — header/footer global, menu akun, Ctrl+K, admin

**Files:** `apps/web/src/app/[locale]/layout.tsx`, `components/shell/{site-header,site-footer,account-menu,command-palette}.tsx` (pindah/ganti `components/home/site-header.tsx`, `command-dialog.tsx`), halaman penampung `unggah`, `library`, `lacak`, `keranjang`, `kebijakan`, `apps/web/src/app/[locale]/admin/{layout,page}.tsx`.

**Interfaces — Consumes:** `getSession`, `requireRole`, `can`. **Produces:** `CommandSource = { id; group; items(query): CommandItem[] }` dengan sumber `pages`, `categories`, `actions` (ganti bahasa, masuk/keluar); M7 menambah sumber `catalog`.

- [ ] Tests: Ctrl+K / ⌘K membuka palet dari halaman mana pun, Esc menutup, fokus kembali; filter cocok ID & EN (`gantungan` menemukan Gantungan Kunci; `keychain` juga); menu akun: tamu → Masuk; user → nama + Akun + Keluar; owner/operator/curator → Admin; `/admin` untuk customer → `notFound()` di server; footer memuat bahasa + kebijakan; halaman penampung punya judul + satu kalimat + jalan kembali (tanpa link mati).
- [ ] FAIL → implement → PASS → commit `feat(web): global shell, account menu, Ctrl+K palette and admin frame`.

### Task 7: Verifikasi end-to-end + dokumen

- [ ] `pnpm infra:up` (Mailpit ikut), `pnpm --filter @plastix/db db:migrate`, dev server; jalani: daftar → email di Mailpit → verifikasi → masuk → `/akun`; lupa sandi → reset; Google (kredensial Saf) → masuk; anonim → (seed `model_files` via skrip) → daftar → kepemilikan pindah; `create-owner` → `/admin`. Screenshot 390 & 1440 px halaman masuk, akun, admin, palet.
- [ ] `docs/plans/backlog.md` (sisa), `CLAUDE.md` (paket baru, Mailpit, create-owner), `.env.example`.
- [ ] Commit `docs: M5 notes`.

Gerbang M5: alur daftar → verifikasi → masuk → gabung anonim → admin berperan berjalan di dev dengan Mailpit dan Google nyata; `pnpm check` + CI hijau.
