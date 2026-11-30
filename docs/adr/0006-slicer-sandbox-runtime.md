# ADR 0006 — Runtime slicer-sandbox (Bambu Studio CLI untuk P1S)

## Status

Diterima (M4, 27 Nov 2026). Melengkapi ADR 0001 (transport) dan ADR 0003 (pre-slice).

## Konteks

Harga di Taktils berasal dari hasil slicing nyata (PRD §5–§6). Slicer berjalan di container tanpa jaringan dan menerima file dari pelanggan, jadi runtime-nya harus dipin, terisolasi, dan terukur.

## Keputusan

- **Bambu Studio 02.09.02.62** (AppImage Ubuntu 24.04), dipin dengan sha256 di `services/slicer-sandbox/Dockerfile` dan diekstrak tanpa FUSE. Versi masuk ke `profile_version` (`<versi>+stock`, atau `<versi>+<12 hex>` dari isi `/profiles`), sehingga naik versi atau ganti profil otomatis membuat slicing baru (cache key PRD §5).
- **Tanpa Xvfb.** CLI men-slice headless tanpa `DISPLAY`; dibuktikan oleh `test_runs_without_display`. Paket Xvfb tidak dipasang.
- **Profil dipilih lewat `compatible_printers`**, bukan nama file. P1S tidak punya profil proses sendiri dan memakai `@BBL X1C`. Tinggi layer = rasio nozzle (detail 0,3 · standar/kuat 0,5 · cepat 0,6), jadi 0,12/0,20/0,24 mm pada nozzle 0,4. `kuat` = Standard 0,20 + infill 35 %, dinding 4, atas 5, bawah 4. Urutan filamen: profil kustom → lini Basic → profil yang dinamai untuk nozzle itu → profil P1S. TPU pada nozzle 0,2 tidak punya profil stock → review manual.
- **Pengerasan container:** `network_mode: none`, uid 10001, `read_only` + tmpfs `/tmp`, `cap_drop: ALL`, `no-new-privileges`, `pids_limit` 256, memori 3 GB, 2 CPU. Dijaga oleh `scripts/check-compose.mjs` di CI.
- **Batas waktu** `timeout_seconds` adalah anggaran untuk seluruh request (pemeriksaan + slicing pelat), dan transport menunggu anggaran itu + 30 detik.
- **Area cetak (diperbarui M6):** pemeriksaan dimensi memakai volume terkecil antara aturan PRD 256 − 6 = 250 mm dan area cetak nyata dari profil mesin: setiap persegi panjang maksimal di `printable_area` yang menghindari `bed_exclude_area` (pojok P1S menyisakan bentuk L: satu di samping pojok, satu di atasnya), dikurangi brim 5 mm per sisi, setinggi `printable_height`. Untuk P1S: 238 × 256 dan 256 × 228 → **228 × 246 × 250 mm** dan **246 × 218 × 250 mm**. PASS bila pelat muat di salah satunya sebagaimana diletakkan; bila tidak, minta orientasi ulang; `max_scale` diambil dari persegi panjang terbaik (kubus 200 mm lolos, kubus 240 mm diminta skala). Penolakan slicer "print volume" tetap dipetakan ke review manual sebagai jaring pengaman.
- **Satu pelat per upload (M6):** semua objek 3MF digabung menjadi satu mesh dengan posisi relatif dari file, rotasi/skala berlaku untuk seluruh scene, lalu di-slice sekali (`slices` berisi satu entri, `part_index` 0). `analysis.parts` tetap per objek; kesehatan mesh dan detail diperiksa per objek, dimensi dan satuan pada pelat gabungan.

## Pengukuran gerbang M4

`apps/worker/src/scripts/slice-sample.ts`, Windows 11 + Docker Desktop, transport `docker-exec`:

| Sampel | Ukuran | Total (unduh ke job dir → cek mesh → slice) | Bambu Studio | Hasil |
| --- | --- | --- | --- | --- |
| Bola UV r 50 mm, 400 rb segitiga, PLA Standar 0,4 | 19,0 MB | 21,2 s | 16,2 s | PASS, 129,6 g, 7 780 s, 500 layer |

Gerbang (≤ 20 MB dalam ≤ 60 detik) lolos dengan sisa ±39 detik. Kubus 20 mm: 3,72 g, ±0,1 s.

## Konsekuensi

- Naik versi Bambu Studio = ubah tiga `ARG` (versi, URL, sha256), jalankan pytest; cache slice lama otomatis tidak terpakai.
- Profil ekspor Saf di `services/slicer-sandbox/profiles/` menang atas stock dan mengubah `profile_version`.
