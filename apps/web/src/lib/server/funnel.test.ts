import { describe, expect, it } from 'vitest';
import { isLikelyBot } from './funnel.ts';

describe('isLikelyBot', () => {
  it('drops crawlers, previews and headless browsers from the visit count', () => {
    for (const ua of [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'facebookexternalhit/1.1',
      'WhatsApp/2.23.20.0',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0',
      'curl/8.4.0',
      '',
    ]) {
      expect(isLikelyBot(ua), ua).toBe(true);
    }
  });

  it('keeps real phone and desktop browsers', () => {
    expect(
      isLikelyBot(
        'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe(false);
    expect(
      isLikelyBot(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      ),
    ).toBe(false);
  });
});
