import { describe, expect, it } from 'vitest';
import { reviewApprovedEmail, reviewRejectedEmail } from './review-emails.ts';

const base = { to: 'a@example.com', customerName: 'Budi', fileName: 'bracket <besar>.stl' };

describe('manual review emails (M9-Q4)', () => {
  it('tells the customer the reviewed price, how long it holds and where to check out', () => {
    const msg = reviewApprovedEmail({
      ...base,
      locale: 'id',
      unitPriceIdr: 85_000,
      expiresAt: new Date('2026-12-06T03:00:00Z'),
      cartUrl: 'https://taktils.com/keranjang',
    });
    expect(msg.subject).toContain('disetujui');
    expect(msg.text).toContain('Rp 85.000');
    expect(msg.text).toContain('6 Des 2026');
    expect(msg.text).toContain('https://taktils.com/keranjang');
    expect(msg.html).toContain('bracket &lt;besar&gt;.stl');
  });

  it('explains a rejection with the reviewer reason, in English too', () => {
    const msg = reviewRejectedEmail({
      ...base,
      locale: 'en',
      reason: 'Walls thinner than the nozzle',
      uploadUrl: 'https://taktils.com/en/upload',
    });
    expect(msg.subject).toContain('could not');
    expect(msg.text).toContain('Walls thinner than the nozzle');
    expect(msg.text).toContain('https://taktils.com/en/upload');
  });
});
