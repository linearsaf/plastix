'use client';

import { type ChangeEvent, type ReactNode, useRef, useState } from 'react';
import { PlateStage } from '@/components/stage/plate-stage.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import type { DemoMaterial, DemoPreset } from '@/lib/demo-quote.ts';
import { HOME_SAMPLE } from '@/lib/home-sample.ts';
import { createSlotChoices, pickColor, slotColor, slotsFor, switchMaterial } from '@/lib/model-colors.ts';
import { handOffFiles } from '@/lib/workspace/file-store.ts';
import { ConfiguratorPanel } from './configurator-panel.tsx';

export const MODEL_FILE_ACCEPT = '.stl,.3mf,.obj';

export interface HomeWorkbenchProps {
  /** Server-rendered headline + lede; placed top-left on desktop, first on phones. */
  hero: ReactNode;
}

/**
 * The homepage workbench and the only owner of shared state: material, preset, the colour of the
 * sample's AMS slot and the one hidden file input. A visitor's own file ("Pilih
 * file" or a drop on the stage) goes to the upload workspace, which uploads and slices it; the
 * homepage itself never uploads or reads a file: the plate shows the built-in sample. Lays
 * out the first viewport: hero over the configurator on the left (its one red CTA uploads, a
 * secondary link leads to the catalogue), the Light Studio plate stage on the right; on phones
 * hero → stage → configurator.
 */
export function HomeWorkbench({ hero }: HomeWorkbenchProps) {
  const [material, setMaterial] = useState<DemoMaterial>('pla');
  const [preset, setPreset] = useState<DemoPreset>('standar');
  // The sample starts in the four filaments it was painted with, one per AMS slot.
  const [choices, setChoices] = useState(() =>
    createSlotChoices(
      HOME_SAMPLE.filaments.length,
      HOME_SAMPLE.filaments.map((filament) => filament.hex),
    ),
  );
  const slots = slotsFor(choices, material);
  // Which slots still show the file's own filament: a stock pick replaces it. The file is PLA.
  const [fileSlots, setFileSlots] = useState(() => HOME_SAMPLE.filaments.map(() => true));
  const slotFilaments =
    material === 'pla'
      ? HOME_SAMPLE.filaments.map((filament, slot) =>
          fileSlots[slot] ? filament : slotColor(material, slots, slot),
        )
      : undefined;
  const fileInput = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function chooseFile() {
    fileInput.current?.click();
  }

  /** The visitor's files continue in the upload workspace (same tab, so the File objects travel). */
  function upload(files: File[]) {
    if (files.length === 0) return;
    handOffFiles(files);
    router.push('/unggah');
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
      <div className="lg:col-start-1 lg:row-start-1 lg:pt-3">{hero}</div>

      <PlateStage
        material={material}
        slots={slots}
        slotFilaments={slotFilaments}
        onSlotChange={(slot, colorId) => {
          setFileSlots((current) => current.map((file, index) => file && index !== slot));
          setChoices((current) => pickColor(current, material, slot, colorId));
        }}
        onFile={(file) => upload([file])}
        className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[clamp(600px,calc(100svh-200px),730px)]"
      />

      <ConfiguratorPanel
        material={material}
        preset={preset}
        onMaterialChange={changeMaterial}
        onPresetChange={setPreset}
        onChooseFile={chooseFile}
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
