import { isRenderKey } from './gallery-slides.ts';

/** A catalog render is a 1600 × 1200 PNG of a flat-shaded mesh; 4 MB is far above what one needs. */
export const MAX_RENDER_BYTES = 4 * 1024 * 1024;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Whether the bytes open with the PNG signature (the content type alone proves nothing). */
export function isPngBytes(bytes: Uint8Array): boolean {
  return bytes.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);
}

export function buildCatalogRenderKey(itemId: string, index: number): string {
  return `catalog/renders/${itemId}/${index}.png`;
}

/** One past the highest render number the item already has, so a deleted render's key is never reused. */
export function nextRenderIndex(photos: readonly string[], itemId: string): number {
  const prefix = `catalog/renders/${itemId}/`;
  let highest = 0;
  for (const key of photos) {
    if (!key.startsWith(prefix)) continue;
    const n = Number.parseInt(key.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > highest) highest = n;
  }
  return highest + 1;
}

/** Real photos stay first: a render goes last behind them, or first when the item has none. */
export function placeRender(photos: readonly string[], renderKey: string): string[] {
  return photos.some((key) => !isRenderKey(key)) ? [...photos, renderKey] : [renderKey, ...photos];
}
