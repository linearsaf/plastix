import { describe, expect, it } from 'vitest';
import { accountDeletionEmail } from './account-emails.ts';

describe('account deletion email (M9-Q5)', () => {
  it('sends the one-time confirmation link with its lifetime and what is kept', () => {
    const msg = accountDeletionEmail({
      to: 'a@example.com',
      locale: 'id',
      customerName: 'Budi <b>',
      confirmUrl: 'https://taktils.com/hapus-akun?token=abc',
      expiresMinutes: 60,
    });
    expect(msg.subject).toContain('hapus akun');
    expect(msg.text).toContain('https://taktils.com/hapus-akun?token=abc');
    expect(msg.text).toContain('60 menit');
    expect(msg.text).toContain('invoice');
    expect(msg.html).toContain('Budi &lt;b&gt;');
  });

  it('has an English version', () => {
    const msg = accountDeletionEmail({
      to: 'a@example.com',
      locale: 'en',
      customerName: 'Budi',
      confirmUrl: 'https://taktils.com/en/delete-account?token=abc',
      expiresMinutes: 60,
    });
    expect(msg.subject).toContain('delete');
    expect(msg.text).toContain('60 minutes');
  });
});
