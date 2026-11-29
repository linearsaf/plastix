// @vitest-environment node
import {
  materials,
  modelFiles,
  orderItems,
  orders,
  printerNozzles,
  printers,
  productionJobs,
  qualityPresets,
  sliceResults,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { completeJob, failJob, listProductionQueue, productionFile, startJob } from './admin-production.ts';
import { adminFixtures, STAFF } from './test-fixtures.ts';

describe.skipIf(!dockerAvailable)('production queue (M9 Task 4)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  async function paidOrderJobs() {
    const { order, model } = await fx.createPaidOrder();
    const rows = await ctx.db
      .select({ job: productionJobs, itemType: orderItems.itemType })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(eq(orderItems.orderId, order.id));
    const upload = rows.find((r) => r.itemType === 'UPLOAD_PRINT')?.job;
    const library = rows.find((r) => r.itemType === 'LIBRARY_PRINT')?.job;
    if (!upload || !library) throw new Error('jobs missing');
    return { order, model, upload, library };
  }

  const orderStatus = async (id: string) =>
    (await ctx.db.select().from(orders).where(eq(orders.id, id)))[0]?.status;
  const stock = async (id: string) => (await fx.filament(id))?.stockGrams ?? -1;

  /** A curated catalog pre-slice with a G-code, the way M7 stores it. */
  async function curatedSlice(tag: string) {
    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    if (!printer || !nozzle || !pla || !standar) throw new Error('seed incomplete');
    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        originalFilename: `${tag}.stl`,
        sha256: tag.padEnd(64, 'c'),
        format: 'stl',
        sizeBytes: 100,
        storageKey: `catalog/${tag}.stl`,
        sourceType: 'CATALOG',
      })
      .returning();
    if (!model) throw new Error('model');
    const key = `slices/${tag}.gcode.3mf`;
    const [slice] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: model.id,
        printerId: printer.id,
        nozzleId: nozzle.id,
        presetId: standar.id,
        materialId: pla.id,
        filamentWeightG: 12.3,
        printTimeSeconds: 1800,
        outputStorageKey: key,
        partsJson: [
          { partIndex: 0, weightG: 12.3, printTimeSeconds: 1800, layerCount: 90, outputStorageKey: key },
        ],
      })
      .returning();
    if (!slice) throw new Error('slice');
    return { slice, key };
  }

  it('a paid library order gets G-code from the curated slice', async () => {
    const { slice, key } = await curatedSlice('lib-gcode');
    const created = await fx.createUnpaidOrder();
    await ctx.db
      .update(orderItems)
      .set({ sliceResultId: slice.id })
      .where(and(eq(orderItems.orderId, created.order.id), eq(orderItems.itemType, 'LIBRARY_PRINT')));
    expect((await fx.webhook(created.order.orderNumber)).status).toBe(200);

    const [row] = await ctx.db
      .select({ job: productionJobs })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(and(eq(orderItems.orderId, created.order.id), eq(orderItems.itemType, 'LIBRARY_PRINT')));
    expect(row?.job.sliceResultId).toBe(slice.id);
    const queued = (await listProductionQueue(ctx.db)).groups.flatMap((g) => g.jobs);
    const lib = queued.find((j) => j.jobId === row?.job.id);
    expect(lib?.gcodeParts.length).toBeGreaterThanOrEqual(1);
    expect(lib?.gcodePurged).toBe(false);
    expect((await productionFile(ctx.db, row?.job.id ?? '', 'gcode', 0))?.key).toBe(key);
  });

  it('flags a job whose G-code was purged and offers no empty download', async () => {
    const { slice } = await curatedSlice('purged-gcode');
    const { upload } = await paidOrderJobs();
    await ctx.db
      .update(sliceResults)
      .set({
        outputStorageKey: null,
        gcodePurgedAt: new Date(),
        partsJson: slice.partsJson.map((p) => ({ ...p, outputStorageKey: '' })),
      })
      .where(eq(sliceResults.id, slice.id));
    await ctx.db
      .update(productionJobs)
      .set({ sliceResultId: slice.id })
      .where(eq(productionJobs.id, upload.id));
    const job = (await listProductionQueue(ctx.db)).groups
      .flatMap((g) => g.jobs)
      .find((j) => j.jobId === upload.id);
    expect(job).toMatchObject({ gcodeParts: [], gcodePurged: true });
    expect(await productionFile(ctx.db, upload.id, 'gcode', 0)).toBeNull();
  });

  it('groups queued jobs by nozzle × material × filament, earliest due first, with their files', async () => {
    const { order, upload, library } = await paidOrderJobs();
    const queue = await listProductionQueue(ctx.db);
    expect(queue.printing.map((j) => j.jobId)).not.toContain(upload.id);

    const all = queue.groups.flatMap((g) => g.jobs);
    const up = all.find((j) => j.jobId === upload.id);
    const lib = all.find((j) => j.jobId === library.id);
    expect(up).toMatchObject({
      orderNumber: order.orderNumber,
      itemTitle: 'Bracket',
      quantity: 2,
      materialCode: 'PLA',
      nozzleMm: 0.4,
      gcodeParts: [0, 1],
      hasModel: true,
      attemptNumber: 1,
    });
    expect(up?.slots.map((s) => s.colorName)).toEqual(['Hijau', 'Merah']);
    expect(lib).toMatchObject({ gcodeParts: [], hasModel: false });

    const upGroup = queue.groups.find((g) => g.jobs.some((j) => j.jobId === upload.id));
    const libGroup = queue.groups.find((g) => g.jobs.some((j) => j.jobId === library.id));
    expect(upGroup?.key).not.toBe(libGroup?.key);
    expect(upGroup).toMatchObject({ nozzleMm: 0.4, materialCode: 'PLA' });
    for (const g of queue.groups) {
      const due = g.jobs.map((j) => j.priorityDueAt.getTime());
      expect(due).toEqual([...due].sort((a, b) => a - b));
    }
  });

  it('resolves job files to storage keys with readable names, never for missing parts', async () => {
    const { order, upload, library, model } = await paidOrderJobs();
    const g1 = await productionFile(ctx.db, upload.id, 'gcode', 1);
    expect(g1?.key).toMatch(/_p1\.gcode\.3mf$/);
    expect(g1?.filename).toBe(`${order.orderNumber}-bracket-plat2.gcode.3mf`);
    expect((await productionFile(ctx.db, upload.id, 'model', 0))?.key).toBe(model.storageKey);
    expect(await productionFile(ctx.db, upload.id, 'gcode', 2)).toBeNull();
    expect(await productionFile(ctx.db, library.id, 'gcode', 0)).toBeNull();
    expect(await productionFile(ctx.db, library.id, 'model', 0)).toBeNull();
    expect(await productionFile(ctx.db, '00000000-0000-7000-8000-000000000000', 'gcode', 0)).toBeNull();
  });

  it('starts only by hand, records a PC re-slice estimate, and moves the order to printing', async () => {
    const { order, upload } = await paidOrderJobs();
    await expect(startJob(ctx.db, STAFF, upload.id, { reslicedOnPc: true })).rejects.toMatchObject({
      code: 'pc_estimate_required',
    });
    const res = await startJob(ctx.db, STAFF, upload.id, {
      reslicedOnPc: true,
      pcEstWeightG: 51,
      pcEstTimeSeconds: 7400,
      notes: 'Brim ditambah di PC',
    });
    expect(res.orderStatus).toBe('printing');
    const [job] = await ctx.db.select().from(productionJobs).where(eq(productionJobs.id, upload.id));
    expect(job).toMatchObject({
      status: 'PRINTING',
      reslicedOnPc: true,
      pcEstWeightG: 51,
      pcEstTimeSeconds: 7400,
      notes: 'Brim ditambah di PC',
      operatorId: STAFF,
    });
    expect(job?.startedAt).toBeInstanceOf(Date);
    expect(await orderStatus(order.id)).toBe('printing');
    await expect(startJob(ctx.db, STAFF, upload.id, {})).rejects.toMatchObject({ code: 'job_not_queued' });
  });

  it('completes with measured weight and time, deducting stock and releasing the reservation', async () => {
    const { order, upload, library } = await paidOrderJobs();
    const hijauStock = await stock(fx.hijauId);
    const merahStock = await stock(fx.merahId);
    const hijauReserved = await fx.reserved(fx.hijauId);

    await expect(
      completeJob(ctx.db, STAFF, upload.id, { actualWeightG: 52, actualTimeSeconds: 7500 }),
    ).rejects.toMatchObject({ code: 'job_not_printing' });
    await startJob(ctx.db, STAFF, upload.id, {});
    await expect(
      completeJob(ctx.db, STAFF, upload.id, { actualWeightG: 0, actualTimeSeconds: 7500 }),
    ).rejects.toMatchObject({ code: 'actual_invalid' });

    const res = await completeJob(ctx.db, STAFF, upload.id, { actualWeightG: 52, actualTimeSeconds: 7500 });
    expect(res.orderStatus).toBe('printing');
    // 52 g split 40:10 → 42 g hijau, 10 g merah
    expect(await stock(fx.hijauId)).toBe(hijauStock - 42);
    expect(await stock(fx.merahId)).toBe(merahStock - 10);
    expect(await fx.reserved(fx.hijauId)).toBe(hijauReserved - 40);
    const [done] = await ctx.db.select().from(productionJobs).where(eq(productionJobs.id, upload.id));
    expect(done).toMatchObject({
      status: 'COMPLETED',
      actualWeightG: 52,
      actualTimeSeconds: 7500,
      reservedGramsJson: {},
    });

    await startJob(ctx.db, STAFF, library.id, {});
    const last = await completeJob(ctx.db, STAFF, library.id, { actualWeightG: 12, actualTimeSeconds: 1700 });
    expect(last.orderStatus).toBe('qc');
    expect(await orderStatus(order.id)).toBe('qc');
  });

  it('turns a failed print into a new queued attempt at no charge, keeping the reservation', async () => {
    const { order, upload } = await paidOrderJobs();
    await startJob(ctx.db, STAFF, upload.id, {});
    const hijauStock = await stock(fx.hijauId);
    const merahStock = await stock(fx.merahId);
    const hijauReserved = await fx.reserved(fx.hijauId);

    await expect(failJob(ctx.db, STAFF, upload.id, { reason: ' ', wastedWeightG: 8 })).rejects.toMatchObject({
      code: 'reason_required',
    });
    const res = await failJob(ctx.db, STAFF, upload.id, { reason: 'Warping di sudut', wastedWeightG: 8 });
    expect(res.orderStatus).toBe('queued');

    const [failed] = await ctx.db.select().from(productionJobs).where(eq(productionJobs.id, upload.id));
    expect(failed).toMatchObject({ status: 'FAILED', failureReason: 'Warping di sudut', wastedWeightG: 8 });
    const [retry] = await ctx.db
      .select()
      .from(productionJobs)
      .where(and(eq(productionJobs.orderItemId, upload.orderItemId), eq(productionJobs.attemptNumber, 2)));
    expect(retry).toMatchObject({
      status: 'QUEUED',
      reservedGramsJson: { [fx.hijauId]: 40, [fx.merahId]: 10 },
    });
    expect(res.retryJobId).toBe(retry?.id);
    // 8 g wasted split 40:10 → 6.4 / 1.6 → 6 + 2 by largest remainder
    expect(await stock(fx.hijauId)).toBe(hijauStock - 6);
    expect(await stock(fx.merahId)).toBe(merahStock - 2);
    expect(await fx.reserved(fx.hijauId)).toBe(hijauReserved);
    expect(await orderStatus(order.id)).toBe('queued');
  });
});
