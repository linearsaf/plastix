import {
  baseEnv,
  databaseEnv,
  loadEnv,
  mailEnv,
  meilisearchEnv,
  slicerEnv,
  storageEnv,
  valkeyEnv,
} from '@plastix/env';

/** Everything the worker needs, validated at start; there are no defaults for secrets or URLs. */
export function loadWorkerEnv(source: Record<string, string | undefined> = process.env) {
  return {
    app: loadEnv(baseEnv, source),
    database: loadEnv(databaseEnv, source),
    valkey: loadEnv(valkeyEnv, source),
    storage: loadEnv(storageEnv, source),
    slicer: loadEnv(slicerEnv, source),
    meilisearch: source.MEILISEARCH_URL ? loadEnv(meilisearchEnv, source) : undefined,
    mail: source.SMTP_HOST ? loadEnv(mailEnv, source) : undefined,
  };
}

export type WorkerEnv = ReturnType<typeof loadWorkerEnv>;
