import { defineConfig } from 'drizzle-kit';

// `generate` only diffs the schema against earlier migrations and needs no database;
// `migrate`/`studio` read DATABASE_URL from the environment (no default — see @taktils/env).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './drizzle',
  ...(process.env.DATABASE_URL ? { dbCredentials: { url: process.env.DATABASE_URL } } : {}),
});
