---
name: Taktils
description: Toko jasa cetak 3D FDM dengan harga dari slicing nyata; beranda adalah slicer yang sudah menyala.
colors:
  paper: "#f1f3f4"
  raised: "#ffffff"
  glacier: "#9cc6e0"
  glacier-top: "#a9cfe6"
  glacier-border: "#86b6d4"
  glacier-deep: "#84b5d4"
  glacier-ink: "#243b4b"
  racing: "#e4002b"
  racing-hover: "#c40025"
  ink: "#181c20"
  ink-soft: "#576e7f"
  ink-muted: "#8fa3b0"
  line: "#d6e2ea"
  line-strong: "#bdd0dc"
  ok: "#12805c"
  ok-ink: "#0c593f"
  ok-dark: "#22c58b"
  fail: "#b91c1c"
  fail-dark: "#f87171"
typography:
  display:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "72px"
    fontWeight: 700
    lineHeight: 0.94
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  lede:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16.5px"
    fontWeight: 400
    lineHeight: 1.58
  label:
    fontFamily: "Space Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
  figure:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "'tnum'"
  figure-price:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "'tnum'"
  mono-label:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "11.5px"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0.04em"
    fontFeature: "'tnum'"
squircles:
  stage: "32px"
  panel: "28px"
  dialog: "26px"
  group: "16px"
  cta: "16px"
  tile: "14px"
  control: "12px"
  mark: "10px"
  badge: "8px"
  swatch: "7px"
spacing:
  gutter-phone: "16px"
  gutter: "40px"
  cell-x: "20px"
  cell-y: "16px"
  column-gap: "56px"
  control-md: "40px"
  control-lg: "48px"
  touch: "44px"
---

# Design System: Taktils (Clean Industrial-Tech 60-30-10 & Apple Squircles)

## Overview

**Creative North Star: "Meja Kerja Slicer Clean Industrial-Tech"**

Taktils memakai sistem desain **60-30-10 Clean Industrial-Tech** dengan sudut kontinu **Apple Continuous Corners (Squircles)**:
- **60% Main Canvas:** `Polar White` (`#F1F3F4`) dan `Pure Surface` (`#FFFFFF`) untuk kanvas halaman, navbar, footer, kartu kategori, search bar, tombol segmen aktif, dialog, dan titik pusat **Light Studio Stage**.
- **30% Secondary Surface:** `Glacier Blue` (`#9CC6E0`, gradasi halus `#A9CFE6 → #9CC6E0`, border `#86B6D4`) untuk panel konfigurator cetak kiri dan panel workspace `/unggah`.
- **10% Accent CTA:** `Racing Red` (`#E4002B`, hover `#C40025`, `shadow-cta-red`) dipakai sangat disiplin hanya untuk aksen logo Taktils (`public/brand/taktils-logo.svg`, favicon `src/app/icon.svg`), teks aksen baris kedua H1 beranda (`Tangible.`) (tanpa kotak stabilo), tombol CTA utama (`Unggah File 3D` / aksi primer), dan badge keranjang saat `count > 0`.

## Colors & WCAG AA Compliance

- **Ink / Carbon (`#181C20`)**: teks utama, tombol `Keranjang`, dan angka metrik tabular.
- **Slate (`#4F6F85`)**: warna logo Taktils; baris pertama H1, judul section beranda, tombol Cart, harga, segmen aktif, tag "Rekomendasi", tautan sekunder, label dimensi stage (≥ 4,7:1 di `paper`).
- **Panel konfigurator beranda:** permukaan putih `raised` dengan border `glacier` 35 %, garis dalam `line`; bar progres dan titik pemeriksaan lolos (stage Light) memakai `glacier`.
- **Ink Soft / Steel Slate (`#576E7F`)**: sub-teks, link nav non-aktif, label teknis (kontras ≥ 4,75:1 di `paper` dan ≥ 5,28:1 di `raised`).
- **Ink Muted (`#8FA3B0`)**: pemisah dekoratif & placeholder ringan saja (bukan teks esensial).
- **Glacier Deep (`#84B5D4`) & Glacier Ink (`#243B4B`)**: border hover, garis bawah tautan, dan label kontras tinggi di atas panel `Glacier Blue` (≥ 6,4:1).
- **Line (`#D6E2EA`) & Line Strong (`#BDD0DC`)**: garis pemisah dan bingkai kontrol.
- **Status Semantic:**
  - `ok` (`#12805C`): indikator progress bar slicing dan checklist Light stage.
  - `ok-ink` (`#0C593F`): teks status lolos di atas `Glacier Blue` (≥ 5,1:1).
  - `ok-dark` (`#22C58B`): dot checklist lolos di atas **Cool Dark Stage**.
  - `fail` (`#B91C1C`) & `fail-dark` (`#F87171`): penanda gagal/perhatian dan validasi error.
