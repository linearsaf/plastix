'use client';

import { CornerDownLeft, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  Fragment,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Kbd } from '@/components/ui/kbd.tsx';
import { cellHover } from '@/components/ui/tone.ts';
import { type AppHref, Link } from '@/i18n/navigation.ts';
import { CATEGORIES, categoryHref } from '@/lib/categories.ts';
import { cx } from '@/lib/cx.ts';

export interface CommandDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Item {
  id: string;
  label: string;
  href: AppHref;
  group: 'navigation' | 'categories';
}

/**
 * Ctrl K palette on a native `<dialog>` (modal: focus trap, inert page, top layer). Filters by
 * substring ignoring case; the highlight is virtual (`aria-activedescendant`), so typing never
 * leaves the field. Enter follows the highlighted link; Esc, the backdrop and following a link close.
 */
export function CommandDialog({ open, onOpenChange }: CommandDialogProps) {
  const t = useTranslations('home.command');
  const header = useTranslations('home.header');
  const categories = useTranslations('categories');
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const uid = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const items = useMemo<Item[]>(
    () => [
      { id: 'library', label: header('library'), href: '/library', group: 'navigation' },
      { id: 'track', label: header('track'), href: '/lacak', group: 'navigation' },
      { id: 'how', label: header('how'), href: '/cara-kerja', group: 'navigation' },
      { id: 'signIn', label: header('signIn'), href: '/masuk', group: 'navigation' },
      ...CATEGORIES.map(({ key }) => ({
        id: key,
        label: categories(key),
        href: categoryHref(key),
        group: 'categories' as const,
      })),
    ],
    [header, categories],
  );
  const needle = query.trim().toLocaleLowerCase();
  const matches = needle ? items.filter((item) => item.label.toLocaleLowerCase().includes(needle)) : items;
  const current = Math.min(active, Math.max(0, matches.length - 1));

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery('');
      setActive(0);
      node.showModal();
      input.current?.focus();
    } else if (!open && node.open) {
      node.close();
      opener.current?.focus();
    }
  }, [open]);

  // Keeps the highlighted row in view as arrows (or a filter) move it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the highlight is read from the DOM, so these two are the triggers.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current, matches.length]);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onOpenChange(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (matches.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      // A real click, so the router behaves exactly as for a pointer.
      list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.click();
    }
  }

  function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onOpenChange(false);
  }

  const groups = (['navigation', 'categories'] as const).map((group) => ({
    group,
    rows: matches.filter((item) => item.group === group),
  }));
  const highlighted = matches[current];

  return (
    <dialog
      ref={dialog}
      aria-label={t('label')}
      onKeyDown={onKeyDown}
      onClick={onBackdrop}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      className="m-0 mx-auto mt-[12vh] max-h-[min(34rem,76vh)] w-[min(36rem,calc(100vw-2rem))] overflow-hidden border border-line-strong bg-raised p-0 text-forest shadow-pop open:flex open:flex-col backdrop:bg-forest/45 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex shrink-0 items-center gap-3 border-line border-b px-4">
        <Search aria-hidden="true" className="size-4 shrink-0 text-ink-soft" strokeWidth={1.75} />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={`${uid}-list`}
          aria-activedescendant={highlighted ? `${uid}-${highlighted.id}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          value={query}
          placeholder={t('placeholder')}
          aria-label={t('label')}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-forest outline-none placeholder:text-ink-soft"
        />
        <Kbd aria-hidden="true">Esc</Kbd>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
        <div id={`${uid}-list`} ref={list} role="listbox" aria-label={t('title')}>
          {groups.map(({ group, rows }) =>
            rows.length === 0 ? null : (
              <div key={group} role="presentation">
                <p
                  aria-hidden="true"
                  className="px-4 pt-2 pb-1 font-mono text-[12px] tracking-[0.06em] text-ink-soft uppercase"
                >
                  {t(group)}
                </p>
                {rows.map((item) => {
                  const selected = highlighted?.id === item.id;
                  return (
                    <Link
                      key={item.id}
                      id={`${uid}-${item.id}`}
                      href={item.href}
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      onClick={() => onOpenChange(false)}
                      onMouseMove={() => setActive(matches.indexOf(item))}
                      className={cx(
                        'flex h-11 items-center justify-between gap-3 px-4 text-[15px]',
                        'transition-[background-color] duration-(--duration-fast) ease-out',
                        selected ? 'bg-forest text-paper' : cx('text-forest', cellHover.paper),
                      )}
                    >
                      <span className="truncate">{item.label}</span>
                      {selected && (
                        <CornerDownLeft aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
                      )}
                    </Link>
                  );
                })}
              </div>
            ),
          )}
        </div>
        {matches.length === 0 && (
          <p role="status" className="px-4 py-8 text-center text-[14px] text-ink-soft">
            {t('empty', { query: query.trim() })}
          </p>
        )}
      </div>

      <p className="shrink-0 border-line border-t px-4 py-2.5 font-mono text-[12px] text-ink-soft">
        {/* Each key and its label stay together; the line breaks only between groups. */}
        {t('hint')
          .split(' · ')
          .map((group, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed three-part hint
            <Fragment key={index}>
              {index > 0 && ' · '}
              <span className="whitespace-nowrap">{group}</span>
            </Fragment>
          ))}
      </p>
    </dialog>
  );
}
