# M6b · Multi-warna AMS — Implementation Plan

> Eksekusi bertahap, TDD (`pnpm check` hijau sebelum tiap commit). Ruang lingkup PRD §4–§6: AMS maksimal 4 slot, hanya untuk material dengan `supportsMultiColor = true` (PLA & PETG).

**Goal:** Mengaktifkan slicing dan penentuan harga multi-warna AMS sungguhan (`--load-filaments`, prime tower, berat per slot dari `slice_info.config`) di sandbox, worker, API `/api/quotes`, dan workspace `/unggah`.

## Tasks

1. **[x] Task 1 — Core Multi-Filament Pricing & DB Schema (`packages/core`, `packages/db`)**
   - Tambah `SlotUsage` & `LineInput.slots` pada `computeLinePrice` untuk menghitung biaya filamen berbobot per slot.
   - Tambah kolom `slot_weights_json` pada `slice_results` via Drizzle migration (`slice_slot_weights`).

2. **[x] Task 2 — Slicer Sandbox Multi-Colour AMS (`services/slicer-sandbox`)**
   - `mesh_analyzer.py`: decode & remap `paint_color` nibble tree, ekstrak submesh per extruder (`ThreeMfSubmesh`), dan ekspor `plate.3mf` bersih untuk slicing multi-filamen (tolak > 4 warna).
   - `bambu_runner.py`: parsing berat per slot dari `<filament id="..." used_g="..."/>` (`slot_weights_grams`), jalankan `--load-filaments`, `--allow-multicolor-oneplate`, dan `enable_prime_tower=1`.
   - `assess.py`: pakai `plate.3mf` multi-warna saat 3MF memakai > 1 warna pada material multi-warna; tetap STL satu slot untuk single-colour / material non-AMS (ABS, ASA, TPU).

3. **[x] Task 3 — Worker Protocol & Persistence (`apps/worker`)**
   - Mapping `slot_count` & `slot_weights_grams` pada protokol IPC dan simpan ke `slice_results.slot_count` + `slice_results.slot_weights_json`.

4. **[x] Task 4 — Web Quote API Multi-Filament Pricing (`apps/web`)**
   - Terima `filamentIds` (`?filamentIds=id1,id2,...` atau `filamentId` tunggal) pada `GET /api/quotes/:jobId` dan SSE, validasi setiap slot sesuai material, hitung `quotePrice` dengan `slots[]`, dan kembalikan `slotCount` + `slotWeightsG` di `QuoteResult`.

5. **[x] Task 5 — Workspace `/unggah` Live Multi-Slot Pricing & Verification (`apps/web`)**
   - Sinkronkan `slotFilamentIds` ke URL (`&o=`) dan driver `useItemDriver`, tampilkan rincian berat per slot pada hasil, serta tambah batas kumulatif ukuran entri zip di `read-3mf.ts` (item backlog M6b).
   - Verifikasi penuh (`pnpm check`, `pnpm e2e`, `next build`, uji Playwright upload `.tmp/MiniDragon_2Colors_90cm.3mf`).
