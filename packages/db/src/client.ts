import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from './schema/index.ts';

export type Database = ReturnType<typeof createDb>['db'];

/** One pool per process; the caller passes the URL from `loadEnv(databaseEnv)` — no defaults. */
export function createDb(databaseUrl: string, options: { max?: number } = {}) {
  const pool = new Pool({ connectionString: databaseUrl, max: options.max ?? 10 });
  const db = drizzle({ client: pool, schema });
  return { db, pool, close: () => pool.end() };
}

export const MIGRATIONS_FOLDER = new URL('../drizzle', import.meta.url).pathname.replace(
  /^\/([A-Za-z]:)/,
  '$1',
);

export async function runMigrations(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}
