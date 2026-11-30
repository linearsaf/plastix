'use client';

import { ArrowLeft, ExternalLink, Info, ShieldAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation.ts';
import { catalogMediaUrl } from '@/lib/library-format.ts';
import { pickDefaultCombination } from '@/lib/product-defaults.ts';
import type { CatalogProductDetail } from '@/lib/server/library.ts';
import { ProductConfigurator, type ProductSelection } from './product-configurator.tsx';
import { ProductGallery } from './product-gallery.tsx';

export interface ProductDetailProps {
  product: CatalogProductDetail;
}

export function ProductDetail({ product }: ProductDetailProps) {
  const t = useTranslations('library.detail');
  const locale = useLocale();

  const title = locale === 'en' && product.titleEn ? product.titleEn : product.title;
  const description = locale === 'en' && product.descriptionEn ? product.descriptionEn : product.description;

  const previewUrl = product.previewStorageKey ? catalogMediaUrl(product.previewStorageKey) : null;
  // Seeded like the configurator, so the first paint shows the material it opens on.
  const [selection, setSelection] = useState<ProductSelection>(() => ({
    materialCode: pickDefaultCombination(product.combinations)?.materialCode ?? 'PLA',
    filaments: [],
  }));

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 pt-8 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:px-10 lg:pt-6 lg:pb-8">
      <div>
        <Link
          href="/library"
          className="inline-flex items-center gap-1.5 font-mono text-[12.5px] font-medium text-ink-soft hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {t('backToLibrary')}
        </Link>
      </div>

      {/* Phones: gallery, header, specs, configurator (via `order`). From lg the right column holds the
          header above the configurator, so the title and price share the first screen with the gallery. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-x-8">
        <div className="order-1 flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-1">
          <ProductGallery
            title={title}
            photos={product.photos}
            previewUrl={previewUrl}
            materialCode={selection.materialCode}
            filaments={selection.filaments}
            sizeMm={product.dimensionsMm}
          />
        </div>

        <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-6 lg:self-start lg:sticky lg:top-20">
          <section data-slot="product-header" className="order-2 flex flex-col gap-3 lg:order-none">
            <div className="flex flex-wrap items-center gap-2">
              {product.categories.map((cat) => (
                <Link
                  key={cat.slug}
                  href={{ pathname: '/library', query: { kategori: cat.slug } }}
                  className="sq-badge border border-line bg-raised px-2.5 py-0.5 font-mono text-[11.5px] text-ink-soft hover:border-ink hover:text-ink"
                >
                  {locale === 'en' && cat.nameEn ? cat.nameEn : cat.name}
                </Link>
              ))}
            </div>
            <h1 className="display text-[28px] leading-tight text-ink sm:text-[36px]">{title}</h1>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-soft lg:line-clamp-2">
              {description}
            </p>
          </section>

          <div className="order-4 lg:order-none">
            <ProductConfigurator product={product} onSelectionChange={setSelection} />
          </div>
        </div>

        <div className="order-3 flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-2">
          <section
            data-squircle={14}
            className="sq-tile border border-line bg-raised p-5"
            aria-label={t('specs')}
          >
            <h2 className="font-mono text-[12px] font-semibold tracking-[0.06em] text-ink-soft uppercase">
              {t('specs')}
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-4 text-[13.5px] sm:grid-cols-4">
              {product.dimensionsMm && (
                <div>
                  <dt className="font-mono text-[11px] text-ink-soft uppercase">{t('dimensions')}</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-ink">
                    {t('dimensionsValue', {
                      x: Math.round(product.dimensionsMm[0]),
                      y: Math.round(product.dimensionsMm[1]),
                      z: Math.round(product.dimensionsMm[2]),
                    })}
                  </dd>
                </div>
              )}
              <div>
                <dt className="font-mono text-[11px] text-ink-soft uppercase">{t('assembly')}</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {product.assemblyType === 'MULTI_PART' ? t('assemblyMulti') : t('assemblySingle')}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] text-ink-soft uppercase">{t('support')}</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {product.needsSupport ? t('supportYes') : t('supportNo')}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] text-ink-soft uppercase">{t('scalable')}</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {product.isScalable
                    ? t('scalableRange', { min: product.minScalePct, max: product.maxScalePct })
                    : t('scalableNo')}
                </dd>
              </div>
            </dl>
          </section>

          <p className="flex items-center gap-2 border border-line bg-paper px-4 py-3 text-[13px] text-ink-soft">
            <ShieldAlert className="size-4 shrink-0 text-ink" aria-hidden="true" />
            <span>{t('foodSafe')}</span>
          </p>

          {product.attribution && (
            <section
              aria-label={t('attributionTitle')}
              data-squircle={14}
              className="sq-tile border border-line bg-raised p-5 text-[13.5px]"
            >
              <div className="flex items-center gap-2 font-mono text-[12px] font-semibold tracking-[0.06em] text-ink-soft uppercase">
                <Info className="size-4" aria-hidden="true" />
                {t('attributionTitle')}
              </div>
              <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                {product.attribution.creator && (
                  <div>
                    <dt className="font-mono text-[11px] text-ink-soft uppercase">
                      {t('attributionCreator')}
                    </dt>
                    <dd className="font-medium text-ink">{product.attribution.creator}</dd>
                  </div>
                )}
                <div>
                  <dt className="font-mono text-[11px] text-ink-soft uppercase">{t('attributionLicense')}</dt>
                  <dd className="font-medium text-ink">
                    {product.attribution.license}
                    {product.attribution.title ? ` — ${product.attribution.title}` : ''}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {product.attribution.sourceUrl && (
                  <a
                    href={product.attribution.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[12.5px] font-semibold text-racing hover:underline"
                  >
                    {t('attributionSource')}
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                )}
                {product.attribution.modified && (
                  <span className="font-mono text-[12px] text-ink-soft">{t('attributionModified')}</span>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
