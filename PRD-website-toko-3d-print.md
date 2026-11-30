# PRD — Website Toko Jasa 3D Print Filamen (Taktils)

Versi: 26 November 2026 (rebuild di repo `Plastix-v1`) · Merek: Taktils (`taktils.com`) · Pemilik: Saf (LinearSAF)

---

## 1. Ringkasan produk

Website **Taktils** (`taktils.com`) adalah toko utama jasa cetak 3D filamen (FDM) milik Saf (LinearSAF). Pelanggan bisa upload file sendiri dan langsung mendapat harga dari hasil slicing sungguhan, atau memilih model dari library siap cetak. Setelah itu mereka membayar dan melacak pesanan tanpa harus chat manual.

**Kondisi awal & keputusan Saf (diperbarui 26 Nov 2026):**

- Merek toko: **Taktils** (rencana domain `taktils.com`).
- 1 unit printer **Bambu Lab P1s** (`256 × 256 × 256 mm`).
- Usaha berbentuk UMKM, kategori **usaha mikro**.
- Pengiriman dari Tuban, Jawa Timur, lewat **J&T Express** (tanpa pickup lokal).
- Server memakai VPS Jakarta milik Saf (juga menjalankan TQ-CMMS). **Website toko mendapat prioritas resource lebih tinggi daripada TQ-CMMS.**
- Jalur upload dan jalur library diprioritaskan setara. Di antrean slicing, upload mendahului pre-slice library.
- **Rebuild di `Plastix-v1`:** dua percobaan sebelumnya ditinggalkan karena UI/UX tidak memuaskan. Backend yang sudah terbukti di-port test-first, sedangkan UI, webhook pembayaran, dan fungsi harga ditulis ulang. Dokumen ini adalah spesifikasi yang mengikat; urutan kerja ada di `docs/plans/00-master-plan.md`, alasan keputusan teknis di `docs/adr/`.
- Antarmuka tersedia dalam **Bahasa Indonesia dan Inggris**.

**Masalah yang diselesaikan (asumsi, belum divalidasi pascarilis):** jasa cetak 3D umumnya melayani lewat chat. Penjual harus slicing manual untuk setiap permintaan harga, jadi respons lambat dan harga tidak konsisten. Pembeli yang belum punya desain juga kesulitan mencari model yang bisa dicetak.

### Tujuan

- Harga instan dan akurat untuk file upload, dihitung dari berat filamen dan waktu mesin hasil slicing.
- Library berisi ribuan model siap cetak yang mudah ditemukan lewat kategori, filter, dan pencarian.
- Alur pesanan end-to-end di website: konfigurasi, bayar, produksi, kirim, lacak, dan pesan ulang.
- Operasional rapi: pesanan yang sudah dibayar langsung masuk antrean produksi beserta file hasil slicing.
- Penjualan file digital (STL/3MF) desain Saf sendiri pada Fase 2, sebagai sumber pendapatan yang tidak dibatasi kapasitas printer.

### Bukan tujuan (MVP)

- Marketplace tempat desainer lain mengunggah dan menjual model.
- Cetak resin (SLA/MSLA) atau teknologi selain FDM.
- Jasa desain custom berdasarkan brief (kandidat fase berikutnya).

### Dianggap gagal meski berfungsi

- Estimasi harga sering meleset sehingga Saf rugi atau pelanggan kecewa.
- Library memuat model yang lisensinya tidak mengizinkan penjualan hasil cetak.

---

## 2. Pengguna & persona

Ada tiga persona pelanggan dan satu persona internal. Isi tabel ini asumsi awal. Prioritas jalur upload dan jalur library setara, jadi keduanya dibangun sama matang di MVP.

| Persona | Jalur utama | Yang mereka butuhkan | Material umum |
| --- | --- | --- | --- |
| Maker, engineer, mahasiswa teknik | Upload file | Harga cepat, pilihan material dan kualitas cetak (*layer height* & *infill*), toleransi dimensi yang jelas | PETG, ABS, ASA, TPU |
| Pembeli umum dan pencari hadiah | Library | Foto hasil cetak nyata, harga jelas, pilihan warna | PLA |
| UMKM dan bisnis | Upload atau library, jumlah banyak | Harga per kuantitas, jadwal produksi, invoice | PLA, PETG |
| Saf dan operator (internal) | Panel admin | Antrean produksi, file siap cetak, kontrol harga dan stok | Semua |

---

## 3. Ruang lingkup: MVP vs nanti

MVP mencakup dua jalur pemesanan (upload dan library), pembayaran online, ongkir otomatis, dan panel produksi.

| Area | MVP | Nanti |
| --- | --- | --- |
| Upload & asesmen | STL, 3MF, OBJ; cek mesh, dimensi, dan kecocokan dengan P1s; workspace ala slicer (build plate P1s, auto-orient, letakkan di sisi, putar 90°, skala) tanpa preview toolpath | Preview toolpath/G-code (Fase 2), STEP (konversi otomatis), auto-repair mesh lanjutan, analisis ketebalan dinding per area |
| Harga | Slicing nyata per kombinasi material × preset kualitas (*layer height* & *infill*); harga per kuantitas; pembulatan ke atas; estimasi tanggal dikirim (ETA) | Diskon bertingkat, harga kontrak B2B |
| Material | PLA, PETG, ABS, ASA, TPU; material dan warna dipilih terpisah, warna dari stok; **multi-warna lewat AMS maks. 4 slot, hanya PLA & PETG** (keputusan Saf 27 Nov 2026) | Nylon (ditunda, keputusan Saf); material khusus seperti PC dan filamen carbon fiber |
| Library | Kategori 2 level, tag, filter, pencarian, harga hasil pre-slice untuk kombinasi dikurasi (PLA semua preset + PETG Standar) | Koleksi kurasi, rekomendasi, ulasan pembeli |
| Checkout | Keranjang campuran (upload + library); checkout wajib akun; Duitku via API langsung (QRIS, VA, e-wallet); ongkir J&T via RajaOngkir (Komerce); refund manual; invoice/kwitansi PDF; tombol "Pesan lagi" | Refund otomatis, termin/invoice B2B, voucher |
| Storage | Driver `fs` saat development, Cloudflare R2 (`s3`) saat live | — |
| File digital | — | Jual file STL/3MF desain Saf (Fase 2, keputusan Saf) |
| Bahasa | Indonesia + Inggris (UI, kebijakan, email); konten katalog EN opsional dengan fallback ke ID | Bahasa lain |
| Data pelanggan | Hapus data mandiri (file model pesanan disimpan sampai pelanggan minta hapus) | — |
| Notifikasi | Email (Zoho Mail SMTP, dua bahasa) + halaman status pesanan | Notifikasi WhatsApp |
| Admin | Antrean produksi, printer & nozzle, material & stok, parameter harga, review manual, katalog + bulk import, refund manual, laporan kalibrasi dan funnel | Kirim job langsung ke printer, laporan lanjutan |
| Layanan lain | — | Request desain custom |

---

## 4. Alur pengguna utama

Jalur upload dan jalur library bertemu di satu keranjang. Hanya file upload yang melewati asesmen dan bisa tertahan di review manual. Upload, quote, dan keranjang bisa dipakai secara anonim; **checkout mewajibkan akun**. Dari pesanan yang selesai, pelanggan bisa memakai "Pesan lagi" (re-quote dan re-slice dengan profil terbaru).

