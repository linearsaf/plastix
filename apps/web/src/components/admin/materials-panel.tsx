'use client';

import { AlertTriangle, Pencil, Plus, Scale } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { TextField } from '@/components/ui/text-field.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr } from '@/lib/library-format.ts';
import type { Serialized } from '@/lib/serialize.ts';
import type { MaterialList } from '@/lib/server/admin/admin-shop.ts';
import { NumberField, postAdmin, readNumber } from './admin-fields.tsx';
import { AdminSheet } from './admin-sheet.tsx';

type Material = Serialized<MaterialList>[number];
type Filament = Material['filaments'][number];
type Sheet =
  | { kind: 'stock'; filament: Filament }
  | { kind: 'edit'; filament: Filament }
  | { kind: 'create'; material: Material };

export interface MaterialsPanelProps {
  materials: Serialized<MaterialList>;
  /** Owner: colours, prices and offering; operators only book stock in. */
  canEdit: boolean;
}

const FINISHES = ['matte', 'silk', 'metallic'] as const;

export function MaterialsPanel({ materials, canEdit }: MaterialsPanelProps) {
  const t = useTranslations('adminMaterials');
  const format = useFormatter();
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const g = (n: number) => `${format.number(n)} g`;
  const errorText = (reason: string) =>
    t.has(`errors.${reason}`) ? t(`errors.${reason}` as never) : t('errors.generic');

  async function run(url: string, body: unknown, method: 'POST' | 'PATCH') {
    setBusy(true);
    setError(null);
    const res = await postAdmin(url, body, method);
    setBusy(false);
    if (!res.ok) {
      setError(errorText(res.reason));
      return;
    }
    setSheet(null);
    router.refresh();
  }

  function open(next: Sheet) {
    setError(null);
    setDirection('in');
    setSheet(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sheet) return;
    const form = new FormData(event.currentTarget);
    if (sheet.kind === 'stock') {
      const grams = Math.round(readNumber(form, 'grams') ?? 0);
      void run(
        `/api/admin/filaments/${sheet.filament.id}/stock`,
        { deltaGrams: direction === 'in' ? grams : -grams, reason: String(form.get('reason') ?? '') },
        'POST',
      );
      return;
    }
    const fields = {
      brand: String(form.get('brand') ?? ''),
      colorName: String(form.get('colorName') ?? ''),
      colorHex: String(form.get('colorHex') ?? ''),
      finish: String(form.get('finish') ?? 'matte'),
      translucent: form.get('translucent') === 'on',
      pricePerKgIdr: readNumber(form, 'pricePerKg') ?? 0,
      densityGCm3: readNumber(form, 'density') ?? 0,
      minThresholdGrams: readNumber(form, 'threshold') ?? 0,
    };
    if (sheet.kind === 'create')
      void run('/api/admin/filaments', { materialId: sheet.material.id, ...fields }, 'POST');
    else void run(`/api/admin/filaments/${sheet.filament.id}`, fields, 'PATCH');
  }

  const editing = sheet?.kind === 'edit' ? sheet.filament : null;

  return (
    <>
      {error && !sheet && (
        <p role="alert" className="text-[14px] font-medium text-fail">
          {error}
        </p>
      )}

      {materials.map((m) => (
        <section key={m.id} aria-labelledby={`mat-${m.id}`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id={`mat-${m.id}`} className="text-[18px] font-extrabold font-stretch-[110%] text-ink">
              {m.code} <span className="font-normal text-ink-soft">· {m.name}</span>
            </h2>
            {canEdit && (
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-[14px] text-ink">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-checked={m.isActive}
                    checked={m.isActive}
                    disabled={busy}
                    onChange={(e) =>
                      void run(`/api/admin/materials/${m.id}`, { isActive: e.currentTarget.checked }, 'PATCH')
                    }
                    className="size-5 accent-ink"
                  />
                  {t('offered')}
                </label>
                <Button variant="secondary" onClick={() => open({ kind: 'create', material: m })}>
                  <Plus aria-hidden="true" />
                  {t('newColour')}
                </Button>
              </div>
            )}
          </div>

          <ul
            data-squircle={14}
            className={cx(
              'sq-tile flex flex-col divide-y divide-line overflow-hidden border border-line bg-raised',
              !m.isActive && 'opacity-70',
            )}
          >
            {m.filaments.length === 0 && (
              <li className="px-4 py-4 text-[14px] text-ink-soft">{t('noColours')}</li>
            )}
            {m.filaments.map((f) => (
              <li
                key={f.id}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3 lg:grid-cols-[auto_minmax(0,1.2fr)_repeat(3,minmax(0,1fr))_auto]"
              >
                <span
                  data-squircle={7}
                  className="sq-swatch size-8 border border-ink/10"
                  style={{ backgroundColor: f.colorHex }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-ink">
                    {f.colorName}
                    {!f.isActive && (
                      <span className="ml-2 text-[12px] font-medium text-ink-soft">{t('hidden')}</span>
                    )}
                  </p>
                  <p className="truncate text-[12.5px] text-ink-soft">
                    {f.brand} · {t(`finishes.${f.finish}`)} · Rp {formatIdr(f.pricePerKgIdr)}/kg
                  </p>
                </div>
                <div className="flex flex-col items-end lg:items-start">
                  <span
                    className={cx(
                      'inline-flex items-center gap-1.5 font-mono text-[14px] font-semibold',
                      f.availableGrams <= 0 ? 'text-fail' : f.critical ? 'text-fail' : 'text-ink',
                    )}
                  >
                    {f.critical && <AlertTriangle className="size-4" aria-hidden="true" />}
                    {g(f.availableGrams)}
                  </span>
                  <span className="text-[12px] text-ink-soft">
                    {f.availableGrams <= 0 ? t('soldOut') : f.critical ? t('critical') : t('available')}
                  </span>
                </div>
                <dl className="col-span-3 grid grid-cols-3 gap-2 font-mono text-[12.5px] text-ink-soft lg:col-span-2">
                  <div>
                    <dt className="font-sans text-[11.5px]">{t('stock')}</dt>
                    <dd className="text-ink">{g(f.stockGrams)}</dd>
                  </div>
                  <div>
                    <dt className="font-sans text-[11.5px]">{t('reserved')}</dt>
                    <dd className="text-ink">{g(f.reservedGrams)}</dd>
                  </div>
                  <div>
                    <dt className="font-sans text-[11.5px]">{t('threshold')}</dt>
                    <dd className="text-ink">{g(f.minThresholdGrams)}</dd>
                  </div>
                </dl>
                <div className="col-span-3 flex gap-2 lg:col-span-1 lg:justify-end">
                  <Button
                    variant="secondary"
                    className="h-11"
                    onClick={() => open({ kind: 'stock', filament: f })}
                  >
                    <Scale aria-hidden="true" />
                    {t('adjust')}
                  </Button>
                  {canEdit && (
                    <Button
                      variant="ghost"
                      className="h-11"
                      aria-label={t('editColour', { colour: f.colorName })}
                      onClick={() => open({ kind: 'edit', filament: f })}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <AdminSheet
        open={sheet !== null}
        title={
          sheet?.kind === 'stock'
            ? t('stockSheet.title')
            : sheet?.kind === 'create'
              ? t('colourSheet.createTitle', { material: sheet.material.code })
              : t('colourSheet.editTitle')
        }
        subtitle={sheet?.kind === 'stock' || sheet?.kind === 'edit' ? sheet.filament.colorName : ''}
        onClose={() => setSheet(null)}
      >
        {sheet && (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {sheet.kind === 'stock' ? (
              <>
                <p className="text-[14px] text-ink-soft">
                  {t('stockSheet.current', {
                    stock: g(sheet.filament.stockGrams),
                    reserved: g(sheet.filament.reservedGrams),
                  })}
                </p>
                <fieldset className="flex gap-2">
                  <legend className="sr-only">{t('stockSheet.direction')}</legend>
                  {(['in', 'out'] as const).map((d) => (
                    <label
                      key={d}
                      data-squircle={12}
                      className={cx(
                        'sq-control flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 border text-[14px] font-semibold',
                        direction === d
                          ? 'border-ink bg-ink text-raised'
                          : 'border-line bg-raised text-ink-soft',
                      )}
                    >
                      <input
                        type="radio"
                        name="direction"
                        value={d}
                        checked={direction === d}
                        onChange={() => setDirection(d)}
                        className="sr-only"
                      />
                      {t(`stockSheet.${d}`)}
                    </label>
                  ))}
                </fieldset>
                <NumberField
                  id="grams"
                  name="grams"
                  label={t('stockSheet.grams')}
                  unit="g"
                  required
                  autoFocus
                />
                <TextField
                  id="reason"
                  name="reason"
                  label={t('stockSheet.reason')}
                  hint={t('stockSheet.reasonHint')}
                  required
                  maxLength={300}
                />
              </>
            ) : (
              <>
                <TextField
                  id="colorName"
                  name="colorName"
                  label={t('colourSheet.colorName')}
                  required
                  maxLength={60}
                  defaultValue={editing?.colorName ?? ''}
                />
                <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                  <TextField
                    id="brand"
                    name="brand"
                    label={t('colourSheet.brand')}
                    required
                    maxLength={60}
                    defaultValue={editing?.brand ?? 'Bambu Lab'}
                  />
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="colorHex" className="text-[14px] font-medium text-ink">
                      {t('colourSheet.colorHex')}
                    </label>
                    <input
                      id="colorHex"
                      name="colorHex"
                      type="color"
                      defaultValue={editing?.colorHex}
                      data-squircle={12}
                      className="sq-control h-12 w-16 cursor-pointer border border-line bg-raised p-1"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="finish" className="text-[14px] font-medium text-ink">
                    {t('colourSheet.finish')}
                  </label>
                  <select
                    id="finish"
                    name="finish"
                    defaultValue={editing?.finish ?? 'matte'}
                    data-squircle={12}
                    className="sq-control h-12 border border-line bg-raised px-3 text-base text-ink"
                  >
                    {FINISHES.map((f) => (
                      <option key={f} value={f}>
                        {t(`finishes.${f}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-3 text-[14.5px] text-ink">
                  <input
                    type="checkbox"
                    name="translucent"
                    defaultChecked={editing?.translucent ?? false}
                    className="size-5 accent-ink"
                  />
                  {t('colourSheet.translucent')}
                </label>
                <NumberField
                  id="pricePerKg"
                  name="pricePerKg"
                  label={t('colourSheet.pricePerKg')}
                  unit="Rp"
                  required
                  defaultValue={editing ? String(editing.pricePerKgIdr) : ''}
                />
                <div className="grid grid-cols-2 gap-3">
                  <NumberField
                    id="density"
                    name="density"
                    label={t('colourSheet.density')}
                    unit="g/cm³"
                    decimal
                    required
                    defaultValue={editing ? String(editing.densityGCm3) : '1.24'}
                  />
                  <NumberField
                    id="threshold"
                    name="threshold"
                    label={t('colourSheet.threshold')}
                    unit="g"
                    required
                    defaultValue={editing ? String(editing.minThresholdGrams) : '200'}
                  />
                </div>
                {sheet.kind === 'create' && (
                  <p className="text-[13px] text-ink-soft">{t('colourSheet.startsEmpty')}</p>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="text-[14px] font-medium text-fail">
                {error}
              </p>
            )}
            <Button variant="primary" size="lg" type="submit" loading={busy} className="w-full">
              {sheet.kind === 'stock' ? t('stockSheet.confirm') : t('colourSheet.confirm')}
            </Button>
          </form>
        )}
      </AdminSheet>
    </>
  );
}
