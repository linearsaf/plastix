'use client';

import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';
import type { LibrarySortKey } from '@/lib/server/library.ts';

export interface LibrarySortProps {
  value: LibrarySortKey;
  hasQuery: boolean;
  onChange: (next: LibrarySortKey) => void;
}

const ALL_OPTIONS: readonly LibrarySortKey[] = ['relevansi', 'populer', 'terbaru', 'harga_asc', 'harga_desc'];

export function LibrarySort({ value, hasQuery, onChange }: LibrarySortProps) {
  const t = useTranslations('library.sort');
  const options = hasQuery ? ALL_OPTIONS : ALL_OPTIONS.filter((opt) => opt !== 'relevansi');

  return (
    <fieldset
      aria-label={t('label')}
      className="sq-control m-0 inline-flex max-w-full flex-wrap items-center gap-1 border border-line bg-paper p-1"
    >
      {options.map((option) => {
        const active = value === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={cx(
              'sq-badge h-8 cursor-pointer px-3 text-[13px] font-medium transition-colors duration-(--duration-fast)',
              active ? 'bg-ink text-raised' : 'bg-transparent text-ink-soft hover:text-ink',
            )}
          >
            {t(option)}
          </button>
        );
      })}
    </fieldset>
  );
}
