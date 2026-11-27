import { expect, it } from 'vitest';
import { verifyCallback } from './callback.ts';
import { isDuitkuIp } from './ip-allowlist.ts';
import { formatDuitkuDatetime, sign } from './signature.ts';

// Vektor uji dihitung terpisah dengan `openssl dgst -sha256 -hmac` dan Node crypto.
const MC = 'D0001';
const KEY = 'SANDBOXKEY123';
const OID = 'ORD-0001-1';

it('signs inquiry as HMAC(merchantCode + merchantOrderId + paymentAmount)', () =>
  expect(sign.inquiry(MC, OID, 100_500, KEY)).toBe(
    'cf41de08ea87514e52ebbfc38ffb3546e6e4f34ceff7fe66a958ff0daaa3f666',
  ));
it('signs callback as HMAC(merchantCode + amount + merchantOrderId)', () =>
  expect(sign.callback(MC, '100500', OID, KEY)).toBe(
    'e3c96fc9710f18985ef18db46c691e3bb85a6a6f75e06ea7423a29718e8a43d2',
  ));
it('signs status as HMAC(merchantCode + merchantOrderId)', () =>
  expect(sign.status(MC, OID, KEY)).toBe('1a6f1565579416d9f1c9ba451d2b9e1237ca638faedc1b63cefc1a21a478514c'));
it('signs payment methods as HMAC(merchantCode + amount + datetime)', () =>
  expect(sign.paymentMethods(MC, 100_500, '2026-11-26 10:15:00', KEY)).toBe(
    '11aeb98271827be9582d506b5d571c04a216466028a141d8e78b350258c05a99',
  ));
it('formats datetime in WIB', () =>
  expect(formatDuitkuDatetime(new Date('2026-11-26T03:15:00Z'))).toBe('2026-11-26 10:15:00'));

const form = (over: Record<string, string> = {}) =>
  new URLSearchParams({
    merchantCode: MC,
    amount: '100500',
    merchantOrderId: OID,
    paymentCode: 'SP',
    resultCode: '00',
    reference: 'DS0001TEST',
    signature: 'e3c96fc9710f18985ef18db46c691e3bb85a6a6f75e06ea7423a29718e8a43d2',
    ...over,
  });
const cfg = { merchantCode: MC, apiKey: KEY };

it('accepts a valid callback', () => {
  const r = verifyCallback(form(), cfg);
  expect(r.ok && r.data.amount).toBe(100_500);
});
it('rejects a callback whose amount was changed', () =>
  expect(verifyCallback(form({ amount: '100000' }), cfg)).toEqual({ ok: false, reason: 'bad_signature' }));
it('rejects a callback for another merchant', () =>
  expect(verifyCallback(form({ merchantCode: 'D9999' }), cfg)).toEqual({
    ok: false,
    reason: 'wrong_merchant',
  }));
it('rejects a callback without a signature', () => {
  const f = form();
  f.delete('signature');
  expect(verifyCallback(f, cfg)).toEqual({ ok: false, reason: 'bad_params' });
});
it('returns bad_signature, not an exception, for a signature of the wrong length', () =>
  expect(verifyCallback(form({ signature: 'abc' }), cfg)).toEqual({ ok: false, reason: 'bad_signature' }));
it('rejects an amount that is not a whole number of rupiah', () =>
  expect(verifyCallback(form({ amount: '100500.50' }), cfg)).toEqual({ ok: false, reason: 'bad_params' }));
it('knows Duitku callback IPs per environment', () => {
  expect(isDuitkuIp('182.23.85.14', 'production')).toBe(true);
  expect(isDuitkuIp('182.23.85.11', 'production')).toBe(false);
  expect(isDuitkuIp('182.23.85.11', 'sandbox')).toBe(true);
  expect(isDuitkuIp('1.2.3.4', 'sandbox')).toBe(false);
  expect(isDuitkuIp('::ffff:182.23.85.14', 'production')).toBe(true);
});
