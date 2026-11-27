import { databaseEnv, loadEnv } from '@plastix/env';
import { createDb } from '../client.ts';
import { seed } from '../seed.ts';

const { DATABASE_URL } = loadEnv(databaseEnv);
const { db, close } = createDb(DATABASE_URL, { max: 1 });
await seed(db);
await close();
console.log('seed applied');
