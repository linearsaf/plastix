# M6 · Workspace Upload — Implementation Plan

> Eksekusi inline (superpowers:executing-plans), tanpa subagent. TDD; `pnpm check` hijau sebelum tiap commit. Langkah memakai checkbox (`- [ ]`).

**Goal:** pelanggan (anonim boleh) mengunggah STL/3MF/OBJ di `/unggah`, melihat modelnya di pelat P1S, mengatur orientasi/skala/material/warna/preset/jumlah, lalu mendapat berat, waktu, dan harga (berlabel sementara) dari slicing nyata, dengan progres langsung dan alasan jelas bila perlu review atau ditolak.

**Architecture:** browser menghitung sha256 dan mengurai model di Web Worker; upload lewat URL bertanda (fs saat dev, R2 di produksi); `POST /api/uploads` → PUT file → `complete` (cek ukuran nyata). `POST /api/quotes` mengantre job slice (`@plastix/queue`); progres dialirkan lewat SSE dari `QueueEvents`; hasil = `slice_results` + assessment + harga `computeLinePrice` dari `pricing_configs` terbaru (draf → `provisional`). Sandbox mencetak 3MF multi-objek sebagai satu pelat (mode "bersama"); mode "pisah" memecah objek di browser menjadi file sendiri.

**Tech Stack:** Next.js 16 route handlers + SSE, R3F (panggung M1), Web Worker, Web Crypto, `@plastix/{auth,db,queue,storage,core}`, BullMQ `QueueEvents`, Python sandbox (trimesh), Vitest + Testing Library + Testcontainers, Playwright.

**Spec:** PRD §4–§6 (alur upload, 6 pemeriksaan, workspace, cache key, harga), master plan Q7 Q18 Q24, DESIGN.md, ADR 0001/0003/0006, backlog M6; keputusan Saf 28 Nov: harga draf berlabel sementara, M6 satu warna (multi-warna = M6b), 3MF multi-objek dipilih pelanggan (pisah/bersama), workspace di `/unggah`.

## Global Constraints

- File ≤ 100 MB; format `stl`, `3mf`, `obj`. Centang pernyataan hak wajib sebelum upload.
- Upload berjalan dengan sesi (anonim dibuat saat dibutuhkan: `ensureAnonymousSession`). Model hanya bisa dibaca/dipakai pemiliknya (dan staf).
- Rate limit upload (Valkey): 20/jam per IP untuk anonim, 60/jam per akun; quote 120/jam per sesi.
- Upload yang tidak dipesan kedaluwarsa 30 hari (`model_files.expires_at`; penghapusan oleh job M9).
- Cache key PRD §5 (sha256 + material + preset + nozzle + skala + orientasi + versi profil) tidak berubah; mode "bersama" tetap satu `model_file`.
- Harga: `computeLinePrice` dengan konfigurasi terbaru; bila `isConfigured=false` → hasil `provisional: true`, label "Harga sementara" di UI. Tanpa harga di luar hasil slicing nyata.
- Panel hasil bertinggi tetap (tanpa layout shift); reduced-motion dihormati; target sentuh ≥ 44 px; workspace mobile-first.
- Satu warna per item (multi-warna AMS = M6b; pratinjau slot M1 tetap, tapi harga untuk 1 filamen).

## Review Focus

1. Model milik orang lain (id ditebak) diminta lewat `/api/quotes` atau dibaca lewat URL storage → 404, tidak bocor.
2. File yang diunggah berbeda dari yang di-hash browser (ukuran atau sha256) → ditolak dengan alasan, bukan di-slice.
3. Koneksi SSE putus/ditutup saat slicing → halaman tersambung ulang ke job yang sama (id deterministik) tanpa job baru.
4. Model miring 45° atau bertumpu di titik → auto-orient menaruh sisi datar terbesar di bawah; orientasi yang dikirim = yang dilihat.
5. Model 2 mm (satuan cm/inci) atau 3 m → prompt satuan sebelum slicing, bukan harga absurd.

---

### Task 1: Upload API + route storage `fs`

**Files:** `apps/web/src/app/api/uploads/route.ts`, `apps/web/src/app/api/uploads/[id]/complete/route.ts`, `apps/web/src/app/api/storage/{upload,download}/route.ts`, `apps/web/src/lib/server/{storage.ts,rate-limit.ts,uploads.ts}` + tests; `packages/env` (`uploadLimits` bila perlu).

