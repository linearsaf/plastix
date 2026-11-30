import { describe, expect, it } from 'vitest';
import { RajaOngkirClient, RajaOngkirError } from './rajaongkir.ts';

type Call = { url: string; init: RequestInit | undefined };
const fakeFetch = (status: number, json: unknown) => {
  const calls: Call[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetch: fetch as typeof globalThis.fetch };
};
const ok = (data: unknown) => ({ meta: { message: 'Success', code: 200, status: 'success' }, data });

describe('RajaOngkirClient (Komerce v1)', () => {
  it('searches destinations with the key header and maps the rows', async () => {
    const f = fakeFetch(
      200,
      ok([
        {
          id: 31555,
          label: 'TUBAN, TUBAN, JAWA TIMUR, 62311',
          province_name: 'JAWA TIMUR',
          city_name: 'TUBAN',
          district_name: 'TUBAN',
          subdistrict_name: 'KUTOREJO',
          zip_code: '62311',
        },
      ]),
    );
    const rows = await new RajaOngkirClient({ apiKey: 'k1', fetch: f.fetch }).searchDestinations('tuban', 5);
    expect(f.calls[0]?.url).toBe(
      'https://rajaongkir.komerce.id/api/v1/destination/domestic-destination?search=tuban&limit=5&offset=0',
    );
    expect(new Headers(f.calls[0]?.init?.headers).get('key')).toBe('k1');
    expect(rows).toEqual([{ id: '31555', label: 'TUBAN, TUBAN, JAWA TIMUR, 62311', zipCode: '62311' }]);
  });

  it('returns an empty list when nothing matches (HTTP 404)', async () => {
    const f = fakeFetch(404, {
      meta: { message: 'Domestic Destinations Data not found', code: 404, status: 'error' },
      data: null,
    });
    expect(await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).searchDestinations('zzz')).toEqual([]);
  });

  it('does not call the API for a blank query', async () => {
    const f = fakeFetch(200, ok([]));
    expect(await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).searchDestinations('  ')).toEqual([]);
    expect(f.calls).toHaveLength(0);
  });

  it('posts a form-encoded J&T cost request and returns integer rupiah services', async () => {
    const f = fakeFetch(
      200,
      ok([
        {
          name: 'J&T Express',
          code: 'jnt',
          service: 'EZ',
          description: 'Regular',
          cost: 18000,
          etd: '2-3 day',
        },
      ]),
    );
    const services = await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).domesticCost({
      origin: '31555',
      destination: '17473',
      weightGrams: 191,
    });
    const call = f.calls[0];
    expect(call?.url).toBe('https://rajaongkir.komerce.id/api/v1/calculate/domestic-cost');
    expect(call?.init?.method).toBe('POST');
    expect(new Headers(call?.init?.headers).get('content-type')).toBe('application/x-www-form-urlencoded');
    expect(String(call?.init?.body)).toBe('origin=31555&destination=17473&weight=191&courier=jnt');
    expect(services).toEqual([
      { courier: 'jnt', service: 'EZ', description: 'Regular', costIdr: 18_000, etd: '2-3 day' },
    ]);
  });

  it('rejects a non-integer weight before calling the API', async () => {
    const f = fakeFetch(200, ok([]));
    await expect(
      new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).domesticCost({
        origin: '1',
        destination: '2',
        weightGrams: 0.5,
      }),
    ).rejects.toBeInstanceOf(RangeError);
    expect(f.calls).toHaveLength(0);
  });

  it('wraps API errors and malformed payloads in RajaOngkirError', async () => {
    const bad = fakeFetch(500, { meta: { message: 'Server Error', code: 500, status: 'error' }, data: null });
    await expect(
      new RajaOngkirClient({ apiKey: 'k', fetch: bad.fetch }).domesticCost({
        origin: '1',
        destination: '2',
        weightGrams: 100,
      }),
    ).rejects.toBeInstanceOf(RajaOngkirError);
    const weird = fakeFetch(200, ok([{ service: 'EZ' }]));
    await expect(
      new RajaOngkirClient({ apiKey: 'k', fetch: weird.fetch }).domesticCost({
        origin: '1',
        destination: '2',
        weightGrams: 100,
      }),
    ).rejects.toBeInstanceOf(RajaOngkirError);
  });

  describe('trackWaybill', () => {
    const manifest = [
      {
        manifest_code: '1',
        manifest_description: 'Paket diterima oleh penerima',
        manifest_date: '2026-12-03',
        manifest_time: '09:26:13',
        city_name: 'JAKARTA',
      },
      {
        manifest_code: '2',
        manifest_description: 'Paket dibawa kurir',
        manifest_date: '2026-12-03',
        manifest_time: '07:10:00',
        city_name: 'JAKARTA',
      },
      {
        manifest_code: '3',
        manifest_description: 'Paket diserahkan ke J&T',
        manifest_date: '2026-12-01',
        manifest_time: '15:00:00',
        city_name: 'TUBAN',
      },
    ];
    const summary = { courier_code: 'jnt', waybill_number: 'JX1234567890', status: 'DELIVERED' };

    it('tracks a waybill with POST and query params', async () => {
      const f = fakeFetch(200, ok({ delivered: false, summary, manifest: [] }));
      await new RajaOngkirClient({ apiKey: 'k9', fetch: f.fetch }).trackWaybill({ awb: 'JX1234567890' });
      const call = f.calls[0];
      expect(call?.url).toBe(
        'https://rajaongkir.komerce.id/api/v1/track/waybill?awb=JX1234567890&courier=jnt',
      );
      expect(call?.init?.method).toBe('POST');
      expect(new Headers(call?.init?.headers).get('key')).toBe('k9');
      expect(call?.init?.body).toBeUndefined();
    });

    it('maps a delivered J&T answer', async () => {
      const f = fakeFetch(
        200,
        ok({
          delivered: true,
          summary,
          delivery_status: {
            status: 'DELIVERED',
            pod_receiver: 'Budi',
            pod_date: '2026-12-03',
            pod_time: '09:26:13',
          },
          manifest,
        }),
      );
      const t = await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).trackWaybill({
        awb: 'JX1234567890',
      });
      expect(t.delivered).toBe(true);
      expect(t.status).toBe('DELIVERED');
      expect(t.deliveredAt?.toISOString()).toBe('2026-12-03T02:26:13.000Z');
      expect(t.events).toEqual([
        { at: '2026-12-03 09:26:13', description: 'Paket diterima oleh penerima', city: 'JAKARTA' },
        { at: '2026-12-03 07:10:00', description: 'Paket dibawa kurir', city: 'JAKARTA' },
        { at: '2026-12-01 15:00:00', description: 'Paket diserahkan ke J&T', city: 'TUBAN' },
      ]);
    });

    it('maps an in-transit answer without delivery_status', async () => {
      const f = fakeFetch(
        200,
        ok({ delivered: false, summary: { ...summary, status: 'ON PROCESS' }, manifest: manifest.slice(2) }),
      );
      const t = await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).trackWaybill({
        awb: 'JX1234567890',
      });
      expect(t).toMatchObject({ delivered: false, status: 'ON PROCESS', deliveredAt: null });
      expect(t.events).toHaveLength(1);
    });

    it('treats an empty pod date or time as not delivered yet', async () => {
      const f = fakeFetch(
        200,
        ok({
          delivered: false,
          summary,
          delivery_status: { status: '', pod_date: '', pod_time: '' },
          manifest: [],
        }),
      );
      const t = await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch }).trackWaybill({ awb: 'X' });
      expect(t.deliveredAt).toBeNull();
    });

    it.each([400, 404, 429])('throws RajaOngkirError with the API status on %i', async (status) => {
      const f = fakeFetch(
        status,
        status === 400 ? {} : { meta: { message: 'nope', code: status, status: 'error' } },
      );
      const err = await new RajaOngkirClient({ apiKey: 'k', fetch: f.fetch })
        .trackWaybill({ awb: 'JX1' })
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RajaOngkirError);
      expect((err as RajaOngkirError).status).toBe(status);
    });
  });
});
