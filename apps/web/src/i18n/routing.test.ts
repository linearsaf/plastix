import { describe, expect, it } from 'vitest';
import { routing } from './routing.ts';

describe('routing', () => {
  it('defines id and en with id as default', () => {
    expect(routing.locales).toEqual(['id', 'en']);
    expect(routing.defaultLocale).toBe('id');
  });

  it('omits the prefix for the default locale', () => {
    expect(routing.localePrefix).toBe('as-needed');
  });

  it('never detects the locale: / always serves Indonesian', () => {
    expect(routing.localeDetection).toBe(false);
  });
});
