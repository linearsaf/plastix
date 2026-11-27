# M4 · Pipeline Slicing — Implementation Plan

> Eksekusi inline (superpowers:executing-plans), tanpa subagent. TDD; `pnpm check` hijau sebelum tiap commit. Langkah memakai checkbox (`- [ ]`).

**Goal:** model upload atau katalog di-slice nyata oleh Bambu Studio CLI di sandbox terisolasi, lewat antrean berprioritas, dengan hasil (berat, waktu, G-code) tersimpan di DB dan storage serta progres yang bisa diikuti.

**Architecture:** `services/slicer-sandbox` (Python, Ubuntu 24.04, Bambu Studio AppImage, tanpa jaringan) menerima satu request JSON dan mengembalikan satu respons JSON. `apps/worker` memanggilnya lewat `SlicerTransport` (Unix socket di Linux/CI/prod, `docker exec -i` di dev Windows; ADR 0001). `packages/queue` memegang nama antrean, prioritas, skema data job, dan cache key; web (M6/M7) memakai paket yang sama untuk enqueue.

**Tech Stack:** Python 3.12 + trimesh/manifold3d + pytest; Bambu Studio CLI (versi dipin); BullMQ 6 + Valkey 9; Drizzle (`@plastix/db`); `@plastix/storage`; zod 4; Vitest 5 + Testcontainers.

**Spec:** PRD §5–§6 (slicing, harga dari hasil slicing), master plan (Q5, Q8, Q18, peta port), ADR 0001, ADR 0003, backlog M4.

## Global Constraints

- Printer: Bambu Lab **P1S**, volume 256 × 256 × 256 mm, margin 6 mm; nozzle 0,2/0,4/0,6/0,8; kode preset `detail` (0,12 mm), `standar` (0,20), `cepat` (0,24), `kuat` (0,20, dinding 4, infill 35 %); material `PLA|PETG|ABS|ASA|TPU`.
- Sandbox: `network_mode: none`, user non-root 10001, `cap_drop: [ALL]`, `read_only: true` (tmpfs untuk `/tmp`), `pids_limit`, batas memori; hanya membaca/menulis di `/var/slicer-jobs`.
- Cache key = sha256 file + material + preset + nozzle + skala (basis poin) + orientasi + versi profil (Q18). Orientasi dinormalisasi (derajat mod 360, `auto` bila tanpa rotasi).
- Prioritas BullMQ: upload pelanggan `1`, pre-slice katalog `10` (angka kecil = didahulukan). Pre-slice hanya kombinasi dikurasi: PLA × 4 preset + PETG × `standar` (ADR 0003).
- Batas: file ≤ 100 MB (`verifyUploadSize`), slicing timeout 300 detik; gerbang M4: file ≤ 20 MB selesai ≤ 60 detik.
- Multi-warna AMS **tidak** di M4 (satu filamen per slice); kontrak ditambah di M6 (backlog).
- Tanpa default env: `SLICER_TRANSPORT` wajib (`socket|docker-exec`).

## Review Focus

1. Model yang pas di batas volume (256 − 2×6 = 244 mm) harus PASS; 244,1 mm harus memberi rekomendasi skala, bukan REJECT diam-diam. → test pytest di Task 2.
2. Slicer hang atau crash → job berakhir `MANUAL_REVIEW` dengan alasan, tanpa retry berulang yang menyumbat antrean. → test worker di Task 6 (`UnrecoverableError` untuk hasil sandbox, retry hanya untuk error transport).
3. Dua job identik bersamaan → satu baris `slice_results` (upsert `onConflictDoNothing` pada cache key) dan keduanya mendapat hasil yang sama. → test integrasi di Task 6.
4. Arsip 3MF jahat (path traversal, zip bomb) atau path job di luar `/var/slicer-jobs` → REJECT, tidak ada file tertulis di luar job dir. → pytest Task 2 + test transport Task 4.
5. Rotasi `[0, 0, 360]` dan tanpa rotasi menghasilkan cache key yang sama; `[0, 0, 90]` berbeda. → test Task 5.

