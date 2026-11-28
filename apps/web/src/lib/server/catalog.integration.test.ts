// @vitest-environment node
import { filaments, materials, seed } from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogMaterialsResponse, listCatalog } from './catalog.ts';

describe.skipIf(!dockerAvailable)('catalog materials', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
  }, 180_000);
  afterAll(async () => {
    await ctx?.stop();
  });

  it('lists the active materials in order with their active filaments, and the 0.4 mm presets', async () => {
    const catalog = await listCatalog(ctx.db);

    expect(catalog.materials.map((m) => m.code)).toEqual(['PLA', 'PETG', 'ABS', 'ASA', 'TPU']);
    const pla = catalog.materials[0];
    expect(pla).toMatchObject({ code: 'PLA', name: 'PLA', supportsMultiColor: true });
    expect(catalog.materials.find((m) => m.code === 'ABS')?.supportsMultiColor).toBe(false);
    // Stock order: the seed's first colour (green) leads, as on the homepage.
    expect(pla?.filaments[0]).toEqual({
      id: expect.any(String),
      slug: 'pla-hijau',
      colorName: 'Hijau',
      colorHex: '#3a894b',
      finish: 'matte',
      translucent: false,
    });
    expect(pla?.filaments.find((f) => f.slug === 'pla-silk-emas')?.finish).toBe('silk');
    const petg = catalog.materials.find((m) => m.code === 'PETG');
    expect(petg?.filaments.find((f) => f.slug === 'petg-bening')?.translucent).toBe(true);
    // No price or stock leaves the server.
    expect(Object.keys(pla?.filaments[0] ?? {})).not.toContain('pricePerKgIdr');

    expect(catalog.presets).toEqual([
      { code: 'detail', name: 'Detail', layerHeightMm: 0.12, infillPercent: 15, isDefault: false },
      { code: 'standar', name: 'Standar', layerHeightMm: 0.2, infillPercent: 15, isDefault: true },
      { code: 'cepat', name: 'Cepat', layerHeightMm: 0.24, infillPercent: 15, isDefault: false },
      { code: 'kuat', name: 'Kuat', layerHeightMm: 0.2, infillPercent: 35, isDefault: false },
    ]);
  });

  it('leaves out inactive filaments and inactive materials', async () => {
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [tpu] = await ctx.db.select().from(materials).where(eq(materials.code, 'TPU'));
    await ctx.db.update(filaments).set({ isActive: false }).where(eq(filaments.slug, 'pla-merah'));
    await ctx.db
      .update(materials)
      .set({ isActive: false })
      .where(eq(materials.id, tpu?.id ?? ''));
    try {
      const catalog = await listCatalog(ctx.db);
      expect(catalog.materials.map((m) => m.code)).not.toContain('TPU');
      const slugs = catalog.materials.find((m) => m.code === pla?.code)?.filaments.map((f) => f.slug);
      expect(slugs).not.toContain('pla-merah');
      expect(slugs).toContain('pla-hijau');
    } finally {
      await ctx.db.update(filaments).set({ isActive: true }).where(eq(filaments.slug, 'pla-merah'));
      await ctx.db
        .update(materials)
        .set({ isActive: true })
        .where(eq(materials.id, tpu?.id ?? ''));
    }
  });

  it('answers the route as cacheable public JSON', async () => {
    const response = await catalogMaterialsResponse(ctx.db);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
    const body = (await response.json()) as Awaited<ReturnType<typeof listCatalog>>;
    expect(body.materials).toHaveLength(5);
    expect(body.presets).toHaveLength(4);
  });
});
