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

## M10a — dipindah ke rencana

- Tindak lanjut review M9, retensi G-code, E2E #4, pelacakan resi, dan hardening CI sekarang ada di `docs/plans/M10a-retensi-lacak.md` (keputusan Saf 29 Nov 2026). Butir "item library tanpa `sliceResultId`" ternyata usang: rantainya sudah utuh sejak M7, dan M10a hanya menambah test regresi + koreksi ADR 0003.

## M10b — dari M5 (auth)

- API Better Auth sign-up masih membedakan email terdaftar lewat status (UI sudah netral); tinjau saat security review.
- Tanda "G" Google monokrom (aturan tanpa hex); cek pedoman merek Google sebelum peluncuran.
- SMTP Zoho produksi + SPF/DKIM/DMARC untuk domain pengirim; rate limit auth aktif hanya di production (Better Auth default).
- Sambungkan link Google: uji klik nyata oleh Saf (redirect URI dev sudah benar), lalu tambahkan origin produksi di Google Console.

## M10b — hardening

- Skrip migrasi storage `fs` → R2 dengan verifikasi SHA-256 (port `../plastix/packages/storage/src/migrate-to-s3.ts`).

## Edit PRD berikutnya

- §8 menyebut batas bayar 24 jam dua kali; sisakan satu.

## Catatan host Saf

- `.env` lokal memakai port 5433 / 6380 / 7701 karena container `../plastix` memegang port default. Setelah stack lama dimatikan, hapus override dan kembalikan URL ke port default.
- PATH user: `nvm\.nodejs` (proxy nvm-windows) ada sebelum `%AppData%\npm`, sehingga `pnpm` di shell baru jatuh ke proxy rusak. Perbaikan permanen: pindahkan `%AppData%\npm` ke depan entri nvm di PATH user (atau hapus nvm-windows bila tidak dipakai).
