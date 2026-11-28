import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  catalogItems,
  categories,
  createDb,
  licenses,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  sliceResults,
} from '@plastix/db';
import { createMeiliClient, ensureCatalogIndex, reindexCatalog } from '@plastix/search';
import { FsStorageDriver } from '@plastix/storage';
import { and, eq } from 'drizzle-orm';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(WEB_ROOT, '../..');

// Minimal valid 1x1 RGB PNG placeholder for E2E catalog photos & CC BY provenance proof.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function loadRootEnv(): void {
  const envPath = resolve(REPO_ROOT, '.env');
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export async function seedLibraryForE2e(): Promise<void> {
  loadRootEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required for E2E library seeding');

  const { db, close } = createDb(databaseUrl);
  try {
    await seed(db);

    const storageRoot = process.env.STORAGE_FS_ROOT;
    const storageHmac = process.env.STORAGE_HMAC_SECRET;
    const storage =
      storageRoot && storageHmac
        ? new FsStorageDriver({
            rootDir: storageRoot,
            baseUrl: process.env.APP_URL ?? 'http://localhost:3000',
            hmacSecret: storageHmac,
          })
        : null;

    if (storage) {
      await storage.putObject({
        key: 'catalog/e2e/stand-hp.png',
        body: TINY_PNG,
      });
      await storage.putObject({
        key: 'catalog/e2e/kotak-tutup.png',
        body: TINY_PNG,
      });
      await storage.putObject({
        key: 'catalog/e2e/proof-box.png',
        body: TINY_PNG,
      });
    }

    const [printer] = await db.select().from(printers).limit(1);
    const [nozzle] = await db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [petg] = await db.select().from(materials).where(eq(materials.code, 'PETG'));
    const [standar] = await db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [detail] = await db.select().from(qualityPresets).where(eq(qualityPresets.code, 'detail'));
    const [kuat] = await db.select().from(qualityPresets).where(eq(qualityPresets.code, 'kuat'));
    const [catGadget] = await db.select().from(categories).where(eq(categories.slug, 'gadget-elektronik'));
    const [catOrganizer] = await db
      .select()
      .from(categories)
      .where(eq(categories.slug, 'organizer-penyimpanan'));

    if (!printer || !nozzle || !pla || !petg || !standar || !detail || !kuat || !catGadget || !catOrganizer) {
      throw new Error('Base seed data incomplete for E2E library seed');
    }
    const printerId = printer.id;
    const nozzleId = nozzle.id;

    async function ensureCatalogFixture(input: {
      slug: string;
      title: string;
      titleEn: string;
      description: string;
      descriptionEn: string;
      sampleFile: string;
      format: 'stl' | '3mf';
      photoKey: string;
      categoryId: string;
      dims: [number, number, number];
      license:
        | { kind: 'SAF_OWNED' }
        | {
            kind: 'CC_BY';
            creatorName: string;
            originalTitle: string;
            sourceUrl: string;
            licenseVersion: string;
          };
      slices: Array<{
        materialId: string;
        presetId: string;
        weightG: number;
        printTimeSeconds: number;
      }>;
    }): Promise<void> {
      const [existing] = await db
        .select({ id: catalogItems.id, modelFileId: catalogItems.modelFileId })
        .from(catalogItems)
        .where(eq(catalogItems.slug, input.slug))
        .limit(1);

      let modelFileId: string;
      if (!existing) {
        const fileBytes = readFileSync(resolve(WEB_ROOT, 'public/samples', input.sampleFile));
        const storageKey = `models/e2e/${input.sampleFile}`;
        if (storage) {
          await storage.putObject({
            key: storageKey,
            body: fileBytes,
          });
        }
        const [insertedModel] = await db
          .insert(modelFiles)
          .values({
            originalFilename: input.sampleFile,
            sha256: createHash('sha256').update(fileBytes).digest('hex'),
            format: input.format,
            sizeBytes: fileBytes.byteLength,
            storageKey,
            dimXMm: input.dims[0],
            dimYMm: input.dims[1],
            dimZMm: input.dims[2],
            sourceType: 'CATALOG',
          })
          .returning({ id: modelFiles.id });
        if (!insertedModel) throw new Error(`Failed inserting model file for ${input.slug}`);
        modelFileId = insertedModel.id;

        const [insertedLicense] = await db
          .insert(licenses)
          .values(
            input.license.kind === 'SAF_OWNED'
              ? { type: 'SAF_OWNED', isModified: false }
              : {
                  type: 'CC_BY',
                  creatorName: input.license.creatorName,
                  originalTitle: input.license.originalTitle,
                  sourceUrl: input.license.sourceUrl,
                  licenseVersion: input.license.licenseVersion,
                  capturedAt: new Date('2026-11-01T00:00:00Z'),
                  proofStorageKey: 'catalog/e2e/proof-box.png',
                  isModified: true,
                },
          )
          .returning({ id: licenses.id });
        if (!insertedLicense) throw new Error(`Failed inserting license for ${input.slug}`);

        await db.insert(catalogItems).values({
          slug: input.slug,
          title: input.title,
          titleEn: input.titleEn,
          description: input.description,
          descriptionEn: input.descriptionEn,
          primaryCategoryId: input.categoryId,
          modelFileId,
          licenseId: insertedLicense.id,
          photosJson: [input.photoKey],
          allowedMaterialCodes: ['PLA', 'PETG'],
          allowedPresetIds: [],
          isScalable: false,
          needsSupport: false,
          assemblyType: 'SINGLE_PART',
          purpose: 'FUNCTIONAL',
          sizeClass: 'M',
          designSource: input.license.kind === 'SAF_OWNED' ? 'SAF_OWNED' : 'COMMUNITY',
          ipCleared: true,
          noFoodSafeClaim: true,
          status: 'PUBLISHED',
          popularityScore: input.license.kind === 'SAF_OWNED' ? 50 : 25,
          publishedAt: new Date('2026-11-15T00:00:00Z'),
        });
      } else {
        modelFileId = existing.modelFileId;
        await db
          .update(catalogItems)
          .set({
            photosJson: [input.photoKey],
            ipCleared: true,
            noFoodSafeClaim: true,
            status: 'PUBLISHED',
            publishedAt: new Date('2026-11-15T00:00:00Z'),
          })
          .where(eq(catalogItems.id, existing.id));
      }

      for (const s of input.slices) {
        const [existingSlice] = await db
          .select({ id: sliceResults.id })
          .from(sliceResults)
          .where(
            and(
              eq(sliceResults.modelFileId, modelFileId),
              eq(sliceResults.materialId, s.materialId),
              eq(sliceResults.presetId, s.presetId),
              eq(sliceResults.nozzleId, nozzleId),
              eq(sliceResults.scaleFactorBp, 10_000),
              eq(sliceResults.orientationHash, 'auto'),
            ),
          )
          .limit(1);
        if (!existingSlice) {
          await db.insert(sliceResults).values({
            modelFileId,
            printerId,
            nozzleId,
            presetId: s.presetId,
            materialId: s.materialId,
            scaleFactorBp: 10_000,
            orientationHash: 'auto',
            profileVersion: '02.09.02.62+stock',
            filamentWeightG: s.weightG,
            printTimeSeconds: s.printTimeSeconds,
          });
        }
      }
    }

    await ensureCatalogFixture({
      slug: 'stand-hp-meja-p1s',
      title: 'Stand HP Meja P1S',
      titleEn: 'Desk Phone Stand P1S',
      description: 'Penyangga ponsel ergonomis siap cetak dengan sudut pandang nyaman untuk meja kerja.',
      descriptionEn: 'Ergonomic desk phone stand ready to print cleanly on Bambu Lab P1S.',
      sampleFile: 'stand-hp-meja.stl',
      format: 'stl',
      photoKey: 'catalog/e2e/stand-hp.png',
      categoryId: catGadget.id,
      dims: [70, 80, 77.2],
      license: { kind: 'SAF_OWNED' },
      slices: [
        { materialId: pla.id, presetId: standar.id, weightG: 28, printTimeSeconds: 3900 },
        { materialId: pla.id, presetId: detail.id, weightG: 31, printTimeSeconds: 7200 },
        { materialId: pla.id, presetId: kuat.id, weightG: 44, printTimeSeconds: 5800 },
        { materialId: petg.id, presetId: standar.id, weightG: 29, printTimeSeconds: 4300 },
      ],
    });

    await ensureCatalogFixture({
      slug: 'kotak-tutup-2-bagian',
      title: 'Kotak Tutup 2 Bagian',
      titleEn: 'Two-Part Storage Box',
      description: 'Kotak organizer dua bagian dengan tutup presisi untuk baut dan komponen kecil.',
      descriptionEn: 'Two-part storage container with snug lid for small hardware and desk bits.',
      sampleFile: 'kotak-tutup-2-bagian.3mf',
      format: '3mf',
      photoKey: 'catalog/e2e/kotak-tutup.png',
      categoryId: catOrganizer.id,
      dims: [90, 90, 42],
      license: {
        kind: 'CC_BY',
        creatorName: 'Karsa Studio',
        originalTitle: 'Two-Part Storage Box',
        sourceUrl: 'https://example.com/two-part-box',
        licenseVersion: '4.0',
      },
      slices: [
        { materialId: pla.id, presetId: standar.id, weightG: 36, printTimeSeconds: 4800 },
        { materialId: petg.id, presetId: standar.id, weightG: 38, printTimeSeconds: 5100 },
      ],
    });

    if (process.env.MEILISEARCH_URL && process.env.MEILISEARCH_MASTER_KEY) {
      const meili = createMeiliClient({
        MEILISEARCH_URL: process.env.MEILISEARCH_URL,
        MEILISEARCH_MASTER_KEY: process.env.MEILISEARCH_MASTER_KEY,
      });
      await ensureCatalogIndex(meili);
      await reindexCatalog(db, meili);
    }
  } finally {
    await close();
  }
}

const isEntry =
  typeof process.argv[1] === 'string' &&
  fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase();

if (isEntry) {
  seedLibraryForE2e()
    .then(() => {
      console.log('Seeded E2E library catalog fixtures.');
      process.exit(0);
    })
    .catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    });
}
