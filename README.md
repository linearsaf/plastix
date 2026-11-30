# Taktils

[![CI](https://github.com/linearsaf/plastix/actions/workflows/ci.yml/badge.svg)](https://github.com/linearsaf/plastix/actions/workflows/ci.yml)

**On-demand FDM 3D printing storefront and production pipeline for [taktils.com](https://taktils.com).**

Customers upload their own 3D models (`STL`, `3MF`, `OBJ`) or configure ready-to-print designs from a curated library. Filament weights and machine times are calculated by slicing against real **Bambu Lab P1S** profiles inside an isolated slicer sandbox—rather than volumetric guesswork.

> **Language convention:** The customer storefront and transactional emails are bilingual (**Indonesian** at `/`, **English** at `/en`); architectural specs, ADRs, and milestone plans live in Indonesian under `docs/`.

---

## Core Capabilities

- **Live Upload Slicing & Instant Quoting (`/unggah`)**
  - Interactive Three.js / React Three Fiber build plate matching the **256 × 256 mm** Bambu Lab P1S (`6 mm` safety margin), including auto-orientation, 90° rotation, scaling, unit detection (`cm` / `inch` / `0.1 mm`), and multi-object 3MF splitting.
  - Real-time SSE progress stream (`queued → download → analyze → slice → done`) backed by BullMQ and Valkey.
  - Six automated printability checks: file validity, watertight mesh health & repair, plate fit, nozzle detail (`0.4 mm`), material support, and slicing status—routing edge cases cleanly to manual review or actionable fixes.
  - Multi-colour **AMS 3MF** support (up to 4 slots per model) with per-slot material/colour assignment, per-slot filament weight breakdowns, and live pricing.
- **Curated 3D Library (`/library`)**
  - SSR catalog backed by **Meilisearch v1.58** (typo-tolerant full-text search, bilingual ID↔EN synonyms, faceted filters, segmented sorting, SQL fallback, and zero-hit search-miss telemetry).
  - Product pages (`/library/[slug]`) with photo galleries, lightweight Three.js `.glb` preview viewer (`Light Studio` / `Cool Dark` stages), curated pre-sliced combinations with instant `computeLinePrice` updates, queue-based shipping ETA, non-food-safe notices, and CC BY attribution.
- **Cart, Checkout, Payments, Auth & Admin**
  - Seamless anonymous-to-authenticated session flow via Better Auth (`anonymous` plugin with `onLinkAccount` cart/upload deduplication & merge), email verification, Google OAuth support, and `Ctrl+K` command palette.
  - Mixed cart (`/keranjang`) combining upload quotes and curated library items with `needs_review` / `quote_expired` holds, volumetric J&T shipping calculation + destination search (`/checkout`), direct Duitku QRIS SVG / Virtual Account / e-wallet checkout, verified HMAC-SHA256 webhooks that enqueue `productionJobs`, live order tracking (`/lacak`, `/pesanan/[orderNumber]`), bilingual transactional emails + generated PDF invoices, and an automated 24-hour expiry scheduler.
  - Staff RBAC (`owner`, `operator`, `curator`) guarding `/admin` and `/admin/catalog` (CRUD, publish gates for IP clearance & license provenance, ZIP+CSV bulk import, pre-slice triggering, and search-miss review).
  - Shop-floor admin: mobile-first `/admin/orders` and `/admin/production` (jobs grouped by nozzle × material × filament, G-code download, start / done / failed with actual weight & time, manual QC → packed → shipped → completed steps), manual review price overrides, printers, materials & AMS-aware stock reservations, versioned pricing, sales / calibration / search-miss / funnel reports, manual refunds, and an audit log on every change.
  - Privacy: nightly 03:00 WIB retention of unordered uploads, self-service file and account deletion with anonymisation (`/akun`), and "Pesan lagi" re-quotes on today's profile.
  - G-code retention: customer G-code is purged 30 days after an order closes (curated library G-code is kept), and a purged job can be re-sliced from the production queue.
  - J&T tracking and auto-complete: the worker polls RajaOngkir four times a day (07, 11, 15, 19 WIB), shows the courier status to customers and the full timeline plus a manual refresh and a stuck-parcel flag to staff, and completes delivered orders with an email.
  - Expired review prices: customers can re-request a review from the cart, and staff can extend it from `/admin/reviews?tab=expired`.

---

## Architecture

```mermaid
flowchart LR
  User["Browser (Next.js App Router + R3F)"] -->|HTTPS / SSE| Web["apps/web (Next.js 16.4)"]
  Web -->|Auth / Catalog / Orders| DB[("PostgreSQL 18")]
  Web -->|Search & Facets| Meili[("Meilisearch 1.58")]
  Web -->|Enqueue slice / preslice| Queue[("Valkey 9 / BullMQ")]
  Web -->|Presigned / Proxy Media| Storage[("Local FS / Cloudflare R2")]
  Web -->|Transactional Mail| Mail["Mailpit (dev) / Zoho SMTP (prod)"]
  Queue --> Worker["apps/worker (BullMQ Processor)"]
  Worker -->|"Unix Socket (Linux/Prod)\ndocker exec stdin (Windows Dev)"| Sandbox["services/slicer-sandbox\n(--network none, --read-only)"]
  Worker -->|Results, GLB Previews & Sync| DB
  Worker -->|Reindex Published Items| Meili
  Worker -->|Store Artifacts & Previews| Storage
```

---

## Monorepo Layout

Taktils is structured as a `pnpm` workspace orchestrated with Turborepo. Internal TypeScript packages export directly from `src/` (`erasableSyntaxOnly` + `.ts` relative imports so Node 26 runs source TS natively).

| Path | Package / Service | Responsibility |
|---|---|---|
| [`apps/web`](apps/web) | `@plastix/web` | Next.js 16.4 storefront, API routes, SSE quote stream, admin UI, Playwright E2E |
| [`apps/worker`](apps/worker) | `@plastix/worker` | BullMQ worker (`slice`, `preslice`, GLB preview export, Meilisearch sync, 24h unpaid-order expiry, nightly upload retention) |
| [`services/slicer-sandbox`](services/slicer-sandbox) | `plastix-slicer-sandbox` | Hardened Ubuntu container wrapping Python mesh checks, GLB preview export, and Bambu Studio CLI |
| [`packages/core`](packages/core) | `@plastix/core` | Domain logic: pricing (`ceil` rounding), volumetric shipping weight, PDF invoice generator, order state machine, ETA, bulk CSV parser, license gates, calibration report, RajaOngkir client |
| [`packages/db`](packages/db) | `@plastix/db` | Drizzle ORM schema, generated SQL migrations, and idempotent seed script |
| [`packages/auth`](packages/auth) | `@plastix/auth` | Better Auth factory (`createAuthFromEnv`), RBAC permissions (`owner` / `operator` / `curator`), anonymous session merge |
| [`packages/search`](packages/search) | `@plastix/search` | Meilisearch v1.58 client, ID↔EN synonym sync, faceted query & index helpers |
| [`packages/storage`](packages/storage) | `@plastix/storage` | Storage abstraction for Local FS (HMAC-signed URLs) and Cloudflare R2 (`@aws-sdk/client-s3`), `HeadObject` size verification |
| [`packages/queue`](packages/queue) | `@plastix/queue` | Shared BullMQ `slice` & `maintenance` queue contracts, priorities (`upload = 1`, `preslice = 10`), deterministic job IDs & cache keys |
| [`packages/env`](packages/env) | `@plastix/env` | Strict Zod environment schemas (rejects missing or placeholder secrets on startup) |
| [`packages/duitku`](packages/duitku) | `@plastix/duitku` | Duitku API v2 client, HMAC-SHA256 signatures, webhook callback verification & IP allowlist |
| [`packages/mail`](packages/mail) | `@plastix/mail` | Nodemailer SMTP transport (`Mailpit` locally, Zoho SMTP in production) |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime & Tooling | **Node.js 26 LTS**, **pnpm 12.23**, **Turborepo 2.11**, **TypeScript 7.0** (`strict`, `exactOptionalPropertyTypes`), **Biome 2.6** |
| Web & 3D UI | **Next.js 16.4** (App Router + Turbopack), **React 19.3**, **Tailwind CSS 4.3**, **next-intl 4.16**, **Three.js 0.187** + **R3F 9.8** + **drei 10.7** |
| Auth & Validation | **Better Auth 1.7**, **Zod 4.6** |
| Data, Queue & Search | **PostgreSQL 18** + **Drizzle ORM 0.45**, **Valkey 9** + **BullMQ 6.7**, **Meilisearch 1.58** |
| Slicer & Storage | **Python + Bambu Studio CLI** (`services/slicer-sandbox`), **Local FS** / **Cloudflare R2** |
| Testing | **Vitest 5**, **Testing Library**, **Testcontainers** (Postgres/Valkey/Meilisearch), **Playwright 1.65**, **pytest** |

---

## Getting Started

### Prerequisites

- **Node.js 26 LTS** (`>=26 <27`) and **pnpm 12.23+**
- **Docker** (with Compose v2) for PostgreSQL, Valkey, Meilisearch, Mailpit, the hardened slicer sandbox, and Testcontainers integration tests

### 1. Clone & Configure Environment

```bash
git clone https://github.com/linearsaf/plastix.git
cd plastix
cp .env.example .env
```

Edit `.env` with real non-placeholder secrets (`openssl rand -hex 32` for `POSTGRES_PASSWORD`, `MEILISEARCH_MASTER_KEY`, `BETTER_AUTH_SECRET`, and `STORAGE_HMAC_SECRET`) plus absolute paths for `STORAGE_FS_ROOT` and `SLICER_JOBS_HOST_DIR`.

- **Windows local dev:** Keep `SLICER_TRANSPORT=docker-exec` and `SLICER_CONTAINER=plastix-v1-slicer-sandbox-1` in `.env` (since Windows-host Unix sockets do not cross into Linux containers).
- **Linux / CI / Prod:** Use `SLICER_TRANSPORT=socket` pointing to `SLICER_SOCKET_PATH` (see [ADR 0001](docs/adr/0001-slicer-transport-ganda.md)).

### 2. Install Dependencies & Start Local Infrastructure

```bash
pnpm install
docker build -t plastix-slicer-sandbox services/slicer-sandbox
pnpm infra:up
```

### 3. Migrate, Seed & Start Apps

```bash
pnpm --filter @plastix/db db:migrate
pnpm --filter @plastix/db db:seed
```

Run the worker and Next.js web app in separate terminals:

```bash
# Terminal 1 — BullMQ slicer & preslice worker
pnpm --filter @plastix/worker start

# Terminal 2 — Web application (http://localhost:3000)
pnpm --filter @plastix/web dev
```

Useful local URLs:

- Storefront (ID / EN): `http://localhost:3000` / `http://localhost:3000/en`
- Email sandbox UI (Mailpit): `http://localhost:8025`
- Meilisearch API: `http://localhost:7700` (or `${MEILI_PORT}` if overridden)

### 4. Bootstrap First Owner Account (Optional for `/admin`)

```bash
pnpm --filter @plastix/auth create-owner -- --email owner@example.com --name "Saf"
```

This creates the initial `owner` user and sends a password-reset email to Mailpit (`http://localhost:8025`); no password is printed to stdout.

---

## Common Commands & Verification

| Command | Description |
|---|---|
| `pnpm check` | Runs `biome ci .`, `turbo run typecheck` across all 12 workspaces, and `turbo run test` |
| `pnpm fix` | Auto-formats and applies safe Biome lint/import fixes (`biome check --write .`) |
| `pnpm dev` | Starts workspace dev tasks via Turborepo |
| `pnpm build` | Builds all packages and the production Next.js bundle (`next build`) |
| `pnpm e2e` | Runs Playwright E2E suites (`upload-to-price.spec.ts`, `library-to-cart.spec.ts`, `checkout-to-paid.spec.ts` & `operations-flow.spec.ts`) against the running local stack |
| `pnpm infra:up` / `pnpm infra:down` | Starts / stops Docker Compose services (`postgres`, `valkey`, `meilisearch`, `mailpit`, `slicer-sandbox`) |

### Sandbox & Integration Tests

- **Hardened slicer sandbox unit tests:**

  ```bash
  docker run --rm --network none --read-only --tmpfs /tmp --cap-drop ALL \
    --security-opt no-new-privileges --pids-limit 256 --memory 3g \
    plastix-slicer-sandbox pytest -q
  ```

- **Docker Testcontainers:** Integration suites (`*.integration.test.ts` across `@plastix/db`, `@plastix/queue`, `@plastix/search`, `@plastix/web`, `@plastix/worker`) spin up isolated PostgreSQL, Valkey, and Meilisearch containers automatically. In CI (`REQUIRE_DOCKER=1`), missing Docker fails the suite instead of skipping.

---

## Security & Hardening Highlights

- **Isolated Slicer Sandbox:** `services/slicer-sandbox` runs unprivileged (`10001:10001`), `--network none`, `--read-only`, `--cap-drop ALL`, `no-new-privileges`, memory/PID caps, and processes one JSON request per connection/invocation.
- **Upload Integrity:** Client uploads use presigned `PUT` URLs followed by mandatory `HeadObject` size verification (`<= 100 MB`) before queueing any slice job.
- **Strict Path & Secret Guards:** Catalog media proxy (`/api/catalog/media`) allows only safe storage keys under `catalog/` and `previews/`; `@plastix/env` rejects default or weak secrets at startup.
- **Role-Guarded Routes & Verified Webhooks:** `proxy.ts` provides optimistic locale + cookie routing while every private route (`/akun`, `/checkout`, `/pesanan/[orderNumber]`, `/admin`, `/admin/catalog`, and API handlers) enforces `requireSession` / RBAC on the server; `/api/webhooks/duitku` validates source IP, HMAC-SHA256 signature, and Duitku status API before queueing production.

---

## Milestone Roadmap

- [x] **M0** — Monorepo foundation, Zod env validation, CI pipeline, local Compose stack
- [x] **M1** — Clean Industrial-Tech design system (`DESIGN.md`, `@theme` tokens, UI primitives)
- [x] **M2** — Core domain logic (pricing, shipping weight, order state machine, ETA, calibration, Duitku, RajaOngkir, licenses)
- [x] **M3** — Drizzle PostgreSQL 18 schema, migrations, seed data & FS/R2 storage drivers
- [x] **M4** — Slicer sandbox, dual transport (`socket` / `docker-exec`), BullMQ worker & SSE progress
- [x] **M5** — Better Auth (email verification, Google OAuth, anonymous merge, RBAC), bilingual i18n (`id`/`en`), `Ctrl+K` palette
- [x] **M6 & M6b** — Upload workspace (`/unggah`), R3F P1S build plate, 6 printability checks, multi-colour AMS slicing & E2E #1
- [x] **M7** — Public 3D Library (`/library`), Meilisearch full-text search, product detail + GLB viewer, `/keranjang`, `/admin/catalog` CRUD + bulk ZIP/CSV & E2E #2
- [x] **M8** — Mixed cart checkout, J&T volumetric RajaOngkir shipping, Duitku direct QR/VA/e-wallet payment & webhook, bilingual order emails, 24h expiry scheduler & PDF invoices (E2E #3)
- [x] **M9** — Mobile-first `/admin/orders` & `/admin/production`, manual review price override, stock management, funnel & calibration reports, retention jobs, self-service data deletion
- [x] **M10a** — G-code retention, J&T waybill tracking with auto-complete, expired review price paths, operations E2E (#4) & pinned CI actions
- [ ] **M10** — Production hardening, Nginx + R2 migration, physical P1S print calibration gate, soft launch

---

## Documentation & ADRs

- **Product Requirements:** [`PRD-website-toko-3d-print.md`](PRD-website-toko-3d-print.md)
- **Visual Identity Spec:** [`DESIGN.md`](DESIGN.md)
- **Master Plan:** [`docs/plans/00-master-plan.md`](docs/plans/00-master-plan.md)
- **Architecture Decision Records (`docs/adr/`):**
  - [`0001-slicer-transport-ganda.md`](docs/adr/0001-slicer-transport-ganda.md) — Dual slicer transport (Unix socket vs `docker exec`)
  - [`0002-duitku-api-langsung.md`](docs/adr/0002-duitku-api-langsung.md) — Direct Duitku Inquiry v2 API & HMAC-SHA256
  - [`0003-preslice-kombinasi-dikurasi.md`](docs/adr/0003-preslice-kombinasi-dikurasi.md) — Curated library pre-slicing & queue priority
  - [`0004-berat-kirim-volumetrik.md`](docs/adr/0004-berat-kirim-volumetrik.md) — Volumetric shipping weight calculation
  - [`0005-toolchain-node26-ts7.md`](docs/adr/0005-toolchain-node26-ts7.md) — Node 26 LTS, TypeScript 7, Vitest 5 toolchain
  - [`0006-slicer-sandbox-runtime.md`](docs/adr/0006-slicer-sandbox-runtime.md) — Hardened Bambu Studio sandbox runtime
