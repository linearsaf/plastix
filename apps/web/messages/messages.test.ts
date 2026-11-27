import { describe, expect, it } from 'vitest';
import en from './en.json';
import id from './id.json';

/** Every dotted leaf path of a messages tree. */
function keys(node: unknown, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null) return [prefix];
  return Object.entries(node).flatMap(([key, value]) => keys(value, prefix ? `${prefix}.${key}` : key));
}

describe('messages', () => {
  it('has the same keys in id.json and en.json', () => {
    expect(keys(en).sort()).toEqual(keys(id).sort());
  });
});
