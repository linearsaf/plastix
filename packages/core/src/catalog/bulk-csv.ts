import { z } from 'zod';

export function slugifyTitle(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function parseBoolString(raw: string | undefined, defaultVal: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultVal;
  const val = raw.trim().toLowerCase();
  if (val === 'true' || val === '1' || val === 'yes' || val === 'ya') return true;
  if (val === 'false' || val === '0' || val === 'no' || val === 'tidak') return false;
  return defaultVal;
}

function parseIntString(raw: string | undefined, defaultVal: number): number {
  if (!raw?.trim()) return defaultVal;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) ? n : defaultVal;
}

function splitSemicolon(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const bulkImportRowSchema = z
  .object({
    filename: z.string().trim().min(1),
    title: z.string().trim().min(2),
    titleEn: z.string().trim().nullable(),
    slug: z.string().trim().min(2),
    description: z.string().trim().min(3),
    descriptionEn: z.string().trim().nullable(),
    primaryCategorySlug: z.string().trim().min(1),
    secondaryCategorySlug: z.string().trim().nullable(),
    tags: z.array(z.string()),
    allowedMaterials: z.array(z.enum(['PLA', 'PETG', 'ABS', 'ASA', 'TPU'])).min(1),
    purpose: z.enum(['FUNCTIONAL', 'DECORATIVE']),
    assemblyType: z.enum(['SINGLE_PART', 'MULTI_PART']),
    sizeClass: z.enum(['S', 'M', 'L']),
    isScalable: z.boolean(),
    minScalePct: z.number().int().min(10).max(100),
    maxScalePct: z.number().int().min(100).max(500),
    needsSupport: z.boolean(),
    designSource: z.enum(['SAF_OWNED', 'COMMUNITY']),
    licenseType: z.enum(['SAF_OWNED', 'CC0', 'CC_BY']),
    creatorName: z.string().trim().nullable(),
    originalTitle: z.string().trim().nullable(),
    sourceUrl: z.string().trim().nullable(),
    licenseVersion: z.string().trim().nullable(),
    retrievedAt: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD')
      .nullable(),
    proofFilename: z.string().trim().nullable(),
    photoFilenames: z.array(z.string()),
    isModified: z.boolean(),
    modificationNotes: z.string().trim().nullable(),
  })
  .refine((r) => r.minScalePct <= r.maxScalePct, {
    message: 'min_scale_pct cannot exceed max_scale_pct',
  })
  .refine(
    (r) =>
      r.designSource === 'SAF_OWNED'
        ? r.licenseType === 'SAF_OWNED'
        : r.licenseType === 'CC0' || r.licenseType === 'CC_BY',
    {
      message: 'license_type must match design_source',
    },
  );

export type BulkImportCsvRow = z.output<typeof bulkImportRowSchema>;

/**
 * RFC-4180 CSV tokenizer supporting quoted commas, escaped quotes (""), and CRLF/LF.
 */
function tokenizeCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function parseBulkImportCsv(csvText: string): {
  rows: BulkImportCsvRow[];
  errors: Array<{ row: number; message: string }>;
} {
  const matrix = tokenizeCsv(csvText);
  if (matrix.length < 2) {
    return {
      rows: [],
      errors: [{ row: 1, message: 'CSV file must contain a header row and at least 1 data row.' }],
    };
  }

  const headers = (matrix[0] ?? []).map((h) => h.trim().toLowerCase());
  const rows: BulkImportCsvRow[] = [];
  const errors: Array<{ row: number; message: string }> = [];

  for (let idx = 1; idx < matrix.length; idx += 1) {
    const lineNum = idx + 1;
    const rawCells = matrix[idx] ?? [];
    const record: Record<string, string> = {};
    for (let col = 0; col < headers.length; col += 1) {
      const key = headers[col];
      if (key) record[key] = rawCells[col]?.trim() ?? '';
    }

    const title = record.title ?? '';
    const slug = record.slug ? slugifyTitle(record.slug) : slugifyTitle(title);
    const allowedMats = splitSemicolon(record.allowed_materials || 'PLA').map((m) => m.toUpperCase());

    const candidate = {
      filename: record.filename ?? '',
      title,
      titleEn: record.title_en || null,
      slug,
      description: record.description || title,
      descriptionEn: record.description_en || null,
      primaryCategorySlug: record.primary_category_slug ?? '',
      secondaryCategorySlug: record.secondary_category_slug || null,
      tags: splitSemicolon(record.tags),
      allowedMaterials: allowedMats.length > 0 ? allowedMats : ['PLA'],
      purpose: (record.purpose || 'FUNCTIONAL').toUpperCase(),
      assemblyType: (record.assembly_type || 'SINGLE_PART').toUpperCase(),
      sizeClass: (record.size_class || 'M').toUpperCase(),
      isScalable: parseBoolString(record.is_scalable, true),
      minScalePct: parseIntString(record.min_scale_pct, 50),
      maxScalePct: parseIntString(record.max_scale_pct, 150),
      needsSupport: parseBoolString(record.needs_support, false),
      designSource: (record.design_source || 'SAF_OWNED').toUpperCase(),
      licenseType: (record.license_type || 'SAF_OWNED').toUpperCase(),
      creatorName: record.creator_name || null,
      originalTitle: record.original_title || null,
      sourceUrl: record.source_url || null,
      licenseVersion: record.license_version || null,
      retrievedAt: record.retrieved_at || null,
      proofFilename: record.proof_filename || null,
      photoFilenames: splitSemicolon(record.photo_filenames),
      isModified: parseBoolString(record.is_modified, false),
      modificationNotes: record.modification_notes || null,
    };

    const parsed = bulkImportRowSchema.safeParse(candidate);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'row'}: ${i.message}`).join('; ');
      errors.push({ row: lineNum, message: msg });
      continue;
    }

    rows.push(parsed.data);
  }

  return { rows, errors };
}
