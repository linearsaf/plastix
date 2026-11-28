import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { routing } from '@/i18n/routing.ts';

export type Locale = (typeof routing.locales)[number];
export interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** First value of a query parameter. */
export const one = (value: string | string[] | undefined): string | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;

export async function pageLocale(params: PageProps['params']): Promise<Locale> {
  const { locale } = await params;
  setRequestLocale(locale);
  return locale as Locale;
}

/** `<title>` for a private page (auth, account, admin): never indexed. */
export async function privatePageMetadata(params: PageProps['params'], key: string): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t(key as never)} · Plastix`, robots: { index: false, follow: false } };
}
