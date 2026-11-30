import { z } from 'zod';

/** Upper bound of items one request may return; also caps the cumulative restore after Back. */
export const MAX_CUMULATIVE = 240;

export type LibrarySortKey = 'relevansi' | 'populer' | 'terbaru' | 'harga_asc' | 'harga_desc';

export interface LibraryQuery {
  q?: string | undefined;
  kategori?: string | undefined;
  material?: string | undefined;
  hargaMin?: number | undefined;
  hargaMax?: number | undefined;
  maksJam?: number | undefined;
  ukuran?: 'S' | 'M' | 'L' | undefined;
  skala?: boolean | undefined;
  support?: boolean | undefined;
  rakitan?: 'SINGLE_PART' | 'MULTI_PART' | undefined;
  fungsi?: 'FUNCTIONAL' | 'DECORATIVE' | undefined;
  sumber?: 'SAF_OWNED' | 'COMMUNITY' | undefined;
  lisensi?: 'SAF_OWNED' | 'CC0' | 'CC_BY' | undefined;
  urut: LibrarySortKey;
  halaman: number;
  batas: number;
}

const boolParam = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

const rawLibrarySchema = z.object({
  q: z.string().trim().max(120).optional(),
  kategori: z.string().trim().max(80).optional(),
  material: z.string().trim().max(20).optional(),
  hargaMin: z.coerce.number().int().min(0).optional(),
  hargaMax: z.coerce.number().int().min(0).optional(),
  maksJam: z.coerce.number().min(0.5).max(200).optional(),
  ukuran: z.enum(['S', 'M', 'L']).optional(),
  skala: boolParam,
  support: boolParam,
  rakitan: z.enum(['SINGLE_PART', 'MULTI_PART']).optional(),
  fungsi: z.enum(['FUNCTIONAL', 'DECORATIVE']).optional(),
  sumber: z.enum(['SAF_OWNED', 'COMMUNITY']).optional(),
  lisensi: z.enum(['SAF_OWNED', 'CC0', 'CC_BY']).optional(),
  urut: z.enum(['relevansi', 'populer', 'terbaru', 'harga_asc', 'harga_desc']).default('populer'),
  halaman: z.coerce.number().int().min(1).max(100).default(1),
  batas: z.coerce.number().int().min(1).max(MAX_CUMULATIVE).default(18),
});

function pickFirst(value: string | string[] | null | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

export function parseLibraryParams(
  raw: URLSearchParams | Record<string, string | string[] | undefined>,
): LibraryQuery {
  const get = (key: string): string | undefined =>
    raw instanceof URLSearchParams ? pickFirst(raw.get(key)) : pickFirst(raw[key]);

  const parsed = rawLibrarySchema.safeParse({
    q: get('q'),
    kategori: get('kategori'),
    material: get('material')?.toUpperCase(),
    hargaMin: get('hargaMin'),
    hargaMax: get('hargaMax'),
    maksJam: get('maksJam'),
    ukuran: get('ukuran')?.toUpperCase(),
    skala: get('skala'),
    support: get('support'),
    rakitan: get('rakitan')?.toUpperCase(),
    fungsi: get('fungsi')?.toUpperCase(),
    sumber: get('sumber')?.toUpperCase(),
    lisensi: get('lisensi')?.toUpperCase(),
    urut: get('urut') ?? (get('q') ? 'relevansi' : 'populer'),
    halaman: get('halaman'),
    batas: get('batas'),
  });
  if (!parsed.success) {
    return { urut: 'populer', halaman: 1, batas: 18 };
  }
  return parsed.data;
}

/** Collapses pages 1..N into a single request so SSR and Back restore every item loaded so far. */
export function cumulativeQuery(q: LibraryQuery): LibraryQuery {
  return { ...q, halaman: 1, batas: Math.min(q.batas * q.halaman, MAX_CUMULATIVE) };
}
