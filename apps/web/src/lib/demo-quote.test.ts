import { describe, expect, it } from 'vitest';
import { DEMO_MATERIALS, DEMO_PRESETS, demoQuote } from './demo-quote.ts';

describe('demoQuote', () => {
  it('matches the sample slice for PLA Standar (stand-hp-meja.stl)', () => {
    expect(demoQuote('pla', 'standar')).toEqual({ weightG: 41, timeMin: 138, priceIdr: 38500 });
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
    expect(asa.weightG).toBe(Math.round(41 * (1.07 / 1.24)));
    expect(asa.timeMin).toBe(Math.round(138 * 1.05));
  });

  it('uses more filament for Kuat (35 % infill) than for Standar', () => {
    expect(demoQuote('pla', 'kuat')).toEqual({ weightG: 54, timeMin: 179, priceIdr: 48000 });
  });
});
