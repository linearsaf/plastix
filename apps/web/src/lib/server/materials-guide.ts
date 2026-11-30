import { type Database, materials, qualityPresets } from '@taktils/db';
import { asc, eq } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';
import { getDb } from '@/lib/auth/server.ts';
import { CUSTOMER_NOZZLE_MM } from './cart.ts';

export interface GuideMaterial {
  code: string;
  name: string;
  /** AMS multi-colour (PLA and PETG only). */
  supportsMultiColor: boolean;
}

export interface GuidePreset {
  code: string;
  name: string;
  layerHeightMm: number;
  infillPercent: number;
  nozzleDiameterMm: number;
  isDefault: boolean;
}

export interface MaterialsGuideData {
  materials: GuideMaterial[];
  presets: GuidePreset[];
}

/** Active materials and the customer presets, in the admin's sort order. */
export async function listMaterialsGuide(db: Database): Promise<MaterialsGuideData> {
  const [materialRows, presetRows] = await Promise.all([
    db
      .select({
        code: materials.code,
        name: materials.name,
        supportsMultiColor: materials.supportsMultiColor,
      })
      .from(materials)
      .where(eq(materials.isActive, true))
      .orderBy(asc(materials.sortOrder), asc(materials.name)),
    db
      .select({
        code: qualityPresets.code,
        name: qualityPresets.name,
        layerHeightMm: qualityPresets.layerHeightMm,
        infillPercent: qualityPresets.infillPercent,
        nozzleDiameterMm: qualityPresets.nozzleDiameterMm,
        isDefault: qualityPresets.isDefault,
      })
      .from(qualityPresets)
      .orderBy(asc(qualityPresets.sortOrder), asc(qualityPresets.name)),
  ]);
  return {
    materials: materialRows,
    presets: presetRows.filter((p) => p.nozzleDiameterMm === CUSTOMER_NOZZLE_MM),
  };
}

/** Cached for the home page; `revalidateCatalog()` (tag `catalog`) refreshes it. */
export const getCachedMaterialsGuide = unstable_cache(
  async (): Promise<MaterialsGuideData> => listMaterialsGuide(getDb()),
  ['materials-guide'],
  { tags: ['catalog'], revalidate: 300 },
);
