# Audit UI/UX: Home, Library 3D, Product Detail (mobile-first)

Tanggal: 30 November 2026 · Diaudit di branch `m10a/retensi-lacak`, yang kini sudah di-merge ke `main` lewat PR #19 · Status: **audit saja, belum ada perubahan kode**.

## Ringkasan

Home sudah paling matang: stage 3D memakai R3F dengan `touch-action: pan-y`, frameloop berhenti saat di luar layar atau reduced-motion, dan tidak ada overflow di 360 px. Library dan Product Detail tertinggal dari sistem M1. Komponennya ditulis ulang di luar primitif `components/ui` (segmented, swatch, chip), radius squircle-nya melenceng, dan ada empat masalah yang langsung terasa di HP:

1. **Galeri belum berbentuk slide.** Product Detail memakai dua tab ("Foto" | "Pratinjau 3D"). Urutan yang diharapkan (foto utama → 3D → 2–3 foto pendukung) belum ada, begitu juga swipe, prev/next, indikator, dan navigasi panah.
2. **Viewer 3D menahan scroll di HP.** Canvas 356 × 267 px memakai `touch-action: none` (bawaan OrbitControls). Jari yang mendarat di viewer tidak bisa menggulir halaman.
3. **Ganti warna membangun ulang WebGL.** Setiap klik swatch menghancurkan renderer, memuat ulang GLB, dan mereset sudut kamera.
4. **"Muat lebih banyak" merusak tombol Kembali.** Setelah memuat halaman 2, membuka produk, lalu menekan Kembali, item halaman 1 hilang.

Skor kesehatan (rubrik audit Impeccable):

| # | Dimensi | Skor | Temuan kunci |
|---|---|---|---|
| 1 | Aksesibilitas | 2/4 | Ring fokus `#84B5D4` hanya ±2:1 terhadap latar; banyak target < 44 px; tombol jumlah berlabel "-" / "+" |
| 2 | Performa | 2/4 | Viewer membangun ulang WebGL setiap ganti warna dan merender terus walau diam; foto tanpa `srcset`/`fetchpriority` |
| 3 | Theming | 3/4 | Token dipakai, tetapi Racing Red bocor ke link/hover dan `data-squircle` tidak cocok dengan kelas `sq-*` di Library/Produk |
| 4 | Responsif | 2/4 | Tidak ada overflow di 360/390. Masalahnya gesture viewer, bottom sheet 3,4 layar, dan CTA produk 2 layar di bawah |
| 5 | Integritas implementasi | 2/4 | Viewer katalog adalah implementasi three.js kedua yang terpisah dari stage R3F. Library tidak memakai `ui/segmented`, `ui/swatch-group`, `ui/chip` |
| | **Total** | **11/20** | **Cukup: butuh kerja yang berarti** |

Jumlah temuan: **Kritis 4 · Penting 28 · Minor 16** (termasuk HM-08 dari catatan Saf; ditambah 1 catatan positif).

### Cara audit dan batasnya

- Stack lokal: `pnpm infra:up`, `db:migrate`, `db:seed`, worker aktif. Dev server `next dev` port 3000 sudah berjalan, jadi dipakai langsung.
- Browser bawaan dengan emulasi viewport 390 × 844, 360 × 780, dan 1440 × 900. Pengukuran dilakukan dengan `read_page`, skrip ukuran elemen di console, PerformanceObserver (layout-shift, LCP, longtask), dan network log. Detektor `impeccable detect --viewport 390x844` dijalankan pada ketiga URL.
- Data katalog seed hanya 2 item: `stand-hp-meja-p1s` (1 foto, tanpa GLB pratinjau) dan `kotak-tutup-2-bagian` (1 foto, ada GLB). Viewer 3D diuji pada item kedua.
- **Belum teruji di perangkat nyata.** Gesture sentuh tidak disintesis: konflik scroll disimpulkan dari `touch-action` yang terukur. Sticky hover, zoom input iOS, dan safe area juga butuh HP fisik. Angka LCP diambil dari mode dev dan tidak mewakili produksi.
- Tidak ada error console dan tidak ada request gagal di ketiga halaman.

Severity: **Kritis** = memblokir tugas atau merusak alur. **Penting** = menyulitkan, melanggar WCAG AA, atau melanggar `DESIGN.md`. **Minor** = poles.

---

## Bagian khusus 1: Galeri dan viewer 3D

### Urutan galeri: implementasi sekarang vs harapan

| Slide | Harapan | Sekarang |
|---|---|---|
| 1 | Gambar utama produk | Tab "Foto" (default bila ada foto): foto aktif 4:3 |
| 2 | Viewer 3D | Tab terpisah "Pratinjau 3D"; viewer di-mount ulang setiap tab dibuka |
| 3–5 | 2–3 gambar pendukung | Thumbnail 64 px di bawah foto utama, hanya muncul bila foto > 1 |

