import { FeaturedLibrary } from '@/components/home/featured-library.tsx';
import { Hero } from '@/components/home/hero.tsx';
import { HomeWorkbench } from '@/components/home/home-workbench.tsx';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';
import { getCachedFeaturedLibrary } from '@/lib/server/featured-library.ts';

export default async function HomePage({ params }: PageProps) {
  await pageLocale(params);

  const featured = await getCachedFeaturedLibrary().catch((err: unknown) => {
    console.warn('[home] featured library unavailable:', err instanceof Error ? err.message : err);
    return { items: [], provisional: false };
  });

  return (
    <main id="main">
      <HomeWorkbench hero={<Hero />} />
      <FeaturedLibrary items={featured.items} provisional={featured.provisional} />
    </main>
  );
}