---

### Task 1: Image sandbox + runner Bambu untuk P1S

**Files:**
- Create: `services/slicer-sandbox/{Dockerfile,requirements.txt,pytest.ini,bambu_runner.py,runner.py,profiles/README.md}`, `services/slicer-sandbox/tests/{conftest.py,test_bambu_runner.py}`
- Port dari: `../plastix/services/slicer-sandbox/` (ganti P2S → P1S, kode preset baru)

**Interfaces:**
- Produces (protokol, satu objek JSON per request, satu per respons, diakhiri `\n`):
  - `{"action":"health"}` → `{"ok":true,"bambu_version":str,"profile_version":str}`; `profile_version` = `"<bambu_version>+<12 hex sha256 isi /profiles>"` (`"<bambu_version>+stock"` bila kosong).
  - `{"action":"slice","input_path","output_dir","nozzle_mm","material","preset","timeout_seconds"}` → `{"ok":true,"slice":{status:"PASS"|"MANUAL_REVIEW", weight_grams, print_time_seconds, filament_meters, layer_count, slicer_warnings[], output_3mf_path, profile_version, elapsed_ms}}`; error → `{"ok":false,"error":str}`.
  - `runner.py --serve` (Unix socket `SLICER_IPC_SOCKET`) dan `runner.py --stdin` (satu request dari stdin, respons ke stdout; untuk `docker exec -i`).

- [ ] **Step 1: Pin versi Bambu Studio** — ambil rilis Linux Ubuntu 24.04 terbaru dari GitHub releases `bambulab/BambuStudio`, tulis URL + sha256 sebagai `ARG` di Dockerfile, verifikasi checksum saat build.
- [ ] **Step 2: Write failing tests** `tests/test_bambu_runner.py`:
  - `test_resolves_p1s_profiles_for_every_nozzle_and_preset`: untuk tiap nozzle × preset × material, `resolve_profiles()` mengembalikan machine `Bambu Lab P1S <n> nozzle`, process yang `compatible_printers`-nya memuat nama machine dengan `layer_height` sesuai preset (0,2 mm nozzle: layer terdekat yang tersedia), filament yang kompatibel dan `filament_type` = material.
  - `test_slices_20mm_cube_pla_standar`: hasil `PASS`, `weight_grams` 1–10, `print_time_seconds` > 0, file `.gcode.3mf` ada.
  - `test_kuat_uses_more_filament_than_standar` (infill 35 %, dinding 4).
  - `test_health_reports_profile_version_that_changes_with_profiles` (tulis file ke `/profiles` sementara via env `SLICER_PROFILES_DIR`).
  - `test_timeout_returns_manual_review` (`timeout_seconds=1` pada model besar).
  - `test_runs_without_display`: `DISPLAY` tidak di-set dan tidak ada Xvfb → slice tetap `PASS` (membuktikan Xvfb tak perlu; bila gagal, runner memakai `xvfb-run -a` dan test diubah jadi memeriksa wrapper itu).
- [ ] **Step 3: Run** `docker build -t plastix-slicer-sandbox services/slicer-sandbox && docker run --rm --network none plastix-slicer-sandbox pytest -q tests/test_bambu_runner.py` → FAIL.
- [ ] **Step 4: Implement** `resolve_profiles(nozzle_mm, material, preset) -> Profiles` dengan memindai `resources/profiles/BBL/{machine,process,filament}` dan menyaring `compatible_printers` (bukan nama file tertebak); `run_bambu_slice(...)` port dari lama (flatten `inherits`, bed default `Textured PEI Plate`, override `kuat`, kill process group saat timeout, `--orient 0` karena orientasi diterapkan di Task 2); `health()`; `runner.py` dengan `--serve` dan `--stdin`, semua path divalidasi di dalam `SLICER_JOBS_DIR`.
- [ ] **Step 5: Run** perintah Step 3 → PASS.
- [ ] **Step 6: Commit** `feat(slicer): Bambu Studio sandbox image with P1S profile resolution`.

