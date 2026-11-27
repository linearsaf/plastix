import { describe, expect, it } from 'vitest';
import { countLeaves, decodePaint, majorityState, splitTriangle } from './paint-segmentation.ts';

/*
 * Codes are written the way Bambu Studio and PrusaSlicer save them: the hex digits are the node
 * nibbles in reverse reading order, so the last digit is the root. A leaf nibble holds the state in
 * its high two bits; a split nibble holds the special side there and the number of split sides
 * (1..3) in the low two bits, followed by its children, last child first.
 */

const A = [0, 0, 0];
const B = [4, 0, 0];
const C = [0, 4, 0];
const TRI = [...A, ...B, ...C];

const mid = (p: number[], q: number[]) => p.map((v, i) => (v + (q[i] as number)) / 2);

describe('decodePaint', () => {
  it('reads a whole triangle painted with filament 1 or 2', () => {
    expect(decodePaint('4')).toEqual({ state: 1 });
    expect(decodePaint('8')).toEqual({ state: 2 });
  });

  it('reads states from 3 up through the extra nibbles', () => {
    expect(decodePaint('0C')).toEqual({ state: 3 });
    expect(decodePaint('1C')).toEqual({ state: 4 });
    // Each 0xF nibble after the marker adds 15.
    expect(decodePaint('2FC')).toEqual({ state: 20 });
  });

  it('accepts lower-case digits', () => {
    expect(decodePaint('1c')).toEqual({ state: 4 });
  });

  it('treats a malformed code as unpainted', () => {
    expect(decodePaint('')).toEqual({ state: 0 });
    expect(decodePaint('Z4')).toEqual({ state: 0 });
    // A split with no children: the stream ends early.
    expect(decodePaint('3')).toEqual({ state: 0 });
    // One split side with special side 3: a triangle has sides 0..2.
    expect(decodePaint('44D')).toEqual({ state: 0 });
    // Three split sides must name side 0.
    expect(decodePaint('44447')).toEqual({ state: 0 });
  });
});

describe('splitTriangle', () => {
  it('keeps a whole painted triangle as one', () => {
    expect(splitTriangle(TRI, decodePaint('4'))).toEqual([{ positions: TRI, state: 1 }]);
  });

  it('splits a triangle into four with mixed states', () => {
    // Root: 3 split sides, special side 0 → nibble 3. Children read last first:
    // centre = 1, corner C = 0, corner B = 2, corner A = 1.
    const node = decodePaint('48043');
    const pieces = splitTriangle(TRI, node);
    const ab = mid(A, B);
    const bc = mid(B, C);
    const ca = mid(C, A);

    expect(pieces).toEqual([
      { positions: [...A, ...ab, ...ca], state: 1 },
      { positions: [...ab, ...B, ...bc], state: 2 },
      { positions: [...bc, ...C, ...ca], state: 0 },
      { positions: [...ab, ...bc, ...ca], state: 1 },
    ]);
    expect(countLeaves(node)).toBe(4);
  });

  it('rotates to the special side before splitting two sides', () => {
    // 2 split sides, special side 1 → nibble 0b0110 = 6; the corners start at B.
    // Children read last first: 2, 0, 1.
    const pieces = splitTriangle(TRI, decodePaint('4086'));
    const bc = mid(B, C);
    const ab = mid(A, B);

    expect(pieces).toEqual([
      { positions: [...B, ...bc, ...ab], state: 1 },
      { positions: [...bc, ...C, ...ab], state: 0 },
      { positions: [...C, ...A, ...ab], state: 2 },
    ]);
  });

  it('halves the side opposite the special corner for one split side, recursively', () => {
    // Root: 1 split side, special side 0 → nibble 1. Its second child (read first) is state 2;
    // its first child is split again the same way into states 1 (second) and 0 (first).
    const node = decodePaint('04181');
    const pieces = splitTriangle(TRI, node);
    const bc = mid(B, C);
    const half = mid(B, bc);

    expect(pieces).toEqual([
      { positions: [...A, ...B, ...half], state: 0 },
      { positions: [...half, ...bc, ...A], state: 1 },
      { positions: [...bc, ...C, ...A], state: 2 },
    ]);
    expect(countLeaves(node)).toBe(3);
  });
});

describe('majorityState', () => {
  it('picks the state covering the most area', () => {
    // 2 split sides: the third child (state 2) is half the triangle; the others a quarter each.
    expect(majorityState(decodePaint('0482'))).toBe(2);
    expect(majorityState(decodePaint('48043'))).toBe(1);
    expect(majorityState(decodePaint('8'))).toBe(2);
  });
});
