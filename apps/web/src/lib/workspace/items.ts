import type { BufferGeometry } from 'three';
import type { Rotation, Vec3 } from '@/lib/model/orient.ts';
import { unitSuspicion } from '@/lib/model/units.ts';
import type { QuoteRequestSettings } from '@/lib/server/quotes.ts';
import type { QuoteResult, SliceProgress } from './api.ts';
import { clampScaleBp, splitScale, totalScaleBp } from './scale.ts';

export { clampScaleBp, MAX_SCALE_BP, MIN_SCALE_BP, splitScale, totalScaleBp } from './scale.ts';

/*
 * The upload workspace's items as plain data plus one reducer. Each item is one thing to print: a
 * file (an STL, an OBJ, a whole 3MF printed together, or one object split out of a 3MF), its
 * orientation, scale and print settings, its upload and its quote. Type-only three import: the
 * geometry objects pass through untouched.
 */

/** The file and what the browser read from it. Absent after a reload (only the quote survives). */
export interface ItemSource {
  file: File;
  sha256: string;
  /** Every object of the item, in file millimetres. */
  geometries: BufferGeometry[];
  /** Per-extruder volumes when parsed from a multi-colour 3MF. */
  volumes?: { geometry: BufferGeometry; extruder: number }[] | undefined;
  /** Bambu/Orca `filament_colour` per extruder (index 0 = extruder 1). */
  filamentColors?: (string | undefined)[] | undefined;
  /** Per-triangle painting was simplified to whole triangles in the preview. */
  paintSimplified?: boolean | undefined;
  /** Bounding size as read from the file, before unit correction, scale and rotation. */
  sizeMm: Vec3;
  /** Suggested resting orientation ('sxyz' degrees). */
  autoRotation: Rotation;
  /** The file asks for more than one filament: preview shows slots, price uses primary colour. */
  painted: boolean;
}

export type UploadState =
  | { state: 'idle' }
  | { state: 'uploading'; fraction: number }
  | { state: 'done' }
  | { state: 'error'; code: string };

export type QuoteState =
  | { state: 'idle' }
  | { state: 'requesting' }
  | { state: 'slicing'; jobId: string; progress: SliceProgress }
  | { state: 'done'; jobId: string; result: QuoteResult; repricing: boolean }
  | { state: 'failed'; jobId?: string | undefined; code: string }
  | { state: 'expired'; jobId: string };

export interface Item {
  key: string;
  name: string;
  source?: ItemSource | undefined;
  modelFileId?: string | undefined;
  upload: UploadState;
  rotation: Rotation;
  /** The customer's scale in basis points (10000 = 100 %), 10 %–400 %. */
  scaleBp: number;
  /** Unit correction from the unit prompt: 1, 10 (cm), 25.4 (inch) or 0.1. */
  unitFactor: number;
  /** The unit prompt is settled (or was never needed); quoting waits for it. */
  unitAnswered: boolean;
  materialCode: string;
  presetCode: string;
  /** Unset: the API prices the cheapest active filament of the material. */
  filamentId?: string | undefined;
  /** Per-slot preview filament ids for multi-colour models (index = slot 0..3). */
  slotFilamentIds?: (string | undefined)[] | undefined;
  quantity: number;
  quote: QuoteState;
  /** Bumped to ask for the same quote again (an expired job, a retry). */
  requote: number;
  /**
   * The settings came from a real quote after a reload: the unit question was answered then, so
   * picking the file again keeps the unit factor instead of asking again.
   */
  fromQuote?: boolean;
}

export const MAX_QUANTITY = 100;
export const NOZZLE_MM = 0.4;

export interface Defaults {
  materialCode: string;
  presetCode: string;
}

let sequence = 0;
const nextKey = () => `item-${++sequence}`;