```mermaid
flowchart TD
    U1[Upload file<br/>STL, 3MF, OBJ] --> U2[Asesmen + slicing<br/>6 pemeriksaan otomatis]
    U2 --> D{Lolos?}
    D -- ya --> U3[Lihat harga<br/>per material dan preset]
    D -- meragukan --> R[Review manual<br/>admin cek, set harga]
    R -- disetujui --> U3
    R -- tidak --> X[Ditolak<br/>dengan alasan jelas]
    L1[Cari di library<br/>kategori, filter, cari] --> L2[Pilih material, warna<br/>harga pre-slice instan]
    U3 --> K[Keranjang & checkout<br/>akun wajib, alamat, ongkir J&T, ETA]
    L2 --> K
    K --> P[Bayar via Duitku<br/>QRIS, VA, e-wallet]
    P --> PR[Produksi & QC<br/>antrean P1s]
    PR --> S[Dikirim via J&T<br/>resi & status pesanan]
```

File yang meragukan tidak langsung ditolak. Admin memeriksanya dan bisa menyetujui dengan harga yang disesuaikan.

---

## 5. Upload & asesmen file 3D

Setiap file melewati enam pemeriksaan otomatis sebelum harga keluar. File yang pasti tidak bisa dicetak ditolak dengan alasan yang jelas. File yang meragukan masuk review manual dan belum bisa di-checkout.

### Aturan upload (keputusan awal, bisa diubah di admin)

- Format MVP: STL (binary/ASCII), 3MF, dan OBJ. STEP menyusul karena perlu konversi dari CAD ke mesh.
- Ukuran maksimum 100 MB per file, maksimal 10 file per unggahan.
- Satuan dianggap milimeter. Jika model sangat kecil atau sangat besar, pelanggan ditanya apakah satuannya cm atau inci, lalu bisa menskalakan.
- File 3MF yang berisi beberapa objek dipecah menjadi item terpisah di keranjang.
- File yang diunggah tetapi tidak dipesan dihapus otomatis setelah 30 hari (retensi lengkap di §10).

### Workspace upload (ala slicer)

Setelah upload, pelanggan masuk ke workspace yang terinspirasi printables.com/slice: preview klien (STL/3MF/OBJ) di atas build plate P1s, panel pengaturan di samping, dan panel hasil yang tinggi tetap.

- **Alat orientasi dan skala:** auto-orient, letakkan di sisi tertentu, putar 90°, dan skala (termasuk prompt satuan mm/cm/inci).
- **Tanpa preview toolpath/G-code** di MVP; itu masuk Fase 2.
- Orientasi yang dipilih ikut menentukan hasil slicing, sehingga masuk ke cache key (§6).
- Mode lanjut (*Detail teknis*) menampilkan parameter slicing; pelanggan awam cukup memilih preset.

### Pemeriksaan otomatis

| # | Pemeriksaan | Aturan | Jika gagal |
| --- | --- | --- | --- |
| 1 | File valid | Ekstensi cocok, file bisa dibaca, ada geometri | Tolak, minta upload ulang |
| 2 | Kesehatan mesh | Watertight/manifold, normal konsisten, tanpa self-intersection parah | Perbaikan otomatis ringan; gagal → review manual |
| 3 | Dimensi vs printer | Bounding box (setelah orientasi terbaik) muat di build volume P1s dengan margin aman | Tidak muat → tawarkan skala; tetap tidak muat → review manual (opsi dipotong) |
| 4 | Detail vs nozzle | Aturan praktis: dinding atau fitur di bawah kira-kira 2× diameter nozzle aktif berisiko tidak tercetak | Peringatan + saran penyesuaian desain/nozzle |
| 5 | Material vs printer | Material hanya ditawarkan jika didukung profil printer | Material disembunyikan atau diberi peringatan |
| 6 | Slicing sukses | Slicer selesai tanpa error, misalnya objek di luar area cetak | Review manual |

### Pilihan kualitas untuk pelanggan

Kualitas cetak untuk pelanggan ditentukan berdasarkan **tinggi layer (*layer height*) dan *infill* pada nozzle standar `0,4 mm`** agar tidak memaksa penggantian fisik nozzle di setiap pergantian preset dan sesuai kebiasaan pasar jasa cetak 3D. Mode lanjut (*Detail teknis*) menampilkan parameter `layer height`, `infill %`, dan nozzle standar `0,4 mm` secara langsung.

| Preset | Tinggi layer | Infill & dinding | Nozzle | Cocok untuk |
| --- | --- | --- | --- | --- |
| **Detail** | `0,12 mm` | Infill `15%` | `0,4 mm` | Pajangan, figur, permukaan lengkung halus |
| **Standar** *(default)* | `0,20 mm` | Infill `15%` | `0,4 mm` | Sebagian besar model (keseimbangan hasil, kekuatan, dan harga) |
| **Cepat** | `0,24 mm` | Infill `15%` | `0,4 mm` | Prototipe, uji ukuran, part fungsional ringan |
| **Kuat** | `0,20 mm` | Infill `35%` · dinding 4 lapis | `0,4 mm` | Bracket dan part struktural |

Keempat profil nozzle Bambu Lab P1s (`0,2 / 0,4 / 0,6 / 0,8 mm`) tetap tersedia di database dan bisa diaktifkan atau dinonaktifkan dari `/admin/printers` untuk kebutuhan khusus/internal (default aktif saat ini hanya `0,4 mm`).

### Profil printer (dikelola di admin)

Nama, build volume X×Y×Z (mm), nozzle yang tersedia, material yang didukung, enclosure (ya/tidak), dan status aktif atau maintenance. Asesmen selalu membaca profil ini, jadi printer baru cukup ditambahkan lewat `/admin/printers`.

**Printer awal: 1 unit Bambu Lab P1s.** Angka di bawah menjadi batas asesmen di MVP.

| Spesifikasi P1s | Nilai | Dampak ke website |
| --- | --- | --- |
| Build volume | 256 × 256 × 256 mm | Model yang lebih besar ditolak atau ditawarkan skala; batas efektif dikurangi margin aman (`6 mm`) |
| Nozzle | `0,4 mm` aktif default untuk keempat preset kualitas; profil `0,2 / 0,6 / 0,8 mm` (*quick-swap*) tetap tersedia di dashboard `/admin/printers` | Pilihan standar memakai nozzle `0,4 mm` agar produksi konsisten tanpa sering mengganti nozzle; antrean tetap dikelompokkan per nozzle |
| Suhu maksimum | Nozzle 300 °C, bed 110 °C, ruang cetak tertutup | ABS dan ASA bisa ditawarkan |
| Filamen yang tercantum | ABS, ASA, PC, PET, PETG, PLA, PVA, TPU | Nylon tidak ada di daftar ini dan ditunda (keputusan Saf) |

Cara memakai TPU di P1s (lewat AMS atau spool eksternal) tetap perlu diverifikasi langsung pada unit fisik.

**Yang dilihat pelanggan:** preview 3D yang bisa diputar, dimensi (mm), volume, status tiap pemeriksaan, serta harga per kombinasi material, warna, dan preset kualitas.

---

## 6. Slicing engine & kalkulasi harga

Harga dihitung dari hasil slicing nyata (berat filamen dan waktu cetak), bukan dari volume model. Worker slicer menjalankan sandbox Docker terisolasi dengan profil printer, material, dan proses Bambu Lab P1s, jadi angkanya sama dengan yang dipakai saat produksi.

### Slicer & sandbox terisolasi

