import {
  baseEnv,
  databaseEnv,
  devSimulatorsAllowed,
  loadEnv,
  mailEnv,
  meilisearchEnv,
  rajaongkirEnv,
  slicerEnv,
  storageEnv,
  valkeyEnv,
} from '@plastix/env';

/**
 * RajaOngkir tracking: the key enables the real client; without it the simulator stands in only where
 * simulators are allowed (same gate as the web shop), otherwise the missing key is an EnvError.
 */
function loadRajaOngkir(source: Record<string, string | undefined>) {
  if (source.RAJAONGKIR_API_KEY || !devSimulatorsAllowed(source)) return loadEnv(rajaongkirEnv, source);
  return undefined;
}

/** Everything the worker needs, validated at start; there are no defaults for secrets or URLs. */
export function loadWorkerEnv(source: Record<string, string | undefined> = process.env) {
  return {
    app: loadEnv(baseEnv, source),
    database: loadEnv(databaseEnv, source),
    valkey: loadEnv(valkeyEnv, source),
    storage: loadEnv(storageEnv, source),
    slicer: loadEnv(slicerEnv, source),
    meilisearch: source.MEILISEARCH_URL ? loadEnv(meilisearchEnv, source) : undefined,
    rajaongkir: loadRajaOngkir(source),
    mail: source.SMTP_HOST ? loadEnv(mailEnv, source) : undefined,
  };
}

export type WorkerEnv = ReturnType<typeof loadWorkerEnv>;
