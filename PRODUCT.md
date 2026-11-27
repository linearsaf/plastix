# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Ditetapkan Saf di PRD §11 dan `docs/plans/00-master-plan.md`: Next.js 16.4 (App Router, SSR katalog), React 19, Tailwind CSS v4, next-intl (ID + EN), Three.js / React Three Fiber untuk viewer 3D; monorepo pnpm + Turborepo. Mode terang saja di MVP.

## Users

- **Maker, engineer, mahasiswa teknik** — sudah punya file (STL/3MF/OBJ), datang lewat jalur upload. Butuh harga cepat, pilihan material (PETG, ABS, ASA, TPU) dan kualitas cetak (*layer height*, *infill*), serta toleransi dimensi yang jelas.
- **Pembeli umum dan pencari hadiah** — belum punya desain, datang lewat jalur library. Butuh foto hasil cetak nyata, harga jelas, pilihan warna; umumnya PLA.
- **UMKM dan bisnis** — upload atau library dalam jumlah banyak. Butuh harga per kuantitas, jadwal produksi, invoice.
- **Saf dan operator (internal)** — panel admin; sering di samping printer memakai HP untuk menandai mulai/selesai/gagal dan mencatat berat & waktu aktual.

Jalur upload dan jalur library berbobot setara.

## Product Purpose

Plastix (`plastix.id`) adalah toko jasa cetak 3D FDM milik Saf (LinearSAF), usaha mikro di Tuban, Jawa Timur. Pelanggan mengunggah file dan langsung mendapat harga dari hasil slicing sungguhan, atau memilih model dari library siap cetak, lalu membayar dan melacak pesanan tanpa chat manual. Berhasil bila harga estimasi akurat (berat ≤ 5 %, waktu ≤ 15 % dari aktual) dan pesanan nyata berjalan lancar dari upload sampai resi.

## Positioning

**Harga instan dari slicing nyata.** Setiap file di-slice oleh Bambu Studio dengan profil printer, material, dan proses yang sama persis dengan yang dipakai saat produksi; harga dihitung dari berat filamen dan waktu mesin hasil slicing itu, bukan dari tebakan volume atau balasan chat. Jasa cetak lain umumnya memberi harga lewat chat setelah slicing manual.

## Operating Context

- Satu printer Bambu Lab P1s (build volume 256 × 256 × 256 mm, nozzle standar 0,4 mm) di Tuban; satu printer berarti antrean nyata dan estimasi tanggal kirim harus terbuka.
- Pengiriman hanya J&T Express dari Tuban (tanpa pickup lokal); pembayaran Duitku (QRIS, VA, e-wallet) dengan batas bayar 24 jam.
- Pelanggan kebanyakan memakai HP; antarmuka mobile-first.
- Server di VPS Jakarta milik Saf; file pelanggan disimpan privat (UU PDP).
- Alur pengguna utama mengikuti PRD §4 (upload → asesmen → harga; library → konfigurasi; keranjang campuran → bayar → produksi → kirim) dan tidak diubah oleh desain.

## Capabilities and Constraints

- MVP: workspace upload ala slicer (build plate P1S, auto-orient, letakkan di sisi/putar 90°/skala, 6 pemeriksaan otomatis, progres slicing real-time) **tanpa** preview toolpath (Fase 2); library dengan kategori 2 level, filter, sort, pencarian toleran salah ketik; keranjang campuran; checkout wajib akun; ongkir J&T otomatis; estimasi tanggal kirim; invoice PDF; panel admin produksi.
- Preset kualitas: Detail 0,12 mm · Standar 0,20 mm (default) · Cepat 0,24 mm · Kuat 0,20 mm + 35 % infill, semua nozzle 0,4 mm. Material: PLA, PETG, ABS, ASA, TPU (Nylon ditunda); material dan warna dipilih terpisah. Multi-warna lewat AMS maksimal 4 slot, hanya PLA dan PETG.
- Upload: STL, 3MF, OBJ; maks. 100 MB per file, 10 file per unggahan; satuan dianggap mm.
- Bahasa: Indonesia + Inggris (UI, kebijakan, email); konten katalog EN opsional dengan fallback ID.
- Hanya FDM. Tidak ada klaim food-safe. Tidak menerima senjata/komponennya atau barang ilegal. Library hanya desain Saf + CC0/CC BY dengan atribusi; tanpa fan art, karakter, atau merek pihak lain.
- MDR QRIS tidak boleh dibebankan ke pelanggan; tidak ada biaya tambahan per metode bayar.
- Istilah: *layer height* (tinggi layer), *infill*, preset, quote, slicing, build plate.

