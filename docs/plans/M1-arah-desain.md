# M1 · Arah Desain — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/web` berdiri (Next.js 16.4 + Tailwind v4 + next-intl), token visual Plastix, primitif UI & motion, dan beranda `/` dibangun penuh sesuai direction contract "Pelat Cetak" — lalu ditutup finish review impeccable dan `DESIGN.md`.

**Architecture:** App Router dengan segmen `[locale]` (ID default tanpa prefix, EN di `/en`). Token di satu `globals.css` (`@theme`), komponen kecil per file di `src/components/{ui,home,stage}`. Panggung pelat 3D adalah client component (R3F) yang dimuat dinamis dengan fallback SVG. Semua copy dari `messages/{id,en}.json`. Angka harga di M1 adalah data demo berlabel "contoh"; slicing nyata tersambung di M4/M6.

**Tech Stack:** Next.js 16.4.6, React 19.3.1, TypeScript 7, Tailwind CSS 4.3.5 (`@tailwindcss/postcss`), next-intl 4.16.2, three 0.187.0 + @react-three/fiber 9.8.2 + @react-three/drei 10.7.9, lucide-react 1.81.0, Vitest 5 + @testing-library/react 16 + jsdom.

**Spec:** `apps/web/.impeccable/surfaces/src-app-locale-page-tsx.md` (direction contract — WAJIB dibaca setiap implementer UI), `PRODUCT.md` (Brand Commitments: arah UI & palet dipatok), sketsa terkunci `docs/design/m1-beranda-pelat-cetak.html`, `docs/plans/00-master-plan.md`, PRD.

## Global Constraints

- Palet dipatok Saf, nilai persis: paper `#E6E6E2`, forest `#13382C`, plum `#3B232E`, chartreuse `#C4F000`, cobalt `#0055FF`, coral `#F26A5A`; turunan hanya lewat `color-mix()`/alpha dari keenamnya (+ `raised` `#F1F1EE`); putih/hitam netral hanya boleh di dalam token kilap (`.gloss`, `.sweep`) dan bayangan (`shadow-*`) di `globals.css`, tidak pernah sebagai isi, teks, atau border. **Tidak ada literal hex di luar `apps/web/src/styles/globals.css`** (dijaga test Task 2).
- Chartreuse **tidak pernah** sebagai warna teks di atas paper (kontras gagal); hanya sebagai latar di belakang teks forest, atau teks/garis di atas forest/plum.
- Kontras teks (WCAG, dijaga `contrast.test.ts`): `ink-soft` = forest 74 % (5,07:1 di paper); teks kecil di atas coral memakai plum (4,77:1), forest di coral hanya untuk teks ≥ 24 px; cobalt di atas paper (4,48:1) bukan untuk teks kecil — hanya garis bawah, ring fokus, progres, teks ≥ 24 px, atau latar tombol dengan teks putih/paper.
- Font: satu keluarga Archivo (axis `wdth`) — display pada `font-stretch` 118–122 % berat 800, teks pada 100 % berat 400–600 — plus Fragment Mono untuk setiap angka & satuan (`tabular-nums`), via `next/font/google`. Tanpa Inter (detector `overused-font`). Setiap kontainer berborder/berlatar punya inset ≥ 8 px (idealnya 12–16 px; detector `cramped-padding`).
- Bahasa desain (dipatok): kontrol bersudut (radius 0–4 px), grid sel ber-hairline tanpa celah, tile squircle (`border-radius: 24%`) berkilap, shadow hanya saat hover/terangkat, sapuan cahaya pada tombol utama, topbar sticky dengan blur.
- Ikon hanya dari `lucide-react` (stroke 1.75); tanpa emoji/glyph sebagai ikon.
- Semua copy dari `messages/id.json` + `messages/en.json` (kunci identik); sapaan "kamu", santai-teliti.
- Semua angka harga/berat/waktu demo berlabel "contoh"; tidak ada klaim karangan (ulasan, jumlah pesanan, foto palsu). Placeholder foto berlabel "Foto cetak menyusul".
- Motion: satu kurva `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`; semua animasi/transisi mati pada `prefers-reduced-motion: reduce`; konten terlihat secara default (reveal tidak menyembunyikan konten tanpa JS).
- Mobile-first: dicek di 390×844 dan 1440×900.
- Relative import pakai specifier `./x.ts` (konvensi repo); kode & commit dalam bahasa Inggris; tanpa kicker/eyebrow di atas heading.
- Gunakan Context7 sebelum memakai API Next.js, next-intl, Tailwind, R3F/drei, three loaders.

