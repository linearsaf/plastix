type Vec = readonly [number, number, number];

/**
 * A closed, outward-facing cube of `size` mm as a binary STL. `tag` goes into the 80-byte header,
 * so each run can upload a file with a new SHA-256 (no slice-cache hit) while the mesh stays the same.
 */
export function cubeStl(size: number, tag = ''): Buffer {
  const s = size;
  const corner = (x: number, y: number, z: number): Vec => [x * s, y * s, z * s];
  // Two counter-clockwise triangles (seen from outside) per face, with the face normal.
  const faces: [Vec, Vec, Vec, Vec, Vec][] = [
    [[0, 0, -1], corner(0, 0, 0), corner(0, 1, 0), corner(1, 1, 0), corner(1, 0, 0)],
    [[0, 0, 1], corner(0, 0, 1), corner(1, 0, 1), corner(1, 1, 1), corner(0, 1, 1)],
    [[0, -1, 0], corner(0, 0, 0), corner(1, 0, 0), corner(1, 0, 1), corner(0, 0, 1)],
    [[0, 1, 0], corner(0, 1, 0), corner(0, 1, 1), corner(1, 1, 1), corner(1, 1, 0)],
    [[-1, 0, 0], corner(0, 0, 0), corner(0, 0, 1), corner(0, 1, 1), corner(0, 1, 0)],
    [[1, 0, 0], corner(1, 0, 0), corner(1, 1, 0), corner(1, 1, 1), corner(1, 0, 1)],
  ];
  const triangles = faces.flatMap(([n, a, b, c, d]) => [
    [n, a, b, c],
    [n, a, c, d],
  ]);

  const buffer = Buffer.alloc(84 + triangles.length * 50);
  // The header must not start with "solid", or readers take the file for ASCII STL.
  buffer.write(`plastix e2e cube ${size} mm ${tag}`.slice(0, 80), 0, 'ascii');
  buffer.writeUInt32LE(triangles.length, 80);
  let offset = 84;
  for (const triangle of triangles) {
    for (const vector of triangle) {
      for (const value of vector) {
        buffer.writeFloatLE(value, offset);
        offset += 4;
      }
    }
    offset += 2; // attribute byte count stays 0
  }
  return buffer;
}
