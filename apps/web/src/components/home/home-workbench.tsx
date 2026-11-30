'use client';

import { type ChangeEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PlateStage } from '@/components/stage/plate-stage.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import type { DemoMaterial, DemoPreset } from '@/lib/demo-quote.ts';
import { disposeModel } from '@/lib/dispose-model.ts';
import type { LoadedModel, LoadPhase, ModelLoadErrorCode } from '@/lib/load-model.ts';
import { createSlotChoices, dominantSlot, pickColor, slotsFor, switchMaterial } from '@/lib/model-colors.ts';
import type { ModelErrorInfo, ModelLoading } from '@/lib/model-state.ts';
import { handOffFiles } from '@/lib/workspace/file-store.ts';
import { ConfiguratorPanel, type UserModel } from './configurator-panel.tsx';
import { PathDoors } from './path-doors.tsx';

export const MODEL_FILE_ACCEPT = '.stl,.3mf,.obj';

/** Our own synthetic two-part box (a box and its lid, one AMS slot each), for "Coba file contoh multi-warna". */
const MULTICOLOR_SAMPLE = { url: '/samples/kotak-tutup-2-bagian.3mf', name: 'kotak-tutup-2-bagian.3mf' };

/** Reading a small file takes a blink: only show the reading state if it lasts longer than this. */
const LOADING_DELAY_MS = 150;

const ERROR_CODES: readonly ModelLoadErrorCode[] = [
  'unsupported-format',
  'too-large',
  'parse-failed',
  'empty-geometry',
  'too-many-colors',
];

function errorCode(cause: unknown): ModelLoadErrorCode {
  const code = (cause as { code?: unknown } | null)?.code;
  return ERROR_CODES.includes(code as ModelLoadErrorCode) ? (code as ModelLoadErrorCode) : 'parse-failed';
}

export interface HomeWorkbenchProps {
  /** Server-rendered headline + lede; placed top-left on desktop, first on phones. */
  hero: ReactNode;
}

/**
 * The homepage workbench and the only owner of shared state: material, preset, the colour of each
 * AMS slot, the model on the plate and the one hidden file input. A visitor's own file ("Pilih
 * file" or a drop on the stage) goes to the upload workspace, which uploads and slices it; the
 * homepage itself never uploads. The multi-colour sample still loads here, in the browser. Lays
 * out the first viewport: hero and the two path doors over the configurator on the left, the plate stage on the right;
 * on phones hero → two doors → stage → configurator.
 */
export function HomeWorkbench({ hero }: HomeWorkbenchProps) {
  const [material, setMaterial] = useState<DemoMaterial>('pla');
  const [preset, setPreset] = useState<DemoPreset>('standar');
  const [model, setModel] = useState<LoadedModel>();
  const [loading, setLoading] = useState<ModelLoading>();
  const [error, setError] = useState<ModelErrorInfo>();
  // The sample stand has one slot; each loaded model starts from its own file's colours.
  const [choices, setChoices] = useState(() => createSlotChoices(1));
  const slots = slotsFor(choices, material);
  const primary = useMemo(() => (model ? dominantSlot(model.parts) : 0), [model]);
  const fileInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const router = useRouter();

  // One identity per loaded model, so the panel's landing moment plays once per file.
  const userModel = useMemo<UserModel | undefined>(
    () => (model ? { name: model.name, sizeMm: model.sizeMm } : undefined),
    [model],
  );

  // Free the GPU-side copy of a model once another replaces it (or the page goes away).
  useEffect(() => () => model && disposeModel(model), [model]);

  function chooseFile() {
    fileInput.current?.click();
  }

  /** The visitor's files continue in the upload workspace (same tab, so the File objects travel). */
  function upload(files: File[]) {
    if (files.length === 0) return;
    request.current += 1;
    handOffFiles(files);
    router.push('/unggah');
  }

  async function acceptFile(file: File) {
    const id = ++request.current;
    const current = () => id === request.current;
    let shown = false;
    let progress: ModelLoading = { name: file.name, progress: 0, phase: 'read' };
    const reveal = setTimeout(() => {
      shown = true;
      if (current()) setLoading(progress);
    }, LOADING_DELAY_MS);
    setError(undefined);

    try {
      // three.js and its loaders are fetched with the first file, not with the page.
      const { loadModel } = await import('@/lib/load-model.ts');
      const loaded = await loadModel(file, {
        onProgress: (fraction: number, phase: LoadPhase) => {
          progress = { name: file.name, progress: fraction, phase };
          if (shown && current()) setLoading(progress);
        },
      });
      if (!current()) {
        disposeModel(loaded);
        return;
      }
      setModel(loaded);
      setChoices(createSlotChoices(loaded.slotCount, loaded.slotColors));
    } catch (cause) {
      if (!current()) return;
      setError({ code: errorCode(cause), name: file.name, bytes: file.size });
    } finally {
      clearTimeout(reveal);
      if (current()) setLoading(undefined);
    }
  }

  /** "Coba file contoh multi-warna": fetched from public/ and loaded like any visitor file. */
  async function tryMulticolor() {
    const id = request.current;
    try {
      const response = await fetch(MULTICOLOR_SAMPLE.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await response.blob();
      // A file chosen meanwhile wins.
      if (id === request.current) void acceptFile(new File([bytes], MULTICOLOR_SAMPLE.name));
    } catch {
      if (id === request.current) setError({ code: 'parse-failed', name: MULTICOLOR_SAMPLE.name });
    }
  }

  function changeMaterial(next: DemoMaterial) {
    setChoices((current) => switchMaterial(current, material, next));
    setMaterial(next);
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Reset so choosing the same file again still fires a change.
    event.target.value = '';
    upload(files);
  }

  return (
    <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 pt-6 pb-10 sm:px-10 lg:grid-cols-[440px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-[26px] lg:pb-[36px] xl:grid-cols-[500px_minmax(0,1fr)] xl:gap-x-[56px]">
      <div className="lg:col-start-1 lg:row-start-1 lg:pt-3">
        {hero}
        <PathDoors onUpload={chooseFile} />
      </div>

      <PlateStage
        material={material}
        slots={slots}
        onSlotChange={(slot, colorId) => setChoices((current) => pickColor(current, material, slot, colorId))}
        onTryMulticolor={() => void tryMulticolor()}
        model={model}
        loading={loading}
        error={error}
        onFile={(file) => upload([file])}
        onChooseFile={chooseFile}
        onDismissError={() => setError(undefined)}
        className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[clamp(600px,calc(100svh-200px),730px)]"
      />

      <ConfiguratorPanel
        material={material}
        preset={preset}
        onMaterialChange={changeMaterial}
        onPresetChange={setPreset}
        onChooseFile={chooseFile}
        slots={slots}
        primary={primary}
        userModel={userModel}
        loading={loading}
        className="lg:col-start-1 lg:row-start-2 lg:self-start"
      />

      <input
        ref={fileInput}
        type="file"
        accept={MODEL_FILE_ACCEPT}
        multiple
        hidden
        tabIndex={-1}
        onChange={handleInput}
      />
    </div>
  );
}
