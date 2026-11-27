---
name: Plastix
description: Toko jasa cetak 3D FDM dengan harga dari slicing nyata; beranda adalah slicer yang sudah menyala.
colors:
  paper: "#e6e6e2"
  raised: "#f1f1ee"
  forest: "#13382c"
  plum: "#3b232e"
  chartreuse: "#c4f000"
  cobalt: "#0055ff"
  coral: "#f26a5a"
  line: "color-mix(in srgb, #13382c 16%, transparent)"
  line-strong: "color-mix(in srgb, #13382c 40%, transparent)"
  ink-soft: "color-mix(in srgb, #13382c 74%, transparent)"
  on-dark-soft: "color-mix(in srgb, #e6e6e2 62%, transparent)"
typography:
  display:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "74px"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.035em"
    fontVariation: "'wdth' 120"
  headline:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontVariation: "'wdth' 120"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 112"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
    fontVariation: "'wdth' 100"
  lede:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  figure:
    fontFamily: "Fragment Mono, ui-monospace, monospace"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "'tnum'"
  figure-price:
    fontFamily: "Fragment Mono, ui-monospace, monospace"
    fontSize: "26px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "'tnum'"
  mono-label:
    fontFamily: "Fragment Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0.04em"
    fontFeature: "'tnum'"
rounded:
  none: "0px"
  swatch: "3px"
  tile: "24%"
spacing:
  gutter-phone: "16px"
  gutter: "40px"
  cell-x: "18px"
  cell-y: "14px"
  column-gap: "60px"
  control-md: "40px"
  control-lg: "48px"
  touch: "44px"
components:
  button-primary:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.chartreuse}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "{spacing.control-md}"
  button-primary-dark:
    backgroundColor: "{colors.chartreuse}"
    textColor: "{colors.forest}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
    padding: "0 22px"
    height: "{spacing.control-lg}"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.forest}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "{spacing.control-md}"
  chip:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.forest}"
    rounded: "{rounded.none}"
    padding: "0 14px 0 8px"
    height: "{spacing.control-md}"
  search-field:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.none}"
    padding: "0 8px 0 12px"
    height: "{spacing.control-md}"
  segment-on-dark:
    backgroundColor: "{colors.chartreuse}"
    textColor: "{colors.forest}"
    rounded: "{rounded.none}"
    height: "{spacing.control-lg}"
  segment-on-paper:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.paper}"
    rounded: "{rounded.none}"
    height: "{spacing.control-lg}"
  figure-cell-dark:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.paper}"
    typography: "{typography.figure}"
    padding: "14px 18px"
  figure-cell-price-dark:
    textColor: "{colors.chartreuse}"
    typography: "{typography.figure-price}"
    padding: "14px 18px"
  configurator-panel:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.paper}"
    rounded: "{rounded.none}"
  plate-stage:
    backgroundColor: "{colors.plum}"
    textColor: "{colors.paper}"
    rounded: "{rounded.none}"
  tile:
    rounded: "{rounded.tile}"
    size: "22px"
---

# Design System: Plastix

## Overview

**Creative North Star: "Meja Kerja Slicer"**

Plastix terasa seperti slicer yang sudah menyala di atas meja kerja: kertas abu hangat, tinta hijau hutan, panel konfigurasi forest, dan panggung pelat plum tempat model duduk di pelat PEI Bambu Lab P1S. Angka adalah pemerannya. Berat, waktu, harga, ukuran, dan satuan selalu tampil dalam Fragment Mono, rapi di sel ber-hairline, dan aksen chartreuse menandai hal yang paling penting di layar: sorotan headline, garis ukur, harga, tombol utama.

World ini dipatok Saf pada 26 Nov 2026: "arah ui bisa kesini: https://createwithaihub.com/", ditambah palet Saf dengan peran yang sudah ditentukan (PRODUCT.md › Brand Commitments). Yang diambil dari createwithaihub adalah craft-nya: kanvas kertas terang, grid sel tanpa celah dengan hairline, kontrol bersudut tegas, shadow hanya saat hover, tile berwarna berkilap, heading grotesk melebar, topbar sticky dengan pencarian Ctrl K, dan micro-motion taktil. Wordmark, warna aksen, font, dan konten situs itu tidak disalin.

Kepadatan sedang-tinggi, seperti panel alat: kontrol 40–48 px, sel berpadding 14 × 18 px, tanpa kartu melayang dan tanpa dekorasi yang tidak membawa informasi. Eksekusi Solarpunk percobaan sebelumnya (radius 0 di mana-mana, tanpa shadow sama sekali, border 1,5 px) ditolak Saf; sistem ini memakai sudut tegas untuk kontrol tetapi squircle berkilap untuk tile, dan lift shadow sebagai respons hover.

