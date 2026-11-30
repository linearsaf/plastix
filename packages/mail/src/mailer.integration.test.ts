import { spawnSync } from 'node:child_process';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMailer } from './mailer.ts';

const dockerAvailable = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
if (!dockerAvailable && process.env.REQUIRE_DOCKER === '1')
  throw new Error('REQUIRE_DOCKER=1 but Docker is not reachable');

describe.skipIf(!dockerAvailable)('mailer against Mailpit', () => {
  let mailpit: StartedTestContainer;
  let api: string;
  beforeAll(async () => {
    mailpit = await new GenericContainer('axllent/mailpit:v1.34.0')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp('/livez', 8025))
      .start();
    api = `http://${mailpit.getHost()}:${mailpit.getMappedPort(8025)}`;
  }, 180_000);
  afterAll(async () => mailpit?.stop());

  it('delivers subject, recipient, text and html', async () => {
    const mailer = createMailer({
      SMTP_HOST: mailpit.getHost(),
      SMTP_PORT: mailpit.getMappedPort(1025),
      SMTP_SECURE: false,
      MAIL_FROM: 'Taktils <halo@taktils.com>',
    });
    await mailer.send({
      to: 'pelanggan@example.com',
      subject: 'Verifikasi email Taktils',
      text: 'Buka tautan ini: https://taktils.com/v?t=1',
      html: '<p>Buka <a href="https://taktils.com/v?t=1">tautan ini</a></p>',
    });
    const list = (await (await fetch(`${api}/api/v1/messages`)).json()) as {
      messages: Array<{
        ID: string;
        Subject: string;
        To: Array<{ Address: string }>;
        From: { Address: string };
      }>;
    };
    const msg = list.messages[0];
    expect(msg?.Subject).toBe('Verifikasi email Taktils');
    expect(msg?.To[0]?.Address).toBe('pelanggan@example.com');
    expect(msg?.From.Address).toBe('halo@taktils.com');
    const full = (await (await fetch(`${api}/api/v1/message/${msg?.ID}`)).json()) as {
      Text: string;
      HTML: string;
    };
    expect(full.Text).toContain('https://taktils.com/v?t=1');
    expect(full.HTML).toContain('<a href="https://taktils.com/v?t=1">');
  });
});
