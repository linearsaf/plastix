import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { PrimitivesShowcase } from './showcase.tsx';

export const metadata: Metadata = {
  title: 'Primitif · dev',
  robots: { index: false, follow: false },
};

/** Dev-only specimen sheet of the UI and motion primitives. 404 in production. */
export default function PrimitivesPage({ params }: { params: Promise<{ locale: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { locale } = use(params);
  setRequestLocale(locale);

  return <PrimitivesShowcase />;
}