### Task 2: Analisis mesh + `assess_and_slice` dengan orientasi & skala

**Files:**
- Create: `services/slicer-sandbox/mesh_analyzer.py`, `services/slicer-sandbox/tests/test_mesh_analyzer.py`, `services/slicer-sandbox/tests/fixtures.py` (generator mesh trimesh; tanpa file model pihak ketiga)
- Modify: `services/slicer-sandbox/runner.py` (action `assess_and_slice`)

**Interfaces:**
- Consumes: `run_bambu_slice` (Task 1).
- Produces: `{"action":"assess_and_slice", input_path, output_dir, nozzle_mm, material, preset, scale_factor, rotation_deg: [x,y,z] | null, build_volume_mm:[256,256,256], safety_margin_mm:6, timeout_seconds}` → `{"ok":true, overall_status:"PASS"|"WARN"|"MANUAL_REVIEW"|"REJECT", analysis:{status, checks:[{code, status, message, details}], parts:[{part_index, part_name, dims_mm:[x,y,z], volume_cm3, face_count, is_repaired}]}, slices:[{part_index, ...slice Task 1} | {part_index, status:"SKIPPED", reason}]}`. Kode check: `file_readable`, `dimensions_vs_printer`, `unit_suspect`, `manifold`, `thin_wall`, `material_supported`.

- [ ] **Step 1: Write failing tests** (pytest, di image):
  - `test_cube_at_exact_usable_size_passes` (244 mm) dan `test_cube_just_over_recommends_scale` (244,1 mm → `dimensions_vs_printer` WARN dengan `details.needs_scale=true` dan `details.max_scale`, slice `SKIPPED`).
  - `test_tiny_model_flags_unit_suspect` (kubus 2 mm → saran ×25,4 / ×10).
  - `test_non_manifold_is_repaired_or_manual_review`, `test_corrupt_stl_rejected`, `test_thin_wall_warns_for_nozzle`.
  - `test_3mf_with_traversal_entry_rejected` dan `test_3mf_zip_bomb_rejected` (total uncompressed > 1 GB atau rasio > 100 → REJECT, tidak ada file tertulis di luar `output_dir`).
  - `test_multi_object_3mf_split_into_parts` (2 objek → 2 parts, 2 slices).
  - `test_rotation_applied_before_slicing`: balok 100×20×10, `rotation_deg=[0,90,0]` → `dims_mm` ≈ `[10,20,100]` dan tinggi cetak ikut berubah; `null` → orientasi asli.
  - `test_scale_factor_applied` (0,5 → dims setengah).
  - `test_paths_outside_jobs_dir_rejected` (`input_path=/etc/passwd` → `ok:false`).
- [ ] **Step 2: Run** `docker run --rm --network none plastix-slicer-sandbox pytest -q tests/test_mesh_analyzer.py` → FAIL.
- [ ] **Step 3: Implement** port `analyze_model_file` dari lama; rotasi (derajat XYZ, lalu `ensure-on-bed` = translate min Z ke 0) dan skala diterapkan ke mesh sebelum cek dimensi dan sebelum STL slicing ditulis; guard zip (traversal, jumlah entri, ukuran total, rasio).
- [ ] **Step 4: Run** → PASS (Task 1 juga tetap PASS).
- [ ] **Step 5: Commit** `feat(slicer): mesh checks, orientation and scale before slicing`.

### Task 3: Service compose + CI sandbox

**Files:**
- Modify: `docker-compose.yml`, `.github/workflows/ci.yml`, `docs/plans/backlog.md`
- Create: `scripts/check-compose.mjs` (guard compose)

