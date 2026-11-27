import { z } from 'zod';

const BASE = 'https://rajaongkir.komerce.id/api/v1/';

export class RajaOngkirError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'RajaOngkirError';
    this.status = status;
  }
}

export type Destination = { id: string; label: string; zipCode: string };
export type ShippingService = {
  courier: string;
  service: string;
  description: string;
  costIdr: number;
  etd: string;
};

const destinationRow = z.object({
  id: z.union([z.string(), z.number()]),
  label: z.string(),
  zip_code: z.union([z.string(), z.number()]),
});
const costRow = z.object({
  code: z.string(),
  service: z.string(),
  description: z.string().default(''),
  cost: z.number().nonnegative(),
  etd: z.string().default(''),
});
const envelope = z.object({ meta: z.object({ message: z.string(), code: z.number() }), data: z.unknown() });

/** Komerce RajaOngkir v1: destination search + domestic cost. Shipping from Tuban is J&T only (PRD §8). */
export class RajaOngkirClient {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(cfg: { apiKey: string; fetch?: typeof fetch }) {
    this.apiKey = cfg.apiKey;
    this.fetchImpl = cfg.fetch ?? fetch;
  }

  /** Debounce and cache on the caller side; blank queries never hit the API. */
  async searchDestinations(query: string, limit = 10): Promise<Destination[]> {
    const q = query.trim();
    if (q.length === 0) return [];
    const url = `${BASE}destination/domestic-destination?${new URLSearchParams({ search: q, limit: String(limit), offset: '0' })}`;
    const res = await this.fetchImpl(url, { headers: { key: this.apiKey, accept: 'application/json' } });
    if (res.status === 404) return [];
    const rows = await this.parse(res, z.array(destinationRow));
    return rows.map((r) => ({ id: String(r.id), label: r.label, zipCode: String(r.zip_code) }));
  }

  async domesticCost(req: {
    origin: string;
    destination: string;
    weightGrams: number;
    courier?: 'jnt';
  }): Promise<ShippingService[]> {
    if (!Number.isInteger(req.weightGrams) || req.weightGrams < 1)
      throw new RangeError('weightGrams must be an integer >= 1');
    const body = new URLSearchParams({
      origin: req.origin,
      destination: req.destination,
      weight: String(req.weightGrams),
      courier: req.courier ?? 'jnt',
    });
    const res = await this.fetchImpl(`${BASE}calculate/domestic-cost`, {
      method: 'POST',
      headers: {
        key: this.apiKey,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: body.toString(),
    });
    const rows = await this.parse(res, z.array(costRow));
    return rows.map((r) => ({
      courier: r.code,
      service: r.service,
      description: r.description,
      costIdr: Math.round(r.cost),
      etd: r.etd,
    }));
  }

  private async parse<T extends z.ZodType>(res: Response, data: T): Promise<z.output<T>> {
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new RajaOngkirError(`RajaOngkir answered HTTP ${res.status} without JSON`, res.status);
    }
    if (!res.ok) {
      const message = z.object({ meta: z.object({ message: z.string() }) }).safeParse(json);
      throw new RajaOngkirError(
        message.success ? message.data.meta.message : `RajaOngkir answered HTTP ${res.status}`,
        res.status,
      );
    }
    const outer = envelope.safeParse(json);
    const inner = outer.success ? data.safeParse(outer.data.data) : undefined;
    if (!inner?.success) throw new RajaOngkirError('Unexpected RajaOngkir response shape', res.status);
    return inner.data as z.output<T>;
  }
}