**Key Characteristics:**
- Kanvas paper, tinta forest, dua permukaan gelap (forest untuk panel, plum untuk panggung).
- Chartreuse sebagai satu aksen utama; cobalt untuk progres, tautan, dan fokus.
- Archivo melebar 120 % untuk display, Archivo 100 % untuk teks, Fragment Mono untuk setiap angka.
- Kontrol bersudut 0, grid sel hairline tanpa celah, tile squircle berkilap.
- Satu kurva ease-out, satu momen terorkestrasi di pelat, semuanya berhenti pada reduced-motion.

## Colors

Palet tujuh warna yang dipatok Saf (enam warna plus satu turunan paper), dipakai dengan peran tetap; semua literal hex hanya ada di `globals.css` dan ditegakkan oleh `tokens.test.ts`.

### Primary
- **Electric Chartreuse** (chartreuse): wordmark mark, sorotan headline ("pelat P1S."), garis ukur dan margin 6 mm di pelat, angka dimensi, harga di panel forest, tombol utama di permukaan gelap, segmen terpilih di panel, penanda pemeriksaan lolos, cincin fokus di permukaan gelap, `::selection`. Di paper ia hanya hadir sebagai latar di belakang tinta forest, tidak pernah sebagai teks.

### Secondary
- **Cobalt** (cobalt): bar progres slicing, garis bawah tautan dan nav saat hover, cincin fokus di paper, `caret-color`, outline inset hover sel di paper. Di paper kontrasnya 4,48:1, jadi hanya untuk non-teks atau teks besar.

### Tertiary
- **Coral** (coral): aksen hangat. Di build saat ini dipakai sebagai warna tile kategori "Hadiah", penanda pemeriksaan gagal, dan border pesan kesalahan di panggung. Peran "blok latar sekunder" dari palet Saf belum terwujud sebagai blok; teks kecil di atas coral memakai plum.

### Neutral
- **Warm Off-White** (paper): latar halaman, latar tipografi, tinta di permukaan gelap.
- **Raised Paper** (raised): turunan paper yang lebih terang untuk sel, field pencarian, chip, tombol sekunder, dialog, dan hover sel. Bukan bagian palet Saf; ia hanya mengangkat paper satu langkah.
- **Deep Forest** (forest): tinta utama di paper, panel konfigurator, tombol utama di paper, tombol keranjang, dasar shadow.
- **Plum Espresso** (plum): panggung pelat dan daftar warna yang terbuka di atasnya; badan pelat 3D adalah campuran forest + plum.
- **Hairline** (line) dan **Hairline Tegas** (line-strong): forest 16 % dan 40 % untuk rule sel, frame field, border chip dan tombol sekunder. Di permukaan gelap padanannya paper 16–25 %.
- **Ink Soft** (ink-soft): forest 74 % untuk lede, caption, satuan, placeholder.
- **On-Dark Soft** (on-dark-soft): paper 62 % untuk caption di forest dan plum.

### Named Rules
**The Tested Contrast Rule.** Pasangan teks dikunci oleh `apps/web/src/styles/contrast.test.ts` (WCAG ≥ 4,5:1): ink-soft di paper dan raised, on-dark-soft di forest dan plum, forest di paper, chartreuse di forest dan plum, plum di coral, paper di plum, dan paper 85 % di atas plum (satuan "mm" di label dimensi). Cobalt di paper hanya diuji ≥ 3:1, jadi tidak pernah untuk teks kecil. Ink-soft tetap forest 74 %; menurunkannya mematahkan uji.

**The Chartreuse Never On Paper Rule.** Chartreuse tidak pernah menjadi warna teks di paper atau raised. Di paper ia menjadi latar (sorotan headline, sel harga `chartreuse/25`) di belakang tinta forest.

**The No Neutral Rule.** Putih dan hitam murni hanya muncul di dalam token kilap (`gloss`, `sweep`, `inset-shadow-gloss`) dan di `shadow-pop-dark` (forest diperdalam dengan hitam). Di luar itu setiap warna UI berasal dari palet.

**The Filament Is Data Rule.** Warna filamen bukan token UI. Warna itu adalah warna plastik di stok (`apps/web/src/lib/demo-filaments.ts`, kelak `Filament.colorHex` dari database), satu-satunya file sumber yang boleh memuat hex selain `globals.css`. UI di sekitarnya tetap memakai token palet.