**Interfaces:**
- Produces: service `slicer-sandbox` (image `plastix-slicer-sandbox`, `command: python3 /app/runner.py --serve`, volume `slicer_jobs:/var/slicer-jobs`, bind `${SLICER_IPC_HOST_DIR:-./.slicer-ipc}:/run/slicer-ipc`, bind `${SLICER_JOBS_HOST_DIR:-./.slicer-jobs}:/var/slicer-jobs` untuk dev), healthcheck `python3 /app/runner.py --health`.

- [ ] **Step 1: Write failing check** `scripts/check-compose.mjs`: (a) `docker compose config` tanpa env gagal dengan pesan `isi … di .env`; (b) dengan env dummy, tiap port ter-publish ber-`host_ip: 127.0.0.1`; (c) `slicer-sandbox` punya `network_mode: none`, `cap_drop: [ALL]`, `read_only: true`, `user: "10001:10001"`, tanpa `ports`.
- [ ] **Step 2: Run** `node scripts/check-compose.mjs` → FAIL (service belum ada).
- [ ] **Step 3: Implement** service di compose (+ `start_period` healthcheck Meilisearch dari backlog), `.gitignore` untuk `.slicer-ipc/` dan `.slicer-jobs/`; job CI `sandbox` (timeout 30 menit): `docker/build-push-action` dengan cache `type=gha`, lalu `pytest` di container `--network none`, lalu `node scripts/check-compose.mjs`.
- [ ] **Step 4: Run** `node scripts/check-compose.mjs` → PASS; `pnpm infra:up` → `slicer-sandbox` healthy.
- [ ] **Step 5: Commit** `feat(infra): isolated slicer-sandbox service and CI sandbox job`.

### Task 4: `SlicerTransport` (socket + docker exec)

**Files:**
- Create: `apps/worker/{package.json,tsconfig.json,vitest.config.ts}`, `apps/worker/src/slicer/{protocol.ts,transport.ts,socket-transport.ts,docker-exec-transport.ts,create-transport.ts,jobs-dir.ts}`, tests `apps/worker/src/slicer/{transport.test.ts,contract.integration.test.ts}`
- Modify: `packages/env/src/schemas.ts` (+ test), `.env.example`

**Interfaces:**
- Consumes: protokol Task 1–2.
- Produces:
  - `slicerEnv` (discriminated `SLICER_TRANSPORT`): `socket` → `SLICER_SOCKET_PATH`, `SLICER_JOBS_DIR` (path yang sama di worker dan sandbox); `docker-exec` → `SLICER_CONTAINER`, `SLICER_JOBS_HOST_DIR` (absolut), `SLICER_JOBS_SANDBOX_DIR` (default `/var/slicer-jobs`).
  - `protocol.ts`: zod `healthResponse`, `assessAndSliceRequest`, `assessAndSliceResponse` (snake_case dari Python dipetakan ke camelCase: `AssessAndSliceResult`).
  - `interface SlicerTransport { health(): Promise<SlicerHealth>; assessAndSlice(req: AssessAndSliceInput, signal?: AbortSignal): Promise<AssessAndSliceResult> }`.
  - `class SlicerTransportError extends Error` (`code: 'unreachable' | 'protocol' | 'timeout' | 'remote'`) — hanya error ini yang di-retry worker.
  - `createJobsDir(env) -> { create(jobId): Promise<{ hostDir, sandboxDir }>, remove(jobId) }` (menerjemahkan path host ↔ sandbox).
  - `createSlicerTransport(env: SlicerEnv): SlicerTransport`.

- [ ] **Step 1: Write failing tests** `transport.test.ts` (tanpa Docker; server palsu `node:net` di socket temp — named pipe `\\.\pipe\…` di Windows):
  - `parses a PASS response into camelCase`, `maps ok:false to SlicerTransportError code remote`, `rejects malformed JSON with code protocol`, `times out with code timeout and destroys the socket`, `rejects when the socket is missing with code unreachable`.
  - docker exec: proses palsu (`spawn` disuntik) → `writes one JSON line to stdin and parses stdout`, `non-zero exit is unreachable`.
  - `jobs-dir translates host to sandbox paths and refuses ids with path separators`.
  - Env: `slicerEnv` menolak tanpa `SLICER_TRANSPORT`, menerima kedua bentuk.
