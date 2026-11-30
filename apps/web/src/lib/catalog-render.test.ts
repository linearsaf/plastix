import { describe, expect, it } from 'vitest';
import {
  buildCatalogRenderKey,
  isPngBytes,
  MAX_RENDER_BYTES,
  nextRenderIndex,
  placeRender,
} from './catalog-render.ts';

const ITEM = '0190a0a0-0000-7000-8000-000000000001';
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('catalog render helpers', () => {
  it('builds the key under catalog/renders', () => {
    expect(buildCatalogRenderKey(ITEM, 3)).toBe(`catalog/renders/${ITEM}/3.png`);
  });

  it('accepts only bytes that start with the PNG signature', () => {
    expect(isPngBytes(new Uint8Array([...PNG_SIGNATURE, 0, 0]))).toBe(true);
    expect(isPngBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    expect(isPngBytes(new Uint8Array(PNG_SIGNATURE.slice(0, 5)))).toBe(false);
    expect(isPngBytes(new Uint8Array())).toBe(false);
  });

  it('limits a render to 4 MB', () => {
    expect(MAX_RENDER_BYTES).toBe(4 * 1024 * 1024);
  });

  it('numbers the next render after the highest one the item has', () => {
    expect(nextRenderIndex([], ITEM)).toBe(1);
    expect(nextRenderIndex(['catalog/a/photo_0.jpg'], ITEM)).toBe(1);
    expect(nextRenderIndex([`catalog/renders/${ITEM}/1.png`, `catalog/renders/${ITEM}/4.png`], ITEM)).toBe(5);
    expect(nextRenderIndex(['catalog/renders/other-item/9.png'], ITEM)).toBe(1);
  });

  it('puts a render last when the item has a real photo, first when it has none', () => {
    const render = buildCatalogRenderKey(ITEM, 1);
    expect(placeRender(['catalog/a/photo_0.jpg', 'catalog/a/photo_1.jpg'], render)).toEqual([
      'catalog/a/photo_0.jpg',
      'catalog/a/photo_1.jpg',
      render,
    ]);
    expect(placeRender([], render)).toEqual([render]);
    const older = buildCatalogRenderKey(ITEM, 1);
    const newer = buildCatalogRenderKey(ITEM, 2);
    expect(placeRender([older], newer)).toEqual([newer, older]);
  });
});
