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

## Dari review akhir M9 (PR #16)

- Item library di pesanan tidak membawa `sliceResultId`, jadi produksi tidak punya G-code server untuk item library; simpan slice kurasi saat checkout mengunci harga.
- Harga review yang kedaluwarsa tidak bisa diperpanjang: `/admin/reviews` hanya menampilkan review yang belum diputuskan dan keranjang menyembunyikan "Hitung ulang" untuk baris harga review.
- Tile "Dibayar" di ringkasan `/admin` menaut ke `?status=paid`, tapi filter `/admin/orders` belum punya `paid`.
- "Pesan lagi" yang diulang menduplikasi baris upload di keranjang.
- Baris `model_files` yang sudah dihapus (retensi/hapus akun) masih menyimpan `original_filename`; timpa saat `deleted_at` diisi.
- Keranjang mengalikan berat dengan jumlah unit tapi tidak durasi cetak.
- Alasan gerbang kalibrasi dari `@plastix/core` selalu berbahasa Indonesia, juga di `/en`.

## M10 — ditunda dari M9 (keputusan Saf 29 Nov 2026)

- Retensi G-code pesanan: hapus 30 hari setelah Selesai (PRD §10), sebagai scheduler di `QUEUE_MAINTENANCE`.
- E2E #4 operasional: lunas → Antre → Mulai cetak → aktual → Dikemas → resi → Selesai di 390 px.
- Pelacakan resi RajaOngkir (lacak resi Komerce v1, simpan ke `shipments.tracking_history_json`, auto-Selesai saat terkirim).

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
