import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// Secrets live in the repo-root .env (shared with worker and scripts); Next only reads apps/web.
// Real environments inject variables directly and have no file.
const rootEnv = resolve(import.meta.dirname, '../../.env');
// CI mirrors production: never read a local file there, even if one exists.
if (existsSync(rootEnv) && process.env.CI !== 'true') process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  transpilePackages: [
    '@taktils/env',
    '@taktils/auth',
    '@taktils/core',
    '@taktils/db',
    '@taktils/duitku',
    '@taktils/mail',
    '@taktils/queue',
    '@taktils/search',
    '@taktils/storage',
  ],
  // BullMQ loads its Lua scripts and child-process sandbox at runtime: keep it a Node require.
  serverExternalPackages: ['bullmq'],
  // Catalog photos come from the same-origin media route, whose query string carries the storage key.
  images: { localPatterns: [{ pathname: '/api/catalog/media' }] },
  agentRules: false,
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
