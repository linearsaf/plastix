import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv, slicerEnv } from '@taktils/env';
import { afterAll, describe, expect, it } from 'vitest';
import { createJobsDirFromEnv, createSlicerTransport } from './create-transport.ts';
import { asciiCubeStl } from './test-meshes.ts';

// Same contract for every transport (ADR 0001). CI runs this file twice: socket and docker-exec.
const configured = process.env.SLICER_TRANSPORT !== undefined;
if (!configured && process.env.REQUIRE_SLICER === '1') {
  throw new Error('REQUIRE_SLICER=1 but SLICER_TRANSPORT is not set');
}
if (!configured) console.warn('[worker] SLICER_TRANSPORT not set: skipping slicer contract tests');

describe.skipIf(!configured)(`slicer contract (${process.env.SLICER_TRANSPORT})`, () => {
  const env = configured ? loadEnv(slicerEnv) : undefined;
  const transport = env && createSlicerTransport(env);
  const jobs = env && createJobsDirFromEnv(env);
  const jobId = `contract-${process.pid}-${Date.now()}`;
  afterAll(async () => jobs?.remove(jobId));

  it('reports versions', async () => {
    const health = await transport?.health();
    expect(health?.bambuVersion).toMatch(/^\d+\.\d+/);
    expect(health?.profileVersion.startsWith(`${health?.bambuVersion}+`)).toBe(true);
  });

  it('slices a 20 mm PLA cube on Standar', async () => {
    if (!transport || !jobs) throw new Error('unreachable');
    const job = await jobs.create(jobId);
    await writeFile(join(job.hostDir, 'cube.stl'), asciiCubeStl(20));
    const result = await transport.assessAndSlice({
      inputPath: `${job.sandboxDir}/cube.stl`,
      outputDir: `${job.sandboxDir}/out`,
      nozzleMm: 0.4,
      materialCode: 'PLA',
      presetCode: 'standar',
      scaleFactor: 1,
      rotationDeg: null,
      timeoutSeconds: 120,
    });
    expect(result.overallStatus).toBe('PASS');
    const slice = result.slices[0];
    if (!slice || slice.status !== 'PASS')
      throw new Error(`expected a PASS slice, got ${JSON.stringify(slice)}`);
    expect(slice.weightGrams).toBeGreaterThan(1);
    expect(slice.weightGrams).toBeLessThan(10);
    expect(slice.output3mfPath && jobs.toHost(slice.output3mfPath)).toContain(jobId);
  });
});
