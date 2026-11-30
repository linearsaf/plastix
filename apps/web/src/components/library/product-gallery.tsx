'use client';

import { Box, ChevronLeft, ChevronRight } from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/cx.ts';
import { buildGallerySlides, type GallerySlide } from '@/lib/gallery-slides.ts';
import { catalogMediaUrl } from '@/lib/library-format.ts';
import type { ProductFilamentOption } from '@/lib/server/library.ts';

const CatalogStage = dynamic(() => import('./catalog-stage.tsx').then((m) => m.CatalogStage), {
  ssr: false,
});

const IMAGE_SIZES = '(min-width: 1024px) 55vw, 100vw';
/** A slide counts as the current one when at least this share of it is in view. */
const ACTIVE_RATIO = 0.5;
/** The 3D stage mounts (and starts downloading) once this share of its slide is in view. */
const MOUNT_RATIO = 0.25;

export interface ProductGalleryProps {
  title: string;
  photos: readonly string[];
  previewUrl: string | null;
  materialCode: string;
  filaments: readonly ProductFilamentOption[];
  sizeMm: readonly [number, number, number] | null;
}

/**
 * Snap-scrolling slides: main photo, the 3D stage, then up to three supporting photos.
 * On touch the stage is passive until the visitor taps "Putar 3D", so a swipe over it still pages the track.
 */
