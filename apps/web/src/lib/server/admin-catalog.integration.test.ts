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
} from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { createMeiliClient, ensureCatalogIndex, searchCatalog } from '@taktils/search';
import { FsStorageDriver } from '@taktils/storage';
import { eq } from 'drizzle-orm';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AdminCatalogNotFoundError,
  appendCatalogRender,
  bulkImportCatalogZip,
  CatalogPublishError,
  createCatalogItem,
  listAdminCatalog,
  updateCatalogItem,
} from './admin-catalog.ts';
import { revalidateCatalog } from './library.ts';

vi.mock('./library.ts', async (importOriginal) => ({
  ...(await importOriginal()),
  revalidateCatalog: vi.fn(),
}));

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
    storageDir = await mkdtemp(join(tmpdir(), 'taktils-admin-cat-'));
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

  it('appends a catalog render after real photos, or ahead of them when there are none', async () => {
    const [existing] = await dbCtx.db.select().from(catalogItems).limit(1);
    if (!existing) throw new Error('fixture incomplete');
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const base = {
      description: 'Kotak dengan tutup.',
      primaryCategoryId: existing.primaryCategoryId,
      allowedMaterialCodes: ['PLA' as const],
      designSource: 'SAF_OWNED' as const,
      license: { type: 'SAF_OWNED' as const },
      modelFile: { name: 'kotak.stl', bytes: new TextEncoder().encode('solid') },
    };
    const withPhoto = await createCatalogItem(dbCtx.db, storage, null, 'curator-1', {
      ...base,
      title: 'Kotak Render Foto',
      photos: [{ name: 'a.png', bytes: png }],
    });
    const noPhoto = await createCatalogItem(dbCtx.db, storage, null, 'curator-1', {
      ...base,
      title: 'Kotak Render Kosong',
    });

    const first = await appendCatalogRender(dbCtx.db, storage, null, withPhoto.id, png, 'curator-1');
    expect(first.key).toBe(`catalog/renders/${withPhoto.id}/1.png`);
    expect(await storage.headObject(first.key)).toMatchObject({ exists: true });
    const second = await appendCatalogRender(dbCtx.db, storage, null, withPhoto.id, png, 'curator-1');
    expect(second.key).toBe(`catalog/renders/${withPhoto.id}/2.png`);
    const [rowA] = await dbCtx.db.select().from(catalogItems).where(eq(catalogItems.id, withPhoto.id));
    expect(rowA?.photosJson).toHaveLength(3);
    expect(rowA?.photosJson.slice(1)).toEqual([first.key, second.key]);
    expect(rowA?.photosJson[0]).not.toContain('catalog/renders/');

    const lone = await appendCatalogRender(dbCtx.db, storage, null, noPhoto.id, png, 'curator-1');
    const lone2 = await appendCatalogRender(dbCtx.db, storage, null, noPhoto.id, png, 'curator-1');
    const [rowB] = await dbCtx.db.select().from(catalogItems).where(eq(catalogItems.id, noPhoto.id));
    expect(rowB?.photosJson).toEqual([lone2.key, lone.key]);

    const audits = await dbCtx.db.select().from(auditLogs).where(eq(auditLogs.entityId, withPhoto.id));
    expect(audits.filter((a) => a.action === 'catalog.render_added')).toHaveLength(2);
    expect(revalidateCatalog).toHaveBeenCalledWith(withPhoto.slug);

    await expect(
      appendCatalogRender(dbCtx.db, storage, null, '00000000-0000-7000-8000-000000000009', png, 'curator-1'),
    ).rejects.toThrow(AdminCatalogNotFoundError);
  });

  it('re-indexes a published item so its search card shows the new render', async () => {
    // The item published in the first test; drop its photo so the render becomes the lead image.
    const [item] = await dbCtx.db.select().from(catalogItems).where(eq(catalogItems.title, 'Stand Kurator'));
    if (item?.status !== 'PUBLISHED') throw new Error('fixture incomplete');
    await dbCtx.db.update(catalogItems).set({ photosJson: [] }).where(eq(catalogItems.id, item.id));
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6]);

    const { key } = await appendCatalogRender(dbCtx.db, storage, meili, item.id, png, 'curator-1');

    const hits = await searchCatalog(meili, { q: 'Stand Kurator' });
    expect(hits.hits.find((h) => h.id === item.id)?.thumbnailKey).toBe(key);
  });

  it('keeps the stored render when the search sync fails', async () => {
    const [item] = await dbCtx.db.select().from(catalogItems).where(eq(catalogItems.title, 'Stand Kurator'));
    if (!item) throw new Error('fixture incomplete');
    const broken = createMeiliClient({
      MEILISEARCH_URL: 'http://127.0.0.1:9',
      MEILISEARCH_MASTER_KEY: 'test-meili-master-key-123',
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]);

    const { key } = await appendCatalogRender(dbCtx.db, storage, broken, item.id, png, 'curator-1');

    const [row] = await dbCtx.db.select().from(catalogItems).where(eq(catalogItems.id, item.id));
    expect(row?.photosJson).toContain(key);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
