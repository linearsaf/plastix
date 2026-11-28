import { describe, expect, it } from 'vitest';
import { buildFilterExpression, buildSynonymsMap } from './meilisearch.ts';

describe('buildSynonymsMap', () => {
  it('includes default ID-EN synonyms and creates bi-directional DB entries', () => {
    const map = buildSynonymsMap([{ term: 'penyangga', synonyms: ['bracket', 'mount'] }]);
    expect(map['dudukan hp']).toContain('phone stand');
    expect(map.penyangga).toEqual(expect.arrayContaining(['bracket', 'mount']));
    expect(map.bracket).toContain('penyangga');
  });
});

describe('buildFilterExpression', () => {
  it('builds escaped Meilisearch filters across all catalog facets', () => {
    const filters = buildFilterExpression({
      category: 'gadget"test',
      material: 'pla',
      minPrice: 15_000,
      maxPrice: 90_000,
      maxPrintHours: 4,
      sizeClass: 'M',
      isScalable: true,
      needsSupport: false,
      assemblyType: 'MULTI_PART',
      purpose: 'FUNCTIONAL',
      designSource: 'COMMUNITY',
      licenseType: 'CC_BY',
      nozzle: 0.4,
    });
    expect(filters).toEqual([
      'categorySlugs = "gadget\\"test"',
      'recommendedMaterials = "PLA"',
      'minPriceIdr >= 15000',
      'minPriceIdr <= 90000',
      'minPrintTimeSec <= 14400',
      'sizeClass = "M"',
      'isScalable = true',
      'needsSupport = false',
      'assemblyType = "MULTI_PART"',
      'purpose = "FUNCTIONAL"',
      'designSource = "COMMUNITY"',
      'licenseType = "CC_BY"',
      'activeNozzles = 0.4',
    ]);
  });
});