export function newItem(source: ItemSource, name: string, defaults: Defaults): Item {
  return {
    key: nextKey(),
    name,
    source,
    upload: { state: 'idle' },
    rotation: [0, 0, 0],
    scaleBp: 10_000,
    unitFactor: 1,
    unitAnswered: unitSuspicion(source.sizeMm) === null,
    materialCode: defaults.materialCode,
    presetCode: defaults.presetCode,
    quantity: 1,
    quote: { state: 'idle' },
    requote: 0,
  };
}

/**
 * An item rebuilt from `?q=` after a reload: its quote, and the colour and quantity the URL kept
 * (`o=`), no file. Its slice settings follow from the job itself (`restore`).
 */
export function restoredItem(
  jobId: string,
  defaults: Defaults,
  pricing: {
    filamentId?: string | undefined;
    filamentIds?: readonly string[] | undefined;
    quantity?: number | undefined;
  } = {},
): Item {
  const firstSlot = pricing.filamentIds?.[0];
  return {
    key: nextKey(),
    name: '',
    upload: { state: 'idle' },
    rotation: [0, 0, 0],
    scaleBp: 10_000,
    unitFactor: 1,
    unitAnswered: true,
    materialCode: defaults.materialCode,
    presetCode: defaults.presetCode,
    filamentId: pricing.filamentId ?? firstSlot,
    ...(pricing.filamentIds && pricing.filamentIds.length > 1
      ? { slotFilamentIds: [...pricing.filamentIds] }
      : {}),
    quantity: Math.min(MAX_QUANTITY, Math.max(1, Math.round(pricing.quantity ?? 1))),
    quote: { state: 'slicing', jobId, progress: { phase: 'queued', pct: 0 } },
    requote: 0,
  };
}

/** What a new slice depends on; colour and quantity only re-read the price. Null: not ready. */
export function sliceKey(item: Item): string | null {
  if (!item.modelFileId || !item.unitAnswered) return null;
  return [
    item.modelFileId,
    item.materialCode,
    item.presetCode,
    item.rotation.join(','),
    totalScaleBp(item),
    item.requote,
  ].join('|');
}

export const jobIdOf = (item: Item): string | undefined =>
  'jobId' in item.quote ? item.quote.jobId : undefined;

export type Settings = Partial<
  Pick<
    Item,
    'rotation' | 'scaleBp' | 'presetCode' | 'filamentId' | 'slotFilamentIds' | 'quantity' | 'materialCode'
  >
>;

export type Action =
  | { type: 'add'; items: Item[] }
  | { type: 'remove'; key: string }
  | { type: 'set'; key: string; settings: Settings }
  | { type: 'unit'; key: string; factor: number }
  | { type: 'source'; key: string; source: ItemSource; name: string }
  | { type: 'restore'; key: string; request: QuoteRequestSettings }
  | { type: 'retryRead'; key: string }
  | { type: 'uploading'; key: string; fraction: number }
  | { type: 'uploaded'; key: string; modelFileId: string }
  | { type: 'uploadFailed'; key: string; code: string }
  | { type: 'retryUpload'; key: string }
  | { type: 'requesting'; key: string }
  | { type: 'started'; key: string; jobId: string }
  | { type: 'progress'; key: string; jobId: string; progress: SliceProgress }
  | { type: 'done'; key: string; jobId: string; result: QuoteResult }
  | { type: 'repricing'; key: string }
  | { type: 'failed'; key: string; jobId?: string | undefined; code: string }
  | { type: 'expired'; key: string; jobId: string }
  | { type: 'requote'; key: string };

function update(items: Item[], key: string, change: (item: Item) => Item): Item[] {
  return items.map((item) => (item.key === key ? change(item) : item));
}

/** Late answers for a job the item has moved on from are dropped. */
const sameJob = (item: Item, jobId: string) => jobIdOf(item) === jobId;

