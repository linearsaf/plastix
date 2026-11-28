'use client';

import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/tone.ts';
import { cx } from '@/lib/cx.ts';
import type { Item } from '@/lib/workspace/items.ts';
import { type ItemTone, itemTone, rupiah } from '@/lib/workspace/view.ts';

export interface ObjectListProps {
  items: readonly Item[];
  selectedKey: string | undefined;
  onSelect: (key: string) => void;
  onRemove: (key: string) => void;
  onAdd: () => void;
}

const MARKER: Record<ItemTone, string> = {
  priced: 'bg-chartreuse',
  working: 'border border-chartreuse',
  attention: 'bg-coral',
  idle: 'border border-paper/50',
};

/** Name shown for an item; restored items (no file after a reload) are numbered. */
export function useItemName() {
  const t = useTranslations('workspace.list');
  return (item: Item, index: number) => item.name || t('restored', { n: index + 1 });
}

/**
 * The items on this upload: one row each (name, state marker, price once known) that selects it
 * for the stage and the settings, a remove button, and "Tambah file". One selectable row per item
 * as a list of toggle buttons (`aria-pressed`), so each row's own remove button stays reachable.
 */
export function ObjectList({ items, selectedKey, onSelect, onRemove, onAdd }: ObjectListProps) {
  const t = useTranslations('workspace.list');
  const name = useItemName();

  return (
    <div className="border-paper/16 border-b">
      <ul aria-label={t('label')} className="flex flex-col">
        {items.map((item, index) => {
          const selected = item.key === selectedKey;
          const tone = itemTone(item);
          const price =
            item.quote.state === 'done' && item.quote.result.priceIdr !== undefined
              ? `Rp ${rupiah.format(item.quote.result.priceIdr)}`
              : undefined;
          return (
            <li
              key={item.key}
              className={cx('flex items-stretch border-paper/16 border-b', selected && 'bg-paper/10')}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(item.key)}
                className={cx(
                  'flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-[18px] text-left',
                  'transition-[background-color] duration-(--duration-fast) ease-out hover:bg-paper/8',
                  'focus-visible:-outline-offset-2',
                  focusRing.dark,
                )}
              >
                <span aria-hidden="true" className={cx('size-[7px] shrink-0', MARKER[tone])} />
                <span
                  className={cx(
                    'min-w-0 flex-1 truncate font-mono text-[12.5px]',
                    selected &&
                      'font-semibold underline decoration-chartreuse decoration-2 underline-offset-4',
                  )}
                >
                  {name(item, index)}
                </span>
                <span className="sr-only">{t(`status.${tone}`)}</span>
                {price && <span className="shrink-0 font-mono text-[12.5px]">{price}</span>}
              </button>
              <button
                type="button"
                aria-label={t('remove', { name: name(item, index) })}
                onClick={() => onRemove(item.key)}
                className={cx(
                  'grid w-12 shrink-0 cursor-pointer place-items-center transition-[background-color] duration-(--duration-fast) ease-out hover:bg-paper/8',
                  'focus-visible:-outline-offset-2',
                  focusRing.dark,
                )}
              >
                <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={onAdd}
        className={cx(
          'flex min-h-12 w-full cursor-pointer items-center gap-2 px-[18px] text-[13.5px] font-semibold',
          'transition-[background-color] duration-(--duration-fast) ease-out hover:bg-paper/8',
          'focus-visible:-outline-offset-2',
          focusRing.dark,
        )}
      >
        <Plus aria-hidden="true" className="size-4" strokeWidth={1.75} />
        {t('add')}
      </button>
    </div>
  );
}