## Typography

**Display Font:** Archivo pada sumbu lebar 120 % (fallback ui-sans-serif, system-ui)
**Body Font:** Archivo pada lebar 100 %, satu keluarga dengan display
**Label/Mono Font:** Fragment Mono, angka tabular

**Character:** Grotesk melebar yang berat memberi suara toko yang yakin dan sedikit industrial; Archivo normal menjaga teks tetap ramah; Fragment Mono membuat setiap angka terasa terukur seperti keluaran slicer.

### Hierarchy
- **Display** (800, 46 → 60 → 64 → 74 px dari HP ke xl, line-height 0.9, tracking −0.035em, lebar 120 %): headline beranda, satu per halaman. Wordmark "Plastix" memakai gaya yang sama di 22 px dengan lebar 122 %.
- **Headline** (800, 26 → 30 px, line-height 1, lebar 120 %): judul band seperti "Belum punya file?".
- **Title** (800, 16 px, tracking −0.01em, lebar 112 %): label tombol besar ("Pilih file").
- **Body** (400, 15 px, line-height 1.55): teks dasar; lede 16 → 17 px dalam tinta ink-soft, maksimal 46ch.
- **Label** (500, 12 px, line-height 16 px): caption grup kontrol dan sel ("Material", "Berat", "Harga / unit"). Teks kontrol 13–14,5 px, semibold.
- **Figure** (Fragment Mono 400, 20 px; harga 26 px, tracking −0.02em): nilai di sel angka; satuan diset lebih lembut dengan jarak 0,35em.
- **Mono Label** (Fragment Mono 12–13 px, tracking 0.04–0.06em): label printer di panggung, angka dimensi, key cap, pengalih bahasa, kode material di chip slot.

### Named Rules
**The Mono Numbers Rule.** Setiap angka dan satuan (gram, jam/menit, Rp, mm, tinggi layer, persen, hitungan) diset dalam Fragment Mono dengan angka tabular. Archivo tidak pernah membawa angka ukur.

**The One Family Rule.** Display dan teks adalah Archivo yang sama; hierarki datang dari lebar (100 / 112 / 120 %) dan berat, bukan dari keluarga kedua.

## Layout

Kontainer maksimal 1440 px, gutter 16 px di HP dan 40 px dari `sm`. Beranda memakai grid dua kolom dari `lg`: kolom kiri 440 px (`lg`) atau 500 px (`xl`) berisi headline dan panel forest, kolom kanan panggung plum yang mengisi tinggi viewport (`clamp(600px, 100svh − 210px, 720px)`), jarak kolom 40 → 60 px. Di HP urutannya headline → panggung persegi → panel → band kategori. Topbar sticky 60 px, paper 80 % dengan blur.

Ritme internal mengikuti sel: padding 14 × 18 px di panel, garis pemisah hairline antar bagian, bukan celah. Grid sel (`CellGrid`) tidak punya gap; setiap sel menggambar rule kanan dan bawahnya sendiri sehingga baris terakhir yang pincang tetap tertutup. Panel memakai container query (`@md`) untuk mengubah grid angka dari 2 kolom ke `1fr 1fr 1.4fr`. Band kategori menjadi rail geser yang berdarah ke tepi layar di HP.

**The Gapless Cell Rule.** Data dan kontrol yang berdampingan berbagi satu hairline 1 px, tanpa celah dan tanpa kartu terpisah.

## Elevation & Depth

Datar secara default; kedalaman datang dari kontras permukaan (paper → forest → plum) dan dari kilap. Shadow muncul sebagai respons hover (tombol, chip, tombol keranjang terangkat 1 px) dan pada lapisan mengambang yang memang berada di atas halaman (dialog pencarian, daftar warna slot).

### Shadow Vocabulary
- **Pop** (`shadow-pop`: `0 18px 40px -14px` forest 35 % + `0 2px 6px` forest 10 %): lift saat hover di paper; dialog pencarian.
- **Pop Dark** (`shadow-pop-dark`: forest 30 % didalamkan dengan hitam, `0 16px 32px -12px` 80 % + `0 2px 6px` 45 %): lift di forest dan plum, karena shadow forest tidak terlihat di atas forest.
- **Gloss** (`inset-shadow-gloss`: `inset 0 1px 0` putih 45 %, plus gradien putih 38 % → transparan di 58 % tinggi): tepi atas berkilap pada tile, mark, tombol utama, tombol keranjang. Menumpuk dengan shadow, tidak menggantikannya.

