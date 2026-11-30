import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  auditLogs,
  cartItems,
  carts,
  materials,
  modelFiles,
  orderItems,
  orders,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  sliceResults,
  user,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { FsStorageDriver } from '@plastix/storage';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purgeExpiredUploads } from './retention.ts';

const describeWithDocker = dockerAvailable ? describe : describe.skip;
const DAY = 86_400_000;

describeWithDocker('upload retention (PRD §10, M9 Task 9)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let root = '';
  let storage: FsStorageDriver;
  let seq = 0;
  const now = new Date('2026-12-30T20:00:00Z');
  let ids: { printer: string; nozzle: string; preset: string; material: string };

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
    root = await mkdtemp(join(tmpdir(), 'plastix-retention-'));
    storage = new FsStorageDriver({
      rootDir: root,
      baseUrl: 'http://localhost:3000',
      hmacSecret: 'a'.repeat(32),
    });
    await ctx.db.insert(user).values({ id: 'ret-u1', name: 'Pengunggah', email: 'ret@example.test' });
    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [preset] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [material] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    if (!printer || !nozzle || !preset || !material) throw new Error('seed incomplete');
    ids = { printer: printer.id, nozzle: nozzle.id, preset: preset.id, material: material.id };
  }, 180_000);

  afterAll(async () => {
    await ctx?.stop();
    await rm(root, { recursive: true, force: true });
  });

  const exists = async (key: string) => (await storage.headObject(key)).exists;

  /** An upload with its file, a preview and a two-plate slice in storage. */
  async function upload(
    opts: { sha?: string; expiresAt?: Date | null; sourceType?: 'UPLOAD' | 'CATALOG' } = {},
  ) {
    seq += 1;
    const sha = opts.sha ?? String(seq).padStart(64, 'c');
    const storageKey = `uploads/2026/11/ret-${seq}.stl`;
    const previewKey = `previews/${sha.slice(0, 2)}/${sha}_p1.glb`;
    const plate1 = `slices/${sha.slice(0, 2)}/${sha}.gcode.3mf`;
    const plate2 = `slices/${sha.slice(0, 2)}/${sha}_p1.gcode.3mf`;
    for (const key of [storageKey, previewKey, plate1, plate2])
      await storage.putObject({ key, body: Buffer.from(key) });
    const [file] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: 'ret-u1',
        originalFilename: `part-${seq}.stl`,
        sha256: sha,
        format: 'stl',
        sizeBytes: 10,
        storageKey,
        previewStorageKey: previewKey,
        sourceType: opts.sourceType ?? 'UPLOAD',
        expiresAt: opts.expiresAt === undefined ? new Date(now.getTime() - DAY) : opts.expiresAt,
      })
      .returning();
    if (!file) throw new Error('file');
    const [slice] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: file.id,
        printerId: ids.printer,
        nozzleId: ids.nozzle,
        presetId: ids.preset,
        materialId: ids.material,
        filamentWeightG: 20,
        printTimeSeconds: 3600,
        outputStorageKey: plate1,
        partsJson: [
          { partIndex: 0, weightG: 10, printTimeSeconds: 1800, layerCount: 50, outputStorageKey: plate1 },
          { partIndex: 1, weightG: 10, printTimeSeconds: 1800, layerCount: 50, outputStorageKey: plate2 },
        ],
      })
      .returning();
    if (!slice) throw new Error('slice');
    return { file, slice, keys: { storageKey, previewKey, plate1, plate2 } };
  }

  async function order(fileId: string, sliceId: string, status: 'queued' | 'cancelled' | 'completed') {
    seq += 1;
    const [row] = await ctx.db
      .insert(orders)
      .values({
        orderNumber: `PLX-RET-${seq}`,
        userId: 'ret-u1',
        status,
        subtotalIdr: 1,
        totalIdr: 1,
        shippingAddressSnapshotJson: {},
        paymentExpiresAt: now,
      })
      .returning();
    if (!row) throw new Error('order');
    await ctx.db.insert(orderItems).values({
      orderId: row.id,
      itemType: 'UPLOAD_PRINT',
      title: 'x',
      modelFileId: fileId,
      sliceResultId: sliceId,
      lockedUnitPriceIdr: 1,
      lockedLineTotalIdr: 1,
      pricingSnapshotJson: {},
    });
  }

  const deletedAt = async (id: string) =>
    (await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, id)))[0]?.deletedAt ?? null;

  it('deletes an expired, never-ordered upload: its files, slices and cart line', async () => {
    const { file, keys } = await upload();
    await ctx.db.insert(carts).values({ userId: 'ret-u1' }).onConflictDoNothing({ target: carts.userId });
    const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, 'ret-u1'));
    if (!cart) throw new Error('cart');
    await ctx.db
      .insert(cartItems)
      .values({ cartId: cart.id, itemType: 'UPLOAD_PRINT', modelFileId: file.id });

    const result = await purgeExpiredUploads(ctx.db, storage, { now });
    expect(result.files).toBeGreaterThanOrEqual(1);
    for (const key of Object.values(keys)) expect(await exists(key), key).toBe(false);
    expect(await deletedAt(file.id)).toBeInstanceOf(Date);
    const [row] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, file.id));
    expect(row?.previewStorageKey).toBeNull();
    // The customer's file name is personal data too (M10-Q10).
    expect(row?.originalFilename).toBe(`deleted-${file.id.slice(0, 8)}.stl`);
    expect(
      await ctx.db.select().from(sliceResults).where(eq(sliceResults.modelFileId, file.id)),
    ).toHaveLength(0);
    expect(await ctx.db.select().from(cartItems).where(eq(cartItems.modelFileId, file.id))).toHaveLength(0);
  });

  it('keeps uploads that have not expired, have no expiry (ordered) or belong to the catalog', async () => {
    const fresh = await upload({ expiresAt: new Date(now.getTime() + DAY) });
    const ordered = await upload({ expiresAt: null });
    const catalog = await upload({ sourceType: 'CATALOG' });
    await purgeExpiredUploads(ctx.db, storage, { now });
    for (const u of [fresh, ordered, catalog]) {
      expect(await deletedAt(u.file.id)).toBeNull();
      expect(await exists(u.keys.storageKey)).toBe(true);
    }
  });

  it('keeps an expired upload that an open order still uses, but not one only a cancelled order used', async () => {
    const inProduction = await upload();
    await order(inProduction.file.id, inProduction.slice.id, 'queued');
    const abandoned = await upload();
    await order(abandoned.file.id, abandoned.slice.id, 'cancelled');
    await purgeExpiredUploads(ctx.db, storage, { now });
    expect(await deletedAt(inProduction.file.id)).toBeNull();
    expect(await exists(inProduction.keys.plate1)).toBe(true);
    expect(await deletedAt(abandoned.file.id)).toBeInstanceOf(Date);
    expect(await exists(abandoned.keys.storageKey)).toBe(false);
  });

  it('deletes the file of a finished order once its owner asked for their data to be deleted', async () => {
    const finished = await upload({ expiresAt: null });
    await order(finished.file.id, finished.slice.id, 'completed');
    await purgeExpiredUploads(ctx.db, storage, { now });
    expect(await deletedAt(finished.file.id)).toBeNull();
    // Self-service deletion (M9-Q5) sets expires_at to now.
    await ctx.db.update(modelFiles).set({ expiresAt: now }).where(eq(modelFiles.id, finished.file.id));
    await purgeExpiredUploads(ctx.db, storage, { now });
    expect(await deletedAt(finished.file.id)).toBeInstanceOf(Date);
    expect(await exists(finished.keys.storageKey)).toBe(false);
  });

  it('never deletes a preview or G-code another live file with the same content still uses', async () => {
    const sha = 'd'.repeat(64);
    const live = await upload({ sha, expiresAt: new Date(now.getTime() + DAY) });
    const expired = await upload({ sha });
    await purgeExpiredUploads(ctx.db, storage, { now });
    expect(await deletedAt(expired.file.id)).toBeInstanceOf(Date);
    expect(await exists(expired.keys.storageKey)).toBe(false);
    // Content-addressed keys are shared with the live upload.
    expect(await exists(live.keys.previewKey)).toBe(true);
    expect(await exists(live.keys.plate1)).toBe(true);
    expect(await exists(live.keys.plate2)).toBe(true);
  });

  /** What order G-code retention leaves behind: weights kept, keys emptied. */
  const markPurged = (s: Awaited<ReturnType<typeof upload>>['slice']) =>
    ctx.db
      .update(sliceResults)
      .set({
        outputStorageKey: null,
        partsJson: s.partsJson.map((p) => ({ ...p, outputStorageKey: '' })),
        gcodePurgedAt: now,
      })
      .where(eq(sliceResults.id, s.id));

  it('deletes an expired upload whose G-code was already purged without touching an empty key', async () => {
    const sha = 'a1'.repeat(32);
    const live = await upload({ sha, expiresAt: new Date(now.getTime() + DAY) });
    const expired = await upload({ sha });
    await markPurged(expired.slice);
    const result = await purgeExpiredUploads(ctx.db, storage, { now });
    expect(result.errors).toEqual([]);
    expect(await deletedAt(expired.file.id)).toBeInstanceOf(Date);
    expect(await exists(expired.keys.storageKey)).toBe(false);
    // The live upload's G-code is the same object and still needed.
    expect(await exists(live.keys.plate1)).toBe(true);
    expect(await exists(live.keys.plate2)).toBe(true);
  });

  it('a purged slice row no longer protects a shared G-code object', async () => {
    const sha = 'b2'.repeat(32);
    const purgedLive = await upload({ sha, expiresAt: new Date(now.getTime() + DAY) });
    // The purge marker decides, even if a purged row still named the key.
    await ctx.db
      .update(sliceResults)
      .set({ gcodePurgedAt: now })
      .where(eq(sliceResults.id, purgedLive.slice.id));
    const expired = await upload({ sha });
    await purgeExpiredUploads(ctx.db, storage, { now });
    expect(await exists(expired.keys.plate1)).toBe(false);
    expect(await exists(expired.keys.plate2)).toBe(false);
  });

  it('is idempotent, works in batches and leaves one audit summary per run without file names', async () => {
    for (let i = 0; i < 5; i += 1) await upload();
    const first = await purgeExpiredUploads(ctx.db, storage, { now, batchSize: 2 });
    expect(first.files).toBe(5);
    expect(first.errors).toEqual([]);
    const again = await purgeExpiredUploads(ctx.db, storage, { now });
    expect(again.files).toBe(0);
    const audits = await ctx.db.select().from(auditLogs).where(eq(auditLogs.action, 'retention.uploads'));
    expect(audits.at(-1)?.payloadJson).toMatchObject({ files: 0 });
    expect(JSON.stringify(audits.map((a) => a.payloadJson))).not.toContain('.stl');
  });
});
