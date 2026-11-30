import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { cx } from '@/lib/cx.ts';
import type { CategoryNode } from '@/lib/server/library.ts';

export interface CategoryRailProps {
  categories: readonly CategoryNode[];
  /** Selected category slug; a subcategory slug marks its parent as pressed. */
  value: string | undefined;
  onChange: (slug: string | undefined) => void;
}

const CHIP =
  'sq-control inline-flex min-h-11 cursor-pointer items-center gap-1.5 border px-3.5 text-[13.5px] whitespace-nowrap transition-[background-color,border-color,transform] duration-(--duration-fast) ease-out active:scale-[0.98]';

function tone(pressed: boolean): string {
  return pressed
    ? 'border-ink bg-ink/[0.06] font-semibold text-ink'
    : 'border-line bg-raised font-medium text-ink-soft hover:border-line-strong hover:text-ink';
}

/** Top-level category chips: always lists every parent, independent of facets. */
export function CategoryRail({ categories, value, onChange }: CategoryRailProps) {
  const t = useTranslations('library');
  const locale = useLocale();
  const railRef = useRef<HTMLUListElement>(null);

  // Keep the pressed chip in view by scrolling the rail only (scrollIntoView could move the page).
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when the selection changes
  useEffect(() => {
    const rail = railRef.current;
    const chip = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!rail || !chip) return;
    const left = Math.max(0, chip.offsetLeft - (rail.clientWidth - chip.offsetWidth) / 2);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (typeof rail.scrollTo === 'function') {
      rail.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
    } else {
      rail.scrollLeft = left;
    }
  }, [value]);

  const label = (node: CategoryNode) => (locale === 'en' && node.nameEn ? node.nameEn : node.name);

  return (
    <ul
      ref={railRef}
      data-testid="category-rail"
      aria-label={t('categoryRail')}
      className="relative flex min-w-0 gap-2 lg:hidden max-sm:-mx-4 max-sm:snap-x max-sm:snap-proximity max-sm:scroll-px-4 max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:px-4 max-sm:pb-2 max-sm:[scrollbar-width:thin] sm:flex-wrap"
    >
      <li className="shrink-0 max-sm:snap-start">
        <button
          type="button"
          aria-pressed={!value}
          data-squircle={12}
          onClick={() => onChange(undefined)}
          className={cx(CHIP, tone(!value))}
        >
          {!value && <Check className="size-4 shrink-0" aria-hidden="true" />}
          {t('categoryAll')}
        </button>
      </li>
      {categories.map((cat) => {
        const pressed = value === cat.slug || cat.children.some((sub) => sub.slug === value);
        return (
          <li key={cat.id} className="shrink-0 max-sm:snap-start">
            <button
              type="button"
              aria-pressed={pressed}
              data-squircle={12}
              onClick={() => onChange(cat.slug)}
              className={cx(CHIP, tone(pressed))}
            >
              {pressed && <Check className="size-4 shrink-0" aria-hidden="true" />}
              {label(cat)}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