Worker memakai **Bambu Studio CLI**, karena printernya Bambu Lab dan Saf memakai Bambu Studio sebagai slicer harian (keputusan Saf). Implementasi sandbox berjalan di container Docker terpisah berbasis **Ubuntu 24.04** berisi **Bambu Studio Linux AppImage (`v02.09.02.62`) + Xvfb + Python (`trimesh`, `manifold3d`, `pymeshlab`)**, berkomunikasi dengan `app-worker` lewat abstraksi **`SlicerTransport`** dengan dua implementasi (ADR 0001): Unix domain socket (`/run/slicer-ipc/slicer.sock`) di produksi, Linux, dan CI; serta `docker exec` ke container sandbox yang berjalan terus di dev Windows (socket Windows-host ↔ container Linux tidak jalan):

- Container `slicer-sandbox` berjalan tanpa akses jaringan (`network_mode: none`), sebagai user non-root (`10001:10001`), `cap_drop: ALL`, `no-new-privileges`, `pids_limit: 128`, batas CPU `2.0`, RAM `3 GB`, dan timeout eksekusi `300 detik`.
- Profil JSON Bambu Studio dan OrcaSlicer tidak bisa saling ditukar. Sandbox mendukung profil stok P1s bawaan Bambu Studio maupun profil ekspor kustom milik Saf di `/profiles`.
- Hasil slicing berupa arsip `.gcode.3mf`, lalu metadata berat dan waktu cetak diekstrak secara headless.
- Bambu Studio hanya mendukung printer Bambu Lab. OrcaSlicer menjadi opsi jika kelak ada printer merek lain.

### Alur job slicing & stabilitas harga di UI

1. File diunggah ke storage (`fs` lokal saat development, **Cloudflare R2** `s3` via presigned URL saat live), lalu hash-nya (SHA-256) dihitung.
2. Job masuk antrean BullMQ di atas Valkey dengan prioritas: **upload pelanggan di atas pre-slice library**. Kombinasi default (PLA, preset Standar `0,20 mm`) langsung di-slice.
3. `app-worker` mengirim job ke `slicer-sandbox` lewat `SlicerTransport` untuk pemeriksaan mesh dan pemanggilan Bambu Studio CLI sesuai profil kualitas (`layer height` & `infill`).
4. Sandbox mengembalikan hasil pemeriksaan mesh, berat (g), waktu cetak (detik), dan arsip `.gcode.3mf` untuk produksi.
5. Website menerima progres slicing real-time lewat **SSE (Server-Sent Events)** lalu menampilkan harga. Permintaan harga lama otomatis dibatalkan via `AbortController` saat pelanggan mengganti preset kualitas, material, atau skala agar harga sebelumnya tidak tertinggal/menimpa hasil baru, sementara panel hasil slicing dan status rail menjaga tinggi tetap (*zero layout shift*) saat loading.
6. Hasil di-cache dengan kunci `sha256 + material + preset + nozzle + skala + orientasi + versi profil`, jadi kombinasi yang sama tidak di-slice dua kali, dan perubahan orientasi atau profil printer otomatis menghasilkan slicing baru. `SliceResult` menyimpan orientasi dan versi profil yang dipakai.

### Rumus harga per baris pesanan

Semua parameter diisi Saf di admin (`/admin/pricing`); halaman publik baru menggunakan rumus penuh setelah owner meninjau dan mengaktifkan konfigurasi (`isConfigured = true`).

```
P_baris = ceil_step( max( P_min , ( q × ( m × h_mat × (1 + w) + t_cal × r_mesin + F ) + S ) × (1 + f_bayar) ) )
```

- `q` = kuantitas
- `m` = berat filamen dari slicer (g); `h_mat` = harga material per gram (harga per kg ÷ 1.000)
- `w` = cadangan sisa/purge dan risiko gagal cetak (persen)
- `t_cal` = waktu cetak dari slicer (jam) × faktor koreksi waktu printer (`timeCorrectionFactor`)
- `r_mesin` = tarif mesin per jam per printer (listrik, penyusutan, perawatan, margin)
- `F` = biaya post-processing per unit (lepas support, finishing opsional)
- `S` = biaya setup per baris
- `f_bayar` = `paymentFeeReservePct`, cadangan biaya payment gateway yang berlaku seragam dan tidak tampil sebagai biaya terpisah di checkout
- `ceil_step` = pembulatan **ke atas** ke kelipatan `roundingStepIdr`, membungkus seluruh ekspresi sehingga `P_min` ikut dibulatkan (diputuskan di M2, `packages/core` `computeLinePrice`)
- `P_min` = harga minimum per baris

Total pesanan = jumlah semua baris + ongkir.

**Kalibrasi.** Estimasi waktu slicer bisa meleset jika profil mesin belum dikalibrasi. Operator mencatat waktu dan berat aktual tiap job di `/admin/production`. Sistem menghitung faktor koreksi per printer (aktual ÷ estimasi) untuk quote berikutnya dan memantau selisih di `/admin/reports`.

**Masa berlaku quote:** 7 hari (awal), karena harga filamen bisa berubah. Harga dikunci saat checkout. Admin bisa override harga untuk item yang direview manual.

**Library.** Setiap model di-pre-slice hanya untuk **kombinasi yang dikurasi** (default: PLA di semua preset kualitas, ditambah PETG pada preset Standar) saat dipublikasikan, jadi harganya tampil instan. Kombinasi di luar daftar itu tidak ditawarkan di halaman produk. Pre-slice berprioritas di bawah job upload (ADR 0003). Perubahan profil printer memicu slicing ulang. Perubahan parameter harga cukup menghitung ulang harga tanpa slicing ulang. Untuk menghemat penyimpanan, pre-slice library hanya menyimpan angka berat dan waktu; G-code dibuat ulang saat item benar-benar dipesan.

---

## 7. Library 3D & taksonomi kategori

Library memakai kategori 2 level, tag, dan filter atribut supaya ribuan model tetap bisa ditemukan dalam 2–3 klik atau satu pencarian. Isinya hanya desain Saf sendiri dan model berlisensi CC0 atau CC BY.

### Kategori utama (2 level, dapat diedit di admin)

Setiap model punya satu kategori utama dan boleh punya satu kategori sekunder.

| Kategori utama | Contoh subkategori |
| --- | --- |
| Rumah & Dekorasi | Vas, pot tanaman, lampu & kap lampu, hiasan dinding, jam |
| Organizer & Penyimpanan | Meja kerja, dapur, kabel, laci modular, gantungan alat |
| Gadget & Elektronik | Stand HP/tablet, dudukan headset, casing board, mount kamera |
| Mainan & Permainan | Fidget, puzzle, mainan artikulasi, aksesori board game |
| Figur & Koleksi | Figur, miniatur, diorama, bust |
| Aksesori & Fashion | Gantungan kunci, perhiasan, aksesori tas |
| Otomotif | Interior mobil, aksesori motor, klip & holder |
| Hobi & Outdoor | Sepeda, camping, memancing, olahraga |
| Fungsional & Teknik | Bracket, engsel, gear, klip & adaptor, spare part |
| Kantor & Pendidikan | Alat tulis, papan nama, alat peraga, model sains |
| Hadiah & Musiman | Lebaran, Natal, Imlek, 17 Agustus, ulang tahun |
| Hewan Peliharaan | Mainan hewan, tag nama hewan, aksesori kandang |

### Pola listing

Terinspirasi makerworld.com untuk listing:

