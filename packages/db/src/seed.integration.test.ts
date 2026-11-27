import { count, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  categories,
  filaments,
  materials,
  pricingConfigs,
  printerNozzles,
  printers,
  qualityPresets,
  searchSynonyms,
  shopSettings,
} from './schema/index.ts';
import { seed } from './seed.ts';
import { dockerAvailable, startMigratedDb } from './test/pg.ts';

const TABLES = {
  printers,
  printerNozzles,
  qualityPresets,
  materials,
  filaments,
  categories,
  searchSynonyms,
  pricingConfigs,
  shopSettings,
};

describe.skipIf(!dockerAvailable)('seed', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  beforeAll(async () => {
    ctx = await startMigratedDb();
  }, 180_000);
  afterAll(async () => ctx?.stop());

  async function counts() {
    const out: Record<string, number> = {};
    for (const [name, table] of Object.entries(TABLES)) {
      const [row] = await ctx.db.select({ n: count() }).from(table);
      out[name] = row?.n ?? 0;
    }
    return out;
  }

  it('is idempotent: seeding twice keeps the same row counts', async () => {
    await seed(ctx.db);
    const first = await counts();
    await seed(ctx.db);
    expect(await counts()).toEqual(first);
    expect(first.printers).toBe(1);
    expect(first.pricingConfigs).toBe(1);
    expect(first.shopSettings).toBe(1);
  });

  it('seeds a P1S with four nozzles, only 0.4 mm active', async () => {
    const [p1s] = await ctx.db.select().from(printers);
    expect(p1s).toMatchObject({
      model: 'Bambu Lab P1S',
      buildXMm: 256,
      buildYMm: 256,
      buildZMm: 256,
      safetyMarginMm: 6,
    });
    const nozzles = await ctx.db.select().from(printerNozzles);
    expect(nozzles.map((n) => n.diameterMm).sort()).toEqual([0.2, 0.4, 0.6, 0.8]);
    expect(nozzles.filter((n) => n.isActive).map((n) => n.diameterMm)).toEqual([0.4]);
  });

  it('uses the preset codes of the web configurator, with Standar as default', async () => {
    const presets = await ctx.db.select().from(qualityPresets);
    expect(presets.map((p) => p.code).sort()).toEqual(['cepat', 'detail', 'kuat', 'standar']);
    expect(presets.filter((p) => p.isDefault).map((p) => p.code)).toEqual(['standar']);
  });

  it('allows multi-colour only for PLA and PETG', async () => {
    const rows = await ctx.db.select().from(materials);
    expect(rows.map((m) => m.code).sort()).toEqual(['ABS', 'ASA', 'PETG', 'PLA', 'TPU']);
    expect(
      rows
        .filter((m) => m.supportsMultiColor)
        .map((m) => m.code)
        .sort(),
    ).toEqual(['PETG', 'PLA']);
  });

  it('keeps material and colour separate: several filaments per material, keyed by slug', async () => {
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const plaColours = await ctx.db
      .select()
      .from(filaments)
      .where(eq(filaments.materialId, pla?.id ?? ''));
    expect(plaColours.length).toBeGreaterThan(1);
    const [silk] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'pla-silk-emas'));
    expect(silk?.finish).toBe('silk');
    const [clear] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'petg-bening'));
    expect(clear?.translucent).toBe(true);
  });

  it('seeds the 12 PRD top-level categories with English names', async () => {
    const top = await ctx.db.select().from(categories).where(isNull(categories.parentId));
    expect(top).toHaveLength(12);
    expect(top.every((c) => c.nameEn)).toBe(true);
  });

  it('leaves pricing unconfigured so the owner must review it before launch', async () => {
    const [config] = await ctx.db.select().from(pricingConfigs);
    expect(config?.isConfigured).toBe(false);
    const [settings] = await ctx.db.select().from(shopSettings);
    expect(settings?.softLaunch).toBe(true);
  });
});
