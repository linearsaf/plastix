# Beranda `/` — brief desain

Target: `apps/web/src/app/[locale]/page.tsx`.

## Scope & mode

Beranda Plastix (`/`, ID; `/en` EN). Mode: **Persuade**. Surface pertama tempat visual world Plastix dibangun (M1); listing library (M7) dan workspace upload (M6) mewarisi world ini.

## Audience, job, action, proof, constraints

- Pengunjung baru dari HP atau laptop: maker/engineer yang punya file, pencari hadiah tanpa file, UMKM.
- Aksi utama dalam beberapa detik pertama: **upload file dan lihat harga**; library adalah jalur kedua yang jelas.
- Bukti: harga dari slicing sungguhan (Bambu Studio, profil P1S yang sama dengan produksi) — ditunjukkan, bukan diklaim. Semua angka di M1 adalah contoh berlabel; harga nyata tersambung di M4/M6.
- Terasa salah bila: seperti template toko online, terlalu mainan untuk engineer, atau terlalu teknis untuk pencari hadiah.
- Tidak ada logo, foto produk, atau bukti sosial nyata: placeholder berlabel, tanpa klaim karangan.

## Chosen direction & memorable moment

Struktur **Pelat Cetak** (dipilih Saf dari tiga struktur yang di-roll) di dalam world `DESIGN.md`. Momen yang diingat: file dijatuhkan ke pelat P1S, model mendarat, garis ukur Glacier menggambar diri, dan harga muncul dari slicing.

## Direction contract

THESIS: Beranda adalah slicer yang sudah menyala — pelat P1S menunggu file dan harganya keluar di panel samping, seperti meja kerja printer. Menolak hero toko online (headline + tombol + grid produk) dan hero split copy/gambar produk: pelat adalah alat kerja, bukan ilustrasi.

OWN-WORLD: mengikuti `DESIGN.md` (Clean Industrial-Tech 60-30-10): kanvas Polar White `paper`/`raised`, panel konfigurator Glacier Blue (`surface-glacier`, teks `glacier-ink`), Racing Red hanya untuk logo, aksen `pelat P1S.`, CTA primer, dan badge keranjang; stage Light Studio / Cool Dark dengan pelat Carbon-Slate PEI dan garis ukur Glacier; squircle konsentris `.sq-*`. Archivo (display melebar 120 %, 800) dan Fragment Mono untuk setiap angka dan satuan. Palet draf lama (forest/plum/chartreuse/cobalt/coral) sudah dibatalkan.

STORY: Pengunjung paham bahwa harga Plastix berasal dari slicing nyata, percaya karena berat, waktu, dan ukuran file mereka sendiri muncul dalam hitungan detik, lalu menjatuhkan file ke pelat (atau "Coba file contoh"), memilih material dan preset, dan melanjutkan ke pemesanan; yang belum punya file menuju library lewat band kategori.

FIRST VIEWPORT: Desktop 1440×900 — topbar 60 px (mark + "Plastix", pencarian Ctrl K, Library, Lacak pesanan, Masuk, Keranjang). Kiri 500 px: headline "Taruh modelmu di pelat P1S." dengan "pelat P1S." bersorot chartreuse, lede, panel forest (swatch material, segmented preset Detail/Standar/Cepat/Kuat, sel berat · waktu · harga, progres cobalt, tombol "Pilih file"). Kanan ±800×690: panggung plum dengan pelat 3D P1S 256×256 + margin 6 mm, model contoh duduk di pelat dengan garis ukur, label printer, petunjuk drop, enam pemeriksaan di dasar. Bawah 96 px: "Belum punya file?" + tile kategori + "Buka library". Aksi utama: "Pilih file" dan seluruh panggung sebagai drop target. HP 390: headline → panggung persegi → panel → band.

FORM: Pelat Cetak — struktur #4 dari tujuh kandidat, dipilih Saf; arah UI dari https://createwithaihub.com/ + palet Saf. Interaksi khas: file jatuh ke pelat → model mendarat singkat → garis ukur menggambar diri → angka menghitung naik saat progres cobalt berjalan, satu momen terorkestrasi. Grammar motion: satu kurva ease-out eksponensial; sapuan cahaya pada tombol, outline aksen pada sel saat hover, putaran pelan pelat saat idle, reveal saat scroll — semuanya berhenti pada reduced-motion.

## Locked composition

Sketsa yang dipilih: `docs/design/m1-beranda-pelat-cetak.html` (build mencocokkan komposisi ini, finish review mengauditnya).

## Ronde komposisi Desember 2026 (audit UI/UX, keputusan Saf 30 Nov 2026)

