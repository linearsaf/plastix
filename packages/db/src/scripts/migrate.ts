import { databaseEnv, loadEnv } from '@plastix/env';
import { createDb, runMigrations } from '../client.ts';

const { DATABASE_URL } = loadEnv(databaseEnv);
const { db, close } = createDb(DATABASE_URL, { max: 1 });
await runMigrations(db);
await close();
console.log('migrations applied');
