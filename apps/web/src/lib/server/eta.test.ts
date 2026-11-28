import { describe, expect, it, vi } from 'vitest';
import { estimateCatalogShipDate } from './eta.ts';

function fakeDb(
  totalSeconds: number,
  settings?: { printHoursPerDay: number; workDays: number[]; holidays: string[] },
) {
  let selectCalls = 0;
  return {
    select: vi.fn(() => {
      selectCalls += 1;
      if (selectCalls === 1) {
        return {
          from: () => ({
            innerJoin: () => ({
              where: async () => [{ totalSeconds }],
            }),
          }),
        };
      }
      return {
        from: () => ({
          where: () => ({
            limit: async () => (settings ? [settings] : []),
          }),
        }),
      };
    }),
  } as unknown as Parameters<typeof estimateCatalogShipDate>[0];
}

describe('estimateCatalogShipDate', () => {
  it('combines queued production time and shop working days to estimate shipment', async () => {
    const now = new Date('2026-11-30T03:00:00Z'); // Monday 10:00 WIB
    const shipDate = await estimateCatalogShipDate(
      fakeDb(12 * 3600, { printHoursPerDay: 12, workDays: [1, 2, 3, 4, 5, 6], holidays: [] }),
      3600,
      now,
    );
    // Queue (12h) + job (1h) = 13h -> 2 print days (Mon + Tue), ships next working day (Wed 2026-12-02)
    expect(shipDate).toBe('2026-12-02');
  });

  it('falls back to default operational hours when shop_settings has no row', async () => {
    const now = new Date('2026-11-30T03:00:00Z'); // Monday
    const shipDate = await estimateCatalogShipDate(fakeDb(0, undefined), 3600, now);
    expect(shipDate).toBe('2026-12-01');
  });
});