- Filter di panel kiri (desktop) atau bottom sheet (HP).
- Urutan lewat kontrol segmented (relevansi, populer, terbaru, harga) dan chip kategori.
- Kartu memakai foto hasil cetak nyata.
- Paginasi lewat tombol **"Muat lebih banyak"** yang tersinkron dengan URL (bisa dibagikan, tombol kembali berfungsi).

### Filter dan tag

- Material yang direkomendasikan, rentang harga, perkiraan waktu cetak maksimal.
- Ukuran (S/M/L dari bounding box), bisa diskalakan atau tidak.
- Butuh support atau tidak, satu bagian atau multi-bagian, fungsional atau dekoratif.
- Sumber desain (Desain Saf / komunitas) dan jenis lisensi.
- Tag bebas untuk tema, gaya, dan kata kunci.

### Data per model

- Judul, slug, deskripsi (ID wajib; EN opsional, jatuh ke ID bila kosong), foto hasil cetak, dan viewer 3D interaktif (GLB ringan).
- File beserta versinya, orientasi cetak yang sudah diatur, preset dan material yang diizinkan, batas skala.
- Harga hasil pre-slice per kombinasi dikurasi.
- Lisensi: jenis (milik Saf / CC0 / CC BY), nama kreator, judul asli, URL sumber, versi lisensi, tanggal diambil, dan bukti halaman sumber.
- Status: draf → review → terbit → diarsipkan.

### Pencarian

Mesin pencari full-text (**Meilisearch 1.58**) yang toleran salah ketik dan mendukung sinonim Indonesia–Inggris, misalnya `"gantungan kunci"` = `"keychain"`, `"pot"` = `"planter"`. Urutan hasil: relevansi, populer, terbaru, harga. Pintasan Ctrl+K membuka pencarian dari halaman mana pun. Pencarian tanpa hasil dicatat di log admin untuk memandu penambahan model.

### Bulk import

Admin mengunggah ZIP berisi file model + CSV metadata. Pipeline memvalidasi file, membuat mesh pratinjau, melakukan pre-slice kombinasi dikurasi, lalu menyimpan semuanya sebagai draf untuk dicek sebelum terbit.

### Aturan isi library

- Model CC BY wajib mencantumkan atribusi di halaman produk: judul, kreator, tautan sumber, lisensi, dan tanda jika dimodifikasi.
- Hindari model karakter, logo, atau merek milik pihak lain meskipun berlabel CC. Pengunggah fan art tidak memegang hak atas karakternya.
- Remix dari karya CC BY tetap mencatat sumber aslinya.
- Tidak ada klaim food-safe untuk produk cetak FDM.

### Penjualan file digital (Fase 2, keputusan Saf)

- Hanya desain milik Saf yang dijual sebagai file. Model CC0 dan CC BY tidak dijual sebagai file karena pembeli bisa mengunduhnya gratis dari sumber aslinya.
- Setiap desain Saf bisa punya dua opsi: beli hasil cetak, atau beli file STL/3MF.
- Pembeli mendapat tautan unduh yang kedaluwarsa dan dibatasi jumlah unduhnya. Syarat lisensi untuk pembeli ditulis Saf.
- Viewer 3D publik hanya memuat mesh pratinjau beresolusi ringan, bukan file produksi asli, supaya file berbayar tidak bisa diambil dari browser.
- Produk digital tidak kena ongkir dan tidak masuk antrean produksi.

---

## 8. Keranjang, checkout, pembayaran & pengiriman

Satu keranjang bisa berisi item upload dan item library sekaligus. Harga dikunci saat checkout, dan pesanan baru masuk produksi setelah pembayaran terkonfirmasi otomatis lewat webhook payment gateway.

### Keranjang & checkout

- Item upload yang masih `"perlu review"` atau memiliki quote kedaluwarsa tampil di keranjang, tetapi checkout ditahan sampai disetujui admin atau quote dihitung ulang.
- Pelanggan mengisi alamat tujuan, lalu ongkir J&T Express dihitung otomatis; semua layanan J&T yang dikembalikan RajaOngkir ditampilkan. Tidak ada pickup lokal.
- Upload, quote, dan keranjang berjalan **anonim** (sesi anonim Better Auth). **Checkout wajib akun**, dan email harus terverifikasi sebelum checkout.
- Autentikasi memakai **Better Auth** (email/kata sandi dan login Google). Saat pelanggan masuk atau mendaftar, riwayat file dan isi keranjang anonim otomatis digabung ke akun (`onLinkAccount`).
- **Estimasi dikirim (ETA)** tampil di halaman produk dan checkout: dihitung dari antrean produksi ÷ jam operasional per hari, dengan batas `dailyOrderCap`.
- Saat flag `softLaunch` aktif, checkout hanya bisa dilakukan email yang ada di allowlist.
- Batas waktu bayar 24 jam; lewat dari itu pesanan batal otomatis.

### Pembayaran

Transaksi online memakai **Duitku** lewat **API langsung** (inquiry v2, signature HMAC-SHA256; MD5 tidak dipakai), bukan halaman pembayaran milik Duitku (ADR 0002):

- QRIS (kode QR), virtual account (nomor + tombol salin), dan hitung mundur ditampilkan di halaman bayar Taktils; e-wallet diarahkan ke `paymentUrl`.
- Metode yang aktif dibaca dari API Duitku `getPaymentMethod`.
- Status diperbarui otomatis lewat callback webhook `/api/webhooks/duitku`: signature HMAC valid, IP berasal dari allowlist Duitku, idempoten, nominal dicocokkan dengan pesanan, dan `checkStatus` dipanggil sebelum status berubah.
- Batas waktu bayar 24 jam (`expiryPeriod` 1440 menit).

- **Saf adalah usaha mikro.** Tarif MDR QRIS dari Bank Indonesia untuk usaha mikro mulai 1 Oktober 2026: **0% sampai Rp500.000, 0,3% di atasnya.** Pastikan akun merchant Duitku terdaftar pada kategori **Usaha Mikro**.
- MDR ditanggung merchant dan tidak boleh dibebankan ke konsumen. Tidak ada biaya tambahan QRIS di halaman checkout; struktur MDR dimasukkan ke formula harga lewat `paymentFeeReservePct` (§6).

### Pengiriman

Semua pesanan fisik dikirim dari Tuban, Jawa Timur, lewat **J&T Express** (`jnt`); tidak ada pickup lokal. Ongkir dihitung lewat **API RajaOngkir (Komerce v1)**.

- Endpoint yang dipakai: pencarian tujuan domestik, hitung ongkir domestik, lacak resi.
- Berat kirim (gram) = `max( berat filamen + berat kemasan (packagingWeightG) , P × L × T / 6000 )`, dengan P, L, T dari dimensi paket dalam cm (berat volumetrik). RajaOngkir hanya menerima berat, jadi dimensi dipakai lewat rumus ini (ADR 0004).
- Dimensi paket = bounding box + padding (`packagingPaddingMm`).

### Status pesanan

1. Menunggu pembayaran
2. Dibayar
3. Antre produksi
4. Dicetak
5. QC & finishing
6. Dikemas
7. Dikirim via J&T (dengan nomor resi)
8. Selesai

Cabang: `"Perlu review"` terjadi sebelum pembayaran untuk file yang meragukan. `"Gagal cetak"` kembali ke Antre produksi tanpa biaya tambahan bagi pelanggan. `"Dibatalkan/refund"` bisa terjadi dari status 1–3; refund dilakukan **manual** (transfer oleh Saf), dicatat di admin dan diberitahukan lewat email. Pesanan file digital (Fase 2) langsung selesai setelah dibayar, dengan tautan unduh.

