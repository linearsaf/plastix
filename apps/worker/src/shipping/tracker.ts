import { RajaOngkirClient, type WaybillTracking } from '@plastix/core';
import type { WorkerEnv } from '../env.ts';

export type Tracker = (awb: string) => Promise<WaybillTracking>;

/** Deterministic stand-in for RajaOngkir: `SIMDLV…` waybills are delivered right away, others stay in transit. */
export function simulateWaybill(awb: string, now: Date): WaybillTracking {
  const stamp = (offsetHours: number) => {
    // Courier local time (+07:00) as `YYYY-MM-DD HH:mm:ss`.
    const local = new Date(now.getTime() + 7 * 3_600_000 - offsetHours * 3_600_000);
    return local.toISOString().slice(0, 19).replace('T', ' ');
  };
  if (awb.startsWith('SIMDLV')) {
    return {
      delivered: true,
      status: 'DELIVERED',
      deliveredAt: now,
      events: [
        { at: stamp(0), description: 'Paket diterima oleh penerima', city: 'SIMULASI' },
        { at: stamp(3), description: 'Paket dibawa kurir untuk diantar', city: 'SIMULASI' },
        { at: stamp(24), description: 'Paket diterima di gudang J&T', city: 'SIMULASI' },
      ],
    };
  }
  return {
    delivered: false,
    status: 'ON PROCESS',
    deliveredAt: null,
    events: [{ at: stamp(0), description: 'Paket dalam perjalanan', city: 'SIMULASI' }],
  };
}

export function createTracker(
  env: Pick<WorkerEnv, 'rajaongkir'>,
  now: () => Date = () => new Date(),
  fetchImpl?: typeof fetch,
): Tracker {
  if (env.rajaongkir) {
    const client = new RajaOngkirClient({
      apiKey: env.rajaongkir.RAJAONGKIR_API_KEY,
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    });
    return (awb) => client.trackWaybill({ awb });
  }
  return async (awb) => simulateWaybill(awb, now());
}

/** Which tracker `createTracker` picks, for the startup log (never includes the key). */
export function describeTracker(env: Pick<WorkerEnv, 'rajaongkir'>): 'real RajaOngkir' | 'simulator' {
  return env.rajaongkir ? 'real RajaOngkir' : 'simulator';
}