**Selisih:** bentuknya bukan slide. Viewer tidak berada di urutan kedua, dan foto pendukung tidak bisa digeser. **Gap data:** kedua item seed hanya punya 1 foto, dan foto `stand-hp.png` adalah PNG 1 × 1 px berwarna hijau polos. `stand-hp-meja-p1s` juga tidak punya `preview_storage_key`. Data tidak dikarang. Saf perlu menyiapkan 2–3 foto cetak nyata per item (sejalan dengan butir PRD §13 tentang foto hasil cetak) dan menjalankan pembuatan mesh pratinjau.

### Temuan galeri dan viewer

| ID | Viewport | Elemen | Masalah | Bukti | Severity | Rekomendasi |
|---|---|---|---|---|---|---|
| PD-01 | 390, 360, 1440 | Galeri | Tab Foto/3D, bukan slide. Tidak ada swipe, prev/next, dot/indikator, atau panah keyboard. Thumbnail tanpa `aria-pressed`/`aria-current` | `product-detail.tsx:52-130` | Kritis | Satu track `scroll-snap-type: x mandatory` dengan urutan foto utama → 3D → pendukung, tombol prev/next ≥ 44 px, dot/thumbnail sebagai indikator `aria-current`, panah kiri/kanan saat galeri fokus, dan `aria-roledescription="carousel"` |
| PD-02 | 390, 360 | Canvas viewer | `touch-action: none` di area 356 × 267 px: scroll vertikal halaman tertahan, dan nanti bentrok dengan swipe galeri | `getComputedStyle(canvas).touchAction === "none"`, `catalog-viewer.tsx:115` (stage Home memakai `pan-y`, `plate-scene.tsx:77`) | Kritis | Viewer di HP butuh mode "ketuk untuk memutar" atau aturan gesture lain (lihat pertanyaan keputusan). Minimal `touch-action: pan-y` di luar mode interaksi |
| PD-03 | semua | Viewer, swatch warna, toggle Light/Dark | `useEffect` bergantung pada `[previewUrl, stageMode, colorHex]`, sehingga ganti warna atau mode membuang renderer, membuat canvas baru, memuat ulang GLB, dan mereset kamera. Efek recolor di baris 49–62 jadi sia-sia | Terverifikasi: canvas lama ≠ canvas baru dan request `…_p1.glb` muncul lagi setelah klik "Putih". `catalog-viewer.tsx:197` | Kritis | Inisialisasi sekali per `previewUrl`. Warna dan mode hanya mengubah material/background. Kamera dipertahankan |
| PD-04 | semua | Render loop | `requestAnimationFrame` berjalan terus walau model diam atau di luar layar, sehingga baterai HP terkuras. Terukur ±32 fps idle di pane yang di-throttle | `catalog-viewer.tsx:176-182` | Penting | Render saat ada perubahan (event `change` OrbitControls + damping) dan pause lewat IntersectionObserver/`visibilitychange`, seperti `sceneMotion` di Home |
| PD-05 | semua | Fallback | WebGL gagal dan GLB belum ada memakai pesan yang sama: "Pratinjau 3D GLB sedang disiapkan oleh worker." Pesannya menyesatkan bagi pembeli dan memakai jargon internal. Tidak ada fallback 2D | `catalog-viewer.tsx:65,249`, `messages/id.json:639`. PRD §11 meminta fallback skematis 2D | Penting | Bedakan dua keadaan. Fallback 2D: foto utama atau `plate-fallback` SVG. Copy untuk pembeli, misalnya "Pratinjau 3D belum tersedia" |
| PD-06 | 390, 1440 | Loading viewer | Hanya spinner di atas `bg-paper/70`, tanpa progres (`onProgress` = `undefined`) dan tanpa skeleton. `dynamic()` tanpa `loading` membuat galeri sempat kolaps ke tinggi 0 saat tab 3D dibuka: konten di bawahnya melompat ±223 px lalu kembali | Layout-shift tercatat 0,222 dua kali (terjadi dengan input, jadi tidak dihitung CLS tetapi terlihat). `product-detail.tsx:13` | Penting | Placeholder 4:3 bergaya stage sebagai `loading`, bar progres berbasis `onProgress` (pola `stage-scan` di Home), dan `aria-busy` |
| PD-07 | semua | Tampilan viewer | `scene.background` opak sehingga gradien `.stage-light/.stage-dark` tidak pernah terlihat. Pelat abu muda dengan grid berbeda total dari pelat Carbon-Slate PEI + overlay CAD di Home. Model hijau tua tampak hampir hitam di bawah ACES. Model 2 bagian tampil kecil | `catalog-viewer.tsx:80,102-113`, `DESIGN.md` §3D Build Plate (`alpha: true`) | Penting | Pakai ulang komponen stage R3F (`PlateScene`/`StageFrame`) dalam mode read-only |
| PD-08 | 390 | Toggle Light/Dark viewer | Tombol `px-2 py-0.5` teks 11 px (±40 × 20 px), persegi tanpa `.sq-mark` | `catalog-viewer.tsx:224-239` | Penting | Pakai switcher stage Home (`.sq-mark`, ≥ 44 px area sentuh), atau hapus di halaman produk |
| PD-09 | 390, 1440 | Foto utama dan thumbnail | `<img>` tanpa `width/height`, `sizes/srcset`, dan `fetchpriority`. Thumbnail 64 px memuat file ukuran penuh. Bagus: viewer baru dimuat saat tab 3D dibuka, jadi tidak memblokir LCP | `product-detail.tsx:90,118`. LCP mobile = teks deskripsi karena foto seed 1 × 1 | Penting | Varian ukuran dari route media (`?w=`) + `srcset`. Slide 1 `fetchpriority="high"`, slide lain `loading="lazy"`. Viewer di-mount saat slide 2 mendekat |
| PD-10 | semua | Alt thumbnail | Alt "Judul 1", "Judul 2" tidak menjelaskan isi foto | `product-detail.tsx:120` | Minor | Simpan caption per foto di katalog, atau `alt=""` pada thumbnail yang duplikat dengan slide |

