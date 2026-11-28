'use client';

import { FileUp, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PlateStage } from '@/components/stage/plate-stage.tsx';
import { Button } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import type { DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import type { LoadedModel } from '@/lib/load-model.ts';
import type { Axis } from '@/lib/model/orient.ts';
import { dominantSlot, nearestByHex } from '@/lib/model-colors.ts';
import { fitsPlate, megabytes } from '@/lib/model-state.ts';
import type { Catalog, CatalogFilament } from '@/lib/workspace/api.ts';
import type { Item, Settings } from '@/lib/workspace/items.ts';
import { stageChecks } from '@/lib/workspace/view.ts';
import { Dropzone, useFileDrop } from './dropzone.tsx';
import { MaterialColorDock } from './material-color-dock.tsx';
import { OrientationTools } from './orientation-tools.tsx';
import type { Intake } from './use-intake.ts';

/** Desktop stage height (definite: the plate sizes itself in container units). */
const STAGE_HEIGHT = 'lg:h-[clamp(560px,calc(100svh-270px),660px)]';

const LOAD_ERROR_KEY = {
  'unsupported-format': 'unsupportedFormat',
  'too-large': 'tooLarge',
  'parse-failed': 'parseFailed',
  'empty-geometry': 'emptyGeometry',
  'too-many-colors': 'tooManyColors',
} as const;

function toDemoFilament(filament: CatalogFilament): DemoFilament {
  return {
    id: filament.slug,
    label: filament.colorName,
    hex: filament.colorHex,
    clear: filament.translucent,
    finish: filament.finish,
  };
}

function resolveSlotFilaments(
  catalog: Catalog | undefined,
  item: Item,
  preview: LoadedModel | undefined,
):
  | {
      multi: boolean;
      primary: number;
      slotFilaments: CatalogFilament[];
      demoFilaments: DemoFilament[];
    }
  | undefined {
  const material = catalog?.materials.find((m) => m.code === item.materialCode);
  if (!material || material.filaments.length === 0) return undefined;
  const primary = preview ? dominantSlot(preview.parts) : 0;
  const slotCount = Math.max(1, preview?.slotCount ?? 1);
  const multi = slotCount > 1 && material.supportsMultiColor;
  const filaments = material.filaments;

  const slotFilaments = Array.from({ length: multi ? slotCount : 1 }, (_, index) => {
    const slot = multi ? index : primary;
    if (slot === primary && item.filamentId) {
      const picked = filaments.find((f) => f.id === item.filamentId);
      if (picked) return picked;
    }
    const savedId = item.slotFilamentIds?.[slot];
    if (savedId) {
      const saved = filaments.find((f) => f.id === savedId);
      if (saved) return saved;
    }
    const fileHex = slotCount > 1 ? preview?.slotColors[slot] : undefined;
    if (fileHex) return nearestByHex(filaments, fileHex);
    return filaments[slot % filaments.length] as CatalogFilament;
  });

  return {
    multi,
    primary,
    slotFilaments,
    demoFilaments: slotFilaments.map(toDemoFilament),
  };
}

export interface WorkspaceStageProps {
  selected: Item | undefined;
  selectedName: string;
  preview: LoadedModel | undefined;
  catalog: Catalog | undefined;
  rights: boolean;
  onRightsChange: (checked: boolean) => void;
  onChange: (settings: Settings) => void;
  intake: Pick<Intake, 'waiting' | 'reading' | 'error' | 'add' | 'dismissError'>;
  /** Opens the picker; `replace` puts the file in that item's place. */
  onChoose: (replace?: string) => void;
  onAuto: () => void;
  onRotate: (axis: Axis) => void;
  onReset: () => void;
}

/**
 * The right-hand column: the dropzone while there is nothing yet, the P1S plate with the selected
 * item (its own colour, its real checks) and the orientation tools once there is, and after a
 * reload without the file a clear "pilih file lagi untuk melihat model".
 */
export function WorkspaceStage({
  selected,
  selectedName,
  preview,
  catalog,
  rights,
  onRightsChange,
  onChange,
  intake,
  onChoose,
  onAuto,
  onRotate,
  onReset,
}: WorkspaceStageProps) {
  const t = useTranslations('workspace');
  const tStage = useTranslations('home.stage');
  const { dragging, handlers } = useFileDrop((files) => intake.add(files), rights);

  const loadNotice = intake.error && (
    <div
      role="alert"
      data-squircle={12}
      className="sq-control flex max-w-[460px] items-start gap-3 border border-fail/40 bg-raised px-3.5 py-2.5 text-left text-[13px] leading-5 text-ink shadow-sm"
    >
      <span aria-hidden="true" className="mt-[6px] size-2 shrink-0 rounded-[2px] bg-fail" />
      <p className="min-w-0 flex-1">
        {tStage(`errors.${LOAD_ERROR_KEY[intake.error.code]}`, {
          name: intake.error.name,
          size: megabytes(intake.error.bytes ?? 0),
        })}
      </p>
      <button
        type="button"
        onClick={intake.dismissError}
        aria-label={t('drop.dismiss')}
        className="-my-1 -mr-1 grid size-8 shrink-0 cursor-pointer place-items-center text-ink-soft hover:text-ink focus-visible:outline-glacier-deep"
      >
        <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
      </button>
    </div>
  );

  let stage: React.ReactNode;
  if (!selected) {
    stage = (
      <Dropzone
        rightsConfirmed={rights}
        onRightsChange={onRightsChange}
        onFiles={(files) => intake.add(files)}
        onChooseFile={() => onChoose()}
        waiting={intake.waiting}
        reading={intake.reading}
        notice={loadNotice}
        className={STAGE_HEIGHT}
      />
    );
  } else if (!preview) {
    // After a reload the quote is back but the file is not: say how to see the model again.
    stage = (
      <section
        aria-label={t('drop.label')}
        data-squircle={32}
        {...handlers}
        className={cx(
          'sq-stage stage-light relative flex min-h-[min(100vw,480px)] flex-col items-center justify-center gap-4 px-4 py-10 text-center shadow-card',
          'outline-2 outline-transparent -outline-offset-8',
          dragging && 'outline-dashed outline-racing',
          STAGE_HEIGHT,
        )}
      >
        <FileUp aria-hidden="true" className="size-8 text-racing" strokeWidth={1.5} />
        {intake.reading ? (
          <p className="font-mono text-[12px] text-ink-soft">{t('drop.reading', { name: intake.reading })}</p>
        ) : (
          <Button
            variant="primary"
            tone="paper"
            size="lg"
            disabled={!rights}
            onClick={() => onChoose(selected.key)}
          >
            {t('result.pickAgain')}
          </Button>
        )}
        {!rights && (
          <p className="max-w-[40ch] text-[12.5px] leading-[1.45] text-ink-soft">{t('rights.required')}</p>
        )}
        {loadNotice}
      </section>
    );
  } else {
    const resolved = resolveSlotFilaments(catalog, selected, preview);
    stage = (
      <PlateStage
        material={selected.materialCode.toLowerCase() as DemoMaterial}
        slots={[]}
        onSlotChange={() => {}}
        model={preview}
        loading={intake.reading ? { name: intake.reading, progress: 0, phase: 'parse' } : undefined}
        error={intake.error}
        onFile={(file) => intake.add([file])}
        onChooseFile={() => onChoose()}
        onDismissError={intake.dismissError}
        filament={resolved?.multi ? undefined : resolved?.demoFilaments[0]}
        slotFilaments={resolved?.multi ? resolved.demoFilaments : undefined}
        extraNotes={
          selected.source?.painted
            ? [resolved?.multi ? t('settings.amsSlicing') : t('settings.painted')]
            : undefined
        }
        slotChips={false}
        renderDock={
          catalog
            ? (stageMode, onHoldChange) => (
                <MaterialColorDock
                  key={selected.key}
                  item={selected}
                  catalog={catalog}
                  stageMode={stageMode}
                  slotFilaments={resolved?.slotFilaments}
                  primarySlot={resolved?.primary}
                  multi={resolved?.multi}
                  onChange={onChange}
                  onHoldChange={onHoldChange}
                />
              )
            : undefined
        }
        checks={stageChecks(selected, fitsPlate(preview.sizeMm))}
        fileLabel={selectedName}
        className={STAGE_HEIGHT}
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-[76px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
      {stage}
      {selected && (
        <OrientationTools
          rotation={selected.rotation}
          disabled={!preview}
          onAuto={onAuto}
          onRotate={onRotate}
          onReset={onReset}
        />
      )}
    </div>
  );
}