## Brand Commitments

- Nama **Plastix**, domain `plastix.id`.
- Nada: menyapa dengan **"kamu"**, santai tapi teliti — akrab seperti bengkel langganan, sementara angka, satuan, dan istilah teknis selalu presisi.
- **Arah UI dipatok Saf (26 Nov 2026): bahasa desain createwithaihub.com** — "arah ui bisa kesini: https://createwithaihub.com/", setelah menolak semua arah hasil roll. Yang diikuti: kanvas kertas hangat terang, tinta hampir hitam dengan satu aksen, garis hairline dan grid sel tanpa celah, radius kecil dan kontrol bersudut tegas, shadow hanya saat hover, tile kategori berwarna dengan kilap, heading grotesk melebar, sidebar kategori + topbar sticky, pencarian Ctrl+K, dan micro-motion taktil (sapuan cahaya di tombol, kartu terangkat, scroll reveal, rail yang bisa di-drag) — semuanya menghormati reduced-motion. Plastix tidak menyalin wordmark, warna aksen, font, maupun konten situs itu; craft-nya yang jadi patokan.
- **Palet dipatok Saf (26 Nov 2026)**, dengan perannya:
  - Aksen utama — Electric Chartreuse `#C4F000`: wordmark, penanda, sorotan teks kinetik.
  - Dasar gelap — Deep Forest Green `#13382C`: latar gelap utama, border, grafis kontras rendah.
  - Pop sekunder — Cobalt `#0055FF`: strip banner, grafis motion, elemen UI.
  - Aksen hangat — Coral `#F26A5A`: blok latar sekunder, kontras terhadap hijau.
  - Netral tanah — Plum/Espresso `#3B232E`: nada gelap hangat untuk title card dan transisi.
  - Netral terang — Warm Off-White `#E6E6E2`: latar tipografi editorial dan diagram.
- Referensi pola lain: makerworld.com untuk listing library (panel filter + tombol sort); printables.com/slice untuk fitur workspace upload.
- Eksekusi Solarpunk dari percobaan sebelumnya (radius 0, tanpa shadow, border 1,5 px, tata letak lama) ditolak Saf; warnanya kembali sebagai palet yang dipatok di atas.

## Evidence on Hand

- **Belum ada**: logo/wordmark, foto hasil cetak nyata, desain 3D milik Saf yang siap jual, testimoni/ulasan/jumlah pesanan. Jangan mengarang satu pun; gunakan placeholder yang jelas berlabel dan daftar penggantinya untuk Saf.
- Model uji (bukan produk katalog) di `../plastix/samples/`: `bracket-l-teknik.stl`, `gantungan-kunci-plastix.stl`, `kotak-tutup-2-bagian.3mf`, `pot-heksagonal.stl`, `stand-hp-meja.stl` — boleh dipakai sebagai data demo berlabel sintetis.
- Harga, ongkir, dan estimasi waktu belum dikalibrasi; angka di desain adalah contoh berlabel, bukan klaim.

## Product Principles

1. **Angka dulu.** Harga, berat, waktu cetak, dan ukuran berasal dari slicing nyata dan ditampilkan apa adanya, dengan satuan yang jelas.
2. **Tanpa chat.** Setiap langkah, dari upload sampai lacak resi, bisa diselesaikan sendiri di website.
3. **Jujur soal kapasitas.** Satu printer: antrean, estimasi kirim, dan status ditampilkan terbuka, bukan dijanjikan.
4. **Hak cipta bersih.** Hanya model yang lisensinya mengizinkan penjualan hasil cetak, dengan atribusi tampil.
5. **File pelanggan privat.** File unggahan hanya bisa diakses pemiliknya dan admin.

## Accessibility & Inclusion

- Mobile-first dan diuji di HP fisik; target sentuh nyaman untuk operator di samping printer.
- Semua motion menghormati `prefers-reduced-motion`.