---

## Bagian khusus 2: Tombol, kontrol, dan state

### Target sentuh di 390 px (terukur, < 44 × 44)

| Halaman | Elemen | Ukuran |
|---|---|---|
| Semua (header) | Cari, Menu, Keranjang | 40 × 40 |
| Semua (footer) | Kebijakan toko / Cara kerja / Lacak pesanan; ID/EN | 16 px tinggi; 32 × 40 |
| Home | Light/Dark stage; Pilih file (stage); swatch slot | 45 × 25; 97 × 36; 36 × 36 |
| Library | Sort segmented; tombol tutup sheet; baris kategori/subkategori; chip material/ukuran; select | 32 px; 32 × 32; 33/27 px; 28 px; 36 px |
| Produk | Kembali ke Library; tab Foto/3D; badge kategori; material; swatch; jumlah ± | 159 × 19; 32 px; 24 px; 36 px; 36 × 36; 36 × 36 |

`DESIGN.md` menetapkan token `touch: 44px`. Hampir semua kontrol Library/Produk melanggarnya.

### Temuan tombol dan state

| ID | Halaman | Viewport | Elemen | Masalah | Bukti | Severity | Rekomendasi |
|---|---|---|---|---|---|---|---|
| GL-01 | Semua | semua | `:focus-visible` | Ring `2px #84B5D4` kontras ±2,0:1 di `paper`, ±2,2:1 di `raised`, dan hampir hilang di panel Glacier. Gagal WCAG 1.4.11 (3:1) | `globals.css:92-95`, screenshot fokus Keranjang | Penting | Ring dua lapis (`outline: 2px solid var(--color-ink)` + `box-shadow` glacier), atau token fokus baru ≥ 3:1. Tambah pasangan kontras ke `contrast.test.ts` |
| GL-02 | Semua | 390 | Target sentuh (tabel di atas) | Banyak kontrol < 44 px | Skrip ukur | Penting | Naikkan `h-11`/`size-11`, atau perluas area sentuh dengan pseudo-element tanpa mengubah ukuran visual |
| PD-11 | Produk | 390, 1440 | Harga dan CTA | 390: "Tambah ke keranjang" baru muncul di y = 1688 dari 2073 (±2 layar). 1440 × 900: CTA di y = 911 (tepat di bawah fold) dan H1 di y = 815 | Skrip ukur | Penting | HP: bar bawah sticky (harga + CTA, `env(safe-area-inset-bottom)`). Desktop: judul dan harga ringkas di kolom kanan, di atas konfigurator |
| PD-12 | Produk vs Library | semua | Harga awal | Kartu menampilkan "Mulai Rp 31.900", tetapi produk membuka preset pertama (Detail) seharga Rp 46.800 (stand HP). Harga tampak melompat | `product-configurator.tsx:41-43` | Penting | Default ke kombinasi termurah atau Standar (lihat pertanyaan keputusan) |
| PD-13 | Produk | semua | Tombol jumlah | `aria-label="-"`/`"+"`; nilai jumlah tidak diumumkan; tidak bisa diketik | `product-configurator.tsx:313-333` | Penting | Label "Kurangi jumlah"/"Tambah jumlah", `<output aria-live="polite">` atau input numerik `inputmode="numeric"` 16 px |
| PD-14 | Produk | semua | Material, preset, warna | Tombol `aria-pressed` lepas, tanpa roving tabindex/radiogroup, tidak memakai `ui/segmented` dan `ui/swatch-group`. Swatch memakai `.sq-badge` (8 px), padahal seharusnya `.sq-swatch` (7 px) | `product-configurator.tsx:213-301` | Penting | Pakai primitif M1 yang sudah teruji (`segmented.tsx`, `swatch-group.tsx`) |
| PD-15 | Produk | semua | Label preset | "Kuat 0.2 mm" dan "Standar 0.2 mm" tampak identik (Home menampilkan "Kuat 35 %"). Desimal "0.12" di Produk vs "0,12" di Home. Tiga preset dalam grid 2 kolom menyisakan satu yatim | Screenshot 360 | Minor | Tampilkan pembeda (infill/dinding), format angka `id-ID`, grid 3 kolom atau segmented |
| PD-16 | Produk | semua | Status "Ditambahkan" | Tidak ada transisi. Link "Lihat keranjang" memakai Racing Red. Kotak status persegi tanpa squircle. Badge Keranjang di header berubah tanpa umpan balik | `product-configurator.tsx:406-421` | Minor | Status `.sq-control`, link netral (ink + garis bawah glacier), denyut singkat pada badge keranjang (dimatikan untuk reduced-motion) |
| LB-01 | Library | 390, 1440 | Pencarian | Input 14 px (iOS akan zoom saat fokus). `focus:outline-none` hanya mengganti border 1 px. Placeholder `#8FA3B0` 2,6:1 dan terpotong ("…gantu") | Detektor, `library-browser.tsx:113-119` | Penting | Font 16 px, pakai `ui/search-field` (ring fokus standar), placeholder pendek ("Cari model…") dengan `ink-soft`, `enterkeyhint="search"` |
| LB-02 | Library | semua | Sort segmented | `fieldset` + `aria-pressed`, tinggi 32 px, wrap di layar sempit, tanpa roving tabindex (`DESIGN.md` meminta radiogroup) | `library-sort.tsx` | Penting | `ui/segmented`, scroll horizontal di HP bila perlu |
| LB-03 | Library | semua | State memuat | Grid diganti satu kotak spinner "Memuat model..." (copy milik "muat lebih"), jadi konten hilang dan tinggi halaman melompat. Jumlah hasil tidak diumumkan ke pembaca layar | `library-browser.tsx:164-168` | Penting | Pertahankan grid lama dengan opacity turun + `aria-busy`, skeleton kartu saat kosong, `aria-live` pada "N model ditemukan" |
| LB-04 | Library | semua | Kartu | Tanpa umpan balik tekan (`:active`) di sentuh. Judul hover berubah Racing Red. Chip material persegi. Badge "Harga sementara" 10,5 px (di bawah 11 px). Gambar kartu pertama `loading="lazy"` padahal di atas fold | `library-card.tsx:26,82,89,69,34` | Minor | `active:scale-[0.98]`, hover judul tetap ink (garis bawah glacier), `.sq-badge` pada chip, 11 px, kartu 1–2 `loading="eager"` |
| LB-05 | Library | semua | "Hapus filter" | Teks Racing Red | `library-filters.tsx:60` | Minor | Gaya link netral |
| HM-01 | Home | 390 | Stage: Light/Dark, Pilih file | 45 × 25 dan 97 × 36 | Skrip ukur | Penting | Termasuk GL-02 |
| HM-02 | Home | 390, 1440 | Teks merah stage | "256 × 256 mm" `#e52f52` di atas stage 3,7:1. Teks `#4c5d69` di atas Glacier 3,5:1 | Detektor | Penting | Teks ukuran pakai ink. Racing hanya untuk aksen H1 sesuai `DESIGN.md`. Label di Glacier pakai `glacier-ink` |

