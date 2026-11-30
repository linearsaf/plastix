import { describe, expect, it } from 'vitest';
import { pickDefaultCombination } from './product-defaults.ts';
import type { ProductSliceOption } from './server/library.ts';

function combo(presetCode: string, cheapestPriceIdr: number): ProductSliceOption {
  return { presetCode, cheapestPriceIdr } as ProductSliceOption;
}

describe('pickDefaultCombination', () => {
  it('picks the combination with the lowest price', () => {
    const picked = pickDefaultCombination([
      combo('detail', 46_800),
      combo('standar', 31_900),
      combo('kuat', 38_000),
    ]);
    expect(picked?.presetCode).toBe('standar');
  });

  it('keeps the original order on a tie', () => {
    const picked = pickDefaultCombination([combo('a', 30_000), combo('b', 30_000)]);
    expect(picked?.presetCode).toBe('a');
  });

  it('returns undefined for an empty list', () => {
    expect(pickDefaultCombination([])).toBeUndefined();
  });
});