## Review Focus

1. **Chartreuse sebagai teks di atas paper** → kontras gagal. Dijaga di review Task 3–6 dan `impeccable detect` (finish).
2. **WebGL tidak tersedia / gagal** → panggung jatuh ke fallback SVG, halaman tetap utuh. Test di Task 5 (`renders SVG fallback when WebGL is unavailable`).
3. **Reduced motion** → tanpa putaran idle, tanpa count-up, tanpa sapuan. Test di Task 5 dan Task 6.
4. **File yang di-drop tidak valid** (`.step`, > 100 MB, STL rusak) → pesan jelas dalam Bahasa Indonesia, halaman tidak crash. Test di Task 5 (`load-model`).
5. **Kunci EN tertinggal** → setiap kunci `id.json` ada di `en.json`. Test di Task 6.

---

### Task 1: Scaffold `apps/web` (Next.js + Tailwind + next-intl)

**Files:**
- Create: `apps/web/package.json` (`name: "@plastix/web"`, `private: true`, `type: "module"`; scripts `dev: "next dev --turbopack -p 3000"`, `build: "next build"`, `start: "next start"`, `typecheck: "tsc --noEmit -p tsconfig.json"`, `test: "vitest run"`), `apps/web/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/postcss.config.mjs`, `apps/web/vitest.config.ts`, `apps/web/src/proxy.ts`, `apps/web/src/i18n/{routing,request,navigation}.ts`, `apps/web/messages/{id,en}.json`, `apps/web/src/app/[locale]/layout.tsx`, `apps/web/src/app/[locale]/page.tsx` (sementara), `apps/web/src/app/[locale]/not-found.tsx`, `apps/web/src/styles/globals.css` (sementara: `@import "tailwindcss";`)
- Modify: `turbo.json` (task `build` dengan `outputs: [".next/**", "!.next/cache/**"]`, `dev` tetap), `.github/workflows/ci.yml` (tambah langkah `pnpm build` setelah test), root `package.json` (script `build: "turbo run build"`, `dev: "turbo run dev"`)
- Test: `apps/web/src/i18n/routing.test.ts`

**Interfaces:**
- Produces: `routing` (`defineRouting({ locales: ['id', 'en'], defaultLocale: 'id', localePrefix: 'as-needed' })`), `Link`/`redirect`/`usePathname`/`useRouter`/`getPathname` dari `src/i18n/navigation.ts`; layout `[locale]` yang memanggil `setRequestLocale`, `generateStaticParams`, membungkus `NextIntlClientProvider`; alias `@/*` → `src/*`.
- Consumes: `@plastix/env` (`baseEnv`, `loadEnv`) — impor di server component untuk membuktikan Turbopack me-resolve specifier `.ts` dari paket workspace (butir backlog M1). `next.config.ts`: `transpilePackages: ['@plastix/env']`, plugin `createNextIntlPlugin()`.

- [ ] **Step 1: Test gagal** — `routing.test.ts`: `expect(routing.locales).toEqual(['id','en'])`, `expect(routing.defaultLocale).toBe('id')`, `expect(routing.localePrefix).toBe('as-needed')` (bentuk sesuai objek yang dikembalikan `defineRouting`).
- [ ] **Step 2:** `pnpm --filter @plastix/web test` → FAIL (modul belum ada).
- [ ] **Step 3: Implementasi** sesuai file di atas. `tsconfig.json` meng-extend `../../tsconfig.base.json` dengan override `module: "esnext"`, `moduleResolution: "bundler"`, `jsx: "preserve"`, `lib: ["dom","dom.iterable","es2024"]`, `types: ["node"]`, plugin `next`, `paths: {"@/*": ["./src/*"]}` (tanpa `baseUrl`), include `next-env.d.ts`, `src`, `.next/types/**/*.ts`. `proxy.ts`: `export default createMiddleware(routing)` + matcher `'/((?!api|_next|_vercel|.*\\..*).*)'`. Halaman sementara menampilkan `t('home.title')` dan `loadEnv(baseEnv, { APP_URL: 'http://localhost:3000' }).NODE_ENV` (bukti impor). Dependensi persis sesuai Tech Stack; devDeps `typescript ^7.0.2`, `vitest ^5.1.2`, `@vitejs/plugin-react ^6.3.0`, `jsdom ^31.0.1`, `@types/react ^19.3.3`, `@types/react-dom ^19.3.0`, `@types/node ^26.6.11`.
- [ ] **Step 4:** `pnpm --filter @plastix/web test` → PASS; `pnpm --filter @plastix/web build` → sukses (typecheck via CLI `tsc` TS 7); `pnpm --filter @plastix/web dev` lalu `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/` → `200` dan `/en` → `200`; `/xx` → 404. Hentikan dev server. `pnpm check` hijau.
- [ ] **Step 5: Commit** `feat(web): scaffold Next.js 16 app with Tailwind v4 and next-intl (id default, en)`.

