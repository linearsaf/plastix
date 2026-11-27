import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Chip } from '@/components/ui/chip.tsx';
import { Reveal } from '@/components/ui/reveal.tsx';
import type { TileColor } from '@/components/ui/tile.tsx';
import { Link } from '@/i18n/navigation.ts';
import { type CategoryKey, categoryHref } from '@/lib/categories.ts';

/** The band's subset of the 12 categories, one palette tile each. */
const BAND: ReadonlyArray<{ key: CategoryKey; color: TileColor }> = [
  { key: 'homeDecor', color: 'forest' },
  { key: 'organizer', color: 'cobalt' },
  { key: 'gadget', color: 'plum' },
  { key: 'toys', color: 'chartreuse' },
  { key: 'gifts', color: 'coral' },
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
            className="display col-start-1 row-start-1 text-[26px] leading-none whitespace-nowrap sm:text-[30px]"
          >
            {t('title')}
          </h2>
          <ul aria-label={t('categoriesLabel')} className="col-span-2 row-start-2 flex flex-wrap gap-2.5">
            {BAND.map(({ key, color }) => (
              <li key={key}>
                <Chip tileColor={color} href={categoryHref(key)}>
                  {t(`tiles.${key}`)}
                </Chip>
              </li>
            ))}
          </ul>
          <Link
            href="/library"
            className="col-start-2 row-start-1 inline-flex h-10 items-center text-[15px] font-semibold whitespace-nowrap underline decoration-cobalt decoration-2 underline-offset-[5px] transition-[text-decoration-color] duration-(--duration-fast) ease-out hover:decoration-forest xl:ml-auto"
          >
            {t('library')}
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