### Named Rules
**The Lift On Hover Rule.** Kontrol diam itu datar. Shadow pop hanya muncul saat hover bersama translasi −1 px, dan kembali ke 0 saat ditekan (`scale 0.98`).

## Shapes

Kontrol, panel, sel, field, chip, dialog, dan panggung bersudut tegas (0 px). Satu-satunya bentuk lembut adalah **squircle berkilap** (radius 24 %) untuk tile warna dan mark, dan sudut 3 px untuk swatch filamen yang meniru chip warna Bambu Studio. Border selalu 1 px; tepi dari hairline, bukan bayangan. Garis putus dipakai untuk margin cetak 6 mm di pelat, target drop di panggung, dan outline saat file diseret.

**The Square Control Rule.** Apa pun yang bisa ditekan bersudut 0. Radius hanya untuk tile warna (24 %) dan swatch filamen (3 px).

## Components

### Buttons
Taktil dan yakin: berkilap, sudut tegas, satu sapuan cahaya.
- **Shape:** sudut tegas (0 px), border 1 px.
- **Primary:** di paper forest dengan teks chartreuse; di permukaan gelap chartreuse dengan teks forest. Ukuran `md` 40 px (padding 0 16 px, 14,5 px semibold) dan `lg` 48 px (padding 0 22 px, 16 px extrabold lebar 112 %). Selalu `gloss` + `sweep`.
- **Hover / Focus:** naik 1 px dengan shadow pop (pop dark di permukaan gelap), turun dan `scale(0.98)` saat ditekan, 160 ms ease-out. Sapuan cahaya melintas sekali saat hover (hanya perangkat ber-pointer) atau fokus keyboard. Fokus: outline 2 px offset 2 px, cobalt di paper, chartreuse di gelap.
- **Secondary:** raised dengan border line-strong di paper; transparan dengan border paper 30 % di gelap. Border menguat saat hover.
- **Ghost:** teks dengan garis bawah transparan 2 px yang menjadi cobalt (paper) atau chartreuse (gelap) saat hover.
- **Loading:** spinner di atas label yang disembunyikan, `aria-busy`, klik ditelan, fokus tetap.

### Chips
- **Style:** raised dengan border line-strong, tinggi 40 px, 14 px semibold, tile squircle 22 px di depan.
- **State:** sebagai tautan, hover mengangkat 1 px dengan shadow pop plus outline inset cobalt (`cellHover`).

### Cards / Containers
- **Corner Style:** 0 px.
- **Background:** panel konfigurator forest; panggung pelat plum. Tidak ada kartu paper melayang.
- **Shadow Strategy:** datar; lihat Elevation & Depth.
- **Border:** pemisah antarbagian paper 16 % di panel gelap.
- **Internal Padding:** 14 × 18 px per bagian dan per sel.

### Inputs / Fields
- **Style:** field pencarian adalah tombol berpakaian input: raised, border line, ikon pencarian, placeholder ink-soft, key cap "Ctrl K" (atau "⌘ K" di Apple) dalam Fragment Mono berbingkai hairline.
- **Focus:** outline cobalt 2 px; hover menguatkan border ke line-strong dan teks ke forest.
- **Dialog pencarian:** raised, border line-strong, shadow pop, backdrop forest 45 % dengan blur 2 px; heading grup dalam mono 12 px.

### Navigation
- **Style:** topbar sticky 60 px, paper 80 % + blur, border bawah hairline. Mark + wordmark di kiri, pencarian, lalu Library, Lacak pesanan, Masuk, pengalih ID · EN (mono 13 px), dan tombol keranjang forest berkilap dengan hitungan di kotak chartreuse.
- **States:** tautan nav 14,5 px medium dengan garis bawah 2 px yang muncul cobalt saat hover.
- **Mobile:** di bawah `lg` tautan pindah ke menu (tombol 40 px bersudut tegas) yang terbuka sebagai daftar bergaris hairline; pencarian menjadi tombol ikon di bawah `md`.

### Interactive Cells (`cellHover`)
Sel yang bisa ditekan (segmen, swatch, chip tautan, opsi warna) memakai satu hover: latar raised plus outline inset 1 px cobalt di paper; di permukaan gelap latar paper 8 % plus outline inset 1 px chartreuse (cobalt hanya 2,3:1 di forest). Transisi 160 ms ease-out; Tailwind membatasi `hover:` ke `(hover: hover)`.

