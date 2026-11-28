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
  priced: 'rounded-[3px] bg-ok',
  working: 'rounded-[3px] border border-ink',
  attention: 'rounded-[3px] bg-fail',
  idle: 'rounded-[3px] border border-ink/40',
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
    <div className="border-ink/10 border-b">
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
              className={cx('flex items-stretch border-ink/10 border-b', selected && 'bg-raised/45')}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(item.key)}
                className={cx(
                  'flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-5 text-left text-ink',
                  'transition-[background-color] duration-(--duration-fast) ease-out hover:bg-raised/35',
                  'focus-visible:-outline-offset-2',
                  focusRing.glacier,
                )}
              >
                <span aria-hidden="true" className={cx('size-2 shrink-0', MARKER[tone])} />
                <span
                  className={cx(
                    'min-w-0 flex-1 truncate font-mono text-[12.5px]',
                    selected && 'font-semibold underline decoration-ink decoration-2 underline-offset-4',
                  )}
                >
                  {name(item, index)}
                </span>
                <span className="sr-only">{t(`status.${tone}`)}</span>
                {price && <span className="shrink-0 font-mono text-[12.5px] font-semibold">{price}</span>}
              </button>
              <button
                type="button"
                aria-label={t('remove', { name: name(item, index) })}
                onClick={() => onRemove(item.key)}
                className={cx(
                  'grid w-12 shrink-0 cursor-pointer place-items-center text-glacier-ink transition-[background-color,color] duration-(--duration-fast) ease-out hover:bg-raised/35 hover:text-ink',
                  'focus-visible:-outline-offset-2',
                  focusRing.glacier,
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
          'flex min-h-12 w-full cursor-pointer items-center gap-2 px-5 text-[13.5px] font-semibold text-ink',
          'transition-[background-color] duration-(--duration-fast) ease-out hover:bg-raised/35',
          'focus-visible:-outline-offset-2',
          focusRing.glacier,
        )}
      >
        <Plus aria-hidden="true" className="size-4" strokeWidth={1.75} />
        {t('add')}
      </button>
    </div>
  );
}