---

## Bagian khusus 3: Animasi dan motion

| ID | Halaman | Viewport | Elemen | Masalah | Bukti | Severity | Rekomendasi |
|---|---|---|---|---|---|---|---|
| MO-01 | Library | 390 | Bottom sheet filter | Tanpa transisi masuk/keluar, radius 0 (tanpa squircle atas), tanpa handle, `max-h-[85vh]` (bukan `dvh`), tanpa padding safe-area, tap backdrop tidak menutup (`closedby` tidak diset) | `library-browser.tsx:215-229`, computed: `transition 0s`, `border-radius 0px` | Penting | `<dialog closedby="any">` + `@starting-style` translateY(100%) → 0, sekitar 300 ms `--ease-out`, keluar lebih cepat. `.sq-dialog` di sudut atas, `max-height: 85dvh`, `padding-bottom: calc(20px + env(safe-area-inset-bottom))` |
| MO-02 | Produk | semua | Pindah slide/tab | Pergantian instan dengan lompatan tinggi (PD-06). Belum ada transisi slide | Layout-shift 0,222 | Penting | Scroll-snap native (fisika browser, bisa diinterupsi), tanpa animasi JS. Reduced-motion: `scroll-behavior: auto` |
| MO-03 | Produk | semua | Klik warna beruntun | Setiap klik membangun ulang WebGL, sehingga kedip dan jank saat klik cepat (tidak bisa diinterupsi dengan mulus) | PD-03 | Penting | Selesai bersama PD-03. Recolor bisa di-tween 150 ms bila diinginkan |
| MO-04 | Semua | semua | `prefers-reduced-motion` | Pemutus global `0.01ms !important` juga mematikan umpan balik warna/opacity, dan spinner `animate-spin` membeku sehingga terlihat macet. Stage Home menghormati reduced-motion (bagus). Viewer katalog tidak punya autorotate, jadi aman | `globals.css:287-306` | Minor | Di blok reduced-motion, biarkan transisi `opacity`/`color` pendek, ganti spinner dengan indikator berdenyut opacity atau teks |
| MO-05 | Semua | 390 | Hover di layar sentuh | Hover Tailwind v4 sudah tergating `(hover: hover)` (bagus). `.sweep` memakai `(hover: hover)` tanpa `(pointer: fine)` | `globals.css:231` | Minor | Tambah `and (pointer: fine)` |
| MO-06 | Semua | semua | Umpan balik tekan | `Button` punya `active:scale-[0.98]` (bagus). Kartu, chip kategori, segmented Library, tab galeri, dan swatch tidak punya state `:active` | Kelas komponen | Minor | `active:scale-[0.97]` 100–160 ms pada elemen yang bisa ditekan |
| MO-07 | Home | 390, 1440 | Reveal band kategori | 600 ms + blur 4 px: konsisten dengan token, reduced-motion aman, konten tidak disembunyikan saat SSR | `reveal.tsx` | — (positif) | Pertahankan |

