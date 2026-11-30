import { type Database, orderItems, orders, productionJobs, sliceResults } from '@taktils/db';
import { sliceJobId as expectedSliceJobId, type SliceJobData } from '@taktils/queue';
import { eq } from 'drizzle-orm';
import type { RequoteJob } from '../reorder.ts';
import { sliceJobDataFor } from '../slice-job-data.ts';
import { ProductionError } from './admin-production.ts';
import { audit } from './audit.ts';

/** The job, its current slice row and the order number, or a 404 / 422 when there is nothing to re-slice. */
async function resliceTarget(db: Database, jobId: string) {
  const [row] = await db
    .select({
      sliceResultId: productionJobs.sliceResultId,
      orderNumber: orders.orderNumber,
      slice: {
        modelFileId: sliceResults.modelFileId,
        materialId: sliceResults.materialId,
        presetId: sliceResults.presetId,
        nozzleId: sliceResults.nozzleId,
        scaleFactorBp: sliceResults.scaleFactorBp,
        orientationHash: sliceResults.orientationHash,
        outputStorageKey: sliceResults.outputStorageKey,
        gcodePurgedAt: sliceResults.gcodePurgedAt,
      },
    })
    .from(productionJobs)
    .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(sliceResults, eq(sliceResults.id, productionJobs.sliceResultId))
    .where(eq(productionJobs.id, jobId))
    .limit(1);
  if (!row) throw new ProductionError('not_found', 404);
  if (!row.sliceResultId || !row.slice) throw new ProductionError('not_resliceable');
  return { ...row, sliceResultId: row.sliceResultId, slice: row.slice };
}

/**
 * "Slice ulang": queues a fresh slice of the exact combination whose G-code retention deleted, so
 * the job can be downloaded again. Only for jobs whose G-code is really gone (409 otherwise).
 */
export async function startJobReslice(
  db: Database,
  actorId: string,
  jobId: string,
  deps: { enqueue: (data: SliceJobData) => Promise<string> },
): Promise<{ sliceJobId: string }> {
  const target = await resliceTarget(db, jobId);
  if (!target.slice.gcodePurgedAt) throw new ProductionError('gcode_present', 409);
  const data = await sliceJobDataFor(db, target.sliceResultId);
  if (data === 'file_deleted') throw new ProductionError('model_deleted', 410);
  if (!data) throw new ProductionError('not_resliceable');
  const sliceJobId = await deps.enqueue(data);
  await audit(db, {
    actorId,
    action: 'production.reslice_started',
    entityType: 'order',
    entityId: target.orderNumber,
    payload: { jobId, sliceResultId: target.sliceResultId, sliceJobId },
  });
  return { sliceJobId };
}

/**
 * Polls the re-slice. The worker refills the same slice row, or writes a new one when the profile
 * changed meanwhile (different cache key); either way the job is pointed at the result.
 */
export async function finishJobReslice(
  db: Database,
  actorId: string,
  jobId: string,
  sliceJobId: string,
  deps: { jobResult: (sliceJobId: string) => Promise<RequoteJob> },
): Promise<{ state: 'pending' } | { state: 'done' }> {
  const target = await resliceTarget(db, jobId);
  // The polled id is client-supplied: it must be the one this job's own combination maps to.
  const data = await sliceJobDataFor(db, target.sliceResultId);
  if (!data || data === 'file_deleted') throw new ProductionError('job_mismatch', 409);
  if (sliceJobId !== expectedSliceJobId(data)) throw new ProductionError('job_mismatch', 409);
  const job = await deps.jobResult(sliceJobId);
  if (job.state === 'pending') return { state: 'pending' };
  if (job.state === 'failed' || !job.sliceResultId) throw new ProductionError('reslice_failed');
  if (job.modelFileId !== target.slice.modelFileId) throw new ProductionError('job_mismatch', 409);
  const [fresh] = await db.select().from(sliceResults).where(eq(sliceResults.id, job.sliceResultId)).limit(1);
  // Only the profile version may differ (a new row); every other column is the combination.
  const same =
    fresh !== undefined &&
    fresh.modelFileId === target.slice.modelFileId &&
    fresh.materialId === target.slice.materialId &&
    fresh.presetId === target.slice.presetId &&
    fresh.nozzleId === target.slice.nozzleId &&
    fresh.scaleFactorBp === target.slice.scaleFactorBp &&
    fresh.orientationHash === target.slice.orientationHash;
  if (!fresh || !same) throw new ProductionError('job_mismatch', 409);
  await db.transaction(async (tx) => {
    await tx.update(productionJobs).set({ sliceResultId: fresh.id }).where(eq(productionJobs.id, jobId));
    await audit(tx, {
      actorId,
      action: 'production.resliced',
      entityType: 'order',
      entityId: target.orderNumber,
      payload: { jobId, from: target.sliceResultId, to: fresh.id },
    });
  });
  return { state: 'done' };
}