### Task 2: Token visual & lapisan dasar

**Files:**
- Modify: `apps/web/src/styles/globals.css`, `apps/web/src/app/[locale]/layout.tsx` (font)
- Create: `apps/web/src/lib/fonts.ts`
- Test: `apps/web/src/styles/tokens.test.ts`

**Interfaces:**
- Produces (dipakai semua task UI): kelas Tailwind dari `@theme` — warna `paper`, `raised`, `forest`, `plum`, `chartreuse`, `cobalt`, `coral`, `line` (forest 16 %), `line-strong` (forest 40 %), `ink-soft` (forest 74 %), `on-dark-soft` (paper 62 %); font `display` dan `sans` (keduanya Archivo), `mono`; `radius-tile: 24%`; `shadow-pop: 0 18px 40px -14px color-mix(in srgb, var(--color-forest) 35%, transparent), 0 2px 6px color-mix(in srgb, var(--color-forest) 10%, transparent)`; `ease-out` (lihat Global Constraints); durasi `--duration-fast: 160ms`, `--duration-base: 260ms`, `--duration-slow: 600ms`. Utilitas: `.display` (font display, `font-stretch: 120%`, `letter-spacing: -0.035em`, berat 800), `.gloss` (gradasi putih 38 %→0 di 58 % + inset highlight 1 px), `.sweep` (pseudo-element kilap yang menyapu 105° saat hover/focus-visible, durasi `--duration-slow`).
- `fonts.ts` mengekspor `archivo` (`Archivo({ subsets:['latin'], axes:['wdth'], variable:'--font-archivo', display:'swap' })` — dipakai untuk display dan teks), `fragmentMono` (`Fragment_Mono({ weight:'400', subsets:['latin'], variable:'--font-fragment-mono' })`).

- [ ] **Step 1: Test gagal** — `tokens.test.ts`: (a) membaca `globals.css`, mengekstrak semua literal hex, dan `expect(new Set(hexes)).toEqual(new Set(['#e6e6e2','#f1f1ee','#13382c','#3b232e','#c4f000','#0055ff','#f26a5a']))` (case-insensitive); (b) memindai `apps/web/src/**/*.{ts,tsx}` dan `expect(filesWithHex).toEqual([])`; (c) `globals.css` memuat `@media (prefers-reduced-motion: reduce)` yang menetapkan `animation-duration` dan `transition-duration` ≈ 0.
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** `@theme` (kosongkan warna bawaan dengan `--color-*: initial`), lapisan dasar: `body` paper/forest Archivo 100 % 15/1.55, `::selection` latar chartreuse teks forest, `caret-color` cobalt, `:focus-visible` outline 2 px cobalt offset 2 px, `scrollbar-color` forest/paper, `.font-mono` `tabular-nums`, blok reduced-motion. Pasang variabel font di `<html>` layout.
- [ ] **Step 4:** test PASS; `pnpm --filter @plastix/web build` sukses; `pnpm check` hijau.
- [ ] **Step 5: Commit** `feat(web): Plastix design tokens, base layer, and fonts`.

### Task 3: Primitif UI & motion + halaman dev

**Files:**
- Create: `apps/web/src/components/ui/{button,kbd,search-field,chip,tile,swatch-group,segmented,cell-grid,figure,reveal}.tsx`, `apps/web/src/app/[locale]/dev/primitives/page.tsx`
- Test: `apps/web/src/components/ui/{button,swatch-group,segmented,reveal}.test.tsx`

