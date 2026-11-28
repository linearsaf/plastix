import { describe, expect, it } from 'vitest';
import { type Item, itemsReducer, newItem, restoredItem, sliceKey, totalScaleBp } from './items.ts';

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
});
