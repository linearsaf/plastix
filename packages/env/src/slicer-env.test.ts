import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from './load-env.ts';
import { slicerEnv } from './schemas.ts';

const JOBS = resolve('.slicer-jobs');

describe('slicerEnv', () => {
  it('accepts the socket transport', () => {
    const env = loadEnv(slicerEnv, {
      SLICER_TRANSPORT: 'socket',
      SLICER_SOCKET_PATH: '/run/slicer-ipc/slicer.sock',
      SLICER_JOBS_HOST_DIR: JOBS,
    });
    expect(env).toEqual({
      SLICER_TRANSPORT: 'socket',
      SLICER_SOCKET_PATH: '/run/slicer-ipc/slicer.sock',
      SLICER_JOBS_HOST_DIR: JOBS,
      SLICER_JOBS_SANDBOX_DIR: '/var/slicer-jobs',
    });
  });

  it('accepts docker exec for Windows dev', () => {
    const env = loadEnv(slicerEnv, {
      SLICER_TRANSPORT: 'docker-exec',
      SLICER_CONTAINER: 'plastix-v1-slicer-sandbox-1',
      SLICER_JOBS_HOST_DIR: JOBS,
    });
    expect(env.SLICER_TRANSPORT).toBe('docker-exec');
  });

  it('has no default transport and wants an absolute jobs dir', () => {
    expect(() => loadEnv(slicerEnv, { SLICER_JOBS_HOST_DIR: JOBS })).toThrow(/SLICER_TRANSPORT/);
    expect(() =>
      loadEnv(slicerEnv, {
        SLICER_TRANSPORT: 'docker-exec',
        SLICER_CONTAINER: 'x',
        SLICER_JOBS_HOST_DIR: './jobs',
      }),
    ).toThrow(/SLICER_JOBS_HOST_DIR/);
  });
});