**Interfaces (Produces):**
- `Button({ variant: 'primary'|'secondary'|'ghost', tone?: 'paper'|'dark', size?: 'md'|'lg', loading?: boolean, href?: string, ...button props })` — primary: latar chartreuse teks forest (`tone='dark'`) atau latar forest teks chartreuse (`tone='paper'`), `.gloss .sweep`; `href` merender `Link` next-intl; `loading` → `aria-busy="true"`, disabled.
- `Kbd({ children })`; `SearchField({ placeholder, onOpen })` — tombol bergaya input dengan ikon `Search` dan `Kbd` "Ctrl K", memanggil `onOpen`.
- `Chip({ tileColor?: string, children })`; `Tile({ color: string, size?: number })` — `color` berupa nama token (`'forest'|'plum'|'cobalt'|'chartreuse'|'coral'|'paper'`), dirender lewat `var(--color-<name>)`.
- `SwatchGroup({ label, options: {id, label, color}[], value, onChange })` dan `Segmented({ label, options: {id, label, sub?}[], value, onChange })` — `role="radiogroup"`, item `role="radio"` + `aria-checked`, panah kiri/kanan/atas/bawah memindah & memilih, roving `tabIndex`.
- `CellGrid({ cols, children })` — grid sel tanpa celah dengan hairline `line`.
- `Figure({ label, value, unit?, emphasis?: boolean })` — label Archivo kecil + nilai Fragment Mono.
- `Reveal({ children, delay? })` — client; konten terlihat default, IntersectionObserver menambah kelas masuk hanya bila tersedia & motion diizinkan.
- Halaman `/dev/primitives` menampilkan semua primitif di atas paper dan di atas forest; `notFound()` saat `process.env.NODE_ENV === 'production'`.

- [ ] **Step 1: Test gagal** — `swatch-group.test.tsx`: render 4 opsi, `getByRole('radiogroup')`, tekan `{ArrowRight}` dari opsi pertama → `onChange` dipanggil dengan id opsi kedua dan opsi kedua `aria-checked="true"`; `segmented.test.tsx`: sama untuk 4 preset termasuk wrap dari terakhir ke pertama; `button.test.tsx`: `loading` → `aria-busy="true"` dan klik tidak memanggil `onClick`; `reveal.test.tsx`: dengan `matchMedia('(prefers-reduced-motion: reduce)')` true, anak terlihat dan tanpa kelas animasi.
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** — baca direction contract & sketsa terkunci lebih dulu; cocokkan rasa kontrol pada sketsa (swatch & segmented di panel forest).
- [ ] **Step 4:** test PASS; `pnpm check` hijau; jalankan dev, buka `/dev/primitives`, ambil screenshot `sh <impeccable> shot http://localhost:3000/dev/primitives --viewport 1440x900,390x844 --out .impeccable/review/m1-primitives` dan periksa state hover/focus/disabled.
- [ ] **Step 5: Commit** `feat(web): UI and motion primitives with dev showcase`.

### Task 4: Komposisi beranda (header, hero, panel konfigurasi, band kategori)

**Files:**
- Create: `apps/web/src/components/home/{site-header,hero,configurator-panel,category-band,home-workbench}.tsx`, `apps/web/src/components/stage/plate-fallback.tsx`, `apps/web/src/lib/demo-quote.ts`
- Modify: `apps/web/src/app/[locale]/page.tsx`, `apps/web/messages/{id,en}.json`
- Test: `apps/web/src/lib/demo-quote.test.ts`, `apps/web/src/components/home/configurator-panel.test.tsx`

