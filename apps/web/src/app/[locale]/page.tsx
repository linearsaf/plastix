import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { Hero } from '@/components/home/hero.tsx';
import { HomeWorkbench } from '@/components/home/home-workbench.tsx';

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);

  return (
    <main id="main">
      <HomeWorkbench hero={<Hero />} />
    </main>
  );
}
