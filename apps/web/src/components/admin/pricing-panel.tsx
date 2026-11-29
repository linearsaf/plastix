'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr } from '@/lib/library-format.ts';
import type { Serialized } from '@/lib/serialize.ts';
import type { getShopSettings, listPricing } from '@/lib/server/admin/admin-shop.ts';
import { NumberField, postAdmin, readNumber, TextAreaField } from './admin-fields.tsx';

type Pricing = Serialized<Awaited<ReturnType<typeof listPricing>>>;
type Settings = Serialized<Awaited<ReturnType<typeof getShopSettings>>>;

export interface PricingPanelProps {
  pricing: Pricing;
  settings: Settings;
  canEditPricing: boolean;
  canEditSettings: boolean;
}

/** Fractions in the database, percent on screen: 0.1 ↔ 10. */
const toPct = (f: number) => String(Math.round(f * 10_000) / 100);

const IDR_FIELDS = [
  'machineRatePerHourIdr',
  'postProcessingPerUnitIdr',
  'setupFeePerLineIdr',
  'minLinePriceIdr',
  'roundingStepIdr',
] as const;
const PCT_FIELDS = ['wasteAndRiskPct', 'paymentFeeReservePct'] as const;
const DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      data-squircle={28}
      className="sq-panel flex flex-col gap-5 border border-line bg-raised p-5 sm:p-6"
    >
      <h2 id={id} className="text-[18px] font-extrabold font-stretch-[110%] text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function PricingPanel({ pricing, settings, canEditPricing, canEditSettings }: PricingPanelProps) {
  const t = useTranslations('adminPricing');
  const format = useFormatter();
  const router = useRouter();
  const [busy, setBusy] = useState<'pricing' | 'settings' | null>(null);
  const [message, setMessage] = useState<{ form: 'pricing' | 'settings'; ok: boolean; text: string } | null>(
    null,
  );
  const { current } = pricing;

  const errorText = (reason: string) =>
    t.has(`errors.${reason}`) ? t(`errors.${reason}` as never) : t('errors.generic');

  async function run(form: 'pricing' | 'settings', url: string, body: unknown, method: 'POST' | 'PATCH') {
    setBusy(form);
    setMessage(null);
    const res = await postAdmin(url, body, method);
    setBusy(null);
    setMessage(
      res.ok
        ? { form, ok: true, text: t(`saved.${form}`) }
        : { form, ok: false, text: errorText(res.reason) },
    );
    if (res.ok) router.refresh();
  }

  function savePricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body: Record<string, unknown> = {
      quoteValidityDays: readNumber(form, 'quoteValidityDays'),
      packagingWeightG: readNumber(form, 'packagingWeightG'),
      packagingPaddingMm: readNumber(form, 'packagingPaddingMm'),
      isConfigured: form.get('isConfigured') === 'on',
    };
    for (const k of IDR_FIELDS) body[k] = readNumber(form, k);
    for (const k of PCT_FIELDS) {
      const v = readNumber(form, k);
      body[k] = v === undefined ? undefined : Math.round(v * 100) / 10_000;
    }
    void run('pricing', '/api/admin/pricing', body, 'POST');
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const lines = (name: string) =>
      String(form.get(name) ?? '')
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    const cap = readNumber(form, 'dailyOrderCap');
    void run(
      'settings',
      '/api/admin/settings',
      {
        printHoursPerDay: readNumber(form, 'printHoursPerDay'),
        workDays: DAYS.filter((d) => form.get(`day-${d}`) === 'on'),
        holidays: lines('holidays'),
        dailyOrderCap: cap === undefined ? null : cap,
        softLaunch: form.get('softLaunch') === 'on',
        checkoutAllowlist: lines('allowlist'),
      },
      'PATCH',
    );
  }

  const feedback = (form: 'pricing' | 'settings') =>
    message?.form === form ? (
      <p
        role={message.ok ? 'status' : 'alert'}
        className={cx('text-[14px] font-medium', message.ok ? 'text-ok-ink' : 'text-fail')}
      >
        {message.text}
      </p>
    ) : null;

  return (
    <>
      <p
        data-squircle={14}
        className={cx(
          'sq-tile flex items-start gap-3 border p-4 text-[14px] font-medium',
          current.isConfigured ? 'border-ok/30 bg-ok/5 text-ok-ink' : 'border-fail/30 bg-fail/5 text-fail',
        )}
      >
        {current.isConfigured ? (
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        )}
        {current.isConfigured ? t('configured') : t('provisional')}
      </p>

      <Panel id="pricing-title" title={t('pricingTitle')}>
        <form onSubmit={savePricing} className="flex flex-col gap-5">
          <fieldset disabled={!canEditPricing} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">{t('pricingTitle')}</legend>
            {PCT_FIELDS.map((k) => (
              <NumberField
                key={k}
                id={k}
                name={k}
                label={t(`fields.${k}`)}
                hint={t(`hints.${k}`)}
                unit="%"
                decimal
                required
                defaultValue={toPct(current[k])}
              />
            ))}
            {IDR_FIELDS.map((k) => (
              <NumberField
                key={k}
                id={k}
                name={k}
                label={t(`fields.${k}`)}
                unit="Rp"
                required
                defaultValue={String(current[k])}
              />
            ))}
            <NumberField
              id="quoteValidityDays"
              name="quoteValidityDays"
              label={t('fields.quoteValidityDays')}
              unit={t('units.days')}
              required
              defaultValue={String(current.quoteValidityDays)}
            />
            <NumberField
              id="packagingWeightG"
              name="packagingWeightG"
              label={t('fields.packagingWeightG')}
              unit="g"
              required
              defaultValue={String(current.packagingWeightG)}
            />
            <NumberField
              id="packagingPaddingMm"
              name="packagingPaddingMm"
              label={t('fields.packagingPaddingMm')}
              unit="mm"
              required
              defaultValue={String(current.packagingPaddingMm)}
            />
            <label className="flex items-start gap-3 self-end py-2 text-[14.5px] text-ink sm:col-span-2">
              <input
                type="checkbox"
                name="isConfigured"
                defaultChecked={current.isConfigured}
                className="mt-0.5 size-5 shrink-0 accent-ink"
              />
              {t('fields.isConfigured')}
            </label>
          </fieldset>
          {feedback('pricing')}
          {canEditPricing && (
            <Button
              variant="primary"
              size="lg"
              type="submit"
              loading={busy === 'pricing'}
              className="w-full sm:w-fit"
            >
              {t('savePricing')}
            </Button>
          )}
        </form>

        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="text-[14px] font-semibold text-ink-soft">{t('history')}</h3>
          <ul className="flex flex-col divide-y divide-line text-[13px]">
            {pricing.history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="font-mono text-ink">
                  {format.dateTime(new Date(h.effectiveFrom), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Jakarta',
                  })}
                </span>
                <span className="font-mono text-ink-soft">
                  {t('historyLine', {
                    machine: formatIdr(h.machineRatePerHourIdr),
                    min: formatIdr(h.minLinePriceIdr),
                    waste: toPct(h.wasteAndRiskPct),
                  })}
                </span>
                <span className="text-ink-soft">
                  {h.isConfigured ? t('historyActive') : t('historyDraft')}
                  {h.createdByName ? ` · ${h.createdByName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel id="settings-title" title={t('settingsTitle')}>
        <form onSubmit={saveSettings} className="flex flex-col gap-5">
          <fieldset disabled={!canEditSettings} className="flex flex-col gap-5">
            <legend className="sr-only">{t('settingsTitle')}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="printHoursPerDay"
                name="printHoursPerDay"
                label={t('fields.printHoursPerDay')}
                unit={t('units.hours')}
                decimal
                required
                defaultValue={String(settings.printHoursPerDay)}
              />
              <NumberField
                id="dailyOrderCap"
                name="dailyOrderCap"
                label={t('fields.dailyOrderCap')}
                hint={t('hints.dailyOrderCap')}
                unit={t('units.orders')}
                defaultValue={settings.dailyOrderCap === null ? '' : String(settings.dailyOrderCap)}
              />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[14px] font-medium text-ink">{t('fields.workDays')}</legend>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => (
                  <label
                    key={d}
                    data-squircle={12}
                    className="sq-control flex h-11 min-w-14 cursor-pointer items-center justify-center gap-2 border border-line bg-paper px-3 text-[14px] text-ink has-checked:border-ink has-checked:bg-ink has-checked:text-raised"
                  >
                    <input
                      type="checkbox"
                      name={`day-${d}`}
                      defaultChecked={settings.workDays.includes(d)}
                      className="sr-only"
                    />
                    {t(`days.${d}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <TextAreaField
              id="holidays"
              name="holidays"
              label={t('fields.holidays')}
              placeholder="2026-12-25"
              defaultValue={settings.holidays.join('\n')}
            />
            <label className="flex items-start gap-3 text-[14.5px] text-ink">
              <input
                type="checkbox"
                name="softLaunch"
                defaultChecked={settings.softLaunch}
                className="mt-0.5 size-5 shrink-0 accent-ink"
              />
              <span className="flex flex-col gap-0.5">
                {t('fields.softLaunch')}
                <span className="text-[13px] text-ink-soft">{t('hints.softLaunch')}</span>
              </span>
            </label>
            <TextAreaField
              id="allowlist"
              name="allowlist"
              label={t('fields.checkoutAllowlist', { count: settings.checkoutAllowlist.length })}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={settings.checkoutAllowlist.join('\n')}
            />
          </fieldset>
          {feedback('settings')}
          {canEditSettings && (
            <Button
              variant="primary"
              size="lg"
              type="submit"
              loading={busy === 'settings'}
              className="w-full sm:w-fit"
            >
              {t('saveSettings')}
            </Button>
          )}
        </form>
      </Panel>
    </>
  );
}
