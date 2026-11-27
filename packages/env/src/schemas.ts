import { z } from 'zod';
import { secret } from './secret.ts';

export const baseEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.url({ protocol: /^https?$/ }),
});

export const databaseEnv = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export const valkeyEnv = z.object({
  VALKEY_URL: z.url({ protocol: /^rediss?$/ }),
});

export const meilisearchEnv = z.object({
  MEILISEARCH_URL: z.url({ protocol: /^https?$/ }),
  MEILISEARCH_MASTER_KEY: secret({ minLength: 16 }),
});

export const authEnv = z.object({
  BETTER_AUTH_SECRET: secret(),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
});
