import { loadEnv, mailEnv } from '@plastix/env';
import { createMailer, type Mailer } from '@plastix/mail';

export function getMailer(env: Record<string, string | undefined> = process.env): Mailer | null {
  if (!env.SMTP_HOST && env.NODE_ENV !== 'production') {
    return null;
  }
  return createMailer(loadEnv(mailEnv, env));
}