**Interfaces — Produces:** `POST /api/uploads` `{ filename, sizeBytes, sha256, format, rightsConfirmed: true }` → `201 { modelFileId, upload: UploadTarget }` (401 tanpa sesi, 413 > 100 MB, 415 format, 429 rate limit, 400 tanpa centang hak). `PUT /api/storage/upload?token=` (fs: verifikasi token, tegakkan `maxBytes` saat streaming, `Content-Type` sesuai token). `POST /api/uploads/:id/complete` → `verifyUploadSize` + cocokkan `sizeBytes` → `200 { ok: true }` / `422 { reason }`. `GET /api/storage/download?token=`. `canAccessModel(session, modelFile)`.

- [ ] Tests (Testcontainers Postgres + Valkey, fs storage temp, `getSession` disuntik): owner anonim membuat upload; pengguna lain → 404 pada `complete`; ukuran berbeda → 422 dan objek dihapus; > 100 MB → 413; tanpa centang → 400; ke-21 dalam satu jam dari IP anonim → 429; PUT melebihi `maxBytes` diputus dan tidak ada file; token kedaluwarsa → 403.
- [ ] FAIL → implement → PASS → commit `feat(web): signed uploads with size checks, ownership and rate limits`.

### Task 2: Sandbox — satu pelat untuk mode "bersama", area cetak nyata

**Files:** `services/slicer-sandbox/{assess.py,mesh_analyzer.py,bambu_runner.py}` + tests; `apps/worker/src/slicer/protocol.ts`.

**Interfaces — Produces:** `assess_and_slice` menggabungkan semua objek menjadi satu mesh (posisi relatif dari 3MF dipertahankan) dan men-slice sekali (`slices` berisi 1 entri, `part_index` 0); `analysis.parts` tetap per objek untuk informasi. Pemeriksaan dimensi memakai area cetak nyata dari profil mesin (`printable_area` − `bed_exclude_area` − brim, `printable_height`) di samping aturan PRD 250 mm; `max_scale` dihitung terhadap yang lebih kecil.

- [ ] Tests: 3MF 2 objek → 1 slice dengan berat ≈ jumlah dua slice terpisah (±15 %); kubus 240 mm → `dimensions_vs_printer` WARN `needs_scale` dengan `max_scale` < 1 (bukan lagi lolos lalu ditolak slicer); kubus 200 mm tetap PASS.
- [ ] FAIL → implement → PASS (pytest di container) → commit `feat(slicer): one plate per upload and real printable area`.

### Task 3: Worker — verifikasi sha256 + sesi anonim di job

**Files:** `apps/worker/src/slice/processor.ts` + test.

- [ ] Test: file di storage berbeda sha256 dari `model_files.sha256` → outcome `REJECT` "file berubah setelah diunggah", sandbox tidak dipanggil.
- [ ] Implement (hash saat streaming ke job dir) → PASS → commit `feat(worker): verify the uploaded file hash before slicing`.

### Task 4: Quote API + SSE

**Files:** `apps/web/src/app/api/quotes/route.ts`, `apps/web/src/app/api/quotes/[jobId]/route.ts`, `apps/web/src/app/api/quotes/[jobId]/events/route.ts`, `apps/web/src/lib/server/{quotes.ts,price.ts,queue.ts}` + tests.

**Interfaces — Produces:** `POST /api/quotes` `{ modelFileId, materialCode, presetCode, filamentId, nozzleMm, scaleFactorBp, rotationDeg }` → `202 { jobId }` (pakai `enqueueSlice`, id deterministik; akses dicek). `GET /api/quotes/:jobId` → `{ state: 'queued'|'active'|'done'|'failed', progress?: SliceProgress, result?: QuoteResult }`. `GET …/events` (SSE): `progress` dan `done`/`failed`, keepalive 15 s, ditutup pada `request.signal` abort. `QuoteResult = { status, checks, parts, weightG, printTimeSeconds, priceIdr?, provisional, expiresAt, reason? }` — `priceIdr` hanya untuk PASS/WARN dengan slice.
- `quotePrice(db, { sliceResultId, filamentId, quantity }) -> { priceIdr, provisional }` memakai `computeLinePrice` dan `timeCorrectionFactor` printer.

