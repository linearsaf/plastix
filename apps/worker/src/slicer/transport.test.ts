import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DockerExecTransport } from './docker-exec-transport.ts';
import { createJobsDir } from './jobs-dir.ts';
import { SocketTransport } from './socket-transport.ts';
import { SlicerTransportError } from './transport.ts';

const PASS_REPLY = {
  ok: true,
  overall_status: 'PASS',
  analysis: {
    status: 'PASS',
    checks: [{ code: 'file_valid', status: 'PASS', message: 'File terbaca.', details: { part_count: 1 } }],
    parts: [
      {
        part_index: 0,
        part_name: 'part_000',
        dims_mm: [20, 20, 20],
        volume_cm3: 8,
        face_count: 12,
        is_repaired: false,
        status: 'PASS',
      },
    ],
  },
  slices: [
    {
      part_index: 0,
      status: 'PASS',
      weight_grams: 3.72,
      print_time_seconds: 559,
      filament_meters: 1.23,
      layer_count: 100,
      slicer_warnings: [],
      output_3mf_path: '/var/slicer-jobs/j1/out/slices/part_000/part_000.gcode.3mf',
      profile_version: '02.09.02.62+stock',
      elapsed_ms: 86,
    },
  ],
};

const REQUEST = {
  inputPath: '/var/slicer-jobs/j1/model.stl',
  outputDir: '/var/slicer-jobs/j1/out',
  nozzleMm: 0.4,
  materialCode: 'PLA',
  presetCode: 'standar',
  scaleFactor: 1,
  rotationDeg: null,
  timeoutSeconds: 1,
} as const;

const pipePath = () =>
  process.platform === 'win32'
    ? `\\\\.\\pipe\\plastix-test-${process.pid}-${Math.random().toString(36).slice(2)}`
    : join(tmpdir(), `plastix-${process.pid}-${Math.random().toString(36).slice(2)}.sock`);

let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
  server = undefined;
});

/** Fake sandbox: answers each connection with `reply(requestLine)`, or stays silent when it returns null. */
async function fakeSandbox(
  reply: (line: string) => string | null,
): Promise<{ path: string; seen: string[] }> {
  const path = pipePath();
  const seen: string[] = [];
  server = createServer((conn) => {
    conn.on('error', () => {}); // the client may hang up first (size limit, timeout)
    let buf = '';
    conn.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (!buf.includes('\n')) return;
      seen.push(buf.trim());
      const out = reply(buf.trim());
      if (out !== null) conn.end(out);
    });
  });
  await new Promise<void>((done) => server?.listen(path, done));
  return { path, seen };
}

const errorCode = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (err) {
    if (err instanceof SlicerTransportError) return err.code;
    throw err;
  }
  throw new Error('expected a SlicerTransportError');
};