### Segmented Control
Pilihan sama lebar dengan pemisah hairline, minimal 48 px, label 13 px semibold dan nilai sekunder dalam mono 12 px ("0,20"). Terpilih: forest/paper di paper, chartreuse/forest di gelap. Roving radio dengan panah.

### Figure Cell
Caption label 12 px di atas nilai Fragment Mono 20 px; satuan lebih lembut. Varian emphasis (harga) 26 px: di gelap teks chartreuse di atas latar chartreuse 10 % dengan caption naik ke paper 75 %; di paper latar chartreuse 25 % di belakang tinta forest.

### Glossy Tile
Squircle 24 % berwarna palet, gradien kilap dan tepi 1 px dari `currentColor` 20 % sehingga tile forest tetap terbaca di panel forest. Dekoratif (`aria-hidden`). Tile kategori memakai warna palet, bukan warna filamen.

### Plate Stage (signature)
Panggung plum yang memuat pelat 3D Bambu Lab P1S: lembaran PEI halus 256 × 256 mm dengan tab, strip label, dan takik, grid 32 mm, margin cetak 6 mm putus-putus chartreuse. Semua warna adegan dibaca saat runtime dari token (`scene-palette.ts`): badan pelat forest 38 % + plum, dinding samping forest 58 % / 24 %, grid paper ~19 % di atas pelat, shadow forest yang digelapkan; tidak ada literal warna di adegan. Fallback SVG memakai geometri, kamera, dan campuran yang sama sehingga kanvas mendarat tepat di atasnya.
- **Label:** baris printer dalam mono 12 px huruf kapital paper 70 % dengan "256 × 256 mm" chartreuse; nama file di bawahnya ("Contoh · stand-hp-meja.stl").
- **Garis ukur:** tiga garis dimensi chartreuse dengan angka mono chartreuse dan "mm" paper 85 %.
- **Tepi model "Contrast with Part":** model digambar dalam warna stok filamennya; tepi fiturnya memakai hue yang sama yang digeser kecerahannya (`edge-color.ts`): plastik terang mendapat abu bernada lebih gelap, plastik gelap abu lebih terang, warna tengah bayangan lebih dalam dari dirinya. Kontras tepi dijaga antara 1,6:1 dan 6:1, tidak pernah garis luar hitam atau lime. Silk dan metallic bergeser setengah jarak dengan lantai 1,3:1; filamen bening memakai tepi paper.
- **Chip slot AMS:** kode material dalam mono lalu satu chip warna murni (36 × 26 px, sudut 3 px) per slot, rebah di bed di depan tepi pelat seperti Bambu Studio. Maksimal 4 slot; multi-warna hanya untuk PLA dan PETG, material lain menampilkan satu chip untuk slot dominan. Chip membuka daftar warna plum (non-modal, shadow pop dark) berlabel "Warna contoh · stok nyata menyusul"; di layar sentuh chip 44 px dan slot 3–4 menumpuk 2 × 2.
- **Enam pemeriksaan:** penanda kotak 7 px: chartreuse (lolos), outline chartreuse 60 % (menunggu), coral (gagal).
- **Drop:** seluruh panggung adalah target; saat diseret muncul outline putus-putus chartreuse 2 px ke dalam 8 px.

### Motion
Satu kurva untuk semuanya: `cubic-bezier(0.22, 1, 0.36, 1)`. Durasi 160 ms (hover, state), 260 ms (fade), 600 ms (reveal), 900 ms (sapuan; ease-out memajukan perjalanan sehingga lintasan terlihat ±300 ms).
- **Sapuan cahaya:** satu kilau miring melintas tombol utama saat hover atau fokus; saat ditinggal ia memudar di tempat lalu diparkir tanpa terlihat, tidak pernah berbalik.
- **Reveal:** konten di bawah lipatan masuk dari opacity 0, turun 14 px, blur 4 px; hanya dipasang di browser, tidak pernah di-render server.
- **Momen pelat:** model mendarat (380 ms), tiga garis ukur menggambar diri berurutan (mulai 260 ms, jeda 90 ms, masing-masing 520 ms), angka di panel menghitung naik bersamaan dengan bar cobalt, ditahan 480 ms lalu bar memudar. Satu linimasa bersama (`stage-motion.ts`) untuk adegan 3D dan panel.
- **Idle:** pelat berayun pelan ±0,14 rad dengan periode 16 dtk, bukan berputar, hanya saat terlihat; tanpa ayunan adegan dirender sesuai permintaan.
- **Reduced motion:** semua animasi dan transisi menjadi 0,01 ms, sapuan disembunyikan, reveal langsung tampil, momen pelat mulai di akhir, ayunan mati.