Durasi dan easing di kode yang memakai token sudah konsisten (`--ease-out` tunggal, 150/260/600/900 ms). Penyimpangan ada di komponen Library/Produk yang tidak memakai token durasi sama sekali, dan di bottom sheet yang tidak punya transisi.

---

## Tabel temuan per halaman (sisanya)

### Home (`/`)

| ID | Viewport | Elemen | Masalah | Bukti | Severity | Rekomendasi |
|---|---|---|---|---|---|---|
| HM-03 | 390 | Jalur library | Band "Belum punya file?" baru muncul setelah ±1.700 px (hero + stage + konfigurator ≈ 2 layar) dan hanya berisi 5 chip. PRD menetapkan jalur upload dan library berbobot setara | Screenshot 390 | Penting | Tautan library di hero (sekunder, bukan merah), atau band naik ke bawah hero di HP (lihat pertanyaan keputusan) |
| HM-04 | 390 | Header | Tombol 40 × 40, logo link 32 px tinggi | Skrip ukur | Penting | Lihat GL-02 |
| HM-05 | 390 | Meta stage | "Contoh · stand-hp-meja.stl" patah di tengah nama file ("stand-/hp-meja.stl") | Screenshot 390 | Minor | `truncate` dengan `title`, atau `overflow-wrap: anywhere` hanya pada nama file |
| HM-06 | 390, 1440 | Band kategori | Chip "Hadiah" berwarna Racing (Racing sebagai dekorasi). "Buka library" hover berubah merah | `category-band.tsx:15,46` | Minor | Ganti warna tile ke palet netral/glacier. Hover link tetap ink |
| HM-07 | semua | `<head>` | Tidak ada `theme-color`. Viewport tanpa `viewport-fit=cover` (dibutuhkan bila bottom sheet/bar sticky memakai safe-area) | `meta[name=viewport]` = `width=device-width, initial-scale=1` | Minor | `export const viewport` Next: `themeColor` `#f1f3f4`, `viewportFit: 'cover'` |

### Library 3D (`/library`)

| ID | Viewport | Elemen | Masalah | Bukti | Severity | Rekomendasi |
|---|---|---|---|---|---|---|
| LB-06 | 390, 1440 | "Muat lebih banyak" + Kembali | URL menjadi `?halaman=2`, tetapi SSR hanya merender offset halaman 2. Setelah Kembali dari produk, item halaman 1 hilang | Terverifikasi `?batas=1`: sebelum = [Stand HP, Kotak], setelah Kembali = [Kotak]. `library.ts:317`, `library-browser.tsx:89` | Kritis | SSR merender halaman 1..N (limit `halaman × batas`), atau simpan kursor dan pulihkan scroll |
| LB-07 | 390, 1440 | Riwayat URL | `history.replaceState` untuk filter/sort/halaman: tombol Kembali langsung keluar dari Library, tidak membatalkan filter. PRD §7: "tombol kembali berfungsi" | `library-browser.tsx:39` | Penting | `pushState` (atau `router.push` dengan `scroll: false`) untuk filter/sort, `replaceState` hanya untuk ketikan pencarian |
| LB-08 | 390 | Bottom sheet filter | `scrollHeight` 2.466 px vs 717 px terlihat (±3,4 layar). 12 kategori + ±45 subkategori terbuka semua, termasuk yang 0 hasil. Material/ukuran/lisensi dan tombol "Terapkan" jauh di bawah. Filter langsung diterapkan di belakang sheet, padahal ada tombol "Terapkan" | Screenshot + skrip | Penting | Kategori akordeon (subkategori dibuka per induk), sembunyikan yang 0 hasil, header dan footer sticky ("Tampilkan N model" + "Hapus"). Pilih satu model: langsung atau terapkan |
| LB-09 | 390 | Chip kategori | PRD §7 meminta "kontrol segmented dan chip kategori" di listing. Kategori hanya bisa dicapai lewat sheet | `library-browser.tsx` | Penting | Rel chip kategori utama yang bisa di-scroll di bawah sort (pola `CategoryBand`) |
| LB-10 | 390 | Grid kartu | Satu kolom: gambar 4:3 selebar layar, sekitar 2 kartu per layar. Untuk "ribuan model" penemuan jadi lambat | Screenshot 390 | Penting | 2 kolom di HP dengan kartu ringkas (judul 2 baris, harga, waktu) |
| LB-11 | 1440 | Sidebar filter | `sticky top-20` dengan tinggi > viewport (semua subkategori terbuka), sehingga bagian bawah filter tidak terjangkau sampai halaman habis | Screenshot 1440 | Penting | Akordeon (LB-08) + `max-height: calc(100dvh - 6rem); overflow-y: auto` |
| LB-12 | 1440 | Dua kolom cari | Header punya pencarian Ctrl+K dan halaman punya pencarian sendiri | Screenshot 1440 | Minor | Pertahankan pencarian halaman, sembunyikan field header di `/library`, atau samakan |
| LB-13 | semua | Squircle | `data-squircle={20}` pada `.sq-tile` (14 px) untuk kartu, sidebar, dan state kosong. Safari/Firefox (fallback) akan merender radius 20, Chrome 14 | `library-card.tsx:25`, `library-browser.tsx:131,171` | Minor | Samakan nilai dengan kelas (14) |

