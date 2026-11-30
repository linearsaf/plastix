'use client';

import { ArrowLeft, Box, ExternalLink, Info, ShieldAlert } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { catalogMediaUrl } from '@/lib/library-format.ts';
import type { CatalogProductDetail } from '@/lib/server/library.ts';
import { ProductConfigurator } from './product-configurator.tsx';

const CatalogStage = dynamic(() => import('./catalog-stage.tsx').then((m) => m.CatalogStage), {
  ssr: false,
});

export interface ProductDetailProps {
  product: CatalogProductDetail;
}

export function ProductDetail({ product }: ProductDetailProps) {
  const t = useTranslations('library.detail');
  const locale = useLocale();

  const title = locale === 'en' && product.titleEn ? product.titleEn : product.title;
  const description = locale === 'en' && product.descriptionEn ? product.descriptionEn : product.description;

  const hasPhotos = product.photos.length > 0;
  const [tab, setTab] = useState<'photos' | 'viewer'>(hasPhotos ? 'photos' : 'viewer');
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [activeColorHex, setActiveColorHex] = useState<string | undefined>(
    product.combinations[0]?.filaments[0]?.colorHex,
  );

  const [rotating, setRotating] = useState(false);
  const activePhotoKey = product.photos[activePhotoIdx] ?? product.photos[0];
  const previewUrl = product.previewStorageKey ? catalogMediaUrl(product.previewStorageKey) : null;
  const stageCombo = product.combinations[0];
  const stageFilaments = stageCombo?.filaments.filter((f) => f.colorHex === activeColorHex).slice(0, 1) ?? [];

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-10">
      <div>
        <Link
          href="/library"
          className="inline-flex items-center gap-1.5 font-mono text-[12.5px] font-medium text-ink-soft hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {t('backToLibrary')}
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={tab === 'photos'}
                onClick={() => setTab('photos')}
                className={cx(
                  'sq-badge h-8 cursor-pointer border px-3 font-mono text-[12px] font-medium',
                  tab === 'photos'
                    ? 'border-ink bg-ink text-raised'
                    : 'border-line bg-raised text-ink-soft hover:text-ink',
                )}
              >
                {t('photosTab')}
              </button>
              <button
                type="button"
                aria-pressed={tab === 'viewer'}
                onClick={() => setTab('viewer')}
                className={cx(
                  'sq-badge h-8 cursor-pointer border px-3 font-mono text-[12px] font-medium',
                  tab === 'viewer'
                    ? 'border-ink bg-ink text-raised'
                    : 'border-line bg-raised text-ink-soft hover:text-ink',
                )}
              >
                {t('viewerTab')}
              </button>
            </div>

            {tab === 'photos' ? (
              <div className="flex flex-col gap-3">
                <div
                  data-squircle={24}
                  className="sq-tile relative aspect-[4/3] w-full overflow-hidden border border-line bg-raised"
                >
                  {activePhotoKey ? (
                    // biome-ignore lint/performance/noImgElement: served from catalog media route
                    <img
                      src={catalogMediaUrl(activePhotoKey)}
                      alt={title}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full flex-col items-center justify-center gap-2 bg-glacier/15 p-6 text-center text-ink-soft">
                      <Box className="size-8 opacity-75" aria-hidden="true" />
                      <p className="max-w-[36ch] text-[13.5px]">{t('noPhoto')}</p>
                    </div>
                  )}
                </div>

                {product.photos.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {product.photos.map((photoKey, idx) => (
                      <button
                        key={photoKey}
                        type="button"
                        onClick={() => setActivePhotoIdx(idx)}
                        className={cx(
                          'size-16 cursor-pointer overflow-hidden border',
                          idx === activePhotoIdx
                            ? 'border-ink ring-1 ring-ink'
                            : 'border-line opacity-75 hover:opacity-100',
                        )}
                      >
                        {/* biome-ignore lint/performance/noImgElement: catalog thumbnail */}
                        <img
                          src={catalogMediaUrl(photoKey)}
                          alt={`${title} ${idx + 1}`}
                          className="size-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              previewUrl && (
                <CatalogStage
                  previewUrl={previewUrl}
                  label={title}
                  materialCode={stageCombo?.materialCode ?? 'PLA'}
                  filaments={stageFilaments}
                  active={rotating}
                  onActiveChange={setRotating}
                  sizeMm={product.dimensionsMm}
                />
              )
            )}
          </div>

          <section className="flex flex-col gap-3">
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
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{description}</p>
          </section>

          <section
            data-squircle={20}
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
              data-squircle={20}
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

        <div className="lg:sticky lg:top-20 lg:self-start">
          <ProductConfigurator product={product} onActiveColorChange={setActiveColorHex} />
        </div>
      </div>
    </div>
  );
}