export function ProductGallery({
  title,
  photos,
  previewUrl,
  materialCode,
  filaments,
  sizeMm,
}: ProductGalleryProps) {
  const t = useTranslations('library.gallery');
  const tDetail = useTranslations('library.detail');
  const slides = useMemo(() => buildGallerySlides(photos, previewUrl !== null), [photos, previewUrl]);
  const total = slides.length;
  /** 1-based photo number per slide (the 3D slide does not count), for the image alt text. */
  const photoNumbers = useMemo(() => {
    let n = 0;
    return slides.map((slide) => (slide.kind === 'photo' ? ++n : n));
  }, [slides]);

  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [current, setCurrent] = useState(0);
  const [rotating, setRotating] = useState(false);
  const [stageSeen, setStageSeen] = useState(false);

  const viewerIndex = slides.findIndex((s) => s.kind === 'viewer');
  const stageMounted = stageSeen && viewerIndex >= 0 && previewUrl !== null;
  const stageActive = rotating && stageMounted && current === viewerIndex;

  // Rotate mode belongs to the 3D slide: leaving it (or losing it) hands the touch back.
  useEffect(() => {
    if (current !== viewerIndex || !stageMounted) setRotating(false);
  }, [current, viewerIndex, stageMounted]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = slideRefs.current.indexOf(entry.target as HTMLDivElement);
          if (index < 0) continue;
          if (entry.intersectionRatio >= ACTIVE_RATIO) setCurrent(index);
          if (index === viewerIndex && entry.intersectionRatio >= MOUNT_RATIO) setStageSeen(true);
        }
      },
      { root: track, threshold: [0, MOUNT_RATIO, ACTIVE_RATIO, 0.75, 1] },
    );
    for (const el of slideRefs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [viewerIndex]);

  const goTo = useCallback(
    (index: number) => {
      const next = Math.min(Math.max(index, 0), total - 1);
      // The stage lets go of the touch first; the track is clipped while it holds it.
      setRotating(false);
      setCurrent(next);
      if (next === viewerIndex) setStageSeen(true);
      const el = slideRefs.current[next];
      trackRef.current?.scrollTo?.({ left: el?.offsetLeft ?? 0 });
    },
    [total, viewerIndex],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(current + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goTo(current - 1);
    }
  };

  const slideLabel = (n: number) => t('slide', { n, total });

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys bubble up from the focused control inside the carousel
    <section
      aria-label={t('label')}
      aria-roledescription="carousel"
      onKeyDown={onKeyDown}
      className="flex flex-col gap-3"
    >
      <div
        data-squircle={32}
        className="sq-stage focus-frame relative w-full overflow-hidden border border-line bg-raised"
      >
        <div
          ref={trackRef}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard reachable
          tabIndex={0}
          className={cx(
            // The frame clips an outer ring, so `focus-frame` on it draws the track's ring inside instead.
            'relative flex snap-x snap-mandatory scroll-smooth [scrollbar-width:none] focus-visible:shadow-none focus-visible:outline-none motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden',
            stageActive ? 'overflow-x-hidden' : 'overflow-x-auto',
          )}
        >
          {slides.map((slide, index) => (
            // biome-ignore lint/a11y/useSemanticElements: the carousel pattern requires role="group" slides
            <div
              key={slideKey(slide, index)}
              ref={(el) => {
                slideRefs.current[index] = el;
              }}
              role="group"
              aria-roledescription="slide"
              aria-label={slideLabel(index + 1)}
              className="relative aspect-[4/3] w-full shrink-0 snap-center snap-always bg-raised"
            >
              {slide.kind === 'photo' && (
                <>
                  <Image
                    src={catalogMediaUrl(slide.key)}
                    alt={t('photoAlt', { title, n: photoNumbers[index] ?? index + 1 })}
                    fill
                    sizes={IMAGE_SIZES}
                    className="object-cover"
                    {...(index === 0
                      ? { fetchPriority: 'high' as const, loading: 'eager' as const }
                      : { loading: 'lazy' as const })}
                  />
                  {slide.isRender && (
                    <span
                      data-squircle={8}
                      className="sq-badge absolute top-3 left-3 border border-line bg-raised px-2 py-0.5 font-mono text-[11px] text-ink-soft"
                    >
                      {t('renderBadge')}
                    </span>
                  )}
                </>
              )}
              {slide.kind === 'placeholder' && (
                <div className="flex size-full flex-col items-center justify-center gap-2 bg-glacier/15 p-6 text-center text-ink-soft">
                  <Box className="size-8 opacity-75" aria-hidden="true" />
                  <p className="max-w-[36ch] text-[13.5px]">{tDetail('noPhoto')}</p>
                </div>
              )}
              {slide.kind === 'viewer' && stageMounted && previewUrl && (
                <CatalogStage
                  previewUrl={previewUrl}
                  label={title}
                  materialCode={materialCode}
                  filaments={filaments}
                  active={stageActive}
                  onActiveChange={setRotating}
                  sizeMm={sizeMm}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {total > 1 && (
        <div className="flex items-center justify-between gap-2">
          <NavButton label={t('prev')} disabled={current === 0} onClick={() => goTo(current - 1)}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </NavButton>
          <div className="flex items-center justify-center gap-1 sm:gap-2">
            {slides.map((slide, index) => (
              <button
                key={slideKey(slide, index)}
                type="button"
                aria-label={slideLabel(index + 1)}
                aria-current={index === current ? 'true' : undefined}
                onClick={() => goTo(index)}
                className="group flex size-11 cursor-pointer items-center justify-center focus-visible:outline-ink sm:size-14"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'size-2.5 rounded-full transition-colors duration-(--duration-fast) ease-out sm:hidden',
                    index === current ? 'bg-ink' : 'bg-line-strong',
                  )}
                />
                <span
                  aria-hidden="true"
                  data-squircle={14}
                  className={cx(
                    'sq-tile relative hidden size-14 items-center justify-center overflow-hidden border bg-paper transition-opacity duration-(--duration-fast) ease-out sm:flex',
                    index === current ? 'border-ink' : 'border-line opacity-70 group-hover:opacity-100',
                  )}
                >
                  {slide.kind === 'photo' ? (
                    <Image
                      src={catalogMediaUrl(slide.key)}
                      alt=""
                      fill
                      sizes="56px"
                      loading="lazy"
                      className="object-cover"
                    />
                  ) : (
                    <Box className="size-5 text-ink-soft" aria-hidden="true" />
                  )}
                </span>
              </button>
            ))}
          </div>
          <NavButton label={t('next')} disabled={current === total - 1} onClick={() => goTo(current + 1)}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </NavButton>
        </div>
      )}
    </section>
  );
}

function slideKey(slide: GallerySlide, index: number): string {
  return slide.kind === 'photo' ? `photo:${slide.key}` : `${slide.kind}:${index}`;
}

function NavButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-squircle={12}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="sq-control inline-flex size-11 shrink-0 cursor-pointer items-center justify-center border border-line bg-raised text-ink transition-colors duration-(--duration-fast) ease-out hover:bg-paper focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}
