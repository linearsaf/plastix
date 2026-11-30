'use client';

import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link, resolveCurrentHref, usePathname } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';

const LANGS = [
  { locale: 'id', code: 'ID', label: 'languageId' },
  { locale: 'en', code: 'EN', label: 'languageEn' },
] as const;

/** ID · EN: both stay visible; the current one is marked, the other switches the page's language. */
export function LocaleSwitch({ className }: { className?: string }) {
  const t = useTranslations('home.header');
  const current = useLocale();
  const pathname = usePathname();
  const params = useParams<{ slug?: string; orderNumber?: string }>();
  const href = resolveCurrentHref(pathname, {
    slug: typeof params?.slug === 'string' ? params.slug : undefined,
    orderNumber: typeof params?.orderNumber === 'string' ? params.orderNumber : undefined,
  });

  return (
    <fieldset
      aria-label={t('language')}
      className={cx('m-0 flex min-w-0 items-center border-0 p-0 font-mono text-[13px]', className)}
    >
      {LANGS.map(({ locale, code, label }, index) => (
        <span key={locale} className="flex items-center">
          {index > 0 && (
            <span aria-hidden="true" className="text-ink-muted">
              ·
            </span>
          )}
          <Link
            href={href}
            locale={locale}
            lang={locale}
            hrefLang={locale}
            aria-label={t(label)}
            aria-current={current === locale ? 'true' : undefined}
            className={cx(
              'grid h-[38px] min-w-[38px] place-items-center px-1.5 underline decoration-2 underline-offset-[5px] transition-[color,text-decoration-color] duration-(--duration-fast) ease-out',
              current === locale
                ? 'font-semibold text-ink decoration-ink'
                : 'text-ink-soft decoration-transparent hover:text-ink hover:decoration-glacier-deep',
            )}
          >
            {code}
          </Link>
        </span>
      ))}
    </fieldset>
  );
}
