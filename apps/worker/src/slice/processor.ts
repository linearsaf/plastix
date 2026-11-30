import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { type Database, modelFiles } from '@plastix/db';
import {
  normalizeRotation,
  progressOf,
  type SliceJobData,
  type SliceOutcome,
  type SliceProgress,
  sliceCacheKey,
  sliceJobData,
} from '@plastix/queue';
import { buildPreviewKey, buildSliceOutputKey, type StorageDriver } from '@plastix/storage';
import { eq } from 'drizzle-orm';
import type { JobsDir } from '../slicer/jobs-dir.ts';
import type { SlicerTransport } from '../slicer/transport.ts';
import {
  type AssessmentRow,
  findModelFile,
  findSliceResult,
  resolveCombination,
  type SlicedPart,
  saveAssessment,
  saveSliceResult,
} from './persist.ts';

export interface SliceDeps {
  db: Database;
  storage: StorageDriver;
  transport: SlicerTransport;
  jobsDir: JobsDir;
  /** Budget for one sandbox request, all parts together. */
  timeoutSeconds?: number;
  /** Called when a PASS slice completes or hits cache (e.g. Meilisearch catalog sync). */
  onSliceComplete?:
    | ((info: { modelFileId: string; source: SliceJobData['source'] }) => Promise<void>)
    | undefined;
}

export interface SliceJobLike {
  id?: string | undefined;
  data: SliceJobData;
  updateProgress(progress: SliceProgress): Promise<unknown>;
}

export type { SliceOutcome };

const DEFAULT_TIMEOUT_SECONDS = 300;

/**
 * One slice job. Business outcomes (REJECT, MANUAL_REVIEW, needs scale) complete the job with an
 * outcome; only infrastructure errors (SlicerTransportError, storage, DB) throw and are retried.
 */
