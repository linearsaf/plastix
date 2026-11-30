// @vitest-environment node
import {
  catalogItems,
  categories,
  licenses,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  sliceResults,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listFeaturedLibrary } from './featured-library.ts';

describe.skipIf(!dockerAvailable)('listFeaturedLibrary', () => {
  let dbCtx: Awaited<ReturnType<typeof startMigratedDb>>;

  beforeAll(async () => {
    dbCtx = await startMigratedDb();
    await seed(dbCtx.db);
  }, 180_000);

  afterAll(async () => {
    await dbCtx?.stop();
  });

  async function addItem(n: number, status: 'PUBLISHED' | 'DRAFT') {
    const { db } = dbCtx;
    const [printer] = await db.select().from(printers).limit(1);
    const [nozzle] = await db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [cat] = await db.select().from(categories).limit(1);
    if (!printer || !nozzle || !pla || !standar || !cat) throw new Error('seed incomplete');
    const [model] = await db
      .insert(modelFiles)
      .values({
        originalFilename: `m${n}.3mf`,
        sha256: String(n).padStart(64, '0'),
        format: '3mf',
        sizeBytes: 1800,
        storageKey: `catalog/m${n}/model.3mf`,
        previewStorageKey: `previews/m${n}.glb`,
        dimXMm: 50,
        dimYMm: 50,
        dimZMm: 30,
        sourceType: 'CATALOG',
      })
      .returning();
    const [lic] = await db.insert(licenses).values({ type: 'SAF_OWNED' }).returning();
    if (!model || !lic) throw new Error('fixture insert failed');
    await db.insert(sliceResults).values({
      modelFileId: model.id,
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: standar.id,
      materialId: pla.id,
      scaleFactorBp: 10_000,
      orientationHash: 'auto',
      profileVersion: '02.09.02.62+stock',
      filamentWeightG: 20 + n,
      printTimeSeconds: 3600,
    });
    await db.insert(catalogItems).values({
      title: `Item ${n}`,
      slug: `item-${n}`,
      description: 'Deskripsi.',
      primaryCategoryId: cat.id,
      modelFileId: model.id,
      licenseId: lic.id,
      photosJson: [],
      allowedPresetIds: [],
      allowedMaterialCodes: ['PLA'],
      designSource: 'SAF_OWNED',
      ipCleared: true,
      noFoodSafeClaim: true,
      status,
      publishedAt: status === 'PUBLISHED' ? new Date() : null,
    });
  }

  it('returns an empty list when nothing is published', async () => {
    const res = await listFeaturedLibrary(dbCtx.db, null);
    expect(res.items).toEqual([]);
    expect(typeof res.provisional).toBe('boolean');
  });

  it('lists only PUBLISHED items, capped at the limit, via the SQL fallback', async () => {
    await addItem(0, 'DRAFT');
    for (let n = 1; n <= 10; n++) await addItem(n, 'PUBLISHED');

    const { items } = await listFeaturedLibrary(dbCtx.db, null);
    expect(items).toHaveLength(8);
    expect(items.map((i) => i.slug)).not.toContain('item-0');
    expect(items.every((i) => i.minPriceIdr > 0)).toBe(true);

    const three = await listFeaturedLibrary(dbCtx.db, null, 3);
    expect(three.items).toHaveLength(3);
  });
});
