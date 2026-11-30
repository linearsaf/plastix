import { describe, expect, it } from 'vitest';
import { DuitkuClient, InquiryAmountMismatchError } from './client.ts';
import { sign } from './signature.ts';

type Call = { url: string; body: Record<string, unknown> };

function fakeFetch(reply: unknown) {
  const calls: Call[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(reply), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { calls, fetch: fetch as typeof globalThis.fetch };
}

const base = { env: 'sandbox' as const, merchantCode: 'D0001', apiKey: 'SANDBOXKEY123' };
const inquiry = {
  merchantOrderId: 'ORD-0001-1',
  paymentAmount: 100_500,
  paymentMethod: 'SP',
  productDetails: 'Cetak 3D Taktils',
  email: 'pembeli@contoh.com',
  customerVaName: 'Pembeli',
  itemDetails: [
    { name: 'Cetak PLA Standar', price: 45_000, quantity: 2 },
    { name: 'Ongkir J&T', price: 10_500, quantity: 1 },
  ],
  callbackUrl: 'https://taktils.com/api/duitku/callback',
  returnUrl: 'https://taktils.com/pesanan/ORD-0001',
  expiryPeriod: 1440,
};

describe('DuitkuClient', () => {
  it('posts a signed inquiry to the sandbox', async () => {
    const f = fakeFetch({
      reference: 'DS1',
      paymentUrl: 'https://sandbox.duitku.com/pay/DS1',
      qrString: '000201010212',
      amount: '100500',
      statusCode: '00',
    });
    const r = await new DuitkuClient({ ...base, fetch: f.fetch }).createInquiry(inquiry);
    expect(f.calls[0]?.url).toBe('https://sandbox.duitku.com/webapi/api/merchant/v2/inquiry');
    expect(f.calls[0]?.body.signature).toBe(sign.inquiry('D0001', 'ORD-0001-1', 100_500, 'SANDBOXKEY123'));
    expect(r.amount).toBe(100_500);
    expect(r.vaNumber).toBeNull();
    expect(r.qrString).toBe('000201010212');
  });

  it('refuses an inquiry whose amount differs from its items', async () => {
    const f = fakeFetch({});
    await expect(
      new DuitkuClient({ ...base, fetch: f.fetch }).createInquiry({ ...inquiry, paymentAmount: 100_000 }),
    ).rejects.toBeInstanceOf(InquiryAmountMismatchError);
    expect(f.calls).toHaveLength(0);
  });

  it('checks status with a signed request and returns numbers', async () => {
    const f = fakeFetch({
      merchantOrderId: 'ORD-0001-1',
      reference: 'DS1',
      amount: '100500',
      fee: '703.50',
      statusCode: '00',
      statusMessage: 'SUCCESS',
    });
    const r = await new DuitkuClient({ ...base, fetch: f.fetch }).checkStatus('ORD-0001-1');
    expect(f.calls[0]?.url).toBe('https://sandbox.duitku.com/webapi/api/merchant/transactionStatus');
    expect(f.calls[0]?.body.signature).toBe(sign.status('D0001', 'ORD-0001-1', 'SANDBOXKEY123'));
    expect(r).toMatchObject({ amount: 100_500, fee: 703.5, statusCode: '00' });
  });

  it('asks for payment methods with a WIB datetime', async () => {
    const f = fakeFetch({
      paymentFee: [{ paymentMethod: 'SP', paymentName: 'ShopeePay QRIS', paymentImage: 'x', totalFee: '0' }],
      responseCode: '00',
    });
    const r = await new DuitkuClient({ ...base, fetch: f.fetch }).getPaymentMethods(
      100_500,
      new Date('2026-11-26T03:15:00Z'),
    );
    expect(f.calls[0]?.url).toBe(
      'https://sandbox.duitku.com/webapi/api/merchant/paymentmethod/getpaymentmethod',
    );
    expect(f.calls[0]?.body.datetime).toBe('2026-11-26 10:15:00');
    expect(r[0]).toMatchObject({ paymentMethod: 'SP', totalFee: 0 });
  });
});
