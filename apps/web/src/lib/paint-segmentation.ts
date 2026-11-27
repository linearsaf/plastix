/*
 * Per-triangle colour painting as Bambu Studio (`paint_color`) and PrusaSlicer
 * (`slic3rpe:mmu_segmentation`) save it in a 3MF: each painted triangle carries a hex string that
 * encodes how the slicer's brush subdivided it and which filament each piece got.
 *
 * The format, as read here (written from its description; checked against real Bambu files):
 * - The hex digits are 4-bit nibbles in reverse order: the last digit is read first.
 * - A node starts with one nibble. Its low two bits count the split sides (0..3).
 *   - 0: a leaf. The high two bits are its state (0..2). The value 3 marks a longer state: each
 *     following 0xF nibble adds 15, and the first other nibble n ends it, state = 3 + 15·k + n.
 *   - 1..3: the triangle is split into sides + 1 children. The high two bits are the special
 *     side, which turns the corners so the split starts there. The children follow depth-first,
 *     last child first.
 * - State 0 is "not painted" (the part's own filament); state n is filament n.
 *
 * Splitting, with the corners turned so that `special` comes first (a, b, c), midpoints m:
 * - one side:    (a, b, m_bc), (m_bc, c, a)
 * - two sides:   (a, m_ab, m_ca), (m_ab, b, m_ca), (b, c, m_ca)
 * - three sides: (a, m_ab, m_ca), (m_ab, b, m_bc), (m_bc, c, m_ca), (m_ab, m_bc, m_ca)
 */

export interface PaintLeaf {
  state: number;
}

export interface PaintSplit {
  /** Number of split sides: 1, 2 or 3 (2, 3 or 4 children). */
  sides: 1 | 2 | 3;
  /** Corner the split starts from, 0..2 (always 0 for three sides). */
  special: number;
  children: PaintNode[];
}

export type PaintNode = PaintLeaf | PaintSplit;

/** Far deeper than a slicer brush subdivides; bounds the recursion on hostile input. */
const MAX_DEPTH = 32;
const UNPAINTED: PaintLeaf = { state: 0 };

class Malformed extends Error {}

export const isSplit = (node: PaintNode): node is PaintSplit => 'children' in node;

/** Decodes one triangle's code. A malformed code reads as unpainted, as the slicers drop it. */
export function decodePaint(code: string): PaintNode {
  const nibbles: number[] = [];
  for (let i = code.length - 1; i >= 0; i--) {
    const value = Number.parseInt(code[i] as string, 16);
    if (Number.isNaN(value)) return { ...UNPAINTED };
    nibbles.push(value);
  }
  let next = 0;
  const read = () => {
    if (next >= nibbles.length) throw new Malformed();
    return nibbles[next++] as number;
  };

  const node = (depth: number): PaintNode => {
    if (depth > MAX_DEPTH) throw new Malformed();
    const nibble = read();
    const sides = nibble & 0b11;
    const high = nibble >> 2;
    if (sides === 0) {
      if (high < 3) return { state: high };
      let state = 3;
      let more = read();
      while (more === 0xf) {
        state += 15;
        more = read();
      }
      return { state: state + more };
    }
    if (high > 2 || (sides === 3 && high !== 0)) throw new Malformed();
    const children: PaintNode[] = new Array(sides + 1);
    for (let child = sides; child >= 0; child--) children[child] = node(depth + 1);
    return { sides: sides as 1 | 2 | 3, special: high, children };
  };

  try {
    return node(0);
  } catch (error) {
    if (error instanceof Malformed) return { ...UNPAINTED };
    throw error;
  }
}

export function countLeaves(node: PaintNode): number {
  if (!isSplit(node)) return 1;
  let count = 0;
  for (const child of node.children) count += countLeaves(child);
  return count;
}

/** Each leaf's state, in the order `forEachLeaf` emits them. */
export function leafStates(node: PaintNode, out: number[] = []): number[] {
  if (!isSplit(node)) out.push(node.state);
  else for (const child of node.children) leafStates(child, out);
  return out;
}

/** Share of the parent's area each child covers, by number of split sides. */
const CHILD_AREA: Record<1 | 2 | 3, readonly number[]> = {
  1: [0.5, 0.5],
  2: [0.25, 0.25, 0.5],
  3: [0.25, 0.25, 0.25, 0.25],
};

/** The state covering most of the triangle's area; the lower state on a tie. */
export function majorityState(node: PaintNode): number {
  const areas = new Map<number, number>();
  const add = (n: PaintNode, area: number): void => {
    if (!isSplit(n)) {
      areas.set(n.state, (areas.get(n.state) ?? 0) + area);
      return;
    }
    const shares = CHILD_AREA[n.sides];
    for (let i = 0; i < n.children.length; i++) add(n.children[i] as PaintNode, area * (shares[i] as number));
  };
  add(node, 1);
  let best = 0;
  let bestArea = -1;
  for (const [state, area] of [...areas].sort(([a], [b]) => a - b)) {
    if (area > bestArea + 1e-12) {
      best = state;
      bestArea = area;
    }
  }
  return best;
}

type Vec3 = readonly [number, number, number];

const mid = (p: Vec3, q: Vec3): Vec3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];

/**
 * Calls `emit` with each leaf's corners and state, depth-first in child order. `tri` holds the
 * triangle's three corners (xyz × 3) from `offset`.
 */
export function forEachLeaf(
  tri: ArrayLike<number>,
  offset: number,
  node: PaintNode,
  emit: (a: Vec3, b: Vec3, c: Vec3, state: number) => void,
): void {
  const corner = (k: number): Vec3 => [
    tri[offset + k * 3] as number,
    tri[offset + k * 3 + 1] as number,
    tri[offset + k * 3 + 2] as number,
  ];
  const walk = (n: PaintNode, v0: Vec3, v1: Vec3, v2: Vec3) => {
    if (!isSplit(n)) return emit(v0, v1, v2, n.state);
    const turned = [v0, v1, v2];
    const a = turned[n.special] as Vec3;
    const b = turned[(n.special + 1) % 3] as Vec3;
    const c = turned[(n.special + 2) % 3] as Vec3;
    const [c0, c1, c2, c3] = n.children as [PaintNode, PaintNode, PaintNode?, PaintNode?];
    if (n.sides === 1) {
      const bc = mid(b, c);
      walk(c0, a, b, bc);
      walk(c1, bc, c, a);
    } else if (n.sides === 2) {
      const ab = mid(a, b);
      const ca = mid(c, a);
      walk(c0, a, ab, ca);
      walk(c1, ab, b, ca);
      walk(c2 as PaintNode, b, c, ca);
    } else {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      walk(c0, a, ab, ca);
      walk(c1, ab, b, bc);
      walk(c2 as PaintNode, bc, c, ca);
      walk(c3 as PaintNode, ab, bc, ca);
    }
  };
  walk(node, corner(0), corner(1), corner(2));
}

/** The triangle (xyz × 3) cut into its painted pieces, each with its state. */
export function splitTriangle(
  tri: ArrayLike<number>,
  node: PaintNode,
): { positions: number[]; state: number }[] {
  const pieces: { positions: number[]; state: number }[] = [];
  forEachLeaf(tri, 0, node, (a, b, c, state) => pieces.push({ positions: [...a, ...b, ...c], state }));
  return pieces;
}
