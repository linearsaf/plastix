import { BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { disposeModel } from './dispose-model.ts';
import type { LoadedModel } from './load-model.ts';

function model(geometry: BufferGeometry, parts: BufferGeometry[]): LoadedModel {
  return {
    name: 'm.3mf',
    geometry,
    sizeMm: [1, 1, 1],
    volumeMm3: 1,
    parts: parts.map((part, slot) => ({ geometry: part, slot })),
    slotCount: parts.length,
    slotColors: parts.map(() => undefined),
    paintSimplified: false,
  };
}

describe('disposeModel', () => {
  it('disposes the whole geometry and every part geometry', () => {
    const whole = new BufferGeometry();
    const parts = [new BufferGeometry(), new BufferGeometry()];
    const spies = [whole, ...parts].map((g) => vi.spyOn(g, 'dispose'));

    disposeModel(model(whole, parts));

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it('disposes a geometry shared between the model and its only part once', () => {
    const shared = new BufferGeometry();
    const spy = vi.spyOn(shared, 'dispose');

    disposeModel(model(shared, [shared]));

    expect(spy).toHaveBeenCalledTimes(1);
  });
});
