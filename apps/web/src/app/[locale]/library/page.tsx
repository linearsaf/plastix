import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LibraryBrowser } from '@/components/library/library-browser.tsx';
import { getPathname } from '@/i18n/navigation.ts';
import { getDb } from '@/lib/auth/server.ts';
import { cumulativeQuery } from '@/lib/library-query.ts';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';
import {
  getCachedCategoriesTree,
  listCategoriesTree,
  parseLibraryParams,
  queryLibrary,
} from '@/lib/server/library.ts';
import { getMeiliClient } from '@/lib/server/search.ts';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'library' });
  return {
    title: `${t('title')} · Taktils`,
    description: t('lede'),
    alternates: {
      languages: {
        id: getPathname({ locale: 'id', href: '/library' }),
        en: getPathname({ locale: 'en', href: '/library' }),
      },
    },
  };
}

export default async function Page({
  params,
  searchParams,
}: PageProps & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await pageLocale(params);
  const resolvedSearch = await searchParams;
  const query = parseLibraryParams(resolvedSearch);
  const db = getDb();
  const [categories, initialResult] = await Promise.all([
    getCachedCategoriesTree().catch(() => listCategoriesTree(db)),
    queryLibrary(db, getMeiliClient(), cumulativeQuery(query)),
  ]);

  return (
    <main id="main">
      <LibraryBrowser initialResult={initialResult} initialQuery={query} categories={categories} />
    </main>
  );
}
