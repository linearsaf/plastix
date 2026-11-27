import { timingSafeEqual } from 'node:crypto';
import { sign } from './signature.ts';

export type DuitkuCallback = {
  merchantCode: string;
  amount: number;
  merchantOrderId: string;
  paymentCode: string;
  resultCode: '00' | '01';
  reference: string;
  publisherOrderId: string | null;
  settlementDate: string | null;
  issuerCode: string | null;
  raw: Record<string, string>;
};

export type CallbackVerdict =
  | { ok: true; data: DuitkuCallback }
  | { ok: false; reason: 'bad_params' | 'wrong_merchant' | 'bad_signature' };

function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Verifikasi callback Duitku (POST x-www-form-urlencoded). Tidak pernah melempar exception.
 * Status pesanan baru boleh berubah setelah verdict ok DAN satu kali cek transactionStatus (PRD §8).
 */
export function verifyCallback(
  form: URLSearchParams,
  cfg: { merchantCode: string; apiKey: string },
): CallbackVerdict {
  const raw = Object.fromEntries(form.entries());
  const { merchantCode, amount, merchantOrderId, signature, resultCode } = raw;
  if (!merchantCode || !amount || !merchantOrderId || !signature) return { ok: false, reason: 'bad_params' };
  if (!/^\d+$/.test(amount)) return { ok: false, reason: 'bad_params' };
  if (merchantCode !== cfg.merchantCode) return { ok: false, reason: 'wrong_merchant' };
  const expected = sign.callback(merchantCode, amount, merchantOrderId, cfg.apiKey);
  if (!sameHex(signature.toLowerCase(), expected)) return { ok: false, reason: 'bad_signature' };
  if (resultCode !== '00' && resultCode !== '01') return { ok: false, reason: 'bad_params' };
  return {
    ok: true,
    data: {
      merchantCode,
      amount: Number(amount),
      merchantOrderId,
      paymentCode: raw.paymentCode ?? '',
      resultCode,
      reference: raw.reference ?? '',
      publisherOrderId: raw.publisherOrderId ?? null,
      settlementDate: raw.settlementDate ?? null,
      issuerCode: raw.issuerCode ?? null,
      raw,
    },
  };
}
