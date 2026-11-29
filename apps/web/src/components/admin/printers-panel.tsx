'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Segmented } from '@/components/ui/segmented.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import type { Serialized } from '@/lib/serialize.ts';
import type { listPrinters } from '@/lib/server/admin/admin-shop.ts';
import { postAdmin } from './admin-fields.tsx';

type Printer = Serialized<Awaited<ReturnType<typeof listPrinters>>[number]>;
type Status = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';

const CUSTOMER_NOZZLE_MM = 0.4;

export function PrintersPanel({ printers }: { printers: Printer[] }) {
  const t = useTranslations('adminPrinters');
  const format = useFormatter();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    const res = await postAdmin(url, body, 'PATCH');
    setBusy(false);
    if (!res.ok)
      setError(t.has(`errors.${res.reason}`) ? t(`errors.${res.reason}` as never) : t('errors.generic'));
    else router.refresh();
  }

  const mm = (n: number) => format.number(n, { minimumFractionDigits: 1 });

  return (
    <>
      {error && (
        <p role="alert" className="text-[14px] font-medium text-fail">
          {error}
        </p>
      )}
      {printers.map((p) => (
        <section
          key={p.id}
          aria-labelledby={`printer-${p.id}`}
          data-squircle={28}
          className="sq-panel flex flex-col gap-5 border border-line bg-raised p-5 sm:p-6"
          aria-busy={busy || undefined}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`printer-${p.id}`} className="text-[18px] font-extrabold font-stretch-[110%] text-ink">
              {p.name}
            </h2>
            <span className="font-mono text-[13px] text-ink-soft">{p.model}</span>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [t('buildVolume'), `${p.buildXMm} × ${p.buildYMm} × ${p.buildZMm} mm`],
              [t('margin'), `${p.safetyMarginMm} mm`],
              [t('enclosure'), p.hasEnclosure ? t('yes') : t('no')],
              [t('timeFactor'), format.number(p.timeCorrectionFactor, { maximumFractionDigits: 3 })],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col gap-0.5">
                <dt className="text-[12px] font-semibold text-ink-soft">{label}</dt>
                <dd className="font-mono text-[14px] text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[13px] text-ink-soft">{t('timeFactorHint')}</p>

          <Segmented<Status>
            label={t('status')}
            options={(['ACTIVE', 'MAINTENANCE', 'INACTIVE'] as const).map((s) => ({
              id: s,
              label: t(`statuses.${s}`),
            }))}
            value={p.status}
            onChange={(status) => void save(`/api/admin/printers/${p.id}`, { status })}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-[14px] font-semibold text-ink">{t('nozzles')}</legend>
            <ul className="grid gap-2 sm:grid-cols-2">
              {p.nozzles.map((n) => {
                const locked = n.diameterMm === CUSTOMER_NOZZLE_MM;
                const id = `nozzle-${n.id}`;
                return (
                  <li
                    key={n.id}
                    data-squircle={12}
                    className="sq-control flex min-h-12 items-center justify-between gap-3 border border-line bg-paper px-3"
                  >
                    <label htmlFor={id} className="flex flex-col py-2">
                      <span className="font-mono text-[14px] font-semibold text-ink">
                        ⌀{mm(n.diameterMm)} mm
                      </span>
                      {locked && <span className="text-[12px] text-ink-soft">{t('customerNozzle')}</span>}
                    </label>
                    <input
                      id={id}
                      type="checkbox"
                      role="switch"
                      aria-checked={n.isActive}
                      checked={n.isActive}
                      disabled={locked || busy}
                      onChange={(e) =>
                        void save(`/api/admin/nozzles/${n.id}`, { isActive: e.currentTarget.checked })
                      }
                      className="size-5 shrink-0 accent-ink"
                    />
                  </li>
                );
              })}
            </ul>
          </fieldset>
        </section>
      ))}
    </>
  );
}
