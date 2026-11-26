import { useTranslations } from 'next-intl';

/** Headline with "pelat P1S." on a chartreuse highlight, and the one-line promise under it. */
export function Hero() {
  const t = useTranslations('home.hero');

  return (
    <div className="flex flex-col gap-4 lg:gap-[18px]">
      <h1 className="display text-[46px] leading-[0.9] sm:text-[60px] lg:text-[64px] xl:text-[74px]">
        {t.rich('title', {
          hl: (chunks) => (
            <span className="bg-chartreuse px-[0.06em] whitespace-nowrap box-decoration-clone">{chunks}</span>
          ),
        })}
      </h1>
      <p className="max-w-[46ch] text-[16px] leading-[1.55] text-ink-soft sm:text-[17px]">{t('lede')}</p>
    </div>
  );
}
