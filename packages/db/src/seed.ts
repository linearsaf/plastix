import { count, eq } from 'drizzle-orm';
import type { Database } from './client.ts';
import {
  categories,
  filaments,
  materials,
  pricingConfigs,
  printerNozzles,
  printers,
  qualityPresets,
  searchSynonyms,
  shopSettings,
} from './schema/index.ts';
import {
  ACTIVE_NOZZLE_MM,
  CATEGORIES,
  DEFAULT_PRESET,
  DRAFT_PRICING,
  FILAMENTS,
  MATERIALS,
  NOZZLES_MM,
  PRESETS,
  PRINTER,
  SYNONYMS,
} from './seed-data.ts';

/**
 * Fills an empty database with starting data. Safe to run again: every row is keyed by a unique
 * column and existing rows are left untouched, so later edits in the admin survive a re-seed.
 */
export async function seed(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(printers).values(PRINTER).onConflictDoNothing({ target: printers.slug });
    const [printer] = await tx.select().from(printers).where(eq(printers.slug, PRINTER.slug));
    if (!printer) throw new Error(`seed: printer ${PRINTER.slug} missing after insert`);

    await tx
      .insert(printerNozzles)
      .values(
        NOZZLES_MM.map((diameterMm) => ({
          printerId: printer.id,
          diameterMm,
          isActive: diameterMm === ACTIVE_NOZZLE_MM,
          machineProfileKey: `stock:Bambu Lab P1S ${diameterMm.toFixed(1)} nozzle`,
        })),
      )
      .onConflictDoNothing({ target: [printerNozzles.printerId, printerNozzles.diameterMm] });

    await tx
      .insert(qualityPresets)
      .values(
        PRESETS.map((preset, i) => ({
          ...preset,
          nozzleDiameterMm: ACTIVE_NOZZLE_MM,
          isDefault: preset.code === DEFAULT_PRESET,
          sortOrder: i + 1,
        })),
      )
      .onConflictDoNothing({ target: qualityPresets.code });

    await tx
      .insert(materials)
      .values(
        MATERIALS.map((m, i) => ({
          code: m.code,
          name: m.name,
          description: m.description,
          requiresEnclosure: m.requiresEnclosure,
          supportsMultiColor: m.supportsMultiColor,
          sortOrder: i + 1,
        })),
      )
      .onConflictDoNothing({ target: materials.code });
    const materialIds = new Map((await tx.select().from(materials)).map((m) => [m.code, m.id]));

    await tx
      .insert(filaments)
      .values(
        FILAMENTS.map((f) => {
          const material = MATERIALS.find((m) => m.code === f.material);
          const materialId = materialIds.get(f.material);
          if (!material || !materialId) throw new Error(`seed: material ${f.material} missing`);
          return {
            slug: f.slug,
            materialId,
            brand: 'Bambu Lab',
            colorName: f.colorName,
            colorHex: f.colorHex,
            finish: f.finish ?? 'matte',
            translucent: f.translucent ?? false,
            pricePerKgIdr: material.pricePerKgIdr,
            densityGCm3: material.densityGCm3,
            stockGrams: 1_000,
          };
        }),
      )
      .onConflictDoNothing({ target: filaments.slug });

    for (const [i, parent] of CATEGORIES.entries()) {
      await tx
        .insert(categories)
        .values({ name: parent.name, nameEn: parent.nameEn, slug: parent.slug, sortOrder: i + 1 })
        .onConflictDoNothing({ target: categories.slug });
      const [row] = await tx.select().from(categories).where(eq(categories.slug, parent.slug));
      if (!row) throw new Error(`seed: category ${parent.slug} missing after insert`);
      await tx
        .insert(categories)
        .values(parent.children.map((child, j) => ({ ...child, parentId: row.id, sortOrder: j + 1 })))
        .onConflictDoNothing({ target: categories.slug });
    }

    await tx
      .insert(searchSynonyms)
      .values([...SYNONYMS])
      .onConflictDoNothing({ target: searchSynonyms.term });

    // Pricing is versioned (one row per revision) and has no natural key: seed only the first one.
    const [pricing] = await tx.select({ n: count() }).from(pricingConfigs);
    if ((pricing?.n ?? 0) === 0) await tx.insert(pricingConfigs).values(DRAFT_PRICING);

    await tx.insert(shopSettings).values({ id: 1 }).onConflictDoNothing({ target: shopSettings.id });
  });
}