**Interfaces:**
- `demoQuote(material: DemoMaterial, preset: DemoPreset): { weightG: number; timeMin: number; priceIdr: number }` dengan `DemoMaterial = 'pla'|'petg'|'abs'|'tpu'`, `DemoPreset = 'detail'|'standar'|'cepat'|'kuat'`. Algoritma (data sintetis, bukan rumus harga M2): basis `stand-hp-meja.stl` PLA Standar = 41 g, 138 menit. `weightG = round(41 × density/1.24 × presetWeight)` dengan density PLA 1.24, PETG 1.27, ABS 1.04, TPU 1.21 dan presetWeight detail 1.0, standar 1.0, cepat 1.0, kuat 1.32; `timeMin = round(138 × presetTime × materialSpeed)` dengan presetTime detail 1.55, standar 1.0, cepat 0.82, kuat 1.3 dan materialSpeed PLA 1.0, PETG 1.15, ABS 1.05, TPU 1.8; `priceIdr = ceil((weightG × 220 + timeMin/60 × 9000 + 8780) / 500) × 500`. Wajib: `demoQuote('pla','standar')` → `{ weightG: 41, timeMin: 138, priceIdr: 38500 }`.
- `ConfiguratorPanel` (client): state material & preset, memakai `SwatchGroup`, `Segmented`, `CellGrid`, `Figure`, `Button`; menampilkan label "Contoh" + "slicing 34 dtk · 6/6 lolos"; menerima prop `userModel?: { name: string; sizeMm: [number, number, number] }` — bila ada, sel berat/waktu/harga menampilkan "—" dan catatan `home.panel.pendingSlicing`.
- `PlateFallback` — SVG pelat isometrik + model contoh seperti sketsa, dipakai sampai Task 5 dan sebagai fallback WebGL.
- `HomeWorkbench` (client) — satu-satunya pemegang state bersama: `material`, `preset`, `userModel`, dan satu `<input type="file" accept=".stl,.3mf,.obj">` tersembunyi yang dipicu tombol "Pilih file"; merender `ConfiguratorPanel` dan slot panggung (`PlateFallback` di Task 4, `PlateStage` di Task 5) dalam tata letak FIRST VIEWPORT. `page.tsx` tetap server component (hero + `HomeWorkbench` + band).
- Swatch: PLA Hijau (`forest`), PETG Bening (`paper`), ABS Plum (`plum`), TPU (`coral`). Preset: Detail 0,12 · Standar 0,20 · Cepat 0,24 · Kuat 35 %.

- [ ] **Step 1: Test gagal** — `demo-quote.test.ts`: nilai wajib di atas, setiap `priceIdr % 500 === 0`, `demoQuote('tpu','kuat').timeMin > demoQuote('pla','kuat').timeMin`; `configurator-panel.test.tsx`: pilih preset "Kuat" → teks harga berubah ke `Rp` + nilai `demoQuote('pla','kuat').priceIdr` berformat `id-ID`; dengan `userModel` → sel harga menampilkan "—".
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** mengikuti FIRST VIEWPORT di direction contract & sketsa terkunci (desktop) dan urutan HP (headline → panggung → panel → band). Header sticky dengan blur; `SearchField` membuka dialog di Task 6 (sementara no-op). Semua copy di messages ID+EN.
- [ ] **Step 4:** test PASS; `pnpm check` hijau; dev server + `shot` di 1440×900 dan 390×844 ke `.impeccable/review/m1-home-t4`; bandingkan dengan `docs/design/m1-beranda-pelat-cetak.html` dan perbaiki selisih komposisi.
- [ ] **Step 5: Commit** `feat(web): homepage composition with configurator and category band`.

### Task 5: Panggung pelat 3D (R3F) + drop file lokal

**Files:**
- Create: `apps/web/src/components/stage/{plate-stage,plate-scene,model-mesh,dimension-overlay}.tsx`, `apps/web/src/lib/load-model.ts`, `apps/web/public/samples/stand-hp-meja.stl` (salin dari `../plastix/samples/stand-hp-meja.stl`, model uji sintetis)
- Modify: `apps/web/src/components/home/home-workbench.tsx` (ganti slot fallback dengan `PlateStage`, sambungkan input file & drop ke `loadModel`, teruskan `userModel` ke panel), messages
- Test: `apps/web/src/lib/load-model.test.ts`, `apps/web/src/components/stage/plate-stage.test.tsx`

