import type { ProductSliceOption } from './server/library.ts';

/** The combination a product page opens on: the cheapest one, the first listed on a tie. */
export function pickDefaultCombination(
  combos: readonly ProductSliceOption[],
): ProductSliceOption | undefined {
  let best: ProductSliceOption | undefined;
  for (const combo of combos) {
    if (best === undefined || combo.cheapestPriceIdr < best.cheapestPriceIdr) best = combo;
  }
  return best;
}
