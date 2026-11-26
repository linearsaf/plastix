import { baseEnv, loadEnv } from '@plastix/env';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations('home');
  const env = loadEnv(baseEnv, { APP_URL: 'http://localhost:3000' });

  return (
    <main>
      <h1>{t('title')}</h1>
      <p>{env.NODE_ENV}</p>
    </main>
  );
}