**Interfaces:**
- `loadModel(file: File): Promise<LoadedModel>` dengan `LoadedModel = { name: string; geometry: BufferGeometry; sizeMm: [number, number, number]; volumeMm3: number }`; melempar `ModelLoadError` ber-`code: 'unsupported-format'|'too-large'|'parse-failed'|'empty-geometry'`. Format: `.stl` (STLLoader), `.3mf` (3MFLoader, gabungkan mesh), `.obj` (OBJLoader); batas 100 MB (`104857600` byte).
- `PlateStage({ material: DemoMaterial, onModel: (m: {name, sizeMm}) => void })` (client) — muat `PlateScene` via `next/dynamic` `ssr:false`; render `PlateFallback` bila WebGL tidak tersedia (cek `getContext('webgl2')`) atau canvas error; seluruh panggung = drop target (dragenter → outline chartreuse putus-putus) yang memanggil handler file milik `HomeWorkbench`.
- `PlateScene` — pelat 256×256 mm (grid tiap 32 mm, garis margin 6 mm putus-putus chartreuse), model berwarna filamen terpilih, kamera isometrik dengan `Bounds` drei, putaran idle pelan (mati pada reduced-motion). **Revisi Saf (27 Nov):** pelat berbentuk siluet Bambu Smooth PEI Plate (referensi lokal `.tmp/FAP010Smooth_Build_Plate_*.webp` dan screenshot Bambu Studio di `.tmp/`): sudut membulat, tab pegangan dengan slot di tepi belakang, takik/strip label di tepi depan-kanan — tetapi **semua warna dari token Plastix** (pelat, latar, teks), bukan warna gambar contoh. Anotasi dimensi (garis ukur chartreuse + angka mm) dipertahankan seperti konsep.
- Momen khas (contract): saat model baru dimuat → model turun & mendarat (≤ 400 ms), garis ukur menggambar diri, angka menghitung naik selama progres cobalt; semua instan pada reduced-motion.

- [ ] **Step 1: Test gagal** — `load-model.test.ts`: STL ASCII kubus 10 mm (string di test) → `sizeMm` `[10,10,10]`, `volumeMm3 ≈ 1000`; `cube.step` → `code 'unsupported-format'`; `File` palsu 150 MB (ganti `size` lewat `Object.defineProperty`) → `'too-large'`; STL berisi teks acak → `'parse-failed'` atau `'empty-geometry'`. `plate-stage.test.tsx`: dengan `HTMLCanvasElement.prototype.getContext` mengembalikan `null` → fallback SVG (`getByRole('img', { name: /pelat/i })`) terender.
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** — Context7 untuk R3F `Canvas`, drei `Bounds`/`Grid`/`Html`, three `STLLoader`/`3MFLoader`/`OBJLoader`. Pesan error di messages (ID+EN).
- [ ] **Step 4:** test PASS; `pnpm check` + `pnpm --filter @plastix/web build` hijau; dev server: drop `stand-hp-meja.stl` dan `kotak-tutup-2-bagian.3mf` (dari `../plastix/samples/`) → ukuran tampil; `shot` 1440×900 dan 390×844 ke `.impeccable/review/m1-home-t5`.
- [ ] **Step 5: Commit** `feat(web): interactive P1S plate stage with local model preview`.

### Task 5b: Material terpisah dari warna + slot warna di pelat (multi-warna AMS)

Keputusan Saf (27 Nov): material dan warna dipilih terpisah (satu material punya banyak warna); tombol warna ada **di pelat** seperti Bambu Studio (label material + chip slot di tepi pelat, mengikuti perspektif pelat); multi-warna didukung lewat **AMS 4 slot**, hanya untuk **PLA dan PETG** (ABS, ASA, TPU satu warna).

**Files:**
- Create: `apps/web/src/lib/demo-filaments.ts` (data stok contoh — warna filamen adalah **data**, bukan token UI; kelak dari `Filament.colorHex` di DB M3), `apps/web/src/lib/model-colors.ts`, `apps/web/src/components/stage/slot-chips.tsx`
- Modify: `configurator-panel.tsx` (pilih material dengan `Segmented`: PLA, PETG, ABS, ASA, TPU — tanpa warna), `home-workbench.tsx` (state `slots: string[]` = id warna per slot), `plate-scene.tsx`/`model-mesh.tsx` (warna per bagian), `load-model.ts` (bagian & slot dari 3MF), `demo-quote.ts` (tambah `asa`), `apps/web/src/styles/tokens.test.ts` (izinkan hex hanya di `src/lib/demo-filaments.ts`), messages
- Test: `demo-filaments.test.ts`, `model-colors.test.ts`, `slot-chips.test.tsx`, `load-model.test.ts` (kasus 3MF multi-bagian)

