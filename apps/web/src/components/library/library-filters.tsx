'use client';

import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import type { CategoryNode, LibraryQuery } from '@/lib/server/library.ts';

export interface LibraryFiltersProps {
  query: LibraryQuery;
  categories: CategoryNode[];
  facets: Record<string, Record<string, number>>;
  onChange: (patch: Partial<LibraryQuery>) => void;
  onReset: () => void;
  onCloseMobile?: () => void;
}

const MATERIALS = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU'] as const;
const SIZES = ['S', 'M', 'L'] as const;

export function countActiveFilters(q: LibraryQuery): number {
  let count = 0;
  if (q.kategori) count += 1;
  if (q.material) count += 1;
  if (q.ukuran) count += 1;
  if (q.lisensi) count += 1;
  if (q.sumber) count += 1;
  if (q.skala === true) count += 1;
  if (q.support === false) count += 1;
  if (typeof q.hargaMin === 'number' || typeof q.hargaMax === 'number') count += 1;
  if (typeof q.maksJam === 'number') count += 1;
  return count;
}

export function LibraryFilters({
  query,
  categories,
  facets,
  onChange,
  onReset,
  onCloseMobile,
}: LibraryFiltersProps) {
  const t = useTranslations('library');
  const locale = useLocale();
  const activeCount = countActiveFilters(query);
  const catFacets = facets.categorySlugs ?? {};
  const matFacets = facets.recommendedMaterials ?? {};

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-semibold tracking-[0.06em] text-ink-soft uppercase">
          {t('filters')}
        </span>
        <div className="flex items-center gap-2">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="cursor-pointer font-mono text-[12px] font-medium text-racing hover:underline"
            >
              {t('clearFilters')}
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t('closeFilters')}
              className="inline-flex size-8 cursor-pointer items-center justify-center border border-line bg-paper text-ink"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5 font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
          {t('categories')}
        </legend>
        <button
          type="button"
          onClick={() => onChange({ kategori: undefined })}
          className={cx(
            'flex w-full cursor-pointer items-center justify-between px-2.5 py-1.5 text-left text-[13.5px]',
            !query.kategori
              ? 'bg-glacier/40 font-semibold text-ink'
              : 'text-ink-soft hover:bg-paper hover:text-ink',
          )}
        >
          <span>{t('allCategories')}</span>
        </button>
        {categories.map((cat) => {
          const catLabel = locale === 'en' && cat.nameEn ? cat.nameEn : cat.name;
          const selected = query.kategori === cat.slug;
          return (
            <div key={cat.id} className="flex flex-col">
              <button
                type="button"
                onClick={() => onChange({ kategori: selected ? undefined : cat.slug })}
                className={cx(
                  'flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13.5px]',
                  selected ? 'bg-glacier/40 font-semibold text-ink' : 'text-ink hover:bg-paper',
                )}
              >
                <span className="truncate">{catLabel}</span>
                {typeof catFacets[cat.slug] === 'number' && (
                  <span className="font-mono text-[11px] text-ink-soft">{catFacets[cat.slug]}</span>
                )}
              </button>
              {cat.children.length > 0 && (
                <div className="ml-3 flex flex-col border-line border-l pl-2">
                  {cat.children.map((sub) => {
                    const subLabel = locale === 'en' && sub.nameEn ? sub.nameEn : sub.name;
                    const subSelected = query.kategori === sub.slug;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => onChange({ kategori: subSelected ? undefined : sub.slug })}
                        className={cx(
                          'flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1 text-left text-[12.5px]',
                          subSelected
                            ? 'bg-glacier/40 font-semibold text-ink'
                            : 'text-ink-soft hover:bg-paper hover:text-ink',
                        )}
                      >
                        <span className="truncate">{subLabel}</span>
                        {typeof catFacets[sub.slug] === 'number' && (
                          <span className="font-mono text-[11px] text-ink-soft">{catFacets[sub.slug]}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-1.5 border-line border-t pt-4">
        <legend className="mb-1 font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
          {t('material')}
        </legend>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={!query.material}
            onClick={() => onChange({ material: undefined })}
            className={cx(
              'sq-badge h-7 cursor-pointer border px-2.5 font-mono text-[11.5px]',
              !query.material
                ? 'border-ink bg-ink text-raised'
                : 'border-line bg-paper text-ink-soft hover:text-ink',
            )}
          >
            {t('allMaterials')}
          </button>
          {MATERIALS.map((mat) => {
            const active = query.material === mat;
            const count = matFacets[mat];
            return (
              <button
                key={mat}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ material: active ? undefined : mat })}
                className={cx(
                  'sq-badge h-7 cursor-pointer border px-2.5 font-mono text-[11.5px]',
                  active
                    ? 'border-ink bg-ink text-raised'
                    : 'border-line bg-paper text-ink-soft hover:text-ink',
                )}
              >
                {mat}
                {typeof count === 'number' ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-1.5 border-line border-t pt-4">
        <legend className="mb-1 font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
          {t('sizeClass')}
        </legend>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={!query.ukuran}
            onClick={() => onChange({ ukuran: undefined })}
            className={cx(
              'sq-badge h-7 cursor-pointer border px-2.5 font-mono text-[11.5px]',
              !query.ukuran
                ? 'border-ink bg-ink text-raised'
                : 'border-line bg-paper text-ink-soft hover:text-ink',
            )}
          >
            {t('allSizes')}
          </button>
          {SIZES.map((sz) => {
            const active = query.ukuran === sz;
            return (
              <button
                key={sz}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ukuran: active ? undefined : sz })}
                className={cx(
                  'sq-badge h-7 cursor-pointer border px-2.5 font-mono text-[11.5px]',
                  active
                    ? 'border-ink bg-ink text-raised'
                    : 'border-line bg-paper text-ink-soft hover:text-ink',
                )}
              >
                {sz}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2 border-line border-t pt-4">
        <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-ink">
          <input
            type="checkbox"
            checked={query.skala === true}
            onChange={(e) => onChange({ skala: e.target.checked ? true : undefined })}
            className="size-4 accent-ink"
          />
          {t('scalableOnly')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-ink">
          <input
            type="checkbox"
            checked={query.support === false}
            onChange={(e) => onChange({ support: e.target.checked ? false : undefined })}
            className="size-4 accent-ink"
          />
          {t('noSupportOnly')}
        </label>
      </div>

      <div className="flex flex-col gap-2 border-line border-t pt-4">
        <label className="flex flex-col gap-1 text-[12.5px] font-medium text-ink">
          <span className="font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
            {t('source')}
          </span>
          <select
            value={query.sumber ?? ''}
            onChange={(e) =>
              onChange({
                sumber: e.target.value ? (e.target.value as 'SAF_OWNED' | 'COMMUNITY') : undefined,
              })
            }
            className="h-9 border border-line bg-paper px-2.5 text-[13px] text-ink"
          >
            <option value="">{t('allSources')}</option>
            <option value="SAF_OWNED">{t('sourceSaf')}</option>
            <option value="COMMUNITY">{t('sourceCommunity')}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[12.5px] font-medium text-ink">
          <span className="font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
            {t('license')}
          </span>
          <select
            value={query.lisensi ?? ''}
            onChange={(e) =>
              onChange({
                lisensi: e.target.value ? (e.target.value as 'SAF_OWNED' | 'CC0' | 'CC_BY') : undefined,
              })
            }
            className="h-9 border border-line bg-paper px-2.5 text-[13px] text-ink"
          >
            <option value="">{t('allLicenses')}</option>
            <option value="SAF_OWNED">SAF Owned</option>
            <option value="CC0">CC0</option>
            <option value="CC_BY">CC BY</option>
          </select>
        </label>
      </div>

      {onCloseMobile && (
        <Button variant="primary" size="md" onClick={onCloseMobile} className="w-full">
          {t('applyFilters')}
        </Button>
      )}
    </div>
  );
}