### Invoice, pesan ulang, dan data pelanggan

- Setiap pesanan lunas mendapat **invoice/kwitansi PDF**, dilampirkan di email konfirmasi lunas dan bisa diunduh dari halaman pesanan.
- **"Pesan lagi"** pada pesanan lama membuat quote baru: file dipakai ulang, di-slice ulang dengan profil printer dan harga terbaru.
- **Hapus data mandiri:** pelanggan bisa menghapus file model dan datanya sendiri; file model pesanan disimpan sampai pelanggan memintanya (retensi di §10).

**Kebijakan toko (`/kebijakan`, tersedia dalam ID dan EN):** sudah memuat halaman kebijakan toleransi dimensi, cetak ulang/refund, daftar barang ditolak, dan privasi penyimpanan file UU PDP; redaksinya ditinjau ulang bersama Saf sebelum peluncuran komersial (termasuk syarat lisensi file digital saat Fase 2).

---

## 9. Panel admin & operasional produksi

Panel admin (`/admin`) mengubah pesanan yang sudah dibayar menjadi antrean cetak yang siap jalan, dan menjadi satu-satunya tempat mengatur printer, material, harga, review manual, katalog, serta laporan kalibrasi.

| Modul | Route | Fungsi utama |
| --- | --- | --- |
| Ringkasan | `/admin` | Ringkasan pesanan aktif, antrean slicing, status printer & stok kritis |
| Pesanan | `/admin/orders` | **Mobile-first.** Daftar pesanan per status, detail item, pelacakan resi, **modul refund manual** (catat nominal, alasan, tanggal transfer; email ke pelanggan) |
| Antrean produksi | `/admin/production` | **Mobile-first.** Job diurutkan tenggat dan dikelompokkan per nozzle × material × filamen; unduh G-code/3MF; tandai mulai, selesai, gagal, plus catat berat & waktu aktual |
| Review manual | `/admin/reviews` | Laporan asesmen file bermasalah, override harga, setujui atau tolak dengan alasan |
| Printer | `/admin/printers` | Profil P1s (build volume, status aktif/maintenance, aktivasi nozzle `0,2 / 0,4 / 0,6 / 0,8 mm`, faktor koreksi waktu) |
| Material & stok | `/admin/materials` | Jenis, merek, warna, harga per kg, densitas, stok (g), ambang minimum; warna habis otomatis disembunyikan |
| Parameter harga | `/admin/pricing` | Variabel rumus harga dengan versioning riwayat, `paymentFeeReservePct`, `roundingStepIdr`, berat/padding kemasan, masa berlaku quote, toggle aktivasi; bagian operasional: jam operasional per hari, `dailyOrderCap` (dasar ETA), flag `softLaunch` + allowlist email |
| Katalog library | `/admin/catalog` | CRUD model, bulk import ZIP + CSV, data lisensi, pre-slice ulang, status terbit |
| Laporan | `/admin/reports` | Penjualan, selisih estimasi vs aktual kalibrasi, log pencarian tanpa hasil, funnel (dari event di database) |

Modul produksi dan pesanan dirancang mobile-first karena dipakai di samping printer; modul lain desktop-first.

**Peran pengguna:** `owner` (semua akses, harga, printer, laporan), `operator` (pesanan, antrean produksi, pencatatan aktual, review manual), dan `curator` (katalog library dan lisensi). Akun owner pertama dibuat lewat skrip CLI, bukan pendaftaran publik.

---

## 10. Kebutuhan non-fungsional

Risiko teknis terbesar ada di file kiriman pelanggan: file itu tidak tepercaya, berat diproses, dan merupakan kekayaan intelektual pelanggan. Karena itu worker slicer diisolasi dan dibatasi, dan file pelanggan diperlakukan sebagai data privat.

### Identitas visual & stabilitas antarmuka

Identitas visual **ditetapkan di milestone M1** dan dicatat di `DESIGN.md` (root) (arah comp, token `@theme`, tipografi, primitif UI dan motion). Arah diturunkan, bukan disalin, dari referensi Saf: **createwithaihub.com** untuk arah UI dan micro-motion, **makerworld.com** untuk listing library, dan **printables.com/slice** untuk workspace upload. Kepribadiannya: bengkel kurasi yang presisi. Palet draf lama dibatalkan dan bukan lagi persyaratan.

Prinsip yang sudah diputuskan dan tidak bergantung pada comp:

- Micro-motion yang taktil dan menghormati `prefers-reduced-motion`; 3D hanya di viewer.
- Mode terang saja; token disiapkan agar dark mode bisa ditambah kemudian.
- Angka harga/ukuran/lapisan memakai font mono `tabular-nums`; tata letak bebas pergeseran (*zero layout shift*) saat slicing.
- Alur pengguna di §4 dipertahankan apa pun arah visualnya.

### Performa & keandalan

- Harga default untuk file ≤ 20 MB tersedia dalam ≤ 60 detik pada beban normal, dengan progres real-time via SSE.
- Halaman katalog dan produk dirender di server (Next.js App Router SSR).
- Antarmuka responsif *mobile-first*; admin produksi dan pesanan juga mobile-first (§9).

### Keamanan, privasi & ketahanan

- Upload divalidasi tipe dan ukurannya (maks. 100 MB, maks. 10 file). Saat live, upload langsung ke **Cloudflare R2** lewat presigned PUT dengan konfigurasi CORS bucket; saat development, upload lewat API ke driver `fs`.
- `slicer-sandbox` berjalan di Docker terisolasi tanpa jaringan (`network_mode: none`), non-root `10001:10001`, `cap_drop: ALL`, batas CPU/RAM/PID, dan timeout `300 detik`.
- Rate limit upload per akun dan IP untuk mencegah penyalahgunaan server slicing.
- Webhook pembayaran Duitku diverifikasi signature-nya; status pesanan hanya berubah dari webhook yang valid.
- File upload hanya bisa diakses pemiliknya dan admin, dan tidak pernah masuk library tanpa izin tertulis.
- Retensi otomatis sesuai UU Pelindungan Data Pribadi (UU No. 27 Tahun 2022), dijalankan cron harian di worker BullMQ (pukul `03:00`, zona `Asia/Jakarta`):
  - Upload yang tidak dipesan dihapus setelah **30 hari**, beserta direktori scratch yatim.
  - **File model pesanan** disimpan sampai pelanggan meminta hapus lewat fitur hapus data mandiri.
  - **G-code** pesanan dihapus 30 hari setelah status Selesai.
- Setelah presigned PUT, ukuran file diverifikasi lewat `HeadObject` (`ContentLength` ≤ 100 MB) sebelum job slicing dibuat, karena presigned PUT tidak membatasi ukuran.
- Backup database PostgreSQL harian (`scripts/ops/backup-postgres.sh`) dan pemantauan disk VPS berkala (`scripts/ops/check-vps-disk.sh`).

### Bahasa (i18n)

Antarmuka dua bahasa lewat `next-intl` dengan `localePrefix: 'as-needed'`: Indonesia di `/`, Inggris di `/en`. Terjemahan mencakup UI, halaman kebijakan, dan email. Konten katalog berbahasa Inggris bersifat opsional dan jatuh ke teks Indonesia bila kosong. Situs menyediakan `hreflang` dan sitemap per bahasa. Terjemahan EN ditinjau Saf sebelum peluncuran.

