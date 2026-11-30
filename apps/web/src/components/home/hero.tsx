import { useTranslations } from 'next-intl';

/**
 * Eyebrow with the printer behind the promise, the benefit headline (its last phrase in the
 * Racing Red accent), and the one-line promise under it. The technical detail lives further in.
 */
export function Hero() {
  const t = useTranslations('home.hero');

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <p className="font-mono text-[12px] leading-4 font-medium tracking-[0.08em] text-ink-soft uppercase">
        {t('eyebrow')}
      </p>
      <h1 className="display text-[40px] leading-[0.96] text-ink sm:text-[52px] lg:text-[46px] xl:text-[52px]">
        {t.rich('title', {
          hl: (chunks) => <span className="text-racing">{chunks}</span>,
        })}
      </h1>
      <p className="max-w-[46ch] text-[15.5px] leading-[1.58] text-ink-soft sm:text-[16.5px]">{t('lede')}</p>
    </div>
  );
}
