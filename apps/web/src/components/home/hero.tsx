import { useTranslations } from 'next-intl';

/** Headline with "pelat P1S." in Racing Red accent, and the one-line promise under it. */
export function Hero() {
  const t = useTranslations('home.hero');

  return (
    <div className="flex flex-col gap-4 lg:gap-[18px]">
      <h1 className="display text-[44px] leading-[0.94] text-ink sm:text-[58px] lg:text-[62px] xl:text-[72px]">
        {t.rich('title', {
          hl: (chunks) => <span className="text-racing whitespace-nowrap">{chunks}</span>,
        })}
      </h1>
      <p className="max-w-[46ch] text-[15.5px] leading-[1.58] text-ink-soft sm:text-[16.5px]">{t('lede')}</p>
    </div>
  );
}
