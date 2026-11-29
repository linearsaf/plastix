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

  it('tracks all six funnel stages (M9-Q7)', async () => {
    const r = await ctx.db.execute<{ v: string }>(
      sql`select unnest(enum_range(null::funnel_event))::text as v`,
    );
    expect(r.rows.map((x) => x.v).sort()).toEqual(
      ['cart_added', 'checkout_started', 'order_paid', 'quote_created', 'upload_created', 'visit'].sort(),
    );
  });

  it('adds the M9 admin columns as nullable or defaulted, so existing rows survive', async () => {
    const expected: Record<string, string[]> = {
      production_jobs: [
        'resliced_on_pc',
        'pc_est_weight_g',
        'pc_est_time_seconds',
        'reserved_grams_json',
        'wasted_weight_g',
        'notes',
      ],
      assessments: ['override_weight_g', 'override_time_seconds', 'override_expires_at', 'rejection_reason'],
      refunds: ['reason', 'transfer_reference'],
      user: ['anonymized_at'],
    };
    const r = await ctx.db.execute<{
      table_name: string;
      column_name: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      sql`select table_name, column_name, is_nullable, column_default from information_schema.columns
          where table_schema = 'public' and table_name in ('production_jobs', 'assessments', 'refunds', 'user')`,
    );
    for (const [table, columns] of Object.entries(expected)) {
      for (const column of columns) {
        const col = r.rows.find((x) => x.table_name === table && x.column_name === column);
        expect(col, `${table}.${column}`).toBeDefined();
        expect(col?.is_nullable === 'YES' || col?.column_default !== null, `${table}.${column} safe`).toBe(
          true,
        );
      }
    }
  });

  it('stores account deletion tokens only as unique hashes', async () => {
    const r = await ctx.db.execute<{ column_name: string }>(
      sql`select column_name from information_schema.columns
          where table_schema = 'public' and table_name = 'account_deletion_requests'`,
    );
    const columns = r.rows.map((x) => x.column_name);
    expect(columns).toEqual(expect.arrayContaining(['user_id', 'token_hash', 'expires_at', 'used_at']));
    expect(columns).not.toContain('token');
    const idx = await ctx.db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where tablename = 'account_deletion_requests'`,
    );
    expect(idx.rows.some((x) => /UNIQUE.*token_hash/.test(x.indexdef))).toBe(true);
  });

  it('keys cached slice results by profile version too', async () => {
    const r = await ctx.db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'slice_results_cache_key_uidx'`,
    );
    expect(r.rows[0]?.indexdef).toContain('profile_version');
  });
});
