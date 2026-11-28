'use client';

import { CornerDownLeft, Search } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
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
import { type AppHref, Link, resolveCurrentHref, usePathname } from '@/i18n/navigation.ts';
import { isStaffRole } from '@/lib/auth/roles-client.ts';
import { signOutAndGoHome } from '@/lib/auth/sign-out.ts';
import type { Account } from '@/lib/auth/use-account.ts';
import { CATEGORIES, categoryHref } from '@/lib/categories.ts';
import { cx } from '@/lib/cx.ts';

export interface CommandDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: Account | null;
}

type Group = 'catalog' | 'navigation' | 'categories' | 'actions';

/**
 * One row of the palette. A source adds rows to a group; M7 adds a `catalog` source fed by
 * Meilisearch. `keywords` are matched as well as the label (e.g. the other language's name).
 */
export interface CommandItem {
  id: string;
  label: string;
  group: Group;
  keywords?: readonly string[];
  href?: AppHref;
  locale?: string;
  run?: () => void;
}

/**
 * Ctrl K palette on a native `<dialog>` (modal: focus trap, inert page, top layer). Filters by
 * substring ignoring case; the highlight is virtual (`aria-activedescendant`), so typing never
 * leaves the field. Enter follows the highlighted link; Esc, the backdrop and following a link close.
 */
