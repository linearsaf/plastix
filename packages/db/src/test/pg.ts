import { spawnSync } from 'node:child_process';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb, runMigrations } from '../client.ts';

/** Integration tests need Docker; without it they are skipped with a visible reason. */
export const dockerAvailable = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

export async function startMigratedDb() {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer('postgres:18-alpine').start();
  const handle = createDb(container.getConnectionUri(), { max: 4 });
  await runMigrations(handle.db);
  return {
    ...handle,
    stop: async () => {
      await handle.close();
      await container.stop();
    },
  };
}