Sumber: `docs/audits/2026-12-ui-ux-home-library-produk.md` (HM-03, HM-08, keputusan #5–#8). Dipilih Saf lewat dialog pilihan:

- **Urutan (HP 390 dan desktop):** headline + dua pintu → workbench (stage + konfigurator) → model library unggulan → cara kerja 4 langkah → material & kualitas → FAQ ringkas → footer. Desktop memakai urutan yang sama; material dan FAQ boleh berdampingan dua kolom.
- **Dua pintu:** dua tile `.sq-tile` setara berdampingan tepat di bawah lede, ikon + satu baris: "Punya file? Unggah" (memicu pemilih file workbench yang sama) dan "Belum punya? Buka library" (`/library`). Keduanya bukan Racing Red; CTA merah tetap "Pilih file" di panel. Band kategori lama digantikan oleh pintu library + section library unggulan.
- **Library unggulan:** 6–8 kartu katalog terbit (`LibraryCard`) dengan harga pre-slice nyata; rel geser di HP, grid di desktop; "Lihat semua" ke `/library`; section disembunyikan bila katalog kosong. Gambar: foto cetak, atau render GLB berlabel "Render" (keputusan #7) sampai foto ada.
- **Cara kerja:** `<ol>` 4 langkah — (1) Unggah STL/3MF/OBJ (maks. 100 MB, 10 file) atau pilih dari library; harga keluar dari slicing nyata setelah 6 pemeriksaan otomatis; (2) Bayar lewat Duitku: QRIS, VA, e-wallet (checkout perlu akun); (3) Dicetak di Bambu Lab P1S; (4) Dikirim J&T, resi dan status bisa dilacak. Tautan ke `/cara-kerja`.
- **Material & kualitas:** tabel ringkas material × multi-warna AMS: PLA, PETG (AMS maks. 4 slot), ABS, ASA, TPU 95A (satu warna); kolom "cocok untuk" hanya diisi bila Saf memberi teks. Baris chip preset: Detail 0,12 mm · Standar 0,20 mm (default) · Cepat 0,24 mm · Kuat 0,20 mm/35 %; nozzle 0,4 mm.
- **FAQ ringkas:** `<details>` dengan target 44 px, hanya fakta yang tertulis: format & batas file; file meragukan masuk review manual, file yang pasti tidak bisa dicetak ditolak dengan alasan; metode bayar; pengiriman J&T + resi; refund diproses manual; produk FDM tidak diklaim food-safe. Tautan ke `/kebijakan`.

### Butuh dari Saf (jangan dikarang)

- Kegunaan singkat tiap material (kolom "cocok untuk").
- Toleransi dimensi, aturan cetak ulang, dan rincian refund (halaman `/kebijakan` masih placeholder).
- Foto hasil cetak nyata 2–3 per item katalog.

## Revisi hero untuk pengguna awam (keputusan Saf, 30 Nov 2026)

Progressive disclosure: bahasa manfaat di permukaan, jargon teknis di lapisan kedua.

- Eyebrow `Cetak 3D presisi · Bambu Lab P1S`; H1 `Unggah desain 3D, cek harga instan.` (aksen Racing Red pada frasa akhir); lede tentang harga otomatis tanpa menunggu admin.
- Dua tile "dua pintu" dihapus. Kolom kiri: hero → panel (material + satu baris penjelasan material aktif, kualitas dengan tag "Rekomendasi" di Standar, berat · waktu · harga) → satu CTA merah `Unggah File 3D` → tautan sekunder `Belum punya file 3D? Jelajahi katalog siap cetak →` yang menggulir ke "Model siap cetak" (ke `/library` bila section itu tidak ada). File pengunggah tetap diteruskan ke `/unggah`, tempat harga nyata dan "Tambah ke keranjang" berada.
- Stage default Cool Dark; tombol "Pilih file" di HUD stage beranda dihapus (drop ke pelat tetap bisa, dengan petunjuk teks); saklar Light/Dark kembali ke ukuran ringkas.
- Enam pemeriksaan diringkas menjadi satu ringkasan yang bisa dibuka ("Siap cetak · 6 pemeriksaan lolos"); daftar terbuka otomatis bila ada yang gagal, lengkap dengan saran perbaikan berbahasa awam.
- "Cara kerja" diringkas: Unggah atau pilih → Cek harga → Bayar → Dicetak & dikirim.

## Revisi hero "Idea to Tangible." (keputusan Saf, 30 Nov 2026)

- Font diganti: Space Grotesk (display & teks) dan JetBrains Mono (angka & label teknis).
- Eyebrow berupa pill ber-border dengan titik Racing Red: `HIGH-PRECISION 3D PRINT STUDIO`.
- H1 dua baris: `Idea to` / `Tangible.` (baris kedua Racing Red); lede tetap.

## Unresolved

- Harga, slicing, dan upload nyata tersambung di M4/M6; di M1 drop hanya pratinjau lokal + angka contoh berlabel.
- Teks EN (M5), foto produk nyata dan logo final (dari Saf).
- Komposisi HP diverifikasi saat build.
