import { describe, expect, it } from 'vitest';
import { isTrackingStale, TRACKING_STALE_DAYS } from './tracking.ts';

const DAY = 86_400_000;
const shippedAt = new Date('2026-12-01T03:00:00Z');
const at = (ms: number) => new Date(shippedAt.getTime() + ms);

describe('isTrackingStale', () => {
  it('uses a 14-day window', () => {
    expect(TRACKING_STALE_DAYS).toBe(14);
  });

  it('is stale 14 days and a minute after shipping with no tracking change', () => {
    expect(isTrackingStale({ shippedAt, trackingChangedAt: null, now: at(14 * DAY + 60_000) })).toBe(true);
  });

  it('is not stale after 13 days', () => {
    expect(isTrackingStale({ shippedAt, trackingChangedAt: null, now: at(13 * DAY) })).toBe(false);
  });

  it('measures from the last tracking change when there is one', () => {
    const changed = at(10 * DAY);
    expect(isTrackingStale({ shippedAt, trackingChangedAt: changed, now: at(20 * DAY) })).toBe(false);
    expect(isTrackingStale({ shippedAt, trackingChangedAt: changed, now: at(24 * DAY + 60_000) })).toBe(true);
  });

  it('is not stale when neither timestamp is known', () => {
    expect(isTrackingStale({ shippedAt: null, trackingChangedAt: null, now: at(99 * DAY) })).toBe(false);
  });
});
