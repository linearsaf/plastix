import { FeaturedLibrary } from '@/components/home/featured-library.tsx';
import { Hero } from '@/components/home/hero.tsx';
import { HomeWorkbench } from '@/components/home/home-workbench.tsx';
import { getDb } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';
import { listFeaturedLibrary } from '@/lib/server/featured-library.ts';
import { getMeiliClient } from '@/lib/server/search.ts';

export const dynamic = 'force-dynamic';

export default async function HomePage({ params }: PageProps) {
  await pageLocale(params);

  const featured = await listFeaturedLibrary(getDb(), getMeiliClient()).catch((err: unknown) => {
    console.warn('[home] featured library unavailable:', err instanceof Error ? err.message : err);
    return [];
  });

  return (
    <main id="main">
      <HomeWorkbench hero={<Hero />} />
      <FeaturedLibrary items={featured} />
    </main>
  );
}
