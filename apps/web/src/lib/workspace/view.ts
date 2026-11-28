import type { Check, CheckState } from '@/lib/model-state.ts';
import type { QuoteCheck, QuoteResult } from './api.ts';
import type { Item } from './items.ts';

/*
 * How an item reads on screen, as pure functions: which message a check gets, what the stage's six
 * markers show, and the one-line status the list and the phone summary print.
 */

/** Reason codes the API and the upload can return; anything else reads as `unknown`. */
export const ERROR_CODES = [
  'unauthenticated',
  'rate_limited',
  'rights_not_confirmed',
  'invalid_request',
  'unsupported_format',
  'too_large',
  'not_found',
  'size_mismatch',
  'missing',
  'empty',
  'upload_incomplete',
  'upload_failed',
  'slicing_failed',
  'network',
  'unknown',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const errorCode = (code: string): ErrorCode =>
  (ERROR_CODES as readonly string[]).includes(code) ? (code as ErrorCode) : 'unknown';

/** The sandbox's check codes with their own message variants. */
export const CHECK_CODES = [
  'file_valid',
  'mesh_health',
  'dimensions_vs_printer',
  'unit_suspect',
  'detail_vs_nozzle',
  'material_vs_printer',
  'multicolor_slots',
] as const;

/** Which message of `workspace.checks.codes.<code>` a check reads as. */
export function checkVariant(check: QuoteCheck): string {
  if (check.status === 'PASS') return 'pass';
  if (check.code === 'dimensions_vs_printer' && check.status === 'WARN') {
    return check.details.needs_scale === true ? 'scale' : 'reorient';
  }
  if (check.code === 'multicolor_slots') return 'tooMany';
  if (check.code === 'unit_suspect') {
    const suggested = check.details.suggested_scales;
    return Array.isArray(suggested) && suggested.some((s) => typeof s === 'number' && s < 1)
      ? 'large'
      : 'small';
  }
  return check.status === 'WARN' ? 'warn' : 'fail';
}

export const isKnownCheck = (code: string) => (CHECK_CODES as readonly string[]).includes(code);

/** The largest scale the sandbox allows (fraction of the scale sent), when the model is too large. */
export function maxScaleOf(result: QuoteResult | undefined): number | undefined {
  const dims = result?.checks.find((c) => c.code === 'dimensions_vs_printer');
  const max = dims?.details.max_scale;
  return dims?.details.needs_scale === true && typeof max === 'number' && max > 0 ? max : undefined;
}

export function needsReorientation(result: QuoteResult | undefined): boolean {
  const dims = result?.checks.find((c) => c.code === 'dimensions_vs_printer');
  return dims?.details.requires_reorientation === true;
}

const STAGE_CHECK: Record<Exclude<Check, 'sliced'>, string> = {
  fileValid: 'file_valid',
  watertight: 'mesh_health',
  fitsPlate: 'dimensions_vs_printer',
  detail: 'detail_vs_nozzle',
  material: 'material_vs_printer',
};

/** The stage's six markers from the real checks; a repaired mesh still passes, a misfit does not. */
export function stageChecks(item: Item, fitsLocally: boolean): Record<Check, CheckState> {
  const result = item.quote.state === 'done' ? item.quote.result : undefined;
  const state = (code: string, fallback: CheckState): CheckState => {
    const check = result?.checks.find((c) => c.code === code);
    if (!check) return fallback;
    if (check.status === 'PASS') return 'pass';
    if (check.status === 'WARN') return code === 'dimensions_vs_printer' ? 'fail' : 'pass';
    return 'fail';
  };
  const out = {} as Record<Check, CheckState>;
  for (const [check, code] of Object.entries(STAGE_CHECK) as [Exclude<Check, 'sliced'>, string][]) {
    const fallback: CheckState =
      check === 'fileValid' && item.source
        ? 'pass'
        : check === 'fitsPlate' && !fitsLocally
          ? 'fail'
          : 'pending';
    out[check] = state(code, fallback);
  }
  out.sliced = result ? (result.weightG !== null ? 'pass' : 'fail') : 'pending';
  return out;
}

export type ItemTone = 'working' | 'priced' | 'attention' | 'idle';

/** A one-word state for the item list and the phone summary. */
export function itemTone(item: Item): ItemTone {
  const { quote, upload } = item;
  if (upload.state === 'error' || quote.state === 'failed' || quote.state === 'expired') return 'attention';
  if (quote.state === 'done') return quote.result.priceIdr !== undefined ? 'priced' : 'attention';
  if (!item.unitAnswered) return 'attention';
  if (upload.state === 'uploading' || quote.state === 'requesting' || quote.state === 'slicing')
    return 'working';
  return 'idle';
}

/** Seconds as whole hours and minutes (rounded to the minute). */
export function hoursMinutes(seconds: number): { hours: number; minutes: number } {
  const total = Math.round(seconds / 60);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Rupiah the Indonesian way in every locale. */
export const rupiah = new Intl.NumberFormat('id-ID');
