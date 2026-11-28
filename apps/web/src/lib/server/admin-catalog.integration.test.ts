// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  auditLogs,
  catalogItems,
  materials,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  sliceResults,
  user,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { createMeiliClient, ensureCatalogIndex, searchCatalog } from '@plastix/search';
import { FsStorageDriver } from '@plastix/storage';
import { eq } from 'drizzle-orm';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bulkImportCatalogZip,
  CatalogPublishError,
  createCatalogItem,
  listAdminCatalog,
  updateCatalogItem,
} from './admin-catalog.ts';

describe.skipIf(!dockerAvailable)('admin catalog service', () => {
  let dbCtx: Awaited<ReturnType<typeof startMigratedDb>>;
  let meiliContainer: StartedTestContainer;
  let meili: ReturnType<typeof createMeiliClient>;
  let storageDir: string;
  let storage: FsStorageDriver;

  beforeAll(async () => {
    dbCtx = await startMigratedDb();
    await seed(dbCtx.db);
    await dbCtx.db
      .insert(user)
      .values({ id: 'curator-1', name: 'Kurator', email: 'kurator@example.test', role: 'curator' })
      .onConflictDoNothing();
    meiliContainer = await new GenericContainer('getmeili/meilisearch:v1.58')
      .withEnvironment({ MEILI_MASTER_KEY: 'test-meili-master-key-123' })
      .withExposedPorts(7700)
      .withWaitStrategy(Wait.forHttp('/health', 7700))
      .start();
    meili = createMeiliClient({
      MEILISEARCH_URL: `http://${meiliContainer.getHost()}:${meiliContainer.getMappedPort(7700)}`,
      MEILISEARCH_MASTER_KEY: 'test-meili-master-key-123',
    });
    await ensureCatalogIndex(meili);
    storageDir = await mkdtemp(join(tmpdir(), 'plastix-admin-cat-'));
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

  it('enforces license/IP/preslice publish gates and supports bulk ZIP+CSV import', async () => {
    const csv = [
      'filename,title,title_en,description,primary_category_slug,tags,allowed_materials,design_source,license_type,creator_name,original_title,source_url,license_version,retrieved_at,proof_filename,photo_filenames',
      'stand.stl,Stand Kurator,Curated Stand,Penyangga HP kokoh,gadget-elektronik,stand;meja,PLA,SAF_OWNED,SAF_OWNED,,,,,,,stand.png',
    ].join('\n');

    const zipBytes = zipSync({
      'catalog.csv': new TextEncoder().encode(csv),
      'models/stand.stl': new TextEncoder().encode('solid cube\nendsolid cube\n'),
      'photos/stand.png': new Uint8Array([137, 80, 78, 71]),
    });

    const bulk = await bulkImportCatalogZip(dbCtx.db, storage, null, 'curator-1', zipBytes);
    expect(bulk.errors).toEqual([]);
    expect(bulk.created).toHaveLength(1);
    const createdId = bulk.created[0]?.id ?? '';

    const listed = await listAdminCatalog(dbCtx.db);
    expect(listed.find((i) => i.id === createdId)).toMatchObject({
      status: 'DRAFT',
      curatedTotal: 4,
      slicedCount: 0,
      photoCount: 1,
    });

    // Publish fails before IP/food-safe flags & curated pre-slice exist
    await expect(
      updateCatalogItem(dbCtx.db, meili, 'curator-1', createdId, { status: 'PUBLISHED' }),
    ).rejects.toThrow(CatalogPublishError);

    const [createdRow] = await dbCtx.db.select().from(catalogItems).where(eq(catalogItems.id, createdId));
    const [printer] = await dbCtx.db.select().from(printers).limit(1);
    const [nozzle] = await dbCtx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await dbCtx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await dbCtx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    if (!createdRow || !printer || !nozzle || !pla || !standar) throw new Error('fixture incomplete');

    await dbCtx.db.insert(sliceResults).values({
      modelFileId: createdRow.modelFileId,
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: standar.id,
      materialId: pla.id,
      scaleFactorBp: 10_000,
      orientationHash: 'auto',
      profileVersion: '02.09.02.62+stock',
      filamentWeightG: 25,
      printTimeSeconds: 3600,
    });

    // Direct creation with CC_BY missing provenance also blocks publishing
    const ccByMissing = await createCatalogItem(dbCtx.db, storage, null, 'curator-1', {
      title: 'Vas CC BY',
      description: 'Vas bunga geometris.',
      primaryCategoryId: createdRow.primaryCategoryId,
      allowedMaterialCodes: ['PLA'],
      designSource: 'COMMUNITY',
      license: { type: 'CC_BY', creatorName: 'Maker' },
      modelFile: { name: 'vas.stl', bytes: new TextEncoder().encode('solid') },
      ipCleared: true,
      noFoodSafeClaim: true,
    });
    await expect(
      updateCatalogItem(dbCtx.db, meili, 'curator-1', ccByMissing.id, { status: 'PUBLISHED' }),
    ).rejects.toThrow(CatalogPublishError);

    // Clear gates & publish first item -> indexed in Meilisearch & audit logged
    const published = await updateCatalogItem(dbCtx.db, meili, 'curator-1', createdId, {
      ipCleared: true,
      noFoodSafeClaim: true,
      status: 'PUBLISHED',
    });
    expect(published.status).toBe('PUBLISHED');

    const hits = await searchCatalog(meili, { q: 'Stand Kurator' });
    expect(hits.hits.map((h) => h.id)).toContain(createdId);

    const audits = await dbCtx.db.select().from(auditLogs).where(eq(auditLogs.entityId, createdId));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['catalog.create', 'catalog.publish']),
    );
  });
});
