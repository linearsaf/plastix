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
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMeiliClient, searchCatalog } from './meilisearch.ts';
import { reindexCatalog, syncCatalogItem } from './sync.ts';

describe.skipIf(!dockerAvailable)('Meilisearch catalog integration', () => {
  let dbCtx: Awaited<ReturnType<typeof startMigratedDb>>;
  let meiliContainer: StartedTestContainer;
  let meili: ReturnType<typeof createMeiliClient>;

  beforeAll(async () => {
    dbCtx = await startMigratedDb();
    await seed(dbCtx.db);
    meiliContainer = await new GenericContainer('getmeili/meilisearch:v1.58')
      .withEnvironment({ MEILI_MASTER_KEY: 'test-meili-master-key-123' })
      .withExposedPorts(7700)
      .withWaitStrategy(Wait.forHttp('/health', 7700))
      .start();
    meili = createMeiliClient({
      MEILISEARCH_URL: `http://${meiliContainer.getHost()}:${meiliContainer.getMappedPort(7700)}`,
      MEILISEARCH_MASTER_KEY: 'test-meili-master-key-123',
    });
  }, 180_000);

  afterAll(async () => {
    await meiliContainer?.stop();
    await dbCtx?.stop();
  });

  it('indexes published catalog items, supports ID-EN synonyms, typos, facet filtering and removal on archive', async () => {
    const [printer] = await dbCtx.db.select().from(printers).limit(1);
    const [nozzle] = await dbCtx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await dbCtx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await dbCtx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [childCat] = await dbCtx.db.select().from(categories).where(eq(categories.slug, 'stand-hp'));
    const fallbackCat =
      childCat ??
      (await dbCtx.db.select().from(categories).where(eq(categories.slug, 'gadget-elektronik')))[0];
    if (!printer || !nozzle || !pla || !standar || !fallbackCat) throw new Error('seed incomplete');

    const [model] = await dbCtx.db
      .insert(modelFiles)
      .values({
        originalFilename: 'stand-hp.stl',
        sha256: 'b'.repeat(64),
        format: 'stl',
        sizeBytes: 1200,
        storageKey: 'catalog/stand-hp/model.stl',
        sourceType: 'CATALOG',
      })
      .returning();
    const [lic] = await dbCtx.db.insert(licenses).values({ type: 'SAF_OWNED' }).returning();
    if (!model || !lic) throw new Error('fixture insert failed');

    await dbCtx.db.insert(sliceResults).values({
      modelFileId: model.id,
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: standar.id,
      materialId: pla.id,
      scaleFactorBp: 10_000,
      orientationHash: 'auto',
      profileVersion: '02.09.02.62+stock',
      filamentWeightG: 42,
      printTimeSeconds: 7200,
    });

    const [item] = await dbCtx.db
      .insert(catalogItems)
      .values({
        title: 'Dudukan HP Lipat Minimalis',
        titleEn: 'Foldable Phone Stand',
        slug: 'dudukan-hp-lipat-minimalis',
        description: 'Stand meja kokoh.',
        primaryCategoryId: fallbackCat.id,
        modelFileId: model.id,
        licenseId: lic.id,
        allowedPresetIds: [],
        allowedMaterialCodes: ['PLA'],
        designSource: 'SAF_OWNED',
        ipCleared: true,
        noFoodSafeClaim: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      })
      .returning();
    if (!item) throw new Error('catalog item insert failed');

    const reindex = await reindexCatalog(dbCtx.db, meili);
    expect(reindex).toEqual({ indexed: 1, skipped: 0 });

    // Parent category + English synonym + typo tolerance
    const bySynonym = await searchCatalog(meili, { q: 'phone stand', category: 'gadget-elektronik' });
    expect(bySynonym.hits.map((h) => h.slug)).toEqual(['dudukan-hp-lipat-minimalis']);

    const byTypo = await searchCatalog(meili, { q: 'dudukn' });
    expect(byTypo.hits.map((h) => h.slug)).toEqual(['dudukan-hp-lipat-minimalis']);

    // Archiving removes the document from Meilisearch
    await dbCtx.db.update(catalogItems).set({ status: 'ARCHIVED' }).where(eq(catalogItems.id, item.id));
    expect(await syncCatalogItem(dbCtx.db, meili, item.id)).toBe('deleted');
    const afterArchive = await searchCatalog(meili, { q: 'dudukan' });
    expect(afterArchive.hits).toHaveLength(0);
  });
});
