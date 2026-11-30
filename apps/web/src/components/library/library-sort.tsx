'use client';

import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';
import type { LibrarySortKey } from '@/lib/server/library.ts';
import { focusRing } from '../ui/tone.ts';
import { useRovingRadio } from '../ui/use-roving-radio.ts';

export interface LibrarySortProps {
  value: LibrarySortKey;
  hasQuery: boolean;
  onChange: (next: LibrarySortKey) => void;
}

const ALL_OPTIONS: readonly LibrarySortKey[] = ['relevansi', 'populer', 'terbaru', 'harga_asc', 'harga_desc'];

/**
 * Sort as a radiogroup in a horizontally scrollable track (up to five labels do not fit equal
 * columns at 360 px). Same roving-tabindex model as Segmented, 44 px targets.
 */
export function LibrarySort({ value, hasQuery, onChange }: LibrarySortProps) {
  const t = useTranslations('library.sort');
  const options = hasQuery ? ALL_OPTIONS : ALL_OPTIONS.filter((opt) => opt !== 'relevansi');
  const { itemProps } = useRovingRadio(options, value, onChange);

  return (
    <div
      role="radiogroup"
      aria-label={t('label')}
      data-squircle={16}
      className="sq-group flex max-w-full gap-1 overflow-x-auto border border-line bg-ink/[0.06] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => {
        const active = value === option;
        return (
          <button
            key={option}
            type="button"
            data-squircle={12}
            {...itemProps(option)}
            className={cx(
              'sq-control min-h-11 shrink-0 cursor-pointer px-3.5 text-[13px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-(--duration-fast) ease-out focus-visible:z-10',
              active
                ? 'bg-raised font-bold text-ink shadow-sm'
                : 'bg-transparent font-semibold text-ink-soft hover:bg-raised/60 hover:text-ink',
              focusRing.paper,
            )}
          >
            {t(option)}
          </button>
        );
      })}
    </div>
  );
}