- [ ] **Step 2: Run** `pnpm --filter @plastix/worker test` → FAIL.
- [ ] **Step 3: Implement** transport (satu request per koneksi/proses, batas respons 4 MB, timeout = `timeout_seconds + 30` s).
- [ ] **Step 4: Write contract test** `contract.integration.test.ts`: dijalankan untuk transport yang dikonfigurasi env (`SLICER_TRANSPORT`), skip bila sandbox tidak terjangkau kecuali `REQUIRE_SLICER=1`; kasus: `health` → `profileVersion` tidak kosong; kubus 20 mm PLA `standar` → `PASS`, berat 1–10 g. CI menjalankannya dua kali (socket dan docker-exec) di job `sandbox`; turbo `passThroughEnv` + `SLICER_*`, `REQUIRE_SLICER`.
- [ ] **Step 5: Run** unit + contract (lokal: docker-exec) → PASS.
- [ ] **Step 6: Commit** `feat(worker): SlicerTransport over unix socket and docker exec`.

### Task 5: `@plastix/queue` — antrean, prioritas, cache key

**Files:**
- Create: `packages/queue/{package.json,tsconfig.json}`, `packages/queue/src/{index.ts,names.ts,jobs.ts,cache-key.ts,connection.ts}`, tests `cache-key.test.ts`, `queue.integration.test.ts`

**Interfaces:**
- Produces:
  - `QUEUE_SLICE = 'slice'`; `PRIORITY = { upload: 1, preslice: 10 } as const`.
  - zod `sliceJobData`: `{ modelFileId: uuid, materialCode, presetCode, nozzleMm, scaleFactorBp: int 1000–40000, rotationDeg: [n,n,n] | null, source: 'upload' | 'preslice' }`.
  - `normalizeRotation(r: [number,number,number] | null): string` → `'auto'` atau `'x,y,z'` (mod 360, dibulatkan 0,1°, `0,0,0` → `'auto'`).
  - `sliceCacheKey({ sha256, materialCode, presetCode, nozzleMm, scaleFactorBp, orientation, profileVersion }): string` (sha256 hex dari JSON terurut).
  - `createSliceQueue(valkeyUrl)`, `enqueueSlice(queue, data)` → `jobId` deterministik = `slice:<sha256 data ternormalisasi>` (job identik tidak ganda selama masih antre).
  - `CURATED_PRESLICE: ReadonlyArray<{ materialCode, presetCode }>` = PLA × `detail|standar|cepat|kuat` + PETG × `standar`.

