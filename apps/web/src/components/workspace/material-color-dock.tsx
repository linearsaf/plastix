'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import type { StageMode } from '@/components/stage/stage-frame.tsx';
import { focusRing } from '@/components/ui/tone.ts';
import { useRovingRadio } from '@/components/ui/use-roving-radio.ts';
import { cx } from '@/lib/cx.ts';
import type { Catalog, CatalogFilament } from '@/lib/workspace/api.ts';
import type { Item, Settings } from '@/lib/workspace/items.ts';

type OpenPanel = { kind: 'material' } | { kind: 'color'; slot: number } | null;

export interface MaterialColorDockProps {
  item: Item;
  catalog: Catalog;
  stageMode: StageMode;
  /** Resolved filament per slot (length 1 for single colour; > 1 for multi-colour AMS preview). */
  slotFilaments?: readonly CatalogFilament[] | undefined;
  /** Slot carrying the most geometry: changing this slot also sets `filamentId` for pricing. */
  primarySlot?: number | undefined;
  /** True when the model has multiple slots and the material supports multi-colour printing. */
  multi?: boolean | undefined;
  onChange: (settings: Settings) => void;
  /** Syncs the 3D scene's idle sway pause while either popover is open. */
  onHoldChange?: ((open: boolean) => void) | undefined;
}

/** Swatch fill from Filament.colorHex data (translucent materials mix toward transparent). */
function filamentSwatchStyle(filament: CatalogFilament): CSSProperties {
  return {
    backgroundColor: filament.translucent
      ? `color-mix(in srgb, ${filament.colorHex} 55%, transparent)`
      : filament.colorHex,
  };
}

/**
 * Bottom-right dock on the /unggah 3D build plate with separate triggers:
 * clicking the material text opens the Material modal; clicking a colour swatch opens the Colour
 * modal (per slot on multi-colour models). Picking any option applies it and closes immediately.
 */
