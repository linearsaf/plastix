'use client';

import { ChevronDown, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type CSSProperties, useEffect, useId, useRef } from 'react';
import type { StageMode } from '@/components/stage/stage-frame.tsx';
import { Segmented } from '@/components/ui/segmented.tsx';
import { focusRing } from '@/components/ui/tone.ts';
import { useRovingRadio } from '@/components/ui/use-roving-radio.ts';
import { cx } from '@/lib/cx.ts';
import type { Catalog, CatalogFilament } from '@/lib/workspace/api.ts';
import type { Item, Settings } from '@/lib/workspace/items.ts';

export interface MaterialColorDockProps {
  item: Item;
  catalog: Catalog;
  stageMode: StageMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (settings: Settings) => void;
  /** Syncs the 3D scene's idle sway pause while the popover is open. */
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
 * Bottom-right dock on the /unggah 3D build plate combining DB-backed Material and Colour selection.
 * Changing material triggers a re-slice; changing colour only re-prices.
 */
export function MaterialColorDock({
  item,
  catalog,
  stageMode,
  open,
  onOpenChange,
  onChange,
  onHoldChange,
}: MaterialColorDockProps) {
  const t = useTranslations('workspace.settings');
  const dialogId = useId();
  const titleId = useId();
  const colorLabelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const dark = stageMode === 'dark';
  const material = catalog.materials.find((m) => m.code === item.materialCode) ?? catalog.materials[0];
  const filaments = material?.filaments ?? [];
  const chosen = filaments.find((f) => f.id === item.filamentId);
  const activeFilament = chosen ?? filaments[0];

  const { itemProps } = useRovingRadio(
    filaments.map((f) => f.id),
    item.filamentId ?? '',
    (filamentId) => onChange({ filamentId }),
  );

  useEffect(() => {
    onHoldChange?.(open);
    return () => onHoldChange?.(false);
  }, [open, onHoldChange]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.scrollIntoView?.({ block: 'nearest' });
    panelRef.current
      ?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')
      ?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onOpenChange(false);
    };
    const onResize = () => onOpenChange(false);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, onOpenChange]);

  function close(refocus: boolean) {
    onOpenChange(false);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }

  if (!material) return null;

  const summary = activeFilament ? `${material.name} · ${activeFilament.colorName}` : material.name;
  const buttonLabel = activeFilament
    ? `${t('materialColor')}: ${material.name}, ${activeFilament.colorName}`
    : `${t('materialColor')}: ${material.name}`;

  return (
    <div className="relative z-10 mt-3 flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        data-squircle={14}
        aria-label={buttonLabel}
        title={buttonLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => onOpenChange(!open)}
        className={cx(
          'sq-tile inline-flex cursor-pointer items-center gap-2 border px-3 py-1.5 shadow-sm',
          'transition-[border-color,background-color,box-shadow] duration-(--duration-fast) ease-out',
          dark
            ? 'border-ink-soft/40 bg-stage-dark-badge/95 text-paper hover:border-glacier'
            : 'border-line bg-raised/95 text-ink hover:border-glacier-deep',
          open && (dark ? 'border-glacier ring-2 ring-glacier/50' : 'border-ink ring-2 ring-ink/20'),
          dark ? focusRing.dark : focusRing.paper,
        )}
      >
        <span
          aria-hidden="true"
          className={cx(
            'font-mono text-[11px] tracking-[0.06em] whitespace-nowrap uppercase',
            dark ? 'text-paper/70' : 'text-ink-soft',
          )}
        >
          {t('dockButton', { material: material.name })}
        </span>
        {activeFilament && (
          <span
            aria-hidden="true"
            data-squircle={7}
            className={cx(
              'sq-swatch size-6 shrink-0 border',
              dark ? 'border-paper/30' : 'border-line-strong',
            )}
            style={filamentSwatchStyle(activeFilament)}
          />
        )}
        <ChevronDown
          aria-hidden="true"
          className={cx(
            'size-3.5 shrink-0 transition-transform duration-(--duration-fast) ease-out',
            open && 'rotate-180',
            dark ? 'text-paper/70' : 'text-ink-soft',
          )}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          id={dialogId}
          role="dialog"
          data-squircle={16}
          aria-labelledby={titleId}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            close(true);
          }}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && !event.currentTarget.contains(next)) close(false);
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
              <p id={titleId} className="text-[13px] font-semibold leading-5">
                {t('dockCaption')}
              </p>
              <p className={cx('font-mono text-[11px] leading-4', dark ? 'text-paper/70' : 'text-ink-soft')}>
                {summary}
              </p>
            </div>
            <button
              type="button"
              data-squircle={8}
              onClick={() => close(true)}
              aria-label={t('closePicker')}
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

          <Segmented
            tone={dark ? 'dark' : 'paper'}
            label={t('material')}
            options={catalog.materials.map((m) => ({ id: m.code, label: m.name }))}
            value={item.materialCode}
            onChange={(materialCode) => onChange({ materialCode })}
          />

          {filaments.length > 0 && (
            <div className="flex flex-col gap-2">
              <span
                id={colorLabelId}
                className={cx(
                  'font-mono text-[11px] font-semibold tracking-[0.06em] uppercase',
                  dark ? 'text-paper/70' : 'text-ink-soft',
                )}
              >
                {chosen ? t('colorName', { name: chosen.colorName }) : t('color')}
              </span>
              <div
                role="radiogroup"
                aria-labelledby={colorLabelId}
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
              >
                {filaments.map((filament) => {
                  const radio = itemProps(filament.id);
                  const checked = filament.id === item.filamentId;
                  return (
                    <button
                      key={filament.id}
                      type="button"
                      data-squircle={10}
                      {...radio}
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
            </div>
          )}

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
