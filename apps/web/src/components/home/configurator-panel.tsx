'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import { CellGrid } from '@/components/ui/cell-grid.tsx';
import { Figure } from '@/components/ui/figure.tsx';
import { Segmented } from '@/components/ui/segmented.tsx';
import { SwatchGroup } from '@/components/ui/swatch-group.tsx';
import type { TileColor } from '@/components/ui/tile.tsx';
import { cx } from '@/lib/cx.ts';
import {
  DEMO_MATERIALS,
  DEMO_PRESETS,
  type DemoMaterial,
  type DemoPreset,
  demoQuote,
} from '@/lib/demo-quote.ts';

/** A model the visitor put on the plate. Its numbers wait for a real slice (M4/M6). */
export interface UserModel {
  name: string;
  sizeMm: [number, number, number];
}

export const MATERIAL_COLOR: Record<DemoMaterial, TileColor> = {
  pla: 'forest',
  petg: 'paper',
  abs: 'plum',
  tpu: 'coral',
};

/** Prices are in rupiah, so they read the Indonesian way in every locale. */
const rupiah = new Intl.NumberFormat('id-ID');

export interface ConfiguratorPanelProps {
  material: DemoMaterial;
  preset: DemoPreset;
  onMaterialChange: (material: DemoMaterial) => void;
  onPresetChange: (preset: DemoPreset) => void;
  /** Opens the workbench's file picker. */
  onChooseFile: () => void;
  /** When set, the sample numbers give way to dashes until slicing is connected. */
  userModel?: UserModel | undefined;
  className?: string;
}

/**
 * The forest configurator: material swatches, quality presets, the weight · time · price cells,
 * the cobalt slicing bar and "Pilih file". Controlled: `HomeWorkbench` owns the state.
 */
export function ConfiguratorPanel({
  material,
  preset,
  onMaterialChange,
  onPresetChange,
  onChooseFile,
  userModel,
  className,
}: ConfiguratorPanelProps) {
  const t = useTranslations('home.panel');
  const format = useFormatter();
  const quote = demoQuote(material, preset);
  const pending = userModel !== undefined;
  const hours = Math.floor(quote.timeMin / 60);
  const minutes = quote.timeMin % 60;
  const price = rupiah.format(quote.priceIdr);

  const materials = DEMO_MATERIALS.map((id) => ({
    id,
    label: t(`materials.${id}`),
    color: MATERIAL_COLOR[id],
  }));
  const presets = DEMO_PRESETS.map((id) => ({
    id,
    label: t(`presets.${id}.label`),
    sub: t(`presets.${id}.sub`),
  }));

  const noValue = (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('noValue')}</span>
    </>
  );

  return (
    <section aria-label={t('label')} className={cx('@container min-w-0 bg-forest text-paper', className)}>
      <div className="border-paper/16 border-b px-[18px] py-3.5">
        <SwatchGroup
          tone="dark"
          label={t('material')}
          options={materials}
          value={material}
          onChange={onMaterialChange}
        />
      </div>
      <div className="border-paper/16 border-b px-[18px] py-3.5">
        <Segmented
          tone="dark"
          label={t('quality')}
          options={presets}
          value={preset}
          onChange={onPresetChange}
        />
      </div>

      <CellGrid tone="dark" framed={false} cols={2} className="@md:grid-cols-[1fr_1fr_1.4fr]">
        {pending ? (
          <Figure tone="dark" label={t('weight')} value={noValue} />
        ) : (
          <Figure tone="dark" label={t('weight')} value={format.number(quote.weightG)} unit="g" />
        )}
        <Figure tone="dark" label={t('time')} value={pending ? noValue : t('duration', { hours, minutes })} />
        <Figure
          tone="dark"
          emphasis
          label={t('price')}
          value={pending ? noValue : `Rp ${price}`}
          className="col-span-2 @md:col-span-1"
        />
      </CellGrid>
      {/*
        One polite announcement per change instead of three cells each speaking, with units in
        words. Empty while the visitor's own model waits for slicing: its visible note says why.
      */}
      <output aria-live="polite" className="sr-only">
        {pending ? '' : t('quoteStatus', { weight: quote.weightG, hours, minutes, price })}
      </output>

      <div
        role="progressbar"
        aria-label={t('progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pending ? 0 : 100}
        className="h-1 bg-paper/16"
      >
        <div className={cx('h-full bg-cobalt', pending ? 'w-0' : 'w-full')} />
      </div>

      <div className="flex items-center justify-between gap-4 px-[18px] py-3.5">
        <div className="min-w-0 text-[12.5px] leading-[1.45] text-on-dark-soft">
          {userModel ? (
            <>
              <p className="truncate font-mono text-[12px] text-paper">{userModel.name}</p>
              <p className="font-mono text-[12px]">
                {t('modelSize', {
                  x: format.number(userModel.sizeMm[0], { maximumFractionDigits: 1 }),
                  y: format.number(userModel.sizeMm[1], { maximumFractionDigits: 1 }),
                  z: format.number(userModel.sizeMm[2], { maximumFractionDigits: 1 }),
                })}
              </p>
              <p className="mt-1">{t('pendingSlicing')}</p>
            </>
          ) : (
            <p>
              <span className="font-semibold text-paper">{t('sample')}</span>
              {' · '}
              {t.rich('sampleStats', {
                num: (chunks) => <span className="font-mono text-[12px]">{chunks}</span>,
              })}
            </p>
          )}
        </div>
        <Button variant="primary" tone="dark" size="lg" onClick={onChooseFile}>
          {t('chooseFile')}
        </Button>
      </div>
    </section>
  );
}
