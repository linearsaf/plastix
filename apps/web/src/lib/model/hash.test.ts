// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256 } from './hash.ts';

describe('sha256', () => {
  it('hashes a 20 MB file exactly as node:crypto does, in lowercase hex', async () => {
    const bytes = new Uint8Array(20 * 1024 * 1024);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 2654435761) >>> 24;
    const expected = createHash('sha256').update(bytes).digest('hex');

    expect(await sha256(new File([bytes], 'besar.stl'))).toBe(expected);
  });

  it('hashes an empty file', async () => {
    expect(await sha256(new File([], 'kosong.stl'))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});
