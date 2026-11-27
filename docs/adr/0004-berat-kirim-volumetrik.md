# ADR 0004 — Berat kirim memakai berat volumetrik

## Status

Diterima (Q9, 26 Nov 2026). Dirujuk oleh milestone M8.

## Konteks

Ongkir dihitung lewat RajaOngkir Komerce v1 (`POST /calculate/domestic-cost`) yang hanya menerima berat (gram), tanpa dimensi. J&T menagih berdasarkan yang lebih besar antara berat aktual dan berat volumetrik. Hasil cetak 3D sering ringan tetapi besar, sehingga berat filamen saja membuat ongkir terlalu murah dan Saf menanggung selisihnya.

## Keputusan

```
berat_kirim_g = max( berat_filamen_g + packagingWeightG , P × L × T / 6000 )
```

P, L, T adalah dimensi paket dalam cm (bounding box + `packagingPaddingMm`). Hasilnya dikirim sebagai `weight` ke RajaOngkir dengan `courier=jnt`. Fungsi ini hidup di `packages/core` dan diuji dengan contoh hitung manual (kasus berat-dominan dan volume-dominan).

## Alternatif yang ditolak

- **Berat filamen + kemasan saja:** merugikan pada model besar dan ringan.
- **Tarif datar per ukuran:** tidak mencerminkan tarif kurir.
- **Mengirim dimensi langsung ke API:** endpoint tidak menerimanya.

## Konsekuensi

- Ongkir mendekati tagihan kurir; padding dan berat kemasan menjadi parameter yang memengaruhi biaya.
- Pembagi 6000 mengikuti konvensi kurir; bila J&T mengubahnya, cukup ubah satu konstanta.
- Perlu verifikasi dengan paket nyata saat gerbang kalibrasi.

## Pembaruan M2 (27 Nov 2026)

Berat ditagih dibulatkan **ke atas** ke gram bulat sebelum dikirim ke RajaOngkir: `ceil(max(berat filamen + kemasan, P×L×T cm / 6000 × 1000))`, dimensi = bounding box + 2 × padding. Implementasi: `packages/core/src/shipping/billable-weight.ts`.
