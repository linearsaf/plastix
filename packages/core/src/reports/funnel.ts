/** PRD §10 funnel: visit → upload → quote → cart → checkout → paid, from first-party DB events. */
export const FUNNEL_STAGES = [
  'visit',
  'upload_created',
  'quote_created',
  'cart_added',
  'checkout_started',
  'order_paid',
] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

/** Unique sessions per stage in the chosen date range (counts, not a cohort). */
export type FunnelCount = { stage: FunnelStage; sessions: number };

export type FunnelStep = {
  stage: FunnelStage;
  sessions: number;
  /** Null for the first stage or when the previous stage had nobody. */
  fromPreviousPct: number | null;
  /** Null when nobody reached the first stage. */
  fromFirstPct: number | null;
};

const pct = (n: number, of: number) => (of > 0 ? (n / of) * 100 : null);

export function funnelReport(counts: readonly FunnelCount[]): FunnelStep[] {
  const byStage = new Map<FunnelStage, number>();
  for (const c of counts) byStage.set(c.stage, (byStage.get(c.stage) ?? 0) + c.sessions);
  const sessions = FUNNEL_STAGES.map((stage) => byStage.get(stage) ?? 0);
  const first = sessions[0] ?? 0;
  return FUNNEL_STAGES.map((stage, i) => {
    const n = sessions[i] ?? 0;
    return {
      stage,
      sessions: n,
      fromPreviousPct: i === 0 ? null : pct(n, sessions[i - 1] ?? 0),
      fromFirstPct: pct(n, first),
    };
  });
}
