import { describe, expect, it } from 'vitest';
import { secret } from './secret.ts';

describe('secret', () => {
  const placeholders: Record<string, string> = {
    replace: 'replace_with_a_long_random_value_0123456789',
    change_me: 'dev_master_key_change_me_0123456789abcdef',
    'change-me': 'dev-master-key-change-me-0123456789abcdef',
    changeme: 'devmasterkeychangeme0123456789abcdefABC',
    placeholder: 'this_is_a_placeholder_0123456789abcdef',
    example: 'an_example_0123456789abcdef0123456789',
    'repeated char': 'x'.repeat(32),
  };
  for (const [branch, value] of Object.entries(placeholders))
    it(`rejects placeholder branch: ${branch}`, () => {
      expect(value.length).toBeGreaterThanOrEqual(32);
      const result = secret().safeParse(value);
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toEqual(['must not be a placeholder value']);
    });
  it('rejects values shorter than minLength', () =>
    expect(secret({ minLength: 16 }).safeParse('a1b2c3').success).toBe(false));
  it('accepts 64-char random hex', () => expect(secret().safeParse('9f'.repeat(32)).success).toBe(true));
});
