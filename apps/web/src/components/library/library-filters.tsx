'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { cx } from '@/lib/cx.ts';
import type { CategoryNode, LibraryQuery } from '@/lib/server/library.ts';

export interface LibraryFiltersProps {
  query: LibraryQuery;
  categories: CategoryNode[];
  facets: Record<string, Record<string, number>>;
  onChange: (patch: Partial<LibraryQuery>) => void;
  onReset: () => void;
  /** Drop the title row (the bottom sheet has its own header). */
  hideHeader?: boolean;
}

const MATERIALS = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU'] as const;
const SIZES = ['S', 'M', 'L'] as const;

const ROW =
  'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-2.5 text-left text-[14px]';
const CHIP =
  'sq-badge inline-flex h-11 min-h-11 cursor-pointer items-center gap-1.5 border px-3.5 font-mono text-[12.5px]';
const FIELD = 'h-11 border border-line bg-paper px-2.5 text-base text-ink';

function rowTone(selected: boolean, soft: boolean) {
  if (selected) return 'bg-glacier/40 font-semibold text-ink';
  return soft ? 'text-ink-soft hover:bg-paper hover:text-ink' : 'text-ink hover:bg-paper';
}

function chipTone(active: boolean) {
  return active
    ? 'border-ink bg-ink font-semibold text-raised'
    : 'border-line bg-paper text-ink-soft hover:text-ink';
}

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
  hideHeader = false,
}: LibraryFiltersProps) {
  const t = useTranslations('library');
  const locale = useLocale();
  const activeCount = countActiveFilters(query);
  const catFacets = facets.categorySlugs ?? {};
  const matFacets = facets.recommendedMaterials ?? {};
  // Explicit user toggles; without one, a parent is open when it holds the selected category.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const label = (node: CategoryNode) => (locale === 'en' && node.nameEn ? node.nameEn : node.name);
  // With facets, a category missing from them has no items; without facets show everything.
  const hasFacets = Object.keys(catFacets).length > 0;
  const shows = (slug: string) => !hasFacets || (catFacets[slug] ?? 0) > 0 || query.kategori === slug;

  function renderCount(slug: string) {
    const count = catFacets[slug];
    return typeof count === 'number' ? (
      <span className="font-mono text-[11.5px] text-ink-soft">{count}</span>
    ) : null;
  }

  function renderChoice(node: CategoryNode, text: string, nested: boolean, withCount = true) {
    const selected = query.kategori === node.slug;
    return (
      <button
        key={`${node.id}-${nested}`}
        type="button"
        aria-pressed={selected}
        onClick={() => onChange({ kategori: selected ? undefined : node.slug })}
        className={cx(ROW, rowTone(selected, nested))}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
          <span className="truncate">{text}</span>
        </span>
        {withCount && renderCount(node.slug)}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[12px] font-semibold tracking-[0.06em] text-ink-soft uppercase">
            {t('filters')}
          </span>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="-mr-2 inline-flex min-h-11 cursor-pointer items-center px-2 font-mono text-[12px] font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
            >
              {t('clearFilters')}
            </button>
          )}
        </div>
      )}

      <fieldset className="m-0 flex flex-col gap-0.5 border-0 p-0">
        <legend className="mb-1.5 font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
          {t('categories')}
        </legend>
        <button
          type="button"
          aria-pressed={!query.kategori}
          onClick={() => onChange({ kategori: undefined })}
          className={cx(ROW, rowTone(!query.kategori, true))}
        >
          <span className="flex min-w-0 items-center gap-2">
            {!query.kategori && <Check className="size-4 shrink-0" aria-hidden="true" />}
            <span>{t('allCategories')}</span>
          </span>
        </button>
        {categories.map((cat) => {
          const children = cat.children.filter((sub) => shows(sub.slug));
          if (!shows(cat.slug) && children.length === 0) return null;
          if (children.length === 0) return renderChoice(cat, label(cat), false);

          const holdsSelection =
            query.kategori === cat.slug || children.some((sub) => sub.slug === query.kategori);
          const open = toggled[cat.slug] ?? holdsSelection;
          return (
            <div key={cat.id} className="flex flex-col">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setToggled((prev) => ({ ...prev, [cat.slug]: !open }))}
                className={cx(ROW, rowTone(holdsSelection, false))}
              >
                <span className="truncate">{label(cat)}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {renderCount(cat.slug)}
                  <ChevronDown
                    className={cx(
                      'size-4 text-ink-soft transition-transform duration-(--duration-fast) motion-reduce:transition-none',
                      open && 'rotate-180',
                    )}
                    aria-hidden="true"
                  />
                </span>
              </button>
              {open && (
                <div className="ml-3 flex flex-col border-line border-l pl-2">
                  {renderChoice(cat, t('allInCategory', { name: label(cat) }), true, false)}
                  {children.map((sub) => renderChoice(sub, label(sub), true))}
                </div>
              )}
            </div>
          );
        })}
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-1.5 border-0 border-line border-t p-0 pt-4">
        <legend className="mb-1 font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
          {t('material')}
        </legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!query.material}
            onClick={() => onChange({ material: undefined })}
            className={cx(CHIP, chipTone(!query.material))}
          >
            {!query.material && <Check className="size-3.5" aria-hidden="true" />}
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
                className={cx(CHIP, chipTone(active))}
              >
                {active && <Check className="size-3.5" aria-hidden="true" />}
                {mat}
                {typeof count === 'number' ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-1.5 border-0 border-line border-t p-0 pt-4">
        <legend className="mb-1 font-mono text-[11px] tracking-[0.06em] text-ink-soft uppercase">
          {t('sizeClass')}
        </legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!query.ukuran}
            onClick={() => onChange({ ukuran: undefined })}
            className={cx(CHIP, chipTone(!query.ukuran))}
          >
            {!query.ukuran && <Check className="size-3.5" aria-hidden="true" />}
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
                className={cx(CHIP, chipTone(active))}
              >
                {active && <Check className="size-3.5" aria-hidden="true" />}
                {sz}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col border-line border-t pt-2">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] text-ink">
          <input
            type="checkbox"
            checked={query.skala === true}
            onChange={(e) => onChange({ skala: e.target.checked ? true : undefined })}
            className="size-5 accent-ink"
          />
          {t('scalableOnly')}
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] text-ink">
          <input
            type="checkbox"
            checked={query.support === false}
            onChange={(e) => onChange({ support: e.target.checked ? false : undefined })}
            className="size-5 accent-ink"
          />
          {t('noSupportOnly')}
        </label>
      </div>

      <div className="flex flex-col gap-3 border-line border-t pt-4">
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
            className={FIELD}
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
            className={FIELD}
          >
            <option value="">{t('allLicenses')}</option>
            <option value="SAF_OWNED">SAF Owned</option>
            <option value="CC0">CC0</option>
            <option value="CC_BY">CC BY</option>
          </select>
        </label>
      </div>
    </div>
  );
}