### Analitik & observabilitas

Funnel (kunjungan → upload → quote → keranjang → checkout → bayar) dihitung dari event di database dan dilaporkan di `/admin/reports`; tidak ada tracker pihak ketiga. Log aplikasi memakai pino, ditambah uptime check eksternal.

### Moderasi

Pelanggan wajib mencentang pernyataan berhak mencetak file yang diunggah dan bukan senjata, komponennya, atau barang ilegal. Saf berhak menolak pesanan yang melanggar hukum atau hak cipta/merek pihak lain.

### Server: VPS Jakarta milik Saf, toko diprioritaskan

Toko berjalan di VPS Jakarta milik Saf: 5 vCPU AMD EPYC, 9 GB RAM, 50 GB NVMe, bandwidth 5 TB/bulan. TQ-CMMS juga berjalan di VPS ini, tetapi **bukan batasan desain**: container Taktils diberi `cpu_shares` lebih tinggi dan berada di belakang reverse proxy Nginx host (`127.0.0.1:3100`).

Alokasi container produksi (`docker-compose.prod.yml`):

| Komponen toko | Batas CPU | Batas RAM | `cpu_shares` |
| --- | --- | --- | --- |
| `app-web` (Next.js 16.4) | `1,5 vCPU` | `1,8 GB` (`1843m`) | `1024` |
| `PostgreSQL 18` | `1,0 vCPU` | `1,5 GB` (`1536m`) | `1024` |
| `Valkey 9` (antrean & cache) | `0,25 vCPU` | `256 MB` | `1024` |
| `app-worker` (BullMQ worker) | `0,25 vCPU` | `256 MB` | `768` |
| `Meilisearch 1.58` | `0,5 vCPU` | `1 GB` (`1024m`) | `512` |
| `slicer-sandbox` (Ubuntu 24.04 + Bambu Studio) | `2,0 vCPU` | `3 GB` (`3072m`) | `512` |

- Disk 50 GB adalah batas fisik VPS. Saat development, file disimpan di filesystem lokal (`./storage`). Saat live, seluruh file model, G-code, dan foto pindah ke **Cloudflare R2** (`S3-compatible`, zero egress fee, mendukung bucket CORS untuk direct presigned PUT dari browser; menggantikan Dalang T4 karena Dalang T4 belum mendukung bucket CORS untuk direct upload dari browser).

---

## 11. Arsitektur teknis

Monorepo `pnpm` + Turborepo terbagi atas `apps/web` (Next.js 16.4 App Router, React 19, TypeScript, Tailwind CSS v4, `next-intl`, Better Auth, Three.js / React Three Fiber), `apps/worker` (BullMQ 6 worker + cron), `packages/env` (skema env zod; gagal start bila secret kosong), `packages/core` (pricing, berat kirim, state machine pesanan, ETA, kalibrasi, RajaOngkir, license gate), `packages/duitku` (signature, verifikasi callback, allowlist IP, klien), `packages/db` (Drizzle ORM + PostgreSQL 18, migrasi `generate`/`migrate`), `packages/storage` (abstraksi driver `fs` / Cloudflare R2 `s3` + skrip migrasi terverifikasi SHA-256), dan `services/slicer-sandbox`.

**Toolchain (ADR 0005):** Node 26 LTS, pnpm 12 (dipasang via npm), TypeScript 7.0 strict, Biome, Vitest 5, zod 4. Versi lengkap dan alasannya ada di `docs/plans/00-master-plan.md`.

**Pengujian:** unit TDD di `packages/core`; integrasi dengan Testcontainers (Postgres, Valkey); pytest untuk sandbox; Playwright untuk tiga alur kritis (upload → harga, library → keranjang, checkout → callback → Dibayar).

**Deploy:** image di-build di CI, didorong ke GHCR, lalu dideploy lewat workflow manual via SSH ke VPS. Repo GitHub privat dengan Actions.

Pada lingkungan development lokal, container Docker menjalankan `postgres`, `valkey`, `meilisearch`, dan `slicer-sandbox` (long-running, dijangkau lewat `docker exec`), sementara `apps/web` (`next dev --turbopack`) dan `apps/worker` (`tsx watch`) berjalan lokal dengan *hot refresh*. Pada produksi di VPS Jakarta, seluruh stack dijalankan melalui `docker-compose.prod.yml` di belakang Nginx.

```mermaid
flowchart TB
    B[Browser<br/>pelanggan dan admin]
    subgraph VPS["VPS Jakarta milik Saf (Taktils diprioritaskan)"]
        NX[Nginx Host Reverse Proxy]
        W[app-web · Next.js 16.4<br/>SSR katalog, viewer 3D, API & admin]
        PG[(PostgreSQL 18<br/>data toko)]
        VK[(Valkey 9 + BullMQ 6<br/>antrean & cache)]
        MS[(Meilisearch 1.58<br/>pencarian katalog)]
        WK[app-worker<br/>orkestrasi job & retensi]
        SB[["slicer-sandbox (Docker)<br/>cek mesh + Bambu Studio CLI<br/>network_mode: none · SlicerTransport"]]
        TQ[TQ-CMMS<br/>prioritas lebih rendah]
    end
    subgraph EXT["Layanan eksternal"]
        PAY[Duitku<br/>QRIS Usaha Mikro, VA, e-wallet]
        ONG[RajaOngkir · Komerce v1<br/>Ongkir & Resi J&T]
        EM[Zoho Mail SMTP<br/>Email notifikasi]
        OS[(Cloudflare R2<br/>S3-compatible + CORS, saat live)]
    end
    FS[(Filesystem Lokal<br/>saat development)]
    B --> NX --> W
    B -. live: upload langsung, presigned URL .-> OS
    W -. dev .-> FS
    WK -. dev .-> FS
    W --> PG
    W --> VK
    W --> MS
    VK <--> WK
    WK <-- SlicerTransport: socket / docker exec --> SB
    WK <--> OS
    W <--> PAY
    W <--> ONG
    W --> EM
```

- **Storage berlapis driver.** Semua akses file melewati `packages/storage` dengan dua driver: `fs` (development) dan Cloudflare R2 (`s3`, live). Database hanya menyimpan `storage_key` relatif, dan migrasi `fs → R2` diverifikasi 100% lewat SHA-256 (`pnpm storage:migrate-r2`).
- **Viewer 3D** memakai `three.js` / `@react-three/fiber` dengan fallback skematis 2D bila WebGL tidak tersedia.
- **`SlicerTransport`** memisahkan worker dari cara menjangkau sandbox: Unix socket (produksi, Linux, CI) dan `docker exec` (dev Windows). Lihat ADR 0001.
- **Dokumentasi keputusan:** `docs/adr/0001` (transport slicer), `0002` (Duitku API langsung), `0003` (pre-slice dikurasi), `0004` (berat kirim volumetrik), `0005` (toolchain).

---

## 12. Model data inti

Hasil slicing disimpan per kombinasi file × profil, dan dipakai bersama oleh quote upload, harga library, serta antrean produksi.

