import { describe, expect, it } from 'vitest';
import { eachDay, jakartaDay, resolveRange } from './report-range.ts';

// 29 Nov 2026 20:00 WIB
const now = new Date('2026-11-29T13:00:00Z');

describe('report range (Jakarta calendar)', () => {
  it('defaults to the last 30 days including today', () => {
    const r = resolveRange({}, now);
    expect(r).toMatchObject({ from: '2026-10-31', to: '2026-11-29', days: 30 });
    // 31 Oct 00:00 WIB is 30 Oct 17:00 UTC; the end is exclusive at 30 Nov 00:00 WIB.
    expect(r.start.toISOString()).toBe('2026-10-30T17:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-11-29T17:00:00.000Z');
  });

  it('accepts an explicit range and swaps it when reversed', () => {
    expect(resolveRange({ from: '2026-11-01', to: '2026-11-07' }, now)).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-07',
      days: 7,
    });
    expect(resolveRange({ from: '2026-11-07', to: '2026-11-01' }, now)).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-07',
    });
  });

  it('falls back to the default for malformed dates and caps ranges at a year', () => {
    expect(resolveRange({ from: 'kemarin', to: '2026-02-30' }, now)).toMatchObject({ days: 30 });
    expect(resolveRange({ from: '2024-01-01', to: '2026-11-29' }, now)).toMatchObject({
      from: '2025-11-30',
      days: 365,
    });
  });

  it('buckets instants by the Jakarta date and lists every day', () => {
    expect(jakartaDay(new Date('2026-11-29T17:30:00Z'))).toBe('2026-11-30');
    expect(eachDay('2026-11-28', '2026-12-01')).toEqual([
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
  });
});