**Interfaces:**
- `DEMO_FILAMENTS: Record<DemoMaterial, { id: string; label: string; hex: string }[]>` dengan `DemoMaterial = 'pla'|'petg'|'abs'|'asa'|'tpu'`; minimal PLA 8 warna (Hitam, Putih, Abu, Merah, Oranye, Kuning, Hijau, Biru), PETG 4 (Hitam, Putih, Bening, Biru), ABS 3, ASA 2, TPU 3; semua berlabel contoh di UI. `MULTICOLOR_MATERIALS = ['pla','petg']`, `MAX_SLOTS = 4`.
- `LoadedModel` bertambah `parts: { geometry: BufferGeometry; slot: number }[]` dan `slotCount: number` (1 untuk STL/OBJ). 3MF: baca bagian/objek dan penugasan ekstruder Bambu (`Metadata/model_settings.config`, atribut `extruder`) bila ada, serta `filament_colour` dari `Metadata/project_settings.config` sebagai warna awal slot; tanpa metadata → satu slot. Segmentasi cat per-segitiga (`paint_color`) di luar lingkup M1 → model tampil satu warna + catatan.
- `slotCount > 4` → `ModelLoadError` `code 'too-many-colors'`.
- `SlotChips({ material, slots, onChange })` — label material + chip per slot di tepi kanan-depan pelat (overlay HTML yang ditransformasi mengikuti perspektif pelat, atau drei `Html` di posisi tepi); klik chip → popover daftar warna `DEMO_FILAMENTS[material]` (radiogroup, keyboard); di HP chip tetap ≥ 44 px target sentuh.
- Material non-multi-warna (ABS/ASA/TPU) dengan model > 1 slot → semua bagian satu warna (slot 1) + catatan `home.stage.singleColorOnly`; kembali ke PLA/PETG memulihkan pilihan slot.
- Default demo (`stand-hp-meja.stl`) 1 slot; tombol "Coba file contoh multi-warna" memuat `public/samples/kotak-tutup-2-bagian.3mf` (2 bagian → 2 slot; salin dari `../plastix/samples/`). Model pihak ketiga di `.tmp/` hanya untuk uji lokal, tidak pernah disalin ke `public/`.
- Harga untuk model buatan pengguna tetap "—" (menunggu slicing; biaya purge multi-warna dihitung slicer di M4/M6).

- [ ] **Step 1: Test gagal** — data filamen (PLA ≥ 8, multi-warna hanya PLA/PETG), `model-colors` (pemetaan slot→warna, kolaps ke 1 slot untuk ABS), `slot-chips` (radiogroup, panah memilih warna, Esc menutup), `load-model` 3MF 2 bagian → `slotCount 2`, 3MF dengan 5 ekstruder → `'too-many-colors'`.
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** — Context7 untuk `3MFLoader` dan pembacaan zip (fflate/three `unzipSync`).
- [ ] **Step 4:** test PASS; `pnpm check` + build hijau; dev: muat `stand-hp-meja.stl`, `kotak-tutup-2-bagian.3mf`, dan dari `.tmp/` (`MiniDragon_2Colors_90cm.3mf`, `b-flexilizardcolored3mf.3mf`, `Cat - Fluffy Tails.stl`) → bagian & slot benar; `shot` 1440×900 dan 390×844 ke `.impeccable/review/m1-home-t5b`.
- [ ] **Step 5: Commit** `feat(web): separate material and colour, AMS colour slots on the plate`.

### Task 5c: Warna painting per segitiga (3MF Bambu/Prusa)

Keputusan Saf (27 Nov): pratinjau menampilkan model multi-warna yang diwarnai lewat *painting* (atribut `paint_color` per segitiga di 3MF Bambu Studio / `slic3rpe:mmu_segmentation` di PrusaSlicer), cara paling umum model multi-warna di MakerWorld. Contoh uji lokal: `.tmp/MiniDragon_2Colors_90cm.3mf`, `.tmp/b-flexilizardcolored3mf.3mf` (tidak pernah di-commit).

**Files:** Create `apps/web/src/lib/paint-segmentation.ts` (+ test); Modify `read-3mf.ts`, `load-model.ts`, messages (hapus/ubah catatan "warna painting tidak ditampilkan").

**Interfaces:**
- `decodePaint(code: string): PaintNode` — dekode string hex serialisasi `TriangleSelector` (format PrusaSlicer/Bambu: nibble status + pembagian rekursif) menjadi pohon pembagian; `splitTriangle(tri, node): { positions: number[]; state: number }[]` menghasilkan sub-segitiga dengan status (0 = ekstruder default bagian/objek, n = ekstruder n).
- `read-3mf` mengelompokkan segitiga (hasil pecahan) per ekstruder → `parts` per slot (maks. 4; > 4 → `too-many-colors`), memakai `filament_colour` untuk warna awal seperti Task 5b.
- Batas sumber daya (dari review 5b): lewati entri zip yang `originalSize` > 512 MB, anggaran total segitiga hasil pecahan ≤ 5 juta → bila lewat, jatuh ke warna mayoritas per segitiga + catatan.

