/**
 * IP keluar callback Duitku, dari docs.duitku.com/api/id/ (dicek 26 Nov 2026).
 * Cek ulang daftar ini sebelum go-live; ini lapisan tambahan, bukan pengganti signature.
 */
const IPS = {
  production: new Set([
    '182.23.85.14',
    '103.177.101.190',
    '182.23.85.8',
    '182.23.85.9',
    '182.23.85.10',
    '182.23.85.13',
    '103.177.101.184',
    '103.177.101.185',
    '103.177.101.186',
    '103.177.101.189',
  ]),
  sandbox: new Set(['182.23.85.11', '182.23.85.12', '103.177.101.187', '103.177.101.188']),
} as const;

export function isDuitkuIp(ip: string, env: 'sandbox' | 'production'): boolean {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  return IPS[env].has(v4);
}
