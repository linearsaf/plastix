import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CartView } from '@/components/cart/cart-view.tsx';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'cart' });
  return {
    title: `${t('title')} · Taktils`,
    description: t('lede'),
    alternates: {
      languages: {
        id: '/keranjang',
        en: '/en/cart',
      },
    },
  };
}

export default async function Page({ params }: PageProps) {
  await pageLocale(params);
  return (
    <main id="main">
      <CartView />
    </main>
  );
}
