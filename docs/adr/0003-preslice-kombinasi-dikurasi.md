# ADR 0003 — Pre-slice library hanya untuk kombinasi dikurasi

## Status

Diterima (Q8, 26 Nov 2026). Dirujuk oleh milestone M7.

## Konteks

Library ditargetkan ribuan model. Pre-slice semua kombinasi material × preset × nozzle per model membuat jumlah job meledak (satu printer, sandbox 2 vCPU) dan bersaing dengan job upload pelanggan yang harus selesai ≤ 60 detik.

## Keputusan

- Pre-slice hanya **kombinasi dikurasi**: PLA di semua preset kualitas, ditambah PETG pada preset Standar, nozzle `0,4 mm`.
- Halaman produk hanya menawarkan kombinasi itu; konfigurator tidak menampilkan kombinasi lain.
- Job pre-slice berprioritas **di bawah** job upload di antrean BullMQ.
- Pre-slice kurasi menyimpan **G-code penuh** (3MF hasil slicer) di storage, bukan hanya berat dan waktu. Koreksi M10a: teks awal ADR ini ("G-code dibuat ulang saat item dipesan") tidak pernah berlaku di kode sejak M4/M7. Item library yang dibayar membawa `sliceResultId` kurasi ke job produksi, sehingga G-code langsung bisa diunduh tanpa slice ulang. Ukurannya kecil dan jumlahnya terbatas pada kombinasi kurasi, jadi biaya R2 wajar.
- G-code kurasi **tidak kena retensi 30 hari** (M10-Q2). Retensi hanya menghapus G-code hasil slice upload pelanggan; bila job upload kehilangan G-code, admin memakai "Slice ulang" di antrean produksi.
- Daftar kombinasi bisa diperluas lewat konfigurasi tanpa mengubah skema.

## Alternatif yang ditolak

- **Pre-slice semua kombinasi:** beban dan penyimpanan tidak proporsional dengan permintaan.
- **Slice saat diminta (lazy):** harga tidak instan di halaman produk.
- **Prioritas sama dengan upload:** library bisa menunda quote pelanggan.

## Konsekuensi

- Harga instan di katalog tetap terjaga dengan beban terkendali.
- Pelanggan yang butuh kombinasi lain tidak bisa memesannya dari halaman library.
- Perubahan profil printer memicu pre-slice ulang hanya untuk kombinasi dikurasi.