export function CommandDialog({ open, onOpenChange, account = null }: CommandDialogProps) {
  const t = useTranslations('home.command');
  const header = useTranslations('home.header');
  const categories = useTranslations('categories');
  const library = useTranslations('library');
  const locale = useLocale();
  const pathname = usePathname();
  const params = useParams<{ slug?: string; orderNumber?: string }>();
  const currentHref = resolveCurrentHref(pathname, {
    slug: typeof params?.slug === 'string' ? params.slug : undefined,
    orderNumber: typeof params?.orderNumber === 'string' ? params.orderNumber : undefined,
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const uid = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [catalogHits, setCatalogHits] = useState<CommandItem[]>([]);

  const items = useMemo<CommandItem[]>(() => {
    const other = locale === 'id' ? 'en' : 'id';
    const pages: CommandItem[] = [
      { id: 'upload', label: header('upload'), href: '/unggah', group: 'navigation' },
      { id: 'library', label: header('library'), href: '/library', group: 'navigation' },
      { id: 'cart', label: t('cart'), href: '/keranjang', group: 'navigation' },
      { id: 'track', label: header('track'), href: '/lacak', group: 'navigation' },
      { id: 'how', label: header('how'), href: '/cara-kerja', group: 'navigation' },
      { id: 'policies', label: t('policies'), href: '/kebijakan', group: 'navigation' },
      account
        ? { id: 'account', label: header('account'), href: '/akun', group: 'navigation' }
        : { id: 'signIn', label: header('signIn'), href: '/masuk', group: 'navigation' },
      ...(account && isStaffRole(account.role)
        ? [{ id: 'admin', label: header('admin'), href: '/admin' as const, group: 'navigation' as const }]
        : []),
    ];
    const cats: CommandItem[] = CATEGORIES.map(({ key, names }) => ({
      id: key,
      label: categories(key),
      keywords: [names.id, names.en],
      href: categoryHref(key),
      group: 'categories',
    }));
    const actions: CommandItem[] = [
      { id: 'language', label: t('switchLanguage'), href: currentHref, locale: other, group: 'actions' },
      ...(account
        ? [
            {
              id: 'signOut',
              label: header('signOut'),
              run: () => void signOutAndGoHome(locale),
              group: 'actions' as const,
            },
          ]
        : []),
    ];
    return [...pages, ...cats, ...actions];
  }, [header, categories, t, account, locale, currentHref]);
  const needle = query.trim().toLocaleLowerCase();

  useEffect(() => {
    if (!open || needle.length < 2 || typeof fetch !== 'function') {
      setCatalogHits([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`/api/library/suggest?q=${encodeURIComponent(needle)}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as {
            hits?: Array<{
              id: string;
              slug: string;
              title: string;
              titleEn: string | null;
              categoryNames: string[];
            }>;
          };
          if (controller.signal.aborted) return;
          const rows: CommandItem[] = (data.hits ?? []).map((hit) => ({
            id: `catalog-${hit.id}`,
            label: locale === 'en' && hit.titleEn ? hit.titleEn : hit.title,
            group: 'catalog',
            keywords: [hit.title, ...(hit.titleEn ? [hit.titleEn] : []), ...hit.categoryNames],
            href: { pathname: '/library/[slug]', params: { slug: hit.slug } },
          }));
          setCatalogHits(rows);
        })
        .catch(() => {
          if (!controller.signal.aborted) setCatalogHits([]);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, needle, locale]);

  const staticMatches = needle
    ? items.filter((item) =>
        [item.label, ...(item.keywords ?? [])].some((text) => text.toLocaleLowerCase().includes(needle)),
      )
    : items;
  const matches = [...catalogHits, ...staticMatches];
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

  const groups = (['catalog', 'navigation', 'categories', 'actions'] as const).map((group) => ({
    group,
    rows: matches.filter((item) => item.group === group),
  }));
  const highlighted = matches[current];

  return (
    <dialog
      ref={dialog}
      data-squircle={26}
      aria-label={t('label')}
      onKeyDown={onKeyDown}
      onClick={onBackdrop}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      className="sq-dialog m-0 mx-auto mt-[12vh] max-h-[min(34rem,76vh)] w-[min(36rem,calc(100vw-2rem))] overflow-hidden border border-line-strong bg-raised p-0 text-ink shadow-pop open:flex open:flex-col backdrop:bg-ink/40 backdrop:backdrop-blur-[4px]"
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
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted"
        />
        <Kbd aria-hidden="true">Esc</Kbd>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <div id={`${uid}-list`} ref={list} role="listbox" aria-label={t('title')}>
          {groups.map(({ group, rows }) =>
            rows.length === 0 ? null : (
              <div key={group} role="presentation">
                <p
                  aria-hidden="true"
                  className="px-3 pt-2.5 pb-1.5 font-mono text-[11px] tracking-[0.08em] text-ink-soft uppercase"
                >
                  {group === 'catalog' ? library('suggestGroup') : t(group)}
                </p>
                {rows.map((item) => {
                  const selected = highlighted?.id === item.id;
                  const rowClass = cx(
                    'sq-control flex h-11 w-full cursor-pointer items-center justify-between gap-3 px-3 text-left text-[14.5px]',
                    'transition-[background-color,color] duration-(--duration-fast) ease-out',
                    selected ? 'bg-glacier/35 font-semibold text-ink' : 'text-ink hover:bg-paper',
                  );
                  const body = (
                    <>
                      <span className="truncate">{item.label}</span>
                      {selected && (
                        <CornerDownLeft
                          aria-hidden="true"
                          className="size-4 shrink-0 text-ink-soft"
                          strokeWidth={1.75}
                        />
                      )}
                    </>
                  );
                  const common = {
                    id: `${uid}-${item.id}`,
                    role: 'option',
                    'aria-selected': selected,
                    tabIndex: -1,
                    'data-squircle': 12,
                    onMouseMove: () => setActive(matches.indexOf(item)),
                    className: rowClass,
                  } as const;
                  return item.href !== undefined ? (
                    <Link
                      key={item.id}
                      {...common}
                      href={item.href}
                      {...(item.locale && { locale: item.locale as 'id' | 'en' })}
                      onClick={() => onOpenChange(false)}
                    >
                      {body}
                    </Link>
                  ) : (
                    <button
                      key={item.id}
                      {...common}
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        item.run?.();
                      }}
                    >
                      {body}
                    </button>
                  );
                })}
              </div>
            ),
          )}
        </div>
        {matches.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p role="status" className="text-[14px] text-ink-soft">
              {t('empty', { query: query.trim() })}
            </p>
            {query.trim().length >= 2 && (
              <Link
                href={{ pathname: '/library', query: { q: query.trim() } }}
                onClick={() => onOpenChange(false)}
                className="mt-3 inline-block font-mono text-[12.5px] font-semibold text-racing hover:underline"
              >
                {library('searchInLibrary', { query: query.trim() })}
              </Link>
            )}
          </div>
        )}
      </div>

      <p className="shrink-0 border-line border-t bg-paper/60 px-4 py-2.5 font-mono text-[11.5px] text-ink-soft">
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