- [ ] **Step 1: Write failing tests**: `normalizeRotation([0,0,360]) === normalizeRotation(null) === 'auto'`, `[0,0,90]` → `'0,0,90'`, `[-90,0,0]` → `'270,0,0'`; `sliceCacheKey` stabil terhadap urutan properti dan berubah bila `profileVersion` berubah; `sliceJobData` menolak skala di luar 1000–40000; integrasi (Testcontainers `valkey/valkey:9-alpine`): job preslice yang masuk lebih dulu diproses **setelah** job upload; enqueue dua kali data identik → satu job.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (Context7 BullMQ 6: `Queue.add` opsi `priority`, `jobId`, `removeOnComplete`). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(queue): slice queue with priorities, dedup and cache key`.

### Task 6: Worker slice processor

**Files:**
- Create: `apps/worker/src/{index.ts,env.ts}`, `apps/worker/src/slice/{processor.ts,persist.ts,progress.ts}`, tests `apps/worker/src/slice/processor.integration.test.ts`

**Interfaces:**
- Consumes: `SlicerTransport` (Task 4), `sliceJobData`/`sliceCacheKey`/`QUEUE_SLICE` (Task 5), `@plastix/db` (`modelFiles`, `sliceResults`, `assessments`, `materials`, `qualityPresets`, `printerNozzles`, `printers`), `@plastix/storage` (`buildSliceOutputKey`).
- Produces:
  - `processSlice(job, deps: { db, storage, transport, jobsDir }) -> Promise<SliceOutcome>`; `SliceOutcome = { status: 'PASS'|'WARN'|'MANUAL_REVIEW'|'REJECT', sliceResultIds: string[], cacheHit: boolean }`.
  - Progres `job.updateProgress({ phase: 'queued'|'download'|'analyze'|'slice'|'upload'|'done', pct: 0–100 })` (dikonsumsi SSE di M6).
  - `startWorker(env)` (concurrency 1, graceful shutdown pada SIGTERM/SIGINT).

- [ ] **Step 1: Write failing tests** (Postgres + Valkey Testcontainers, storage `fs` temp, transport palsu):
  - `cache hit skips the sandbox` (baris `slice_results` dengan cache key sama sudah ada → transport tidak dipanggil, `cacheHit: true`).
  - `PASS stores slice_results, assessment and G-code` (berat, waktu, `profileVersion`, `orientationHash`, `outputStorageKey` ada di storage).
  - `two identical jobs in parallel leave one slice_results row`.
  - `MANUAL_REVIEW from sandbox ends the job without retry` (`UnrecoverableError`, assessment `MANUAL_REVIEW`).
  - `transport unreachable is retried` (attempts 3, backoff eksponensial).
  - `jobs dir is removed afterwards, also on failure`.
  - `missing or deleted model file ends as REJECT`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `processSlice` (unduh dari storage ke jobs dir → `health()` untuk `profileVersion` → cek cache → `assessAndSlice` → upload `.gcode.3mf` → transaksi insert assessment + `slice_results` `onConflictDoNothing` lalu select ulang). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(worker): slice processor with cache, persistence and progress`.

### Task 7: Pre-slice katalog + gerbang M4

**Files:**
- Create: `apps/worker/src/slice/preslice.ts` (+ test), `apps/worker/src/scripts/slice-sample.ts`, `docs/adr/0006-slicer-sandbox-runtime.md`
- Modify: `docs/plans/backlog.md`, `docs/plans/00-master-plan.md` (peta: `packages/queue`), `CLAUDE.md`

**Interfaces:**
- Consumes: `CURATED_PRESLICE`, `enqueueSlice`, `PRIORITY.preslice`.
- Produces: `enqueuePreslice(queue, catalogItem: { modelFileId, allowedMaterialCodes, allowedPresetIds }) -> Promise<string[]>` (hanya kombinasi dikurasi yang diizinkan item itu, prioritas 10, skala 10000, rotasi `null`).

- [ ] **Step 1: Write failing test** `preslice.test.ts`: item PLA+PETG semua preset → 5 job (`PLA×4`, `PETG×standar`); item PLA saja → 4; item tanpa PLA/PETG → 0; semua job ber-`priority` 10.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Gerbang** `slice-sample.ts`: buat STL ±20 MB (bola subdivisi, dibuat skrip; tanpa model pihak ketiga), jalankan lewat transport dev, cetak waktu; syarat ≤ 60 detik untuk `PLA standar` nozzle 0,4. Catat angka di ADR 0006 (versi Bambu Studio, Xvfb perlu/tidak, waktu sampel, batas memori sandbox).
- [ ] **Step 6:** `pnpm check` hijau; backlog: SSE progres (M6), multi-warna AMS di kontrak sandbox (M6), preview GLB (M6).
- [ ] **Step 7: Commit** `feat(worker): curated catalog pre-slice and M4 gate`.

Gerbang M4: sampel ±20 MB ter-slice ≤ 60 detik; pytest sandbox, test kontrak (socket + docker exec), dan `pnpm check` hijau di CI.