| Entitas | Field utama | Catatan |
| --- | --- | --- |
| `User`, `Address` | nama, email, email_terverifikasi, anonim, role, alamat, kode distrik tujuan ongkir | Role: pelanggan, `owner`, `operator`, `curator`; sesi anonim digabung ke akun saat masuk |
| `Printer` | nama, build_x/y/z (`256×256×256 mm`), safety_margin, materials[], enclosure, status, faktor_koreksi_waktu | Awal: 1 unit Bambu Lab P1s |
| `PrinterNozzle` | printer, diameter (`0,2 / 0,4 / 0,6 / 0,8`), aktif, profil_slicing | Keempat nozzle disiapkan; default aktif `0,4 mm` |
| `Material`, `Filament` | kode (`PLA/PETG/ABS/ASA/TPU`), merek, warna, `colorHex`, harga_per_kg, densitas, stok_g, ambang_min | Warna habis otomatis disembunyikan |
| `QualityPreset` | kode, nama, `nozzleDiameterMm`, `layerHeightMm`, `infillPercent`, `isDefault` | `Detail (0,12 mm)`, `Standar (0,20 mm)`, `Cepat (0,24 mm)`, `Kuat (0,20 mm · 35% infill)` pada nozzle `0,4 mm` |
| `ModelFile` | sha256, format, ukuran, `storage_key`, pemilik, dimensi, volume, `preview_key`, `retention_until`, `dipesan` | Key relatif lintas driver `fs` dan Cloudflare R2; upload tak dipesan dihapus 30 hari, file pesanan sampai pelanggan minta hapus |
| `Assessment` | model_file, hasil 6 pemeriksaan, status (`PASS / WARNING / NEEDS_REVIEW / REJECTED`) | Ditampilkan ke pelanggan |
| `SliceResult` | model_file, printer, preset, material, nozzle, skala, **orientasi**, **versi_profil**, berat_g, waktu_detik, `output_key` | Cache per `sha256 + material + preset + nozzle + skala + orientasi + versi profil`; pre-slice library tanpa menyimpan G-code penuh; G-code pesanan dihapus 30 hari setelah Selesai |
| `CatalogItem` | judul, judul_en, slug, kategori, tag, foto, deskripsi, deskripsi_en, model_file, kombinasi dikurasi, harga_file_digital, status | Item library; harga_file_digital hanya untuk desain Saf (Fase 2) |
| `License` | jenis (`SAF_OWNED / CC0 / CC_BY`), kreator, judul_asli, url_sumber, versi, tanggal_ambil, bukti | Wajib untuk item non-Saf |
| `Category`, `Tag` | nama, slug, parent | Kategori 2 level (12 kategori utama) |
| `SearchSynonym` | istilah, daftar sinonim | Sinonim ID–EN Meilisearch |
| `Cart`, `Order`, `OrderItem` | jenis (`UPLOAD_PRINT / LIBRARY_PRINT`), item, kuantitas, `slice_result`, harga_terkunci, status, eta, asal_pesanan ("Pesan lagi") | Harga dikunci saat checkout; invoice PDF per pesanan lunas |
| `Payment`, `Shipment` | gateway (`Duitku`), ref, status, nominal; kurir (`J&T`), layanan, resi, ongkir | Diperbarui lewat webhook / API |
| `DigitalDownload` | order_item, versi_file, token, kedaluwarsa, jumlah_unduh, batas_unduh | Disiapkan di skema untuk Fase 2 |
| `Refund` | order, nominal, alasan, tanggal_transfer, dicatat_oleh | Refund manual; memicu email ke pelanggan |
| `FunnelEvent` | sesi/user, jenis_event, target, waktu | Sumber funnel di `/admin/reports`; tanpa tracker pihak ketiga |
| `OperatingHours`, `SoftLaunchAllowlist` | jam_per_hari, daily_order_cap; email | Dasar ETA; pembatas checkout saat `softLaunch` aktif |
| `ProductionJob` | order_item, printer, nozzle, status, waktu_aktual, berat_aktual, operator | Sumber data kalibrasi |
| `PricingConfig` | variabel rumus, `paymentFeeReservePct`, `roundingStepIdr`, `packagingWeightG`, `packagingPaddingMm`, `quoteValidityDays`, `isConfigured` | Wajib ditinjau owner di `/admin/pricing` sebelum live; histori disimpan |
| `AuditLog` | aktor, aksi, target, metadata, waktu | Audit perubahan admin & produksi |

---

## 13. Metrik keberhasilan

Metrik pertama yang harus lolos adalah akurasi estimasi, karena semua harga bergantung padanya. Target di bawah ini asumsi awal dan disesuaikan setelah 1–2 bulan data nyata.

| Metrik | Target awal | Cara ukur |
| --- | --- | --- |
| Selisih berat estimasi vs aktual | ≤ 5% | `ProductionJob` vs `SliceResult` |
| Selisih waktu estimasi vs aktual | ≤ 15% | `ProductionJob` vs `SliceResult`, per printer |
| Waktu quote median (file ≤ 20 MB) | ≤ 60 detik | Log antrean worker |
| File yang masuk review manual | ≤ 15% dari upload | Status `Assessment` |
| Konversi quote → pesanan dibayar | Ditetapkan setelah data bulan pertama | Funnel dari `FunnelEvent` |
| Pencarian library tanpa hasil | ≤ 10% | Log pencarian di `/admin/reports` |

---

## 14. Risiko, keputusan & status validasi terbuka

Dua risiko terbesar tetap pada akurasi estimasi harga dan keabsahan hak atas model di library.

### Risiko

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Estimasi meleset (profil belum dikalibrasi, gagal cetak) | Rugi per pesanan atau pelanggan kecewa | Kalibrasi fisik sebelum launch, faktor koreksi per printer, cadangan gagal cetak di rumus, review manual |
| Hak atas model library (atribusi CC BY terlewat, fan art karakter) | Klaim pelanggaran hak cipta atau merek | Simpan bukti lisensi, kurasi manual, hindari karakter dan merek, utamakan desain Saf |
| Hanya satu printer | Antrean panjang saat ramai; produksi berhenti saat maintenance | Estimasi tanggal dikirim (ETA) dari antrean, batas pesanan harian (`dailyOrderCap`), jeda cetak saat maintenance |
| Disk VPS 50 GB | Disk penuh, layanan berhenti | Live pindah ke Cloudflare R2; worker membersihkan scratch & file retensi UU PDP; cron `check-vps-disk.sh` |
| Migrasi `fs → Cloudflare R2` saat go-live | File hilang atau tautan rusak | Hanya simpan `storage_key` relatif; skrip `pnpm storage:migrate-r2` memverifikasi SHA-256 100% |
| File berbahaya bagi parser slicer | Server diretas lewat slicer | Container `slicer-sandbox` terisolasi (`network_mode: none`), non-root, `cap_drop: ALL`, batas CPU/RAM/timeout |
| Pembajakan file digital (Fase 2) | File berbayar tersebar | Viewer hanya memuat mesh pratinjau ringan, tautan unduh kedaluwarsa |
| Penyalahgunaan server slicing (spam upload) | Antrean macet, beban VPS naik | Rate limit, cache per hash, batas ukuran, timeout `300 detik` |
| Pesanan barang terlarang | Risiko hukum dan reputasi | Centang pernyataan hak wajib saat upload, hak menolak, review manual |

### Keputusan Saf (24–26 Nov 2026)