## Do's and Don'ts

### Do:
- **Do** set setiap angka dan satuan dalam Fragment Mono tabular, dan format rupiah gaya Indonesia (`Rp 38.500`) di semua locale.
- **Do** pakai chartreuse untuk satu hal terpenting per area: sorotan headline, harga, garis ukur, tombol utama di gelap.
- **Do** beri setiap sel interaktif `cellHover`: outline inset cobalt di paper, chartreuse di forest/plum.
- **Do** jalankan `contrast.test.ts` saat menambah pasangan teks/latar baru dan tambahkan pasangannya ke uji.
- **Do** baca warna adegan 3D dari token CSS saat runtime; warna model dari data filamen.
- **Do** beri label "Contoh" pada setiap angka, model, dan warna stok yang belum nyata.
- **Do** tulis UI dalam Bahasa Indonesia dengan sapaan "kamu", santai tapi presisi pada angka dan istilah (*layer height*, *infill*, preset, slicing, build plate); setiap string lewat next-intl dengan padanan EN.
- **Do** hentikan setiap gerak di bawah `prefers-reduced-motion`.

### Don't:
- **Don't** pakai chartreuse sebagai warna teks di paper.
- **Don't** pakai cobalt untuk teks kecil di paper (4,48:1).
- **Don't** pakai putih atau hitam murni di luar token kilap dan shadow pop dark.
- **Don't** tulis literal hex di luar `globals.css` dan `demo-filaments.ts`; `tokens.test.ts` akan gagal.
- **Don't** jadikan warna filamen token UI, atau pakai token palet sebagai warna plastik.
- **Don't** beri radius pada tombol, field, chip, panel, atau dialog.
- **Don't** pasang shadow pada kontrol diam; shadow adalah respons hover atau milik lapisan mengambang.
- **Don't** gambar tepi model sebagai garis luar hitam atau lime.
- **Don't** tawarkan multi-warna untuk ABS, ASA, atau TPU, atau lebih dari 4 slot AMS.
- **Don't** mengarang logo, foto, testimoni, atau angka nyata; gunakan placeholder berlabel.

## Placeholder yang harus diganti

Daftar untuk Saf. Semua ini sengaja berlabel dan tidak boleh diwarisi sebagai bagian identitas.

- **Mark "P"**: kotak squircle chartreuse berkilap dengan huruf "P" Archivo hitam di topbar adalah placeholder karangan; logo asli menunggu dari Saf.
- **Model contoh `stand-hp-meja.stl`** dan **harga demo** (41 g, 2 j 18 m, Rp 38.500, slicing 34 dtk, 6/6 lolos): berlabel "Contoh"; harga nyata tersambung di M4/M6.
- **Warna filamen demo**: berlabel "Warna contoh · stok nyata menyusul"; diganti `Filament.colorHex` dari database di M3.
- **Foto hasil cetak**: belum ada; beranda saat ini tidak punya slot foto. Listing library (M7) membutuhkan foto nyata atau placeholder berlabel "Foto cetak menyusul".
- **Coral**: saat ini hanya tile kategori, penanda gagal, dan border pesan kesalahan; peran "blok latar sekunder" dari palet Saf belum dipakai di permukaan mana pun.

## Revisi Saf (27 Nov 2026): panel cobalt & panggung netral

- **Panel konfigurasi** memakai permukaan cobalt (`surface-cobalt`). Paper hanya 4,48:1 di atas cobalt, jadi di dalam lingkup ini tinta "paper" dan tinta soft menjadi putih (5,61:1); hierarki lewat ukuran dan ketebalan, bukan transparansi. Segmen terpilih tetap chartreuse dengan teks forest; batang progres slicing chartreuse (cobalt tak terlihat di atas cobalt). Chartreuse di atas cobalt (4,22:1) hanya untuk teks besar (harga 26 px) dan aksen.
- **Panggung 3D** memakai gradien radial netral (`stage-neutral`: `#757575` → `#4D4D4D`, token `stage-center` / `stage-edge`) agar warna filamen tidak terganggu. Teks kecil di panggung putih (4,61:1 di pusat); angka dimensi chartreuse diberi kapsul forest 85 % (9,7:1).
- Putih netral kini juga dipakai sebagai tinta di dua permukaan ini (pengecualian terhadap aturan "No Neutral"), selain di token kilap dan bayangan.