export async function processSlice(job: SliceJobLike, deps: SliceDeps): Promise<SliceOutcome> {
  const data = sliceJobData.parse(job.data);
  const { db, storage, transport, jobsDir } = deps;
  const reject = (reason: string): SliceOutcome => ({
    status: 'REJECT',
    sliceResultIds: [],
    cacheHit: false,
    reason,
  });

  const model = await findModelFile(db, data.modelFileId);
  if (!model) return reject('Model tidak ditemukan atau sudah dihapus.');
  const resolved = await resolveCombination(db, data);
  if (!resolved.ok) return reject(resolved.reason);

  const { profileVersion } = await transport.health();
  const key = {
    printerId: resolved.combo.printerId,
    nozzleId: resolved.combo.nozzleId,
    presetId: resolved.combo.presetId,
    materialId: resolved.combo.materialId,
    modelFileId: model.id,
    scaleFactorBp: data.scaleFactorBp,
    orientationHash: normalizeRotation(data.rotationDeg),
    profileVersion,
  };
  const cached = await findSliceResult(db, key);
  // A row whose G-code retention purged keeps its weights but cannot be printed: slice again.
  if (cached && cached.gcodePurgedAt === null) {
    await deps.onSliceComplete?.({ modelFileId: model.id, source: data.source });
    await job.updateProgress(progressOf('done'));
    return { status: 'PASS', sliceResultIds: [cached.id], cacheHit: true };
  }

  const workId = `${(job.id ?? 'job').replace(/[^A-Za-z0-9_-]/g, '')}-${randomBytes(4).toString('hex')}`;
  const dir = await jobsDir.create(workId);
  try {
    await job.updateProgress(progressOf('download'));
    const fileName = `model.${model.format}`;
    const hash = createHash('sha256');
    await pipeline(
      await storage.getObjectStream(model.storageKey),
      async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          hash.update(chunk);
          yield chunk;
        }
      },
      createWriteStream(join(dir.hostDir, fileName)),
    );
    if (hash.digest('hex') !== model.sha256.toLowerCase()) {
      return reject('File berubah setelah diunggah.');
    }

    await job.updateProgress(progressOf('analyze'));
    const result = await transport.assessAndSlice({
      inputPath: `${dir.sandboxDir}/${fileName}`,
      outputDir: `${dir.sandboxDir}/out`,
      nozzleMm: data.nozzleMm,
      materialCode: data.materialCode,
      presetCode: data.presetCode,
      supportsMultiColor: resolved.combo.supportsMultiColor,
      scaleFactor: data.scaleFactorBp / 10_000,
      rotationDeg: data.rotationDeg,
      timeoutSeconds: deps.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS,
    });

    const assessment: AssessmentRow = {
      modelFileId: model.id,
      printerId: resolved.combo.printerId,
      nozzleDiameterMm: data.nozzleMm,
      materialCode: data.materialCode,
      scaleFactor: data.scaleFactorBp / 10_000,
      status: result.overallStatus,
      checksJson: { checks: result.analysis.checks, parts: result.analysis.parts, slices: result.slices },
    };
    const sliced = result.slices.filter((s) => s.status === 'PASS');
    const complete =
      (result.overallStatus === 'PASS' || result.overallStatus === 'WARN') &&
      sliced.length > 0 &&
      sliced.length === result.slices.length;
    if (!complete) {
      await saveAssessment(db, assessment);
      await job.updateProgress(progressOf('done'));
      // Not sliceable as asked (needs scale or reorientation): WARN without a price.
      const status = result.overallStatus === 'PASS' ? 'WARN' : result.overallStatus;
      return { status, sliceResultIds: [], cacheHit: false };
    }

    await job.updateProgress(progressOf('upload'));
    const cacheKey = sliceCacheKey({
      sha256: model.sha256,
      materialCode: data.materialCode,
      presetCode: data.presetCode,
      nozzleMm: data.nozzleMm,
      scaleFactorBp: data.scaleFactorBp,
      orientation: key.orientationHash,
      profileVersion,
    });
    const parts: SlicedPart[] = [];
    for (const s of sliced) {
      if (s.status !== 'PASS' || !s.output3mfPath)
        throw new Error(`Sliced part ${s.partIndex} has no output`);
      const outputStorageKey = buildSliceOutputKey(
        s.partIndex === 0 ? cacheKey : `${cacheKey}_p${s.partIndex}`,
      );
      await storage.putObject({
        key: outputStorageKey,
        body: createReadStream(jobsDir.toHost(s.output3mfPath)),
        contentType: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
      });
      parts.push({
        partIndex: s.partIndex,
        weightG: s.weightGrams ?? 0,
        slotCount: s.slotCount,
        slotWeightsGrams: s.slotWeightsGrams,
        printTimeSeconds: s.printTimeSeconds ?? 0,
        layerCount: s.layerCount ?? 0,
        filamentMeters: s.filamentMeters ?? 0,
        outputStorageKey,
        warnings: s.slicerWarnings,
      });
    }
    const id = await saveSliceResult(db, key, assessment, parts);
    if (model.sourceType === 'CATALOG' && !model.previewStorageKey) {
      try {
        const previewRes = await transport.makePreview({
          inputPath: `${dir.sandboxDir}/${fileName}`,
          outputPath: `${dir.sandboxDir}/out/preview.glb`,
        });
        const previewKey = buildPreviewKey(model.sha256);
        await storage.putObject({
          key: previewKey,
          body: createReadStream(jobsDir.toHost(previewRes.outputPath)),
          contentType: 'model/gltf-binary',
        });
        await db
          .update(modelFiles)
          .set({
            previewStorageKey: previewKey,
            dimXMm: previewRes.dimsMm[0],
            dimYMm: previewRes.dimsMm[1],
            dimZMm: previewRes.dimsMm[2],
          })
          .where(eq(modelFiles.id, model.id));
      } catch (err) {
        console.warn(
          `[worker] preview export skipped for ${model.id}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
    await deps.onSliceComplete?.({ modelFileId: model.id, source: data.source });
    await job.updateProgress(progressOf('done'));
    return { status: result.overallStatus, sliceResultIds: [id], cacheHit: false };
  } finally {
    await jobsDir.remove(workId);
  }
}
