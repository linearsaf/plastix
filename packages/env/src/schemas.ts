import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { isPlaceholder, secret } from './secret.ts';

const MIN_DB_PASSWORD = 12;

function dbPasswordOk(url: string): boolean {
  const password = decodeURIComponent(new URL(url).password);
  return password.length >= MIN_DB_PASSWORD && !isPlaceholder(password);
}

export const baseEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.url({ protocol: /^https?$/ }),
});

export const databaseEnv = z.object({
  /** Must carry the real POSTGRES_PASSWORD; the example placeholder is rejected (without echoing it). */
  DATABASE_URL: z
    .url({ protocol: /^postgres(ql)?$/ })
    .refine(dbPasswordOk, `password must be at least ${MIN_DB_PASSWORD} characters and not a placeholder`),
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

/** Object storage: local disk with HMAC-signed URLs (dev) or an S3-compatible bucket (Cloudflare R2). */
export const storageEnv = z.discriminatedUnion('STORAGE_DRIVER', [
  z.object({
    STORAGE_DRIVER: z.literal('fs'),
    /** Absolute, so web and worker resolve the same folder whatever their working directory. */
    STORAGE_FS_ROOT: z.string().refine(isAbsolute, 'must be an absolute path'),
    STORAGE_HMAC_SECRET: secret(),
  }),
  z.object({
    STORAGE_DRIVER: z.literal('s3'),
    S3_ENDPOINT: z.url({ protocol: /^https$/ }),
    S3_REGION: z.string().min(1).default('auto'),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(16),
    S3_SECRET_ACCESS_KEY: secret(),
  }),
]);

export type StorageEnv = z.output<typeof storageEnv>;

const absolutePath = z.string().refine(isAbsolute, 'must be an absolute path');
const jobsDirs = {
  /** Jobs dir as the worker sees it. */
  SLICER_JOBS_HOST_DIR: absolutePath,
  /** The same dir as the sandbox sees it. */
  SLICER_JOBS_SANDBOX_DIR: z.string().startsWith('/').default('/var/slicer-jobs'),
};

/** How the worker reaches slicer-sandbox (ADR 0001); no default transport. */
export const slicerEnv = z.discriminatedUnion('SLICER_TRANSPORT', [
  z.object({ SLICER_TRANSPORT: z.literal('socket'), SLICER_SOCKET_PATH: absolutePath, ...jobsDirs }),
  z.object({ SLICER_TRANSPORT: z.literal('docker-exec'), SLICER_CONTAINER: z.string().min(1), ...jobsDirs }),
]);

export type SlicerEnv = z.output<typeof slicerEnv>;

/** SMTP for transactional email: Mailpit in development, Zoho in production. No default host. */
export const mailEnv = z
  .object({
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535),
    SMTP_SECURE: z.enum(['true', 'false']).transform((v) => v === 'true'),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z
      .string()
      .min(8)
      .refine((v) => !isPlaceholder(v), 'must not be a placeholder value')
      .optional(),
    /** `Taktils <halo@taktils.com>` or a bare address. */
    MAIL_FROM: z
      .string()
      .regex(/^([^<>]+<[^<>\s]+@[^<>\s]+>|[^<>\s]+@[^<>\s]+)$/, 'must be "Name <address>" or an address'),
  })
  .refine((e) => (e.SMTP_USER === undefined) === (e.SMTP_PASSWORD === undefined), {
    path: ['SMTP_PASSWORD'],
    message: 'SMTP_USER and SMTP_PASSWORD go together',
  });

export type MailEnv = z.output<typeof mailEnv>;

/** Google sign-in is optional: both values or neither (PRD §8). */
export const googleEnv = z
  .object({
    GOOGLE_CLIENT_ID: z
      .string()
      .regex(/^[\w-]+\.apps\.googleusercontent\.com$/, 'must be a Google OAuth client id')
      .optional(),
    GOOGLE_CLIENT_SECRET: z
      .string()
      .min(20)
      .refine((v) => !isPlaceholder(v), 'must not be a placeholder value')
      .optional(),
  })
  .refine((e) => (e.GOOGLE_CLIENT_ID === undefined) === (e.GOOGLE_CLIENT_SECRET === undefined), {
    path: ['GOOGLE_CLIENT_SECRET'],
    message: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET go together',
  });

/** Duitku payment gateway (ADR 0002): direct Inquiry v2 API with HMAC-SHA256. */
export const duitkuEnv = z.object({
  DUITKU_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  DUITKU_MERCHANT_CODE: z.string().trim().min(3),
  DUITKU_API_KEY: secret({ minLength: 16 }),
  DUITKU_WEBHOOK_ALLOW_LOCAL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});
export type DuitkuEnv = z.output<typeof duitkuEnv>;

/** RajaOngkir Komerce v1 shipping rates from Tuban via J&T Express (PRD §8). */
export const rajaongkirEnv = z.object({
  RAJAONGKIR_API_KEY: secret({ minLength: 16 }),
  RAJAONGKIR_ORIGIN_ID: z.string().trim().min(1).default('58966'),
});
export type RajaOngkirEnv = z.output<typeof rajaongkirEnv>;
