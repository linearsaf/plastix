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
  productionJobs,
  qualityPresets,
  seed,
  sliceResults,
  user,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { FsStorageDriver } from '@plastix/storage';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saveSliceResult } from '../slice/persist.ts';
import { purgeOrderGcode } from './gcode-retention.ts';

const describeWithDocker = dockerAvailable ? describe : describe.skip;
const DAY = 86_400_000;

describeWithDocker('order G-code retention (PRD §10, M10-Q2)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let root = '';
  let storage: FsStorageDriver;
  let seq = 0;
  let cartId = '';
  const now = new Date('2027-02-15T20:00:00Z');
  const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);
  let ids: { printer: string; nozzle: string; preset: string; material: string };

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
    root = await mkdtemp(join(tmpdir(), 'plastix-gcode-retention-'));
    storage = new FsStorageDriver({
      rootDir: root,
      baseUrl: 'http://localhost:3000',
      hmacSecret: 'b'.repeat(32),
    });
    await ctx.db.insert(user).values({ id: 'gret-u1', name: 'Pelanggan', email: 'gret@example.test' });
    const [cart] = await ctx.db.insert(carts).values({ userId: 'gret-u1' }).returning();
    if (!cart) throw new Error('cart');
    cartId = cart.id;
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

  async function modelFile(opts: { sha?: string; sourceType?: 'UPLOAD' | 'CATALOG' } = {}) {
    seq += 1;
    const [file] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: 'gret-u1',
        originalFilename: `part-${seq}.stl`,
        sha256: opts.sha ?? String(seq).padStart(64, 'e'),
        format: 'stl',
        sizeBytes: 10,
        storageKey: `uploads/2027/01/gret-${seq}.stl`,
        sourceType: opts.sourceType ?? 'UPLOAD',
        // Ordered files have no expiry; upload retention is not under test here.
        expiresAt: null,
      })
      .returning();
    if (!file) throw new Error('file');
    return file;
  }

  /** A two-plate slice with both G-code objects in storage. */
  async function slice(
    fileId: string,
    opts: { createdAt?: Date; keyBase?: string; scaleFactorBp?: number } = {},
  ) {
    seq += 1;
    const base = opts.keyBase ?? `slices/gr/gret-${seq}`;
    const plate1 = `${base}.gcode.3mf`;
    const plate2 = `${base}_p1.gcode.3mf`;
    for (const key of [plate1, plate2]) await storage.putObject({ key, body: Buffer.from(key) });
    const [row] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: fileId,
        printerId: ids.printer,
        nozzleId: ids.nozzle,
        presetId: ids.preset,
        materialId: ids.material,
        scaleFactorBp: opts.scaleFactorBp ?? 10_000,
        filamentWeightG: 20,
        printTimeSeconds: 3600,
        outputStorageKey: plate1,
        partsJson: [
          { partIndex: 0, weightG: 10, printTimeSeconds: 1800, layerCount: 50, outputStorageKey: plate1 },
          { partIndex: 1, weightG: 10, printTimeSeconds: 1800, layerCount: 50, outputStorageKey: plate2 },
        ],
        createdAt: opts.createdAt ?? daysAgo(60),
      })
      .returning();
    if (!row) throw new Error('slice');
    return { row, keys: [plate1, plate2] };
  }

  async function order(
    fileId: string,
    sliceId: string,
    status: 'awaiting_payment' | 'printing' | 'completed' | 'cancelled',
    closedAt: Date | null,
  ) {
    seq += 1;
    const [row] = await ctx.db
      .insert(orders)
      .values({
        orderNumber: `PLX-GRET-${seq}`,
        userId: 'gret-u1',
        status,
        subtotalIdr: 1,
        totalIdr: 1,
        shippingAddressSnapshotJson: {},
        paymentExpiresAt: now,
        closedAt,
      })
      .returning();
    if (!row) throw new Error('order');
    const [item] = await ctx.db
      .insert(orderItems)
      .values({
        orderId: row.id,
        itemType: 'UPLOAD_PRINT',
        title: 'x',
        modelFileId: fileId,
        sliceResultId: sliceId,
        lockedUnitPriceIdr: 1,
        lockedLineTotalIdr: 1,
        pricingSnapshotJson: {},
      })
      .returning();
    if (!item) throw new Error('order item');
    return { order: row, item };
  }

  const sliceRow = async (id: string) =>
    (await ctx.db.select().from(sliceResults).where(eq(sliceResults.id, id)))[0];

  it('purges G-code of an upload slice whose order closed 31 days ago', async () => {
    const file = await modelFile();
    const { row, keys } = await slice(file.id);
    const { item } = await order(file.id, row.id, 'completed', daysAgo(31));
    const [job] = await ctx.db
      .insert(productionJobs)
      .values({
        orderItemId: item.id,
        printerId: ids.printer,
        nozzleDiameterMm: 0.4,
        sliceResultId: row.id,
        gcodeStorageKey: keys[0],
        status: 'COMPLETED',
        priorityDueAt: daysAgo(40),
      })
      .returning();

    const result = await purgeOrderGcode(ctx.db, storage, { now });

    expect(result.slices).toBeGreaterThanOrEqual(1);
    expect(result.errors).toEqual([]);
    for (const key of keys) expect(await exists(key), key).toBe(false);
    const after = await sliceRow(row.id);
    expect(after?.gcodePurgedAt?.toISOString()).toBe(now.toISOString());
    expect(after?.outputStorageKey).toBeNull();
    expect(after?.filamentWeightG).toBe(20);
    expect(after?.printTimeSeconds).toBe(3600);
    // Weights and times per plate stay for calibration and pricing; only the key goes.
    expect(after?.partsJson).toEqual([
      { partIndex: 0, weightG: 10, printTimeSeconds: 1800, layerCount: 50, outputStorageKey: '' },
      { partIndex: 1, weightG: 10, printTimeSeconds: 1800, layerCount: 50, outputStorageKey: '' },
    ]);
    const [jobAfter] = await ctx.db
      .select()
      .from(productionJobs)
      .where(eq(productionJobs.id, job?.id ?? ''));
    expect(jobAfter?.gcodeStorageKey).toBeNull();
  });

  it('keeps G-code while the order closed 29 days ago', async () => {
    const file = await modelFile();
    const { row, keys } = await slice(file.id);
    await order(file.id, row.id, 'cancelled', daysAgo(29));
    await purgeOrderGcode(ctx.db, storage, { now });
    expect((await sliceRow(row.id))?.gcodePurgedAt).toBeNull();
    for (const key of keys) expect(await exists(key), key).toBe(true);
  });

  it('holds the 30-day boundary to the minute whatever the worker timezone', async () => {
    // closed_at is `timestamp` (UTC wall time). A cutoff that skipped the column encoder was sent in
    // local time by node-postgres and moved the boundary by the UTC offset (7 h in Jakarta).
    const tz = process.env.TZ;
    process.env.TZ = 'Asia/Jakarta';
    try {
      expect(new Date(0).getTimezoneOffset()).toBe(-420);
      const file = await modelFile();
      const inside = await slice(file.id);
      await order(file.id, inside.row.id, 'completed', new Date(now.getTime() - 30 * DAY + 3_600_000));
      const past = await slice(file.id, { scaleFactorBp: 11_000 });
      await order(file.id, past.row.id, 'completed', new Date(now.getTime() - 30 * DAY - 60_000));

      await purgeOrderGcode(ctx.db, storage, { now });

      expect((await sliceRow(inside.row.id))?.gcodePurgedAt).toBeNull();
      for (const key of inside.keys) expect(await exists(key), key).toBe(true);
      expect((await sliceRow(past.row.id))?.gcodePurgedAt).toBeInstanceOf(Date);
      for (const key of past.keys) expect(await exists(key), key).toBe(false);
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  it('keeps G-code of an open order', async () => {
    const file = await modelFile();
    const printing = await slice(file.id);
    await order(file.id, printing.row.id, 'printing', null);
    const unpaid = await slice(file.id, { scaleFactorBp: 20_000 });
    await order(file.id, unpaid.row.id, 'awaiting_payment', null);
    await purgeOrderGcode(ctx.db, storage, { now });
    for (const s of [printing, unpaid]) {
      expect((await sliceRow(s.row.id))?.gcodePurgedAt).toBeNull();
      for (const key of s.keys) expect(await exists(key), key).toBe(true);
    }
  });

  it('keeps a slice younger than 30 days that no order uses', async () => {
    const file = await modelFile();
    const { row, keys } = await slice(file.id, { createdAt: daysAgo(29) });
    await purgeOrderGcode(ctx.db, storage, { now });
    expect((await sliceRow(row.id))?.gcodePurgedAt).toBeNull();
    for (const key of keys) expect(await exists(key), key).toBe(true);
  });

  it('purges an unordered slice older than 30 days on an ordered file', async () => {
    const file = await modelFile();
    const ordered = await slice(file.id);
    await order(file.id, ordered.row.id, 'printing', null);
    const quoteOnly = await slice(file.id, { scaleFactorBp: 15_000, createdAt: daysAgo(31) });
    await purgeOrderGcode(ctx.db, storage, { now });
    expect((await sliceRow(quoteOnly.row.id))?.gcodePurgedAt).toBeInstanceOf(Date);
    for (const key of quoteOnly.keys) expect(await exists(key), key).toBe(false);
    expect((await sliceRow(ordered.row.id))?.gcodePurgedAt).toBeNull();
    for (const key of ordered.keys) expect(await exists(key), key).toBe(true);
  });

  it('keeps a slice a cart line still points at', async () => {
    const file = await modelFile();
    const { row, keys } = await slice(file.id);
    await ctx.db
      .insert(cartItems)
      .values({ cartId, itemType: 'UPLOAD_PRINT', modelFileId: file.id, sliceResultId: row.id });
    await purgeOrderGcode(ctx.db, storage, { now });
    expect((await sliceRow(row.id))?.gcodePurgedAt).toBeNull();
    for (const key of keys) expect(await exists(key), key).toBe(true);
  });

  it('keeps a slice a production job of an open order points at', async () => {
    // A job re-linked to a newer slice than its order line (re-slice) still needs that G-code.
    const file = await modelFile();
    const original = await slice(file.id);
    const { item } = await order(file.id, original.row.id, 'printing', null);
    const resliced = await slice(file.id, { scaleFactorBp: 12_000 });
    await ctx.db.insert(productionJobs).values({
      orderItemId: item.id,
      printerId: ids.printer,
      nozzleDiameterMm: 0.4,
      sliceResultId: resliced.row.id,
      priorityDueAt: now,
    });
    await purgeOrderGcode(ctx.db, storage, { now });
    expect((await sliceRow(resliced.row.id))?.gcodePurgedAt).toBeNull();
    for (const key of resliced.keys) expect(await exists(key), key).toBe(true);
  });

  it('never touches catalog slices', async () => {
    const file = await modelFile({ sourceType: 'CATALOG' });
    const { row, keys } = await slice(file.id, { createdAt: daysAgo(200) });
    await order(file.id, row.id, 'completed', daysAgo(90));
    await purgeOrderGcode(ctx.db, storage, { now });
    expect((await sliceRow(row.id))?.gcodePurgedAt).toBeNull();
    for (const key of keys) expect(await exists(key), key).toBe(true);
  });

  it('keeps a shared object another live slice still uses', async () => {
    // Same bytes uploaded twice: the G-code key comes from the slice cache key, so both rows share it.
    const sha = 'f'.repeat(64);
    const keyBase = `slices/ff/${sha}`;
    const expiredFile = await modelFile({ sha });
    const liveFile = await modelFile({ sha });
    const expired = await slice(expiredFile.id, { keyBase });
    await order(expiredFile.id, expired.row.id, 'completed', daysAgo(45));
    const live = await slice(liveFile.id, { keyBase, createdAt: daysAgo(3) });

    await purgeOrderGcode(ctx.db, storage, { now });

    expect((await sliceRow(expired.row.id))?.gcodePurgedAt).toBeInstanceOf(Date);
    expect((await sliceRow(live.row.id))?.gcodePurgedAt).toBeNull();
    for (const key of live.keys) expect(await exists(key), key).toBe(true);
  });

  it('writes one count-only audit row', async () => {
    const before = await ctx.db.select().from(auditLogs).where(eq(auditLogs.action, 'retention.gcode'));
    const file = await modelFile();
    const { row } = await slice(file.id);
    await order(file.id, row.id, 'completed', daysAgo(31));

    const first = await purgeOrderGcode(ctx.db, storage, { now, batchSize: 1 });
    expect(first).toMatchObject({ slices: 1, objects: 2, errors: [] });
    const again = await purgeOrderGcode(ctx.db, storage, { now });
    expect(again).toEqual({ slices: 0, objects: 0, errors: [] });

    const audits = await ctx.db.select().from(auditLogs).where(eq(auditLogs.action, 'retention.gcode'));
    const added = audits.filter((a) => !before.some((b) => b.id === a.id));
    // One row per run, counts only.
    expect(added).toHaveLength(2);
    for (const a of added) {
      expect(a).toMatchObject({ actorId: null, entityType: 'retention', entityId: '2027-02-15' });
    }
    expect(added.map((a) => a.payloadJson)).toEqual(
      expect.arrayContaining([
        { slices: 1, objects: 2, errors: 0 },
        { slices: 0, objects: 0, errors: 0 },
      ]),
    );
    expect(JSON.stringify(audits.map((a) => a.payloadJson))).not.toContain('slices/');
  });

  it('a refilled row is not purged by the next run', async () => {
    // Real clock: the refill's created_at comes from the database (now()), not from `now` above.
    const today = new Date();
    const file = await modelFile();
    const { row } = await slice(file.id, { createdAt: new Date(today.getTime() - 60 * DAY) });
    await order(file.id, row.id, 'completed', new Date(today.getTime() - 45 * DAY));
    await purgeOrderGcode(ctx.db, storage, { now: today });
    expect((await sliceRow(row.id))?.gcodePurgedAt).toBeInstanceOf(Date);

    // "Slice ulang": the processor uploads fresh G-code and re-fills the same row.
    const plate = `slices/gr/refill-${row.id}.gcode.3mf`;
    await storage.putObject({ key: plate, body: Buffer.from(plate) });
    const id = await saveSliceResult(
      ctx.db,
      {
        modelFileId: file.id,
        printerId: ids.printer,
        nozzleId: ids.nozzle,
        presetId: ids.preset,
        materialId: ids.material,
        scaleFactorBp: row.scaleFactorBp,
        orientationHash: row.orientationHash,
        profileVersion: row.profileVersion,
      },
      {
        modelFileId: file.id,
        printerId: ids.printer,
        nozzleDiameterMm: 0.4,
        materialCode: 'PLA',
        scaleFactor: 1,
        status: 'PASS',
        checksJson: {},
      },
      [
        {
          partIndex: 0,
          weightG: 20,
          printTimeSeconds: 3600,
          layerCount: 50,
          filamentMeters: 6,
          outputStorageKey: plate,
          warnings: [],
        },
      ],
    );
    expect(id).toBe(row.id);
    const refilled = await sliceRow(row.id);
    expect(refilled?.gcodePurgedAt).toBeNull();
    // A refill is a fresh slice for retention.
    expect(refilled?.createdAt.getTime()).toBeGreaterThan(row.createdAt.getTime() + 30 * DAY);

    await purgeOrderGcode(ctx.db, storage, { now: new Date(today.getTime() + DAY) });

    expect((await sliceRow(row.id))?.gcodePurgedAt).toBeNull();
    expect((await sliceRow(row.id))?.outputStorageKey).toBe(plate);
    expect(await exists(plate)).toBe(true);
  });
});
