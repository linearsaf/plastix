import { billableWeightGrams, type Destination, RajaOngkirClient, type ShippingService } from '@plastix/core';
import { addresses, type Database } from '@plastix/db';
import { loadEnv, rajaongkirEnv } from '@plastix/env';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CartItemView } from './cart.ts';
import { devSimulatorsAllowed } from './dev-simulators.ts';

const DEFAULT_ORIGIN_TUBAN = '58966';
const DEFAULT_FALLBACK_DIMS_MM: [number, number, number] = [80, 80, 50];
const CACHE_TTL_MS = 10 * 60 * 1000;

const destCache = new Map<string, { expiresAt: number; items: Destination[] }>();
const rateCache = new Map<string, { expiresAt: number; items: ShippingService[] }>();

const DEV_DESTINATIONS: Destination[] = [
  { id: '58966', label: 'Tuban, Jawa Timur, 62312', zipCode: '62312' },
  { id: '60275', label: 'Surabaya, Jawa Timur, 60275', zipCode: '60275' },
  { id: '10110', label: 'Jakarta Pusat, DKI Jakarta, 10110', zipCode: '10110' },
  { id: '12190', label: 'Jakarta Selatan, DKI Jakarta, 12190', zipCode: '12190' },
  { id: '40115', label: 'Bandung, Jawa Barat, 40115', zipCode: '40115' },
  { id: '50132', label: 'Semarang, Jawa Tengah, 50132', zipCode: '50132' },
  { id: '55161', label: 'Yogyakarta, DI Yogyakarta, 55161', zipCode: '55161' },
];

export interface ParcelCalculation {
  actualWeightG: number;
  volumetricWeightG: number;
  billableWeightGrams: number;
  sizeMm: [number, number, number];
}

/**
 * Calculates J&T billable weight across cart items (ADR 0004):
 * `max(filamentGrams + packagingWeightG, volumetricWeightGrams)`.
 */
export function calculateCartParcel(
  items: ReadonlyArray<Pick<CartItemView, 'weightG' | 'quantity' | 'dimensionsMm'>>,
  packaging: { packagingWeightG: number; packagingPaddingMm: number },
): ParcelCalculation {
  let filamentGrams = 0;
  let maxX = 0;
  let maxY = 0;
  let stackedZ = 0;

  for (const item of items) {
    filamentGrams += Math.max(0, item.weightG) * item.quantity;
    const raw = item.dimensionsMm ?? DEFAULT_FALLBACK_DIMS_MM;
    const sorted = [...raw].sort((a, b) => b - a);
    const l = sorted[0] ?? DEFAULT_FALLBACK_DIMS_MM[0];
    const w = sorted[1] ?? DEFAULT_FALLBACK_DIMS_MM[1];
    const h = sorted[2] ?? DEFAULT_FALLBACK_DIMS_MM[2];
    maxX = Math.max(maxX, l);
    maxY = Math.max(maxY, w);
    stackedZ += h * item.quantity;
  }

  const sizeMm: [number, number, number] = items.length > 0 ? [maxX, maxY, stackedZ] : [0, 0, 0];
  const actualWeightG = Math.ceil(filamentGrams + packaging.packagingWeightG);
  const billable = billableWeightGrams({
    filamentGrams,
    packagingGrams: packaging.packagingWeightG,
    sizeMm,
    paddingMm: items.length > 0 ? packaging.packagingPaddingMm : 0,
  });

  return {
    actualWeightG,
    volumetricWeightG: billable,
    billableWeightGrams: billable,
    sizeMm,
  };
}

function getRajaOngkirRuntime() {
  if (process.env.RAJAONGKIR_API_KEY) {
    const parsed = loadEnv(rajaongkirEnv, process.env);
    return {
      client: new RajaOngkirClient({ apiKey: parsed.RAJAONGKIR_API_KEY }),
      originId: parsed.RAJAONGKIR_ORIGIN_ID,
    };
  }
  if (!devSimulatorsAllowed(process.env)) {
    loadEnv(rajaongkirEnv, process.env);
  }
  return null;
}

export async function searchShippingDestinations(query: string): Promise<Destination[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = q.toLowerCase();
  const cached = destCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const runtime = getRajaOngkirRuntime();
  let results: Destination[];
  if (runtime) {
    results = await runtime.client.searchDestinations(q, 10);
  } else {
    results = DEV_DESTINATIONS.filter((d) => d.label.toLowerCase().includes(key));
  }
  destCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, items: results });
  return results;
}

export async function quoteJntRates(destinationId: string, weightGrams: number): Promise<ShippingService[]> {
  const safeWeight = Math.max(1, Math.ceil(weightGrams));
  const roundedBucket = Math.max(100, Math.ceil(safeWeight / 100) * 100);
  const cacheKey = `${destinationId}:${roundedBucket}`;
  const cached = rateCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const runtime = getRajaOngkirRuntime();
  let services: ShippingService[];
  if (runtime) {
    services = await runtime.client.domesticCost({
      origin: runtime.originId || DEFAULT_ORIGIN_TUBAN,
      destination: destinationId,
      weightGrams: safeWeight,
      courier: 'jnt',
    });
  } else {
    const kg = Math.max(1, Math.ceil(safeWeight / 1000));
    const localTuban = destinationId === DEFAULT_ORIGIN_TUBAN;
    services = [
      {
        courier: 'jnt',
        service: 'EZ',
        description: 'J&T Express Regular',
        costIdr: (localTuban ? 8_000 : 14_000) * kg,
        etd: localTuban ? '1-2 hari' : '2-3 hari',
      },
      {
        courier: 'jnt',
        service: 'JND',
        description: 'J&T Super / Next Day',
        costIdr: (localTuban ? 15_000 : 24_000) * kg,
        etd: '1 hari',
      },
    ];
  }
  rateCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, items: services });
  return services;
}

export const createAddressSchema = z.object({
  label: z.string().trim().min(1).max(40).default('Rumah'),
  recipientName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(24),
  street: z.string().trim().min(5).max(300),
  destinationId: z.string().trim().min(1).max(40),
  provinceName: z.string().trim().min(2).max(80),
  cityName: z.string().trim().min(2).max(80),
  districtName: z.string().trim().min(1).max(80),
  subdistrictName: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(12).optional(),
  isDefault: z.boolean().default(true),
});

export async function listUserAddresses(db: Database, userId: string) {
  return db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), desc(addresses.updatedAt));
}

export async function createUserAddress(
  db: Database,
  userId: string,
  input: z.output<typeof createAddressSchema>,
) {
  return db.transaction(async (tx) => {
    if (input.isDefault) {
      await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
    }
    const [row] = await tx
      .insert(addresses)
      .values({
        userId,
        label: input.label,
        recipientName: input.recipientName,
        phone: input.phone,
        street: input.street,
        destinationId: input.destinationId,
        provinceName: input.provinceName,
        cityName: input.cityName,
        districtName: input.districtName,
        subdistrictName: input.subdistrictName ?? null,
        postalCode: input.postalCode ?? null,
        isDefault: input.isDefault,
      })
      .returning();
    if (!row) throw new Error('Failed inserting address');
    return row;
  });
}

export async function deleteUserAddress(db: Database, userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(addresses)
    .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
    .returning({ id: addresses.id });
  return deleted.length > 0;
}
