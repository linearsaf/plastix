# Backlog temuan tertunda

Temuan review yang sengaja ditunda ke milestone tertentu. Saat menulis rencana milestone (`superpowers:writing-plans`), masukkan butir milestone itu ke Global Constraints atau task yang relevan, lalu hapus dari sini.

Sumber: review per task + review akhir M0 (PR #1).

## M1 — saat `apps/web` pertama kali dibuat

- Pastikan Turbopack me-resolve import `./x.ts` dari paket workspace (`transpilePackages: ['@plastix/env', …]` di `next.config.ts`).
- Buktikan `next build` lolos typecheck dengan TypeScript 7 (CLI `tsc`), lalu tambahkan sumber + versi di ADR 0005 (Context7: Next.js v16.4.5, `experimental.useTypeScriptCli`).
- `docs/plans/00-master-plan.md`: pohon folder masih menaruh PRD di `docs/` — PRD ada di root.

## M6b — multi-warna AMS

- Multi-warna AMS (≤ 4 slot) di kontrak sandbox (`--load-filaments`, berat per slot, prime tower) dan harga multi-filamen (di M6 satu warna per item).
- Verifikasi konvensi pembelahan segitiga painting (sisi khusus & urutan anak) dengan 3MF nyata yang memakai kuas lingkaran, plus batas kumulatif ukuran entri zip di `read-3mf.ts` (saat ini baru batas per entri `MAX_ENTRY_BYTES`).

## M7 — library

- `apps/web/src/lib/demo-filaments.ts` dan `packages/db/src/seed-data.ts` memegang daftar filamen yang sama; ganti demo dengan data DB begitu konfigurator membaca stok nyata, lalu hapus salinannya.
- Preview GLB dari sandbox (`preview_storage_key`), bila preview klien tidak cukup.

## M8 — keranjang & checkout

- Checkout memakai `requireSession('/checkout', { verified: true })`; penggabungan keranjang belum menyatukan item duplikat (model + preset + material sama) menjadi satu baris dengan quantity.
- Tombol "Tambah ke keranjang" di workspace `/unggah` untuk menghubungkan hasil quote M6 ke keranjang campuran.

## M9 — admin & operasional

- Job retensi hapus upload yang tidak dipesan setelah 30 hari (`model_files.expires_at` sudah diset saat upload di M6).

## M10 — dari M5 (auth)

- API Better Auth sign-up masih membedakan email terdaftar lewat status (UI sudah netral); tinjau saat security review.
- Tanda "G" Google monokrom (aturan tanpa hex); cek pedoman merek Google sebelum peluncuran.
- SMTP Zoho produksi + SPF/DKIM/DMARC untuk domain pengirim; rate limit auth aktif hanya di production (Better Auth default).
- Sambungkan link Google: uji klik nyata oleh Saf (redirect URI dev sudah benar), lalu tambahkan origin produksi di Google Console.

## M10 — hardening

- Skrip migrasi storage `fs` → R2 dengan verifikasi SHA-256 (port `../plastix/packages/storage/src/migrate-to-s3.ts`).

- `cancel-in-progress` CI juga membatalkan run `push` ke `main`; batasi ke PR (`${{ github.event_name == 'pull_request' }}`) saat deploy jalan dari `main`.
- Pin action ke commit SHA + `persist-credentials: false` di checkout.

## Edit PRD berikutnya

- §8 menyebut batas bayar 24 jam dua kali; sisakan satu.

## Catatan host Saf

- `.env` lokal memakai port 5433 / 6380 / 7701 karena container `../plastix` memegang port default. Setelah stack lama dimatikan, hapus override dan kembalikan URL ke port default.
- PATH user: `nvm\.nodejs` (proxy nvm-windows) ada sebelum `%AppData%\npm`, sehingga `pnpm` di shell baru jatuh ke proxy rusak. Perbaikan permanen: pindahkan `%AppData%\npm` ke depan entri nvm di PATH user (atau hapus nvm-windows bila tidak dipakai).
