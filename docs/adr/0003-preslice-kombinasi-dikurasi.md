# ADR 0003 — Pre-slice library hanya untuk kombinasi dikurasi

## Status

Diterima (Q8, 26 Nov 2026). Dirujuk oleh milestone M7.

## Konteks

Library ditargetkan ribuan model. Pre-slice semua kombinasi material × preset × nozzle per model membuat jumlah job meledak (satu printer, sandbox 2 vCPU) dan bersaing dengan job upload pelanggan yang harus selesai ≤ 60 detik.

## Keputusan

- Pre-slice hanya **kombinasi dikurasi**: PLA di semua preset kualitas, ditambah PETG pada preset Standar, nozzle `0,4 mm`.
- Halaman produk hanya menawarkan kombinasi itu; konfigurator tidak menampilkan kombinasi lain.
- Job pre-slice berprioritas **di bawah** job upload di antrean BullMQ.
- Hanya berat dan waktu yang disimpan; G-code dibuat ulang saat item dipesan.
- Daftar kombinasi bisa diperluas lewat konfigurasi tanpa mengubah skema.

## Alternatif yang ditolak

- **Pre-slice semua kombinasi:** beban dan penyimpanan tidak proporsional dengan permintaan.
- **Slice saat diminta (lazy):** harga tidak instan di halaman produk.
- **Prioritas sama dengan upload:** library bisa menunda quote pelanggan.

## Konsekuensi

- Harga instan di katalog tetap terjaga dengan beban terkendali.
- Pelanggan yang butuh kombinasi lain tidak bisa memesannya dari halaman library.
- Perubahan profil printer memicu pre-slice ulang hanya untuk kombinasi dikurasi.
