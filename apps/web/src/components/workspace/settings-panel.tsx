'use client';

import { Minus, Plus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Segmented } from '@/components/ui/segmented.tsx';
import { focusRing } from '@/components/ui/tone.ts';
import { useRovingRadio } from '@/components/ui/use-roving-radio.ts';
import { cx } from '@/lib/cx.ts';
import type { Vec3 } from '@/lib/model/orient.ts';
import type { Catalog, CatalogFilament, CatalogPreset } from '@/lib/workspace/api.ts';
import { type Item, MAX_QUANTITY, MAX_SCALE_BP, MIN_SCALE_BP, type Settings } from '@/lib/workspace/items.ts';

export interface SettingsPanelProps {
  item: Item;
  catalog: Catalog;
  onChange: (settings: Settings) => void;
  /** Printed size after orientation and scale, when the model is in memory. */
  sizeMm?: Vec3 | undefined;
}

const section = 'border-paper/16 border-b px-[18px] py-3.5';
const caption = 'text-[12px] font-medium leading-4 text-on-dark-soft';
const field = cx(
  'h-11 min-w-0 border border-paper/40 bg-transparent px-3 font-mono text-[16px] text-paper',
  'transition-[border-color] duration-(--duration-fast) ease-out hover:border-paper',
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-chartreuse',
);
const square = cx(
  'grid size-11 shrink-0 cursor-pointer place-items-center border border-paper/40 text-paper',
  'transition-[border-color,background-color] duration-(--duration-fast) ease-out hover:border-paper hover:bg-paper/8 active:scale-[0.97]',
  'disabled:cursor-not-allowed disabled:opacity-45',
  focusRing.dark,
);

function presetSub(preset: CatalogPreset, presets: readonly CatalogPreset[], format: (n: number) => string) {
  const base = presets.find((p) => p.isDefault)?.infillPercent ?? preset.infillPercent;
  return preset.infillPercent !== base ? `${preset.infillPercent} %` : format(preset.layerHeightMm);
}

/** Filament colours as data swatches (3 px corners, like the slicer's colour chips). */
function ColorPicker({
  filaments,
  value,
  onChange,
}: {
  filaments: readonly CatalogFilament[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  const t = useTranslations('workspace.settings');
  const labelId = useId();
  const ids = filaments.map((f) => f.id);
  const { itemProps } = useRovingRadio(ids, value ?? '', onChange);
  const chosen = filaments.find((f) => f.id === value);
  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className={caption}>
        {chosen ? t('colorName', { name: chosen.colorName }) : t('color')}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {filaments.map((filament) => {
          const on = filament.id === value;
          return (
            <button
              key={filament.id}
              type="button"
              {...itemProps(filament.id)}
              aria-label={filament.colorName}
              title={filament.colorName}
              className={cx(
                'grid size-11 cursor-pointer place-items-center border transition-[border-color,box-shadow] duration-(--duration-fast) ease-out',
                on
                  ? 'border-chartreuse inset-ring-1 inset-ring-chartreuse'
                  : 'border-transparent hover:border-paper/70',
                focusRing.dark,
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  'block h-[26px] w-8 rounded-[3px] border border-paper/30',
                  filament.translucent && 'opacity-60',
                )}
                // The plastic's own colour is data (Filament.colorHex), not a UI token.
                style={{ backgroundColor: filament.colorHex }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Material, colour, preset, scale and quantity of one item, on the cobalt panel. Controlled; the
 * workspace decides what re-slices (material, preset, scale) and what only re-prices (colour,
 * quantity). The scale field commits on blur or Enter, so typing "150" does not slice "1" first.
 */
export function SettingsPanel({ item, catalog, onChange, sizeMm }: SettingsPanelProps) {
  const t = useTranslations('workspace.settings');
  const format = useFormatter();
  const scaleId = useId();
  const quantityId = useId();
  const material = catalog.materials.find((m) => m.code === item.materialCode) ?? catalog.materials[0];
  const [scaleText, setScaleText] = useState(() => String(item.scaleBp / 100));
  useEffect(
    () => setScaleText(format.number(item.scaleBp / 100, { maximumFractionDigits: 2, useGrouping: false })),
    [item.scaleBp, format],
  );

  function commitScale() {
    const value = Number(scaleText.replace(',', '.'));
    if (Number.isFinite(value) && value > 0) onChange({ scaleBp: Math.round(value * 100) });
    else setScaleText(format.number(item.scaleBp / 100, { maximumFractionDigits: 2, useGrouping: false }));
  }

  const mm = (n: number) => format.number(n, { maximumFractionDigits: 1 });
  const layer = (n: number) => format.number(n, { minimumFractionDigits: 2 });

  return (
    <div className="border-paper/16 border-t *:last:border-b-0">
      <div className={section}>
        <Segmented
          tone="dark"
          label={t('material')}
          options={catalog.materials.map((m) => ({ id: m.code, label: m.name }))}
          value={item.materialCode}
          onChange={(materialCode) => onChange({ materialCode })}
        />
      </div>
      {material && material.filaments.length > 0 && (
        <div className={section}>
          <ColorPicker
            filaments={material.filaments}
            value={item.filamentId}
            onChange={(filamentId) => onChange({ filamentId })}
          />
          <p className="mt-2 text-[12.5px] leading-[1.45] text-pretty">
            {item.filamentId ? t('colorChosen') : t('colorDefault', { material: material.name })}
          </p>
          {item.source?.painted && <p className="mt-1 text-[12.5px] leading-[1.45]">{t('painted')}</p>}
        </div>
      )}
      <div className={section}>
        <Segmented
          tone="dark"
          label={t('preset')}
          options={catalog.presets.map((p) => ({
            id: p.code,
            label: p.name,
            sub: presetSub(p, catalog.presets, layer),
          }))}
          value={item.presetCode}
          onChange={(presetCode) => onChange({ presetCode })}
        />
      </div>
      <div className={cx(section, 'grid grid-cols-2 gap-x-4 gap-y-2')}>
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={scaleId} className={caption}>
            {t('scale')} <span className="font-mono">({t('scaleHint')})</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              id={scaleId}
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              value={scaleText}
              onChange={(event) => setScaleText(event.target.value)}
              onBlur={commitScale}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitScale();
              }}
              aria-describedby={`${scaleId}-size`}
              data-min={MIN_SCALE_BP / 100}
              data-max={MAX_SCALE_BP / 100}
              className={cx(field, 'w-full max-w-28')}
            />
            <span className="font-mono text-[13px]">%</span>
          </div>
          <p
            id={`${scaleId}-size`}
            className="font-mono text-[12px] leading-4 whitespace-nowrap [word-spacing:-0.3em]"
          >
            {sizeMm ? t('size', { x: mm(sizeMm[0]), y: mm(sizeMm[1]), z: mm(sizeMm[2]) }) : ' '}
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={quantityId} className={caption}>
            {t('quantity')}
          </label>
          <div className="flex items-center">
            <button
              type="button"
              aria-label={t('decrease')}
              className={square}
              disabled={item.quantity <= 1}
              onClick={() => onChange({ quantity: item.quantity - 1 })}
            >
              <Minus aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </button>
            <input
              id={quantityId}
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_QUANTITY}
              value={item.quantity}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value) && value >= 1) onChange({ quantity: value });
              }}
              className={cx(
                field,
                '-mx-px w-16 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none',
              )}
            />
            <button
              type="button"
              aria-label={t('increase')}
              className={square}
              disabled={item.quantity >= MAX_QUANTITY}
              onClick={() => onChange({ quantity: item.quantity + 1 })}
            >
              <Plus aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
