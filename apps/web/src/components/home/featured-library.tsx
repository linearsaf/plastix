import type { CatalogSearchDocument } from '@taktils/search';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LibraryCard } from '@/components/library/library-card.tsx';
import { Reveal } from '@/components/ui/reveal.tsx';
import { Link } from '@/i18n/navigation.ts';
import { FEATURED_SECTION_ID } from '@/lib/home-anchors.ts';

export interface FeaturedLibraryProps {
  items: readonly CatalogSearchDocument[];
  provisional?: boolean;
}

/**
 * Real published catalog models under the workbench. Phones get a snap rail that bleeds to the
 * screen edge with the next card peeking; from `sm` it becomes a grid. No items, no section.
 */
export function FeaturedLibrary({ items, provisional = false }: FeaturedLibraryProps) {
  const t = useTranslations('home.featured');
  if (items.length === 0) return null;

  return (
    <section
      id={FEATURED_SECTION_ID}
      aria-labelledby="featured-library-title"
      className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:py-14 scroll-mt-20"
    >
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2
              id="featured-library-title"
              className="text-[22px] leading-tight font-semibold text-slate sm:text-[26px]"
            >
              {t('title')}
            </h2>
            <p className="mt-1 text-[14.5px] text-ink-soft">{t('lede')}</p>
          </div>
          <Link
            href="/library"
            className="inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-semibold text-ink underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink"
          >
            {t('seeAll')}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
        <ul className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 sm:mx-0 sm:mt-6 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <li key={item.id} className="flex w-[72%] shrink-0 snap-start sm:w-auto [&>a]:w-full">
              {/* Below the fold on the home page: every card image loads lazily. */}
              <LibraryCard item={item} provisional={provisional} priority={false} headingLevel={3} />
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