### Product Detail (`/library/[slug]`): sisa di luar galeri

| ID | Viewport | Elemen | Masalah | Bukti | Severity | Rekomendasi |
|---|---|---|---|---|---|---|
| PD-17 | semua | Squircle dan bentuk | `data-squircle` 24/20 pada `.sq-tile`/`.sq-stage` (tidak cocok). Catatan food-safe, thumbnail, dan status tanpa kelas squircle (persegi). Tab Foto/3D memakai `.sq-badge` | `product-detail.tsx:85,150,201`, `catalog-viewer.tsx:201`, `product-configurator.tsx:201` | Minor | Petakan ulang ke hierarki `DESIGN.md` (panel 28, tile 14, control 12) |
| PD-18 | semua | Atribusi | Link "Sumber" Racing Red (Racing hanya untuk CTA primer) | `product-detail.tsx:231` | Minor | Link ink + garis bawah glacier |
| PD-19 | semua | Data | "Kotak Tutup 2 Bagian" tercatat "Konstruksi: Satu bagian". Foto seed 1 × 1 px. Stand HP tanpa GLB | Screenshot, query DB | Minor (data) | Perbaiki `assemblyType` di seed/admin. Siapkan foto dan GLB (tindakan Saf) |

---

## Daftar perbaikan yang diusulkan

Ukuran: **S** ≤ ½ hari · **M** 1–2 hari · **L** 3–4 hari.

### P0: Kritis (kerjakan dulu)

| # | Perbaikan | Temuan | Ukuran |
|---|---|---|---|
| 1 | Galeri slide terpadu: foto utama → 3D → 2–3 foto pendukung, scroll-snap, prev/next, dot/thumbnail, panah keyboard, viewer di-mount saat slide 2 mendekat, aturan gesture HP | PD-01, PD-02, MO-02, PD-06, PD-09 | L |
| 2 | Viewer: init sekali per GLB, recolor/mode tanpa rebuild, render on-demand + pause offscreen, canvas transparan, fallback 2D, progres. Bisa lewat pemakaian ulang stage R3F | PD-03, PD-04, PD-05, PD-07, PD-08, MO-03 | M (perbaiki) / L (pakai ulang R3F) |
| 3 | Paginasi Library: SSR halaman 1..N + `pushState` untuk filter/sort | LB-06, LB-07 | M |

### P1: Penting

| # | Perbaikan | Temuan | Ukuran |
|---|---|---|---|
| 4 | Bar CTA sticky di HP (harga + "Tambah ke keranjang") dan judul/harga di kolom kanan desktop | PD-11 | M |
| 5 | Preset/harga default selaras dengan "Mulai Rp" di kartu | PD-12 | S |
| 6 | Bottom sheet filter: akordeon kategori, header/footer sticky, transisi, `dvh`, safe-area, `closedby="any"`, squircle | LB-08, LB-11, MO-01 | M |
| 7 | Target sentuh ≥ 44 px di header, footer, stage, sort, chip, swatch, jumlah, tab | GL-02, HM-01, HM-04 | M |
| 8 | Token ring fokus ≥ 3:1 + uji kontras | GL-01 | S |
| 9 | Library dan Produk memakai primitif M1 (`ui/segmented`, `ui/swatch-group`, `ui/search-field`, `ui/chip`) | PD-14, LB-01, LB-02 | M |
| 10 | Rel chip kategori + grid 2 kolom di HP | LB-09, LB-10 | M |
| 11 | State memuat Library tanpa menghapus grid + `aria-live` | LB-03 | S |
| 12 | Kontras teks merah/Glacier di stage Home | HM-02 | S |
| 13 | Tombol jumlah: label dan pengumuman | PD-13 | S |
| 14 | Jalur library di Home pada HP, dan section Home yang masih kurang (butuh sesi desain dulu) | HM-03, HM-08 | S–M (+ desain) |

### P2: Minor

