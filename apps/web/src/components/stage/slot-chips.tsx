'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type CSSProperties, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { focusRing } from '@/components/ui/tone.ts';
import { useRovingRadio } from '@/components/ui/use-roving-radio.ts';
import { cx } from '@/lib/cx.ts';
import { DEMO_FILAMENTS, type DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import { isMulticolor, shownSlots, slotColor } from '@/lib/model-colors.ts';
import type { StageMode } from './stage-frame.tsx';

const LIST_GAP = 8;
const LIST_PADDING = 24;
const CELL_WIDTH = 92;
const CELL_GAP = 6;
const ROW_HEIGHT = 46;
const LIST_HEADER = 64;

/** A filament swatch: its stock colour (translucent when clear); callers add a hairline so black and white both read. */
function swatchStyle({ hex, clear }: DemoFilament): CSSProperties {
  return { backgroundColor: clear ? `color-mix(in srgb, ${hex} 45%, transparent)` : hex };
}

interface ColorListProps {
  id: string;
  slot: number;
  material: DemoMaterial;
  value: string;
  stageMode: StageMode;
  style: CSSProperties;
  columns: number;
  onPick: (colorId: string) => void;
  onClose: (refocus: boolean) => void;
  panel: RefObject<HTMLDivElement | null>;
}

/** The open colour list: a small non-modal dialog holding a radiogroup of the material's sample colours. */
function ColorList({
  id,
  slot,
  material,
  value,
  stageMode,
  style,
  columns,
  onPick,
  onClose,
  panel,
}: ColorListProps) {
  const t = useTranslations('home.stage.slots');
  const titleId = useId();
  const colours = DEMO_FILAMENTS[material];
  const code = material.toUpperCase();
  const { itemProps } = useRovingRadio(
    colours.map((c) => c.id),
    value,
    onPick,
  );
  const dark = stageMode === 'dark';

  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest' });
    panel.current
      ?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')
      ?.focus({ preventScroll: true });
  }, [panel]);

  return (
    <div
      ref={panel}
      id={id}
      role="dialog"
      data-squircle={14}
      aria-labelledby={titleId}
      style={style}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose(true);
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next)) onClose(false);
      }}
      className={cx(
        'sq-tile absolute z-20 flex scroll-mt-20 scroll-mb-4 flex-col gap-2.5 border p-3',
        dark
          ? 'border-ink-soft/40 bg-stage-dark-badge text-paper shadow-pop-dark'
          : 'border-line-strong bg-raised text-ink shadow-pop',
        'transition-[opacity,translate] duration-(--duration-fast) ease-out starting:translate-y-1 starting:opacity-0',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p id={titleId} className="text-[13px] font-semibold leading-5">
            {t('dialog', { slot: slot + 1, material: code })}
          </p>
          <p className={cx('text-[12px] leading-4', dark ? 'text-paper/70' : 'text-ink-soft')}>
            {t('sample')}
          </p>
        </div>
        <button
          type="button"
          data-squircle={8}
          onClick={() => onClose(true)}
          aria-label={t('close')}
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
        aria-labelledby={titleId}
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {colours.map((colour) => {
          const radio = itemProps(colour.id);
          const checked = colour.id === value;
          return (
            <button
              key={colour.id}
              type="button"
              data-squircle={10}
              {...radio}
              onClick={() => {
                radio.onClick();
                onClose(true);
              }}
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
                style={swatchStyle(colour)}
              />
              <span className="line-clamp-2 min-w-0 leading-[1.15]">{colour.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface SlotChipsProps {
  material: DemoMaterial;
  /** Colour id per AMS slot (every slot of the model; a single-colour material shows slot 1 only). */
  slots: readonly string[];
  /** Slot a single-colour material prints in: its chip stands for this slot, not slot 1. */
  primary?: number;
  /** The filament each slot shows when it is not a stock colour (the homepage sample's own). */
  slotFilaments?: readonly DemoFilament[] | undefined;
  stageMode?: StageMode;
  onChange: (slot: number, colorId: string) => void;
  /** A colour list opened or closed: the stage keeps the plate still while one is open. */
  onOpenChange?: (open: boolean) => void;
}

/**
 * Upright filament swatch dock in the bottom-right of the stage: `WARNA · {material}` and one
 * squircle swatch per active AMS slot. A swatch opens the material's sample colours.
 */
export function SlotChips({
  material,
  slots,
  primary = 0,
  slotFilaments,
  stageMode = 'light',
  onChange,
  onOpenChange,
}: SlotChipsProps) {
  const t = useTranslations('home.stage.slots');
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const chips = useRef<(HTMLButtonElement | null)[]>([]);
  const listId = useId();
  const [open, setOpen] = useState<number>();
  const [place, setPlace] = useState<CSSProperties>({});
  const [columns, setColumns] = useState(2);
  const [announcement, setAnnouncement] = useState('');
  const shown = shownSlots(material, slots, primary);
  const realSlot = (position: number) => (isMulticolor(material) ? position : primary);
  const code = material.toUpperCase();
  const openSlot = open !== undefined && open < shown.length ? open : undefined;
  const dark = stageMode === 'dark';

  function close(refocus: boolean) {
    const slot = openSlot;
    setOpen(undefined);
    if (refocus && slot !== undefined) chips.current[slot]?.focus();
  }

  function placeList(slot: number) {
    const chip = chips.current[slot];
    const box = container.current;
    if (!chip || !box) return;
    const c = chip.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const stageWidth = box.parentElement?.getBoundingClientRect().width ?? b.width;
    const count = DEMO_FILAMENTS[material].length;
    const cols = Math.min(count, stageWidth >= 420 ? 4 : stageWidth >= 300 ? 3 : 2);
    const width = LIST_PADDING + cols * CELL_WIDTH + (cols - 1) * CELL_GAP;
    const height = LIST_HEADER + Math.ceil(count / cols) * ROW_HEIGHT;
    const right = Math.max(0, b.right - c.right);
    const floor = Math.min(
      window.innerHeight,
      box.closest('section')?.getBoundingClientRect().bottom ?? window.innerHeight,
    );
    const below = b.bottom + LIST_GAP + height <= floor - 8;
    setColumns(cols);
    setPlace(
      below ? { width, right, top: b.height + LIST_GAP } : { width, right, bottom: b.height + LIST_GAP },
    );
  }

  function toggle(slot: number) {
    if (openSlot === slot) return close(true);
    placeList(slot);
    setOpen(slot);
  }

  function pick(slot: number, colorId: string) {
    const colour = DEMO_FILAMENTS[material].find((c) => c.id === colorId);
    if (!colour) return;
    onChange(realSlot(slot), colorId);
    setAnnouncement(t('announce', { slot: realSlot(slot) + 1, color: colour.label }));
  }

  const isOpen = openSlot !== undefined;
  useEffect(() => {
    onOpenChange?.(isOpen);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (openSlot === undefined) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || chips.current[openSlot]?.contains(target)) return;
      setOpen(undefined);
    };
    const onResize = () => setOpen(undefined);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [openSlot]);

  return (
    <div ref={container} className="relative z-10 mt-3 flex justify-end">
      <fieldset
        aria-label={t('label', { material: code })}
        data-squircle={14}
        className={cx(
          'sq-tile inline-flex items-center gap-2 border px-3 py-1.5 shadow-sm',
          dark ? 'border-ink-soft/40 bg-stage-dark-badge/95 text-paper' : 'border-line bg-raised/95 text-ink',
        )}
      >
        <span
          aria-hidden="true"
          className={cx(
            'font-mono text-[11px] tracking-[0.06em] whitespace-nowrap uppercase',
            dark ? 'text-paper/70' : 'text-ink-soft',
          )}
        >
          {t('caption', { material: code })}
        </span>
        <div className="flex items-center gap-1.5">
          {shown.map((_, slot) => {
            const colour =
              slotFilaments?.[realSlot(slot)] ?? slotColor(material, slots, realSlot(slot), primary);
            const name = t('chip', { slot: realSlot(slot) + 1, color: colour.label });
            const expanded = openSlot === slot;
            return (
              <button
                // Slots are positions, not items: their order never changes.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above.
                key={slot}
                ref={(node) => {
                  chips.current[slot] = node;
                }}
                type="button"
                data-squircle={7}
                aria-label={name}
                title={name}
                aria-haspopup="dialog"
                aria-expanded={expanded}
                aria-controls={expanded ? listId : undefined}
                onClick={() => toggle(slot)}
                style={swatchStyle(colour)}
                className={cx(
                  'sq-swatch size-6 cursor-pointer border transition-transform duration-(--duration-fast) ease-out hover:scale-105 pointer-coarse:size-9',
                  dark ? 'border-paper/30' : 'border-line-strong',
                  expanded && (dark ? 'ring-2 ring-glacier ring-offset-1' : 'ring-2 ring-ink ring-offset-1'),
                  dark ? focusRing.dark : focusRing.paper,
                )}
              />
            );
          })}
        </div>
      </fieldset>

      {openSlot !== undefined && (
        <ColorList
          id={listId}
          slot={realSlot(openSlot)}
          material={material}
          value={slotColor(material, slots, realSlot(openSlot), primary).id}
          stageMode={stageMode}
          style={place}
          columns={columns}
          onPick={(colorId) => pick(openSlot, colorId)}
          onClose={close}
          panel={panel}
        />
      )}

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
  );
}
