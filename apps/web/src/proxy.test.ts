import { describe, expect, it } from 'vitest';
import { config } from './proxy.ts';

const re = new RegExp(`^${config.matcher}$`);

describe('proxy matcher', () => {
  it.each(['/', '/en', '/id', '/en/library', '/about'])('matches %s', (path) => {
    expect(re.test(path)).toBe(true);
  });

  it.each(['/_next/static/chunks/a.js', '/api/health', '/favicon.ico', '/samples/stand-hp-meja.stl'])(
    'skips %s',
    (path) => {
      expect(re.test(path)).toBe(false);
    },
  );
});
