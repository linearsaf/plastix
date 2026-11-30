import { resolve } from 'node:path';
import { EnvError } from '@plastix/env';
import { describe, expect, it } from 'vitest';
import { loadWorkerEnv } from '../env.ts';
import { createTracker, describeTracker, simulateWaybill } from './tracker.ts';

const now = new Date('2026-12-03T02:26:13.000Z');

const base = {
  NODE_ENV: 'test',
  APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgres://plastix:q7Zk2mXv9Rp4WcLs@localhost:5433/plastix',
  VALKEY_URL: 'redis://localhost:6380',
  STORAGE_DRIVER: 'fs',
  STORAGE_FS_ROOT: resolve('/tmp/plastix'),
  STORAGE_HMAC_SECRET: 'f3a9c1d27b8e4065a1c2d3e4f5061728',
  SLICER_TRANSPORT: 'docker-exec',
  SLICER_CONTAINER: 'plastix-slicer',
  SLICER_JOBS_HOST_DIR: resolve('/tmp/jobs'),
};
const apiKey = 'rk_live_9f8e7d6c5b4a3210';

describe('simulateWaybill', () => {
  it('delivers a SIMDLV waybill at the given time with three events', () => {
    const t = simulateWaybill('SIMDLV00000001', now);
    expect(t.delivered).toBe(true);
    expect(t.deliveredAt).toEqual(now);
    expect(t.events).toHaveLength(3);
  });

  it('keeps any other waybill in transit with one event', () => {
    const t = simulateWaybill('JX1234567890', now);
    expect(t.delivered).toBe(false);
    expect(t.deliveredAt).toBeNull();
    expect(t.events).toHaveLength(1);
  });
});

describe('loadWorkerEnv rajaongkir', () => {
  it('fails closed in production without a key or the simulator flag', () => {
    expect(() => loadWorkerEnv({ ...base, NODE_ENV: 'production', APP_URL: 'https://taktils.com' })).toThrow(
      EnvError,
    );
  });

  it('leaves it undefined for a flagged loopback production build', () => {
    const env = loadWorkerEnv({ ...base, NODE_ENV: 'production', ALLOW_DEV_SIMULATORS: '1' });
    expect(env.rajaongkir).toBeUndefined();
  });

  it('leaves it undefined outside production', () => {
    expect(loadWorkerEnv(base).rajaongkir).toBeUndefined();
  });

  it('loads it when the key is set', () => {
    const env = loadWorkerEnv({ ...base, RAJAONGKIR_API_KEY: apiKey });
    expect(env.rajaongkir?.RAJAONGKIR_API_KEY).toBe(apiKey);
  });
});

describe('createTracker', () => {
  it('calls RajaOngkir when configured', async () => {
    const calls: string[] = [];
    const fetchStub = (async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response(
        JSON.stringify({
          meta: { message: 'Success', code: 200, status: 'success' },
          data: { delivered: false, summary: { status: 'ON PROCESS' }, manifest: [] },
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    const rajaongkir = loadWorkerEnv({ ...base, RAJAONGKIR_API_KEY: apiKey }).rajaongkir;
    const track = createTracker({ ...loadWorkerEnv(base), rajaongkir }, () => now, fetchStub);
    const t = await track('JX1234567890');
    expect(calls[0]).toContain('track/waybill?awb=JX1234567890&courier=jnt');
    expect(t.status).toBe('ON PROCESS');
  });

  it('falls back to the simulator without credentials', async () => {
    const track = createTracker(loadWorkerEnv(base), () => now);
    expect((await track('SIMDLV00000002')).deliveredAt).toEqual(now);
  });
});

describe('describeTracker', () => {
  it('names the active tracker without leaking the key', () => {
    const real = describeTracker(loadWorkerEnv({ ...base, RAJAONGKIR_API_KEY: apiKey }));
    expect(real).toBe('real RajaOngkir');
    expect(real).not.toContain(apiKey);
    expect(describeTracker(loadWorkerEnv(base))).toBe('simulator');
  });
});
