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

/*
 * The colour list opens right-aligned to its chip, below it (toward the viewer, off the plate, so
 * the model stays visible while it recolours), or above it when the window has no room below.
 * Up to four columns on a wide plate, three on a phone.
 */
const LIST_GAP = 6;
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
  style: CSSProperties;
  columns: number;
  onPick: (colorId: string) => void;
  onClose: (refocus: boolean) => void;
  panel: RefObject<HTMLDivElement | null>;
}

/** The open colour list: a small non-modal dialog holding a radiogroup of the material's sample colours. */
function ColorList({ id, slot, material, value, style, columns, onPick, onClose, panel }: ColorListProps) {
  const t = useTranslations('home.stage.slots');
  const titleId = useId();
  const colours = DEMO_FILAMENTS[material];
  const code = material.toUpperCase();
  const { itemProps } = useRovingRadio(
    colours.map((c) => c.id),
    value,
    onPick,
  );

  // The whole list comes into view (clear of the sticky header), then focus lands on the checked
  // colour, so arrows pick straight away.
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
        'absolute z-20 flex scroll-mt-20 scroll-mb-4 flex-col gap-2.5 border border-paper/20 bg-plum p-3 text-paper shadow-pop-dark',
        'transition-[opacity,translate] duration-(--duration-fast) ease-out starting:translate-y-1 starting:opacity-0',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p id={titleId} className="text-[13px] font-semibold leading-5">
            {t('dialog', { slot: slot + 1, material: code })}
          </p>
          <p className="text-[12px] leading-4 text-on-dark-soft">{t('sample')}</p>
        </div>
        <button
          type="button"
          onClick={() => onClose(true)}
          aria-label={t('close')}
          className={cx(
            '-mt-1.5 -mr-1.5 grid size-8 shrink-0 cursor-pointer place-items-center text-paper/70 pointer-coarse:size-11',
            'transition-colors duration-(--duration-fast) ease-out hover:text-paper',
            focusRing.dark,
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
              {...radio}
              onClick={() => {
                radio.onClick();
                onClose(true);
              }}
              className={cx(
                'flex h-10 min-w-0 cursor-pointer items-center gap-2 border px-2 text-left text-[13px] font-semibold leading-none pointer-coarse:h-11',
                'transition-[border-color,background-color] duration-(--duration-fast) ease-out',
                checked
                  ? 'border-chartreuse bg-chartreuse/10'
                  : 'border-paper/20 hover:border-paper/55 hover:bg-paper/5',
                focusRing.dark,
              )}
            >
              <span
                aria-hidden="true"
                className="size-4 shrink-0 rounded-[3px] border border-paper/30"
                style={swatchStyle(colour)}
              />
              <span className="truncate">{colour.label}</span>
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
  onChange: (slot: number, colorId: string) => void;
  /**
   * The row the stage lays flat on the plate's bed (position and perspective are written there by
   * the SVG plate or, while it shows, by the 3D scene every frame).
   */
  rowRef?: RefObject<HTMLDivElement | null>;
  /** A colour list opened or closed: the stage keeps the plate still while one is open. */
  onOpenChange?: (open: boolean) => void;
}

/**
 * Bambu Studio's colour chips on the plate: the material code and one chip per AMS slot, lying on
 * the bed in front of the plate's front edge. A chip opens the material's sample colours; picking
 * one recolours that slot's parts at once and is announced politely.
 */
export function SlotChips({ material, slots, primary = 0, onChange, rowRef, onOpenChange }: SlotChipsProps) {
  const t = useTranslations('home.stage.slots');
  const ownRow = useRef<HTMLDivElement>(null);
  const row = rowRef ?? ownRow;
  const panel = useRef<HTMLDivElement>(null);
  const chips = useRef<(HTMLButtonElement | null)[]>([]);
  const listId = useId();
  const [open, setOpen] = useState<number>();
  const [place, setPlace] = useState<CSSProperties>({});
  const [columns, setColumns] = useState(2);
  const [announcement, setAnnouncement] = useState('');
  const shown = shownSlots(material, slots, primary);
  // Chip positions are 0-based within `shown`; a single-colour chip stands for the dominant slot.
  const realSlot = (position: number) => (isMulticolor(material) ? position : primary);
  const code = material.toUpperCase();
  const openSlot = open !== undefined && open < shown.length ? open : undefined;

  function close(refocus: boolean) {
    const slot = openSlot;
    setOpen(undefined);
    if (refocus && slot !== undefined) chips.current[slot]?.focus();
  }

  function placeList(slot: number) {
    const chip = chips.current[slot];
    const box = row.current?.offsetParent;
    if (!chip || !box) return;
    const c = chip.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    // Below the whole row (it slopes down to the left), so no chip hides under the list.
    const rowBottom = chip.parentElement?.getBoundingClientRect().bottom ?? c.bottom;
    const count = DEMO_FILAMENTS[material].length;
    const columns = Math.min(count, b.width >= 420 ? 4 : b.width >= 300 ? 3 : 2);
    const width = LIST_PADDING + columns * CELL_WIDTH + (columns - 1) * CELL_GAP;
    const height = LIST_HEADER + Math.ceil(count / columns) * ROW_HEIGHT;
    const left = Math.min(Math.max(c.right - b.left - width, 0), Math.max(0, b.width - width));
    // Below only while it stays on screen and inside the stage (a phone's stage ends right under the plate).
    const floor = Math.min(
      window.innerHeight,
      box.closest('section')?.getBoundingClientRect().bottom ?? window.innerHeight,
    );
    const below = rowBottom + LIST_GAP + height <= floor - 8;
    setColumns(columns);
    setPlace(
      below
        ? { width, left, top: rowBottom - b.top + LIST_GAP }
        : { width, left, bottom: b.bottom - c.top + LIST_GAP },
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

  // Light dismiss: a press anywhere outside the list and its chip closes it; so does a resize.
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
    <>
      <div ref={row} className="pointer-events-none absolute top-0 left-0 z-[5] origin-top-left">
        <fieldset
          aria-label={t('label', { material: code })}
          className={cx(
            'pointer-events-auto absolute top-0 right-0 flex items-center justify-end gap-0.5',
            // Touch chips are 44 px; past two they would outrun a phone's plate edge, so slots 3–4
            // stack on a second row toward the plate, an AMS-like 2 × 2 by the front-right corner.
            shown.length > 2 &&
              'pointer-coarse:-mt-11 pointer-coarse:w-[130px] pointer-coarse:flex-wrap-reverse',
          )}
        >
          <span
            aria-hidden="true"
            className="pr-1.5 font-mono text-[13px] leading-none tracking-[0.06em] text-paper/80"
          >
            {code}
          </span>
          {shown.map((_, slot) => {
            const colour = slotColor(material, slots, realSlot(slot), primary);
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
                aria-label={name}
                title={name}
                aria-haspopup="dialog"
                aria-expanded={expanded}
                aria-controls={expanded ? listId : undefined}
                onClick={() => toggle(slot)}
                className={cx(
                  'group/chip grid h-9 w-10 cursor-pointer place-items-center pointer-coarse:size-11',
                  focusRing.dark,
                )}
              >
                {/* Pure colour, as on Bambu Studio's plate: the slot number lives in its name and tooltip. */}
                <span
                  aria-hidden="true"
                  style={swatchStyle(colour)}
                  className={cx(
                    'block h-[26px] w-9 rounded-[3px] border pointer-coarse:h-7',
                    'transition-[border-color,box-shadow,background-color] duration-(--duration-fast) ease-out',
                    expanded
                      ? 'border-chartreuse inset-ring inset-ring-chartreuse'
                      : 'border-paper/35 group-hover/chip:border-paper/80',
                  )}
                />
              </button>
            );
          })}
        </fieldset>
      </div>

      {openSlot !== undefined && (
        <ColorList
          id={listId}
          slot={realSlot(openSlot)}
          material={material}
          value={slotColor(material, slots, realSlot(openSlot), primary).id}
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
    </>
  );
}
