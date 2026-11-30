import { describe, expect, it } from 'vitest';
import { loadEnv } from './load-env.ts';
import { mailEnv } from './schemas.ts';

const base = {
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  MAIL_FROM: 'Taktils <halo@taktils.com>',
};

describe('mailEnv', () => {
  it('parses an unauthenticated dev relay (Mailpit)', () => {
    expect(loadEnv(mailEnv, base)).toEqual({ ...base, SMTP_PORT: 1025, SMTP_SECURE: false });
  });

  it('parses Zoho-style TLS with credentials', () => {
    const env = loadEnv(mailEnv, {
      ...base,
      SMTP_HOST: 'smtp.zoho.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'halo@taktils.com',
      SMTP_PASSWORD: 'k7Hq2vX9pL4mN8rT',
    });
    expect(env).toMatchObject({ SMTP_PORT: 465, SMTP_SECURE: true, SMTP_USER: 'halo@taktils.com' });
  });

  it('wants user and password together, a numeric port and a sender', () => {
    expect(() => loadEnv(mailEnv, { ...base, SMTP_USER: 'halo@taktils.com' })).toThrow(/SMTP_PASSWORD/);
    expect(() => loadEnv(mailEnv, { ...base, SMTP_PORT: 'smtp' })).toThrow(/SMTP_PORT/);
    expect(() => loadEnv(mailEnv, { ...base, MAIL_FROM: undefined })).toThrow(/MAIL_FROM/);
    expect(() => loadEnv(mailEnv, { ...base, SMTP_SECURE: 'yes' })).toThrow(/SMTP_SECURE/);
  });
});
