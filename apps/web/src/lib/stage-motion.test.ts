import { describe, expect, it } from 'vitest';
import { easeOut, LAND_MS, MOMENT_MS, momentAt, momentRunning, sceneMotion } from './stage-motion.ts';

describe('stage motion', () => {
  it('follows the one ease-out curve of the design tokens', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    // cubic-bezier(0.22, 1, 0.36, 1) front-loads travel: well past halfway at a third of the time.
    expect(easeOut(1 / 3)).toBeGreaterThan(0.7);
    expect(easeOut(0.5)).toBeLessThan(easeOut(0.6));
  });

  it('lands the model within 400 ms, then draws the measurements', () => {
    expect(LAND_MS).toBeLessThanOrEqual(400);

    const start = momentAt(0, false);
    expect(start.land).toBe(0);
    expect(start.measure).toEqual([0, 0, 0]);

    expect(momentAt(LAND_MS, false).land).toBe(1);
    const mid = momentAt(LAND_MS + 120, false);
    expect(mid.measure[0]).toBeGreaterThan(0);
    expect(mid.measure[0]).toBeLessThan(1);

    expect(momentAt(MOMENT_MS, false)).toEqual({ land: 1, measure: [1, 1, 1], run: 1 });
  });

  it('jumps to the final state with reduced motion', () => {
    expect(momentAt(0, true)).toEqual({ land: 1, measure: [1, 1, 1], run: 1 });
  });

  it('turns the idle turntable off and renders on demand with reduced motion', () => {
    expect(sceneMotion({ reducedMotion: true, visible: true })).toEqual({
      idleSway: false,
      frameloop: 'demand',
    });
    expect(sceneMotion({ reducedMotion: false, visible: true })).toEqual({
      idleSway: true,
      frameloop: 'always',
    });
    // A passive scene never sways, so it renders on demand even on screen.
    expect(sceneMotion({ reducedMotion: false, visible: true, interactive: false })).toEqual({
      idleSway: false,
      frameloop: 'demand',
    });
    expect(sceneMotion({ reducedMotion: false, visible: true, interactive: true })).toEqual({
      idleSway: true,
      frameloop: 'always',
    });
    // Off screen nothing moves, so nothing renders until the stage is back.
    expect(sceneMotion({ reducedMotion: false, visible: false })).toEqual({
      idleSway: false,
      frameloop: 'demand',
    });
  });

  it('keeps asking for frames while the moment plays, then stops', () => {
    // A passive scene renders on demand, so the moment must request each frame itself.
    expect(momentRunning(0)).toBe(true);
    expect(momentRunning(MOMENT_MS - 1)).toBe(true);
    expect(momentRunning(MOMENT_MS)).toBe(false);
    // Reduced motion and instant scenes read Infinity: nothing left to draw, labels already final.
    expect(momentRunning(Number.POSITIVE_INFINITY)).toBe(false);
    expect(momentAt(Number.POSITIVE_INFINITY, true).measure).toEqual([1, 1, 1]);
  });
});