| # | Perbaikan | Temuan | Ukuran |
|---|---|---|---|
| 15 | Bersihkan Racing Red non-CTA (link atribusi, "Lihat keranjang", "Hapus filter", hover judul kartu, tile "Hadiah", hover "Buka library") | PD-16, PD-18, LB-04, LB-05, HM-06 | S |
| 16 | Samakan `data-squircle` dengan kelas `sq-*` dan beri squircle pada elemen persegi | LB-13, PD-17 | S |
| 17 | Copy dan format: label preset, desimal `id-ID`, alt foto, nama file stage, pesan viewer | PD-10, PD-15, HM-05 | S |
| 18 | Motion: `:active` di elemen yang bisa ditekan, reduced-motion yang tetap memberi umpan balik, `.sweep` + `pointer: fine` | MO-04, MO-05, MO-06 | S |
| 19 | `<head>`: `themeColor`, `viewportFit: 'cover'` | HM-07 | S |
| 20 | Data (tindakan Saf): 2–3 foto cetak nyata per item, GLB untuk Stand HP, `assemblyType` Kotak | PD-19 | — |

Sesudah perbaikan: uji ulang di HP fisik (iOS Safari + Android Chrome) untuk gesture galeri/viewer, zoom input, safe-area sheet, dan sticky bar. Lalu jalankan ulang audit ini.

## Hal yang sudah baik

- Stage Home: R3F, `touch-action: pan-y`, frameloop on-demand saat offscreen/reduced-motion, overlay CAD dan dimensi rapi.
- `Button` memakai token durasi/easing, `active:scale-[0.98]`, state `loading` dengan `aria-busy`.
- Hover Tailwind v4 tergating `(hover: hover)`. Tap highlight sudah transparan.
- `Reveal` tidak pernah menyembunyikan konten saat SSR dan menghormati reduced-motion.
- Tidak ada overflow horizontal di 360/390, tidak ada error console, dan semua gambar punya `alt`.
- Viewer katalog di-split (`dynamic`, `ssr: false`) dan baru dimuat saat dibuka, jadi tidak memblokir LCP.

## Pertanyaan keputusan untuk Saf

Diajukan sebagai dialog pilihan di sesi Claude Code, 30 November 2026.

| # | Pertanyaan | Keputusan Saf |
|---|---|---|
| 1 | Cakupan putaran pertama | **P0 + P1.** P2 ditunda. Catatan tambahan: Home terasa belum jadi, dan sidebar Library desktop terlalu tinggi (sudah tercatat sebagai LB-11, masuk P1) |
| 2 | Gesture slide 3D di HP | **Ketuk untuk memutar**: poster + tombol "Putar 3D"; setelah aktif satu jari memutar model, tombol "Selesai" mengembalikan swipe dan scroll |
| 3 | Viewer halaman produk | **Pakai ulang stage R3F Home** (mode read-only). Perbaikan #2 menjadi ukuran L |
| 4 | Kombinasi default di produk | **Termurah**, agar sama dengan "Mulai Rp" di kartu |

### Temuan tambahan dari catatan Saf

| ID | Halaman | Viewport | Masalah | Severity | Rekomendasi |
|---|---|---|---|---|---|
| HM-08 | Home | 390, 1440 | Home hanya punya satu section yang benar-benar berguna (workbench upload + harga). Selebihnya band kategori 5 chip dan footer. Belum ada model library unggulan, penjelasan alur (upload → bayar → cetak → kirim J&T), bukti hasil cetak, atau info material. Jalur library tidak setara dengan jalur upload (lihat HM-03) | Penting | Perlu sesi desain (shape) untuk menentukan section sebelum implementasi. Kontennya harus nyata (foto cetak, model katalog, angka dari slicing), tidak boleh dikarang |

### Keputusan lanjutan untuk Home (HM-03, HM-08)

| # | Pertanyaan | Keputusan Saf |
|---|---|---|
| 5 | Section baru di bawah workbench | **Semua empat**: model library unggulan (harga pre-slice nyata), cara kerja 4 langkah (unggah/pilih → bayar → cetak di P1S → kirim J&T + lacak resi), material & kualitas, FAQ ringkas (tautan ke `/kebijakan` dan `/cara-kerja`) |
| 6 | Jalur library di HP | **Band library naik**: tepat setelah headline ada dua pintu, "Punya file? Unggah" dan "Belum punya? Buka library"; stage tetap di bawahnya |
| 7 | Visual sementara tanpa foto cetak | **Render dari GLB katalog**: snapshot mesh pratinjau di stage Plastix dengan warna filamen nyata, berlabel "Render", diganti foto cetak saat tersedia |
| 8 | Proses | **Sketsa dulu**: satu ronde komposisi Home (390 + desktop) lewat Impeccable shape, Saf memilih, baru dibangun. P0 Library/Produk boleh berjalan paralel |

Catatan: brief surface Home (`apps/web/.impeccable/surfaces/src-app-locale-page-tsx.md`) masih memuat palet lama (forest/plum/chartreuse) yang sudah diganti `DESIGN.md`. Brief itu perlu diperbarui saat ronde sketsa Home.

---

## Status perbaikan (30 November 2026, branch `ui/audit-home-library`)

