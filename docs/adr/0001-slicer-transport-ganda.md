# ADR 0001 — Transport slicer ganda (`SlicerTransport`)

## Status

Diterima (Q5, 26 Nov 2026). Dirujuk oleh milestone M4.

## Konteks

Worker harus memanggil `slicer-sandbox` (container tanpa jaringan, `network_mode: none`). Di produksi dan CI (Linux), komunikasi lewat Unix domain socket pada volume bersama bekerja baik. Di dev Windows, Docker Desktop berjalan di WSL2 dan socket Unix antara host Windows dan container Linux tidak berfungsi, sedangkan `apps/worker` berjalan di host (`tsx watch`).

## Keputusan

Worker bergantung pada antarmuka `SlicerTransport` dengan dua implementasi:

- **Unix socket** (`/run/slicer-ipc/slicer.sock`) untuk produksi, Linux, dan CI.
- **`docker exec`** ke container sandbox long-running untuk dev Windows.

Implementasi dipilih lewat konfigurasi env. Kontrak input/output (job, berat, waktu, hasil pemeriksaan mesh) identik. Test kontrak yang sama dijalankan terhadap kedua implementasi, dan jalur socket diuji di compose pada CI.

## Alternatif yang ditolak

- **Hanya socket:** tidak jalan di dev Windows.
- **Hanya `docker exec`:** produksi butuh akses Docker daemon dari worker (hak istimewa besar) dan melemahkan isolasi sandbox.
- **HTTP di jaringan Docker:** sandbox harus tanpa jaringan; membuka port melanggar `network_mode: none`.
- **Worker dijalankan di dalam container saat dev:** memperlambat hot reload dan menyulitkan debugging.

## Konsekuensi

- Dua jalur kode harus dijaga setara; test kontrak bersama mencegah divergensi.
- Isolasi sandbox produksi tidak berubah (tanpa jaringan, non-root, `cap_drop: ALL`).
- Dev Windows butuh container sandbox yang selalu hidup (`pnpm infra:up`).
