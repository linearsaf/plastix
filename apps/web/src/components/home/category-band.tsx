import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Chip } from '@/components/ui/chip.tsx';
import { Reveal } from '@/components/ui/reveal.tsx';
import type { TileColor } from '@/components/ui/tile.tsx';
import { Link } from '@/i18n/navigation.ts';
import { type CategoryKey, categoryHref } from '@/lib/categories.ts';

/** The band's subset of the 12 categories, aligned to the 60-30-10 system palette. */
const BAND: ReadonlyArray<{ key: CategoryKey; color: TileColor }> = [
  { key: 'homeDecor', color: 'ink' },
  { key: 'organizer', color: 'glacier' },
  { key: 'gadget', color: 'ink-soft' },
  { key: 'toys', color: 'glacier-deep' },
  { key: 'gifts', color: 'racing' },
];

/** "Belum punya file?": the second path, from category tiles into the library. */
export function CategoryBand() {
  const t = useTranslations('home.band');
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="border-line border-t">
      <Reveal>
        <div className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-4 px-4 py-6 sm:px-10 xl:flex xl:h-24 xl:gap-[22px] xl:py-0">
          <h2
            id={headingId}
            className="display col-start-1 row-start-1 text-[24px] leading-none whitespace-nowrap text-ink sm:text-[28px]"
          >
            {t('title')}
          </h2>
          {/* On a phone the tiles are one swipeable rail that bleeds to the screen edge: the cut-off tile says there is more. */}
          <ul
            aria-label={t('categoriesLabel')}
            className="col-span-2 row-start-2 flex min-w-0 gap-2.5 max-sm:-mx-4 max-sm:snap-x max-sm:snap-proximity max-sm:scroll-px-4 max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:px-4 max-sm:pb-2 max-sm:[scrollbar-width:thin] sm:flex-wrap"
          >
            {BAND.map(({ key, color }) => (
              <li key={key} className="shrink-0 max-sm:snap-start">
                <Chip tileColor={color} href={categoryHref(key)}>
                  {t(`tiles.${key}`)}
                </Chip>
              </li>
            ))}
          </ul>
          <Link
            href="/library"
            className="col-start-2 row-start-1 inline-flex h-10 items-center text-[15px] font-semibold whitespace-nowrap text-ink underline decoration-glacier-deep decoration-2 underline-offset-[6px] transition-colors duration-(--duration-fast) ease-out hover:text-racing hover:decoration-racing xl:ml-auto"
          >
            {t('library')}
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
