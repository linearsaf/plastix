'use client';

import { X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useFormatter, useTranslations } from 'next-intl';
import {
  Component,
  type DragEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { cx } from '@/lib/cx.ts';
import type { DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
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
import { groundMatrix, restingGround, SLOT_ROW_END, viewProjector } from '@/lib/plate-geometry.ts';
import { PlateFallback, SAMPLE_SIZE_MM, VIEW_H, VIEW_W } from './plate-fallback.tsx';
import { SlotChips } from './slot-chips.tsx';
import { StageFrame } from './stage-frame.tsx';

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
  /** Loads the multi-colour sample file. */
  onTryMulticolor?: () => void;
  /** The visitor's model. The sample stand sits on the plate until there is one. */
  model?: LoadedModel | undefined;
  /** A file being read. */
  loading?: ModelLoading | undefined;
  /** Why the last file could not be loaded. */
  error?: ModelErrorInfo | undefined;
  /** A file dropped anywhere on the stage: handled by the workbench. */
  onFile: (file: File) => void;
  onChooseFile: () => void;
  onDismissError: () => void;
  /** One colour for the whole model (the upload workspace's chosen filament), instead of the AMS slots. */
  filament?: DemoFilament | undefined;
  /** The AMS slot chips on the bed (default on); off where colour is picked elsewhere. */
  slotChips?: boolean;
  /** The six markers' states, when real checks are known (the upload workspace). */
  checks?: Record<Check, CheckState> | undefined;
  /** The second label line, instead of "Contoh · …" / "Pratinjau lokal · …". */
  fileLabel?: string | undefined;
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
  onTryMulticolor,
  model,
  loading,
  error,
  onFile,
  onChooseFile,
  onDismissError,
  filament,
  slotChips = true,
  checks,
  fileLabel,
  className,
}: PlateStageProps) {
  const t = useTranslations('home.stage');
  const format = useFormatter();
  const [webgl, setWebgl] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [sceneFailed, setSceneFailed] = useState(false);
  const [sceneShown, setSceneShown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const dragDepth = useRef(0);
  const chipRow = useRef<HTMLDivElement>(null);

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
  const [rx, ry, rz] = shown?.sizeMm ?? SAMPLE_SIZE_MM;

  // While the SVG plate shows, it places the chip row; once the canvas shows, the scene does.
  useLayoutEffect(() => {
    const row = chipRow.current;
    if (!row || sceneVisible) return;
    const [x, y] = viewProjector([rx, ry, rz], VIEW_W, VIEW_H)(SLOT_ROW_END);
    const { along, out } = restingGround();
    row.style.left = `${(x / VIEW_W) * 100}%`;
    row.style.top = `${(y / VIEW_H) * 100}%`;
    row.style.transform = groundMatrix(along, out);
  }, [sceneVisible, rx, ry, rz]);

  const code = material.toUpperCase();
  // A single-colour print, and the one-box drawing, take the colour of the slot with the most detail.
  const primary = useMemo(() => (model ? dominantSlot(model.parts) : 0), [model]);
  const notes = [
    (model?.slotCount ?? 1) > 1 &&
      !isMulticolor(material) &&
      t('singleColorOnly', { material: code, slot: primary + 1 }),
    model?.paintSimplified && t('paintSimplified'),
  ].filter((note): note is string => typeof note === 'string');

  const errorNotice = error && (
    <div
      role="alert"
      className="mx-4 mb-3 flex items-start gap-3 border border-coral/70 px-3 py-2.5 text-[13px] leading-5 text-paper sm:mx-6"
    >
      <span aria-hidden="true" className="mt-[6px] size-[7px] shrink-0 bg-coral" />
      <p className="min-w-0 flex-1">
        {t(`errors.${ERROR_KEY[error.code]}`, { name: error.name, size: megabytes(error.bytes ?? 0) })}
      </p>
      <button
        type="button"
        onClick={onDismissError}
        aria-label={t('errors.dismiss')}
        className="-my-1 -mr-1 grid size-7 shrink-0 cursor-pointer place-items-center text-paper/70 transition-colors duration-(--duration-fast) ease-out hover:text-paper focus-visible:outline-chartreuse"
      >
        <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
      </button>
    </div>
  );

  const notice = (
    <>
      {errorNotice}
      {/* Polite, so switching to ABS on a multi-part model says why the chips folded into one. */}
      <div aria-live="polite" className="mx-4 flex flex-col gap-1.5 not-empty:mb-3 sm:mx-6">
        {notes.map((note) => (
          <p key={note} className="flex items-start gap-3 text-[12.5px] leading-5 text-paper/80">
            <span aria-hidden="true" className="mt-[6px] size-[7px] shrink-0 border border-chartreuse/70" />
            <span className="min-w-0">{note}</span>
          </p>
        ))}
      </div>
    </>
  );

  const tryMulticolor = onTryMulticolor && (
    <button
      type="button"
      onClick={onTryMulticolor}
      className={cx(
        'inline-flex min-h-8 cursor-pointer items-center text-[12.5px] font-semibold leading-none text-paper/85 pointer-coarse:min-h-11',
        'underline decoration-chartreuse/60 underline-offset-4',
        'transition-[color,text-decoration-color] duration-(--duration-fast) ease-out',
        'hover:text-paper hover:decoration-chartreuse focus-visible:outline-chartreuse',
      )}
    >
      {t('tryMulticolor')}
    </button>
  );

  return (
    <StageFrame
      onChooseFile={onChooseFile}
      fileLabel={fileLabel ?? (shown ? t('local', { name: shown.name }) : t('sample'))}
      checks={checks ?? checkStates(shown?.sizeMm)}
      notice={notice}
      action={tryMulticolor}
      dragging={dragging}
      aria-busy={loading ? true : undefined}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={className}
    >
      {/* Above later page content, so a colour list reaching past the plate stays on top. */}
      <div className="relative isolate z-10 w-full max-w-[680px] lg:max-w-[760px] lg:-translate-y-5 lg:w-[min(100cqw,160cqh)]">
        <div
          aria-hidden={sceneVisible ? true : undefined}
          className={cx(
            'transition-opacity duration-(--duration-base) ease-out',
            sceneVisible && 'opacity-0',
            loading && !sceneVisible && 'opacity-40',
          )}
        >
          <PlateFallback filament={filament ?? slotColor(material, slots, primary, primary)} model={shown} />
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
                chipRow={slotChips ? chipRow : undefined}
                chipsLive={sceneVisible}
                holdSway={listOpen}
                formatMm={mm}
                onReady={() => setSceneShown(true)}
                onFail={() => setSceneFailed(true)}
              />
            </div>
          </SceneBoundary>
        )}

        {slotChips && (
          <SlotChips
            material={material}
            slots={slots}
            primary={primary}
            onChange={onSlotChange}
            rowRef={chipRow}
            onOpenChange={setListOpen}
          />
        )}

        {loading && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
            <div className="flex min-w-[180px] flex-col items-center gap-1.5 border border-paper/12 bg-plum/90 px-4 py-3 font-mono text-[12px] leading-4">
              <span className="max-w-[240px] truncate text-paper/70">{loading.name}</span>
              <span className="flex gap-2 text-paper">
                <span>{t(loading.phase === 'read' ? 'reading' : 'parsing')}</span>
                {loading.phase === 'read' && (
                  <span className="text-chartreuse">
                    {format.number(loading.progress, { style: 'percent' })}
                  </span>
                )}
              </span>
              {loading.phase === 'parse' && (
                <span aria-hidden="true" className="relative mt-1 h-px w-28 overflow-hidden bg-paper/20">
                  <span className="absolute inset-y-0 left-0 w-1/3 animate-[stage-scan_1100ms_var(--ease-out)_infinite] bg-chartreuse" />
                </span>
              )}
            </div>
          </div>
        )}

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
            <p className="border border-chartreuse/40 bg-plum/90 px-4 py-2.5 text-[13px] font-semibold text-paper">
              {t('dropRelease')}
            </p>
          </div>
        )}
      </div>
    </StageFrame>
  );
}
