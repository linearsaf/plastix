import { FeaturedLibrary } from '@/components/home/featured-library.tsx';
import { Hero } from '@/components/home/hero.tsx';
import { HomeFaq } from '@/components/home/home-faq.tsx';
import { HomeWorkbench } from '@/components/home/home-workbench.tsx';
import { HowItWorks } from '@/components/home/how-it-works.tsx';
import { MaterialsGuide } from '@/components/home/materials-guide.tsx';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';
import { getCachedFeaturedLibrary } from '@/lib/server/featured-library.ts';
import { getCachedMaterialsGuide } from '@/lib/server/materials-guide.ts';

export default async function HomePage({ params }: PageProps) {
  await pageLocale(params);

  const [featured, guide] = await Promise.all([
    getCachedFeaturedLibrary().catch((err: unknown) => {
      console.warn('[home] featured library unavailable:', err instanceof Error ? err.message : err);
      return { items: [], provisional: false };
    }),
    getCachedMaterialsGuide().catch((err: unknown) => {
      console.warn('[home] materials guide unavailable:', err instanceof Error ? err.message : err);
      return { materials: [], presets: [] };
    }),
  ]);

  return (
    <main id="main">
      <HomeWorkbench hero={<Hero />} />
      <FeaturedLibrary items={featured.items} provisional={featured.provisional} />
      <HowItWorks />
      <div className="mx-auto grid w-full max-w-7xl gap-x-12 px-4 sm:px-6 lg:grid-cols-2 lg:items-start">
        <MaterialsGuide materials={guide.materials} presets={guide.presets} />
        <HomeFaq />
      </div>
    </main>
  );
}
