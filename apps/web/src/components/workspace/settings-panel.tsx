'use client';

import { Minus, Plus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Segmented } from '@/components/ui/segmented.tsx';
import { focusRing } from '@/components/ui/tone.ts';
import { cx } from '@/lib/cx.ts';
import type { Vec3 } from '@/lib/model/orient.ts';
import type { Catalog, CatalogPreset } from '@/lib/workspace/api.ts';
import { type Item, MAX_QUANTITY, MAX_SCALE_BP, MIN_SCALE_BP, type Settings } from '@/lib/workspace/items.ts';

export interface SettingsPanelProps {
  item: Item;
  catalog: Catalog;
  onChange: (settings: Settings) => void;
  /** Opens the combined Material & Colour picker dock on the build plate stage. */
  onOpenPicker?: (() => void) | undefined;
  /** Printed size after orientation and scale, when the model is in memory. */
  sizeMm?: Vec3 | undefined;
}

const section = 'border-ink/10 border-b px-5 py-4';
const caption = 'text-[12px] font-semibold leading-4 tracking-[0.06em] text-glacier-ink uppercase';
const field = cx(
  'sq-control h-11 min-w-0 border border-ink/20 bg-raised/70 px-3 font-mono text-[16px] text-ink',
  'transition-[border-color,background-color] duration-(--duration-fast) ease-out hover:border-ink/45 focus-visible:bg-raised',
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
);
const square = cx(
  'sq-control grid size-11 shrink-0 cursor-pointer place-items-center border border-ink/20 bg-raised/55 text-ink',
  'transition-[border-color,background-color] duration-(--duration-fast) ease-out hover:border-ink/45 hover:bg-raised active:scale-[0.97]',
  'disabled:cursor-not-allowed disabled:opacity-45',
  focusRing.glacier,
);

function presetSub(preset: CatalogPreset, presets: readonly CatalogPreset[], format: (n: number) => string) {
  const base = presets.find((p) => p.isDefault)?.infillPercent ?? preset.infillPercent;
  return preset.infillPercent !== base ? `${preset.infillPercent} %` : format(preset.layerHeightMm);
}

/**
 * Compact summary of material & colour (picked on the 3D plate dock) plus preset, scale and
 * quantity of one item on the Glacier Blue panel. Controlled; the workspace decides what
 * re-slices (material, preset, scale) and what only re-prices (colour, quantity). The scale
 * field commits on blur or Enter, so typing "150" does not slice "1" first.
 */
export function SettingsPanel({ item, catalog, onChange, onOpenPicker, sizeMm }: SettingsPanelProps) {
  const t = useTranslations('workspace.settings');
  const format = useFormatter();
  const scaleId = useId();
  const quantityId = useId();
  const material = catalog.materials.find((m) => m.code === item.materialCode) ?? catalog.materials[0];
  const chosenFilament = material?.filaments.find((f) => f.id === item.filamentId);
  const activeFilament = chosenFilament ?? material?.filaments[0];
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
    <div className="border-ink/10 border-t *:last:border-b-0">
      {material && (
        <div className={section}>
          <span className={caption}>{t('materialColor')}</span>
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              {activeFilament && (
                <span
                  aria-hidden="true"
                  data-squircle={7}
                  className={cx(
                    'sq-swatch size-6 shrink-0 border border-ink/20',
                    activeFilament.translucent && 'opacity-60',
                  )}
                  // The plastic's own colour is data (Filament.colorHex), not a UI token.
                  style={{ backgroundColor: activeFilament.colorHex }}
                />
              )}
              <span className="truncate text-[14px] font-semibold text-ink">
                {activeFilament ? `${material.name} · ${activeFilament.colorName}` : material.name}
              </span>
            </div>
            {onOpenPicker && (
              <button
                type="button"
                data-squircle={10}
                onClick={onOpenPicker}
                className={cx(
                  'sq-mark shrink-0 cursor-pointer border border-ink/20 bg-raised/70 px-3 py-1.5 text-[12px] font-semibold text-ink',
                  'transition-[border-color,background-color] duration-(--duration-fast) ease-out hover:border-ink/45 hover:bg-raised active:scale-[0.98]',
                  focusRing.glacier,
                )}
              >
                {t('changeOnPlate')}
              </button>
            )}
          </div>
        </div>
      )}
      <div className={section}>
        <Segmented
          tone="glacier"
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
            {t('scale')} <span className="font-mono normal-case">({t('scaleHint')})</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              id={scaleId}
              type="text"
              data-squircle={12}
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
            <span className="font-mono text-[13px] text-ink">%</span>
          </div>
          <p
            id={`${scaleId}-size`}
            className="font-mono text-[12px] leading-4 whitespace-nowrap text-glacier-ink [word-spacing:-0.3em]"
          >
            {sizeMm ? t('size', { x: mm(sizeMm[0]), y: mm(sizeMm[1]), z: mm(sizeMm[2]) }) : ' '}
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={quantityId} className={caption}>
            {t('quantity')}
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-squircle={12}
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
              data-squircle={12}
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
                'w-16 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none',
              )}
            />
            <button
              type="button"
              data-squircle={12}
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
