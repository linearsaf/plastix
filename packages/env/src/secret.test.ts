import { describe, expect, it } from 'vitest';
import { secret } from './secret.js';

describe('secret', () => {
  it('rejects placeholder values', () => {
    for (const v of [
      'replace_with_32_byte_random_hex',
      'dev_master_key_change_me',
      'changeme-changeme-changeme-changeme',
      'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    ])
      expect(secret().safeParse(v).success).toBe(false);
  });
  it('rejects values shorter than minLength', () =>
    expect(secret({ minLength: 16 }).safeParse('a1b2c3').success).toBe(false));
  it('accepts 64-char random hex', () => expect(secret().safeParse('9f'.repeat(32)).success).toBe(true));
});