export function itemsReducer(items: Item[], action: Action): Item[] {
  switch (action.type) {
    case 'add':
      return [...items, ...action.items];
    case 'remove':
      return items.filter((item) => item.key !== action.key);
    case 'set':
      return update(items, action.key, (item) => {
        const next = { ...item, ...action.settings };
        // Colours belong to a material: a new material starts from its cheapest colour again.
        if (action.settings.materialCode && action.settings.materialCode !== item.materialCode) {
          next.filamentId = undefined;
          next.slotFilamentIds = undefined;
        }
        if (action.settings.scaleBp !== undefined) next.scaleBp = clampScaleBp(action.settings.scaleBp);
        if (action.settings.quantity !== undefined) {
          next.quantity = Math.min(MAX_QUANTITY, Math.max(1, Math.round(action.settings.quantity)));
        }
        return next;
      });
    case 'unit':
      return update(items, action.key, (item) => ({
        ...item,
        unitFactor: action.factor,
        unitAnswered: true,
      }));
    case 'source':
      // The file picked again after a reload (or a re-upload): settings stay, the quote follows.
      return update(items, action.key, (item) => ({
        ...item,
        name: action.name,
        source: action.source,
        modelFileId: undefined,
        upload: { state: 'idle' },
        unitAnswered: item.fromQuote
          ? item.unitAnswered
          : item.unitAnswered && unitSuspicion(action.source.sizeMm) === null,
        quote: { state: 'idle' },
      }));
    case 'restore':
      // A restored job's own settings: what it sliced is what a re-pick asks for again.
      return update(items, action.key, (item) =>
        item.source
          ? item
          : {
              ...item,
              materialCode: action.request.materialCode,
              presetCode: action.request.presetCode,
              rotation: action.request.rotationDeg ?? [0, 0, 0],
              ...splitScale(action.request.scaleFactorBp),
              unitAnswered: true,
              fromQuote: true,
            },
      );
    case 'retryRead':
      // No file here (after a reload): "Coba lagi" reads the same job again instead of re-slicing.
      return update(items, action.key, (item) => {
        const jobId = jobIdOf(item);
        return !item.modelFileId && jobId
          ? { ...item, quote: { state: 'slicing', jobId, progress: { phase: 'queued', pct: 0 } } }
          : item;
      });
    case 'uploading':
      return update(items, action.key, (item) => ({
        ...item,
        upload: { state: 'uploading', fraction: action.fraction },
      }));
    case 'uploaded':
      return update(items, action.key, (item) => ({
        ...item,
        modelFileId: action.modelFileId,
        upload: { state: 'done' },
      }));
    case 'uploadFailed':
      return update(items, action.key, (item) => ({
        ...item,
        upload: { state: 'error', code: action.code },
      }));
    case 'retryUpload':
      return update(items, action.key, (item) => ({ ...item, upload: { state: 'idle' } }));
    case 'requesting':
      return update(items, action.key, (item) => ({ ...item, quote: { state: 'requesting' } }));
    case 'started':
      return update(items, action.key, (item) => ({
        ...item,
        quote: { state: 'slicing', jobId: action.jobId, progress: { phase: 'queued', pct: 0 } },
      }));
    case 'progress':
      return update(items, action.key, (item) =>
        sameJob(item, action.jobId) && item.quote.state === 'slicing'
          ? { ...item, quote: { ...item.quote, progress: action.progress } }
          : item,
      );
    case 'done':
      return update(items, action.key, (item) =>
        sameJob(item, action.jobId)
          ? {
              ...item,
              quote: { state: 'done', jobId: action.jobId, result: action.result, repricing: false },
            }
          : item,
      );
    case 'repricing':
      return update(items, action.key, (item) =>
        item.quote.state === 'done' ? { ...item, quote: { ...item.quote, repricing: true } } : item,
      );
    case 'failed':
      return update(items, action.key, (item) =>
        action.jobId === undefined || sameJob(item, action.jobId)
          ? { ...item, quote: { state: 'failed', jobId: action.jobId, code: action.code } }
          : item,
      );
    case 'expired':
      return update(items, action.key, (item) =>
        sameJob(item, action.jobId) ? { ...item, quote: { state: 'expired', jobId: action.jobId } } : item,
      );
    case 'requote':
      return update(items, action.key, (item) => ({ ...item, requote: item.requote + 1 }));
  }
}
