/** ASCII STL of an axis-aligned cube resting on Z = 0, for tests without third-party models. */
export function asciiCubeStl(size: number): string {
  const s = size;
  const v = (x: number, y: number, z: number) => [x * s, y * s, z * s] as const;
  const quads: Array<[readonly number[], readonly number[], readonly number[], readonly number[], string]> = [
    [v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0), '0 0 -1'],
    [v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1), '0 0 1'],
    [v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1), '0 -1 0'],
    [v(0, 1, 0), v(0, 1, 1), v(1, 1, 1), v(1, 1, 0), '0 1 0'],
    [v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0), '-1 0 0'],
    [v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1), '1 0 0'],
  ];
  const facet = (n: string, a: readonly number[], b: readonly number[], c: readonly number[]) =>
    `facet normal ${n}\n outer loop\n  vertex ${a.join(' ')}\n  vertex ${b.join(' ')}\n  vertex ${c.join(' ')}\n endloop\nendfacet\n`;
  const body = quads.map(([a, b, c, d, n]) => facet(n, a, b, c) + facet(n, a, c, d)).join('');
  return `solid cube\n${body}endsolid cube\n`;
}
