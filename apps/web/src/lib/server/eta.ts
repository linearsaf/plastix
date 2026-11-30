import { estimateShipDate } from '@taktils/core';
import { type Database, orderItems, productionJobs, shopSettings } from '@taktils/db';
import { eq, inArray, sql } from 'drizzle-orm';

/**
 * Estimates when a job taking `jobSeconds` will ship (Jakarta `YYYY-MM-DD`) given the current
 * queued/printing production workload and operational shop settings.
 */
export async function estimateCatalogShipDate(
  db: Database,
  jobSeconds: number,
  now: Date = new Date(),
): Promise<string> {
  const [[queueRow], [settings]] = await Promise.all([
    db
      .select({
        totalSeconds: sql<number>`coalesce(sum(${orderItems.estimatedTimeSeconds}), 0)::int`,
      })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(inArray(productionJobs.status, ['QUEUED', 'PRINTING'])),
    db.select().from(shopSettings).where(eq(shopSettings.id, 1)).limit(1),
  ]);

  return estimateShipDate({
    now,
    queueSeconds: Math.max(0, Number(queueRow?.totalSeconds ?? 0)),
    jobSeconds: Math.max(0, jobSeconds),
    printHoursPerDay: settings?.printHoursPerDay ?? 12,
    workDays: settings?.workDays ?? [1, 2, 3, 4, 5, 6],
    holidays: settings?.holidays ?? [],
  });
}
