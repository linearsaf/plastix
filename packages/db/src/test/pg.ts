import { spawnSync } from 'node:child_process';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb, runMigrations } from '../client.ts';

/** Integration tests need Docker; without it they are skipped with a visible reason. */
export const dockerAvailable = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

// CI sets REQUIRE_DOCKER=1 so a missing daemon fails the run instead of silently skipping.
if (!dockerAvailable && process.env.REQUIRE_DOCKER === '1') {
  throw new Error('REQUIRE_DOCKER=1 but Docker is not reachable');
}
if (!dockerAvailable) console.warn('[db] Docker not reachable: skipping Testcontainers suites');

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
