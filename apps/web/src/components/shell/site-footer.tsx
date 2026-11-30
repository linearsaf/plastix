import { useTranslations } from 'next-intl';
import { LocaleSwitch } from '@/components/home/locale-switch.tsx';
import { Link } from '@/i18n/navigation.ts';

const link =
  'inline-flex min-h-11 items-center text-[14.5px] font-medium text-ink underline decoration-transparent decoration-2 underline-offset-[5px] transition-[text-decoration-color] duration-(--duration-fast) ease-out hover:decoration-glacier-deep focus-visible:outline-ink';

/** Hairline-topped footer: what Taktils is, the always-useful links, and the language switch. */
export function SiteFooter() {
  const t = useTranslations('footer');
  return (
    <footer className="border-line border-t bg-paper">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-10">
        <div className="flex max-w-[28rem] flex-col gap-2">
          {/* biome-ignore lint/performance/noImgElement: static brand SVG, no optimisation needed */}
          <img src="/brand/taktils-logo.svg" alt="Taktils" width={110} height={24} className="h-6 w-auto" />
          <p className="text-[14.5px] text-ink-soft">{t('tagline')}</p>
          <p className="font-mono text-[12px] text-ink-soft">
            {t('copyright', { year: new Date().getFullYear() })}
          </p>
        </div>
        <div className="flex flex-col gap-4 sm:items-end">
          <nav aria-label={t('label')}>
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              <li>
                <Link href="/kebijakan" className={link}>
                  {t('policies')}
                </Link>
              </li>
              <li>
                <Link href="/cara-kerja" className={link}>
                  {t('how')}
                </Link>
              </li>
              <li>
                <Link href="/lacak" className={link}>
                  {t('track')}
                </Link>
              </li>
            </ul>
          </nav>
          <LocaleSwitch className="-mx-1.5" />
        </div>
      </div>
    </footer>
  );
}
