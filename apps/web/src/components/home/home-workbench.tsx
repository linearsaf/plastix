'use client';

import { type ChangeEvent, type ReactNode, useRef, useState } from 'react';
import { PlateFallback } from '@/components/stage/plate-fallback.tsx';
import { StageFrame } from '@/components/stage/stage-frame.tsx';
import type { DemoMaterial, DemoPreset } from '@/lib/demo-quote.ts';
import { ConfiguratorPanel, type UserModel } from './configurator-panel.tsx';

export const MODEL_FILE_ACCEPT = '.stl,.3mf,.obj';

export interface HomeWorkbenchProps {
  /** Server-rendered headline + lede; placed top-left on desktop, first on phones. */
  hero: ReactNode;
}

/**
 * The homepage workbench and the only owner of shared state: material, preset, the visitor's
 * model and the one hidden file input. Lays out the first viewport: hero over the configurator on
 * the left, the plate stage on the right; on phones hero → stage → configurator.
 */
export function HomeWorkbench({ hero }: HomeWorkbenchProps) {
  const [material, setMaterial] = useState<DemoMaterial>('pla');
  const [preset, setPreset] = useState<DemoPreset>('standar');
  // Set once a dropped or chosen file is loaded and measured (Task 5: loadModel).
  const [userModel] = useState<UserModel>();
  const fileInput = useRef<HTMLInputElement>(null);

  function chooseFile() {
    fileInput.current?.click();
  }

  function acceptFile(_file: File) {
    // Task 5 hands the file to loadModel and sets userModel from its name and size.
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still fires a change.
    event.target.value = '';
    if (file) acceptFile(file);
  }

  return (
    <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 pt-6 pb-10 sm:px-10 lg:grid-cols-[440px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-[26px] lg:pb-[30px] xl:grid-cols-[500px_minmax(0,1fr)] xl:gap-x-[60px]">
      <div className="lg:col-start-1 lg:row-start-1 lg:pt-4">{hero}</div>

      <StageFrame
        onChooseFile={chooseFile}
        onFile={acceptFile}
        className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[clamp(600px,calc(100svh-210px),720px)]"
      >
        <PlateFallback material={material} className="w-full max-w-[680px] lg:w-[min(100cqw,160cqh)]" />
      </StageFrame>

      <ConfiguratorPanel
        material={material}
        preset={preset}
        onMaterialChange={setMaterial}
        onPresetChange={setPreset}
        onChooseFile={chooseFile}
        userModel={userModel}
        className="lg:col-start-1 lg:row-start-2 lg:self-start"
      />

      <input
        ref={fileInput}
        type="file"
        accept={MODEL_FILE_ACCEPT}
        hidden
        tabIndex={-1}
        onChange={handleInput}
      />
    </div>
  );
}
