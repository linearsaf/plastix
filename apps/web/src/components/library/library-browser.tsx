'use client';

import type { CatalogSearchDocument } from '@plastix/search';
import { Search, SlidersHorizontal, Upload } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import { buildLibraryQueryString } from '@/lib/library-format.ts';
import { cumulativeQuery, type LibraryQuery, parseLibraryParams } from '@/lib/library-query.ts';
import type { CategoryNode, LibraryListResult } from '@/lib/server/library.ts';
import { CategoryRail } from './category-rail.tsx';
import { FilterSheet } from './filter-sheet.tsx';
import { LibraryCard } from './library-card.tsx';
import { countActiveFilters, LibraryFilters } from './library-filters.tsx';
import { LibrarySort } from './library-sort.tsx';

export interface LibraryBrowserProps {
  initialResult: LibraryListResult;
  initialQuery: LibraryQuery;
  categories: CategoryNode[];
}

export function LibraryBrowser({ initialResult, initialQuery, categories }: LibraryBrowserProps) {
  const t = useTranslations('library');
  const [query, setQuery] = useState<LibraryQuery>(initialQuery);
  const [searchInput, setSearchInput] = useState(initialQuery.q ?? '');
  const [items, setItems] = useState<CatalogSearchDocument[]>(initialResult.items);
  const [total, setTotal] = useState(initialResult.total);
  const [hasMore, setHasMore] = useState(initialResult.hasMore);
  const [facets, setFacets] = useState(initialResult.facets);
  const [provisional, setProvisional] = useState(initialResult.provisional);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastAttempt = useRef<{ query: LibraryQuery; append: boolean } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const requestId = useRef(0);
  const searchParams = useSearchParams();
  /** Query string of the query on screen; compared with the URL to detect outside navigation. */
  const shownQs = useRef(buildLibraryQueryString(initialQuery));

  function pushUrl(next: LibraryQuery) {
    if (typeof window === 'undefined') return;
    const qs = buildLibraryQueryString(next);
    shownQs.current = qs;
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.pushState(null, '', nextUrl);
  }

  async function fetchLibrary(next: LibraryQuery, append: boolean) {
    const id = ++requestId.current;
    lastAttempt.current = { query: next, append };
    setFailed(false);
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const qs = buildLibraryQueryString(next);
      const res = await fetch(`/api/library${qs ? `?${qs}` : ''}`);
      if (id !== requestId.current) return;
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const data = (await res.json()) as LibraryListResult;
      if (id !== requestId.current) return;
      setItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setTotal(data.total);
      setHasMore(data.hasMore);
      setFacets(data.facets);
      setProvisional(data.provisional);
    } catch {
      // Network failure: keep the previous items, surface a retry instead of an unhandled rejection.
      if (id === requestId.current) setFailed(true);
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  const fetchRef = useRef(fetchLibrary);
  fetchRef.current = fetchLibrary;

  function runQuery(next: LibraryQuery, append: boolean) {
    pushUrl(next);
    return fetchLibrary(next, append);
  }

  // The router's search params follow our own pushState, Back/Forward and any Link to /library
  // (which keeps this component mounted). When the URL no longer matches the query on screen,
  // restore it from the URL and fetch every page it covers. This also covers Back remounting a
  // cached server render of an older URL. Our own pushes update `shownQs` first, so they never refetch.
  const urlQs = buildLibraryQueryString(parseLibraryParams(new URLSearchParams(searchParams?.toString())));
  useEffect(() => {
    if (urlQs === shownQs.current) return;
    shownQs.current = urlQs;
    const restored = parseLibraryParams(new URLSearchParams(urlQs));
    setQuery(restored);
    setSearchInput(restored.q ?? '');
    void fetchRef.current(cumulativeQuery(restored), false);
  }, [urlQs]);

  function handleRetry() {
    const last = lastAttempt.current;
    if (last) void fetchLibrary(last.query, last.append);
  }

  function applyPatch(patch: Partial<LibraryQuery>) {
    const next: LibraryQuery = {
      ...query,
      ...patch,
      halaman: 1,
    };
    if (next.q && next.urut === 'populer' && patch.q !== undefined) {
      next.urut = 'relevansi';
    } else if (!next.q && next.urut === 'relevansi') {
      next.urut = 'populer';
    }
    setQuery(next);
    void runQuery(next, false);
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    applyPatch({ q: searchInput.trim() || undefined });
  }

  function handleResetFilters() {
    setSearchInput('');
    const next: LibraryQuery = { urut: 'populer', halaman: 1, batas: query.batas };
    setQuery(next);
    void runQuery(next, false);
  }

  function handleLoadMore() {
    const next: LibraryQuery = { ...query, halaman: query.halaman + 1 };
    setQuery(next);
    void runQuery(next, true);
  }

  const filterCount = countActiveFilters(query);

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-10">
      <div className="flex flex-col gap-4 border-line border-b pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-[32px] leading-tight text-ink sm:text-[40px]">{t('title')}</h1>
          <p className="mt-1.5 max-w-[60ch] text-[15px] text-ink-soft">{t('lede')}</p>
        </div>

        <search>
          <form onSubmit={handleSearchSubmit} className="flex w-full gap-2 lg:max-w-md">
            <label className="relative flex-1">
              <span className="sr-only">{t('searchLabel')}</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('searchPlaceholder')}
                enterKeyHint="search"
                data-squircle={12}
                className="sq-control h-11 w-full border border-line bg-raised pr-3 pl-9 text-base text-ink placeholder:text-ink-soft"
              />
            </label>
            <Button type="submit" variant="primary" size="md" className="h-11">
              {t('searchAction')}
            </Button>
          </form>
        </search>
      </div>

      <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside
          aria-label={t('filters')}
          data-squircle={20}
          className="sq-tile hidden h-fit max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain border border-line bg-raised p-4 lg:sticky lg:top-20 lg:block"
        >
          <LibraryFilters
            query={query}
            categories={categories}
            facets={facets}
            onChange={applyPatch}
            onReset={handleResetFilters}
          />
        </aside>

        <div className="flex min-w-0 flex-col gap-5">
          <CategoryRail
            categories={categories}
            value={query.kategori}
            onChange={(kategori) => applyPatch({ kategori })}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="sq-control inline-flex h-11 cursor-pointer items-center gap-2 border border-line bg-raised px-3 text-[13.5px] font-medium text-ink lg:hidden"
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                {t('filterToggle', { count: filterCount })}
              </button>
              <p aria-live="polite" className="font-mono text-[12.5px] text-ink-soft">
                {t('count', { total })}
              </p>
            </div>

            <LibrarySort
              value={query.urut}
              hasQuery={Boolean(query.q?.trim())}
              onChange={(urut) => applyPatch({ urut })}
            />
          </div>

          {failed && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border border-line bg-raised px-4 py-3"
            >
              <p className="text-[14px] text-ink">{t('loadError')}</p>
              <Button
                type="button"
                variant="secondary"
                size="md"
                className="h-11 min-h-11"
                onClick={handleRetry}
              >
                {t('retry')}
              </Button>
            </div>
          )}

          {loading && items.length === 0 ? (
            <div data-testid="library-skeletons" aria-busy="true">
              <p role="status" className="sr-only">
                {t('loading')}
              </p>
              <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
                    key={i}
                    data-testid="library-skeleton"
                    data-squircle={20}
                    className="sq-tile animate-pulse border border-line bg-raised motion-reduce:animate-none"
                  >
                    <div className="aspect-[4/3] bg-ink/[0.06]" />
                    <div className="flex flex-col gap-2 p-4">
                      <div className="h-4 w-3/4 bg-ink/[0.06]" />
                      <div className="h-3 w-1/3 bg-ink/[0.06]" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : items.length === 0 && !failed ? (
            <div
              data-squircle={20}
              className="sq-tile flex flex-col items-center justify-center gap-3 border border-line bg-raised px-6 py-16 text-center"
            >
              <h2 className="display text-[22px] text-ink">{t('emptyTitle')}</h2>
              <p className="max-w-[44ch] text-[14.5px] text-ink-soft">{t('emptyBody')}</p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                <Button href="/unggah" variant="primary" size="md">
                  <Upload className="size-4" aria-hidden="true" />
                  {t('emptyUploadCta')}
                </Button>
                {(filterCount > 0 || query.q) && (
                  <Button type="button" variant="secondary" size="md" onClick={handleResetFilters}>
                    {t('clearFilters')}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div
                data-testid="library-grid"
                aria-busy={loading || loadingMore}
                className={cx(
                  'grid grid-cols-2 gap-3 transition-opacity duration-(--duration-fast) ease-out motion-reduce:transition-none sm:gap-5 xl:grid-cols-3',
                  loading && 'opacity-60',
                )}
              >
                {items.map((item, index) => (
                  <LibraryCard key={item.id} item={item} provisional={provisional} priority={index < 2} />
                ))}
              </div>

              {hasMore && (
                <div className="flex justify-center pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={loadingMore}
                    loading={loadingMore}
                    onClick={handleLoadMore}
                  >
                    {loadingMore ? t('loadingMore') : t('loadMore')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        resultCount={total}
        onReset={filterCount > 0 ? handleResetFilters : undefined}
      >
        <LibraryFilters
          query={query}
          categories={categories}
          facets={facets}
          onChange={applyPatch}
          onReset={handleResetFilters}
          hideHeader
        />
      </FilterSheet>
    </div>
  );
}