Dikerjakan sesuai `docs/plans/UI-audit-home-library-produk.md` (P0 + P1). Setiap task lolos review spec + kualitas dan cek browser di 390/360/1440 px; review akhir seluruh branch → satu gelombang perbaikan → lolos. `pnpm check` hijau (677 test web), `pnpm e2e` 8/8 (termasuk 2 spec baru riwayat Library), build produksi sukses (juga tanpa DB), detektor Impeccable bersih di ketiga halaman pada 390 px.

| Temuan | Status |
|---|---|
| PD-01, PD-02, PD-03, LB-06 (Kritis) | Selesai: galeri slide (foto → 3D → pendukung), stage R3F "Putar 3D"/"Selesai" yang tidak menahan scroll/swipe, ganti warna tanpa memuat ulang GLB, halaman 1..N + riwayat URL |
| PD-04…PD-09, MO-02, MO-03 | Selesai (render on-demand, fallback 2D, progres, tampilan stage Home, saklar 44 px, `next/image` + prioritas) |
| PD-11, PD-12, PD-13, PD-14 | Selesai: bar beli sticky di HP, header + harga di kolom kanan desktop, default kombinasi termurah, primitif M1, label jumlah |
| LB-01…LB-03, LB-07…LB-11, MO-01 | Selesai: pencarian 16 px, sort radiogroup, state memuat + error/retry, `pushState`, sheet/sidebar akordeon, rel kategori, grid 2 kolom |
| GL-01, GL-02, HM-01, HM-02, HM-04 | Selesai: ring fokus ink + halo (juga di dalam bingkai terpotong dan fallback squircle Safari/Firefox), target 44 px header/footer, kontras stage |
| HM-03, HM-08 | Selesai: dua pintu, model library unggulan, cara kerja, material & kualitas, FAQ (fakta dari PRD/DB saja) |
| Keputusan #7 | Selesai: tombol "Buat render" di admin katalog, foto berprefiks `catalog/renders/`, badge "Render" di galeri dan kartu |
| P2 (PD-10, PD-15…PD-19, LB-04, LB-05, LB-12, LB-13, HM-05…HM-07, MO-04…MO-06) | Sebagian ikut beres karena komponennya ditulis ulang (Racing Red non-CTA, squircle, `viewport`, umpan balik tekan); sisanya ditunda |

Skor perkiraan setelah perbaikan (rubrik yang sama): aksesibilitas 3, performa 3, theming 4, responsif 3, integritas 3 → **16/20 (Baik)**. Belum diukur di perangkat nyata.

### Sisa dan tindak lanjut

- Target sentuh < 44 px yang belum tersentuh: link "Kembali ke Library" (159×19), badge kategori produk (24 px), link "Lihat sumber asli" (19 px), swatch slot di stage Home (36×36).
- Di luar cakupan tapi ditemukan: mismatch `data-squircle` di `cart/cart-view.tsx` dan `orders/order-payment-view.tsx`; `workspace/mobile-summary.tsx` (bar bawah tetap) belum memakai safe-area kiri/kanan.
- `CLAUDE.md` masih menyebut `pnpm e2e` menjalankan 4 spec; kini 5 file spec, dan `E2E_BASE_URL` bisa dipakai untuk server selain port 3000.
- Butuh dari Saf: foto cetak nyata 2–3 per item, GLB untuk Stand HP, kegunaan per material, toleransi/cetak ulang/refund untuk `/kebijakan`.

### Keputusan teknis selama eksekusi

- Klien `/api/library` boleh meminta `batas` sampai 240 (= halaman kumulatif) agar tombol Kembali memulihkan daftar dalam satu request.
- GLB pratinjau sandbox sudah berada di ruang slicer (Z ke atas), jadi pemuat tidak memutar sumbu (rencana awal keliru; dibuktikan dengan GLB asli).
- Putar penuh di produk tidak kembali ke posisi awal saat dilepas.
- Configurator memberi `onSelectionChange({ materialCode, filaments })` ke galeri.
- Spec E2E `library-to-cart` memilih preset Detail (Standar kini default).
- Desktop: kolom kanan produk berurutan header → harga → opsi → CTA → berat/waktu/ETA.
- Bar beli sembunyi saat footer terlihat; setelah tambah, bar menampilkan "Ditambahkan" + "Lihat keranjang" selama ±4 detik.
- Sheet filter tanpa `data-squircle` (fallback Safari tidak bisa satu sisi); daftar kategori di sheet menyempit sesuai facet, rel kategori tetap lengkap; rel disembunyikan di desktop.
- Home tidak lagi `force-dynamic`: data unggulan dan material di-cache (`catalog`, 300 detik); build memakai ISR 300 detik.
- Langkah 1 "Cara kerja" menegaskan 6 pemeriksaan hanya untuk file unggahan.
- Playwright `baseURL` bisa diatur lewat `E2E_BASE_URL`.

### Uji di HP fisik (untuk Saf)

iOS Safari + Android Chrome: swipe galeri, "Putar 3D"/"Selesai", scroll halaman di atas stage, sheet filter + safe-area, bar beli sticky + keyboard, tidak ada zoom saat fokus pencarian, mode landscape di iPhone berponi. Admin: tombol "Buat render" (butuh akun kurator) lalu cek badge "Render" di galeri dan kartu.
