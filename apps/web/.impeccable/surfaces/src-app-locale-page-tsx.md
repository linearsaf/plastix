---
version: 1
slug: "src-app-locale-page-tsx"
primary_target: "src/app/[locale]/page.tsx"
related_targets: []
---

# Beranda `/` — surface brief

## Scope & mode

Beranda Plastix (`/`, ID; `/en` EN). Mode: **Persuade**. Surface pertama tempat visual world Plastix dibangun (M1); listing library (M7) dan workspace upload (M6) mewarisi world ini.

## Audience, job, action, proof, constraints

- Pengunjung baru dari HP atau laptop: maker/engineer yang punya file, pencari hadiah tanpa file, UMKM.
- Aksi utama dalam beberapa detik pertama: **upload file dan lihat harga**; library adalah jalur kedua yang jelas.
- Bukti: harga dari slicing sungguhan (Bambu Studio, profil P1S yang sama dengan produksi) — ditunjukkan, bukan diklaim. Semua angka di M1 adalah contoh berlabel; harga nyata tersambung di M4/M6.
- Terasa salah bila: seperti template toko online, terlalu mainan untuk engineer, atau terlalu teknis untuk pencari hadiah.
- Tidak ada logo, foto produk, atau bukti sosial nyata: placeholder berlabel, tanpa klaim karangan.

## Chosen direction & memorable moment

Struktur **Pelat Cetak** (dipilih Saf dari tiga struktur yang di-roll) di dalam world yang dipatok Saf: bahasa desain createwithaihub.com + palet Saf (lihat PRODUCT.md › Brand Commitments). Momen yang diingat: file dijatuhkan ke pelat P1S, model mendarat, garis ukur chartreuse menggambar diri, dan harga muncul dari slicing.

## Direction contract

THESIS: Beranda adalah slicer yang sudah menyala — pelat P1S menunggu file dan harganya keluar di panel samping, seperti meja kerja printer. Menolak hero toko online (headline + tombol + grid produk) dan hero split copy/gambar produk: pelat adalah alat kerja, bukan ilustrasi.

OWN-WORLD: Kertas off-white #E6E6E2 dengan teks forest #13382C; panel konfigurasi forest; panggung pelat plum #3B232E; chartreuse #C4F000 untuk wordmark, sorotan headline, garis ukur, tombol utama; cobalt #0055FF untuk progres slicing, tautan, fokus, strip; coral #F26A5A untuk blok sekunder. Kontrol bersudut tegas, grid sel ber-hairline tanpa celah, tile squircle berkilap berwarna filamen, shadow hanya saat hover, sapuan cahaya di tombol. Archivo melebar (118–122 %, 800) untuk display dan Archivo 100 % untuk teks (satu keluarga), Fragment Mono untuk setiap angka dan satuan.

STORY: Pengunjung paham bahwa harga Plastix berasal dari slicing nyata, percaya karena berat, waktu, dan ukuran file mereka sendiri muncul dalam hitungan detik, lalu menjatuhkan file ke pelat (atau "Coba file contoh"), memilih material dan preset, dan melanjutkan ke pemesanan; yang belum punya file menuju library lewat band kategori.

FIRST VIEWPORT: Desktop 1440×900 — topbar 60 px (mark + "Plastix", pencarian Ctrl K, Library, Lacak pesanan, Masuk, Keranjang). Kiri 500 px: headline "Taruh modelmu di pelat P1S." dengan "pelat P1S." bersorot chartreuse, lede, panel forest (swatch material, segmented preset Detail/Standar/Cepat/Kuat, sel berat · waktu · harga, progres cobalt, tombol "Pilih file"). Kanan ±800×690: panggung plum dengan pelat 3D P1S 256×256 + margin 6 mm, model contoh duduk di pelat dengan garis ukur, label printer, petunjuk drop, enam pemeriksaan di dasar. Bawah 96 px: "Belum punya file?" + tile kategori + "Buka library". Aksi utama: "Pilih file" dan seluruh panggung sebagai drop target. HP 390: headline → panggung persegi → panel → band.

FORM: Pelat Cetak — struktur #4 dari tujuh kandidat struktur saya (dealt, dipilih Saf); world: seed: none (pinned) "arah ui bisa kesini: https://createwithaihub.com/" + palet Saf; ronde struktur seed:db500217ff87da71. Interaksi khas: file jatuh ke pelat → model mendarat singkat → garis ukur menggambar diri → angka menghitung naik saat progres cobalt berjalan, satu momen terorkestrasi. Grammar motion: satu kurva ease-out eksponensial; sapuan cahaya pada tombol, outline aksen pada sel saat hover, putaran pelan pelat saat idle, reveal saat scroll — semuanya berhenti pada reduced-motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Locked composition

Sketsa yang dipilih: `.impeccable/mocks/surface/c-pelat-cetak.html` (code-led; build mencocokkan komposisi ini, finish review mengauditnya).

## Unresolved

- Harga, slicing, dan upload nyata tersambung di M4/M6; di M1 drop hanya pratinjau lokal + angka contoh berlabel.
- Teks EN (M5), foto produk nyata dan logo final (dari Saf).
- Komposisi HP diverifikasi saat build.
