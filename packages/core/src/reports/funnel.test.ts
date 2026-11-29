import { describe, expect, it } from 'vitest';
import { FUNNEL_STAGES, funnelReport } from './funnel.ts';

describe('funnelReport (M9-Q7)', () => {
  it('lists the six PRD stages in order', () => {
    expect(FUNNEL_STAGES).toEqual([
      'visit',
      'upload_created',
      'quote_created',
      'cart_added',
      'checkout_started',
      'order_paid',
    ]);
  });

  it('fills missing stages with zero and computes step and overall conversion', () => {
    const report = funnelReport([
      { stage: 'order_paid', sessions: 5 },
      { stage: 'visit', sessions: 200 },
      { stage: 'upload_created', sessions: 50 },
      { stage: 'quote_created', sessions: 40 },
      { stage: 'checkout_started', sessions: 10 },
    ]);
    expect(report.map((r) => [r.stage, r.sessions])).toEqual([
      ['visit', 200],
      ['upload_created', 50],
      ['quote_created', 40],
      ['cart_added', 0],
      ['checkout_started', 10],
      ['order_paid', 5],
    ]);
    expect(report[0]).toMatchObject({ fromPreviousPct: null, fromFirstPct: 100 });
    expect(report[1]).toMatchObject({ fromPreviousPct: 25, fromFirstPct: 25 });
    expect(report[4]).toMatchObject({ fromPreviousPct: null, fromFirstPct: 5 });
    expect(report[5]).toMatchObject({ fromPreviousPct: 50, fromFirstPct: 2.5 });
  });

  it('has no percentages when nobody visited', () => {
    const report = funnelReport([]);
    expect(
      report.every((r) => r.sessions === 0 && r.fromFirstPct === null && r.fromPreviousPct === null),
    ).toBe(true);
  });

  it('sums duplicate rows for a stage', () => {
    const report = funnelReport([
      { stage: 'visit', sessions: 3 },
      { stage: 'visit', sessions: 2 },
    ]);
    expect(report[0]?.sessions).toBe(5);
  });
});