- [ ] Tests (Postgres + Valkey, worker palsu yang menyelesaikan job): job milik orang lain → 404; job identik dua kali → jobId sama; SSE mengirim `progress` lalu `done` dengan harga; konfigurasi draf → `provisional: true`; REJECT/MANUAL_REVIEW → tanpa harga, dengan alasan; klien tersambung ulang setelah selesai → `GET` langsung memberi hasil.
- [ ] FAIL → implement (Context7: Next.js route handler streaming, BullMQ `QueueEvents`) → PASS → commit `feat(web): quote API with live slicing progress over SSE`.

### Task 5: Pipeline model di browser

**Files:** `apps/web/src/lib/model/{parse.worker.ts,parse-client.ts,orient.ts,units.ts,hash.ts,split.ts}` + tests; pindah parsing M1 (`load-model.ts`, `read-3mf.ts`) ke worker.

**Interfaces — Produces:** `parseModel(file) -> Promise<ParsedModel>` (worker; `objects[]` dengan geometri + bbox, `painted` flag); `autoOrient(geometry) -> [x,y,z]` (sisi datar terbesar dari convex hull di bawah, stabil); `onFace(geometry, faceIndex)`, `rotate90(axis)`; `unitSuspicion(bboxMm) -> null | { kind: 'small'|'large', suggestions: number[] }`; `sha256(file)` (Web Crypto, streaming per 8 MB); `splitObjects(parsed) -> File[]` (STL biner per objek, untuk mode "pisah").

- [ ] Tests: kotak miring 45° → auto-orient memberi tinggi = sisi terkecil; piramida → alas di bawah; kubus 2 mm → `small` dengan saran 10 dan 25,4; sha256 file 20 MB sama dengan `node:crypto`; 3MF 2 objek → 2 file STL yang masing-masing terurai lagi; parsing tidak memblokir main thread (worker dipakai; fallback main thread bila Worker tidak ada).
- [ ] FAIL → implement → PASS → commit `feat(web): model parsing in a worker, auto-orient, units and hashing`.

### Task 6: Workspace `/unggah`

**Files:** `apps/web/src/app/[locale]/unggah/page.tsx`, `apps/web/src/components/workspace/*` (dropzone, rights-check, objects-choice dialog, object-list, orientation-tools, settings-panel, result-panel, progress, checks-list), messages `workspace.*`; beranda: "Pilih file"/drag-drop membawa file ke `/unggah`.

**Interfaces — Consumes:** Task 1 (upload), Task 4 (quote + SSE), Task 5 (pipeline), panggung M1 (`PlateStage`), `ensureAnonymousSession`.

- [ ] Skill: `impeccable` (layout workspace sesuai DESIGN.md), `modern-web-guidance` (drag-drop file, dialog, progres), `mobile-native` (bottom sheet panel di HP).
- [ ] Tests (Testing Library, API palsu): centang hak wajib sebelum file diterima; 3MF multi-objek → dialog pisah/bersama, "pisah" membuat N item; prompt satuan muncul untuk model 2 mm dan mengubah skala; ganti preset → quote baru, panel hasil tidak berubah tinggi; progres fase tampil lalu hasil (berat, waktu, harga + label "Harga sementara"); MANUAL_REVIEW → alasan + "kami tinjau", tanpa harga; REJECT → alasan + unggah ulang; `needs_scale` → tombol "Skala ke X %"; reload saat slicing → tersambung ulang (jobId di URL `?q=`).
- [ ] FAIL → implement → PASS → screenshot 390/1440 → commit `feat(web): upload workspace with live quote`.

### Task 7: E2E #1 + dokumen

**Files:** `apps/web/e2e/upload-to-price.spec.ts`, `apps/web/playwright.config.ts`, `.github/workflows/ci.yml` (job `e2e`), `docs/plans/backlog.md`, `CLAUDE.md`.

- [ ] Playwright: buka `/unggah` → centang hak → unggah STL contoh hasil skrip (kubus 20 mm) → progres → harga sementara tampil ≤ 60 detik. Lokal: stack dev (compose + worker + web). CI: job `e2e` (compose postgres/valkey/sandbox + worker + `next start`, transport socket).
- [ ] Backlog: sisa (M6b multi-warna; tombol keranjang M8; job retensi M9). Commit `test(e2e): upload to price`.

Gerbang M6: E2E #1 hijau lokal dan di CI; `pnpm check` hijau.
