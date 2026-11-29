import { describe, expect, it } from 'vitest';
import { parseTrackShipmentsJob } from './track-shipments.ts';

const uuid = '0190f3a2-7b1c-7d4e-8a5f-123456789abc';

describe('parseTrackShipmentsJob', () => {
  it('treats scheduler payloads as a full poll', () => {
    expect(parseTrackShipmentsJob({})).toEqual({});
    expect(parseTrackShipmentsJob(undefined)).toEqual({});
    expect(parseTrackShipmentsJob(null)).toEqual({});
  });

  it('passes a valid order id through', () => {
    expect(parseTrackShipmentsJob({ orderId: uuid })).toEqual({ orderId: uuid });
  });

  it('rejects malformed payloads instead of polling everything', () => {
    expect(parseTrackShipmentsJob({ orderId: '' })).toBeNull();
    expect(parseTrackShipmentsJob({ orderId: 123 })).toBeNull();
    expect(parseTrackShipmentsJob({ orderId: 'not-a-uuid' })).toBeNull();
    expect(parseTrackShipmentsJob({ order_id: uuid })).toBeNull();
    expect(parseTrackShipmentsJob('x')).toBeNull();
  });
});
