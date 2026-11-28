import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { CategoryBand } from '@/components/home/category-band.tsx';
import { Hero } from '@/components/home/hero.tsx';
import { HomeWorkbench } from '@/components/home/home-workbench.tsx';

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);

  return (
    <main id="main">
      <HomeWorkbench hero={<Hero />} />
      <CategoryBand />
    </main>
  );
}
