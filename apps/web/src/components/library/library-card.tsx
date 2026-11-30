'use client';

import type { CatalogSearchDocument } from '@taktils/search';
import { Box, Clock } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation.ts';
import { isRenderKey } from '@/lib/gallery-slides.ts';
import { catalogMediaUrl, formatIdr, splitDuration } from '@/lib/library-format.ts';

export interface LibraryCardProps {
  item: CatalogSearchDocument;
  provisional?: boolean;
  /** Above-the-fold card: load the image eagerly. */
  priority?: boolean;
  /** Heading level of the title; 3 when the card sits under a section h2. */
  headingLevel?: 2 | 3;
}

export function LibraryCard({
  item,
  provisional = false,
  priority = false,
  headingLevel = 2,
}: LibraryCardProps) {
  const Heading = `h${headingLevel}` as const;
  const t = useTranslations('library');
  const tGallery = useTranslations('library.gallery');
  const locale = useLocale();
  const title = locale === 'en' && item.titleEn ? item.titleEn : item.title;
  const { hours, minutes } = splitDuration(item.minPrintTimeSec);
  const primaryCat =
    locale === 'en' ? (item.categoryNames[1] ?? item.categoryNames[0]) : item.categoryNames[0];

  return (
    <Link
      href={{ pathname: '/library/[slug]', params: { slug: item.slug } }}
      data-squircle={14}
      className="sq-tile group flex flex-col overflow-hidden border border-line bg-raised transition-[border-color,transform,box-shadow] duration-(--duration-fast) ease-out active:scale-[0.98] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden border-line border-b bg-paper">
        {item.thumbnailKey ? (
          // biome-ignore lint/performance/noImgElement: served from authenticated local/S3 proxy endpoint
          <img
            src={catalogMediaUrl(item.thumbnailKey)}
            alt={title}
            loading={priority ? 'eager' : 'lazy'}
            className="size-full object-cover transition-transform duration-(--duration-base) ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="relative flex size-full flex-col items-center justify-center gap-2 bg-glacier/15 p-4 text-ink-soft">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-3 left-3 size-2.5 border-current border-t border-l opacity-35"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-3 right-3 size-2.5 border-current border-t border-r opacity-35"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3 left-3 size-2.5 border-current border-b border-l opacity-35"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 bottom-3 size-2.5 border-current border-r border-b opacity-35"
            />
            <Box className="size-7 text-ink-soft/75" strokeWidth={1.5} aria-hidden="true" />
            {primaryCat && (
              <span className="font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
                {primaryCat}
              </span>
            )}
          </div>
        )}

        <div
          data-testid="card-badges"
          className="absolute top-2.5 right-2.5 left-2.5 flex flex-wrap items-start gap-1"
        >
          <span
            data-squircle={8}
            className="sq-badge border border-line bg-raised/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink"
          >
            {item.sizeClass}
          </span>
          {provisional && (
            <span
              data-squircle={8}
              className="sq-badge border border-line bg-raised/90 px-2 py-0.5 font-mono text-[11px] text-ink-soft"
            >
              {t('provisionalBadge')}
            </span>
          )}
          {item.thumbnailKey && isRenderKey(item.thumbnailKey) && (
            <span
              data-squircle={8}
              className="sq-badge border border-line bg-raised/90 px-2 py-0.5 font-mono text-[11px] text-ink-soft"
            >
              {tGallery('renderBadge')}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3 sm:gap-3 sm:p-4">
        <div className="flex flex-col gap-1">
          {primaryCat && (
            <span className="truncate font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
              {primaryCat}
            </span>
          )}
          <Heading className="line-clamp-2 text-[14px] leading-snug font-semibold text-ink decoration-glacier-deep decoration-2 underline-offset-4 group-hover:underline sm:text-[16px]">
            {title}
          </Heading>
        </div>

        <div className="mt-auto hidden flex-wrap items-center gap-1.5 sm:flex">
          {item.recommendedMaterials.map((mat) => (
            <span
              key={mat}
              className="border border-line bg-paper px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-soft"
            >
              {mat}
            </span>
          ))}
        </div>

        <div className="flex items-baseline justify-between gap-x-2 gap-y-0.5 border-line border-t pt-2 max-sm:flex-wrap sm:pt-3">
          <span className="font-mono text-[14px] font-bold text-ink">
            {t('fromPrice', { price: formatIdr(item.minPriceIdr) })}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[12px] text-ink-soft">
            <Clock className="size-3.5" aria-hidden="true" />
            {t('printTime', { hours, minutes })}
          </span>
        </div>
      </div>
    </Link>
  );
}
