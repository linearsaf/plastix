import { describe, expect, it } from 'vitest';
import {
  type Item,
  itemsReducer,
  newItem,
  restoredItem,
  sliceKey,
  splitScale,
  totalScaleBp,
} from './items.ts';

const DEFAULTS = { materialCode: 'PLA', presetCode: 'standar' };
const source = (sizeMm: [number, number, number]) => ({
  file: new File(['x'], 'a.stl'),
  sha256: 'a'.repeat(64),
  geometries: [],
  sizeMm,
  autoRotation: [0, 0, 0] as [number, number, number],
  painted: false,
});

function uploaded(sizeMm: [number, number, number] = [20, 20, 20]): Item {
  const item = newItem(source(sizeMm), 'a.stl', DEFAULTS);
  return itemsReducer([item], { type: 'uploaded', key: item.key, modelFileId: 'm1' })[0] as Item;
}

describe('items', () => {
  it('slices again for orientation, scale, material and preset, but not for colour or quantity', () => {
    const item = uploaded();
    const key = sliceKey(item);
    const set = (settings: Parameters<typeof itemsReducer>[1] & { type: 'set' }) =>
      sliceKey(itemsReducer([item], settings)[0] as Item);
    expect(set({ type: 'set', key: item.key, settings: { filamentId: 'f' } })).toBe(key);
    expect(set({ type: 'set', key: item.key, settings: { quantity: 3 } })).toBe(key);
    expect(set({ type: 'set', key: item.key, settings: { presetCode: 'detail' } })).not.toBe(key);
    expect(set({ type: 'set', key: item.key, settings: { materialCode: 'PETG' } })).not.toBe(key);
    expect(set({ type: 'set', key: item.key, settings: { rotation: [90, 0, 0] } })).not.toBe(key);
    expect(set({ type: 'set', key: item.key, settings: { scaleBp: 5_000 } })).not.toBe(key);
  });

  it('waits for the unit answer, then slices with the unit factor times the scale', () => {
    const item = uploaded([2, 2, 2]);
    expect(item.unitAnswered).toBe(false);
    expect(sliceKey(item)).toBeNull();
    const answered = itemsReducer([item], { type: 'unit', key: item.key, factor: 25.4 })[0] as Item;
    expect(totalScaleBp(answered)).toBe(254_000);
    expect(sliceKey(answered)).not.toBeNull();
  });

  it('resets the colour with the material, and clamps scale and quantity', () => {
    let [item] = [uploaded()];
    item = itemsReducer([item], { type: 'set', key: item.key, settings: { filamentId: 'f' } })[0] as Item;
    item = itemsReducer([item], {
      type: 'set',
      key: item.key,
      settings: { materialCode: 'PETG' },
    })[0] as Item;
    expect(item.filamentId).toBeUndefined();
    item = itemsReducer([item], {
      type: 'set',
      key: item.key,
      settings: { scaleBp: 90_000, quantity: 500 },
    })[0] as Item;
    expect(item).toMatchObject({ scaleBp: 40_000, quantity: 100 });
  });

  it('drops late answers for a job the item has moved on from', () => {
    const item = restoredItem(`slice-${'a'.repeat(40)}`, DEFAULTS);
    const moved = itemsReducer([item], { type: 'started', key: item.key, jobId: `slice-${'b'.repeat(40)}` });
    const late = itemsReducer(moved, {
      type: 'progress',
      key: item.key,
      jobId: `slice-${'a'.repeat(40)}`,
      progress: { phase: 'analyze', pct: 30 },
    });
    expect(late[0]?.quote).toMatchObject({ state: 'slicing', progress: { phase: 'queued' } });
  });

  it('splits a restored total scale into the unit factor and the customer scale without changing it', () => {
    expect(splitScale(15_000)).toEqual({ scaleBp: 15_000, unitFactor: 1 });
    expect(splitScale(100_000)).toEqual({ scaleBp: 10_000, unitFactor: 10 });
    expect(splitScale(254_000)).toEqual({ scaleBp: 10_000, unitFactor: 25.4 });
    expect(splitScale(500)).toEqual({ scaleBp: 5_000, unitFactor: 0.1 });
    // No clean split: kept whole, so the slice asked for again is the same one.
    expect(splitScale(500_003)).toEqual({ scaleBp: 500_003, unitFactor: 1 });
    for (const bp of [15_000, 100_000, 254_000, 500, 500_003, 41_000, 1_016_000]) {
      expect(totalScaleBp(splitScale(bp))).toBe(bp);
    }
  });

  it('restores a job with its settings and keeps them, and the unit answer, when the file is picked again', () => {
    const jobId = `slice-${'a'.repeat(40)}`;
    let item = restoredItem(jobId, DEFAULTS, { filamentId: 'f', quantity: 3 });
    expect(item).toMatchObject({ filamentId: 'f', quantity: 3 });
    item = itemsReducer([item], {
      type: 'restore',
      key: item.key,
      request: {
        materialCode: 'PETG',
        presetCode: 'detail',
        scaleFactorBp: 100_000,
        rotationDeg: [90, 0, 0],
      },
    })[0] as Item;
    expect(item).toMatchObject({
      materialCode: 'PETG',
      presetCode: 'detail',
      scaleBp: 10_000,
      unitFactor: 10,
    });
    item = itemsReducer([item], {
      type: 'source',
      key: item.key,
      source: source([2, 2, 2]),
      name: 'a.stl',
    })[0] as Item;
    item = itemsReducer([item], { type: 'uploaded', key: item.key, modelFileId: 'm1' })[0] as Item;
    // A 2 mm file again: the unit was answered before the reload, so no prompt and the same scale.
    expect(item.unitAnswered).toBe(true);
    expect(totalScaleBp(item)).toBe(100_000);
    expect(item).toMatchObject({
      materialCode: 'PETG',
      presetCode: 'detail',
      rotation: [90, 0, 0],
      filamentId: 'f',
      quantity: 3,
    });
  });

  it('puts a restored job whose read failed back to reading it', () => {
    const jobId = `slice-${'a'.repeat(40)}`;
    const item = restoredItem(jobId, DEFAULTS);
    const failed = itemsReducer([item], { type: 'failed', key: item.key, jobId, code: 'network' });
    const again = itemsReducer(failed, { type: 'retryRead', key: item.key });
    expect(again[0]?.quote).toMatchObject({ state: 'slicing', jobId });
  });
});