export function MaterialColorDock({
  item,
  catalog,
  stageMode,
  slotFilaments,
  primarySlot = 0,
  multi = false,
  onChange,
  onHoldChange,
}: MaterialColorDockProps) {
  const t = useTranslations('workspace.settings');
  const materialDialogId = useId();
  const materialTitleId = useId();
  const colorDialogId = useId();
  const colorTitleId = useId();
  const materialTriggerRef = useRef<HTMLButtonElement>(null);
  const colorTriggerRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);

  const dark = stageMode === 'dark';
  const material = catalog.materials.find((m) => m.code === item.materialCode) ?? catalog.materials[0];
  const filaments = material?.filaments ?? [];
  const chosen = filaments.find((f) => f.id === item.filamentId);
  const fallbackFilament = chosen ?? filaments[0];
  const resolvedSlots =
    slotFilaments && slotFilaments.length > 0 ? slotFilaments : fallbackFilament ? [fallbackFilament] : [];
  const activeColorSlot = openPanel?.kind === 'color' ? openPanel.slot : 0;
  const activeSlotFilament = resolvedSlots[activeColorSlot] ?? fallbackFilament;

  const { itemProps: materialItemProps } = useRovingRadio(
    catalog.materials.map((m) => m.code),
    item.materialCode,
    (materialCode) => onChange({ materialCode }),
  );

  const colorValue = multi ? (activeSlotFilament?.id ?? '') : (item.filamentId ?? '');

  const { itemProps: colorItemProps } = useRovingRadio(
    filaments.map((f) => f.id),
    colorValue,
    (filamentId) => {
      const targetSlot = multi ? activeColorSlot : primarySlot;
      const nextSlots = resolvedSlots.map((f, index) =>
        index === targetSlot ? filamentId : (item.slotFilamentIds?.[index] ?? f.id),
      );
      if (!multi || targetSlot === primarySlot) {
        onChange({ filamentId, slotFilamentIds: nextSlots });
      } else {
        onChange({ slotFilamentIds: nextSlots });
      }
    },
  );

  useEffect(() => {
    onHoldChange?.(openPanel !== null);
    return () => onHoldChange?.(false);
  }, [openPanel, onHoldChange]);

  useEffect(() => {
    if (openPanel === null) return;
    panelRef.current?.scrollIntoView?.({ block: 'nearest' });
    const target =
      panelRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
      panelRef.current?.querySelector<HTMLElement>('[role="radio"]');
    target?.focus({ preventScroll: true });
  }, [openPanel]);

  useEffect(() => {
    if (openPanel === null) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        panelRef.current?.contains(target) ||
        materialTriggerRef.current?.contains(target) ||
        colorTriggerRefs.current.some((ref) => ref?.contains(target))
      ) {
        return;
      }
      setOpenPanel(null);
    };
    const onResize = () => setOpenPanel(null);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [openPanel]);

  function close(refocus: boolean) {
    const trigger =
      openPanel?.kind === 'material'
        ? materialTriggerRef.current
        : openPanel?.kind === 'color'
          ? colorTriggerRefs.current[openPanel.slot]
          : null;
    setOpenPanel(null);
    if (refocus) trigger?.focus({ preventScroll: true });
  }

  function isTriggerTarget(node: Node | null): boolean {
    if (!node) return false;
    return (
      Boolean(materialTriggerRef.current?.contains(node)) ||
      colorTriggerRefs.current.some((ref) => ref?.contains(node))
    );
  }

  if (!material) return null;

  const materialButtonLabel = t('dockMaterialButton', { material: material.name });

  return (
    <div className="relative z-10 mt-3 flex justify-end">
      <fieldset
        aria-label={t('materialColor')}
        data-squircle={14}
        className={cx(
          'sq-tile inline-flex items-center gap-2 border px-3 py-1.5 shadow-sm',
          dark ? 'border-ink-soft/40 bg-stage-dark-badge/95 text-paper' : 'border-line bg-raised/95 text-ink',
        )}
      >
        <button
          ref={materialTriggerRef}
          type="button"
          data-squircle={8}
          aria-label={materialButtonLabel}
          title={materialButtonLabel}
          aria-haspopup="dialog"
          aria-expanded={openPanel?.kind === 'material'}
          aria-controls={openPanel?.kind === 'material' ? materialDialogId : undefined}
          onClick={() => setOpenPanel((cur) => (cur?.kind === 'material' ? null : { kind: 'material' }))}
          className={cx(
            'sq-badge inline-flex cursor-pointer items-center gap-1.5 px-1.5 py-1 pointer-coarse:py-1.5',
            'transition-[background-color,box-shadow] duration-(--duration-fast) ease-out',
            dark ? 'hover:bg-paper/10' : 'hover:bg-ink/8',
            openPanel?.kind === 'material' &&
              (dark
                ? 'bg-paper/12 ring-2 ring-glacier ring-offset-1'
                : 'bg-ink/8 ring-2 ring-ink ring-offset-1'),
            dark ? focusRing.dark : focusRing.paper,
          )}
        >
          <span
            aria-hidden="true"
            className={cx(
              'font-mono text-[11px] tracking-[0.06em] whitespace-nowrap uppercase',
              dark ? 'text-paper/65' : 'text-ink-soft',
            )}
          >
            {t('dockMaterialLabel')}
          </span>
          <span
            aria-hidden="true"
            className={cx(
              'font-mono text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap uppercase',
              dark ? 'text-paper' : 'text-ink',
            )}
          >
            {material.name}
          </span>
        </button>

        {resolvedSlots.length > 0 && (
          <div className="flex items-center gap-1.5">
            {resolvedSlots.map((slotFil, slot) => {
              const expanded = openPanel?.kind === 'color' && openPanel.slot === slot;
              const label = multi
                ? t('dockSlotColorButton', { slot: slot + 1, color: slotFil.colorName })
                : t('dockColorButton', { color: slotFil.colorName });
              return (
                <button
                  // Slots are positional (0..3).
                  // biome-ignore lint/suspicious/noArrayIndexKey: positional AMS slots.
                  key={slot}
                  ref={(node) => {
                    colorTriggerRefs.current[slot] = node;
                  }}
                  type="button"
                  data-squircle={7}
                  aria-label={label}
                  title={label}
                  aria-haspopup="dialog"
                  aria-expanded={expanded}
                  aria-controls={expanded ? colorDialogId : undefined}
                  onClick={() =>
                    setOpenPanel((cur) =>
                      cur?.kind === 'color' && cur.slot === slot ? null : { kind: 'color', slot },
                    )
                  }
                  style={filamentSwatchStyle(slotFil)}
                  className={cx(
                    'sq-swatch size-6 shrink-0 cursor-pointer border transition-transform duration-(--duration-fast) ease-out hover:scale-105 pointer-coarse:size-9',
                    dark ? 'border-paper/30' : 'border-line-strong',
                    expanded &&
                      (dark ? 'ring-2 ring-glacier ring-offset-1' : 'ring-2 ring-ink ring-offset-1'),
                    dark ? focusRing.dark : focusRing.paper,
                  )}
                />
              );
            })}
          </div>
        )}
      </fieldset>

      {openPanel?.kind === 'material' && (
        <div
          ref={panelRef}
          id={materialDialogId}
          role="dialog"
          data-squircle={16}
          aria-labelledby={materialTitleId}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            close(true);
          }}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && !event.currentTarget.contains(next) && !isTriggerTarget(next)) {
              close(false);
            }
          }}
          className={cx(
            'sq-group absolute right-0 bottom-full z-20 mb-2 flex w-[min(320px,100%)] scroll-mt-20 scroll-mb-4 flex-col gap-3 border p-3.5',
            dark
              ? 'border-ink-soft/40 bg-stage-dark-badge text-paper shadow-pop-dark'
              : 'border-line-strong bg-raised text-ink shadow-pop',
            'transition-[opacity,translate] duration-(--duration-fast) ease-out starting:translate-y-1 starting:opacity-0',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p id={materialTitleId} className="text-[13px] font-semibold leading-5">
                {t('material')}
              </p>
              <p className={cx('font-mono text-[11px] leading-4', dark ? 'text-paper/70' : 'text-ink-soft')}>
                {material.name}
              </p>
            </div>
            <button
              type="button"
              data-squircle={8}
              onClick={() => close(true)}
              aria-label={t('closeMaterialPicker')}
              className={cx(
                'sq-badge -mt-1 -mr-1 grid size-8 shrink-0 cursor-pointer place-items-center pointer-coarse:size-11',
                'transition-colors duration-(--duration-fast) ease-out',
                dark ? 'text-paper/70 hover:text-paper' : 'text-ink-soft hover:text-ink',
                dark ? focusRing.dark : focusRing.paper,
              )}
            >
              <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </button>
          </div>

          <div
            role="radiogroup"
            aria-labelledby={materialTitleId}
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
          >
            {catalog.materials.map((entry) => {
              const radio = materialItemProps(entry.code);
              const checked = entry.code === item.materialCode;
              return (
                <button
                  key={entry.code}
                  type="button"
                  data-squircle={10}
                  {...radio}
                  onClick={() => {
                    radio.onClick();
                    close(true);
                  }}
                  className={cx(
                    'sq-mark flex h-10 min-w-0 cursor-pointer items-center justify-center border px-2.5 text-center text-[13px] font-semibold leading-none pointer-coarse:h-11',
                    'transition-[background-color,border-color,box-shadow] duration-(--duration-fast) ease-out',
                    checked
                      ? dark
                        ? 'border-glacier bg-glacier/20 text-paper'
                        : 'border-ink bg-glacier/30 text-ink'
                      : dark
                        ? 'border-paper/15 text-paper hover:border-glacier hover:bg-paper/10'
                        : 'border-line text-ink hover:border-glacier-deep hover:bg-paper',
                    dark ? focusRing.dark : focusRing.paper,
                  )}
                >
                  <span className="truncate">{entry.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {openPanel?.kind === 'color' && filaments.length > 0 && (
        <div
          ref={panelRef}
          id={colorDialogId}
          role="dialog"
          data-squircle={16}
          aria-labelledby={colorTitleId}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            close(true);
          }}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && !event.currentTarget.contains(next) && !isTriggerTarget(next)) {
              close(false);
            }
          }}
          className={cx(
            'sq-group absolute right-0 bottom-full z-20 mb-2 flex w-[min(380px,100%)] scroll-mt-20 scroll-mb-4 flex-col gap-3 border p-3.5',
            dark
              ? 'border-ink-soft/40 bg-stage-dark-badge text-paper shadow-pop-dark'
              : 'border-line-strong bg-raised text-ink shadow-pop',
            'transition-[opacity,translate] duration-(--duration-fast) ease-out starting:translate-y-1 starting:opacity-0',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p id={colorTitleId} className="text-[13px] font-semibold leading-5">
                {multi ? t('slotColorTitle', { slot: activeColorSlot + 1 }) : t('color')}
              </p>
              <p className={cx('font-mono text-[11px] leading-4', dark ? 'text-paper/70' : 'text-ink-soft')}>
                {activeSlotFilament ? `${material.name} · ${activeSlotFilament.colorName}` : material.name}
              </p>
            </div>
            <button
              type="button"
              data-squircle={8}
              onClick={() => close(true)}
              aria-label={t('closeColorPicker')}
              className={cx(
                'sq-badge -mt-1 -mr-1 grid size-8 shrink-0 cursor-pointer place-items-center pointer-coarse:size-11',
                'transition-colors duration-(--duration-fast) ease-out',
                dark ? 'text-paper/70 hover:text-paper' : 'text-ink-soft hover:text-ink',
                dark ? focusRing.dark : focusRing.paper,
              )}
            >
              <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </button>
          </div>

          <div
            role="radiogroup"
            aria-labelledby={colorTitleId}
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
          >
            {filaments.map((filament) => {
              const radio = colorItemProps(filament.id);
              const checked = multi
                ? filament.id === activeSlotFilament?.id
                : filament.id === item.filamentId;
              return (
                <button
                  key={filament.id}
                  type="button"
                  data-squircle={10}
                  {...radio}
                  onClick={() => {
                    radio.onClick();
                    close(true);
                  }}
                  aria-label={filament.colorName}
                  title={filament.colorName}
                  className={cx(
                    'sq-mark flex h-10 min-w-0 cursor-pointer items-center gap-2 border px-2 text-left text-[13px] font-semibold leading-none pointer-coarse:h-11',
                    'transition-[background-color,border-color,box-shadow] duration-(--duration-fast) ease-out',
                    checked
                      ? dark
                        ? 'border-glacier bg-glacier/20 text-paper'
                        : 'border-ink bg-glacier/30 text-ink'
                      : dark
                        ? 'border-paper/15 text-paper hover:border-glacier hover:bg-paper/10'
                        : 'border-line text-ink hover:border-glacier-deep hover:bg-paper',
                    dark ? focusRing.dark : focusRing.paper,
                  )}
                >
                  <span
                    aria-hidden="true"
                    data-squircle={7}
                    className={cx(
                      'sq-swatch size-4 shrink-0 border',
                      dark ? 'border-paper/30' : 'border-line-strong',
                    )}
                    style={filamentSwatchStyle(filament)}
                  />
                  <span className="line-clamp-2 min-w-0 leading-[1.15]">{filament.colorName}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-1">
            <p className={cx('text-[12px] leading-4 text-pretty', dark ? 'text-paper/70' : 'text-ink-soft')}>
              {chosen ? t('colorChosen') : t('colorDefault', { material: material.name })}
            </p>
            {item.source?.painted && (
              <p
                className={cx('text-[12px] leading-4 text-pretty', dark ? 'text-paper/70' : 'text-ink-soft')}
              >
                {t('painted')}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
