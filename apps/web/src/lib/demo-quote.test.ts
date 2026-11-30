import { describe, expect, it } from 'vitest';
import { DEMO_MATERIALS, DEMO_PRESETS, demoQuote } from './demo-quote.ts';

describe('demoQuote', () => {
  it('matches the sample slice for PLA Standar (armored-mewtwo.3mf)', () => {
    expect(demoQuote('pla', 'standar')).toEqual({ weightG: 633, timeMin: 1840, priceIdr: 424500 });
  });

  it('rounds every price up to a multiple of Rp 500', () => {
    for (const material of DEMO_MATERIALS) {
      for (const preset of DEMO_PRESETS) {
        expect(demoQuote(material, preset).priceIdr % 500).toBe(0);
      }
    }
  });

  it('runs TPU slower than PLA on the same preset', () => {
    expect(demoQuote('tpu', 'kuat').timeMin).toBeGreaterThan(demoQuote('pla', 'kuat').timeMin);
  });

  it('prices ASA from its own density and machine time', () => {
    const asa = demoQuote('asa', 'standar');
    expect(asa.weightG).toBe(Math.round(633 * (1.07 / 1.24)));
    expect(asa.timeMin).toBe(Math.round(1840 * 1.05));
  });

  it('uses more filament for Kuat (35 % infill) than for Standar', () => {
    expect(demoQuote('pla', 'kuat')).toEqual({ weightG: 836, timeMin: 2392, priceIdr: 551500 });
  });
});
