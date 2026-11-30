'use client';

import { X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useFormatter, useTranslations } from 'next-intl';
import { Component, type DragEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/cx.ts';
import type { DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import { HOME_SAMPLE } from '@/lib/home-sample.ts';
import type { LoadedModel } from '@/lib/load-model.ts';
import { dominantSlot, isMulticolor, slotColor } from '@/lib/model-colors.ts';
import {
  type Check,
  type CheckState,
  checkStates,
  MM_FORMAT,
  type ModelErrorInfo,
  type ModelLoading,
  megabytes,
} from '@/lib/model-state.ts';
import { PlateFallback } from './plate-fallback.tsx';
import { SlotChips } from './slot-chips.tsx';
import { StageFrame, type StageMode } from './stage-frame.tsx';

// three.js, R3F and drei load only in the browser, after first paint, in their own chunk.
const PlateScene = dynamic(() => import('./plate-scene.tsx').then((m) => m.PlateScene), { ssr: false });

const ERROR_KEY = {
  'unsupported-format': 'unsupportedFormat',
  'too-large': 'tooLarge',
  'parse-failed': 'parseFailed',
  'empty-geometry': 'emptyGeometry',
  'too-many-colors': 'tooManyColors',
} as const;

/** WebGL2 is what the scene needs; the probe context is released straight away. */
function webglAvailable(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null && context !== undefined;
  } catch {
    return false;
  }
}

function carriesFiles(event: DragEvent<HTMLElement>) {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/** Anything thrown while the 3D stage loads or renders drops the page back to the SVG plate. */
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

export interface PlateStageProps {
  material: DemoMaterial;
  /** Colour id per AMS slot of the model on the plate (the sample has one slot). */
  slots: readonly string[];
  /** A slot's colour was picked on the plate. */
  onSlotChange: (slot: number, colorId: string) => void;
  /** The visitor's model. The sample stand sits on the plate until there is one. */
  model?: LoadedModel | undefined;
  /** A file being read. */
  loading?: ModelLoading | undefined;
  /** Why the last file could not be loaded. */
  error?: ModelErrorInfo | undefined;
  /** A file dropped anywhere on the stage: handled by the workbench. */
  onFile: (file: File) => void;
  /** Shows the HUD's dashed "Pilih file" button; the homepage leaves it out (its panel CTA uploads). */
  onChooseFile?: (() => void) | undefined;
  onDismissError?: () => void;
  /** One colour for the whole model (the upload workspace's chosen filament), instead of the AMS slots. */
  filament?: DemoFilament | undefined;
  /** Per-slot filaments when caller owns multi-colour selection (the upload workspace). */
  slotFilaments?: readonly DemoFilament[] | undefined;
  /** Extra informational notes shown below the stage. */
  extraNotes?: readonly string[] | undefined;
  /** The AMS slot chips dock (default on); off where colour is picked elsewhere. */
  slotChips?: boolean;
  /** Optional custom dock rendered bottom-right on the plate when `slotChips` is false. */
  renderDock?: ((stageMode: StageMode, onOpenChange: (open: boolean) => void) => ReactNode) | undefined;
  /** The six markers' states, when real checks are known (the upload workspace). */
  checks?: Record<Check, CheckState> | undefined;
  /** The second label line, instead of "Contoh · …" / "Pratinjau lokal · …". */
  fileLabel?: string | undefined;
  /** Initial stage appearance ('light' studio default, or 'dark' cool studio). */
  defaultStageMode?: StageMode;
  className?: string;
}

/**
 * The plate stage. First paint is the SVG plate; in a browser with WebGL2 the 3D scene loads
 * behind it and fades in once it has drawn a framed frame on exactly the same spot. Without WebGL,
 * or if the scene fails, the SVG plate stays. The whole stage is the drop target.
 */
export function PlateStage({
  material,
  slots,
  onSlotChange,
  model,
  loading,
  error,
  onFile,
  onChooseFile,
  onDismissError,
  filament,
  slotFilaments,
  extraNotes,
  slotChips = true,
  renderDock,
  checks,
  fileLabel,
  defaultStageMode = 'light',
  className,
}: PlateStageProps) {
  const t = useTranslations('home.stage');
  const format = useFormatter();
  const [stageMode, setStageMode] = useState<StageMode>(defaultStageMode);
  const [webgl, setWebgl] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [sceneFailed, setSceneFailed] = useState(false);
  const [sceneShown, setSceneShown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    setWebgl(webglAvailable() ? 'available' : 'unavailable');
  }, []);

  // A file dropped beside the stage would make the browser navigate away from the page.
  useEffect(() => {
    const keep = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', keep);
    window.addEventListener('drop', keep);
    return () => {
      window.removeEventListener('dragover', keep);
      window.removeEventListener('drop', keep);
    };
  }, []);

  function endDrag() {
    dragDepth.current = 0;
    setDragging(false);
  }

  function handleDragEnter(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    endDrag();
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    onFile(file);
  }

  const mm = (n: number) => format.number(n, MM_FORMAT);
  const shown = model ? { name: model.name, sizeMm: model.sizeMm } : undefined;
  const plateLabel = shown
    ? t('modelAlt', {
        name: shown.name,
        x: mm(shown.sizeMm[0]),
        y: mm(shown.sizeMm[1]),
        z: mm(shown.sizeMm[2]),
      })
    : t('plateAlt');
  const withScene = webgl === 'available' && !sceneFailed;
  const sceneVisible = withScene && sceneShown;
  const dark = stageMode === 'dark';

  const code = material.toUpperCase();
  const primary = useMemo(() => (model ? dominantSlot(model.parts) : HOME_SAMPLE.primarySlot), [model]);
  const notes = [
    (model?.slotCount ?? slots.length) > 1 &&
      !isMulticolor(material) &&
      t('singleColorOnly', { material: code, slot: primary + 1 }),
    model?.paintSimplified && t('paintSimplified'),
    ...(extraNotes ?? []),
  ].filter((note): note is string => typeof note === 'string');

  const errorNotice = error && (
    <div
      role="alert"
      data-squircle={12}
      className={cx(
        'sq-control mx-5 mb-3 flex items-start gap-3 border px-3.5 py-2.5 text-[13px] leading-5 shadow-sm sm:mx-7',
        dark ? 'border-fail-dark/50 bg-stage-dark-badge text-paper' : 'border-fail/40 bg-raised text-ink',
      )}
    >
      <span
        aria-hidden="true"
        className={cx('mt-[6px] size-[7px] shrink-0 rounded-[2px]', dark ? 'bg-fail-dark' : 'bg-fail')}
      />
      <p className="min-w-0 flex-1">
        {t(`errors.${ERROR_KEY[error.code]}`, { name: error.name, size: megabytes(error.bytes ?? 0) })}
      </p>
      <button
        type="button"
        onClick={onDismissError}
        aria-label={t('errors.dismiss')}
        className={cx(
          '-my-1 -mr-1 grid size-7 shrink-0 cursor-pointer place-items-center transition-colors duration-(--duration-fast) ease-out',
          dark
            ? 'text-paper/70 hover:text-paper focus-visible:outline-glacier'
            : 'text-ink-soft hover:text-ink focus-visible:outline-ink',
        )}
      >
        <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
      </button>
    </div>
  );

  const notice = (
    <>
      {errorNotice}
      <div aria-live="polite" className="mx-5 flex flex-col gap-1.5 not-empty:mb-3 sm:mx-7">
        {notes.map((note) => (
          <p
            key={note}
            className={cx(
              'flex items-start gap-3 text-[12.5px] leading-5',
              dark ? 'text-paper/80' : 'text-ink-soft',
            )}
          >
            <span
              aria-hidden="true"
              className="mt-[6px] size-[7px] shrink-0 rounded-[2px] border border-glacier-deep"
            />
            <span className="min-w-0">{note}</span>
          </p>
        ))}
      </div>
    </>
  );

  return (
    <StageFrame
      stageMode={stageMode}
      onStageModeChange={setStageMode}
      onChooseFile={onChooseFile}
      fileLabel={fileLabel ?? (shown ? t('local', { name: shown.name }) : t('sample'))}
      // The sample has been sliced (all six pass); a visitor's own model waits for its slice.
      checks={checks ?? checkStates(shown?.sizeMm)}
      notice={notice}
      dragging={dragging}
      aria-busy={loading ? true : undefined}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={className}
    >
      <div className="relative isolate z-10 w-full max-w-[680px]">
        <div className="relative">
          <div
            aria-hidden={sceneVisible ? true : undefined}
            className={cx(
              'transition-opacity duration-(--duration-base) ease-out',
              sceneVisible && 'opacity-0',
              loading && !sceneVisible && 'opacity-40',
            )}
          >
            <PlateFallback
              filament={slotFilaments?.[primary] ?? filament ?? slotColor(material, slots, primary, primary)}
              model={shown}
              stageMode={stageMode}
            />
          </div>

          {withScene && (
            <SceneBoundary onError={() => setSceneFailed(true)}>
              <div
                role="img"
                aria-label={plateLabel}
                aria-hidden={sceneVisible ? undefined : true}
                className={cx(
                  'absolute inset-0 transition-opacity duration-(--duration-base) ease-out',
                  sceneVisible ? (loading ? 'opacity-40' : 'opacity-100') : 'opacity-0',
                )}
              >
                <PlateScene
                  material={material}
                  slots={slots}
                  primary={primary}
                  model={model}
                  filament={filament}
                  slotFilaments={slotFilaments}
                  stageMode={stageMode}
                  holdSway={listOpen}
                  formatMm={mm}
                  onReady={() => setSceneShown(true)}
                  onFail={() => setSceneFailed(true)}
                />
              </div>
            </SceneBoundary>
          )}

          {loading && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
              <div
                data-squircle={14}
                className={cx(
                  'sq-tile flex min-w-[190px] flex-col items-center gap-1.5 border px-4 py-3 font-mono text-[12px] leading-4 shadow-pop',
                  dark
                    ? 'border-ink-soft/40 bg-stage-dark-badge/95 text-paper'
                    : 'border-line bg-raised/95 text-ink',
                )}
              >
                <span className={cx('max-w-[240px] truncate', dark ? 'text-paper/70' : 'text-ink-soft')}>
                  {loading.name}
                </span>
                <span className="flex gap-2">
                  <span>{t(loading.phase === 'read' ? 'reading' : 'parsing')}</span>
                  {loading.phase === 'read' && (
                    <span className={dark ? 'text-glacier' : 'text-ok'}>
                      {format.number(loading.progress, { style: 'percent' })}
                    </span>
                  )}
                </span>
                {loading.phase === 'parse' && (
                  <span
                    aria-hidden="true"
                    className={cx(
                      'relative mt-1 h-px w-28 overflow-hidden',
                      dark ? 'bg-paper/20' : 'bg-ink/15',
                    )}
                  >
                    <span className="absolute inset-y-0 left-0 w-1/3 animate-[stage-scan_1100ms_var(--ease-out)_infinite] bg-ok" />
                  </span>
                )}
              </div>
            </div>
          )}

          {/* The 3D view (and the sample on it) is still on its way: say so over the empty plate. */}
          {!loading && !sceneVisible && webgl !== 'unavailable' && !sceneFailed && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
              <div
                role="status"
                data-squircle={14}
                className={cx(
                  'sq-tile flex flex-col items-center gap-2 border px-4 py-3 font-mono text-[12px] leading-4 shadow-pop',
                  dark
                    ? 'border-ink-soft/40 bg-stage-dark-badge/95 text-paper'
                    : 'border-line bg-raised/95 text-ink',
                )}
              >
                <span>{t('loadingScene')}</span>
                <span
                  aria-hidden="true"
                  className={cx('relative h-px w-28 overflow-hidden', dark ? 'bg-paper/20' : 'bg-ink/15')}
                >
                  <span className="absolute inset-y-0 left-0 w-1/3 animate-[stage-scan_1100ms_var(--ease-out)_infinite] bg-glacier motion-reduce:animate-none" />
                </span>
              </div>
            </div>
          )}

          {dragging && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
              <p
                data-squircle={14}
                className={cx(
                  'sq-tile border px-4 py-2.5 text-[13px] font-semibold shadow-pop',
                  dark
                    ? 'border-glacier bg-stage-dark-badge/95 text-paper'
                    : 'border-glacier-deep bg-raised/95 text-ink',
                )}
              >
                {t('dropRelease')}
              </p>
            </div>
          )}
        </div>

        {slotChips ? (
          <SlotChips
            material={material}
            slots={slots}
            primary={primary}
            slotFilaments={slotFilaments}
            stageMode={stageMode}
            onChange={onSlotChange}
            onOpenChange={setListOpen}
          />
        ) : (
          renderDock?.(stageMode, setListOpen)
        )}
      </div>
    </StageFrame>
  );
}
