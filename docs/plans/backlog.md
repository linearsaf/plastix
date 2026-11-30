# Backlog temuan tertunda

Temuan review yang sengaja ditunda ke milestone tertentu. Saat menulis rencana milestone (`superpowers:writing-plans`), masukkan butir milestone itu ke Global Constraints atau task yang relevan, lalu hapus dari sini.

Sumber: review per task + review akhir M0 (PR #1).

## M1 — saat `apps/web` pertama kali dibuat

- Pastikan Turbopack me-resolve import `./x.ts` dari paket workspace (`transpilePackages: ['@plastix/env', …]` di `next.config.ts`).
- Buktikan `next build` lolos typecheck dengan TypeScript 7 (CLI `tsc`), lalu tambahkan sumber + versi di ADR 0005 (Context7: Next.js v16.4.5, `experimental.useTypeScriptCli`).
- `docs/plans/00-master-plan.md`: pohon folder masih menaruh PRD di `docs/` — PRD ada di root.

## M7 — library (selesai; tersisa pembersihan opsional)

- `apps/web/src/lib/demo-filaments.ts` dan `packages/db/src/seed-data.ts` memegang daftar filamen yang sama; ganti demo dengan data DB begitu homepage beranda membaca stok nyata, lalu hapus salinannya.
- Verifikasi konvensi pembelahan segitiga painting (sisi khusus & urutan anak) di `read-3mf.ts` dengan 3MF nyata yang memakai kuas lingkaran.

## M8 — keranjang & checkout (selesai)

- Diselesaikan di M8 (`requireSession('/checkout', { verified: true })`, deduplikasi item saat merge keranjang, CTA keranjang di `/unggah`, ongkir J&T volumetrik, checkout & Duitku webhook, PDF invoice, serta scheduler kedaluwarsa 24 jam).

## Dari review M10a (30 Nov 2026)

- `addUploadItemToCart` menerima slice yang G-code-nya sudah di-purge; paksa `quoteExpiresAt = now` bila `gcode_purged_at` terisi supaya "Hitung ulang" mengisi ulang barisnya.
- "Slice ulang" hanya muncul untuk job aktif (QUEUED/PRINTING); belum ada alur cetak ulang untuk pesanan yang sudah Selesai (premis R8). Fitur baru bila dibutuhkan.
- Retensi G-code dan pelacakan resi: satu baris yang melempar error membatalkan seluruh run (dan `pruneStale` ikut terlewat); bungkus per baris dengan try/catch.
- Audit `order.expired` masih memakai uuid pesanan sebagai `entityId`, jadi tidak tampil di riwayat admin; samakan dengan nomor pesanan.
- "Pesan lagi" setelah "Hitung ulang" pindah ke slice baru membuat baris kedua (kunci dedupe memuat `sliceResultId`).
- `order_items.title` masih menyimpan nama file asli setelah file dianonimkan; putuskan apakah termasuk data pribadi (UU PDP).
- Kunci React event pelacakan bisa bentrok untuk baris kurir yang sama persis; tambahkan indeks.
- Komentar `scripts/check-workflows.mjs` menyebut ref `docker://` di luar cakupan, padahal kodenya menolaknya.
- E2E lokal memotong stok filamen nyata (±42,5 g per run) di DB dev.

## M10b — dari M5 (auth)

- API Better Auth sign-up masih membedakan email terdaftar lewat status (UI sudah netral); tinjau saat security review.
- Tanda "G" Google monokrom (aturan tanpa hex); cek pedoman merek Google sebelum peluncuran.
- SMTP Zoho produksi + SPF/DKIM/DMARC untuk domain pengirim; rate limit auth aktif hanya di production (Better Auth default).
- Sambungkan link Google: uji klik nyata oleh Saf (redirect URI dev sudah benar), lalu tambahkan origin produksi di Google Console.
- Worker produksi wajib `NODE_ENV=production` (tanpa itu tracker bisa jatuh ke simulator); masukkan ke checklist deploy.

## M10b — hardening

- Skrip migrasi storage `fs` → R2 dengan verifikasi SHA-256 (port `../plastix/packages/storage/src/migrate-to-s3.ts`).
- Uji CI pertama untuk batas rate limit Better Auth produksi pada sign-up E2E.

## Edit PRD berikutnya

- §8 menyebut batas bayar 24 jam dua kali; sisakan satu.

## Catatan host Saf

- `.env` lokal memakai port 5433 / 6380 / 7701 karena container `../plastix` memegang port default. Setelah stack lama dimatikan, hapus override dan kembalikan URL ke port default.
- PATH user: `nvm\.nodejs` (proxy nvm-windows) ada sebelum `%AppData%\npm`, sehingga `pnpm` di shell baru jatuh ke proxy rusak. Perbaikan permanen: pindahkan `%AppData%\npm` ke depan entri nvm di PATH user (atau hapus nvm-windows bila tidak dipakai).
