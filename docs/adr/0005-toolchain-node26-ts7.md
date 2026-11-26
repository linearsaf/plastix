# ADR 0005 — Toolchain: Node 26 LTS, TypeScript 7.0, pnpm 12

## Status

Diterima (M0, 26 Nov 2026).

## Konteks

Host dev memakai Node 25.7, yang sudah EOL dan tidak didukung Vitest 5. Corepack tidak lagi dibundel di Node ≥ 25, sehingga pnpm tidak bisa diaktifkan lewat corepack. Next.js 16.4 mendukung TypeScript 7.0 dengan memakai CLI `tsc` sebagai pemeriksa tipe, tetapi sebagian tool masih butuh JS compiler API.

## Keputusan

- **Node 26 LTS** (`engines`, image `node:26-slim`).
- **TypeScript 7.0** strict; pemeriksaan tipe lewat CLI `tsc` (`turbo run typecheck`).
- **Fallback `typescript@6.0.3`** hanya bila suatu tool membutuhkan JS compiler API; dipasang terbatas untuk tool itu dan dicatat di ADR ini.
- **pnpm 12.23** dipasang lewat npm (`npm i -g pnpm`), versi dipin di `packageManager`.
- Vitest 5, zod 4, Biome 2.6, Turborepo 2.11.

## Alternatif yang ditolak

- **Tetap di Node 25:** EOL dan tidak didukung Vitest 5.
- **Node 24 LTS dengan Vitest versi lama:** menunda masalah migrasi tanpa keuntungan.
- **TypeScript 5.9/6.x sebagai default:** melewatkan compiler baru tanpa alasan teknis.
- **Corepack:** tidak tersedia di Node ≥ 25.

## Konsekuensi

- Developer Windows perlu memastikan `pnpm` dari npm global ada di PATH (proxy nvm-windows lama bisa menutupinya).
- Bila tool bergantung pada compiler API JS, pakai fallback lokal alih-alih menurunkan seluruh monorepo.
- Versi Node di Dockerfile, CI, dan `engines` harus tetap sama (26).
