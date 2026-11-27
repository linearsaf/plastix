import { createHmac } from 'node:crypto';

/** HMAC-SHA256, hex huruf kecil. Signature MD5 lama Duitku sudah usang dan tidak dipakai. */
export function hmacSha256Hex(message: string, apiKey: string): string {
  return createHmac('sha256', apiKey).update(message, 'utf8').digest('hex');
}

/** Rumus signature dari docs.duitku.com/api/id/. */
export const sign = {
  inquiry: (merchantCode: string, merchantOrderId: string, paymentAmount: number, apiKey: string) =>
    hmacSha256Hex(`${merchantCode}${merchantOrderId}${paymentAmount}`, apiKey),
  callback: (merchantCode: string, amount: string, merchantOrderId: string, apiKey: string) =>
    hmacSha256Hex(`${merchantCode}${amount}${merchantOrderId}`, apiKey),
  status: (merchantCode: string, merchantOrderId: string, apiKey: string) =>
    hmacSha256Hex(`${merchantCode}${merchantOrderId}`, apiKey),
  paymentMethods: (merchantCode: string, amount: number, datetime: string, apiKey: string) =>
    hmacSha256Hex(`${merchantCode}${amount}${datetime}`, apiKey),
};

const wib = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** 'yyyy-MM-dd HH:mm:ss' di zona Asia/Jakarta (WIB). */
export function formatDuitkuDatetime(d: Date): string {
  const parts = Object.fromEntries(wib.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}
