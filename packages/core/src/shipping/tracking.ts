/** One manifest line; `at` is `YYYY-MM-DD HH:mm:ss` in the courier's local time, as returned. */
export type TrackingEvent = { at: string; description: string; city: string };

export type WaybillTracking = {
  delivered: boolean;
  status: string;
  /** Proof-of-delivery time (courier dates are Asia/Jakarta, +07:00); null until delivered. */
  deliveredAt: Date | null;
  events: TrackingEvent[];
};

export const TRACKING_STALE_DAYS = 14;

const DAY_MS = 86_400_000;

/** A shipment is stale when its tracking has not changed for TRACKING_STALE_DAYS (falls back to the ship time). */
export function isTrackingStale(input: {
  shippedAt: Date | null;
  trackingChangedAt: Date | null;
  now: Date;
}): boolean {
  const since = input.trackingChangedAt ?? input.shippedAt;
  if (!since) return false;
  return input.now.getTime() - since.getTime() >= TRACKING_STALE_DAYS * DAY_MS;
}
