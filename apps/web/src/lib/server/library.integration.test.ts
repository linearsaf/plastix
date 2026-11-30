// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  catalogItems,
  categories,
  licenses,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  searchMissLogs,
  seed,
  sliceResults,
} from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { createMeiliClient, reindexCatalog } from '@taktils/search';
import { FsStorageDriver } from '@taktils/storage';
import { eq } from 'drizzle-orm';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveCatalogMedia } from '@/app/api/catalog/media/route.ts';
import { getPublishedCatalogItem, parseLibraryParams, queryLibrary } from './library.ts';

describe.skipIf(!dockerAvailable)('library service & media security', () => {
  let dbCtx: Awaited<ReturnType<typeof startMigratedDb>>;
  let meiliContainer: StartedTestContainer;
  let meili: ReturnType<typeof createMeiliClient>;
  let storageDir: string;
  let storage: FsStorageDriver;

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
    storageDir = await mkdtemp(join(tmpdir(), 'taktils-media-'));
    storage = new FsStorageDriver({
      rootDir: storageDir,
      baseUrl: 'http://localhost:3000',
      hmacSecret: 'f4c2a9e7b1d36058a2c4e6f8b0d1a3c5',
    });
  }, 180_000);

  afterAll(async () => {
    await meiliContainer?.stop();
    await dbCtx?.stop();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  it('queries published items, logs search misses on empty queries, returns CC BY attribution, and guards /api/catalog/media', async () => {
    const [printer] = await dbCtx.db.select().from(printers).limit(1);
    const [nozzle] = await dbCtx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await dbCtx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await dbCtx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [cat] = await dbCtx.db
      .select()
      .from(categories)
      .where(eq(categories.slug, 'organizer-penyimpanan'));
    if (!printer || !nozzle || !pla || !standar || !cat) throw new Error('seed incomplete');

    const [model] = await dbCtx.db
      .insert(modelFiles)
      .values({
        originalFilename: 'kotak-tutup.3mf',
        sha256: 'd'.repeat(64),
        format: '3mf',
        sizeBytes: 1800,
        storageKey: 'catalog/kotak-tutup/model.3mf',
        previewStorageKey: 'previews/dd/kotak_p1.glb',
        dimXMm: 90,
        dimYMm: 60,
        dimZMm: 45,
        sourceType: 'CATALOG',
      })
      .returning();
    const [lic] = await dbCtx.db
      .insert(licenses)
      .values({
        type: 'CC_BY',
        creatorName: 'Budi Studio',
        originalTitle: 'Modular Box',
        sourceUrl: 'https://example.test/modular-box',
        licenseVersion: '4.0',
        capturedAt: new Date('2026-11-20T00:00:00Z'),
        proofStorageKey: 'licenses/l1/proof.png',
        isModified: true,
      })
      .returning();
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
      filamentWeightG: 35,
      printTimeSeconds: 5400,
    });

    const [item] = await dbCtx.db
      .insert(catalogItems)
      .values({
        title: 'Kotak Modular',
        titleEn: 'Modular Box',
        slug: 'kotak-modular',
        description: 'Kotak simpan dengan tutup rapat.',
        primaryCategoryId: cat.id,
        modelFileId: model.id,
        licenseId: lic.id,
        photosJson: ['catalog/kotak-modular/photo_0.png'],
        allowedPresetIds: [],
        allowedMaterialCodes: ['PLA'],
        designSource: 'COMMUNITY',
        ipCleared: true,
        noFoodSafeClaim: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      })
      .returning();
    if (!item) throw new Error('catalog item insert failed');

    await reindexCatalog(dbCtx.db, meili);

    const found = await queryLibrary(dbCtx.db, meili, parseLibraryParams(new URLSearchParams({ q: 'box' })));
    expect(found.items.map((i) => i.slug)).toContain('kotak-modular');

    // SQL fallback when client is null
    const fallback = await queryLibrary(
      dbCtx.db,
      null,
      parseLibraryParams(new URLSearchParams({ q: 'Modular' })),
    );
    expect(fallback.items.map((i) => i.slug)).toContain('kotak-modular');

    // Zero-hit query logs into search_miss_logs
    await queryLibrary(dbCtx.db, meili, parseLibraryParams(new URLSearchParams({ q: '  Roket   Mars  ' })));
    await queryLibrary(dbCtx.db, meili, parseLibraryParams(new URLSearchParams({ q: 'roket mars' })));
    const [miss] = await dbCtx.db
      .select()
      .from(searchMissLogs)
      .where(eq(searchMissLogs.normalizedQuery, 'roket mars'));
    expect(miss?.hitCount).toBe(2);

    // Product detail includes CC BY attribution, curated slices & ETA
    const detail = await getPublishedCatalogItem(dbCtx.db, 'kotak-modular');
    expect(detail?.attribution).toEqual({
      title: 'Modular Box',
      creator: 'Budi Studio',
      sourceUrl: 'https://example.test/modular-box',
      license: 'CC BY 4.0',
      modified: true,
    });
    expect(detail?.combinations).toHaveLength(1);
    expect(detail?.combinations[0]?.cheapestPriceIdr).toBeGreaterThan(0);

    // Media route security checks
    await storage.putObject({ key: 'catalog/kotak-modular/photo_0.png', body: Buffer.from('png') });
    await storage.putObject({ key: 'uploads/secret.stl', body: Buffer.from('stl') });
    await storage.putObject({ key: 'catalog/kotak-modular/model.stl', body: Buffer.from('stl') });

    const okRes = await serveCatalogMedia(
      new Request('http://localhost:3000/api/catalog/media?key=catalog/kotak-modular/photo_0.png'),
      storage,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Content-Type')).toBe('image/png');

    const privateRes = await serveCatalogMedia(
      new Request('http://localhost:3000/api/catalog/media?key=uploads/secret.stl'),
      storage,
    );
    expect(privateRes.status).toBe(403);

    const modelRes = await serveCatalogMedia(
      new Request('http://localhost:3000/api/catalog/media?key=catalog/kotak-modular/model.stl'),
      storage,
    );
    expect(modelRes.status).toBe(403);
  });
});