- **The Filament Is Data Rule:** warna filamen berasal dari data (`DEMO_FILAMENTS` / `Filament.colorHex` DB), bukan token UI.

Seluruh pasangan kontras divalidasi oleh `apps/web/src/styles/contrast.test.ts`.

## Apple Continuous Corners (Squircles)

Hierarki konsentris didefinisikan di `apps/web/src/styles/globals.css` menggunakan CSS Borders Level 4 `corner-shape: squircle` + `border-radius`:
- `.sq-stage` (`32px`) — container panggung 3D pelat cetak
- `.sq-panel` (`28px`) — panel konfigurator `Glacier Blue`
- `.sq-dialog` (`26px`) — modal dialog (`Ctrl+K`, pilihan multi-objek 3MF)
- `.sq-group` & `.sq-cta` (`16px`) — track `radiogroup` segmen & tombol CTA utama
- `.sq-tile` (`14px`) — kartu kategori, dock swatch filamen, menu akun, dropzone card
- `.sq-control` (`12px`) — segmen aktif, search field, input, tombol Keranjang, tombol dropzone
- `.sq-mark` (`10px`) — switcher `Light`/`Dark` stage
- `.sq-badge` (`8px`) — badge hitungan keranjang, ikon kategori, badge dimensi CAD
- `.sq-swatch` (`7px`) — swatch warna filamen, `<kbd>`, checkbox hak cipta

**Cross-Browser Fallback:** `<SquircleProvider />` (`apps/web/src/components/ui/squircle-provider.tsx`) hanya berjalan saat `CSS.supports('corner-shape', 'squircle')` bernilai `false` (Safari/Firefox), menerapkan kurva superellipse via `ResizeObserver` + `MutationObserver` pada elemen `[data-squircle]` tanpa mengganggu `box-shadow` atau `outline` fokus native di Chrome/Edge.

## Typography

- **Display & Body:** `Space Grotesk` (weight `300..700`); display memakai weight `700`, tracking `-0.03em`.
- **Mono & Angka:** `JetBrains Mono` dengan `font-variant-numeric: tabular-nums` wajib untuk seluruh berat, waktu mesin, harga Rupiah, dimensi `mm`, dan label teknis HUD.

## 3D Build Plate Viewport (Light Studio & Cool Dark)

- **Default:** `.stage-light` (`radial-gradient(circle at 50% 48%, #FFFFFF 0%, #E7EDF0 82%)`).
- **Toggle:** switcher **Light / Dark** di kanan atas HUD stage beralih ke `.stage-dark` (`radial-gradient(circle at 50% 46%, #232C36 0%, #151B22 86%)`).
- **Canvas Transparan:** `<Canvas gl={{ alpha: true }}>` membiarkan backdrop gradien CSS tampil natural di belakang pelat Carbon-Slate PEI: permukaan `#2E343E`, tepi baja emas `#F0C77F`, tebal 0,6 mm, dengan bayangan lembut di bawahnya.
- **Overlay CAD:** garis margin 6 mm & garis dimensi memakai `Glacier Blue` (`#9CC6E0`); badge dimensi memakai `.sq-badge` (`#FFFFFF` di Light, `#181F27` di Dark); 4 sudut L-brackets tipis di dalam container stage.
- **Filament Swatch Dock:** dock tegak rata kanan bawah (`WARNA · {material}`) dengan swatch `.sq-swatch` dan popover multi-slot AMS (`Slot 1..4`).

## Motion & Accessibility

- Kurva tunggal `cubic-bezier(0.22, 1, 0.36, 1)` (`150ms` hover/kontrol, `260ms` fade/stage, `600ms` reveal, `900ms` sweep).
- Semua animasi, sweep, reveal, dan ayunan turntable berhenti di bawah `prefers-reduced-motion: reduce`.
- Target sentuh minimal 44 px, roving tabindex untuk `radiogroup`, keyboard `Ctrl+K` / `Esc` terkelola dengan fokus kembali ke pemicu.