describe('SocketTransport', () => {
  it('sends snake_case and parses a PASS response into camelCase', async () => {
    const sandbox = await fakeSandbox(() => `${JSON.stringify(PASS_REPLY)}\n`);
    const result = await new SocketTransport({ socketPath: sandbox.path }).assessAndSlice(REQUEST);
    expect(JSON.parse(sandbox.seen[0] ?? '{}')).toEqual({
      action: 'assess_and_slice',
      input_path: REQUEST.inputPath,
      output_dir: REQUEST.outputDir,
      nozzle_mm: 0.4,
      material: 'PLA',
      preset: 'standar',
      scale_factor: 1,
      rotation_deg: null,
      timeout_seconds: 1,
    });
    expect(result.overallStatus).toBe('PASS');
    expect(result.analysis.parts[0]?.dimsMm).toEqual([20, 20, 20]);
    expect(result.slices[0]).toMatchObject({
      partIndex: 0,
      status: 'PASS',
      weightGrams: 3.72,
      printTimeSeconds: 559,
      profileVersion: '02.09.02.62+stock',
    });
  });

  it('sends supports_multi_color and parses slot_count + slot_weights_grams', async () => {
    const multiReply = {
      ...PASS_REPLY,
      slices: [
        {
          ...PASS_REPLY.slices[0],
          weight_grams: 26.62,
          slot_count: 2,
          slot_weights_grams: [16.47, 10.15],
        },
      ],
    };
    const sandbox = await fakeSandbox(() => `${JSON.stringify(multiReply)}\n`);
    const result = await new SocketTransport({ socketPath: sandbox.path }).assessAndSlice({
      ...REQUEST,
      supportsMultiColor: true,
    });
    expect(JSON.parse(sandbox.seen[0] ?? '{}')).toMatchObject({
      supports_multi_color: true,
    });
    expect(result.slices[0]).toMatchObject({
      weightGrams: 26.62,
      slotCount: 2,
      slotWeightsGrams: [16.47, 10.15],
    });
  });

  it('sends make_preview and parses output_path, face_count and dims_mm', async () => {
    const sandbox = await fakeSandbox(
      () =>
        '{"ok":true,"output_path":"/var/slicer-jobs/j1/out/preview.glb","face_count":12,"dims_mm":[30,20,10]}\n',
    );
    const res = await new SocketTransport({ socketPath: sandbox.path }).makePreview({
      inputPath: REQUEST.inputPath,
      outputPath: `${REQUEST.outputDir}/preview.glb`,
      maxFaces: 40_000,
    });
    expect(JSON.parse(sandbox.seen[0] ?? '{}')).toEqual({
      action: 'make_preview',
      input_path: REQUEST.inputPath,
      output_path: `${REQUEST.outputDir}/preview.glb`,
      max_faces: 40_000,
    });
    expect(res).toEqual({
      outputPath: '/var/slicer-jobs/j1/out/preview.glb',
      faceCount: 12,
      dimsMm: [30, 20, 10],
    });
  });

  it('reads health', async () => {
    const sandbox = await fakeSandbox(
      () => '{"ok":true,"bambu_version":"02.09.02.62","profile_version":"x+stock"}\n',
    );
    expect(await new SocketTransport({ socketPath: sandbox.path }).health()).toEqual({
      bambuVersion: '02.09.02.62',
      profileVersion: 'x+stock',
    });
  });

  it('maps ok:false to code remote', async () => {
    const sandbox = await fakeSandbox(
      () => '{"ok":false,"error":"Path di luar direktori job: /etc/passwd"}\n',
    );
    const err = await errorCode(new SocketTransport({ socketPath: sandbox.path }).assessAndSlice(REQUEST));
    expect(err).toBe('remote');
  });

  it('rejects malformed JSON or an unexpected shape with code protocol', async () => {
    let n = 0;
    const sandbox = await fakeSandbox(() =>
      n++ === 0 ? 'not json\n' : '{"ok":true,"overall_status":"MAYBE"}\n',
    );
    const transport = new SocketTransport({ socketPath: sandbox.path });
    expect(await errorCode(transport.assessAndSlice(REQUEST))).toBe('protocol');
    expect(await errorCode(transport.assessAndSlice(REQUEST))).toBe('protocol');
  });

  it('times out with code timeout after timeoutSeconds + grace', async () => {
    const sandbox = await fakeSandbox(() => null);
    const transport = new SocketTransport({ socketPath: sandbox.path, graceMs: 50 });
    const started = Date.now();
    expect(await errorCode(transport.assessAndSlice({ ...REQUEST, timeoutSeconds: 0 }))).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('fails with code unreachable when nothing listens', async () => {
    expect(await errorCode(new SocketTransport({ socketPath: pipePath() }).health())).toBe('unreachable');
  });

  it('refuses a response larger than the limit', async () => {
    const sandbox = await fakeSandbox(() => `${'x'.repeat(5 * 1024 * 1024)}\n`);
    expect(await errorCode(new SocketTransport({ socketPath: sandbox.path }).health())).toBe('protocol');
  });
});

/** Fake `docker`: a node child that prints `stdout` and exits with `code`, recording its argv. */
function fakeDocker(stdout: string, code = 0, delayMs = 0) {
  const calls: string[][] = [];
  const spawnImpl = (_cmd: string, args: string[]): ChildProcess => {
    calls.push(args);
    const script = `process.stdin.resume();process.stdin.on('end',()=>setTimeout(()=>{process.stdout.write(${JSON.stringify(stdout)});process.exit(${code})},${delayMs}));`;
    return spawn(process.execPath, ['-e', script], { stdio: ['pipe', 'pipe', 'pipe'] });
  };
  return { calls, spawnImpl };
}

describe('DockerExecTransport', () => {
  it('runs the runner in --stdin mode and parses stdout', async () => {
    const docker = fakeDocker(`${JSON.stringify(PASS_REPLY)}\n`);
    const transport = new DockerExecTransport({
      container: 'plastix-v1-slicer-sandbox-1',
      spawnImpl: docker.spawnImpl,
    });
    const result = await transport.assessAndSlice(REQUEST);
    expect(docker.calls[0]).toEqual([
      'exec',
      '-i',
      'plastix-v1-slicer-sandbox-1',
      'python3',
      '/app/runner.py',
      '--stdin',
    ]);
    expect(result.slices[0]?.status).toBe('PASS');
  });

  it('treats a non-zero exit as unreachable (container down)', async () => {
    const docker = fakeDocker('', 1);
    const transport = new DockerExecTransport({ container: 'x', spawnImpl: docker.spawnImpl });
    expect(await errorCode(transport.health())).toBe('unreachable');
  });

  it('kills the process on timeout', async () => {
    const docker = fakeDocker('{}', 0, 5_000);
    const transport = new DockerExecTransport({ container: 'x', spawnImpl: docker.spawnImpl, graceMs: 100 });
    expect(await errorCode(transport.assessAndSlice({ ...REQUEST, timeoutSeconds: 0 }))).toBe('timeout');
  });
});

describe('jobs dir', () => {
  it('translates host and sandbox paths and cleans up', async () => {
    const host = await mkdtemp(join(tmpdir(), 'plastix-jobs-'));
    try {
      const jobs = createJobsDir({ hostDir: host, sandboxDir: '/var/slicer-jobs' });
      const job = await jobs.create('0193abc');
      expect(job.sandboxDir).toBe('/var/slicer-jobs/0193abc');
      expect(existsSync(job.hostDir)).toBe(true);
      expect(jobs.toHost('/var/slicer-jobs/0193abc/out/a.gcode.3mf')).toBe(
        join(host, '0193abc', 'out', 'a.gcode.3mf'),
      );
      expect(() => jobs.toHost('/etc/passwd')).toThrow();
      expect(() => jobs.toHost('/var/slicer-jobs/../etc/passwd')).toThrow();
      await jobs.remove('0193abc');
      expect(existsSync(job.hostDir)).toBe(false);
    } finally {
      await rm(host, { recursive: true, force: true });
    }
  });

  it('refuses job ids that could escape the jobs dir', async () => {
    const jobs = createJobsDir({ hostDir: tmpdir(), sandboxDir: '/var/slicer-jobs' });
    for (const bad of ['../x', 'a/b', 'a\\b', '', '.']) await expect(jobs.create(bad)).rejects.toThrow();
  });
});
