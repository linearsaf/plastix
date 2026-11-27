# M2 · Domain Core — Implementation Plan

> Eksekusi inline (superpowers:executing-plans) atas permintaan Saf — tanpa subagent. TDD per task, `pnpm check` sebelum tiap commit.

**Goal:** logika bisnis murni (tanpa DB/HTTP server) yang dipakai M3–M9: harga, berat kirim, state pesanan, masa berlaku quote, estimasi kirim, kalibrasi, gerbang lisensi, klien Duitku dan RajaOngkir.

**Architecture:** dua paket TS-source baru: `packages/core` (`@plastix/core`, fungsi murni + klien RajaOngkir dengan `fetch` yang bisa diinjeksi) dan `packages/duitku` (`@plastix/duitku`, port dari `../plastix-claude/packages/duitku`). Tanpa dependensi runtime selain `zod`.

**Spec:** PRD §6, §8, §12–§13; master plan Q9, Q10, Q16, Q17, Q23; ADR 0002, 0004; backlog M2.

## Global Constraints

- Uang dalam Rupiah bulat (`number`, integer); berat gram; waktu detik; ukuran mm.
- Harga: `P_baris = ceil_k( max(P_min, (q × (m × h_mat × (1 + w) + t_cal × r_mesin + F) + S) × (1 + paymentFeeReservePct)) )`, `t_cal = jam slicer × timeCorrectionFactor`, `ceil_k` = bulatkan ke atas ke kelipatan `roundingStepIdr` (resolusi backlog: pembulatan membungkus seluruh ekspresi, jadi `P_min` ikut dibulatkan).
- Berat kirim = `ceil( max(berat filamen + kemasan, (P×L×T dalam cm) / 6000 × 1000) )` gram, dimensi = bounding box + 2 × padding (ADR 0004; pembulatan ke atas).
- Semua fungsi menolak input tak valid dengan `RangeError` (angka negatif/NaN/non-integer kuantitas).
- Duitku: HMAC-SHA256 (MD5 dilarang), perbandingan signature constant-time, allowlist IP produksi/sandbox.
- Kode & commit Bahasa Inggris; specifier `./x.ts`; tanpa enum/namespace.

## Tasks

1. **`packages/core` + harga + masa berlaku quote** — `computeLinePrice(line, params)`, `quoteExpiresAt(createdAt, validityDays)`, `isQuoteValid(createdAt, now, validityDays)`. Test: contoh PRD hitung manual, `ceil` termasuk `P_min`, faktor waktu, reserve fee, error input.
2. **Berat kirim + estimasi kirim** — `billableWeightGrams({ filamentGrams, packagingGrams, sizeMm, paddingMm })`; `estimateShipDate({ now, queueSeconds, jobSeconds, printHoursPerDay, workDays, holidays })` (hari kerja saja, tanggal kalender `YYYY-MM-DD` di zona Asia/Jakarta). Test: volumetrik menang untuk paket besar ringan, ceil; ETA melewati akhir pekan & libur.
3. **State machine pesanan** — status PRD §8 (`awaiting_payment`, `paid`, `queued`, `printing`, `qc`, `packed`, `shipped`, `completed`, `cancelled`); event `pay`, `expire`, `cancel`, `start_print`, `print_failed`, `print_done`, `qc_pass`, `ship`, `complete`; `transition(status, event)` melempar `IllegalTransitionError`; `cancel` hanya dari tiga status pertama dan menandai `refundRequired` bila sudah dibayar; `print_failed` kembali ke `queued`.
4. **Laporan kalibrasi** — port `report.ts` + test dari plastix-claude; tambahan: gerbang **gagal** dengan alasan bila 0 run (tidak pernah "LOLOS" tanpa data cetak nyata).
5. **Gerbang lisensi** — `checkLicense(license)` untuk `SAF_OWNED | CC0 | CC_BY`: CC0/CC BY wajib kreator, judul asli, URL sumber, versi, tanggal ambil, bukti; CC BY menghasilkan teks atribusi; tanda `modified`.
6. **`packages/duitku`** — port signature/callback/ip-allowlist/client + test; cek ulang endpoint inquiry v2 & daftar metode via Context7.
7. **Klien RajaOngkir (Komerce v1)** — `searchDestinations(q)`, `domesticCost({ origin, destination, weightGrams, courier: 'jnt' })` dengan header `key`, body `x-www-form-urlencoded`, respons divalidasi zod, error bertipe.

Gerbang M2: semua test hijau, `pnpm check` + build hijau, contoh harga PRD cocok hitungan manual. Backlog M2 (`minimumReleaseAgeExclude`) dibersihkan bila sudah lewat umur rilis.
