/** Filament stock rules (M9-Q3): reserve at payment, deduct the measured weight when a job ends. */
export type FilamentStock = {
  stockGrams: number;
  reservedGrams: number;
  minThresholdGrams: number;
  isActive: boolean;
};

export function availableGrams(f: FilamentStock): number {
  return Math.max(0, f.stockGrams - f.reservedGrams);
}

/** Customers only see colours that are active and not fully reserved. */
export function isFilamentAvailable(f: FilamentStock): boolean {
  return f.isActive && f.stockGrams - f.reservedGrams > 0;
}

/** Shown as "stok kritis" on /admin. */
export function isStockCritical(f: FilamentStock): boolean {
  return f.isActive && availableGrams(f) < f.minThresholdGrams;
}

/** Filament id → whole grams. */
export type Grams = Record<string, number>;

export type ReservationInput = {
  filamentId: string | null;
  /** AMS slot → filament id; empty for single-colour items. */
  slotFilamentIds: readonly string[];
  /** Per-unit grams per slot from the slice; same length as the slots when known. */
  slotWeightsGrams: readonly number[];
  quantity: number;
  /** Estimated weight for the whole line (all units). */
  lineWeightG: number;
};

/** What a paid line holds back from stock, rounded up per filament so stock never runs short. */
export function reservationsFor(input: ReservationInput): Grams {
  const raw = new Map<string, number>();
  const add = (id: string, g: number) => raw.set(id, (raw.get(id) ?? 0) + g);
  const slots = input.slotFilamentIds;
  if (slots.length > 0 && input.slotWeightsGrams.length === slots.length) {
    slots.forEach((id, i) => {
      add(id, (input.slotWeightsGrams[i] ?? 0) * input.quantity);
    });
  } else {
    const id = input.filamentId ?? slots[0];
    if (id) add(id, input.lineWeightG);
  }
  const out: Grams = {};
  for (const [id, g] of raw) if (g > 0) out[id] = Math.ceil(g);
  return out;
}

/**
 * Splits the weight Saf measured for a job across the filaments it reserved, in proportion,
 * as whole grams that add up to the measured total (rounded up), largest remainder first.
 */
export function splitActualWeight(reserved: Grams, actualG: number): Grams {
  if (!Number.isFinite(actualG) || actualG < 0) throw new RangeError('actualG must be a finite number >= 0');
  const entries = Object.entries(reserved).filter(([, g]) => g > 0);
  const reservedTotal = entries.reduce((sum, [, g]) => sum + g, 0);
  if (reservedTotal === 0) return {};
  const total = Math.ceil(actualG);
  const shares = entries.map(([id, g]) => {
    const exact = (g / reservedTotal) * total;
    return { id, g, floor: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = total - shares.reduce((sum, s) => sum + s.floor, 0);
  const order = [...shares].sort((a, b) => b.rest - a.rest || b.g - a.g);
  for (const s of order) {
    if (left <= 0) break;
    s.floor += 1;
    left -= 1;
  }
  return Object.fromEntries(shares.map((s) => [s.id, s.floor]));
}
