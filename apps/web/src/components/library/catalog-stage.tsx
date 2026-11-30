'use client';

import { Box, Hand } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Component, type ReactNode, useEffect, useState } from 'react';
import { toDemoFilament, toDemoMaterial } from '@/lib/catalog-filament.ts';
import { cx } from '@/lib/cx.ts';
import { disposeModel } from '@/lib/dispose-model.ts';
import { loadCatalogPreview } from '@/lib/load-catalog-preview.ts';
import type { LoadedModel } from '@/lib/load-model.ts';
import { MM_FORMAT } from '@/lib/model-state.ts';
import type { ProductFilamentOption } from '@/lib/server/library.ts';
import { PlateFallback } from '../stage/plate-fallback.tsx';
import { PlateScene } from '../stage/plate-scene.tsx';
import type { StageMode } from '../stage/stage-frame.tsx';
import { StageModeSwitch } from '../stage/stage-mode-switch.tsx';

/** Anything thrown while the scene renders (no WebGL, a lost context) drops the stage to the SVG plate. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Status = 'loading' | 'ready' | 'failed';

export interface CatalogStageProps {
  previewUrl: string;
  label: string;
  materialCode: string;
  /** The colours the model prints in, one per slot; the first covers a one-colour model. */
  filaments: readonly ProductFilamentOption[];
  /** Rotate mode: the stage takes the touch and drag turns the plate all the way round. */
  active: boolean;
  onActiveChange: (active: boolean) => void;
  sizeMm: readonly [number, number, number] | null;
}

/**
 * The catalog product's 3D preview on the shared plate stage. The GLB is fetched once per URL;
 * colour and light/dark are props to the scene, so changing them never reloads or rebuilds anything.
 * The page scrolls over the stage until the visitor taps "Putar 3D".
 */
export function CatalogStage({
  previewUrl,
  label,
  materialCode,
  filaments,
  active,
  onActiveChange,
  sizeMm,
}: CatalogStageProps) {
  const t = useTranslations('library.detail');
  const format = useFormatter();
  const [stageMode, setStageMode] = useState<StageMode>('light');
  const [status, setStatus] = useState<Status>('loading');
  const [model, setModel] = useState<LoadedModel>();
  const [progress, setProgress] = useState<number>();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let loaded: LoadedModel | undefined;
    setStatus('loading');
    setModel(undefined);
    setProgress(undefined);
    setShown(false);
    loadCatalogPreview(previewUrl, {
      onProgress: setProgress,
      signal: controller.signal,
    })
      .then((next) => {
        if (controller.signal.aborted) {
          disposeModel(next);
          return;
        }
        loaded = next;
        setModel(next);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('failed');
      });
    return () => {
      controller.abort();
      if (loaded) disposeModel(loaded);
    };
  }, [previewUrl]);

  const failed = status === 'failed';

  // A failed stage has nothing to rotate: hand the touch back to the page.
  useEffect(() => {
    if (failed && active) onActiveChange(false);
  }, [failed, active, onActiveChange]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onActiveChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onActiveChange]);

  const demo = filaments.map(toDemoFilament);
  const dark = stageMode === 'dark';
  const busy = !failed && !shown;
  const percent = progress === undefined ? undefined : Math.round(progress * 100);
  const mm = (n: number) => format.number(n, MM_FORMAT);

  return (
    <section
      aria-label={label}
      aria-busy={busy ? 'true' : undefined}
      data-squircle={32}
      data-stage-mode={stageMode}
      className={cx(
        'sq-stage relative aspect-[4/3] w-full overflow-hidden shadow-card transition-colors duration-(--duration-base)',
        dark ? 'stage-dark' : 'stage-light',
        active && !failed && 'touch-none',
      )}
    >
      {failed ? (
        <div className="absolute inset-0 grid place-items-center px-4">
          <div className="flex w-full max-w-[520px] flex-col items-center gap-2">
            <PlateFallback
              {...(demo[0] ? { filament: demo[0] } : {})}
              model={sizeMm ? { name: label, sizeMm } : undefined}
              stageMode={stageMode}
            />
            <p className="flex items-center gap-2 text-[12.5px] opacity-70">
              <Box className="size-3.5" aria-hidden="true" />
              {t('previewUnavailable')}
            </p>
          </div>
        </div>
      ) : (
        model && (
          <SceneBoundary onError={() => setStatus('failed')}>
            <div
              className={cx(
                'absolute inset-0 transition-opacity duration-(--duration-base) ease-out',
                !active && 'pointer-events-none',
                shown ? 'opacity-100' : 'opacity-0',
              )}
            >
              <PlateScene
                material={toDemoMaterial(materialCode)}
                slots={[]}
                model={model}
                {...(demo[0] ? { filament: demo[0] } : {})}
                {...(demo.length > 1 ? { slotFilaments: demo } : {})}
                stageMode={stageMode}
                interactive={active}
                turnLimitRad={Number.POSITIVE_INFINITY}
                formatMm={mm}
                onReady={() => setShown(true)}
                onFail={() => setStatus('failed')}
              />
            </div>
          </SceneBoundary>
        )
      )}

      {busy && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex w-48 flex-col items-center gap-2 font-mono text-[12px] leading-4">
            <span className="opacity-70">{t('previewLoading')}</span>
            <div
              role="progressbar"
              aria-label={t('previewLoading')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className={cx('relative h-px w-full overflow-hidden', dark ? 'bg-paper/20' : 'bg-ink/15')}
            >
              {percent === undefined ? (
                <span className="absolute inset-y-0 left-0 w-1/3 animate-[stage-scan_1100ms_var(--ease-out)_infinite] bg-ok motion-reduce:animate-none" />
              ) : (
                <span
                  className="absolute inset-y-0 left-0 bg-ok transition-[width] duration-(--duration-fast) ease-out"
                  style={{ width: `${percent}%` }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      <div className="absolute top-3 right-3 z-10">
        <StageModeSwitch value={stageMode} onChange={setStageMode} />
      </div>

      {status === 'ready' && (
        <button
          type="button"
          data-squircle={12}
          aria-pressed={active}
          onClick={() => onActiveChange(!active)}
          className={cx(
            'sq-control absolute bottom-3 left-3 z-10 inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 border border-line bg-raised px-3.5 text-[12.5px] font-semibold leading-none text-ink shadow-sm',
            'transition-colors duration-(--duration-fast) ease-out hover:bg-paper',
            dark ? 'focus-visible:outline-glacier' : 'focus-visible:outline-ink',
          )}
        >
          {!active && <Hand className="size-4" aria-hidden="true" />}
          {active ? t('rotateDone') : t('rotate')}
        </button>
      )}
    </section>
  );
}