- [ ] **Step 1: Test gagal** — dekode string uji kecil (segitiga utuh status 1; segitiga terbagi 4 dengan status campuran) → jumlah & status sub-segitiga benar; 3MF sintetis kecil dengan `paint_color` → `slotCount 2`; anggaran terlampaui → fallback mayoritas.
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** — rujuk sumber PrusaSlicer `TriangleSelector::deserialize` (format terbuka, AGPL — tulis ulang dari spesifikasi, jangan salin kode).
- [ ] **Step 4:** test PASS; `pnpm check` + build; dev: MiniDragon tampil 2 warna, kadal sesuai warnanya; `shot` ke `.impeccable/review/m1-home-t5c`.
- [ ] **Step 5: Commit** `feat(web): show painted multi-colour 3MF models on the plate`.

### Task 6: Interaksi & polish — Ctrl K, hover/focus, reveal, metadata, EN

**Files:**
- Create: `apps/web/src/components/home/command-dialog.tsx`
- Modify: `site-header.tsx`, `category-band.tsx`, `[locale]/layout.tsx` (metadata per locale + `alternates.languages`), messages
- Test: `apps/web/src/components/home/command-dialog.test.tsx`, `apps/web/messages/messages.test.ts`

**Interfaces:**
- `CommandDialog({ open, onOpenChange })` — `<dialog>` native, terbuka dengan Ctrl+K / Cmd+K atau klik `SearchField`; daftar item: navigasi (Library, Lacak pesanan, Cara kerja, Masuk) + 12 kategori PRD §7; filter teks tanpa peka huruf besar; panah atas/bawah memindah sorotan, Enter membuka `href`, Esc menutup & fokus kembali ke pemicu.
- `messages.test.ts`: kunci rekursif `id.json` dan `en.json` identik.

- [ ] **Step 1: Test gagal** — dialog: `userEvent.keyboard('{Control>}k{/Control}')` → dialog terbuka; ketik "organ" → satu item "Organizer & Penyimpanan"; `{Escape}` → tertutup dan fokus kembali; messages: set kunci sama.
- [ ] **Step 2:** jalankan → FAIL.
- [ ] **Step 3: Implementasi** + polish menurut craft floor: hover sel (outline inset aksen, latar raised), sapuan pada tombol utama, `Reveal` pada band kategori, state focus-visible semua kontrol, `::selection`/scrollbar sudah dari Task 2; terjemahan EN lengkap untuk seluruh copy.
- [ ] **Step 4:** test PASS; `pnpm check` + build hijau; dev server: `shot` 1440×900 dan 390×844 ke `.impeccable/review/m1-home-t6`.
- [ ] **Step 5: Commit** `feat(web): command palette, interaction polish, metadata and English copy`.

### Task 7: Finish impeccable (controller, bukan subagent implementer)

- [ ] Jalankan dev server; `impeccable first-viewport http://localhost:3000/ --thesis <selector panggung> --action <selector "Pilih file"> --capture .impeccable/review`; validasi capture (motion settle).
- [ ] `impeccable detect --json` pada `apps/web/src`; perbaiki temuan mekanis.
- [ ] Spawn `impeccable-finish-reviewer` dengan paket input new-work.md §7 (code-led; image generation ada tetapi tidak dipakai; sketsa terkunci sebagai referensi kritik).
- [ ] Tindak lanjuti disposisi (fix/rebuild/recapture/ship) sesuai new-work.md.
- [ ] Spawn `impeccable-documenter` → `DESIGN.md` + `.impeccable/design.json`; verifikasi keduanya ada dan bertoken.
- [ ] Commit, push, PR `M1 · Arah desain` (base: `m0/fondasi` sampai PR #1 di-merge), checkpoint Saf.

## Gerbang M1 (selesai bila)

- Beranda `/` dan `/en` terbangun sesuai direction contract, lolos finish review impeccable (disposisi `ship`).
- `DESIGN.md` + `.impeccable/design.json` tertulis dari hasil build.
- CI hijau (lint, typecheck, test, build).
- Saf menyetujui beranda dan halaman primitif.
