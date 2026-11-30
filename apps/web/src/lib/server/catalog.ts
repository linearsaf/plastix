import { type Database, filaments, materials, qualityPresets } from '@taktils/db';
import { and, asc, eq } from 'drizzle-orm';
import { filamentOffered } from './filament-stock.ts';

/** Customers always slice on the 0.4 mm nozzle (the PRD presets are 0.4-based). */
export const CUSTOMER_NOZZLE_MM = 0.4;

export interface CatalogFilament {
  id: string;
  slug: string;
  colorName: string;
  /** The plastic's colour (data, not a UI token). */
  colorHex: string;
  finish: 'matte' | 'silk' | 'metallic';
  translucent: boolean;
}

export interface CatalogMaterial {
  code: string;
  name: string;
  supportsMultiColor: boolean;
  filaments: CatalogFilament[];
}

export interface CatalogPreset {
  code: string;
  name: string;
  layerHeightMm: number;
  infillPercent: number;
  isDefault: boolean;
}

export interface Catalog {
  materials: CatalogMaterial[];
  presets: CatalogPreset[];
}

/**
 * What the upload workspace offers: active materials (sort order) with their active filaments
 * (stock order), and the presets of the customer nozzle. No prices or stock levels: those stay on
 * the server and reach the customer only as a quoted price.
 */
export async function listCatalog(db: Database): Promise<Catalog> {
  const [materialRows, filamentRows, presets] = await Promise.all([
    db
      .select({
        id: materials.id,
        code: materials.code,
        name: materials.name,
        supportsMultiColor: materials.supportsMultiColor,
      })
      .from(materials)
      .where(eq(materials.isActive, true))
      .orderBy(asc(materials.sortOrder), asc(materials.code)),
    db
      .select({
        id: filaments.id,
        materialId: filaments.materialId,
        slug: filaments.slug,
        colorName: filaments.colorName,
        colorHex: filaments.colorHex,
        finish: filaments.finish,
        translucent: filaments.translucent,
      })
      .from(filaments)
      .where(filamentOffered())
      // uuidv7 ids follow insertion, which is the stock order the seed and the admin keep.
      .orderBy(asc(filaments.createdAt), asc(filaments.id)),
    db
      .select({
        code: qualityPresets.code,
        name: qualityPresets.name,
        layerHeightMm: qualityPresets.layerHeightMm,
        infillPercent: qualityPresets.infillPercent,
        isDefault: qualityPresets.isDefault,
      })
      .from(qualityPresets)
      .where(and(eq(qualityPresets.nozzleDiameterMm, CUSTOMER_NOZZLE_MM)))
      .orderBy(asc(qualityPresets.sortOrder), asc(qualityPresets.code)),
  ]);

  return {
    materials: materialRows.map(({ id, ...material }) => ({
      ...material,
      filaments: filamentRows
        .filter((filament) => filament.materialId === id)
        .map(({ materialId: _, ...filament }) => filament),
    })),
    presets,
  };
}

/** `GET /api/catalog/materials`: the same for every visitor, so briefly cacheable. */
export async function catalogMaterialsResponse(db: Database): Promise<Response> {
  return Response.json(await listCatalog(db), { headers: { 'Cache-Control': 'public, max-age=60' } });
}
