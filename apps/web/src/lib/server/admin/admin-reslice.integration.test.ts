// @vitest-environment node
import { auditLogs, modelFiles, orderItems, productionJobs, sliceResults } from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { type SliceJobData, sliceJobId } from '@taktils/queue';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sliceJobDataFor } from '../slice-job-data.ts';
import { finishJobReslice, startJobReslice } from './admin-reslice.ts';
import { adminFixtures, STAFF } from './test-fixtures.ts';

describe.skipIf(!dockerAvailable)('re-slice a production job (M10a Task 3)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  /** A paid order whose upload job lost its G-code to retention (`purged`) or still has it. */
  async function uploadJob(purged: boolean) {
    const { order, model, slice } = await fx.createPaidOrder();
    const [row] = await ctx.db
      .select({ job: productionJobs })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(eq(productionJobs.sliceResultId, slice.id));
    if (!row) throw new Error('job missing');
    if (purged) {
      await ctx.db
        .update(sliceResults)
        .set({
          outputStorageKey: null,
          gcodePurgedAt: new Date(),
          scaleFactorBp: 12_500,
          orientationHash: '90,0,0',
          partsJson: slice.partsJson.map((p) => ({ ...p, outputStorageKey: '' })),
        })
        .where(eq(sliceResults.id, slice.id));
    }
    return { order, model, slice, job: row.job };
  }

  /** The id the worker queue gives this slice row's combination (what startJobReslice returns). */
  const idOf = async (sliceId: string) => {
    const data = await sliceJobDataFor(ctx.db, sliceId);
    if (!data || data === 'file_deleted') throw new Error('slice data');
    return sliceJobId(data);
  };

  const enqueue = () => vi.fn(async (_data: SliceJobData) => 'slice-job-1');

  it('rejects when G-code is still present', async () => {
    const { job } = await uploadJob(false);
    await expect(startJobReslice(ctx.db, STAFF, job.id, { enqueue: enqueue() })).rejects.toMatchObject({
      code: 'gcode_present',
      status: 409,
    });
  });

  it('rejects an unknown job and a job without a slice', async () => {
    await expect(
      startJobReslice(ctx.db, STAFF, '00000000-0000-7000-8000-000000000000', { enqueue: enqueue() }),
    ).rejects.toMatchObject({ code: 'not_found', status: 404 });
    const { job } = await uploadJob(false);
    await ctx.db.update(productionJobs).set({ sliceResultId: null }).where(eq(productionJobs.id, job.id));
    await expect(startJobReslice(ctx.db, STAFF, job.id, { enqueue: enqueue() })).rejects.toMatchObject({
      code: 'not_resliceable',
      status: 422,
    });
  });

  it('rejects when the model file is deleted', async () => {
    const { job, model } = await uploadJob(true);
    await ctx.db.update(modelFiles).set({ deletedAt: new Date() }).where(eq(modelFiles.id, model.id));
    await expect(startJobReslice(ctx.db, STAFF, job.id, { enqueue: enqueue() })).rejects.toMatchObject({
      code: 'model_deleted',
      status: 410,
    });
  });

  it("enqueues the job's combination with source upload", async () => {
    const { job, model, order } = await uploadJob(true);
    const queue = enqueue();
    expect(await startJobReslice(ctx.db, STAFF, job.id, { enqueue: queue })).toEqual({
      sliceJobId: 'slice-job-1',
    });
    expect(queue).toHaveBeenCalledWith({
      modelFileId: model.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      nozzleMm: 0.4,
      scaleFactorBp: 12_500,
      rotationDeg: [90, 0, 0],
      source: 'upload',
    });
    const logs = await ctx.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'production.reslice_started'));
    expect(logs.find((l) => l.entityId === order.orderNumber)).toMatchObject({ actorId: STAFF });
  });

  it('keeps the same slice row when the worker refilled it', async () => {
    const { job, model, slice } = await uploadJob(true);
    const pending = await finishJobReslice(ctx.db, STAFF, job.id, await idOf(slice.id), {
      jobResult: async () => ({ state: 'pending' }),
    });
    expect(pending).toEqual({ state: 'pending' });
    const done = await finishJobReslice(ctx.db, STAFF, job.id, await idOf(slice.id), {
      jobResult: async () => ({ state: 'done', modelFileId: model.id, sliceResultId: slice.id }),
    });
    expect(done).toEqual({ state: 'done' });
    const [after] = await ctx.db.select().from(productionJobs).where(eq(productionJobs.id, job.id));
    expect(after?.sliceResultId).toBe(slice.id);
  });

  it('relinks the job to a new slice row after a profile change', async () => {
    const { job, model, slice, order } = await uploadJob(true);
    const [fresh] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: model.id,
        printerId: slice.printerId,
        nozzleId: slice.nozzleId,
        presetId: slice.presetId,
        materialId: slice.materialId,
        profileVersion: 'v2',
        scaleFactorBp: 12_500,
        orientationHash: '90,0,0',
        filamentWeightG: 26,
        printTimeSeconds: 3700,
        outputStorageKey: 'slices/fresh.gcode.3mf',
      })
      .returning();
    if (!fresh) throw new Error('fresh slice');
    const res = await finishJobReslice(ctx.db, STAFF, job.id, await idOf(slice.id), {
      jobResult: async () => ({ state: 'done', modelFileId: model.id, sliceResultId: fresh.id }),
    });
    expect(res).toEqual({ state: 'done' });
    const [after] = await ctx.db.select().from(productionJobs).where(eq(productionJobs.id, job.id));
    expect(after?.sliceResultId).toBe(fresh.id);
    const logs = await ctx.db.select().from(auditLogs).where(eq(auditLogs.action, 'production.resliced'));
    expect(logs.find((l) => l.entityId === order.orderNumber)).toBeDefined();
  });

  it('rejects a result for another model file', async () => {
    const { job, slice } = await uploadJob(true);
    await expect(
      finishJobReslice(ctx.db, STAFF, job.id, await idOf(slice.id), {
        jobResult: async () => ({ state: 'done', modelFileId: 'other', sliceResultId: slice.id }),
      }),
    ).rejects.toMatchObject({ code: 'job_mismatch', status: 409 });
  });

  it('reports a failed re-slice', async () => {
    const { job, slice } = await uploadJob(true);
    await expect(
      finishJobReslice(ctx.db, STAFF, job.id, await idOf(slice.id), {
        jobResult: async () => ({ state: 'failed' }),
      }),
    ).rejects.toMatchObject({ code: 'reslice_failed', status: 422 });
  });

  it('rejects a polled job id and a result of another combination on the same file', async () => {
    const { job, model, slice } = await uploadJob(true);
    const other = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: model.id,
        printerId: slice.printerId,
        nozzleId: slice.nozzleId,
        presetId: slice.presetId,
        materialId: slice.materialId,
        scaleFactorBp: 5000,
        filamentWeightG: 8,
        printTimeSeconds: 900,
        outputStorageKey: 'slices/other.gcode.3mf',
      })
      .returning();
    const otherRow = other[0];
    if (!otherRow) throw new Error('other slice');
    const jobResult = vi.fn(async () => ({
      state: 'done' as const,
      modelFileId: model.id,
      sliceResultId: otherRow.id,
    }));
    // A poll for another combination's job id never reaches the queue.
    await expect(
      finishJobReslice(ctx.db, STAFF, job.id, await idOf(otherRow.id), { jobResult }),
    ).rejects.toMatchObject({ code: 'job_mismatch', status: 409 });
    expect(jobResult).not.toHaveBeenCalled();
    // Even with the right job id, a result row of a different combination is refused.
    await expect(
      finishJobReslice(ctx.db, STAFF, job.id, await idOf(slice.id), { jobResult }),
    ).rejects.toMatchObject({ code: 'job_mismatch', status: 409 });
    const [after] = await ctx.db.select().from(productionJobs).where(eq(productionJobs.id, job.id));
    expect(after?.sliceResultId).toBe(slice.id);
  });
});
