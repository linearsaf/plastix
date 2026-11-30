'use client';

import { ArrowRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { MouseEvent } from 'react';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { CellGrid } from '@/components/ui/cell-grid.tsx';
import { Figure } from '@/components/ui/figure.tsx';
import { Segmented } from '@/components/ui/segmented.tsx';
import { Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import {
  DEMO_MATERIALS,
  DEMO_PRESETS,
  type DemoMaterial,
  type DemoPreset,
  demoQuote,
} from '@/lib/demo-quote.ts';
import { FEATURED_SECTION_ID } from '@/lib/home-anchors.ts';
import { isMulticolor, shownSlots, slotColor } from '@/lib/model-colors.ts';
import { MM_FORMAT, type ModelLoading } from '@/lib/model-state.ts';
import { MOMENT_HOLD_MS, MOMENT_MS, momentAt } from '@/lib/stage-motion.ts';
import { useMomentClock, useReducedMotion } from '@/lib/use-motion.ts';

/** A model the visitor put on the plate. Its numbers wait for a real slice (M4/M6). */
export interface UserModel {
  name: string;
  sizeMm: [number, number, number];
}

/** Prices are in rupiah, so they read the Indonesian way in every locale. */
const rupiah = new Intl.NumberFormat('id-ID');

/** After the moment's hold, the full bar fades out before it clears for slicing. */
const CLEAR_MS = 260;

type Bar = { value: number; label: 'progress' | 'readProgress'; motion: 'eased' | 'driven' | 'fade' };

/**
 * The Print Ready bar: the sample's finished slice; a file's reading progress; then, as the model
 * lands, one run to full in step with the counting numbers (continuing from wherever reading left
 * it), a short hold, a fade, and empty again: the visitor's slice has not happened.
 */
function progressBar(
  pending: boolean,
  loading: ModelLoading | undefined,
  elapsed: number,
  runFrom: number,
): Bar {
  if (loading) return { value: loading.progress, label: 'readProgress', motion: 'eased' };
  if (!pending) return { value: 1, label: 'progress', motion: 'driven' };
  if (elapsed < MOMENT_MS + MOMENT_HOLD_MS) {
    const { run } = momentAt(elapsed, false);
    return { value: runFrom + (1 - runFrom) * run, label: 'readProgress', motion: 'driven' };
  }
  if (elapsed < MOMENT_MS + MOMENT_HOLD_MS + CLEAR_MS) return { value: 1, label: 'progress', motion: 'fade' };
  return { value: 0, label: 'progress', motion: 'driven' };
}

export interface ConfiguratorPanelProps {
  material: DemoMaterial;
  preset: DemoPreset;
  onMaterialChange: (material: DemoMaterial) => void;
  onPresetChange: (preset: DemoPreset) => void;
  /** Opens the workbench's file picker. */
  onChooseFile: () => void;
  /** Colour id per AMS slot, for the one-line colour readout (colours themselves are picked on the plate). */
  slots?: readonly string[];
  /** The slot a single-colour material prints in (the model's most detailed one). */
  primary?: number;
  /** When set, the sample numbers give way to dashes until slicing is connected. */
  userModel?: UserModel | undefined;
  /** A file being read: the bar shows its progress. */
  loading?: ModelLoading | undefined;
  className?: string;
}

/**
 * The Glacier Blue configurator: material (colours are picked per AMS slot on the plate), quality
 * presets (Standar tagged as the recommendation), a one-line plain-language hint for the chosen
 * material, the weight · time · price cells, the Print Ready slicing bar, the one red CTA that
 * uploads, and a secondary link down to the ready-to-print catalogue.
 * Controlled: `HomeWorkbench` owns the state.
 */
export function ConfiguratorPanel({
  material,
  preset,
  onMaterialChange,
  onPresetChange,
  onChooseFile,
  slots = [],
  primary = 0,
  userModel,
  loading,
  className,
}: ConfiguratorPanelProps) {
  const t = useTranslations('home.panel');
  const format = useFormatter();
  const quote = demoQuote(material, preset);
  const pending = userModel !== undefined;
  // While a file is read the sample numbers no longer apply (and lose their "Contoh" label).
  const dashed = pending || loading !== undefined;
  const hours = Math.floor(quote.timeMin / 60);
  const minutes = quote.timeMin % 60;
  const price = rupiah.format(quote.priceIdr);

  // The landing moment, on the same timeline as the stage (stage-motion.ts).
  const reducedMotion = useReducedMotion();
  const elapsed = useMomentClock(userModel, reducedMotion, MOMENT_MS + MOMENT_HOLD_MS + CLEAR_MS);
  const moment = momentAt(elapsed, reducedMotion);
  // Where reading left the bar, so the landing run continues from there instead of restarting.
  const [runFrom, setRunFrom] = useState(0);
  if (loading && loading.progress !== runFrom) setRunFrom(loading.progress);
  else if (!loading && elapsed === Number.POSITIVE_INFINITY && runFrom !== 0) setRunFrom(0);
  const bar = progressBar(pending, loading, elapsed, runFrom);

  const mm = (n: number) => format.number(n, MM_FORMAT);
  /** Counting numbers stay whole; the measured value with its decimal lands on the last frame. */
  const counted = (axis: 0 | 1 | 2) => {
    const size = userModel?.sizeMm[axis] ?? 0;
    const k = moment.measure[axis];
    return k >= 1 ? mm(size) : format.number(Math.round(size * k));
  };
  const status = loading
    ? t('loadingStatus', { name: loading.name })
    : userModel
      ? t('modelStatus', {
          name: userModel.name,
          x: mm(userModel.sizeMm[0]),
          y: mm(userModel.sizeMm[1]),
          z: mm(userModel.sizeMm[2]),
        })
      : t('quoteStatus', { weight: quote.weightG, hours, minutes, price });

  // Every colour the print uses: one name per slot for PLA/PETG, the dominant slot's for the rest.
  const colourNames = shownSlots(material, slots, primary)
    .map(
      (_, position) => slotColor(material, slots, isMulticolor(material) ? position : primary, primary).label,
    )
    .join(' + ');

  const materials = DEMO_MATERIALS.map((id) => ({ id, label: t(`materials.${id}`) }));
  const presets = DEMO_PRESETS.map((id) => ({
    id,
    label: t(`presets.${id}.label`),
    sub: t(`presets.${id}.sub`),
    // Everyday visitors can leave the default alone; the tag says so.
    ...(id === 'standar' ? { badge: t('recommended') } : {}),
  }));

  /** The catalogue section further down the homepage; the library page when it is not there. */
  function browseCatalog(event: MouseEvent<HTMLAnchorElement>) {
    const section = document.getElementById(FEATURED_SECTION_ID);
    if (!section) return;
    event.preventDefault();
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  }

  const noValue = (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('noValue')}</span>
    </>
  );

  return (
    <section
      aria-label={t('label')}
      data-squircle={28}
      className={cx(
        '@container sq-panel min-w-0 overflow-hidden border border-glacier/35 bg-raised text-ink shadow-card',
        className,
      )}
    >
      <div className="border-line/70 border-b px-5 py-4">
        <Segmented
          tone="paper"
          label={t('material')}
          captionRight={
            colourNames ? (
              <p className="text-[12px] leading-4 text-glacier-ink">{t('colors', { names: colourNames })}</p>
            ) : undefined
          }
          options={materials}
          value={material}
          onChange={onMaterialChange}
        />
        <p className="mt-2 text-[13px] leading-snug text-glacier-ink">{t(`materialHints.${material}`)}</p>
      </div>
      <div className="border-line/70 border-b px-5 py-4">
        <Segmented
          tone="paper"
          label={t('quality')}
          options={presets}
          value={preset}
          onChange={onPresetChange}
        />
      </div>

      <CellGrid
        tone="glacier"
        framed={false}
        cols={2}
        className="border-line/70 border-b @md:grid-cols-[0.85fr_1fr_1.35fr]"
      >
        {dashed ? (
          <Figure tone="glacier" label={t('weight')} value={noValue} />
        ) : (
          <Figure tone="glacier" label={t('weight')} value={format.number(quote.weightG)} unit="g" />
        )}
        <Figure
          tone="glacier"
          label={t('time')}
          value={dashed ? noValue : t('duration', { hours, minutes })}
        />
        <Figure
          tone="glacier"
          emphasis
          label={t('price')}
          value={dashed ? noValue : `Rp ${price}`}
          className="col-span-2 @md:col-span-1"
        />
      </CellGrid>
      {/*
        One polite announcement per change instead of three cells each speaking, with units in
        words: the sample quote, a file being read, or the loaded model and why its price waits.
        Always the final numbers, never the counting ones.
      */}
      <output aria-live="polite" className="sr-only">
        {status}
      </output>

      <div
        role="progressbar"
        aria-label={t(bar.label)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={bar.motion === 'fade' ? 0 : Math.round(bar.value * 100)}
        className="h-1 bg-line/60"
      >
        <div
          className={cx(
            'h-full bg-glacier',
            bar.motion === 'eased' && 'transition-[width] duration-(--duration-fast) ease-out',
            bar.motion === 'fade' && 'opacity-0 transition-opacity duration-(--duration-base) ease-out',
          )}
          style={{ width: `${bar.value * 100}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0 text-[12.5px] leading-[1.45] text-glacier-ink">
          {loading ? (
            <>
              <p className="truncate font-mono text-[12px] font-medium text-ink">{loading.name}</p>
              <p>
                {t(loading.phase === 'read' ? 'reading' : 'parsing')}
                {loading.phase === 'read' && (
                  <span className="font-mono text-[12px]">
                    {' · '}
                    {format.number(loading.progress, { style: 'percent' })}
                  </span>
                )}
              </p>
            </>
          ) : userModel ? (
            <>
              <p className="truncate font-mono text-[12px] font-medium text-ink">{userModel.name}</p>
              <p className="font-mono text-[12px] whitespace-nowrap [word-spacing:-0.3em]">
                {t('modelSize', { x: counted(0), y: counted(1), z: counted(2) })}
              </p>
              <p className="mt-1">{t('pendingSlicing')}</p>
            </>
          ) : (
            <p>
              <span className="font-bold text-ink">{t('sample')}</span>
              {' · '}
              {t.rich('sampleStats', {
                // Each unit group stays whole when the line wraps; Fragment Mono's space is a full cell wide.
                g: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
                num: (chunks) => (
                  <span className="font-mono text-[11.5px] [word-spacing:-0.3em]">{chunks}</span>
                ),
              })}
            </p>
          )}
        </div>
        <Button variant="primary" tone="paper" size="lg" onClick={onChooseFile}>
          {t('chooseFile')}
        </Button>
      </div>
      <div className="border-line/70 border-t px-5 py-1">
        <Link
          href="/library"
          onClick={browseCatalog}
          className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-slate underline decoration-glacier decoration-2 underline-offset-4 hover:decoration-slate"
        >
          {t('browseCatalog')}
          <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </div>
    </section>
  );
}
