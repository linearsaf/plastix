import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { materials } from './schema/index.ts';
import { dockerAvailable, startMigratedDb } from './test/pg.ts';

describe.skipIf(!dockerAvailable)('migrations on an empty PostgreSQL 18', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  beforeAll(async () => {
    ctx = await startMigratedDb();
  }, 180_000);
  afterAll(async () => ctx?.stop());

  it('creates the core tables', async () => {
    const r = await ctx.db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const tables = r.rows.map((x) => x.table_name);
    for (const t of [
      'printers',
      'materials',
      'filaments',
      'slice_results',
      'catalog_items',
      'orders',
      'order_items',
      'refunds',
      'funnel_events',
      'shop_settings',
      'pricing_configs',
    ]) {
      expect(tables).toContain(t);
    }
  });

  it('uses the order statuses of the core state machine', async () => {
    const r = await ctx.db.execute<{ v: string }>(
      sql`select unnest(enum_range(null::order_status))::text as v`,
    );
    expect(r.rows.map((x) => x.v)).toEqual([
      'awaiting_payment',
      'paid',
      'queued',
      'printing',
      'qc',
      'packed',
      'shipped',
      'completed',
      'cancelled',
    ]);
  });

  it('generates uuidv7 ids and the multi-colour default', async () => {
    const [row] = await ctx.db
      .insert(materials)
      .values({ code: 'PLA', name: 'PLA', description: 'test' })
      .returning();
    expect(row?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row?.supportsMultiColor).toBe(false);
  });

  it('keys cached slice results by profile version too', async () => {
    const r = await ctx.db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'slice_results_cache_key_uidx'`,
    );
    expect(r.rows[0]?.indexdef).toContain('profile_version');
  });
});
