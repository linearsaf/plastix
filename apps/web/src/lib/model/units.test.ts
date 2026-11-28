import { describe, expect, it } from 'vitest';
import { unitSuspicion } from './units.ts';

describe('unitSuspicion (same thresholds as the sandbox unit_suspect check)', () => {
  it('flags a 2 mm cube as small, suggesting cm (×10) or inch (×25.4)', () => {
    expect(unitSuspicion([2, 2, 2])).toEqual({ kind: 'small', suggestions: [10, 25.4] });
  });

  it('flags a part over 1000 mm as large, suggesting ×0.1', () => {
    expect(unitSuspicion([1200, 30, 30])).toEqual({ kind: 'large', suggestions: [0.1] });
  });

  it('accepts sizes from 5 mm to 1000 mm, the largest dimension deciding', () => {
    expect(unitSuspicion([5, 1, 1])).toBeNull();
    expect(unitSuspicion([4.99, 200, 1])).toBeNull();
    expect(unitSuspicion([1000, 1, 1])).toBeNull();
    expect(unitSuspicion([4.99, 4.99, 0.5])).toEqual({ kind: 'small', suggestions: [10, 25.4] });
  });
});