| Aspek | Keputusan |
| --- | --- |
| Merek & domain | **Taktils** (`taktils.com`) |
| Printer | 1 unit **Bambu Lab P1s** (`256 × 256 × 256 mm`) |
| Slicer | **Bambu Studio** (Linux AppImage headless di container sandbox) |
| Prioritas jalur | Setara antara jalur upload dan jalur library |
| Kualitas cetak pelanggan | Berbasis **layer height & infill** pada nozzle standar `0,4 mm` (`Detail 0,12` / `Standar 0,20` / `Cepat 0,24` / `Kuat 0,20 · 35% infill`); 4 nozzle P1s tetap siap di dashboard `/admin/printers` |
| Pengiriman | Dari Tuban, Jawa Timur, via **J&T Express** (`RajaOngkir Komerce v1`); tanpa pickup lokal |
| Bentuk usaha & payment gateway | UMKM Usaha Mikro · **Duitku** (QRIS Usaha Mikro 0% ≤ Rp500.000, VA, e-wallet) |
| Email notifikasi | **Zoho Mail SMTP** |
| Server | VPS Jakarta milik Saf (5 vCPU, 9 GB RAM, 50 GB NVMe, 5 TB/bulan); Taktils diprioritaskan di atas TQ-CMMS |
| Storage file | `fs` lokal saat development; **Cloudflare R2** (`s3` + bucket CORS, zero egress) saat live (menggantikan Dalang T4) |
| File digital | Mulai dijual di Fase 2 |
| Nylon | Ditunda |
| Identitas visual | Ditetapkan di M1 (`DESIGN.md` (root)) dari referensi createwithaihub.com, makerworld.com, printables.com/slice; mode terang saja. *Catatan riwayat: palet Solarpunk draf lama dibatalkan.* |
| Akun & checkout | Upload/quote/keranjang anonim; checkout wajib akun dengan email terverifikasi |
| Pembayaran | Duitku API langsung, HMAC-SHA256; biaya pembayaran lewat `paymentFeeReservePct` |
| Pembulatan harga | Ke atas ke kelipatan `roundingStepIdr` |
| Berat ongkir | `max(berat filamen + kemasan, P×L×T/6000)` |
| Pre-slice library | Kombinasi dikurasi: PLA semua preset + PETG Standar; prioritas di bawah upload |
| Workspace upload | Ala slicer tanpa toolpath (Fase 2); orientasi masuk cache key |
| Bahasa | Indonesia + Inggris (`next-intl`, `as-needed`) |
| ETA | Antrean ÷ jam operasional per hari, dengan `dailyOrderCap` |
| Refund & invoice | Refund manual; invoice/kwitansi PDF per pesanan lunas |
| Retensi & data | Upload tak dipesan 30 hari; file pesanan sampai diminta hapus; G-code 30 hari setelah Selesai; "Pesan lagi" dan hapus data mandiri |
| Analitik & operasi | Funnel dari event database; pino + uptime check; deploy GHCR → workflow manual via SSH; `softLaunch` dengan allowlist email |
| Admin | Produksi dan pesanan mobile-first; modul lain desktop-first |
| Toolchain | Node 26 LTS, TypeScript 7.0, Vitest 5, pnpm 12 (ADR 0005) |

### Status validasi teknis menjelang soft launch

Semua butir di bawah belum tercentang. Centang pada draf sebelumnya merujuk ke repo lama (`../plastix`), bukan ke `Plastix-v1`; hasilnya harus dibuktikan ulang di repo ini.

- [ ] Sandbox Bambu Studio CLI headless (`v02.09.02.62`) + analisis mesh Python terpasang dan lulus benchmark sampel (draf lama mencatat `0,09–1,79 detik`, peak RSS `99–159 MB`; ukur ulang).
- [ ] Aplikasi web, worker BullMQ, panel admin, sistem harga, keamanan sandbox, dan skrip migrasi `fs → Cloudflare R2` terbangun di `Plastix-v1`.
- [ ] Ekspor profil final dari Bambu Studio harian Saf (jika ingin menimpa profil stok) dan cetak uji fisik 3–5 model di Bambu Lab P1s untuk memenuhi gerbang kalibrasi nyata (berat ≤ 5%, waktu ≤ 15%); laporan kalibrasi harus gagal bila data cetak nyata tidak ada.
- [ ] Setup bucket **Cloudflare R2**, pasang `infra/r2/cors.json`, dan uji konektivitas/presigned URL serta migrasi aset awal.
- [ ] Isi kredensial produksi **Duitku**, **RajaOngkir (Komerce v1)**, **Zoho Mail SMTP**, serta tinjau parameter di `/admin/pricing` (`isConfigured = true`).
- [ ] Uji jalur muat filamen **TPU** di P1s fisik (AMS vs spool eksternal) dan siapkan foto hasil cetak nyata untuk katalog Library.

---

## 15. Roadmap & fase rilis

Proyek dibangun ulang di `Plastix-v1` per milestone M0–M10 (rincian dan urutan di `docs/plans/00-master-plan.md`). Sebelum menerima pesanan publik berbayar, proyek menyelesaikan gerbang kalibrasi fisik Bambu Lab P1s, konfigurasi layanan produksi, migrasi storage ke Cloudflare R2, dan soft launch terbatas lewat allowlist email (checklist soft launch disusun di milestone M10).

```mermaid
flowchart LR
    F0["Fase 0 · Fondasi & kalibrasi<br/>• Sandbox Bambu Studio + benchmark sampel<br/>• 3–5 uji cetak fisik P1s & profil final"]
    G1{{"Gerbang akurasi fisik<br/>berat ≤ 5%, waktu ≤ 15%"}}
    F1["Fase 1 · MVP & soft launch<br/>• Web upload/library, checkout, panel admin<br/>• Setup R2 + CORS, Duitku/RajaOngkir/Zoho live<br/>• Tinjau /admin/pricing & foto produk nyata"]
    G2{{"Gerbang operasional<br/>pesanan nyata lancar end-to-end"}}
    F2["Fase 2 · Penguatan<br/>Preview toolpath, STEP, auto-repair lanjutan<br/>Jual file digital Saf<br/>Diskon, voucher, B2B<br/>Notifikasi WhatsApp<br/>Kurasi dan ulasan"]
    F3["Fase 3 · Ekspansi layanan<br/>Kirim job langsung ke printer<br/>Request desain custom<br/>Material khusus<br/>Printer tambahan"]
    F0 --> G1 --> F1 --> G2 --> F2 --> F3
```

---

## Sumber

- [Bambu Lab — pengumuman P1s](https://blog.bambulab.com/the-icon-redefined-meet-the-P1s-a-completely-reengineered-version-of-the-ultra-productive-p1-series)
- [B&H — spesifikasi Bambu Lab P1s Combo](https://www.bhphotovideo.com/c/product/1940049-REG/bambu_lab_pf004_u_sa007_us1_P1s_combo.html)
- [Printago — referensi Bambu Studio CLI](https://printago.io/blog/bambu-studio-cli-reference)
- [OrcaSlicer Wiki — CLI Mode](https://www.orcaslicer.com/wiki/cli/cli_mode)
- [Bank Indonesia — MDR QRIS bagi Merchant: Kategorisasi dan Simulasi](https://www.bi.go.id/id/publikasi/ruang-media/cerita-bi/Pages/mdr-QRIS.aspx)
- [Duitku — Dokumentasi Payment Gateway](https://docs.duitku.com/)
- [RajaOngkir (Komerce) — Endpoint API](https://rajaongkir.com/docs/shipping-cost/getting_started/endpoint)
- [RajaOngkir (Komerce) — Ketersediaan kurir](https://rajaongkir.com/docs/shipping-cost/getting_started/courier_availability)
- [Cloudflare R2 — Dokumentasi & CORS](https://developers.cloudflare.com/r2/)
