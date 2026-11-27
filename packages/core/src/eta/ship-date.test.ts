import { describe, expect, it } from 'vitest';
import { estimateShipDate } from './ship-date.ts';

// 2026-11-27 is a Friday; workshop prints Monday–Saturday.
const base = {
  now: new Date('2026-11-27T10:00:00+07:00'),
  printHoursPerDay: 12,
  workDays: [1, 2, 3, 4, 5, 6],
  holidays: [] as string[],
};

describe('estimateShipDate', () => {
  it('ships the working day after the print finishes', () => {
    expect(estimateShipDate({ ...base, queueSeconds: 0, jobSeconds: 8_280 })).toBe('2026-11-28');
  });

  it('counts the queue ahead of the new job', () => {
    // 30 h queue + 2.3 h = 32.3 h / 12 h = 3 working days: Fri, Sat, Mon → ship Tue
    expect(estimateShipDate({ ...base, queueSeconds: 30 * 3600, jobSeconds: 8_280 })).toBe('2026-12-01');
  });

  it('skips holidays and non-working days', () => {
    expect(estimateShipDate({ ...base, queueSeconds: 0, jobSeconds: 8_280, holidays: ['2026-11-28'] })).toBe(
      '2026-11-30',
    );
  });

  it('starts counting from the next working day when ordered on a day off', () => {
    const sunday = new Date('2026-11-29T09:00:00+07:00');
    expect(estimateShipDate({ ...base, now: sunday, queueSeconds: 0, jobSeconds: 3_600 })).toBe('2026-12-01');
  });

  it('uses the Jakarta calendar date, not UTC', () => {
    // 23:30 WIB Friday is still Friday in Jakarta (16:30 UTC)
    const late = new Date('2026-11-27T23:30:00+07:00');
    expect(estimateShipDate({ ...base, now: late, queueSeconds: 0, jobSeconds: 60 })).toBe('2026-11-28');
  });

  it('rejects an empty work week or zero print hours', () => {
    expect(() => estimateShipDate({ ...base, workDays: [], queueSeconds: 0, jobSeconds: 1 })).toThrow(
      RangeError,
    );
    expect(() => estimateShipDate({ ...base, printHoursPerDay: 0, queueSeconds: 0, jobSeconds: 1 })).toThrow(
      RangeError,
    );
  });
});
