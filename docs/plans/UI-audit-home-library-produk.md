# UI · Perbaikan Audit Home, Library 3D & Product Detail (P0 + P1) — Rencana Implementasi

> **Untuk agen pelaksana:** WAJIB memakai sub-skill `superpowers:subagent-driven-development` (direkomendasikan) atau `superpowers:executing-plans` untuk menjalankan rencana ini task demi task. Langkah memakai checkbox (`- [ ]`).

> Eksekusi di worktree `C:\Users\a_sfn\@Project\Plastix-v1-ui`, branch `ui/audit-home-library` (dari `origin/main` setelah PR #19). TDD, `pnpm fix && pnpm check` hijau sebelum tiap commit (satu commit per task, Conventional Commits Bahasa Inggris). Section Home (Task 14–16) baru dibangun setelah Saf memilih sketsa di Task 13. Temuan P2 (audit) tidak termasuk, kecuali yang ikut terselesaikan karena komponennya ditulis ulang.

**Goal:** Menutup semua temuan Kritis dan Penting audit 30 Nov 2026: galeri produk berbentuk slide dengan viewer stage R3F, paginasi Library yang aman untuk tombol Kembali, konfigurator dan filter di atas primitif M1, target sentuh 44 px, ring fokus ≥ 3:1, dan Home dengan jalur library yang setara.

**Architecture:** Viewer katalog imperatif (`catalog-viewer.tsx`) dihapus. GLB pratinjau dimuat menjadi `LoadedModel` lalu digambar oleh `PlateScene` yang sama dengan Home, dibungkus `CatalogStage` (poster → "Putar 3D" → "Selesai"). Galeri adalah satu track `scroll-snap` native. Parsing query Library dipindah ke modul tanpa import server agar klien bisa membaca URL saat `popstate`, dan SSR merender halaman 1..N sekaligus. Render GLB untuk foto sementara dibuat sekali di admin (browser kurator) dan disimpan sebagai foto katalog berprefiks `catalog/renders/`.

**Tech Stack:** Next.js 16.4 (App Router), React 19, Tailwind CSS v4, next-intl, three + @react-three/fiber, Vitest 5 + Testing Library (jsdom), Playwright.

**Spec:** `docs/audits/2026-12-ui-ux-home-library-produk.md` (ID temuan dan keputusan Saf #1–#8), `DESIGN.md`, `PRD-website-toko-3d-print.md` §7.

## Global Constraints

- Hanya kelas squircle yang ada (`.sq-stage` 32, `.sq-panel` 28, `.sq-dialog` 26, `.sq-group`/`.sq-cta` 16, `.sq-tile` 14, `.sq-control` 12, `.sq-mark` 10, `.sq-badge` 8, `.sq-swatch` 7), dan `data-squircle` selalu sama dengan radius kelasnya.
- Racing Red (`racing`) hanya untuk CTA primer, logo, aksen H1 `pelat P1S.`, dan badge keranjang `count > 0`. Elemen yang disentuh rencana ini tidak boleh menambah pemakaian lain.
- Target sentuh ≥ 44 × 44 px (`touch: 44px`) untuk setiap kontrol yang disentuh rencana ini.
- Motion: kurva `--ease-out` dan durasi token (`150/260/600 ms`); hover di dalam `(hover: hover)`; tiap animasi baru punya jalur `prefers-reduced-motion`.
- Teks baru lewat `messages/{id,en}.json`. Angka memakai format lokal (`id-ID` → `0,20 mm`).
- Konten nyata saja: tidak ada testimoni, angka pesanan, toleransi, atau klaim yang tidak tertulis di PRD, `/kebijakan`, `/cara-kerja`, atau DB. Yang belum ada masuk daftar "Butuh dari Saf" di PR.
- Ambil dokumentasi lewat Context7 sebelum menyentuh API library (Next `images.localPatterns`/`viewport`, R3F `Canvas`, three `GLTFLoader`, `<dialog closedby>`).
- Import relatif berekstensi `.ts/.tsx`; tanpa enum/namespace/parameter property; `exactOptionalPropertyTypes` tetap aktif.
- Selector E2E yang dipakai spec lain tetap ada: role `searchbox`, tombol "Cari", heading produk, `data-testid="product-price"`, tombol "Tambah ke keranjang", teks "Ditambahkan ke keranjang.", link "Lihat sumber asli".

## Review Focus

1. **Item tanpa GLB dan tanpa foto** (Stand HP seed): galeri harus tetap punya slide 1 bergambar placeholder skematis, slide 3D tidak muncul, dan tidak ada pesan "worker". Test di Task 5.
2. **WebGL tidak tersedia / context hilang**: slide 3D menampilkan `PlateFallback` dengan ukuran model, bukan layar kosong. Test di Task 4.
3. **Tombol Kembali setelah filter lalu "Muat lebih banyak"**: setiap langkah Kembali memulihkan daftar dan filter sebelumnya, bukan keluar dari Library. Test di Task 1 dan E2E Task 17.
4. **Klik warna beruntun saat model masih dimuat**: tidak ada request GLB kedua dan kamera/putaran tidak reset. Test di Task 4.
5. **Mode "Putar 3D" aktif lalu pengguna menekan panah/dot atau Esc**: mode interaksi berakhir dulu, swipe galeri kembali aktif. Test di Task 5.

---

## Task 0: Siapkan worktree

- [ ] **Step 1:** Di `C:\Users\a_sfn\@Project\Plastix-v1-ui`: salin `.env` dari checkout utama (jangan cetak isinya), `$env:PATH = "$env:APPDATA\npm;$env:PATH"`, `pnpm install`.
- [ ] **Step 2:** `pnpm check` → hijau di basis. Tidak ada commit.

---

## Fase A — P0

### Task 1: Paginasi dan riwayat Library (LB-06, LB-07)

**Files:**
- Create: `apps/web/src/lib/library-query.ts` (skema zod + tipe `LibraryQuery`, `LibrarySortKey`, `parseLibraryParams`, tanpa import server)
- Modify: `apps/web/src/lib/server/library.ts` (re-export dari `library-query.ts`, hapus duplikat), `apps/web/src/app/[locale]/library/page.tsx`, `apps/web/src/components/library/library-browser.tsx`
- Test: `apps/web/src/lib/library-query.test.ts`, `apps/web/src/components/library/library-browser.test.tsx`

**Interfaces:**
- Produces: `parseLibraryParams(raw: URLSearchParams | Record<string, string | string[] | undefined>): LibraryQuery` (pindahan, perilaku sama); `cumulativeQuery(q: LibraryQuery): LibraryQuery` → `{ ...q, halaman: 1, batas: Math.min(q.batas * q.halaman, MAX_CUMULATIVE) }`, `MAX_CUMULATIVE = 240`.

- [ ] **Step 1: Test gagal** `library-query.test.ts`:
  - `cumulativeQuery({ urut: 'populer', halaman: 3, batas: 18 })` → `{ halaman: 1, batas: 54 }`.
  - `cumulativeQuery({ ..., halaman: 100, batas: 48 }).batas === 240`.
  - `parseLibraryParams(new URLSearchParams('halaman=2&batas=1&kategori=gadget'))` → `{ halaman: 2, batas: 1, kategori: 'gadget', urut: 'populer' }`.
- [ ] **Step 2: Test gagal** `library-browser.test.tsx`:
  - `applies a filter with pushState, not replaceState` (spy `history.pushState` dipanggil dengan URL berisi `kategori=`).
  - `restores the previous query on popstate` (set `location` ke `?material=PETG`, dispatch `popstate`, `fetch` dipanggil dengan `material=PETG`, chip/tombol PETG terpilih).
  - `load more keeps earlier items` (initial 1 item + fetch halaman 2 → 2 judul tampil).
- [ ] **Step 3:** Jalankan `pnpm --filter @plastix/web test -- library-query library-browser` → FAIL.
- [ ] **Step 4:** Implementasi. `page.tsx` memanggil `queryLibrary(db, client, cumulativeQuery(query))` lalu meneruskan `initialQuery = query` (halaman asli). `LibraryBrowser`: `syncUrl` memakai `history.pushState` untuk filter/sort/halaman; ketikan pencarian tidak menyinkronkan URL sampai submit. Listener `popstate` membaca `location.search` → `parseLibraryParams` → set state + fetch `cumulativeQuery`.
- [ ] **Step 5:** Test → PASS. `pnpm fix && pnpm check` → hijau.
- [ ] **Step 6:** Commit `fix(web): keep earlier library pages and history across back navigation`.

### Task 2: Pemuat GLB katalog → `LoadedModel`

**Files:**
- Create: `apps/web/src/lib/load-catalog-preview.ts`
- Test: `apps/web/src/lib/load-catalog-preview.test.ts`

**Interfaces:**
- Consumes: `LoadedModel`, `LoadedPart` dari `lib/load-model.ts`; `MAX_SLOTS`.
- Produces: `loadCatalogPreview(url: string, options?: { onProgress?: (fraction: number) => void; signal?: AbortSignal }): Promise<LoadedModel>`; `parseCatalogPreview(buffer: ArrayBuffer, name: string): Promise<LoadedModel>`.

- [ ] **Step 1: Test gagal.** Bangun scene uji dengan `three` (dua `Mesh` `BoxGeometry` 40×20×10 dan 10×10×10 bermaterial beda), ekspor biner dengan `GLTFExporter.parseAsync(scene, { binary: true })`, lalu:
  - `parseCatalogPreview(buf, 'x').sizeMm` ≈ ukuran gabungan dalam konvensi slicer (Z ke atas: glTF Y → Z), toleransi 0,01.
  - Model bertumpu di Z = 0 dan terpusat X/Y (bounding box `min.z === 0`, pusat X/Y ≈ 0).
  - Dua material → `slotCount === 2`, `parts.map(p => p.slot)` = `[0, 1]`; lebih dari `MAX_SLOTS` material → dipotong ke `MAX_SLOTS` (sisa ikut slot terakhir).
  - `volumeMm3 > 0`, `slotColors.length === slotCount`, `paintSimplified === false`.
  - `loadCatalogPreview` dengan `signal` yang di-abort → reject `AbortError`.
- [ ] **Step 2:** Jalankan → FAIL.
- [ ] **Step 3:** Implementasi: `fetch` dengan streaming untuk `onProgress` (pakai `Content-Length`; tanpa header → progres tak tentu), `GLTFLoader.parseAsync`, gabungkan geometri per material (`mergeGeometries`), rotasi −90° X, normalisasi seperti `load-model.ts`.
- [ ] **Step 4:** Test → PASS, `pnpm check` hijau.
- [ ] **Step 5:** Commit `feat(web): load catalog preview GLB as a plate model`.

### Task 3: `PlateScene` bisa pasif, dan saklar Light/Dark bersama

**Files:**
- Create: `apps/web/src/components/stage/stage-mode-switch.tsx`
- Modify: `apps/web/src/components/stage/plate-scene.tsx`, `apps/web/src/components/stage/stage-frame.tsx`
- Test: `apps/web/src/components/stage/stage-mode-switch.test.tsx`, `apps/web/src/components/stage/plate-stage.test.tsx`

**Interfaces:**
- Produces: `PlateSceneProps` tambahan `interactive?: boolean` (default `true`; `false` → tanpa handler pointer, `pointer-events: none`, kursor default, tidak ada idle sway) dan `turnLimitRad?: number` (default `Math.PI / 3`; `Infinity` = putar penuh). `StageModeSwitch({ value: StageMode; onChange: (m: StageMode) => void; className?: string })`.

- [ ] **Step 1: Test gagal** `stage-mode-switch.test.tsx`: dua tombol `aria-pressed`, tiap tombol tingginya kelas `min-h-11` dan lebar `min-w-11`, kontainer `sq-mark` + `data-squircle="10"`, tombol `sq-badge` + `data-squircle="8"`; klik "Dark" memanggil `onChange('dark')`.
- [ ] **Step 2: Test gagal** `plate-stage.test.tsx`: `PlateStage` masih merender saklar dengan nama "Light"/"Dark" (regresi).
- [ ] **Step 3:** Jalankan → FAIL.
- [ ] **Step 4:** Ekstrak markup saklar dari `StageFrame` (baris fieldset) ke `StageModeSwitch` dengan area sentuh 44 px; `StageFrame` memakainya. Tambah dua prop `PlateScene` sesuai Interfaces.
- [ ] **Step 5:** Test → PASS, `pnpm check` hijau. Cek manual Home 390: saklar ≥ 44 px, drag pelat masih jalan.
- [ ] **Step 6:** Commit `refactor(web): share the stage mode switch and allow a passive plate scene`.

### Task 4: `CatalogStage` menggantikan viewer katalog (PD-02…PD-08, MO-03)

**Files:**
- Create: `apps/web/src/components/library/catalog-stage.tsx`, `apps/web/src/lib/catalog-filament.ts`
- Delete: `apps/web/src/components/library/catalog-viewer.tsx`
- Modify: `messages/id.json`, `messages/en.json` (`library.detail`: `rotate` "Putar 3D", `rotateDone` "Selesai", `previewLoading` "Memuat pratinjau 3D…", `previewUnavailable` "Pratinjau 3D belum tersedia"; hapus `noPreview`)
- Test: `apps/web/src/components/library/catalog-stage.test.tsx`, `apps/web/src/lib/catalog-filament.test.ts`

**Interfaces:**
- Consumes: `loadCatalogPreview` (Task 2), `PlateScene` + `StageModeSwitch` (Task 3), `PlateFallback`.
- Produces: `toDemoFilament(f: ProductFilamentOption): DemoFilament` (`{ id: f.id, label: f.colorName, hex: f.colorHex, clear: f.translucent, finish: f.finish }`), `toDemoMaterial(code: string): DemoMaterial` (lowercase; tak dikenal → `'pla'`). `CatalogStage(props: { previewUrl: string; label: string; materialCode: string; filaments: readonly ProductFilamentOption[]; active: boolean; onActiveChange: (active: boolean) => void; sizeMm: readonly [number, number, number] | null })`.

- [ ] **Step 1: Test gagal** `catalog-filament.test.ts`: dua pemetaan di atas, termasuk `toDemoMaterial('PETG') === 'petg'` dan `toDemoMaterial('NYLON') === 'pla'`.
- [ ] **Step 2: Test gagal** `catalog-stage.test.tsx` (mock `PlateScene` dan `loadCatalogPreview`):
  - Saat memuat: `role="progressbar"` dengan `aria-valuenow` dari `onProgress`, wadah 4:3 tetap (kelas `aspect-[4/3]`), `aria-busy="true"`.
  - `active=false`: tombol "Putar 3D" terlihat, `PlateScene` menerima `interactive={false}`.
  - Klik "Putar 3D" → `onActiveChange(true)`; saat `active=true` tombol "Selesai" ada, `PlateScene` menerima `interactive` dan `turnLimitRad={Infinity}`; `Escape` → `onActiveChange(false)`.
  - Mengganti `filaments` (warna) **tidak** memanggil `loadCatalogPreview` lagi (dipanggil tepat 1×).
  - `loadCatalogPreview` reject atau `PlateScene` memanggil `onFail` → `PlateFallback` dirender dengan `sizeMm` dan teks "Pratinjau 3D belum tersedia"; tidak ada kata "worker".
  - Kontainer `sq-stage` + `data-squircle="32"` + kelas `stage-light`; setelah `StageModeSwitch` → `stage-dark`.
- [ ] **Step 3:** Jalankan → FAIL.
- [ ] **Step 4:** Implementasi. Model dimuat sekali per `previewUrl` (AbortController saat unmount). Progres memakai bar `stage-scan` yang ada. Overlay pasif (`active=false`) adalah tombol "Putar 3D" `sq-control` min 44 px di pojok bawah; saat aktif, wadah mendapat `touch-action: none` dan tombol "Selesai". Warna dan mode hanya diteruskan sebagai prop.
- [ ] **Step 5:** Test → PASS, `pnpm check` hijau.
- [ ] **Step 6:** Commit `feat(web): render catalog previews on the shared plate stage`.

### Task 5: `ProductGallery` slide (PD-01, PD-06, PD-09, PD-10, MO-02)

**Files:**
- Create: `apps/web/src/components/library/product-gallery.tsx`, `apps/web/src/lib/gallery-slides.ts`
- Modify: `apps/web/src/components/library/product-detail.tsx` (ganti tab dengan galeri), `apps/web/next.config.ts` (`images.localPatterns` untuk `/api/catalog/media`), `messages/{id,en}.json` (`library.gallery`: `label` "Galeri produk", `prev` "Slide sebelumnya", `next` "Slide berikutnya", `slide` "Slide {n} dari {total}", `photoAlt` "{title}, foto {n}", `renderBadge` "Render")
- Test: `apps/web/src/lib/gallery-slides.test.ts`, `apps/web/src/components/library/product-gallery.test.tsx`, `apps/web/src/components/library/product-detail.test.tsx`

**Interfaces:**
- Consumes: `CatalogStage` (Task 4); `isRenderKey` (Task 12; sampai Task 12 ada, definisikan di `gallery-slides.ts` dan Task 12 memakai yang ini).
- Produces: `type GallerySlide = { kind: 'photo'; key: string; isRender: boolean } | { kind: 'viewer' } | { kind: 'placeholder' }`; `buildGallerySlides(photos: readonly string[], hasPreview: boolean): GallerySlide[]`; `isRenderKey(key: string): boolean` (`key.startsWith('catalog/renders/')`); `ProductGallery(props: { title: string; photos: readonly string[]; previewUrl: string | null; materialCode: string; filaments: readonly ProductFilamentOption[]; sizeMm: readonly [number, number, number] | null })`.

- [ ] **Step 1: Test gagal** `gallery-slides.test.ts`:
  - `(['a','b','c','d'], true)` → `photo a, viewer, photo b, photo c, photo d` (maks 1 + 1 + 3 pendukung; foto ke-6 dst. dibuang).
  - `(['a'], true)` → `photo a, viewer`. `([], true)` → `placeholder, viewer`. `([], false)` → `placeholder`. `(['a','b'], false)` → `photo a, photo b`.
  - `isRender` benar untuk `catalog/renders/x.png`.
- [ ] **Step 2: Test gagal** `product-gallery.test.tsx` (mock `CatalogStage`):
  - Region `aria-roledescription="carousel"` berlabel "Galeri produk"; tiap slide `role="group"` `aria-roledescription="slide"` berlabel "Slide 1 dari 3".
  - Track punya kelas `snap-x snap-mandatory overflow-x-auto`; tombol prev/next ≥ 44 px; prev `disabled` di slide 1.
  - Dot/thumbnail: `aria-current="true"` pada slide aktif; klik dot 2 memanggil `scrollTo` track ke slide 2.
  - Fokus di galeri + `ArrowRight` → slide 2 aktif; `ArrowLeft` kembali.
  - Slide viewer: `CatalogStage` belum dirender saat slide aktif 1 dan IntersectionObserver belum melapor (mock IO); dirender setelah IO melapor slide 2 ≥ 25 % terlihat.
  - Saat `CatalogStage` aktif (`onActiveChange(true)`): track kehilangan `overflow-x-auto` (kelas `overflow-x-hidden`) dan klik next memanggil `onActiveChange(false)` dulu (Review Focus 5).
  - Foto render menampilkan badge "Render".
  - Slide 1 `<img>` punya `fetchpriority="high"` dan `sizes`; slide foto lain `loading="lazy"`.
- [ ] **Step 3: Test gagal** `product-detail.test.tsx`: tidak ada lagi tombol "Foto"/"Pratinjau 3D"; galeri dirender; produk tanpa foto dan tanpa preview menampilkan placeholder tanpa kata "worker" (Review Focus 1).
- [ ] **Step 4:** Jalankan → FAIL.
- [ ] **Step 5:** Implementasi. Track native `scroll-snap` (tanpa animasi JS; reduced-motion → `scroll-behavior: auto`), slide aktif dari IntersectionObserver per slide. Gambar memakai `next/image` (`fill`, `sizes="(min-width: 1024px) 55vw, 100vw"`) dengan `localPatterns` (cek Context7). Indikator: thumbnail 56 px di ≥ `sm`, dot dengan area sentuh 44 px di HP. Semua slide `aspect-[4/3]`, jadi tinggi tidak berubah saat berpindah.
- [ ] **Step 6:** Test → PASS, `pnpm check` hijau. Cek manual 390 di browser bawaan: swipe-tidak-terbaca-emulasi dicatat, panah/dot/keyboard jalan, tidak ada layout shift saat ke slide 3D.
- [ ] **Step 7:** Commit `feat(web): product gallery as snap slides with the 3D stage second`.

---

## Fase B — P1 Product Detail

### Task 6: Konfigurator di atas primitif M1, default termurah (PD-12…PD-15)

**Files:**
- Create: `apps/web/src/lib/product-defaults.ts`, `apps/web/src/components/library/filament-swatches.tsx`
- Modify: `apps/web/src/components/library/product-configurator.tsx`, `apps/web/e2e/library-to-cart.spec.ts`, `messages/{id,en}.json` (`library.detail.qtyDecrease` "Kurangi jumlah", `qtyIncrease` "Tambah jumlah", `presetSub` "{layer} mm · {infill} %")
- Test: `apps/web/src/lib/product-defaults.test.ts`, `apps/web/src/components/library/product-detail.test.tsx`

**Interfaces:**
- Produces: `pickDefaultCombination(combos: readonly ProductSliceOption[]): ProductSliceOption | undefined` (min `cheapestPriceIdr`, seri → urutan asli); `FilamentSwatches(props: { label: string; options: readonly ProductFilamentOption[]; value: string; onChange: (id: string) => void })` (radiogroup roving via `useRovingRadio`, swatch `.sq-swatch` 7 px di dalam tombol 44 × 44).

- [ ] **Step 1: Test gagal** `product-defaults.test.ts`: kombinasi `[Detail 46800, Standar 31900, Kuat 38000]` → Standar; daftar kosong → `undefined`.
- [ ] **Step 2: Test gagal** `product-detail.test.tsx`:
  - Harga awal = harga kombinasi termurah fixture (bukan kombinasi pertama).
  - Material dan preset adalah `radiogroup` (`getByRole('radio', { name: /Standar/ })` `aria-checked="true"`); sub preset tampil `0,20 mm · 15 %` (format `id-ID`).
  - Warna adalah `radiogroup` "Warna filamen"; `ArrowRight` memindah pilihan.
  - Tombol "Kurangi jumlah" dan "Tambah jumlah"; nilai jumlah di `<output aria-live="polite">`.
  - Link "Lihat keranjang" setelah ditambahkan tidak memakai kelas `text-racing`.
- [ ] **Step 3:** Jalankan → FAIL.
- [ ] **Step 4:** Implementasi dengan `Segmented` (tone `paper`) untuk material dan preset; `FilamentSwatches` per slot; status "Ditambahkan" `.sq-control` + link netral (ink, garis bawah glacier).
- [ ] **Step 5:** Perbarui `library-to-cart.spec.ts`: `getByRole('radio', { name: /Standar/i })`.
- [ ] **Step 6:** Test → PASS, `pnpm check` hijau.
- [ ] **Step 7:** Commit `fix(web): product configurator on M1 primitives, opening at the cheapest combination`.

### Task 7: Bar beli sticky di HP, header produk di kolom kanan desktop (PD-11, HM-07)

**Files:**
- Create: `apps/web/src/components/library/sticky-buy-bar.tsx`
- Modify: `apps/web/src/components/library/product-configurator.tsx`, `apps/web/src/components/library/product-detail.tsx`, `apps/web/src/app/[locale]/layout.tsx` (export `viewport`: `viewportFit: 'cover'`, `themeColor: '#f1f3f4'`)
- Test: `apps/web/src/components/library/sticky-buy-bar.test.tsx`, `apps/web/src/components/library/product-detail.test.tsx`

**Interfaces:**
- Produces: `StickyBuyBar(props: { priceLabel: string; onAdd: () => void; loading: boolean; disabled: boolean; visible: boolean })` — `lg:hidden`, `fixed inset-x-0 bottom-0`, `padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px))`, `inert` + `aria-hidden` saat `!visible`.

- [ ] **Step 1: Test gagal** `sticky-buy-bar.test.tsx`: `visible=false` → elemen `inert`; `visible=true` → tombol "Tambah ke keranjang" (variant primary) memanggil `onAdd`; harga ditampilkan dengan font mono.
- [ ] **Step 2: Test gagal** `product-detail.test.tsx`: konfigurator merender bar dengan `visible=true` saat IntersectionObserver (mock) melaporkan CTA utama tidak terlihat, `false` saat terlihat. H1 dan kategori ada di dalam kolom konfigurator pada markup `lg` (elemen `data-slot="product-header"` berada sebelum `section` "Konfigurasi cetak").
- [ ] **Step 3:** Jalankan → FAIL.
- [ ] **Step 4:** Implementasi. Bar masuk/keluar dengan `translate` 260 ms `--ease-out` (reduced-motion: opacity saja). Halaman menambah `padding-bottom` setinggi bar di bawah `lg`. Desktop: kolom kanan sticky berisi header produk (kategori, H1, deskripsi pendek) di atas konfigurator; HP: urutan galeri → header → spesifikasi → konfigurator.
- [ ] **Step 5:** Test → PASS, `pnpm check` hijau. Ukur di browser: 390 → bar muncul saat CTA utama keluar layar; 1440 × 900 → H1 dan harga di atas fold.
- [ ] **Step 6:** Commit `feat(web): sticky buy bar on phones and product header beside the gallery`.

---

## Fase C — P1 Library

### Task 8: Pencarian, sort, dan state memuat (LB-01, LB-02, LB-03)

**Files:**
- Modify: `apps/web/src/components/library/library-browser.tsx`, `apps/web/src/components/library/library-sort.tsx`, `messages/{id,en}.json` (`library.searchPlaceholder` "Cari model…", `library.loading` "Memuat model…")
- Test: `apps/web/src/components/library/library-browser.test.tsx`

- [ ] **Step 1: Test gagal:**
  - Input `type="search"` tetap role `searchbox`, kelas `text-base` (16 px), `enterkeyhint="search"`, tanpa `focus:outline-none`.
  - Sort adalah `radiogroup` berlabel "Urutkan" (pakai `Segmented` atau `useRovingRadio`), tiap opsi `min-h-11`.
  - Saat fetch berjalan, kartu lama tetap ada, grid `aria-busy="true"` dan `opacity` turun; teks "N model ditemukan" di `aria-live="polite"`; daftar kosong + memuat → 6 skeleton kartu.
- [ ] **Step 2:** Jalankan → FAIL. **Step 3:** Implementasi. **Step 4:** Test → PASS, `pnpm check` hijau.
- [ ] **Step 5:** Commit `fix(web): library search, sort and loading state for touch and screen readers`.

### Task 9: Bottom sheet filter dan sidebar (LB-08, LB-11, MO-01)

**Files:**
- Create: `apps/web/src/components/library/filter-sheet.tsx`
- Modify: `apps/web/src/components/library/library-filters.tsx`, `apps/web/src/components/library/library-browser.tsx`, `apps/web/src/styles/globals.css` (utilitas `sheet-enter`), `messages/{id,en}.json` (`library.showResults` "Tampilkan {count} model")
- Test: `apps/web/src/components/library/library-filters.test.tsx`, `apps/web/src/components/library/filter-sheet.test.tsx`

**Interfaces:**
- Produces: `FilterSheet(props: { open: boolean; onClose: () => void; resultCount: number; children: ReactNode })`.

- [ ] **Step 1: Test gagal** `library-filters.test.tsx`:
  - Kategori induk adalah tombol `aria-expanded`; subkategori tersembunyi sampai induknya dibuka; induk yang memuat kategori terpilih terbuka otomatis.
  - Kategori dengan facet 0 tidak dirender (kecuali yang sedang terpilih).
  - Setiap baris dan chip `min-h-11`; "Hapus filter" tanpa `text-racing`; select `h-11` font 16 px.
- [ ] **Step 2: Test gagal** `filter-sheet.test.tsx`: `<dialog>` modal `closedby="any"`, klik pada elemen dialog sendiri (backdrop) memanggil `onClose`; kelas `sq-dialog` di sudut atas, `max-h-[85dvh]`; header (judul + tutup 44 px) dan footer ("Tampilkan 3 model" + "Hapus") `sticky`; isi `overscroll-contain`.
- [ ] **Step 3:** Jalankan → FAIL.
- [ ] **Step 4:** Implementasi. Model filter tetap "langsung diterapkan"; tombol footer hanya menutup sheet dan menampilkan jumlah hasil terkini. Masuk `translate 100% → 0` 300 ms `--ease-out` via `@starting-style`, keluar 200 ms; reduced-motion → fade. Sidebar desktop: `max-h-[calc(100dvh-6rem)] overflow-y-auto` + akordeon yang sama.
- [ ] **Step 5:** Test → PASS, `pnpm check` hijau. Cek 390: tinggi gulir sheet dengan semua induk tertutup ≤ 1,5 layar.
- [ ] **Step 6:** Commit `fix(web): compact filter sheet and sidebar with category accordion`.

### Task 10: Rel chip kategori dan grid 2 kolom di HP (LB-09, LB-10)

**Files:**
- Create: `apps/web/src/components/library/category-rail.tsx`
- Modify: `apps/web/src/components/library/library-browser.tsx`, `apps/web/src/components/library/library-card.tsx`
- Test: `apps/web/src/components/library/category-rail.test.tsx`, `apps/web/src/components/library/library-browser.test.tsx`

**Interfaces:**
- Produces: `CategoryRail(props: { categories: readonly CategoryNode[]; value: string | undefined; onChange: (slug: string | undefined) => void })` — "Semua" + kategori induk, tombol `aria-pressed`, `.sq-control` `min-h-11`, rel `overflow-x-auto snap-x` dengan bleed ke tepi layar (pola `CategoryBand`).

- [ ] **Step 1: Test gagal:** rail merender "Semua" + 12 induk; klik "Gadget & Elektronik" → `onChange('gadget-elektronik')` (slug dari fixture); grid kartu berkelas `grid-cols-2` di bawah `sm`; kartu pertama dan kedua `loading="eager"`, sisanya `lazy`; kartu punya `active:scale-[0.98]`.
- [ ] **Step 2:** Jalankan → FAIL. **Step 3:** Implementasi; kartu ringkas di bawah `sm` (padding 12 px, chip material disembunyikan, judul 14 px 2 baris, harga + waktu tetap). **Step 4:** PASS, `pnpm check` hijau. Cek 390 dan 360: tidak ada overflow, 4 kartu per layar.
- [ ] **Step 5:** Commit `feat(web): category rail and two-column library grid on phones`.

---

## Fase D — P1 Global

### Task 11: Ring fokus, target sentuh header/footer, kontras stage (GL-01, GL-02, HM-01, HM-02, HM-04)

**Files:**
- Modify: `apps/web/src/styles/globals.css` (`:focus-visible`), `apps/web/src/components/ui/tone.ts` (`focusRing.paper` → `focus-visible:outline-ink`), `apps/web/src/styles/contrast.test.ts`, `apps/web/src/components/home/site-header.tsx` (`size-10`/`h-10` → `size-11`/`h-11`), `apps/web/src/components/shell/site-footer.tsx` (link `inline-flex min-h-11 items-center`), `apps/web/src/components/stage/stage-frame.tsx` (highlight light-mode `text-ink`, tombol pilih file `h-11`), komponen yang memakai teks sekunder di atas Glacier (temukan lewat detektor)
- Test: `apps/web/src/styles/contrast.test.ts`, `apps/web/src/components/home/site-header.test.tsx`

- [ ] **Step 1: Test gagal:** `contrast.test.ts` menambah pasangan indikator fokus (non-text ≥ 3:1): `ink` di `paper`, `raised`, `glacier`; `glacier` di `stage-dark-center`. `site-header.test.tsx`: tombol Cari, Menu, Keranjang berkelas `size-11`/`h-11`.
- [ ] **Step 2:** Jalankan → FAIL. **Step 3:** `:focus-visible { outline: 2px solid var(--color-ink); outline-offset: 2px; box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-glacier) 55%, transparent); }`; tone `dark` tetap `glacier`. **Step 4:** PASS, `pnpm check` hijau.
- [ ] **Step 5:** `impeccable detect --viewport 390x844` untuk `/`, `/library`, `/library/kotak-tutup-2-bagian` → tidak ada `low-contrast` dan `undersized-ui-text`.
- [ ] **Step 6:** Commit `fix(web): visible focus ring, 44 px header and footer targets, stage contrast`.

---

## Fase E — P1 Home (Task 12 boleh kapan saja; Task 14–16 baru setelah Saf memilih sketsa di Task 13)

### Task 12: Render GLB sebagai foto katalog (keputusan #7)

**Files:**
- Create: `apps/web/src/lib/render-catalog-snapshot.ts`, `apps/web/src/app/api/admin/catalog/[id]/renders/route.ts`
- Modify: `apps/web/src/lib/server/admin-catalog.ts` (`appendCatalogRender`), `apps/web/src/components/admin/catalog-admin.tsx` (tombol "Buat render" per item yang punya preview), `messages/{id,en}.json`
- Test: `apps/web/src/lib/server/admin-catalog.integration.test.ts`, `apps/web/src/app/api/admin/catalog/[id]/renders/route.test.ts`

**Interfaces:**
- Consumes: `loadCatalogPreview` (Task 2), `isRenderKey` (Task 5).
- Produces: `renderCatalogSnapshot(model: LoadedModel, filament: DemoFilament, size: { width: 1600; height: 1200 }): Promise<Blob>` (PNG, latar `stage-light`, kamera framing `PlateScene`); `appendCatalogRender(db, storage, itemId: string, png: Uint8Array, actorId: string): Promise<{ key: string }>` → key `catalog/renders/<itemId>/<n>.png`, ditambahkan ke **akhir** `photos_json` bila item sudah punya foto nyata, ke **awal** bila belum, `audit()` aksi `catalog.render_added`.

- [ ] **Step 1: Test gagal:** route menolak tanpa izin `catalog` (403) dan non-PNG / > 4 MB (400); `appendCatalogRender` (Testcontainers) menyimpan file, memperbarui `photos_json` sesuai aturan urutan, menulis audit, dan memanggil `revalidateCatalog(slug)`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementasi; `renderCatalogSnapshot` memakai satu `WebGLRenderer` offscreen dengan `preserveDrawingBuffer` lalu `dispose`. **Step 4:** PASS, `pnpm check` hijau (dengan `REQUIRE_DOCKER=1`).
- [ ] **Step 5:** Manual: buat render untuk `kotak-tutup-2-bagian` dari `/admin/...`, cek badge "Render" di galeri.
- [ ] **Step 6:** Commit `feat(admin): generate catalog render photos from preview meshes`.

### Task 13: Ronde sketsa Home (keputusan #5, #6, #8) — tanpa kode produksi

- [ ] **Step 1:** Jalankan `/impeccable shape` untuk `src/app/[locale]/page.tsx`: perbarui brief surface ke palet `DESIGN.md` (glacier/racing, bukan forest/plum), lalu buat satu ronde komposisi (390 dan 1440) yang memuat: dua pintu setelah headline, workbench, model library unggulan, cara kerja 4 langkah, material & kualitas, FAQ ringkas.
- [ ] **Step 2:** Kumpulkan isi faktual tiap section dari PRD, `/kebijakan`, `/cara-kerja`, tabel `materials`/`presets` di DB. Yang kosong ditulis sebagai "Butuh dari Saf".
- [ ] **Step 3:** Saf memilih komposisi lewat dialog pilihan. Simpan pilihan di brief surface (`Locked composition`).
- [ ] **Step 4:** Commit `docs(design): lock the home composition for library and info sections`.

### Task 14: Dua pintu setelah headline (HM-03, keputusan #6)

**Files:** Create `apps/web/src/components/home/path-doors.tsx`; Modify `apps/web/src/components/home/home-workbench.tsx`, `messages/{id,en}.json`; Test `apps/web/src/components/home/path-doors.test.tsx`.

**Interfaces:** `PathDoors(props: { onUpload: () => void })` — "Punya file? Unggah" (memicu pemilih file workbench yang sama dengan "Pilih file") dan "Belum punya? Buka library" (link `/library`, gaya sekunder, bukan merah).

- [ ] **Step 1: Test gagal:** dua aksi dengan nama di atas, masing-masing `min-h-11`; "Buka library" adalah link ke `/library`; klik "Unggah" memanggil `onUpload`. Di HP, `PathDoors` muncul sebelum stage dalam urutan DOM.
- [ ] **Step 2–4:** FAIL → implementasi sesuai komposisi Task 13 → PASS + `pnpm check`.
- [ ] **Step 5:** Commit `feat(web): upload and library doors right under the home headline`.

### Task 15: Section model library unggulan

**Files:** Create `apps/web/src/components/home/featured-library.tsx`, `apps/web/src/lib/server/featured-library.ts`; Modify `apps/web/src/app/[locale]/page.tsx`; Test `apps/web/src/lib/server/featured-library.integration.test.ts`, `apps/web/src/components/home/featured-library.test.tsx`.

**Interfaces:** `listFeaturedLibrary(db: Database, client: MeiliClient | null, limit = 8): Promise<CatalogSearchDocument[]>` (memakai `queryLibrary` urut `populer`); `FeaturedLibrary(props: { items: readonly CatalogSearchDocument[] })` memakai `LibraryCard`.

- [ ] **Step 1: Test gagal:** hanya item `PUBLISHED`; maksimal 8; `items=[]` → section tidak dirender sama sekali; ada link "Lihat semua" ke `/library`; harga "Mulai Rp …" sama dengan `minPriceIdr`.
- [ ] **Step 2–4:** FAIL → implementasi sesuai komposisi Task 13 (rel geser di HP, grid di desktop) → PASS + `pnpm check`.
- [ ] **Step 5:** Commit `feat(web): featured library models on the home page`.

### Task 16: Cara kerja, material & kualitas, FAQ ringkas

**Files:** Create `apps/web/src/components/home/how-it-works.tsx`, `apps/web/src/components/home/materials-guide.tsx`, `apps/web/src/components/home/home-faq.tsx`; Modify `apps/web/src/app/[locale]/page.tsx`, `messages/{id,en}.json`; Test satu file `.test.tsx` per komponen.

- [ ] **Step 1: Test gagal:**
  - `HowItWorks`: 4 langkah berurutan dalam `<ol>` (Unggah/pilih → Bayar QRIS/VA → Dicetak di P1S → Dikirim J&T + lacak resi), link ke `/cara-kerja`.
  - `MaterialsGuide`: satu entri per material aktif dari DB (prop `materials`), preset dengan tinggi layer format `id-ID`; tidak ada angka toleransi kecuali ada di sumber.
  - `HomeFaq`: `<details>`/`<summary>` (target 44 px), memuat "tidak diklaim food-safe" dan link ke `/kebijakan`.
- [ ] **Step 2–4:** FAIL → implementasi sesuai komposisi Task 13; `Reveal` untuk section di bawah fold → PASS + `pnpm check`.
- [ ] **Step 5:** Commit `feat(web): how it works, materials guide and FAQ on the home page`.

---

## Task 17: Verifikasi akhir dan audit ulang

- [ ] **Step 1:** Tambah spec `apps/web/e2e/library-to-cart.spec.ts` (atau spec baru `library-history.spec.ts`): `?batas=1` → "Muat lebih banyak" → buka produk → Kembali → kedua kartu masih ada; filter PETG → Kembali → filter hilang dan masih di `/library`.
- [ ] **Step 2:** `pnpm check` dan `pnpm e2e` (stack lokal + worker kode terbaru) → hijau.
- [ ] **Step 3:** Ulangi pengukuran audit di 390, 360, 1440: skrip target sentuh (tidak ada kontrol < 44 px di tiga halaman kecuali tautan teks inline), detektor Impeccable, layout-shift saat ganti slide = 0, tidak ada request GLB kedua saat ganti warna.
- [ ] **Step 4:** Daftar uji HP fisik (iOS Safari + Android Chrome) untuk Saf di deskripsi PR: swipe galeri, "Putar 3D"/"Selesai", scroll halaman di atas stage, sheet + safe area, bar sticky + keyboard, tidak ada zoom saat fokus pencarian.
- [ ] **Step 5:** Perbarui `docs/audits/2026-12-ui-ux-home-library-produk.md` dengan status tiap ID (selesai / ditunda P2) dan skor baru; commit `docs: close the home, library and product UI audit`.
- [ ] **Step 6:** Push branch dan buka PR ke `main` (Saf yang merge).
