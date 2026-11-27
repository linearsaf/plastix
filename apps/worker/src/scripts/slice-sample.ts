// M4 gate: a ±20 MB STL must be assessed and sliced in ≤ 60 s through the configured transport.
// Run: node --env-file-if-exists=../../.env src/scripts/slice-sample.ts
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv, slicerEnv } from '@plastix/env';
import { createJobsDirFromEnv, createSlicerTransport } from '../slicer/create-transport.ts';

const GATE_MS = 60_000;

/** Binary STL of a UV sphere resting on the bed: rings × segments × 2 triangles (minus the poles). */
async function writeSphere(path: string, radius: number, rings: number, segments: number): Promise<number> {
  const point = (ring: number, seg: number) => {
    const theta = (Math.PI * ring) / rings;
    const phi = (2 * Math.PI * seg) / segments;
    return [
      radius * Math.sin(theta) * Math.cos(phi),
      radius * Math.sin(theta) * Math.sin(phi),
      radius + radius * Math.cos(theta),
    ] as const;
  };
  const triangles: Array<readonly (readonly number[])[]> = [];
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = point(r, s);
      const b = point(r + 1, s);
      const c = point(r + 1, s + 1);
      const d = point(r, s + 1);
      if (r !== 0) triangles.push([a, b, d]);
      if (r !== rings - 1) triangles.push([b, c, d]);
    }
  }
  const buf = Buffer.alloc(84 + triangles.length * 50);
  buf.write('plastix m4 gate sphere', 0, 'ascii');
  buf.writeUInt32LE(triangles.length, 80);
  triangles.forEach((tri, i) => {
    let o = 84 + i * 50 + 12; // normal left as zero: slicers recompute it
    for (const v of tri)
      for (const c of v) {
        buf.writeFloatLE(c, o);
        o += 4;
      }
  });
  const file = await open(path, 'w');
  await file.write(buf);
  await file.close();
  return buf.length;
}

const env = loadEnv(slicerEnv);
const transport = createSlicerTransport(env);
const jobs = createJobsDirFromEnv(env);
const jobId = `gate-${Date.now()}`;
const job = await jobs.create(jobId);
try {
  const bytes = await writeSphere(join(job.hostDir, 'sphere.stl'), 50, 400, 500);
  console.log(`sample: ${(bytes / 1024 / 1024).toFixed(1)} MB, transport ${env.SLICER_TRANSPORT}`);
  const started = Date.now();
  const result = await transport.assessAndSlice({
    inputPath: `${job.sandboxDir}/sphere.stl`,
    outputDir: `${job.sandboxDir}/out`,
    nozzleMm: 0.4,
    materialCode: 'PLA',
    presetCode: 'standar',
    scaleFactor: 1,
    rotationDeg: null,
    timeoutSeconds: 300,
  });
  const elapsed = Date.now() - started;
  const slice = result.slices[0];
  console.log(JSON.stringify({ overall: result.overallStatus, elapsedMs: elapsed, slice }, null, 2));
  const ok = result.overallStatus !== 'REJECT' && slice?.status === 'PASS' && elapsed <= GATE_MS;
  console.log(ok ? `GATE PASS (${elapsed} ms ≤ ${GATE_MS} ms)` : `GATE FAIL (${elapsed} ms)`);
  process.exitCode = ok ? 0 : 1;
} finally {
  await jobs.remove(jobId);
}
