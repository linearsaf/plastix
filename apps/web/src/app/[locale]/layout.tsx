import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/home/site-header.tsx';
import { SiteFooter } from '@/components/shell/site-footer.tsx';
import { SquircleProvider } from '@/components/ui/squircle-provider.tsx';
import { VisitBeacon } from '@/components/visit-beacon.tsx';
import { routing } from '@/i18n/routing.ts';
import { jetbrainsMono, spaceGrotesk } from '@/lib/fonts.ts';
import { THEME_COLOR } from '@/lib/theme-color.ts';
import '@/styles/globals.css';
import { getPathname } from '@/i18n/navigation.ts';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

const SITE_URL = 'https://taktils.com';

/** `cover` lets the phone buy bar pad for the home indicator via `env(safe-area-inset-bottom)`. */
export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: THEME_COLOR,
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    metadataBase: new URL(SITE_URL),
    title: t('title'),
    description: t('description'),
    alternates: {
      canonical: locale === routing.defaultLocale ? '/' : `/${locale}`,
      languages: {
        id: getPathname({ locale: 'id', href: '/' }),
        en: getPathname({ locale: 'en', href: '/' }),
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'Taktils',
      title: t('title'),
      description: t('description'),
      locale: t('ogLocale'),
      url: locale === routing.defaultLocale ? '/' : `/${locale}`,
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const skip = (await getTranslations({ locale, namespace: 'home.header' }))('skip');

  return (
    <html lang={locale} className={`${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>
          <SquircleProvider />
          <VisitBeacon />
          <a
            href="#main"
            data-squircle={12}
            className="sq-control sr-only bg-ink px-4 py-2 text-raised focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
          >
            {skip}
          </a>
          <SiteHeader />
          <div className="flex flex-1 flex-col">{children}</div>
          <SiteFooter />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
