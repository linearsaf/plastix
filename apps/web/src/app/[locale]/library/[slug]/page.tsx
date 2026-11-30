import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductDetail } from '@/components/library/product-detail.tsx';
import { getPathname } from '@/i18n/navigation.ts';
import { getDb } from '@/lib/auth/server.ts';
import { catalogMediaUrl } from '@/lib/library-format.ts';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';
import { getPublishedCatalogItem } from '@/lib/server/library.ts';

export const dynamic = 'force-dynamic';

type ProductPageProps = {
  params: Promise<{ locale: string; slug: string }>;
};

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await getPublishedCatalogItem(getDb(), slug);
  if (!product) {
    return { title: 'Taktils' };
  }
  const title = locale === 'en' && product.titleEn ? product.titleEn : product.title;
  const description = locale === 'en' && product.descriptionEn ? product.descriptionEn : product.description;
  const firstPhoto = product.photos[0];

  return {
    title: `${title} · Taktils`,
    description: description.slice(0, 160),
    openGraph: {
      title,
      description: description.slice(0, 160),
      ...(firstPhoto ? { images: [{ url: catalogMediaUrl(firstPhoto) }] } : {}),
    },
    alternates: {
      languages: {
        id: getPathname({ locale: 'id', href: { pathname: '/library/[slug]', params: { slug } } }),
        en: getPathname({ locale: 'en', href: { pathname: '/library/[slug]', params: { slug } } }),
      },
    },
  };
}

export default async function Page({ params }: ProductPageProps) {
  await pageLocale(params as PageProps['params']);
  const { slug } = await params;
  const product = await getPublishedCatalogItem(getDb(), slug);
  if (!product) notFound();

  return (
    <main id="main">
      <ProductDetail product={product} />
    </main>
  );
}
