# Backlog temuan tertunda

Temuan review yang sengaja ditunda ke milestone tertentu. Saat menulis rencana milestone (`superpowers:writing-plans`), masukkan butir milestone itu ke Global Constraints atau task yang relevan, lalu hapus dari sini.

Sumber: review per task + review akhir M0 (PR #1).

## M1 — saat `apps/web` pertama kali dibuat

- Pastikan Turbopack me-resolve import `./x.ts` dari paket workspace (`transpilePackages: ['@plastix/env', …]` di `next.config.ts`).
- Buktikan `next build` lolos typecheck dengan TypeScript 7 (CLI `tsc`), lalu tambahkan sumber + versi di ADR 0005 (Context7: Next.js v16.4.5, `experimental.useTypeScriptCli`).
- `docs/plans/00-master-plan.md`: pohon folder masih menaruh PRD di `docs/` — PRD ada di root.

## M6 — dari M4 (pipeline slicing)

- SSE progres slicing: route web mengikuti job `slice-…` (`QueueEvents` `progress`/`completed`), fase `download → analyze → upload → done` dari `apps/worker/src/slice/progress.ts`.
- Multi-warna AMS (≤ 4 slot) di kontrak sandbox: beberapa `--load-filaments`, berat per slot, prime tower; saat ini satu filamen per slice.
- Preview GLB dari sandbox (`preview_storage_key`), bila preview klien tidak cukup.
- Pemeriksaan dimensi memakai area cetak nyata dari profil mesin (`printable_area`, `bed_exclude_area`, `printable_height`, brim) supaya part 240–250 mm mendapat saran skala, bukan review manual (ADR 0006).

## M6 — dari M5 (auth)

- Panggil `ensureAnonymousSession()` sebelum upload pertama; model_files.owner_id = user anonim.
- Sambungkan link Google: uji klik nyata oleh Saf (redirect URI dev sudah benar), lalu tambahkan origin produksi di Google Console.

## M8 — dari M5 (auth)

- Checkout memakai `requireSession('/checkout', { verified: true })`; penggabungan keranjang belum menyatukan item duplikat (model + preset + material sama) menjadi satu baris dengan quantity.

## M10 — dari M5 (auth)

- API Better Auth sign-up masih membedakan email terdaftar lewat status (UI sudah netral); tinjau saat security review.
- Tanda "G" Google monokrom (aturan tanpa hex); cek pedoman merek Google sebelum peluncuran.
- SMTP Zoho produksi + SPF/DKIM/DMARC untuk domain pengirim; rate limit auth aktif hanya di production (Better Auth default).

## M7 — library

- `apps/web/src/lib/demo-filaments.ts` dan `packages/db/src/seed-data.ts` memegang daftar filamen yang sama; ganti demo dengan data DB begitu konfigurator membaca stok nyata, lalu hapus salinannya.

## M10 — hardening

- Skrip migrasi storage `fs` → R2 dengan verifikasi SHA-256 (port `../plastix/packages/storage/src/migrate-to-s3.ts`).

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
