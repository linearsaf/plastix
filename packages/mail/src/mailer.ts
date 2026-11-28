import type { MailEnv } from '@plastix/env';
import nodemailer from 'nodemailer';

export interface MailAttachment {
  filename: string;
  content: Buffer | Uint8Array;
  contentType?: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachment[];
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** One reusable SMTP transport; every message goes out from MAIL_FROM. */
export function createMailer(env: MailEnv): Mailer {
  const transport = nodemailer.createTransport(
    {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER && env.SMTP_PASSWORD && { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }),
    },
    { from: env.MAIL_FROM },
  );
  return {
    async send(message) {
      await transport.sendMail({
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.attachments && {
          attachments: message.attachments.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content),
            ...(a.contentType && { contentType: a.contentType }),
          })),
        }),
      });
    },
  };
}
