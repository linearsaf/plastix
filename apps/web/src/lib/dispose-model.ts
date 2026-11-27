import type { LoadedModel } from './load-model.ts';

/**
 * Frees the GPU buffers of a loaded model. R3F does not dispose geometry passed in by prop, and
 * for multi-slot models the per-part geometries (not `geometry`) are the ones uploaded.
 */
export function disposeModel(model: LoadedModel): void {
  const geometries = new Set([model.geometry, ...model.parts.map((part) => part.geometry)]);
  for (const geometry of geometries) geometry.dispose();
}
